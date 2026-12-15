import axios from 'axios'
import moment from 'moment'
import { env } from '@/runtime_config'
import { aplicar_progreso_ia, claves_de_progreso_de } from '@/utils/whatsapp_progreso_ia'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * ¿El chat está adentro de la ventana de 24 h de Meta, o sea que se le puede mandar texto
 * libre?
 *
 * 🔴 ES EL ESPEJO EXACTO de `WhatsappChat::is_within_service_window()` (empresa-api,
 * `app/Models/WhatsappChat.php:76-83`), y se calcula acá porque el modelo NO manda la
 * respuesta ya masticada: `WhatsappChat` no tiene `$appends` ni accessor de ventana, así que
 * lo único que viaja en el JSON es la columna `last_inbound_at` (verificado en el modelo y en
 * `WhatsappChatController::store()`, que devuelve `fullModel('WhatsappChat', ...)`, o sea el
 * modelo entero con sus columnas).
 *
 * Las dos mitades de la regla, y ninguna es de adorno:
 * - `last_inbound_at` en null ⇒ ventana CERRADA. Es el estado de TODO chat recién creado por
 *   un botón del sistema, que es exactamente el caso del aviso de una oferta: el comercio le
 *   escribe primero y el cliente todavía no contestó nunca.
 * - Pasadas 24 h desde el último entrante ⇒ cerrada.
 *
 * `moment().diff(..., 'hours')` trunca igual que el `diffInHours()` de Carbon, así que el
 * `< 24` corta en el mismo lugar de los dos lados. Y `last_inbound_at` viaja casteado a
 * datetime, o sea en ISO-8601 con zona: `moment()` lo lee como instante absoluto y no hay
 * corrimiento posible por zona horaria (es el mismo `moment(datetime)` que ya usa
 * `chats-list/ChatRow.vue` sobre `last_message_at`).
 *
 * @param {Object|null} chat Modelo de whatsapp_chats como lo devuelve el backend.
 * @returns {Boolean}
 */
function ventana_de_24h_abierta(chat) {
	if (!chat || !chat.last_inbound_at) {
		return false
	}
	return moment().diff(moment(chat.last_inbound_at), 'hours') < 24
}

/**
 * Cierra la pestaña que se había abierto por las dudas, si sigue viva.
 *
 * @param {Window|null} pestana
 * @returns {void}
 */
function cerrar_pestana(pestana) {
	if (pestana && !pestana.closed) {
		pestana.close()
	}
}

/**
 * Manda a la URL externa la pestaña que el click del operador ya abrió.
 *
 * 🔴 POR QUÉ LA PESTAÑA LLEGA ABIERTA Y VACÍA DESDE EL COMPONENTE, Y NO SE ABRE ACÁ.
 * Este código corre adentro de un `.then()`, o sea después de que la promesa del POST volvió,
 * y para entonces el navegador YA NO CONSIDERA que estamos atendiendo el click del operador:
 * un `window.open()` disparado ahí lo come el bloqueador de pop-ups y el aviso no sale nunca,
 * en silencio. Por eso el que atiende el click abre la pestaña en blanco SINCRÓNICAMENTE
 * —ahí el gesto todavía vale— y acá solo se la navega (o se la cierra, si al final el mensaje
 * sale por el agente). El precio es un parpadeo de pestaña en blanco en el caso en que no
 * hace falta; el precio de "simplificarlo" es un botón que no manda nada.
 *
 * @param {Window|null} pestana Pestaña abierta en el click, o null si el navegador no la dio.
 * @param {String} url
 * @returns {Boolean} false SOLO si había una URL para abrir y el navegador no dejó abrirla.
 */
function navegar_pestana(pestana, url) {
	if (!url) {
		// No puede pasar desde los botones de la oferta (no se dibujan sin `whatsapp_url`),
		// pero si pasara, la pestaña en blanco no se queda colgada.
		cerrar_pestana(pestana)
		return true
	}
	let destino = pestana
	if (!destino || destino.closed) {
		// La pestaña se pidió sincrónicamente y aun así no está: o el bloqueador ganó, o el
		// operador la cerró. Se reintenta —ya fuera del gesto, así que puede volver a fallar—
		// y si tampoco sale, el que llamó tiene que DECIRLO: un aviso que no salió no puede
		// terminar en silencio.
		destino = window.open(url, '_blank')
		if (!destino) {
			return false
		}
	}
	// Mismo `rel="noopener"` que lleva el `<a>` del repliegue: la pestaña externa no se queda
	// con una referencia viva a la ventana del ERP. Se anula ANTES de navegar, mientras la
	// pestaña todavía es `about:blank` y accesible.
	destino.opener = null
	destino.location.href = url
	return true
}

/**
 * Opciones de axios de los pedidos de fondo de la bandeja (los que no pidió el operador con un clic: un
 * chat que llegó por broadcast, la recarga silenciosa de respaldo).
 *
 * - `skip_navigation_cancel`: los dispara `SidebarHost.vue`, montado en `App.vue`; cambiar de pantalla con uno
 *   en vuelo es lo normal y no tiene que cancelarlo (ver main.js).
 * - `skip_global_error_event`: si falla (por ejemplo una API vieja que todavía no tiene `GET whatsapp-chats/{id}`
 *   y contesta 404) el store cae a su respaldo y no hay nada que mostrarle al operador: sin esta bandera el
 *   interceptor global dejaría un cartel de error por algo que el sistema resuelve solo.
 * - `timeout`: axios no trae ninguno. Sin él, un pedido que nunca contesta dejaría al chat anotado como «en
 *   búsqueda» para siempre (ver `chats_en_busqueda`): los avisos siguientes solo se anotarían y la fila no
 *   entraría nunca. Los 60 s alcanzan de sobra para un chat y para el índice entero (el respaldo).
 */
const OPCIONES_DE_FONDO = {
	timeout: 60000,
	skip_navigation_cancel: true,
	skip_global_error_event: true,
	skip_global_validation_toast: true,
}

/**
 * Chats desconocidos que se están pidiendo al backend ahora mismo (ver `traerChatNuevo`), por id de chat.
 * Cada entrada es `{ ultimo_aviso }`: el último aviso del broadcast que llegó para ese chat mientras el pedido
 * estaba en vuelo (null si no llegó ninguno). No se pudo aplicar —el chat todavía no estaba en la bandeja— y se
 * reaplica apenas el chat entra.
 *
 * Va fuera del `state` a propósito: es contabilidad de pedidos, no hay nada que dibujar con esto y no
 * tiene por qué ser reactivo.
 */
let chats_en_busqueda = {}

/**
 * Recarga de respaldo de la bandeja entera que está en vuelo ahora mismo (ver `recargarBandejaDeRespaldo`),
 * o null. Es una sola para todos los chats: una API sin `GET whatsapp-chats/{id}` hace caer a CADA chat nuevo en
 * el respaldo, y sin compartirla una ráfaga de chats nuevos pediría el índice completo una vez por cada uno.
 */
let recarga_de_respaldo = null

/**
 * true si se pidió otra recarga de respaldo mientras la que está en vuelo corría (ver `recargarBandejaDeRespaldo`):
 * esa recarga pudo salir antes de que naciera el chat que la pide, así que al terminar hace falta una más.
 */
let recarga_de_respaldo_pendiente = false

/**
 * ¿Hay algo escrito en el buscador de la bandeja? El `trim` es porque el índice también recorta `q` en el backend
 * (`WhatsappChatController::index`): una búsqueda de puros espacios no filtra nada.
 *
 * Mira el TEXTO escrito (`search_query` se commitea en cada tecla), no el filtro que ya se aplicó: este llega ~400 ms
 * después, con el debounce de `ChatSearch.vue`. Cuando difieren no pasa nada grave, porque la búsqueda que corre a
 * continuación recarga la lista entera. Con algo escrito la bandeja es (o está por ser) un resultado de búsqueda y no
 * la lista de todos los chats.
 *
 * @param {Object} state
 * @returns {boolean}
 */
function hay_busqueda_activa(state) {
	return String(state.search_query || '').trim() !== ''
}

/**
 * Store del módulo WhatsApp (grupo 137, Prompt 06): lista de chats + conversación abierta.
 *
 * No usa el factory `__base_store` porque el módulo no es un ABM estándar (filtros, tabla,
 * paginación clásica): es una bandeja de chats + una conversación con paginación propia de
 * mensajes, muy similar en espíritu a `store/message.js` (chat de la tienda online) pero
 * apuntando a los endpoints reales de `whatsapp-chats` (ver `WhatsappChatController` en
 * empresa-api).
 *
 * Contrato de API (confirmado contra empresa-api, grupo 137, Prompts 01-05):
 * - GET    whatsapp-chats?q=              -> { models: [...] }              (chat con client, user)
 * - GET    whatsapp-chats/{id}/messages    -> { models: paginator }          (page/per_page, DESC por created_at)
 * - POST   whatsapp-chats                  -> { model }                     (phone, client_id)
 * - POST   whatsapp-chats/{id}/messages    -> { model }                     (body) | 422 { code: 'fuera_de_ventana' }
 * - POST   whatsapp-chats/{id}/send-template -> { model }                   (template_id, variables[])
 * - PUT    whatsapp-chats/{id}/toggle-ai   -> { model }
 * - PUT    whatsapp-chats/{id}/link-client -> { model }                     (client_id o null)
 * - PUT    whatsapp-chats/{id}/read        -> { model }
 * - POST   whatsapp-chats/{id}/suggest     -> { suggestion, model, chat: { id, estado_pendiente } }
 * - POST   whatsapp-chats/{id}/summary     -> { summary }
 *
 * Contrato agregado en la misión sugerencia-ia-como-borrador (29/9/2026): la sugerencia de la IA
 * deja de ser un texto suelto para el composer y pasa a persistirse como una respuesta
 * `a_confirmar` más (ver `suggest()` acá abajo, que ahora hace lo mismo que ya hacían las
 * respuestas automáticas del agente: aparece como burbuja pendiente, hay que confirmarla o
 * editarla antes de que salga).
 * - PUT    whatsapp-chats/messages/{message_id} -> { model } (body opcional; sin él, pausa el
 *                                             auto-envío sin tocar el texto) | 404 | 422
 *                                             { code: 'ya_en_envio' | 'ya_no_esta_pendiente' } |
 *                                             422 { message } (validación de `body`)
 * - GET    whatsapp-chats/resumen          -> { mensajes_por_aprobar, chats_esperando_aprobacion }
 *
 * Contrato agregado en la misión patch-chat-nuevo-en-vivo (16/10/2026): un cliente que escribe por primera vez
 * llega por broadcast como un chat que la bandeja no tiene todavía, y el payload liviano no alcanza para armar su fila.
 * - GET    whatsapp-chats/{id}              -> { model } con la forma de una fila del índice (client, estado_pendiente,
 *                                             follow_up*) | 404. Una API que todavía no lo tiene da 404 y el store pide el
 *                                             índice entero en su lugar (ver `traerChatNuevo`).
 *
 * Contrato agregado en la misión senal-pedidos-y-consultas-del-agente (16/10/2026): cuando el agente arma
 * un pedido o promete "lo consulto y te confirmo", el chat queda marcado hasta que una persona lo atienda.
 * Todo opcional: contra una API que no lo manda, no se dibuja nada.
 * - chat.follow_up ('pedido' | 'consulta' | null), chat.follow_up_note, chat.follow_up_at: en el índice, en
 *   el modelo del chat y en el `chat` liviano del broadcast `WhatsappChatUpdated`.
 * - message.ai_follow_up / message.ai_follow_up_note: lo que el modelo marcó en ESE mensaje del agente.
 * - GET    whatsapp-chats/resumen          -> además { chats_con_seguimiento, pedidos_para_confirmar,
 *                                             consultas_pendientes }
 * - PUT    whatsapp-chats/{id}/resolve-follow-up -> { model } (idempotente) | 404
 *
 * Contrato agregado en la misión whatsapp-agente (confirmado contra empresa-api):
 * - POST   whatsapp-bot/simulate-inbound   -> 201 { model } (phone, body) | 403 no dueño | 429 throttle 10/min
 * - PUT    whatsapp-chats/messages/{id}/confirm -> { model } | 422 { code: 'ya_en_envio' | 'ya_no_esta_pendiente' | 'fuera_de_ventana' | 'envio_fallido' }
 * - DELETE whatsapp-chats/messages/{id}    -> { message } | 422 { code: 'ya_en_envio' | 'ya_no_esta_pendiente' }
 *
 * Contrato agregado en la misión whatsapp-sidebar-multimedia (confirmado contra empresa-api):
 * - POST   whatsapp-chats/{id}/media       -> 201 { model, enviado } (multipart: file, caption)
 *                                             | 422 { code: 'fuera_de_ventana' } | 422 { message } (tipo o tamaño)
 */
export default {
	namespaced: true,
	state: {
		model_name: 'whatsapp_chat',

		// Chats del owner autenticado, ya ordenados por último mensaje (lo devuelve así el backend).
		chats: [],
		// true mientras se pide GET whatsapp-chats.
		loading_chats: false,
		// true una vez que la bandeja se pidió al menos una vez con éxito. Antes de eso `chats` está vacío porque
		// nadie abrió el módulo, no porque no haya chats: un aviso en vivo de un chat «desconocido» no significa nada
		// (la primera carga lo va a traer), y pedirlo sería un GET inútil por cada mensaje que llegue estando en otra pantalla.
		chats_cargados: false,
		// Texto de búsqueda actual (pega a `?q=`).
		search_query: '',

		// Id del chat abierto en el panel de conversación (null = ninguno seleccionado).
		selected_chat_id: null,

		// Mensajes del chat abierto, en orden cronológico ascendente (el más viejo primero) para renderizar.
		messages: [],
		// true mientras se pide la primera página de mensajes de un chat recién abierto.
		loading_messages: false,
		// true mientras se pide una página anterior (scroll infinito hacia arriba).
		loading_more_messages: false,
		// Página actual ya cargada de mensajes (1 = la más reciente).
		messages_page: 1,
		// Última página disponible (según el paginator de Laravel); null hasta la primera carga.
		messages_last_page: null,

		/*
			El sidebar de conversación se abre y se cierra desde acá, y no con una prop del
			componente, porque este store es un singleton: hay UNA sola `selected_chat_id` y UN
			solo array `messages` en toda la aplicación. Una prop `chat` sería una segunda fuente
			de verdad para lo mismo. Además el botón de Compradores despacha desde
			`mixins/model_functions.js`, donde no hay componente ni template en el que colgar una
			prop. Es el mismo camino que ya usa el asistente IA (`ai_chat.panel_abierto`).
		*/
		sidebar_abierto: false,
		// URL de la imagen que se está mirando a pantalla completa (null = visor cerrado).
		lightbox_url: null,

		/*
			Texto que el que abrió la conversación quiere dejar cargado en el composer (hoy: el
			mensaje de una oferta). `{chat_id, texto}` o null.

			Lleva el `chat_id` adentro porque entre que se deja y se lee puede haber un POST de
			por medio, y el composer tiene que poder confirmar que el borrador es de la
			conversación que está mirando.

			🔴 QUÉ PASA DE VERDAD CON ESTE VALOR, que hasta el 17/8/2026 este comentario contaba
			mal. Decía "es de UN SOLO USO: el composer lo consume y lo borra, así que no puede
			reaparecer al volver a este chat": lo segundo era mentira. `tomar_borrador()` se
			llamaba solo desde el `created()` y desde el watch de `chat_id`, y cuando el sidebar
			YA estaba abierto en ese mismo chat no corría ninguno de los dos (el componente ya
			existe y `selected_chat_id` no cambia de valor, así que Vue no dispara el watch). El
			borrador quedaba vivo en el state y aparecía escrito minutos después, la próxima vez
			que el operador saliera de ese chat y volviera.

			Hoy sí es de un solo uso, y es de un solo uso porque el composer lo mira en LOS TRES
			momentos en que puede llegar (ver el docblock de `tomar_borrador()` en
			`conversation/Composer.vue`). Además `abrirChat` lo pisa —con el borrador nuevo o
			con null— en cada apertura, así que ni siquiera un borrador que nadie llegó a
			consumir puede sobrevivir a la apertura siguiente.

			Lo que sí era verdad desde el principio, y lo sigue siendo: no se puede filtrar a
			otro chat. El composer solo se lo queda si el `chat_id` del borrador es el que tiene
			abierto.
		*/
		borrador: null,

		// Interruptor de "modo simulación" del chat abierto (misión whatsapp-mejoras-interfaz,
		// 15/9/2026). Solo controla si `SimulatedMessageComposer.vue` dibuja la viñeta editable
		// al pie de la conversación — NO es lo mismo que el getter `chat_en_simulacion` de más
		// abajo, que refleja si el ÚLTIMO ENTRANTE ya quedó marcado como simulado en la base.
		// Prender este interruptor no simula nada por sí solo: recién se simula (y con eso se
		// prende `chat_en_simulacion`) cuando el operador manda el primer mensaje por esa
		// viñeta. Se resetea a `false` en cada cambio de chat (ver `Header.vue`, watch de
		// `chat_id`), para no dejarlo prendido en la conversación equivocada.
		simulando_en_vivo: false,

		/*
			Contadores para el badge del ítem "WhatsApp" del menú lateral y para lo que pida
			mostrar la cantidad de sugerencias esperando aprobación fuera de la bandeja (misión
			sugerencia-ia-como-borrador, 29/9/2026). Los pide SidebarHost.vue apenas el módulo
			está habilitado y los refresca en cada novedad en vivo (ver getResumen()).
		*/
		resumen: {
			mensajes_por_aprobar: 0,
			chats_esperando_aprobacion: 0,
			// Misión senal-pedidos-y-consultas-del-agente: chats con un pedido o una consulta que el
			// agente dejó para que una persona atienda. Suman al número del menú; contra una API
			// que todavía no los manda quedan en 0 y el menú sigue siendo el de siempre.
			chats_con_seguimiento: 0,
			pedidos_para_confirmar: 0,
			consultas_pendientes: 0,
			// Misión errores-whatsapp-resumen: grupo «Errores» del tablero. `errores_disponible` es false
			// contra una API que todavía no los manda (entonces no se pinta el grupo ni suma al menú).
			errores_disponible: false,
			errores_sin_ver: 0,
			errores_por_tipo: [],
		},
	},
	mutations: {
		setLoadingChats(state, value) {
			state.loading_chats = value
		},
		/**
		 * Reemplaza la bandeja con la respuesta de `GET whatsapp-chats`.
		 *
		 * El progreso del agente (`ai_progress*`) pasa por `aplicar_progreso_ia`: se calcula el deadline de la
		 * espera y se conserva el estado local de cada chat cuando el snapshot trae un progreso más viejo que
		 * el que la bandeja ya conocía (snapshot tardío). Contra una API sin esos campos no cambia nada.
		 */
		setChats(state, value) {
			let ahora = Date.now()
			let anteriores = {}
			state.chats.forEach(c => {
				anteriores[c.id] = c
			})
			state.chats = (value || []).map(chat => {
				let anterior = anteriores[chat.id]
				return Object.assign(claves_de_progreso_de(anterior), aplicar_progreso_ia(anterior, chat, ahora))
			})
			// Solo se llama con la respuesta de `GET whatsapp-chats`: la bandeja ya se cargó.
			state.chats_cargados = true
		},
		setSearchQuery(state, value) {
			state.search_query = value
		},
		/**
		 * Inserta o actualiza un chat en la bandeja y reordena por `last_message_at` (más reciente primero),
		 * igual que hace el índice del backend.
		 */
		upsertChat(state, chat) {
			if (!chat || !chat.id) {
				return
			}
			let index = state.chats.findIndex(c => c.id == chat.id)
			if (index == -1) {
				state.chats.unshift(aplicar_progreso_ia(null, chat, Date.now()))
			} else {
				// Merge superficial: conserva props que el payload liviano del broadcast no manda (ej: client).
				// El progreso del agente no retrocede (turno ni fase): ver `aplicar_progreso_ia`.
				state.chats.splice(index, 1, Object.assign({}, state.chats[index], aplicar_progreso_ia(state.chats[index], chat, Date.now())))
			}
			state.chats.sort((a, b) => {
				return new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0)
			})
		},
		/**
		 * Aplica el payload liviano de `WhatsappChatUpdated` (id/unread_count/last_message_at/
		 * estado_pendiente, ver el evento en empresa-api) sin pisar el resto de props (client,
		 * phone, display_name, ai_enabled) que ese evento no manda.
		 *
		 * 🔴 SOLO ACTUALIZA UN CHAT QUE YA ESTÁ EN LA BANDEJA (el `if (index != -1)` no inserta), y
		 * así tiene que seguir: el payload liviano no trae `client`/`phone`/`display_name`, así que
		 * insertar acá dejaría una fila a medias (nombre equivocado, cabecera sin ficha).
		 *
		 * Un cliente que escribe por PRIMERA VEZ dispara el mismo evento para un chat que todavía no
		 * existe en `state.chats`. De ese caso se ocupa la acción `aplicarBroadcastDeChat`, que es la
		 * puerta del broadcast: si el chat es conocido llega acá, y si no lo pide al backend
		 * (`traerChatNuevo`) y lo inserta con la fila completa. Hasta la misión patch-chat-nuevo-en-vivo
		 * (16/10/2026) ese caso no hacía nada y la fila, la tarjeta roja y el pedido del agente aparecían
		 * recién al recargar el módulo.
		 */
		patchChatFromBroadcast(state, chat_patch) {
			let index = state.chats.findIndex(c => c.id == chat_patch.id)
			if (index != -1) {
				// El progreso del agente no retrocede (turno ni fase): ver `aplicar_progreso_ia`.
				state.chats.splice(index, 1, Object.assign({}, state.chats[index], aplicar_progreso_ia(state.chats[index], chat_patch, Date.now())))
			}
			state.chats.sort((a, b) => {
				return new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0)
			})
		},
		/**
		 * Apaga en la bandeja el seguimiento (pedido o consulta del agente) de un chat, sin esperar el
		 * broadcast. Lo usan los envíos manuales que SALIERON: una persona le escribió al cliente y el
		 * backend ya apagó la marca (`WhatsappChatHelper::store_outbound_message()`). Se espeja acá porque
		 * hay entornos sin broadcast (Echo caído, el slot con BROADCAST_DRIVER=log) y, sin esto, el menú
		 * bajaba por `getResumen` pero la tarjeta, el chip y la franja quedaban hasta recargar.
		 * Mismo criterio que ya espejan `estado_pendiente` y las respuestas pendientes en estas acciones.
		 *
		 * @param {number} chat_id
		 */
		clearChatFollowUp(state, chat_id) {
			let index = state.chats.findIndex(c => c.id == chat_id)
			// Solo si el chat ya trae el campo: contra una API vieja no existe y agregarlo haría que
			// `follow_up_soportado` creyera que la API lo manda (y mostraría las tarjetas violetas en 0).
			if (index != -1 && 'follow_up' in state.chats[index]) {
				state.chats.splice(index, 1, Object.assign({}, state.chats[index], {
					follow_up: null,
					follow_up_note: null,
					follow_up_at: null,
				}))
			}
		},
		setSelectedChatId(state, id) {
			state.selected_chat_id = id
		},
		setMessages(state, value) {
			state.messages = value || []
		},
		/**
		 * Antepone una página más vieja de mensajes (scroll infinito hacia arriba).
		 */
		prependMessages(state, value) {
			state.messages = (value || []).concat(state.messages)
		},
		/**
		 * Agrega un mensaje nuevo al final (mensaje recién enviado o recibido por broadcast).
		 */
		appendMessage(state, message) {
			state.messages.push(message)
		},
		/**
		 * Actualiza un mensaje existente por id (ej: cambio de `delivery_status` por webhook de estado).
		 * Si no existe todavía en la conversación abierta, no hace nada.
		 */
		patchMessage(state, message) {
			let index = state.messages.findIndex(m => m.id == message.id)
			if (index != -1) {
				state.messages.splice(index, 1, Object.assign({}, state.messages[index], message))
			}
		},
		/**
		 * Agrega el mensaje que el propio operador acaba de mandar (`sendMessage`, `sendMedia`,
		 * `sendTemplate`) — o lo actualiza en vez de duplicarlo, si el broadcast ya lo había
		 * agregado antes de que volviera la respuesta del POST.
		 *
		 * 🔴 POR QUÉ HACE FALTA ESTO Y `appendMessage` A SECAS NO ALCANZA.
		 * `WhatsappChatUpdated` (empresa-api) es `ShouldBroadcastNow`: sale hacia Pusher DENTRO
		 * del mismo request que crea el mensaje, antes de que el controller arme la respuesta
		 * HTTP (que todavía tiene que pedir `fullModel()`). En la práctica, el broadcast le
		 * suele llegar al MISMO navegador que mandó el POST antes de que la propia promesa de
		 * ese POST resuelva. `SidebarHost.vue::on_whatsapp_chat_updated()` ya deduplica por id
		 * de su lado (si el mensaje ya está, hace `patchMessage` en vez de `appendMessage`), pero
		 * eso no alcanza si el que llega SEGUNDO es el `.then()` del propio envío: ahí no había
		 * ningún chequeo, así que el mismo id se agregaba una segunda vez.
		 *
		 * El síntoma en pantalla: dos burbujas idénticas, una como "Vos" (el mensaje que llegó
		 * por broadcast, sin `sent_by_user` cargado — ver `WhatsappChatUpdated::broadcastWith()`,
		 * que manda el modelo recién creado, sin relaciones) y otra con el nombre real del
		 * empleado (la respuesta del POST, que sí trae `sent_by_user` porque pasa por
		 * `fullModel()`). Detectado el 28/9/2026, reportado por Lucas probando el módulo con
		 * "Simulación" activa — pero la carrera no depende de la simulación: pasa con cualquier
		 * mensaje saliente en el que el broadcast le gane la carrera a la respuesta del propio
		 * POST.
		 *
		 * Mismo patrón que ya usa `simulateInbound()` para el caso equivalente del lado del
		 * mensaje entrante simulado (dedup por id antes de agregar).
		 */
		appendOrPatchSentMessage(state, message) {
			let index = state.messages.findIndex(m => m.id == message.id)
			if (index != -1) {
				state.messages.splice(index, 1, Object.assign({}, state.messages[index], message))
			} else {
				state.messages.push(message)
			}
		},
		/**
		 * Saca un mensaje de la conversación abierta: el backend BORRA la fila cuando se
		 * descarta una respuesta del agente (`DELETE whatsapp-chats/messages/{id}`), así que
		 * acá no hay nada que actualizar, hay que sacarlo.
		 */
		removeMessage(state, message_id) {
			state.messages = state.messages.filter(m => m.id != message_id)
		},
		/**
		 * Saca de la conversación abierta TODAS las respuestas del agente que estaban esperando
		 * confirmación (`ai_status = 'a_confirmar'`).
		 *
		 * Espeja lo que hace `WhatsappChatHelper::discard_pending_ai_messages()` en el backend:
		 * cada vez que una persona interviene en el chat —contesta a mano, manda una plantilla o
		 * apaga la IA— esas filas se BORRAN, para que la IA no crea que ya contestó y para que
		 * nadie vea en la conversación un mensaje que el cliente jamás recibió. El broadcast de
		 * ese borrado viaja sin mensaje adjunto (no se puede "actualizar" una fila que ya no
		 * existe), así que sin este espejo el globo pendiente quedaba colgado en pantalla hasta
		 * recargar.
		 */
		removePendingAiMessages(state) {
			state.messages = state.messages.filter(m => m.ai_status != 'a_confirmar')
		},
		/**
		 * Reemplaza en la conversación abierta la sugerencia recién generada por `suggest()`:
		 * saca cualquier OTRA fila `a_confirmar` (el backend ya las descartó antes de crear
		 * esta, D2 del plan de la misión) y agrega o actualiza la nueva por id.
		 *
		 * 🔴 Por qué no alcanza con `removePendingAiMessages` + `appendMessage` a secas, que es
		 * lo que hacen el resto de las acciones que descartan pendientes. Acá se CREA una fila
		 * nueva en el mismo request que descarta las viejas, y esa fila nueva TAMBIÉN nace con
		 * `ai_status = 'a_confirmar'` — si el broadcast de `WhatsappChatUpdated` le gana la
		 * carrera a esta respuesta (mismo patrón que ya documenta `appendOrPatchSentMessage`) y
		 * ya la agregó al array, un `removePendingAiMessages` corrido después se la comería a
		 * ELLA también, porque no sabe distinguirla de las viejas. Filtrando "menos la que
		 * tiene este id" se sacan las viejas sin arriesgar la nueva, venga por el camino que
		 * venga.
		 */
		replacePendingAiMessage(state, message) {
			// Guarda defensiva: `suggest()` ya no llama a esto si la respuesta no trae `model`
			// (API vieja, ver su docblock en `actions`), pero la mutation queda a salvo igual de
			// un `message` nulo en vez de reventar en `message.id`.
			if (!message || !message.id) {
				return
			}
			state.messages = state.messages.filter(m => m.ai_status != 'a_confirmar' || m.id == message.id)
			let index = state.messages.findIndex(m => m.id == message.id)
			if (index != -1) {
				state.messages.splice(index, 1, Object.assign({}, state.messages[index], message))
			} else {
				state.messages.push(message)
			}
		},
		setLoadingMessages(state, value) {
			state.loading_messages = value
		},
		setLoadingMoreMessages(state, value) {
			state.loading_more_messages = value
		},
		setMessagesPage(state, value) {
			state.messages_page = value
		},
		setMessagesLastPage(state, value) {
			state.messages_last_page = value
		},
		setSidebarAbierto(state, value) {
			state.sidebar_abierto = !!value
		},
		/**
		 * Abre (con una URL) o cierra (con null) el visor de imagen a pantalla completa.
		 */
		setLightboxUrl(state, value) {
			state.lightbox_url = value || null
		},
		/**
		 * Deja (con `{chat_id, texto}`) o consume (con null) el borrador del composer.
		 *
		 * @param {Object|null} value
		 */
		setBorrador(state, value) {
			state.borrador = value || null
		},
		setSimulandoEnVivo(state, value) {
			state.simulando_en_vivo = Boolean(value)
		},
		/**
		 * Pisa los contadores de "mensajes/chats esperando aprobación" con lo que devolvió
		 * `GET whatsapp-chats/resumen`. Con `Number(...) || 0` por las dudas de que el backend
		 * mande null en vez del entero (misma cautela que ya usa `online_menu_alert_count`
		 * sobre `tienda_mensajes.resumen`).
		 */
		setResumen(state, value) {
			state.resumen = {
				mensajes_por_aprobar: Number(value && value.mensajes_por_aprobar) || 0,
				chats_esperando_aprobacion: Number(value && value.chats_esperando_aprobacion) || 0,
				chats_con_seguimiento: Number(value && value.chats_con_seguimiento) || 0,
				pedidos_para_confirmar: Number(value && value.pedidos_para_confirmar) || 0,
				consultas_pendientes: Number(value && value.consultas_pendientes) || 0,
				// Errores de WhatsApp (misión errores-whatsapp-resumen): con payload viejo, false / 0 / [].
				errores_disponible: Boolean(value && value.errores_disponible),
				errores_sin_ver: Number(value && value.errores_sin_ver) || 0,
				errores_por_tipo: value && Array.isArray(value.errores_por_tipo) ? value.errores_por_tipo : [],
			}
		},
	},
	getters: {
		/**
		 * Chat abierto en el panel de conversación (null si no hay ninguno seleccionado).
		 */
		selected_chat(state) {
			if (!state.selected_chat_id) {
				return null
			}
			return state.chats.find(c => c.id == state.selected_chat_id) || null
		},
		/**
		 * El chat abierto está en modo simulación: su último mensaje entrante lo inyectó el
		 * dueño desde "Simular mensaje" y no lo escribió el cliente.
		 *
		 * Mientras esté así, el backend FRENA todo envío de texto o documento hacia WhatsApp
		 * (`WhatsappBotSendService::chat_en_simulacion()`): la fila se guarda igual y se ve en
		 * la conversación, pero al cliente no le llega nada. Es lo que el composer y las
		 * burbujas tienen que avisar.
		 *
		 * 🔴 Se mira PRIMERO el último entrante ya cargado en la conversación y recién después
		 * la columna `last_inbound_simulated` del chat, y el orden no es un detalle: el
		 * broadcast `WhatsappChatUpdated` manda un chat liviano (solo id, unread_count y
		 * last_message_at) que NO trae esa columna, así que cuando el cliente escribe de verdad
		 * y el chat sale de simulación, la marca del chat se queda vieja hasta la próxima
		 * recarga de la bandeja. El mensaje, en cambio, viaja entero con su `is_simulated`, así
		 * que mirándolo a él la conversación abierta se corrige sola.
		 *
		 * Las comparaciones van con `==` a propósito: `is_simulated` llega booleano (está
		 * casteado en el modelo) pero `last_inbound_simulated` no lo está y puede llegar como
		 * 0/1. Con `==` los dos casos salen bien, y `'0'` —que sería `true` con `!!`— también.
		 */
		chat_en_simulacion(state, getters) {
			for (let i = state.messages.length - 1; i >= 0; i--) {
				if (state.messages[i].direction == 'in') {
					return state.messages[i].is_simulated == 1
				}
			}
			let chat = getters.selected_chat
			return !!chat && chat.last_inbound_simulated == 1
		},
		/**
		 * Cantidad de chats sin responder (tarjeta roja del tablero, misión
		 * whatsapp-tablero-clientes). `estado_pendiente` ya viene resuelto por el backend
		 * (`WhatsappChatHelper::attach_estados_pendientes()` en el índice, y el broadcast en
		 * vivo) con la prioridad aplicada: un chat con un mensaje esperando aprobación NUNCA
		 * cuenta acá también, aunque el cliente le haya escrito último.
		 */
		chats_sin_responder_count(state) {
			return state.chats.filter(c => !c.is_test && c.estado_pendiente == 'sin_responder').length
		},
		/**
		 * Cantidad de chats con una respuesta de la IA generada y esperando que el negocio la
		 * apruebe (tarjeta amarilla del tablero).
		 */
		chats_esperando_aprobacion_count(state) {
			return state.chats.filter(c => !c.is_test && c.estado_pendiente == 'esperando_aprobacion').length
		},
		/**
		 * La API ya manda el seguimiento (`follow_up`) en los chats. Contra una API vieja el campo ni existe y
		 * las tarjetas violetas del tablero mostrarían un «0» engañoso: con este getter el tablero las
		 * esconde. Sin chats todavía no hay forma de saberlo y se muestran.
		 */
		follow_up_soportado(state) {
			return state.chats.length == 0 || state.chats.some(c => 'follow_up' in c)
		},
		/**
		 * Cantidad de chats donde el agente dejó un PEDIDO armado para que una persona lo confirme
		 * (tarjeta violeta del tablero, misión senal-pedidos-y-consultas-del-agente). Sale de
		 * `chat.follow_up`, que viaja por chat desde el índice y se mantiene al día por el broadcast
		 * `WhatsappChatUpdated`; es un eje APARTE de `estado_pendiente`, así que un chat puede contar
		 * acá y además en "sin responder" a la vez.
		 */
		chats_con_pedido_count(state) {
			return state.chats.filter(c => !c.is_test && c.follow_up == 'pedido').length
		},
		/**
		 * Cantidad de chats donde el agente prometió "lo consulto y te confirmo" y todavía nadie
		 * atendió (tarjeta violeta del tablero). Mismo criterio que `chats_con_pedido_count`.
		 */
		chats_con_consulta_count(state) {
			return state.chats.filter(c => !c.is_test && c.follow_up == 'consulta').length
		},
		/**
		 * Cantidad de chats con actividad en el día de hoy (tarjeta verde del tablero).
		 *
		 * Mismo criterio "es de hoy" que ya usa `ChatRow.vue::format_time()` sobre
		 * `last_message_at`: si el ÚLTIMO mensaje del chat (entrante o saliente) fue hoy, hubo
		 * conversación hoy — no hace falta mirar la tabla de mensajes completa.
		 */
		chats_hoy_count(state) {
			return state.chats.filter(c => !c.is_test && c.last_message_at && moment(c.last_message_at).isSame(moment(), 'day')).length
		},
	},
	actions: {
		/**
		 * Carga la bandeja de chats (respeta `state.search_query`).
		 *
		 * @param {Object} [opciones]
		 * @param {boolean} [opciones.silent] Recarga SIN prender «Cargando chats...» (que reemplaza la lista
		 *                                    entera) y sin carteles de error: es el respaldo de fondo de
		 *                                    `traerChatNuevo`, que el operador no pidió.
		 */
		getChats({ commit, state }, opciones) {
			let silent = !!(opciones && opciones.silent)
			// Búsqueda con la que sale el pedido: ver más abajo por qué la recarga silenciosa la compara al volver.
			let q_del_pedido = state.search_query || ''
			if (!silent) {
				commit('setLoadingChats', true)
			}
			return axios.get('/api/whatsapp-chats', Object.assign({
				params: {
					q: q_del_pedido,
				},
			}, silent ? OPCIONES_DE_FONDO : {}))
				.then(res => {
					if (!silent) {
						commit('setLoadingChats', false)
					}
					// 🔴 Una recarga silenciosa que salió SIN búsqueda no puede pisar una búsqueda que el operador
					// escribió y aplicó mientras volvía: dejaría la lista completa con el texto de la búsqueda en el
					// input. La que pidió el operador (no silenciosa) sí se aplica siempre.
					if (silent && (state.search_query || '') !== q_del_pedido) {
						return
					}
					commit('setChats', res.data.models)
				})
				.catch(err => {
					if (!silent) {
						commit('setLoadingChats', false)
					}
					console.log(err)
				})
		},
		/**
		 * Puerta de entrada del broadcast `WhatsappChatUpdated` a la bandeja (la usa `SidebarHost.vue`).
		 *
		 * - Chat que la bandeja ya tiene → `patchChatFromBroadcast`, como siempre (mezcla el payload liviano
		 *   sin pisar `client`, `phone`, etc.).
		 * - Chat que NO tiene (un cliente que escribe por PRIMERA VEZ) → lo pide al backend con
		 *   `traerChatNuevo`, porque el payload liviano no alcanza para armar la fila.
		 *
		 * El chat desconocido se IGNORA en dos casos, a propósito:
		 * 1. La bandeja nunca se cargó (`chats_cargados` en false): nadie abrió el módulo, la primera carga trae
		 *    todo y pedirlo ahora sería un GET por cada mensaje que llegue estando en cualquier otra pantalla.
		 * 2. Hay una búsqueda activa: la bandeja es un resultado de búsqueda y un chat que no está puede ser
		 *    simplemente uno que no coincide. Insertarlo metería filas que no corresponden; el que sabe si
		 *    coincide es el backend, y se va a enterar cuando se cambie o se limpie la búsqueda.
		 *
		 * @param {Object} chat_patch El `chat` liviano del broadcast ({ id, unread_count, last_message_at, estado_pendiente, follow_up* }).
		 * @returns {Promise|undefined} Con un chat desconocido que se pide: la promesa de `traerChatNuevo` (los avisos
		 *                              que llegan con el pedido en vuelo solo se anotan y resuelven al instante).
		 *                              En cualquier otro caso, `undefined`.
		 */
		aplicarBroadcastDeChat({ commit, dispatch, state }, chat_patch) {
			if (!chat_patch || !chat_patch.id) {
				return
			}
			// Si el chat tiene un pedido en vuelo (`traerChatNuevo`), este aviso es el más nuevo que se vio: se anota
			// SIEMPRE, también cuando el chat ya entró a la bandeja por otro camino (una recarga completa que ganó la
			// carrera). Cuando vuelva el GET, la fila que traiga puede ser más vieja que este aviso, y el que se
			// reaplica al final tiene que ser el último.
			let en_busqueda = chats_en_busqueda[chat_patch.id]
			if (en_busqueda) {
				en_busqueda.ultimo_aviso = chat_patch
			}
			let conocido = state.chats.some(c => c.id == chat_patch.id)
			if (conocido) {
				commit('patchChatFromBroadcast', chat_patch)
				return
			}
			if (!state.chats_cargados || hay_busqueda_activa(state)) {
				return
			}
			return dispatch('traerChatNuevo', chat_patch)
		},
		/**
		 * Pide al backend un chat que llegó por broadcast y la bandeja todavía no tiene, y lo inserta con la
		 * misma fila que arma el índice (`GET whatsapp-chats/{id}`: relación `client`, `estado_pendiente`,
		 * `follow_up*`). Con eso aparecen solos la fila, la tarjeta roja del tablero y, si el primer mensaje
		 * terminó en pedido, la tarjeta violeta, el chip y la franja.
		 *
		 * - Un solo pedido en vuelo por chat. Si mientras tanto llegan OTROS avisos del mismo chat (el cliente mandó
		 *   un segundo mensaje, contestó el agente), no se pueden aplicar —el chat todavía no está— y el GET que ya
		 *   salió puede reflejar un estado más viejo que ellos. Se anota el último y, apenas el chat entra a la bandeja,
		 *   se reaplica con `patchChatFromBroadcast`: así el resultado final es siempre el del aviso más nuevo, sin
		 *   un segundo GET que a su vez pudiera pisar un aviso posterior con una respuesta vieja. El GET solo aporta lo
		 *   que el aviso liviano no trae (`client`, `phone`, `display_name`, `ai_enabled`...).
		 * - Si el pedido falla (una API que todavía no tiene el endpoint contesta 404, se cortó la red, vence el
		 *   `timeout`, o contesta sin el chat) se cae al respaldo: recargar la bandeja en silencio. Es más pesado pero
		 *   deja el chat en pantalla igual.
		 * - Si mientras el pedido volaba el operador escribió una búsqueda, la fila no se inserta: la bandeja pasó a
		 *   ser un resultado de búsqueda (ver `aplicarBroadcastDeChat`).
		 *
		 * @param {Object} chat_patch El `chat` liviano del broadcast que descubrió el chat desconocido.
		 * @returns {Promise} Resuelve (sin valor) al terminar; nunca rechaza.
		 */
		traerChatNuevo({ commit, dispatch, state }, chat_patch) {
			let chat_id = chat_patch.id
			let entrada = chats_en_busqueda[chat_id]
			if (entrada) {
				entrada.ultimo_aviso = chat_patch
				return Promise.resolve()
			}
			entrada = { ultimo_aviso: null }
			chats_en_busqueda[chat_id] = entrada
			// Cierra el pedido: saca la anotación y reaplica el último aviso que llegó mientras volaba (el más nuevo que
			// se vio). Va por las DOS salidas de la cadena (`.then(cerrar, cerrar)`) para que ningún rechazo inesperado
			// deje al chat anotado «en búsqueda» para siempre, que es lo que lo dejaría sin volver a pedirse jamás.
			let cerrar = () => {
				let ultimo_aviso = entrada.ultimo_aviso
				delete chats_en_busqueda[chat_id]
				if (ultimo_aviso && state.chats.some(c => c.id == chat_id)) {
					commit('patchChatFromBroadcast', ultimo_aviso)
				}
			}
			return axios.get('/api/whatsapp-chats/' + chat_id, OPCIONES_DE_FONDO)
				.then(res => {
					if (!res.data || !res.data.model) {
						throw new Error('GET whatsapp-chats/' + chat_id + ' contestó sin el chat')
					}
					// Solo se inserta si el chat sigue sin estar: si una recarga completa lo trajo mientras tanto, la fila
					// de este GET puede ser más vieja que lo que ya tiene la bandeja y la pisaría (el `Object.assign` de
					// `upsertChat`). Y tampoco con algo escrito en el buscador (ver `aplicarBroadcastDeChat`).
					if (!hay_busqueda_activa(state) && !state.chats.some(c => c.id == chat_id)) {
						commit('upsertChat', res.data.model)
					}
				})
				.catch(err => {
					console.log(err)
					return dispatch('recargarBandejaDeRespaldo')
				})
				.then(cerrar, cerrar)
		},
		/**
		 * Respaldo de `traerChatNuevo`: recarga la bandeja entera en silencio. Una sola a la vez para toda la
		 * bandeja (ver `recarga_de_respaldo`): los que lleguen mientras corre comparten su promesa.
		 *
		 * Si llega otro pedido con la recarga en vuelo, esa recarga pudo salir ANTES de que naciera el chat que ahora
		 * la pide: al terminar se hace una más (`recarga_de_respaldo_pendiente`), y la promesa que reciben todos recién
		 * resuelve cuando termina esa última. Sin esto el chat quedaba sin fila hasta su próximo aviso, que puede no
		 * llegar nunca (la IA en modo manual, un único mensaje).
		 *
		 * @returns {Promise} Resuelve (sin valor) cuando termina la recarga (y la repetición, si hizo falta); nunca rechaza.
		 */
		recargarBandejaDeRespaldo({ dispatch }) {
			if (recarga_de_respaldo) {
				recarga_de_respaldo_pendiente = true
				return recarga_de_respaldo
			}
			// Por las dos salidas, igual que `cerrar` de `traerChatNuevo`: la variable no puede quedar con una promesa vieja.
			let terminar = () => {
				recarga_de_respaldo = null
				if (recarga_de_respaldo_pendiente) {
					recarga_de_respaldo_pendiente = false
					return dispatch('recargarBandejaDeRespaldo')
				}
			}
			recarga_de_respaldo = dispatch('getChats', { silent: true }).then(terminar, terminar)
			return recarga_de_respaldo
		},
		/**
		 * Crea (o recupera, si ya existía) un chat por teléfono.
		 *
		 * @param {Object} payload { phone, client_id }
		 * @returns {Promise} resuelve con el chat creado/existente.
		 */
		createChat({ commit }, payload) {
			return axios.post('/api/whatsapp-chats', payload)
				.then(res => {
					commit('upsertChat', res.data.model)
					return res.data.model
				})
		},
		/**
		 * Deja el sidebar abierto y parado en una conversación. Es la única puerta de entrada
		 * al sidebar desde el resto del sistema (bandeja, Clientes, Pedidos, Compradores).
		 *
		 * 🔴 Acá NO se cargan los mensajes ni se marca leído a propósito. Eso lo dispara el
		 * `watch` de `selected_chat_id` que vive adentro de `conversation/Index.vue`: si la
		 * carga la hiciera cada quien que selecciona un chat, volveríamos a tener el trío
		 * `setSelectedChatId` + `setMessages([])` + `getMessages()` copiado en cada llamador —
		 * que es exactamente el acoplamiento que este refactor viene a sacar, y el motivo por
		 * el que entrar por link directo a /whatsapp/{id} abría la conversación vacía.
		 *
		 * Con `phone` no hace falta chequear antes si el chat existe: `createChat` es
		 * idempotente por teléfono (el backend busca por `user_id` + `phone` y solo crea si no
		 * lo encuentra), así que despachar y abrir alcanza.
		 *
		 * 🔴 EL PAYLOAD SE REARMA CAMPO POR CAMPO, ASÍ QUE UN CAMPO NUEVO HAY QUE AGREGARLO ACÁ
		 * TAMBIÉN. No es paranoia: `display_name` se agregó en los tres botones, en el mixin, en
		 * la validación del endpoint y en la columna, y aun así el contacto seguía apareciendo
		 * como un número pelado — porque esta función lo descartaba en silencio antes del POST.
		 * Si mañana se suma otro dato del contacto y solo se toca el botón, va a pasar lo mismo.
		 *
		 * @param {Object} payload { chat_id } o { phone, client_id, display_name }
		 * @param {string} [payload.borrador] Texto para dejar escrito en el composer al abrir
		 *                                    (hoy: el mensaje de una oferta). NO viaja al backend.
		 * @returns {Promise} resuelve con el id del chat abierto.
		 */
		abrirChat({ commit, dispatch }, payload) {
			// El borrador se commitea ANTES de seleccionar el chat, en las dos ramas: el composer lo
			// busca tanto en su created() como en su watch de chat_id, y los dos corren después.
			if (payload.chat_id) {
				commit('setBorrador', payload.borrador ? {chat_id: payload.chat_id, texto: payload.borrador} : null)
				commit('setSelectedChatId', payload.chat_id)
				commit('setSidebarAbierto', true)
				return Promise.resolve(payload.chat_id)
			}
			let self_commit = commit
			let borrador = payload.borrador || ''
			// 🔴 `borrador` NO viaja en este POST: `WhatsappChatController::store()` espera phone,
			// client_id y display_name, y nada más. Es el mismo campo-por-campo que el docblock de
			// arriba avisa, mirado del otro lado: lo que va al backend se elige a mano, y lo que es
			// del front se queda acá.
			return dispatch('createChat', {
				phone: payload.phone,
				client_id: payload.client_id || null,
				display_name: payload.display_name || null,
			})
				.then(function (model) {
					self_commit('setBorrador', borrador ? {chat_id: model.id, texto: borrador} : null)
					self_commit('setSelectedChatId', model.id)
					self_commit('setSidebarAbierto', true)
					return model.id
				})
		},
		/**
		 * Abre la conversación en el sidebar SOLO si el agente la puede entregar de verdad; si
		 * no, manda el aviso por el link externo de WhatsApp, que es el camino que siempre
		 * funcionó.
		 *
		 * 🔴 EL PORQUÉ, QUE ES TODO EL PUNTO DE ESTA ACCIÓN.
		 * El aviso de una oferta es un mensaje SALIENTE EN FRÍO: el comercio le escribe primero
		 * al cliente. Pero el agente sale por la Cloud API de Meta, y ahí un saliente en frío no
		 * se puede mandar: `WhatsappChatController::send_message()` corta con 422
		 * `fuera_de_ventana` cuando `is_within_service_window()` da false, y eso pasa SIEMPRE en
		 * un chat recién creado, porque `last_inbound_at` viene en null. O sea que abrir el
		 * sidebar con el mensaje escrito, tal cual, terminaba con el operador apretando Enter y
		 * comiéndose "pasaron más de 24 h desde el último mensaje del cliente", con el texto
		 * descartado. El link externo que este botón reemplazó abría el WhatsApp propio del
		 * comerciante y NO tiene esa restricción: el mensaje salía.
		 *
		 * Por eso el repliegue cubre DOS condiciones y no una: sin la extensión `agentes_ia` (eso
		 * lo decide el componente, que es el que tiene `hasExtencion`) O con la ventana de 24 h
		 * cerrada (eso se decide acá). El sidebar queda para cuando el mensaje va a salir.
		 *
		 * 🔴 LA VENTANA NO SE PUEDE SABER ANTES DE TENER EL CHAT, y por eso hay un POST de por
		 * medio aunque después no usemos el sidebar. `createChat` es idempotente por teléfono
		 * (el backend busca por `user_id` + `phone` y solo crea si no lo encuentra), así que
		 * pedirlo no duplica nada: deja la conversación armada para cuando el cliente conteste,
		 * y de paso devuelve el `last_inbound_at` que es lo único que contesta la pregunta.
		 * Si el POST falla, el aviso NO se pierde: se cae al link externo igual.
		 *
		 * @param {Object} payload
		 * @param {String} payload.phone Teléfono normalizado (solo dígitos).
		 * @param {Number|null} payload.client_id
		 * @param {String|null} payload.display_name
		 * @param {String} payload.borrador Texto a dejar escrito en el composer.
		 * @param {String} payload.url_externa El `whatsapp_url` de la oferta (el repliegue).
		 * @param {Window|null} payload.pestana Pestaña que el componente abrió en el click, para
		 *                                      esquivar el bloqueador de pop-ups (ver
		 *                                      `navegar_pestana()`).
		 * @returns {Promise} resuelve con {por_el_agente, link_bloqueado}. `link_bloqueado` es
		 *                    true cuando había que abrir la pestaña externa y el navegador no
		 *                    dejó: el que llama tiene que avisarlo en pantalla.
		 */
		abrirChatOLinkExterno({ dispatch }, payload) {
			let pestana = payload.pestana || null
			let url = payload.url_externa || ''
			let borrador = payload.borrador || ''
			return dispatch('createChat', {
				phone: payload.phone,
				client_id: payload.client_id || null,
				display_name: payload.display_name || null,
			})
				.catch(function (err) {
					// Un chat que no se pudo crear se trata igual que una ventana cerrada: no
					// hay agente posible, pero el aviso tiene que salir igual.
					console.log(err)
					return null
				})
				.then(function (model) {
					if (!ventana_de_24h_abierta(model)) {
						return {
							por_el_agente: false,
							link_bloqueado: !navegar_pestana(pestana, url),
						}
					}
					cerrar_pestana(pestana)
					return dispatch('abrirChat', {
						chat_id: model.id,
						borrador: borrador,
					})
						.then(function () {
							return {
								por_el_agente: true,
								link_bloqueado: false,
							}
						})
				})
		},
		/**
		 * Trae una página de mensajes del chat indicado.
		 * page=1 reemplaza la conversación (apertura de chat); page>1 antepone (scroll hacia arriba).
		 *
		 * @param {Object} payload { chat_id, page, silent }
		 * @param {boolean} payload.silent Recarga la página 1 SIN prender el indicador de carga.
		 *                                 Se usa para reconciliar la conversación con la base
		 *                                 (ver `Messages.vue`) cuando ya hay mensajes en
		 *                                 pantalla: con el indicador prendido la conversación
		 *                                 entera parpadeaba a "Cargando mensajes..." por una
		 *                                 recarga que el operador ni pidió.
		 */
		getMessages({ commit, state }, payload) {
			let chat_id = payload.chat_id
			let page = payload.page || 1
			let silent = !!payload.silent
			if (page == 1) {
				if (!silent) {
					commit('setLoadingMessages', true)
				}
			} else {
				commit('setLoadingMoreMessages', true)
			}
			return axios.get('/api/whatsapp-chats/' + chat_id + '/messages', {
				params: {
					page: page,
				},
			})
				.then(res => {
					if (state.selected_chat_id != chat_id) {
						return
					}
					let paginator = res.data.models
					// El backend devuelve DESC (más nuevo primero); para renderizar de arriba a abajo
					// se necesita orden cronológico ascendente, así que se invierte cada página.
					let chronological_chunk = paginator.data.slice().reverse()
					if (page == 1) {
						commit('setMessages', chronological_chunk)
						commit('setLoadingMessages', false)
					} else {
						commit('prependMessages', chronological_chunk)
						commit('setLoadingMoreMessages', false)
					}
					commit('setMessagesPage', paginator.current_page)
					commit('setMessagesLastPage', paginator.last_page)
				})
				.catch(err => {
					if (state.selected_chat_id == chat_id) {
						commit('setLoadingMessages', false)
						commit('setLoadingMoreMessages', false)
					}
					console.log(err)
				})
		},
		/**
		 * Envía un mensaje de texto libre. Si la ventana de 24 h está cerrada, el backend
		 * responde 422 con `code: 'fuera_de_ventana'` (el componente que llama decide qué mostrar).
		 *
		 * @param {Object} payload { chat_id, body }
		 */
		sendMessage({ commit, dispatch }, payload) {
			// `skip_navigation_cancel`: WhatsappSidebarHost es un panel global (App.vue); cambiar
			// de pantalla después de mandar es el uso normal y no tiene que cancelar el envío
			// (misión cartel-sin-conexion-accesorios, 18/9/2026).
			return axios.post('/api/whatsapp-chats/' + payload.chat_id + '/messages', {
				body: payload.body,
			}, { skip_navigation_cancel: true })
				.then(res => {
					// El backend descarta las respuestas del agente que esperaban confirmación
					// ANTES de mandar lo que escribió el operador (es una intervención humana:
					// si no, el cliente recibiría dos respuestas descoordinadas). Se espeja acá
					// porque esas filas ya no existen en la base.
					commit('removePendingAiMessages')
					// `appendOrPatchSentMessage` y no `appendMessage`: ver su docblock en
					// `mutations` — el broadcast de este mismo envío puede llegar antes que esta
					// respuesta y ya haber agregado el mensaje.
					commit('appendOrPatchSentMessage', res.data.model)
					// Si salió de verdad, el backend apagó el pedido/consulta que el agente había dejado en este chat.
					if (res.data.enviado !== false) {
						commit('clearChatFollowUp', payload.chat_id)
					}
					// Una respuesta pendiente menos (si había una): el badge del menú y la tarjeta
					// del tablero tienen que enterarse aunque nadie mire este chat en particular.
					dispatch('getResumen')
					return res.data.model
				})
		},
		/**
		 * Manda una foto o una nota de voz que el operador armó en el composer.
		 *
		 * Es el único envío del módulo que NO viaja como JSON: el archivo es binario, así que
		 * va en un `FormData` (multipart). El `Content-Type` con el boundary lo pone axios solo
		 * al detectar el FormData; declararlo a mano rompe el multipart porque el boundary se
		 * pierde.
		 *
		 * Devuelve `res.data` entero y no solo el modelo, a diferencia de `sendMessage`: el
		 * backend contesta `201 { model, enviado }` y el componente necesita los dos, `model`
		 * para dibujar la burbuja y `enviado` para saber si el archivo SALIÓ de verdad hacia
		 * WhatsApp (la fila se guarda igual cuando no sale).
		 *
		 * Sin `.catch()` a propósito, igual que `sendMessage`: los 422 —`fuera_de_ventana`, el
		 * tipo de archivo y el tamaño— los tiene que poder distinguir el componente para decir
		 * algo distinto en cada caso.
		 *
		 * @param {Object} payload { chat_id, file, caption }
		 * @param {File} payload.file Archivo a mandar (imagen o audio ogg de una nota de voz).
		 * @param {string} payload.caption Epígrafe, solo para imágenes (el audio no acepta).
		 * @returns {Promise} resuelve con { model, enviado }.
		 */
		sendMedia({ commit, dispatch }, payload) {
			let form_data = new FormData()
			form_data.append('file', payload.file)
			form_data.append('caption', payload.caption || '')
			// `skip_navigation_cancel`: mismo motivo que sendMessage, arriba.
			return axios.post('/api/whatsapp-chats/' + payload.chat_id + '/media', form_data, { skip_navigation_cancel: true })
				.then(res => {
					// Misma intervención humana que en sendMessage(): el backend descarta las
					// respuestas del agente que esperaban confirmación antes de mandar el
					// archivo, así que esas filas ya no existen en la base.
					commit('removePendingAiMessages')
					// `appendOrPatchSentMessage` y no `appendMessage`: ver su docblock en
					// `mutations` — el broadcast de este mismo envío puede llegar antes que esta
					// respuesta y ya haber agregado el mensaje.
					commit('appendOrPatchSentMessage', res.data.model)
					if (res.data.enviado !== false) {
						commit('clearChatFollowUp', payload.chat_id)
					}
					dispatch('getResumen')
					return res.data
				})
		},
		/**
		 * Envía una plantilla aprobada con sus variables.
		 *
		 * @param {Object} payload { chat_id, template_id, variables }
		 */
		sendTemplate({ commit, dispatch }, payload) {
			// `skip_navigation_cancel`: mismo motivo que sendMessage/sendMedia (WhatsappSidebarHost
			// es global, App.vue) — se había quedado afuera del fix del 18/9 y TemplatesModal.vue
			// mostraba "No se pudo enviar la plantilla" ante una cancelación por navegación, no un
			// error real (misión widgets-globales-envio-navegacion, 18/9/2026).
			return axios.post('/api/whatsapp-chats/' + payload.chat_id + '/send-template', {
				template_id: payload.template_id,
				variables: payload.variables,
			}, { skip_navigation_cancel: true })
				.then(res => {
					// Misma intervención humana que en sendMessage(): el backend borra lo que
					// el agente dejó esperando confirmación antes de mandar la plantilla.
					commit('removePendingAiMessages')
					// `appendOrPatchSentMessage` y no `appendMessage`: ver su docblock en
					// `mutations` — el broadcast de este mismo envío puede llegar antes que esta
					// respuesta y ya haber agregado el mensaje.
					commit('appendOrPatchSentMessage', res.data.model)
					if (res.data.enviado !== false) {
						commit('clearChatFollowUp', payload.chat_id)
					}
					dispatch('getResumen')
					return res.data.model
				})
		},
		/**
		 * Prende/apaga la IA para un chat puntual.
		 */
		setAiMode({ commit, dispatch, state }, {chat_id, ai_mode}) {
			return axios.put('/api/whatsapp-chats/' + chat_id + '/ai-mode', { ai_mode })
				.then(res => {
					commit('upsertChat', res.data.model)
					if (state.sidebar_abierto && state.selected_chat_id == chat_id) {
						dispatch('getMessages', {chat_id, page: 1, silent: true})
					}
					dispatch('getResumen')
					return res.data.model
				})
		},
		/**
		 * "Ya lo atendí": da por atendido el pedido o la consulta que el agente dejó marcados en el
		 * chat (misión senal-pedidos-y-consultas-del-agente). Es para cuando la persona lo resolvió
		 * por otro lado; si le escribe al cliente desde el módulo, el backend lo apaga solo.
		 *
		 * El PUT devuelve el chat completo y `upsertChat` lo mezcla en la bandeja, así la tarjeta y la
		 * fila se actualizan acá mismo sin esperar el broadcast. Se refresca el resumen porque el número
		 * del menú también cuenta este chat.
		 *
		 * Sin `.catch()` a propósito: el error lo interpreta el componente que dispara la acción y
		 * muestra un toast propio.
		 *
		 * @param {number} chat_id
		 */
		resolveFollowUp({ commit, dispatch }, chat_id) {
			return axios.put('/api/whatsapp-chats/' + chat_id + '/resolve-follow-up', null, { skip_navigation_cancel: true })
				.then(res => {
					commit('upsertChat', res.data.model)
					dispatch('getResumen')
					return res.data.model
				})
		},
		/**
		 * Vincula (o desvincula, con client_id null) un cliente del negocio al chat.
		 *
		 * @param {Object} payload { chat_id, client_id }
		 */
		linkClient({ commit }, payload) {
			return axios.put('/api/whatsapp-chats/' + payload.chat_id + '/link-client', {
				client_id: payload.client_id,
			})
				.then(res => {
					commit('upsertChat', res.data.model)
					return res.data.model
				})
		},
		/**
		 * Marca el chat como leído (limpia el badge de no leídos).
		 */
		markRead({ commit }, chat_id) {
			return axios.put('/api/whatsapp-chats/' + chat_id + '/read')
				.then(res => {
					commit('upsertChat', res.data.model)
					return res.data.model
				})
				.catch(err => {
					console.log(err)
				})
		},
		/**
		 * Marca el chat como no leído (vuelve a mostrar el badge verde con el contador en la fila).
		 * Si el chat marcado es el abierto, queda no leído hasta que llegue un mensaje o se reabra.
		 *
		 * @param {Object} context
		 * @param {number} chat_id
		 * @returns {Promise<Object>} El chat actualizado.
		 */
		markUnread({ commit }, chat_id) {
			return axios.put('/api/whatsapp-chats/' + chat_id + '/unread')
				.then(res => {
					commit('upsertChat', res.data.model)
					return res.data.model
				})
				.catch(err => {
					console.log(err)
				})
		},
		/**
		 * Pide a la IA una sugerencia de respuesta. Desde la misión sugerencia-ia-como-borrador
		 * (29/9/2026) esto YA NO es un texto suelto: el backend la persiste como una respuesta
		 * `a_confirmar` más (reemplazando cualquier pendiente anterior del mismo chat, D2 del
		 * plan) y la devuelve completa en `model`, junto con el chat parcial en `chat`.
		 *
		 * Si el chat pedido sigue siendo el abierto en el sidebar, la burbuja se agrega a la
		 * conversación ahí mismo (`replacePendingAiMessage`, con dedup por id: ver su docblock
		 * en `mutations`). Si el operador ya saltó a otro chat, la burbuja no se dibuja acá —
		 * igual queda guardada en la base y el chat de origen la va a mostrar en cuanto se abra
		 * — pero el resumen se refresca siempre, porque el badge del menú y la tarjeta del
		 * tablero cuentan chats/mensajes sin importar cuál esté abierto.
		 *
		 * 🔴 `skip_global_error_event: true`. Desde la misión whatsapp-mejoras-interfaz
		 * (15/9/2026) el back devuelve 422 con `message` en vez de 200 con `suggestion: ''`
		 * ante cualquier motivo de fallo (antes solo pasaba para "sin configuración"). El
		 * catch de `Header.vue::suggest()` ya muestra ese `message` en un toast propio; sin
		 * esta bandera, el interceptor global (`main.js`) muestra OTRO toast con el mismo
		 * texto por encima — dos avisos idénticos por cada sugerencia que falla.
		 *
		 * @returns {Promise} resuelve con el `model` (el mensaje `a_confirmar` recién creado).
		 */
		suggest({ commit, dispatch, state }, chat_id) {
			return axios.post('/api/whatsapp-chats/' + chat_id + '/suggest', {}, { skip_global_error_event: true })
				.then(res => {
					let model = res.data.model
					/*
						🔴 Compat con una API vieja que todavía contesta el contrato de ANTES de esta
						misión (solo `{ suggestion }`, sin `model` ni `chat`). Sin esta guarda,
						`replacePendingAiMessage` recibía `model` en `undefined` y reventaba en
						`message.id` antes de que ningún `.catch()` lo pudiera atajar (no es un error
						de red: la promesa se resuelve bien, el problema es lo que se hace DESPUÉS).
						En ese caso se cae al comportamiento viejo tal cual era: la sugerencia queda
						como borrador del composer, por el mismo mecanismo que ya usa el botón de una
						oferta (`setBorrador` + `Composer.vue::tomar_borrador()`). `Header.vue` decide
						el toast mirando si esto resuelve con `model` o no.
					*/
					if (!model) {
						if (chat_id == state.selected_chat_id) {
							commit('setBorrador', { chat_id: chat_id, texto: res.data.suggestion || '' })
						}
						return null
					}
					if (chat_id == state.selected_chat_id) {
						commit('replacePendingAiMessage', model)
					}
					if (res.data.chat) {
						commit('patchChatFromBroadcast', res.data.chat)
					}
					dispatch('getResumen')
					return model
				})
		},
		/**
		 * Trae los contadores para el badge del menú y lo que haga falta fuera de la bandeja:
		 * cantidad de mensajes `a_confirmar` del negocio y de chats esperando aprobación.
		 * `.catch` que solo loguea: un resumen que no llegó no puede tumbar ninguna otra acción
		 * de las que lo disparan (SidebarHost.vue, y el resto de acciones de este store al
		 * terminar).
		 */
		getResumen({ commit }) {
			return axios.get('/api/whatsapp-chats/resumen')
				.then(res => {
					commit('setResumen', res.data)
				})
				.catch(err => {
					console.log(err)
				})
		},
		/**
		 * Edita el cuerpo de una respuesta pendiente de aprobación, o la pausa sin tocar el
		 * texto (D5: al entrar en modo edición sobre una burbuja con auto-envío programado, se
		 * llama sin `body` para cancelarlo — una persona la tomó, no puede salir sola mientras
		 * la está editando).
		 *
		 * Sin `.catch()` a propósito, igual que `confirmAiMessage`/`discardAiMessage`: los 422
		 * (`ya_en_envio`, `ya_no_esta_pendiente`, o de validación con `message` si el `body`
		 * viene vacío) los interpreta `MessageBubble.vue` con `manejar_error_confirmacion`.
		 *
		 * `skip_navigation_cancel`: mismo motivo que el resto de las acciones de este panel
		 * global (ver `sendMessage`) — cancelado por una navegación no puede leerse como que la
		 * edición falló.
		 *
		 * @param {Object} payload { message_id, body }
		 * @param {number} payload.message_id
		 * @param {string} [payload.body] Si no viene, solo pausa el auto-envío.
		 */
		updateAiMessage({ commit }, payload) {
			let data = {}
			if (payload.body !== undefined) {
				data.body = payload.body
			}
			return axios.put('/api/whatsapp-chats/messages/' + payload.message_id, data, { skip_navigation_cancel: true })
				.then(res => {
					commit('patchMessage', res.data.model)
					return res.data.model
				})
		},
		/**
		 * Pide a la IA un resumen de la conversación (no se persiste).
		 */
		summary(context, chat_id) {
			return axios.post('/api/whatsapp-chats/' + chat_id + '/summary')
				.then(res => {
					return res.data.summary
				})
		},
		/**
		 * Inyecta un mensaje entrante como si lo hubiera escrito el cliente por WhatsApp
		 * (misión whatsapp-agente). Solo el dueño puede: el backend devuelve 403 al resto.
		 *
		 * El mensaje recorre el mismo camino que uno real (persistencia, ventana de 24 h,
		 * agrupación con su demora y agente), pero queda marcado como simulado y lo que el
		 * agente conteste NO sale hacia WhatsApp. La respuesta 201 trae el chat completo, así
		 * que se hace upsert en la bandeja: viene con `last_inbound_simulated` ya en true.
		 *
		 * 🔴 Y trae también el MENSAJE, que se agrega a la conversación si es la que está
		 * abierta. Hasta el 24/8/2026 esto no existía: la action hacía solo el `upsertChat`, así
		 * que el globo del entrante simulado aparecía por UN SOLO camino, el broadcast
		 * `WhatsappChatUpdated`. Ese broadcast se emite del lado del backend adentro de un
		 * `try/catch` que se traga cualquier fallo y solo deja un warning en el log, así que con
		 * Echo caído o mal configurado el dueño simulaba, veía el toast de éxito, y en la
		 * conversación no aparecía nada hasta recargar la pantalla.
		 *
		 * 🔴 La condición de "el chat está abierto" es la MISMA que usa
		 * `SidebarHost.on_whatsapp_chat_updated`, y las dos mitades hacen falta: `sidebar_abierto`
		 * **y** `selected_chat_id`. La selección sobrevive al cierre del sidebar (es el chat en el
		 * que quedó parado el operador), así que sin la primera se estaría agregando un mensaje a
		 * un array que no se está mostrando, y marcando leído un chat que nadie miró.
		 *
		 * Y por el mismo motivo va el `markRead`: `store_inbound_message()` del backend incrementa
		 * `unread_count`, y `upsertChat` de acá arriba mete ese contador en la bandeja. Con Echo
		 * andando el broadcast lo limpia solo; **sin Echo —que es justamente el escenario que este
		 * arreglo viene a cubrir— la fila quedaba con el badge de no leído sobre una conversación
		 * abierta en pantalla**.
		 *
		 * La dedup por id es la misma que hace el broadcast: con Echo andando los dos caminos
		 * entregan el mismo mensaje y el que llegue segundo no duplica nada.
		 *
		 * Sin `.catch()` a propósito: el 429 del throttle (10 por minuto) y el 403 los tiene
		 * que poder distinguir el componente para decir algo distinto en cada caso.
		 *
		 * @param {Object} payload { phone, body }
		 * @returns {Promise} resuelve con el chat (o null si el backend no lo pudo recuperar).
		 */
		simulateInbound({ commit, dispatch, state }, payload) {
			return axios.post('/api/whatsapp-bot/simulate-inbound', {
				chat_id: payload.chat_id,
				phone: payload.phone,
				body: payload.body,
			})
				.then(res => {
					if (res.data.model) {
						commit('upsertChat', res.data.model)
					}
					let message = res.data.message
					let es_el_chat_abierto = state.sidebar_abierto
						&& state.selected_chat_id
						&& state.selected_chat_id == (message && message.whatsapp_chat_id)
					if (message && es_el_chat_abierto) {
						let ya_esta = state.messages.some(m => m.id == message.id)
						if (!ya_esta) {
							commit('appendMessage', message)
						}
						dispatch('markRead', message.whatsapp_chat_id)
					}
					return res.data.model
				})
		},
		/**
		 * Confirma y manda ahora una respuesta del agente que estaba esperando aprobación.
		 * Devuelve el mensaje ya actualizado (`ai_status = 'enviado'`).
		 *
		 * Sin `.catch()`: los 422 con `code` ('ya_en_envio', 'ya_no_esta_pendiente',
		 * 'fuera_de_ventana', 'envio_fallido') los interpreta el componente.
		 *
		 * @param {number} message_id
		 */
		confirmAiMessage({ commit, dispatch, state }, message_id) {
			// `skip_navigation_cancel`: mismo motivo que sendMessage/sendMedia/sendTemplate —
			// confirmar es mandar, y MessageBubble.vue vive en el mismo panel global. Sin la
			// bandera, cancelado por una navegación caía en la rama genérica de
			// manejar_error_confirmacion() y mostraba "No se pudo completar la acción" sobre un
			// mensaje que sí se había mandado (misión widgets-globales-envio-navegacion, 18/9/2026).
			return axios.put('/api/whatsapp-chats/messages/' + message_id + '/confirm', null, { skip_navigation_cancel: true })
				.then(res => {
					let model = res.data.model
					commit('patchMessage', model)
					/*
						Espejo LOCAL de `WhatsappChat::estado_pendiente()` (empresa-api) para el chat
						ABIERTO: sin esto, si el broadcast de este mismo cambio no llega —este slot
						corre con BROADCAST_DRIVER=log, y en producción puede pasar con Echo caído—
						la tarjeta "Esperando aprobación" del tablero se queda arriba aunque ya no
						quede ninguna respuesta pendiente en la conversación que se está mirando.
						`model` ya vuelve con `ai_status = 'enviado'` (ver el docblock de esta
						acción, más abajo), así que el filtro de acá no lo cuenta a él.
					*/
					if (model && model.whatsapp_chat_id == state.selected_chat_id) {
						let queda_otra_pendiente = state.messages.some(m => m.ai_status == 'a_confirmar')
						commit('patchChatFromBroadcast', {
							id: model.whatsapp_chat_id,
							estado_pendiente: queda_otra_pendiente ? 'esperando_aprobacion' : null,
						})
					}
					dispatch('getResumen')
					return model
				})
		},
		/**
		 * Descarta una respuesta del agente que estaba esperando aprobación: el backend cancela
		 * el auto-envío y BORRA la fila, así que acá se saca de la conversación.
		 *
		 * @param {number} message_id
		 */
		discardAiMessage({ commit, dispatch, state }, message_id) {
			// Se busca ANTES de mandar el DELETE (y no después): `removeMessage` lo saca de
			// `state.messages`, y de ahí es de donde sale el `whatsapp_chat_id` que hace falta
			// para el espejo local de más abajo — la respuesta del DELETE trae `{ message }`
			// (un texto), no el mensaje borrado.
			let mensaje_descartado = state.messages.find(m => m.id == message_id)
			// `skip_navigation_cancel`: no es un envío, pero comparte componente y `.catch()`
			// genérico con confirmAiMessage (MessageBubble.vue::discard() delega en la misma
			// manejar_error_confirmacion()) — cancelado por una navegación, mostraba "No se pudo
			// completar la acción" sobre un descarte que sí se había hecho (misión
			// widgets-globales-envio-navegacion, 18/9/2026).
			return axios.delete('/api/whatsapp-chats/messages/' + message_id, { skip_navigation_cancel: true })
				.then(res => {
					commit('removeMessage', message_id)
					/*
						Mismo espejo LOCAL de `WhatsappChat::estado_pendiente()` que `confirmAiMessage`,
						de vuelta para el caso en que el broadcast no llega. Acá con un matiz: sin
						ninguna respuesta pendiente, el chat no vuelve automáticamente a `null` — si
						el último mensaje real (ya sin el descartado) es un ENTRANTE sin contestar,
						el estado correcto es `'sin_responder'`, igual que calcula el backend.
					*/
					if (mensaje_descartado && mensaje_descartado.whatsapp_chat_id == state.selected_chat_id) {
						let queda_otra_pendiente = state.messages.some(m => m.ai_status == 'a_confirmar')
						let estado_pendiente = null
						if (queda_otra_pendiente) {
							estado_pendiente = 'esperando_aprobacion'
						} else {
							let ultimo = state.messages[state.messages.length - 1]
							estado_pendiente = (ultimo && ultimo.direction == 'in') ? 'sin_responder' : null
						}
						commit('patchChatFromBroadcast', {
							id: mensaje_descartado.whatsapp_chat_id,
							estado_pendiente: estado_pendiente,
						})
					}
					dispatch('getResumen')
					return res.data
				})
		},
	},
}
