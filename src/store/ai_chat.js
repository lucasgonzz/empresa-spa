import axios from 'axios'
import moment from 'moment'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Store del asistente IA (misión "chat IA", 15/8/2026): botón flotante + panel de chat.
 *
 * No usa el factory `__base_store` porque no es un ABM: es una bandeja de conversaciones
 * con una conversación abierta y paginación propia de mensajes, calcada en espíritu de
 * `store/whatsapp_chat.js` pero contra los endpoints nuevos de `ai-conversations`
 * (ver `AiConversationController` en empresa-api, gateados por la extensión `agentes_ia`).
 *
 * Contrato de API (fijado en el plan de la misión, D6-D9 y D17; las tarjetas de carga, en la
 * §2 del plan de la misión "asistente-ia-acciones", 15/9/2026):
 * - GET    ai-conversations                          -> { models: [...] }  (de la PERSONA, orden last_message_at DESC, nulls al final)
 * - POST   ai-conversations                          -> { model }
 * - DELETE ai-conversations/{id}                     -> 200 (borra la conversación, sus mensajes y sus tarjetas)
 * - GET    ai-conversations/{id}/messages            -> { models: paginator } (page/per_page default 30 techo 200, DESC por id)
 * - POST   ai-conversations/{id}/messages            -> 201 { user_message, assistant_message }
 *                                                       | 409 { code: 'respuesta_en_curso' } si ya hay un assistant pendiente
 *                                                       (body { contenido, acciones: true }; ver "Tarjetas de carga")
 * - GET    ai-conversations/{id}/messages/{msg_id}   -> { model } (para el aviso liviano del broadcast y el polling)
 * - POST   ai-conversations/{id}/acciones/{accion_id}/confirmar   (sin body)
 *                                                    -> 200 { model: AccionIa } ('confirmada', con `resultado`)
 *                                                       | 404 { message } (conversación ajena, o tarjeta de otra conversación)
 *                                                       | 409 { code: 'accion_resuelta', message, model } (ya no estaba 'propuesta')
 *                                                       | 422 { message, model } (no se escribió nada: sigue 'propuesta' con `error_mensaje`)
 *                                                       | 500 { message } (error inesperado, sin `model`)
 * - POST   ai-conversations/{id}/acciones/{accion_id}/cancelar    (sin body)
 *                                                    -> 200 { model: AccionIa } ('cancelada') | 404 { message }
 *                                                       | 409 { code: 'accion_resuelta', message, model }
 * - PUT    user/set-chat-ia-preferencias             -> 200 (body { chat_ia_fab_position, chat_ia_sidebar_width, chat_ia_panel_width }, los tres opcionales)
 *
 * El evento `ChatIaMensajeActualizado` (canal privado `chat.user.{auth_user_id}`) avisa solo
 * `{ ai_conversation_id, ai_message_id, estado }`: el texto del mensaje se busca SIEMPRE por
 * REST. La suscripción vive en `components/asistente-ia/FloatingButton.vue`.
 *
 * Mensajes: `rol` es 'user' | 'assistant'; `estado` (del backend) es 'listo' | 'pendiente'
 * | 'error'. Los mensajes del usuario recién enviados llevan además `estado_local`
 * ('enviando' | 'enviado' | 'error') y un `local_id` propio hasta que el POST confirme.
 *
 * Tarjetas de carga (misión "asistente-ia-acciones"): con `acciones: true` el asistente puede
 * PROPONER un gasto, un pago de cliente o a proveedor, una tarea nueva, cambios en una tarea o
 * marcar una tarea como hecha, y nada se registra hasta que la persona toca Confirmar. Cada
 * mensaje trae `acciones: AccionIa[]` (vacío si no hay, ordenado por id):
 *
 *   { id, ai_message_id, tipo, estado,
 *     presentacion: { titulo, renglones: [{ etiqueta, valor }], aviso },
 *     resultado: null | { texto, ruta: null | { name, params, texto } },
 *     error_mensaje, created_at }
 *
 * `estado` ('propuesta' | 'confirmada' | 'cancelada' | 'reemplazada' | 'vencida' | 'descartada')
 * ya viene resuelto por el API (una propuesta de más de 24 h sale 'vencida'): la SPA mira solo
 * eso y pinta los textos que arma el API, sin conocer la semántica de cada `tipo`. La tarjeta
 * es `components/asistente-ia/AccionCard.vue`.
 *
 * Compatibilidad (§5 del plan): un API viejo ignora `acciones` y no manda tarjetas; una
 * pestaña con la SPA vieja no lo manda y el asistente le responde de solo lectura.
 */

/** Contador para acuñar `local_id` de los globos optimistas (no reactivo a propósito). */
let proximo_local_id = 0

/** Payload pendiente y timer del debounce de savePreferences (una escritura por gesto). */
let preferencias_pendientes = null
let preferencias_timer_id = null

/**
 * true una vez que se comprobó que este backend no tiene todavía
 * `GET clients/{id}/para-cuenta-corriente`. Ver `fetchClienteParaCuentaCorriente`: a partir
 * de ahí se va derecho al endpoint viejo y no se gasta un 404 por clic.
 */
let sin_endpoint_de_cuenta_corriente = false

/**
 * Las valoraciones en curso (misión agente-mejoras-uso-real, contrato C1): una fila por mensaje,
 * por id. Ver `valorarMensaje`. Cada fila es
 * { ultima: Promise (la del último pedido, que nunca rechaza), confirmado: { valoracion,
 *   valoracion_comentario } (lo último que el servidor guardó), emitidos: Number, pendientes: Number }.
 *
 * 🔴 Existe porque dos toques seguidos (👍 y enseguida 👎, o 👎 y enseguida Enviar) eran dos PUT en
 * paralelo: el servidor podía guardar el primero DESPUÉS del segundo, y la vuelta atrás de un error
 * volvía a lo que estaba en pantalla al tocar --otro cambio optimista a medio camino--, no a lo
 * guardado. Con la fila, los pedidos de un mismo mensaje salen de a uno y en orden (como
 * `colas_de_valoracion` de ia-spa/src/stores/chat.js). La fila se borra cuando no le queda nada.
 */
let colas_de_valoracion = {}

/**
 * Estado de la espera de respuesta (polling de respaldo del broadcast, D46).
 * Patrón del modal de importación IA (ai-excel-import, grupos 297/299/303):
 * `token` identifica la corrida y las puertas de los helpers SOLO LO LEEN. El
 * único lugar autorizado a incrementarlo es la acción cancelarEsperaDeRespuesta;
 * las salidas naturales del polling (respuesta lista, 5 fallos de red seguidos,
 * corte a los 300s) simplemente dejan de agendar y limpian el timer.
 */
let espera = {
	token: 0,
	timer_id: null,
	message_id: null,
	conversation_id: null,
}

/**
 * Cierre de una salida NATURAL del polling: limpia timer y referencias sin
 * invalidar el token (ver comentario de arriba).
 */
function terminar_espera_sin_invalidar() {
	if (espera.timer_id) {
		clearTimeout(espera.timer_id)
		espera.timer_id = null
	}
	espera.message_id = null
	espera.conversation_id = null
}

/**
 * POST de confirmar o cancelar una tarjeta de carga del asistente (misión
 * asistente-ia-acciones, §2.4 y §2.5 del plan). Lo comparten las dos acciones porque las
 * respuestas tienen la misma forma y se atienden igual:
 *
 * - 200: se parchea la tarjeta con `model` y resuelve con { model, status, message: null }.
 * - 409 `accion_resuelta` y 422: TAMBIÉN traen `model` (la tarjeta en su estado real, o
 *   'propuesta' con `error_mensaje`), así que se parchea igual y resuelve con
 *   { model, status, message }: la tarjeta ya cuenta lo que pasó. `message` viaja por si el
 *   `error_mensaje` de un 422 llegara vacío (AccionCard lo muestra en su lugar).
 * - Cualquier otra cosa (500, 404, 401/403 de los middlewares, corte de red): la tarjeta no
 *   se toca y rechaza con { status, message, con_json } para que AccionCard elija su texto
 *   de falla. `status` es 0 si no hubo respuesta; `con_json` dice si el cuerpo fue el JSON
 *   del API o no (una página HTML de un proxy, un 504 del hosting), porque sin ese JSON la
 *   tarjeta no puede afirmar que no se registró; `message` es el `message` de ese JSON.
 *
 * 🔴 `skip_global_error_event`, igual que store/mostrador.js: el error lo atiende la
 * tarjeta, y sin la bandera el interceptor de main.js además dispara errorEvent y la persona
 * ve el mismo fallo DOS veces (en la tarjeta y en un toast); con la bandera tampoco sale el
 * toast de "No pudimos conectarnos" ante un corte de red. `skip_global_validation_toast` va
 * de resguardo: el 422 del contrato no trae `errors`, pero si algún día los trajera, el
 * toast de validación saltaría antes de mirar la otra bandera.
 *
 * @param {Function} commit commit del módulo
 * @param {Object} payload { conversation_id, accion }
 * @param {String} verbo 'confirmar' | 'cancelar' (es el último tramo de la URL)
 * @returns {Promise}
 */
function resolver_accion(commit, payload, verbo) {
	let url = '/api/ai-conversations/' + payload.conversation_id + '/acciones/' + payload.accion.id + '/' + verbo
	return axios.post(url, null, {
		skip_global_error_event: true,
		skip_global_validation_toast: true,
	})
		.then(res => {
			commit('patchAccion', res.data.model)
			return { model: res.data.model, status: res.status, message: null }
		})
		.catch(err => {
			let status = err.response ? err.response.status : 0
			let data = err.response ? err.response.data : null
			// axios deja el cuerpo como objeto solo si vino JSON: la página HTML de un proxy o
			// del hosting (un 502, un 504, un error fatal de PHP) llega como texto.
			let con_json = Boolean(data) && typeof data == 'object'
			let message = con_json && typeof data.message == 'string' && data.message ? data.message : null
			let trae_model = con_json && Boolean(data.model)
			let ya_resuelta = status == 409 && con_json && data.code == 'accion_resuelta'
			if (trae_model && (ya_resuelta || status == 422)) {
				commit('patchAccion', data.model)
				return { model: data.model, status: status, message: message }
			}
			console.log(err)
			return Promise.reject({ status: status, message: message, con_json: con_json })
		})
}

/**
 * Id del `<b-modal>` de cuenta corriente que monta el propio chat
 * (`components/asistente-ia/CuentaCorrienteDeMencion.vue`, misión agente-ia-mano-derecha).
 *
 * 🔴 Tiene que ser DISTINTO de 'current-acounts', el de siempre. El chat se abre encima de
 * cualquier pantalla, y las que ya montan `common/current-acounts/Index.vue` (Clientes,
 * Ventas, Vender, Listado, Presupuestos y varias más) tendrían entonces dos `<b-modal>` con
 * el mismo id: `$bvModal.show()` les dispara el evento a las dos juntas y se abren los dos,
 * uno arriba del otro. Es el mismo problema —y la misma solución— que ya documenta el header
 * del sidebar de WhatsApp con `whatsapp-current-acounts`.
 *
 * @type {String}
 */
export const MODAL_CUENTA_CORRIENTE_DEL_CHAT = 'asistente-ia-current-acounts'

/**
 * Forma que tiene que tener una dirección escrita sin esquema para tomarla como dominio
 * (`mitienda.com.ar`, con puerto o ruta opcionales). Excluye a propósito ':' y '@' fuera del puerto:
 * así `javascript:algo` o `usuario:clave@sitio.com` nunca llegan a recibir un `https://` adelante.
 */
const PARECE_DOMINIO = /^([^\s/:@?#.]+\.)+[^\s/:@?#.\d]{2,}(:\d{1,5})?([/?#]\S*)?$/

/**
 * La dirección a la que puede llevar «Tu tienda», o null si con `online` no se puede armar una segura
 * (misión agentes-entrada-unica, 10/11/2026). Sin dirección válida el botón no se dibuja.
 *
 * `online` lo carga el dueño a mano y termina en un `href`: solo se acepta http(s) y sin credenciales.
 * Vive acá y no en Panel.vue para poder probarla sin montar el panel.
 *
 * @param {*} online El campo `online` del dueño.
 * @returns {String|null}
 */
export function url_de_tienda(online) {
	if (typeof online !== 'string') {
		return null
	}
	let direccion = online.trim()
	if (direccion.indexOf('://') === -1) {
		if (!PARECE_DOMINIO.test(direccion)) {
			return null
		}
		direccion = 'https://' + direccion
	}
	try {
		const url = new URL(direccion)
		return ['http:', 'https:'].indexOf(url.protocol) !== -1 && !url.username && !url.password ? url.href : null
	} catch (e) {
		return null
	}
}

/**
 * true si hay un modal de cuenta corriente abierto. Lo usa refrescarPantallaDeLaAccion.
 *
 * 🔴 No alcanza con que el store current_acount tenga from_model y from_credit_account:
 * nadie los limpia al cerrar el modal (medido con grep el 15/9/2026), así que después de
 * abrir una cuenta corriente quedan cargados toda la sesión. En cambio, un BModal sin
 * `static` no deja nada en el documento mientras está oculto (bootstrap-vue 2.23.1,
 * modal.js: `this.isHidden ? h() : h(BVTransporter, ...)`) y el `.modal` lleva el id: si el
 * elemento está, el modal está abierto.
 *
 * 🔴 Se miran los DOS ids, no solo el de siempre. Desde la misión agente-ia-mano-derecha el
 * chat monta su propio modal (ver la constante de arriba), y es el único que existe cuando
 * la cuenta corriente se abrió desde una mención parado en una pantalla que no monta el de
 * siempre. Con un solo id acá, confirmar un pago por el chat con ESE modal abierto no
 * refrescaba la lista: el movimiento recién aparecía al reabrir la cuenta.
 *
 * @returns {Boolean}
 */
function modal_de_cuenta_corriente_abierto() {
	if (typeof document == 'undefined') {
		return false
	}
	return Boolean(document.getElementById('current-acounts'))
		|| Boolean(document.getElementById(MODAL_CUENTA_CORRIENTE_DEL_CHAT))
}

/**
 * true si un mensaje del asistente ya está listo y trae tarjetas de carga. Es la condición
 * para refrescar las tarjetas en 'propuesta' de los mensajes anteriores (ver
 * refrescarTarjetasPropuestas): una respuesta con tarjetas puede haber reemplazado alguna.
 *
 * @param {Object} model mensaje tal cual lo devuelve GET messages/{id}
 * @returns {Boolean}
 */
function trae_tarjetas(model) {
	return Boolean(model) && model.estado == 'listo' && Array.isArray(model.acciones) && model.acciones.length > 0
}

/**
 * true si `objeto` tiene `clave` propia (no una heredada como `toString`).
 *
 * @param {Object} objeto
 * @param {String} clave
 * @returns {Boolean}
 */
function tiene(objeto, clave) {
	return Boolean(clave) && Object.prototype.hasOwnProperty.call(objeto, clave)
}

/**
 * Names de ruta que el API mandó y que el router de la SPA no tiene, con la pantalla a la que
 * tenían que llevar (misión ver-en-del-asistente-refresca-destino, 10/10/2026). vue-router 3
 * resuelve un name que no existe a `/` sin componente: "Ver en …" dejaba la pantalla en blanco,
 * sin ningún error. El API ya manda los correctos, pero cada tarjeta confirmada guarda su
 * `resultado` en la base: las de antes siguen trayendo el viejo y se traducen acá.
 *
 * - 'listado': las tarjetas de stock (PropuestaStockIaHelper::RUTA_LISTADO). El Listado es 'article'.
 * - 'proveedores': la compra con factura. Compras es la solapa 'compras' de 'provider'.
 */
const RUTAS_VIEJAS_DEL_API = {
	listado: { name: 'article', params: {} },
	proveedores: { name: 'provider', params: { view: 'compras' } },
}

/**
 * Pantallas que el API mandaba en `resultado.ruta` y que la SPA ya no tiene: `{ name: [views] }`.
 * Una tarjeta vieja que apunta acá no muestra "Ver en …" (ruta_de_la_accion devuelve null), porque
 * la vista llegaría en blanco.
 *
 * - online/cupones: Tienda Online > Cupones se sacó el 14/10/2026 (misión
 *   tiendas-demo-y-limpieza-tienda). El asistente ya no carga cupones, pero las tarjetas confirmadas
 *   desde la 4.1.1 guardan esa ruta en la base.
 */
const PANTALLAS_QUE_YA_NO_EXISTEN = {
	online: ['cupones'],
}

/**
 * La solapa de las pantallas que son una barra de solapas, para una ruta que llega sin `view`:
 * todo el cuerpo de Clientes y de Proveedores cuelga de `params.view`
 * (components/client/components/clients/Index.vue, components/provider/components/providers/Index.vue)
 * y sin ella se dibuja solo la barra. El API ya la manda; esto es para las tarjetas viejas.
 */
const VIEW_POR_DEFECTO = {
	client: 'clientes',
	provider: 'proveedores',
}

/**
 * La solapa del ABM de las tarjetas que la mandaban sin params: "Ver en Sucursales" (la foto de
 * una sucursal) iba a /abm a secas, que abre Categorías.
 */
const ABM_POR_TIPO = {
	foto_sucursal: { view: 'sucursales', sub_view: 'sucursales' },
}

/**
 * Store de lo que registraron las propuestas específicas que van al ABM (las cargas genéricas
 * traen `resultado.entidad`, ver store_de_la_pantalla).
 */
const STORE_POR_TIPO = {
	diseno_pdf: 'pdf_column_profile',
	imagen_categoria: 'category',
	imagenes_categorias: 'category',
	foto_sucursal: 'address',
}

/**
 * Cómo se refresca la pantalla de cada store. Lo que no está acá es un catálogo del ABM o Empleados
 * (chicos, sin paginar): view/Index.vue arma su tabla al entrar con el listado por defecto, pero
 * `models` —lo que leen los selects del resto del sistema— queda viejo, así que al llegar también se
 * pide `getModels`. Es lo mismo que tocar la solapa que ya está activa (horizontal-nav::callMethods):
 * dos pedidos, y la tabla queda mostrando el catálogo entero. Parado en la pantalla, `getModels`
 * borra una búsqueda, igual que esa solapa.
 *
 * - por_dia: lista un día (`from_dates`). "Ver en …" abre el día de lo registrado (dia_a_abrir:
 *   `ruta.fecha`, hoy, o el que se está mirando si es una edición). Si el store está en modo histórico
 *   (`from_dates` en false, Compras) se trata como `listado` y `carga_sola`.
 * - carga_sola: la vista pide sus datos al montarse cuando se entra desde otra pantalla (relevado el
 *   10/10/2026: views/Ventas.vue, views/Budget.vue, clients/sellers/providers Index.vue,
 *   ofertas/Listado.vue y views/Listado.vue). Al llegar no se vuelve a pedir: serían dos pedidos
 *   del mismo listado y, sin guarda de orden en getModels, podría ganar el viejo. Salvo en una tabla
 *   paginada con una búsqueda de la persona activa: ahí view/Index.vue no pide nada (para no
 *   pisarla) y la tabla quedaría con el resultado viejo, así que se re-ejecuta la búsqueda.
 * - vuelve_a_por_dia: la vista vuelve a prender `from_dates` al montarse aunque otra pantalla lo
 *   haya apagado (views/Ventas.vue; Por entregar, Por estado y Depósito lo apagan). Se le pone el
 *   día igual.
 * - listado: tabla paginada en el servidor (runListadoPorDefecto / runGlobalSearch). NUNCA
 *   `getModels`: en estos stores encadena TODAS las páginas (en el Listado, el catálogo entero).
 */
const PANTALLAS = {
	expense: { por_dia: true },
	provider_order: { por_dia: true },
	sale: { por_dia: true, carga_sola: true, vuelve_a_por_dia: true },
	budget: { por_dia: true, carga_sola: true },
	client: { listado: true, carga_sola: true },
	seller: { listado: true, carga_sola: true },
	provider: { listado: true, carga_sola: true },
	article: { listado: true, carga_sola: true },
	offer_suggestion: { carga_sola: true },
}

/**
 * La pantalla donde se ve lo que registró una tarjeta confirmada: `resultado.ruta` con los arreglos
 * de arriba (name viejo, solapa que falta) y `params` siempre como objeto (un array PHP vacío
 * viaja como [] y no como {}). null si la tarjeta no tiene pantalla (los pagos, las bajas).
 *
 * La usan la tarjeta (AccionCard.vue, el botón "Ver en …") y refrescarPantallaDeLaAccion, para que
 * las dos hablen de la misma pantalla.
 *
 * @param {Object} accion la AiMessageAction tal cual la manda el API
 * @returns {Object|null} { name, params, texto, fecha } (`fecha` AAAA-MM-DD o null)
 */
export function ruta_de_la_accion(accion) {
	let ruta = accion && accion.resultado ? accion.resultado.ruta : null
	if (!ruta || !ruta.name) {
		return null
	}
	let name = ruta.name
	let params = ruta.params && !Array.isArray(ruta.params) ? Object.assign({}, ruta.params) : {}
	if (tiene(RUTAS_VIEJAS_DEL_API, name)) {
		params = Object.assign({}, RUTAS_VIEJAS_DEL_API[name].params, params)
		name = RUTAS_VIEJAS_DEL_API[name].name
	}
	if (tiene(VIEW_POR_DEFECTO, name) && !params.view) {
		params.view = VIEW_POR_DEFECTO[name]
	}
	if (name == 'abm' && !params.view && tiene(ABM_POR_TIPO, accion.tipo)) {
		params = Object.assign({}, ABM_POR_TIPO[accion.tipo])
	}
	if (tiene(PANTALLAS_QUE_YA_NO_EXISTEN, name) && PANTALLAS_QUE_YA_NO_EXISTEN[name].indexOf(params.view) != -1) {
		return null
	}
	return {
		name: name,
		params: params,
		texto: ruta.texto,
		fecha: ruta.fecha || null,
	}
}

/**
 * El store de Vuex de lo que registró la tarjeta, o null si su pantalla no tiene uno que refrescar.
 *
 * Las cargas genéricas (alta y edición del catálogo de escritura) traen `resultado.entidad`, que es
 * el nombre del store: verificado para las 41 entidades de CatalogoDeEscrituraIaHelper el
 * 10/10/2026. Las propuestas específicas no la traen y salen de su tipo o de su pantalla.
 *
 * @param {Object} accion
 * @param {Object} ruta la de ruta_de_la_accion
 * @returns {String|null}
 */
function store_de_la_pantalla(accion, ruta) {
	let resultado = accion.resultado
	if (resultado && typeof resultado.entidad == 'string' && resultado.entidad) {
		return resultado.entidad
	}
	if (tiene(STORE_POR_TIPO, accion.tipo)) {
		return STORE_POR_TIPO[accion.tipo]
	}
	let view = ruta.params.view
	if (ruta.name == 'client') {
		return view == 'vendedores' ? 'seller' : 'client'
	}
	if (ruta.name == 'provider') {
		return view == 'compras' ? 'provider_order' : 'provider'
	}
	if (ruta.name == 'ofertas') {
		return 'offer_suggestion'
	}
	if (['expense', 'sale', 'budget', 'employee', 'article'].indexOf(ruta.name) != -1) {
		return ruta.name
	}
	return null
}

/**
 * El día que tiene que abrir una pantalla por día al tocar "Ver en …": el que manda el API
 * (`ruta.fecha`, hoy solo el gasto, que puede ser de otro día), u hoy para lo que se acaba de crear
 * (una venta, un presupuesto, una compra). Una EDICIÓN genérica sin fecha devuelve null y no mueve
 * el día: lo editado puede ser de cualquier día y el API no lo dice, así que se recarga el que se
 * está mirando (hallazgo del chequeo de contrato).
 *
 * @param {Object} accion
 * @param {Object} ruta la de ruta_de_la_accion
 * @returns {String|null} AAAA-MM-DD
 */
function dia_a_abrir(accion, ruta) {
	if (ruta.fecha) {
		return ruta.fecha
	}
	if (accion.tipo == 'edicion') {
		return null
	}
	return moment().format('YYYY-MM-DD')
}

/**
 * true si la tabla muestra una búsqueda de la persona y no el listado por defecto: después del
 * listado por defecto (view/Index.vue lo arma al entrar) `is_filtered` también queda en true.
 *
 * @param {Object} estado el state del store
 * @returns {Boolean}
 */
function busqueda_real(estado) {
	return Boolean(estado.is_filtered) && !estado.listado_por_defecto
}

/**
 * Vuelve a pedir una página de una tabla paginada por el mismo camino que la armó: la búsqueda de
 * la persona si hay una (no se le borra), el listado por defecto si no. Mismo criterio que
 * mixins/listado/actualizar_lista_de_articulos.js.
 *
 * @param {Function} dispatch
 * @param {String} nombre el store
 * @param {Object} estado su state
 * @param {Number} page
 */
function recargar_listado(dispatch, nombre, estado, page) {
	if (busqueda_real(estado)) {
		dispatch(nombre + '/runGlobalSearch', { page: page }, { root: true })
		return
	}
	dispatch(nombre + '/runListadoPorDefecto', { page: page }, { root: true })
}

export default {
	namespaced: true,
	state: {
		model_name: 'ai_chat',

		// true cuando el panel del chat está montado (lo abre el botón flotante o
		// `abrir_chat_ia()` del mixin global de route_functions).
		panel_abierto: false,

		// Conversaciones de la persona autenticada, como las devuelve el backend
		// (last_message_at DESC con nulls al final: la [0] es la última con actividad).
		conversations: [],
		// true mientras se pide GET ai-conversations.
		loading_conversations: false,
		// Texto del fallo de la última carga de la bandeja, o '' si salió bien.
		// Existe para que el panel NO quede vacío y mudo cuando el índice falla: el
		// .catch de getConversations sólo hacía console.log, así que un 403 (empleado
		// contra SoloElDuenoIa) o un corte de red se veían exactamente igual que "todavía
		// no hay conversaciones". Lo muestra ConversationList.vue.
		error_conversations: '',

		// Id de la conversación abierta en el panel. null = conversación nueva sin crear
		// todavía (se crea recién al enviar el primer mensaje, como en Claude).
		selected_conversation_id: null,
		// Agente elegido en el lateral: 'asistente' | 'soporte' | 'guia' (la conversación de los videos).
		agente: 'asistente',
		// null, o un objeto propio de DemoChatPanel mientras está montado: quien tenía el botón flotante
		// tiene la pestaña «Tu guía», sin repetir acá la regla de quién puede usarla. Desde la misión
		// prueba-ayuda-unificada-en-soporte (10/11/2026) solo la demo lo monta: la prueba no tiene guía.
		guia: null,
		revision_sesion: 0,
		revision_seleccion: 0,

		// Mensajes de la conversación abierta, en orden cronológico ascendente para renderizar.
		messages: [],
		// true mientras se pide la primera página de mensajes de una conversación recién abierta.
		loading_messages: false,
		// true mientras se pide una página anterior (scroll infinito hacia arriba).
		loading_more_messages: false,
		// Página actual ya cargada de mensajes (1 = la más reciente).
		messages_page: 1,
		// Última página disponible según el paginator; null hasta la primera carga.
		messages_last_page: null,

		// Ancho elegido de la sidebar del panel en esta sesión. null = usar el que viajó
		// en GET api/user (`user.chat_ia_sidebar_width`) o el default de 260. Vive acá y
		// no solo en el componente porque el panel se desmonta al cerrarse y auth.user
		// no se refresca hasta el próximo arranque.
		sidebar_width: null,

		// Ancho elegido del MODAL ENTERO en esta sesión (19/8/2026). Misma mecánica y
		// mismo motivo que sidebar_width, del que es independiente: uno es la columna de
		// conversaciones y el otro es el modal que la contiene. null = usar
		// `user.chat_ia_panel_width` o el default de 984.
		panel_width: null,

		// true cuando la espera de la respuesta pasó los 300s sin resolverse (el texto
		// de demora lo muestra la conversación; ver R8 del plan: cola compartida).
		respuesta_demorada: false,

		// true cuando el próximo cambio de selección NO tiene que recargar mensajes.
		// Lo prende createConversation al crear en medio de un envío: sin esta marca,
		// el watch del panel pediría la página de una conversación todavía vacía y
		// el setMessages pisaría el globo optimista que acaba de subir.
		seleccion_sin_recarga: false,

		// Pedido de abrir la cuenta corriente de un cliente, puesto por el clic en una
		// mención (asistente-ia/mensaje/agente/Index.vue) y atendido por CuentaCorrienteDeMencion.vue, que es
		// quien tiene el <b-modal> montado: { client_id, nombre, token }. null = ninguno.
		//
		// 🔴 `token` es un contador que sube en cada clic y no decora: sin él, tocar dos
		// veces seguidas la MISMA mención deja el objeto igual y el watch no dispara, así
		// que después de cerrar el modal no se podría volver a abrir el mismo cliente.
		mencion_cuenta_corriente: null,

		// Fichas de artículo ya traídas, por id (la tarjeta del hover). Se llenan una sola
		// vez por artículo y por carga de página: son datos de solo lectura que se muestran
		// un segundo, y volver a pedirlas cada vez que el mouse pasa por encima del mismo
		// nombre sería un request por gesto.
		fichas_de_articulos: {},

		// Consumo de IA del mes del dueño para el footer del panel (S2, misión
		// foto-sucursal-y-asistente-configurable): GET api/mi-consumo-ia. Trae
		// { consumo_mes, plan, cerca, supero, pensamiento, confianza, proveedor, modelo }. null =
		// todavía no se pidió, o el endpoint no está (API viejo, 404): ahí el footer no se muestra.
		// pensamiento: 'agil'|'equilibrado'|'profundo' (el que efectivamente corre: con DeepSeek
		// nunca es 'equilibrado'). proveedor: 'anthropic'|'deepseek', el que EFECTIVAMENTE corre
		// (misión proveedores-ia-deepseek; si el elegido no tiene clave en la instalación, acá viene
		// el que lo reemplazó). modelo: el id del modelo con el que corre el chat. Las dos últimas
		// pueden no venir contra un API viejo: el footer las trata como opcionales.
		// porcentaje_del_plan (misión plan-ia-por-gasto): entero de 0 a 100 si el plan tiene tope de
		// gasto, null o ausente si no; ahí `plan.tope_tokens_mensual` viene null. Nunca trae plata.
		mi_consumo: null,

		// Config del agente del dueño (S3): { confianza:'cauteloso'|'resuelto'|'directo',
		// pensamiento:'agil'|'equilibrado'|'profundo', proveedor:'anthropic'|'deepseek' (el ELEGIDO),
		// proveedores_disponibles:['anthropic', 'deepseek'] (los que tienen clave en la instalación),
		// pensamientos_por_proveedor:{anthropic:[...], deepseek:[...]},
		// modelo:{proveedor, modelo, pensamiento} (con qué corre efectivamente) }.
		// GET/PUT api/user/asistente-config. null = todavía no se pidió (o API viejo): el modal de
		// configuración cae a los defaults del sistema. Contra un API viejo las claves nuevas no
		// vienen y el modal asume solo Claude con sus tres modos.
		asistente_config: null,

		// La conexión MCP del dueño (misión asistente-mcp, 22/9/2026): con una clave de conexión,
		// Claude Desktop, Claude Code o cualquier cliente MCP usa el asistente con los datos del
		// negocio. GET/POST/DELETE api/mcp/conexion (mismo gate que la config: dueño o admin, con la
		// extensión agentes_ia). Acá vive la FICHA de la conexión:
		// { activa: bool, nombre: 'mcp', creada_at: ISO|null, ultimo_uso_at: ISO|null,
		//   url: 'https://…/api/mcp' }.
		// null = todavía no se pidió.
		//
		// 🔴 La clave (el `token` que devuelve el POST) NUNCA se guarda acá. Viaja UNA sola vez,
		// en la respuesta del POST, y después el GET no la trae más: el API guarda solo el hash. Si
		// quedara en el store, quedaría viva en memoria del navegador mientras dure la pestaña (y
		// en cualquier devtools de Vuex) mucho después de que el dueño la copió. La muestra el
		// modal, desde su estado local, y la tira al cerrarse. Lo mismo para los `ejemplos` del
		// POST: llevan la clave adentro, así que corren la misma suerte.
		mcp_conexion: null,

		// true cuando el API es viejo y no tiene la ruta (404/405 en el GET): el modal muestra
		// "Tu sistema todavía no tiene esta función" en vez del botón de generar, y el resto del
		// modal sigue andando. Los dos repos no llegan a producción a la vez.
		mcp_conexion_no_disponible: false,

		// La conexión de ChatGPT del dueño (misión mcp-chatgpt-oauth, 14/12/2026): ChatGPT se conecta por OAuth
		// desde su propia app, así que acá no hay clave: vive la FICHA que devuelve GET api/mcp/conexion/chatgpt
		// { disponible, conectada, conectada_at: ISO|null, ultimo_uso_at: ISO|null, url, puede_importar_excel }.
		// null = todavía no se pidió. Nunca guarda tokens: el API no los devuelve.
		mcp_chatgpt: null,

		// true cuando el API es viejo y no tiene la ruta (404/405 en el GET): la tarjeta de ChatGPT sigue
		// diciendo «Disponible próximamente».
		mcp_chatgpt_no_disponible: false,

		// Detalle del consumo del plan en dólares (misión config-asistente-consumo-plan, 14/12/2026): lo que
		// devuelve GET api/mi-consumo-ia/detalle para el período elegido (saldo, gastado, rubros, tokens por
		// agente, búsquedas de Serper, imágenes y embeddings). null = todavía no se pidió. Lo leen las cinco
		// secciones de uso del modal de configuración del asistente.
		consumo_detalle: null,
		// true mientras viaja el pedido del detalle.
		consumo_detalle_cargando: false,
		// null, o el texto del último fallo (403 de soporte, 500, corte de red) para mostrar «Reintentar».
		consumo_detalle_error: null,
		// true cuando el API es viejo y no tiene la ruta (404): las secciones dicen «Tu sistema todavía no
		// tiene esta función» sin tirar el toast de error.
		consumo_detalle_no_disponible: false,
		// Período elegido en el selector («AAAA-MM»), o null = el mes actual.
		consumo_periodo: null,
	},
	getters: {
		/**
		 * Conversación abierta (o null si es una nueva sin crear).
		 */
		selected_conversation(state) {
			return state.conversations.find(c => c.id == state.selected_conversation_id) || null
		},
		/**
		 * true si la conversación abierta tiene una respuesta del asistente en curso.
		 * Bloquea el composer (la defensa real es el 409 del servidor, D17/R2).
		 */
		hay_respuesta_en_curso(state) {
			return state.messages.some(m => m.rol == 'assistant' && m.estado == 'pendiente')
		},
	},
	mutations: {
		setPanelAbierto(state, value) {
			state.panel_abierto = value
		},
		setAgente(state, value) {
			state.agente = value
		},
		setGuia(state, value) {
			state.guia = value || null
		},
		renovarSesion(state) {
			state.revision_sesion++
			state.loading_conversations = false
			state.loading_messages = false
			state.loading_more_messages = false
			state.seleccion_sin_recarga = false
			state.fichas_de_articulos = {}
			state.mencion_cuenta_corriente = null
			// El consumo en dólares es de una cuenta: al cambiar de sesión no puede quedar el de la anterior.
			state.consumo_detalle = null
			state.consumo_detalle_cargando = false
			state.consumo_detalle_error = null
			state.consumo_periodo = null
		},
		setConversations(state, value) {
			state.conversations = value || []
		},
		setLoadingConversations(state, value) {
			state.loading_conversations = value
		},
		setErrorConversations(state, value) {
			state.error_conversations = value || ''
		},
		/**
		 * Inserta o actualiza una conversación y reordena por `last_message_at`
		 * (más reciente primero, nulls al final), igual que el índice del backend.
		 */
		upsertConversation(state, conversation) {
			if (!conversation || !conversation.id) {
				return
			}
			let index = state.conversations.findIndex(c => c.id == conversation.id)
			if (index == -1) {
				state.conversations.unshift(conversation)
			} else {
				// Merge superficial: conserva props que un payload parcial no traiga.
				state.conversations.splice(index, 1, Object.assign({}, state.conversations[index], conversation))
			}
			state.conversations.sort((a, b) => {
				return new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0)
			})
		},
		removeConversation(state, conversation_id) {
			state.conversations = state.conversations.filter(c => c.id != conversation_id)
		},
		setSelectedConversationId(state, id) {
			state.selected_conversation_id = id
			state.revision_seleccion++
			state.loading_messages = false
			state.loading_more_messages = false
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
		 * Agrega un mensaje al final (recién enviado, o el assistant pendiente del 201).
		 */
		appendMessage(state, message) {
			state.messages.push(message)
		},
		/**
		 * Agrega un mensaje con id que la conversación en pantalla todavía NO tiene; si ya
		 * está, no hace nada (misión asistente-masivas-imagenes-y-remito, 19/9/2026,
		 * contrato §4).
		 *
		 * Existe por el mensaje que escribe el job de imágenes de categorías cuando termina:
		 * llega por `ChatIaMensajeActualizado` sin que nadie haya enviado nada, así que no hay
		 * globo optimista ni assistant pendiente del 201 al que parchear, y con patchMessage
		 * solo se lo veía al recargar. Es a propósito que NO parchee lo que ya está: así el
		 * 201 de sendMessage también puede usarla sin pisar con 'pendiente' un assistant que
		 * el broadcast ya trajo 'listo' (ver el .then de sendMessage).
		 *
		 * No duplica: el mismo mensaje dos veces (broadcast + reconexión de Echo, dos eventos
		 * seguidos) se encuentra por id la segunda vez. Y respeta el orden por id, que es el
		 * cronológico: va antes del primer mensaje con id mayor si lo hay, y si no, al final
		 * (el caso normal: es lo más nuevo de la conversación). Los globos optimistas no
		 * tienen id todavía y no cuentan.
		 */
		appendMessageIfMissing(state, message) {
			if (!message || !message.id) {
				return
			}
			let ya_esta = state.messages.some(m => m.id == message.id)
			if (ya_esta) {
				return
			}
			let siguiente = state.messages.findIndex(m => m.id && Number(m.id) > Number(message.id))
			if (siguiente == -1) {
				state.messages.push(message)
				return
			}
			state.messages.splice(siguiente, 0, message)
		},
		/**
		 * Actualiza un mensaje existente por id (ej: el assistant pasó de 'pendiente'
		 * a 'listo' vía broadcast/polling). Si no está en la conversación abierta, no hace nada.
		 */
		patchMessage(state, message) {
			let index = state.messages.findIndex(m => m.id == message.id)
			if (index != -1) {
				state.messages.splice(index, 1, Object.assign({}, state.messages[index], message))
			}
		},
		/**
		 * Reemplaza UNA tarjeta de carga adentro de su mensaje con la AccionIa que devolvió
		 * confirmar o cancelar (misión asistente-ia-acciones, §4 del plan). Ubica el mensaje
		 * por `ai_message_id` y la tarjeta por `id`, y la cambia con splice: en Vue 2 una
		 * asignación por índice (`acciones[i] = ...`) no redibuja, splice sí.
		 *
		 * Busca en `state.messages`, que es la conversación en pantalla tanto del panel
		 * flotante como del sidebar del informe del mostrador (los dos leen de acá). Si el
		 * mensaje ya no está (se cambió de conversación mientras viajaba el POST), no hace
		 * nada: al volver a esa conversación la página se pide de nuevo y trae el estado real.
		 */
		patchAccion(state, accion) {
			if (!accion || !accion.id) {
				return
			}
			let message = state.messages.find(m => m.id == accion.ai_message_id)
			if (!message || !Array.isArray(message.acciones)) {
				return
			}
			let index = message.acciones.findIndex(a => a.id == accion.id)
			if (index != -1) {
				message.acciones.splice(index, 1, accion)
			}
		},
		/**
		 * Reemplaza un globo optimista (por `local_id`) con el mensaje real que devolvió el POST.
		 */
		replaceLocalMessage(state, payload) {
			let index = state.messages.findIndex(m => m.local_id == payload.local_id)
			if (index != -1) {
				state.messages.splice(index, 1, payload.message)
			}
		},
		/**
		 * Marca un globo optimista (por `local_id`) con un estado_local nuevo (ej: 'error').
		 */
		patchLocalMessage(state, payload) {
			let index = state.messages.findIndex(m => m.local_id == payload.local_id)
			if (index != -1) {
				state.messages.splice(index, 1, Object.assign({}, state.messages[index], payload.patch))
			}
		},
		removeLocalMessage(state, local_id) {
			state.messages = state.messages.filter(m => m.local_id != local_id)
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
		setSidebarWidth(state, value) {
			state.sidebar_width = value
		},
		setPanelWidth(state, value) {
			state.panel_width = value
		},
		setRespuestaDemorada(state, value) {
			state.respuesta_demorada = value
		},
		setSeleccionSinRecarga(state, value) {
			state.seleccion_sin_recarga = value
		},
		/**
		 * Deja pedido que se abra la cuenta corriente de un cliente (clic en una mención).
		 * Lo atiende CuentaCorrienteDeMencion.vue.
		 *
		 * @param {Object} state
		 * @param {Object} payload { client_id, nombre }
		 */
		pedirCuentaCorrienteDeCliente(state, payload) {
			if (!payload || !payload.client_id) {
				return
			}
			let token = state.mencion_cuenta_corriente ? state.mencion_cuenta_corriente.token + 1 : 1
			state.mencion_cuenta_corriente = {
				client_id: payload.client_id,
				nombre: payload.nombre || '',
				token: token,
			}
		},
		/**
		 * Guarda la ficha de un artículo en la memoria de la sesión.
		 *
		 * Se reasigna el objeto entero en vez de escribir la clave: en Vue 2 una clave
		 * agregada a un objeto no es reactiva, y acá hace falta que lo sea (la tarjeta del
		 * hover se dibuja leyendo esto). Object.assign evita tener que importar Vue solo
		 * para un $set.
		 *
		 * @param {Object} state
		 * @param {Object} payload { id, ficha }
		 */
		setFichaDeArticulo(state, payload) {
			if (!payload || !payload.id) {
				return
			}
			let agregado = {}
			agregado[payload.id] = payload.ficha
			state.fichas_de_articulos = Object.assign({}, state.fichas_de_articulos, agregado)
		},
		setMiConsumo(state, value) {
			state.mi_consumo = value || null
		},
		setAsistenteConfig(state, value) {
			state.asistente_config = value || null
		},
		setMcpConexion(state, value) {
			state.mcp_conexion = value || null
		},
		setMcpConexionNoDisponible(state, value) {
			state.mcp_conexion_no_disponible = Boolean(value)
		},
		setMcpChatgpt(state, value) {
			state.mcp_chatgpt = value || null
		},
		setMcpChatgptNoDisponible(state, value) {
			state.mcp_chatgpt_no_disponible = Boolean(value)
		},
		setConsumoDetalle(state, value) {
			state.consumo_detalle = value || null
		},
		setConsumoDetalleCargando(state, value) {
			state.consumo_detalle_cargando = Boolean(value)
		},
		setConsumoDetalleError(state, value) {
			state.consumo_detalle_error = value || null
		},
		setConsumoDetalleNoDisponible(state, value) {
			state.consumo_detalle_no_disponible = Boolean(value)
		},
		setConsumoPeriodo(state, value) {
			state.consumo_periodo = value || null
		},
	},
	actions: {
		/**
		 * Carga la bandeja de conversaciones de la persona.
		 */
		getConversations({ commit, state }) {
			const revision = state.revision_sesion
			commit('setLoadingConversations', true)
			commit('setErrorConversations', '')
			return axios.get('/api/ai-conversations', { skip_navigation_cancel: true })
				.then(res => {
					if (state.revision_sesion !== revision) return
					commit('setLoadingConversations', false)
					commit('setConversations', res.data.models)
					return res.data.models
				})
				.catch(err => {
					if (state.revision_sesion !== revision) return
					commit('setLoadingConversations', false)
					/*
						🔴 Este .catch se tragaba el fallo con un console.log y nada más, así que
						la bandeja quedaba vacía y muda: un 403 de `SoloElDuenoIa` se veía igual
						que una cuenta sin conversaciones. Ahora el motivo queda en el estado y
						ConversationList.vue lo muestra en el mismo lugar del aviso.

						El mensaje del backend manda cuando viene (es el que explica el caso: "Solo
						el dueño puede usar el asistente de IA."); si no hay respuesta —corte de
						red, timeout— se dice eso, que es lo único que se sabe.
					*/
					let motivo = ''
					if (err && err.response && err.response.data && err.response.data.message) {
						motivo = err.response.data.message
					} else if (err && !err.response) {
						motivo = 'No pudimos conectarnos con el servidor. Revisá tu conexión y volvé a intentar.'
					} else {
						motivo = 'No pudimos cargar tus conversaciones. Volvé a intentar en un momento.'
					}
					commit('setErrorConversations', motivo)
					console.log(err)
				})
		},
		/**
		 * Crea una conversación vacía y la deja seleccionada. La usa `sendMessage`
		 * cuando se escribe el primer mensaje sin conversación abierta.
		 *
		 * @returns {Promise} resuelve con la conversación creada.
		 */
		createConversation({ commit, state }) {
			const revision_sesion = state.revision_sesion
			const revision_seleccion = state.revision_seleccion
			return axios.post('/api/ai-conversations', null, { skip_navigation_cancel: true })
				.then(res => {
					if (state.revision_sesion !== revision_sesion) return null
					commit('upsertConversation', res.data.model)
					// La selección no dispara recarga: la conversación recién nace y el
					// globo optimista del primer mensaje ya está en pantalla.
					if (state.revision_seleccion === revision_seleccion) {
						commit('setSeleccionSinRecarga', true)
						commit('setSelectedConversationId', res.data.model.id)
					}
					return res.data.model
				})
		},
		/**
		 * Borra una conversación (y sus mensajes, del lado del backend). Si era la
		 * abierta, pasa a la siguiente con actividad o deja una conversación nueva.
		 */
		deleteConversation({ commit, state, dispatch }, conversation_id) {
			return axios.delete('/api/ai-conversations/' + conversation_id)
				.then(() => {
					// Si se estaba esperando una respuesta de esta conversación, ya no
					// hay a quién esperarle (R3: la carrera del job con lo borrado).
					if (espera.conversation_id == conversation_id) {
						dispatch('cancelarEsperaDeRespuesta')
					}
					commit('removeConversation', conversation_id)
					if (state.selected_conversation_id == conversation_id) {
						let siguiente = state.conversations.length ? state.conversations[0].id : null
						commit('setSelectedConversationId', siguiente)
						if (!siguiente) {
							commit('setMessages', [])
						}
					}
				})
		},
		/**
		 * Trae una página de mensajes de la conversación indicada.
		 * page=1 reemplaza la conversación (apertura); page>1 antepone (scroll hacia arriba).
		 *
		 * @param {Object} payload { conversation_id, page }
		 */
		getMessages({ commit, state, dispatch }, payload) {
			const revision = state.revision_sesion
			const seleccion = state.revision_seleccion
			let conversation_id = payload.conversation_id
			let page = payload.page || 1
			if (page == 1) {
				commit('setLoadingMessages', true)
			} else {
				commit('setLoadingMoreMessages', true)
			}
			return axios.get('/api/ai-conversations/' + conversation_id + '/messages', {
				skip_navigation_cancel: true,
				params: {
					page: page,
				},
			})
				.then(res => {
					// Una lectura de otro hilo no toca los mensajes ni el indicador de carga vigente.
					if (state.revision_sesion !== revision || state.revision_seleccion !== seleccion || conversation_id != state.selected_conversation_id) return
					let paginator = res.data.models
					// El backend devuelve DESC (más nuevo primero); para renderizar de arriba
					// a abajo se necesita orden ascendente, así que se invierte cada página.
					let chronological_chunk = paginator.data.slice().reverse()
					if (page == 1) {
						commit('setMessages', chronological_chunk)
						commit('setLoadingMessages', false)
						// Si la conversación quedó con una respuesta a medio generar
						// (reapertura del panel, F5, reconexión), la espera se re-arma:
						// sin esto el pendiente dependería solo del evento de Echo.
						if (chronological_chunk.length) {
							const es_pendiente = mensaje => mensaje.rol == 'assistant' && mensaje.estado == 'pendiente'
							const es_chat_trasladado = state.conversations.some(hilo => hilo.id == conversation_id && hilo.origen === 'prueba_trasladada')
							// Una respuesta vieja puede llegar después del turno personal en curso.
							const pendiente = es_chat_trasladado
								? chronological_chunk.find(es_pendiente)
								: chronological_chunk[chronological_chunk.length - 1]
							if (pendiente && es_pendiente(pendiente) && espera.message_id != pendiente.id) {
								dispatch('esperarRespuesta', {
									conversation_id: conversation_id,
									message_id: pendiente.id,
								})
							}
						}
					} else {
						commit('prependMessages', chronological_chunk)
						commit('setLoadingMoreMessages', false)
					}
					commit('setMessagesPage', paginator.current_page)
					commit('setMessagesLastPage', paginator.last_page)
				})
				.catch(err => {
					if (state.revision_sesion !== revision || state.revision_seleccion !== seleccion || conversation_id != state.selected_conversation_id) return
					commit('setLoadingMessages', false)
					commit('setLoadingMoreMessages', false)
					console.log(err)
				})
		},
		/**
		 * Envía un mensaje del usuario con globo optimista (D41): sube al toque como
		 * 'enviando', pasa a 'enviado' cuando el 201 confirma, y queda en 'error' con
		 * botón de reintento si el POST falla. Si no hay conversación abierta, primero
		 * la crea (el flujo "escribí y ya" de una conversación nueva).
		 *
		 * Un 409 `respuesta_en_curso` saca el globo y re-lanza para que el composer
		 * reponga el texto y avise (la SPA además bloquea el composer; esto cubre la
		 * carrera de dos pestañas, R2).
		 *
		 * @param {Object} payload { contenido }
		 */
		sendMessage({ commit, state, dispatch }, payload) {
			let contenido = payload.contenido
			const revision = state.revision_sesion

			proximo_local_id = proximo_local_id + 1
			let local_id = 'local-' + proximo_local_id

			commit('appendMessage', {
				local_id: local_id,
				rol: 'user',
				contenido: contenido,
				estado: 'listo',
				estado_local: 'enviando',
				traspasar_a_sistema: payload.traspasar_a_sistema,
				created_at: new Date().toISOString(),
			})

			// Con conversación abierta se manda directo; sin ella, primero se crea.
			let conversacion_lista
			if (state.selected_conversation_id) {
				conversacion_lista = Promise.resolve(state.selected_conversation_id)
			} else {
				conversacion_lista = dispatch('createConversation')
					.then(conversation => {
						return conversation && conversation.id
					})
			}

			return conversacion_lista
				.then(conversation_id => {
					if (!conversation_id || state.revision_sesion !== revision) return
					return axios.post('/api/ai-conversations/' + conversation_id + '/messages', {
						contenido: contenido,
						// Habilita las tarjetas de carga para ESTA respuesta (§2.1 del plan de
						// asistente-ia-acciones). Va siempre en true porque esta SPA sabe
						// pintarlas: sin la clave el API responde de solo lectura (que es lo que
						// les pasa a las pestañas con la SPA vieja), y un API viejo la ignora.
						acciones: true,
						agentes_version: payload.agentes_version,
						traspasar_a_sistema: payload.traspasar_a_sistema,
					}, {
						// `skip_navigation_cancel`: AsistenteIaFloatingButton es global (App.vue);
						// cambiar de pantalla después de mandar no tiene que cancelar el envío
						// (misión cartel-sin-conexion-accesorios, 18/9/2026).
						skip_navigation_cancel: true,
					})
						.then(res => {
							if (state.revision_sesion !== revision) return
							commit('upsertConversation', {
								id: conversation_id,
								last_message_at: new Date().toISOString(),
								...(res.data.sistema_exclusivo_at ? { sistema_exclusivo_at: res.data.sistema_exclusivo_at } : {}),
							})
							if (state.selected_conversation_id != conversation_id) return res.data
							// Conserva el local_id para que el :key del globo no cambie: si
							// cambiara, Vue re-montaría el nodo y la animación de entrada
							// parpadearía en la transición enviando -> enviado.
							const enviado = Object.assign({}, res.data.user_message, {
								estado_local: 'enviado',
								local_id: local_id,
							})
							commit('replaceLocalMessage', { local_id: local_id, message: enviado })
							commit('appendMessageIfMissing', enviado)
							// "IfMissing" porque desde que fetchMessage agrega lo que no está
							// (19/9/2026), el broadcast del assistant 'listo' puede ganarle a
							// esta respuesta si el hosting la demora más de lo que tarda el
							// job: ya estaría en pantalla, y volver a agregarlo dejaría dos
							// globos, uno 'pendiente' para siempre (patchMessage parchea el
							// primero por id) y Confirmar deshabilitado en todas las tarjetas.
							commit('appendMessageIfMissing', res.data.assistant_message)
							// Arranca el polling de respaldo del broadcast (D46).
							dispatch('esperarRespuesta', {
								conversation_id: conversation_id,
								message_id: res.data.assistant_message.id,
							})
							return res.data
						})
				})
				.catch(err => {
					if (state.revision_sesion !== revision) return
					let data = err.response && err.response.data
					if (err.response && err.response.status == 409 && data && data.code === 'confirmar_traspaso_a_sistema') {
						commit('removeLocalMessage', local_id)
						return dispatch('getConversations').then(() => { throw err })
					}
					if (err.response && err.response.status == 409 && data && data.code == 'respuesta_en_curso') {
						// Ya hay una respuesta generándose: el globo optimista se saca y el
						// composer (que re-lanza) repone el texto para no perder lo escrito.
						commit('removeLocalMessage', local_id)
						throw err
					}
					// Cualquier otra falla deja el globo en error con su texto adentro:
					// el botón "Reintentar" del globo es el aviso, no hace falta toast.
					commit('patchLocalMessage', {
						local_id: local_id,
						patch: { estado_local: 'error' },
					})
					console.log(err)
				})
		},
		/**
		 * Reintenta un globo que quedó en error: lo saca y vuelve a enviar el mismo texto.
		 *
		 * @param {Object} message el mensaje local con estado_local 'error'
		 */
		retryMessage({ commit, dispatch }, message) {
			commit('removeLocalMessage', message.local_id)
			return dispatch('sendMessage', {
				contenido: message.contenido,
				agentes_version: message.traspasar_a_sistema ? 1 : undefined,
				traspasar_a_sistema: message.traspasar_a_sistema,
			})
		},
		/**
		 * Confirma una tarjeta de carga: el API registra lo que dice la tarjeta, autenticado
		 * como la persona que hizo clic (§2.4 del plan de asistente-ia-acciones). La
		 * conversación sale del mensaje que trae la tarjeta (`ai_conversation_id`), no de la
		 * seleccionada: la tarjeta también se ve en el sidebar del informe del mostrador.
		 *
		 * Si la tarjeta queda confirmada, avisa a la pantalla donde quedó la carga
		 * (refrescarPantallaDeLaAccion).
		 *
		 * @param {Object} payload { conversation_id, accion, ruta_actual } (`ruta_actual`: name de la ruta en pantalla, lo manda la tarjeta)
		 * @returns {Promise} resuelve con { model, status, message } y la tarjeta ya parcheada (200, 409, 422), o rechaza con { status, message, con_json }.
		 */
		confirmarAccion({ commit, dispatch }, payload) {
			return resolver_accion(commit, payload, 'confirmar')
				.then(resultado => {
					// Un 200 confirmada dejó una carga nueva, y un 409 que devuelve la tarjeta ya
					// confirmada es el reintento después de un corte (el primer pedido sí había
					// llegado): en los dos casos la pantalla donde quedó la carga no se enteró.
					let model = resultado.model
					if (model && model.estado == 'confirmada' && (resultado.status == 200 || resultado.status == 409)) {
						dispatch('refrescarPantallaDeLaAccion', {
							accion: model,
							ruta_actual: payload.ruta_actual,
						})
					}
					return resultado
				})
		},
		/**
		 * Cancela una tarjeta de carga sin registrar nada (§2.5).
		 *
		 * @param {Object} payload { conversation_id, accion }
		 * @returns {Promise} resuelve con { model, status, message } y la tarjeta ya parcheada (200, 409), o rechaza con { status, message, con_json }.
		 */
		cancelarAccion({ commit }, payload) {
			return resolver_accion(commit, payload, 'cancelar')
		},
		/**
		 * Hace que la pantalla donde quedó una carga confirmada muestre lo registrado. La llaman
		 * confirmarAccion (al confirmar) y la tarjeta (AccionCard.vue::ir_a_la_ruta, al tocar
		 * "Ver en …"). Arreglo tras el chequeo independiente de asistente-ia-acciones (§4) y misión
		 * ver-en-del-asistente-refresca-destino (10/10/2026).
		 *
		 * 🔴 Por qué existe: el API no avisa las altas por broadcast
		 * (Controller::sendAddModelNotification arranca con `return;`) y la carga de una pantalla de
		 * listado la hace el menú (nav.js::setRoute) o la solapa (horizontal-nav::callMethods). Ni
		 * confirmar ni entrar por `$router.push` pasan por ahí: desde Reportes, "Ver en Gastos"
		 * llegaba a "No hay Gastos" con el gasto en la base.
		 *
		 * La pantalla sale de ruta_de_la_accion y el store de store_de_la_pantalla; la SPA no conoce
		 * la semántica de cada tipo de tarjeta. Dos casos con reglas propias:
		 *
		 * - 'pending' -> agenda/cargar, que vuelve a pedir el rango vigente, solo si la agenda ya se
		 *   cargó (`desde`). Si no, Agenda/Index.vue la carga al montarse. La vista Realizadas no se
		 *   refresca: su rango vive en el componente.
		 * - 'cheque' -> cheque_banco/getModels (el catálogo que lee el select de banco en cualquier
		 *   pago: se refresca aunque no se esté en Cheques) y cheque/getModels solo con Tesorería >
		 *   Cheques a la vista (GET cheque es la carga pesada del módulo). Al llegar no: la pide
		 *   Cheques.vue al montarse.
		 * - pago (ruta null) -> current_acount/getModels, solo con el modal de cuenta corriente
		 *   abierto y su cuenta cargada.
		 *
		 * El resto, según PANTALLAS:
		 *
		 * - Al CONFIRMAR (sin `al_tocar_ver`): solo la pantalla que está a la vista (`ruta_actual`),
		 *   en la página que se está mirando y sin borrar una búsqueda de la persona. Una pantalla que
		 *   no se ve no se carga: puede ser un rango largo o un listado pesado.
		 * - Al tocar "Ver en …" (`al_tocar_ver`), en tres momentos que manda la tarjeta:
		 *   - 'antes_de_navegar': solo pone el día en las pantallas por día, para que la vista que
		 *     se monta ya pida el día correcto. No pide nada.
		 *   - 'al_llegar' (el push ya resolvió): pide lo que la vista no pide sola al montarse.
		 *   - sin momento (ya se estaba en esa pantalla): pone el día y pide.
		 *   Va a la página 1 (lo nuevo queda arriba, id DESC). Abrir un día borra una búsqueda de
		 *   Gastos, como elegir un día en ControlFecha; en una tabla paginada se re-ejecuta la
		 *   búsqueda en vez de borrarla.
		 *
		 * @param {Object} payload { accion, ruta_actual, al_tocar_ver, momento } la AiMessageAction
		 *   confirmada, el name de la ruta en pantalla, si viene del botón "Ver en …" y, en ese caso,
		 *   'antes_de_navegar' | 'al_llegar' | null
		 */
		refrescarPantallaDeLaAccion({ rootState, dispatch, commit }, payload) {
			let accion = payload ? payload.accion : null
			let ruta = ruta_de_la_accion(accion)
			let destino = ruta ? ruta.name : null
			let al_tocar_ver = Boolean(payload && payload.al_tocar_ver)
			let momento = payload && payload.momento ? payload.momento : null
			let a_la_vista = Boolean(destino) && payload.ruta_actual == destino

			if (destino == 'pending') {
				if (momento != 'antes_de_navegar' && rootState.agenda && rootState.agenda.desde) {
					dispatch('agenda/cargar', null, { root: true })
				}
				return
			}

			if (destino == 'cheque') {
				if (momento == 'antes_de_navegar') {
					return
				}
				// El catálogo, siempre (ver el docblock): es lo que lee el select del cheque.
				dispatch('cheque_banco/getModels', null, { root: true })

				// La tabla de cheques, solo si está a la vista y la vista no la está pidiendo sola.
				if (a_la_vista && momento != 'al_llegar') {
					dispatch('cheque/getModels', null, { root: true })
				}
				return
			}

			if (!destino) {
				let cuenta = rootState.current_acount
				let con_cuenta = Boolean(cuenta && cuenta.from_model && cuenta.from_model.id && cuenta.from_credit_account && cuenta.from_credit_account.id)
				if (con_cuenta && modal_de_cuenta_corriente_abierto()) {
					dispatch('current_acount/getModels', null, { root: true })
				}
				return
			}

			let nombre = store_de_la_pantalla(accion, ruta)
			let estado = nombre ? rootState[nombre] : null
			if (!estado) {
				return
			}
			let pantalla = tiene(PANTALLAS, nombre) ? PANTALLAS[nombre] : {}
			let por_dia = Boolean(pantalla.por_dia && (estado.from_dates || pantalla.vuelve_a_por_dia))
			let historico = Boolean(pantalla.por_dia && !estado.from_dates)
			let listado = Boolean(pantalla.listado || historico)
			let carga_sola = Boolean(pantalla.carga_sola || historico)

			if (!al_tocar_ver) {
				if (!a_la_vista) {
					return
				}
				if (listado) {
					recargar_listado(dispatch, nombre, estado, estado.filter_page || 1)
					return
				}
				if (!busqueda_real(estado)) {
					dispatch(nombre + '/getModels', null, { root: true })
				}
				return
			}

			let dia = por_dia && momento != 'al_llegar' ? dia_a_abrir(accion, ruta) : null
			if (dia) {
				commit(nombre + '/setFromDate', dia, { root: true })
				commit(nombre + '/setUntilDate', '', { root: true })
			}
			let la_vista_lo_pide = carga_sola && !(listado && busqueda_real(estado))
			if (momento == 'antes_de_navegar' || (momento == 'al_llegar' && la_vista_lo_pide) || !a_la_vista) {
				return
			}
			if (listado) {
				recargar_listado(dispatch, nombre, estado, 1)
				return
			}
			dispatch(nombre + '/getModels', null, { root: true })
		},
		/**
		 * Vuelve a pedir los mensajes en pantalla que tienen alguna tarjeta en 'propuesta'
		 * (arreglo tras el chequeo independiente, §4 del plan de asistente-ia-acciones).
		 *
		 * Por qué: cuando la persona corrige una tarjeta por chat, el API pasa la anterior a
		 * 'reemplazada' (§3.5), pero esa tarjeta vive en OTRO mensaje que la SPA ya tenía y nadie
		 * se lo avisa: seguía ofreciendo Confirmar hasta que la tocabas y volvía el 409. Lo
		 * disparan fetchMessage (el camino del evento de Echo) y el polling de respaldo cuando un
		 * mensaje del asistente pasa a 'listo' con tarjetas (trae_tarjetas).
		 *
		 * Un GET por mensaje, y solo de los que pueden haber cambiado: una tarjeta que ya no está
		 * en 'propuesta' no cambia de estado por una respuesta nueva.
		 *
		 * @param {Object} payload { conversation_id, message_id } el mensaje que acaba de llegar (ese no se vuelve a pedir)
		 */
		refrescarTarjetasPropuestas({ state, commit }, payload) {
			if (state.selected_conversation_id != payload.conversation_id) {
				return
			}
			let con_propuestas = state.messages.filter(m => {
				let tiene_propuesta = Array.isArray(m.acciones) && m.acciones.some(accion => accion.estado == 'propuesta')
				return m.id && m.id != payload.message_id && tiene_propuesta
			})
			con_propuestas.forEach(m => {
				axios.get('/api/ai-conversations/' + payload.conversation_id + '/messages/' + m.id, {
					// Es un refresco de cortesía: si falla, no hay nada que avisarle a la persona.
					skip_global_error_event: true,
				})
					.then(res => {
						// Si mientras tanto se abrió otra conversación, no se pisa la que está en pantalla.
						if (state.selected_conversation_id == payload.conversation_id) {
							commit('patchMessage', res.data.model)
						}
					})
					.catch(err => {
						// La tarjeta queda como estaba; si la tocan, el 409 del API la corrige.
						console.log(err)
					})
			})
		},
		/**
		 * Busca UN mensaje por REST. Es la otra mitad del evento liviano
		 * `ChatIaMensajeActualizado` (D8/D45): el broadcast avisa ids y estado, y el
		 * texto se pide siempre por acá, autenticado. También lo usa el polling.
		 *
		 * @param {Object} payload { conversation_id, message_id }
		 */
		fetchMessage({ state, commit, dispatch }, payload) {
			return axios.get('/api/ai-conversations/' + payload.conversation_id + '/messages/' + payload.message_id)
				.then(res => {
					let model = res.data.model
					// Solo pisa la conversación en pantalla; si el usuario ya está en
					// otra, con refrescar la bandeja alcanza.
					if (state.selected_conversation_id == payload.conversation_id) {
						// Si el mensaje ya está en pantalla se actualiza; si NO está, se
						// agrega (misión asistente-masivas-imagenes-y-remito, 19/9/2026,
						// contrato §4): es el mensaje que escribe el job de imágenes de
						// categorías al terminar, sin turno del usuario, con lo asignado y
						// una tarjeta por categoría dudosa. Hasta hoy se perdía hasta
						// recargar. El watch de messages.length de Conversation.vue baja el
						// scroll solo, y las tarjetas que trae disparan el refresco de abajo.
						commit('patchMessage', model)
						commit('appendMessageIfMissing', model)
						// Una respuesta con tarjetas puede haber reemplazado tarjetas de
						// mensajes anteriores: se refrescan las que siguen en 'propuesta'.
						if (trae_tarjetas(model)) {
							dispatch('refrescarTarjetasPropuestas', {
								conversation_id: payload.conversation_id,
								message_id: model.id,
							})
						}
					}
					if (model.estado != 'pendiente') {
						// La respuesta llegó (o quedó en error amigable): si el polling
						// seguía esperando este mensaje, ya no tiene nada que esperar.
						if (espera.message_id == payload.message_id) {
							dispatch('cancelarEsperaDeRespuesta')
						}
						// Refresca la bandeja: sube last_message_at y trae el título que
						// el job de inferencia haya escrito mientras tanto (D20).
						dispatch('getConversations')
					}
					return model
				})
		},
		/**
		 * Polling de respaldo del broadcast (D46), molde ai-excel-import: token de
		 * corrida chequeado en las CUATRO puertas (antes de la consulta, en el .then,
		 * en el .catch y en el agendador), 5 fallos de red seguidos para rendirse,
		 * cadencia de 3s los primeros 30s y 6s después, y corte a los 300s dejando
		 * el aviso de demora (R8: la cola es compartida con las importaciones). El
		 * porqué de los 300s --y de con qué números del backend está atado-- está
		 * donde se aplica el corte, en agendar_proxima_consulta().
		 * Arranca al enviar y se apaga en cuanto el mensaje deja de estar pendiente,
		 * por evento o por el propio polling.
		 *
		 * @param {Object} payload { conversation_id, message_id }
		 */
		esperarRespuesta({ state, commit, dispatch }, payload) {
			// Una espera nueva invalida cualquier corrida anterior (único ++token).
			dispatch('cancelarEsperaDeRespuesta')

			// El token se captura DESPUÉS de cancelar, que es quien lo incrementó.
			let token_corrida = espera.token
			espera.message_id = payload.message_id
			espera.conversation_id = payload.conversation_id

			let inicio = Date.now()
			let fallos_consecutivos = 0

			function consultar() {

				/* Punto de chequeo: la función que ejecuta la consulta. */
				if (token_corrida !== espera.token) return

				axios.get('/api/ai-conversations/' + payload.conversation_id + '/messages/' + payload.message_id, {
					timeout: 30000,
				})
					.then(res => {

						/* Punto de chequeo: el .then de cada GET de polling. */
						if (token_corrida !== espera.token) return

						fallos_consecutivos = 0
						let model = res.data.model

						if (model.estado != 'pendiente') {
							terminar_espera_sin_invalidar()
							commit('setRespuestaDemorada', false)
							if (state.selected_conversation_id == payload.conversation_id) {
								commit('patchMessage', model)
								// Mismo refresco que fetchMessage: la respuesta puede haber
								// reemplazado tarjetas de mensajes anteriores.
								if (trae_tarjetas(model)) {
									dispatch('refrescarTarjetasPropuestas', {
										conversation_id: payload.conversation_id,
										message_id: model.id,
									})
								}
							}
							dispatch('getConversations')
							return
						}

						// Sigue pendiente: se trae SOLO la línea de progreso («Buscando las
						// ventas…», misión app-ia-y-memoria) para el indicador de pensando
						// (misión agente-mejoras-uso-real, 29/10/2026). El API la escribe sin
						// broadcast, así que este polling es la única vía por la que llega.
						//
						// 🔴 Solo progreso y el motivo del reintento: el pendiente no tiene texto ni
						// tarjetas todavía, y parchearlo completo podría pisar con vacío algo que
						// el evento de Echo ya hubiera traído. Sin la clave (API viejo) no se toca
						// nada y el indicador dice "Pensando…".
						if (state.selected_conversation_id == payload.conversation_id && typeof model.progreso != 'undefined') {
							commit('patchMessage', {
								id: model.id,
								progreso: model.progreso || null,
								detalle_fallo: model.detalle_fallo || null,
							})
						}

						agendar_proxima_consulta()
					})
					.catch(err => {

						/* Punto de chequeo: el .catch de cada GET de polling. */
						if (token_corrida !== espera.token) return

						// Un 404 no es un corte de red: la conversación o el mensaje ya
						// no existen (borrados en el medio) y no hay nada que esperar.
						if (err.response && err.response.status == 404) {
							terminar_espera_sin_invalidar()
							return
						}

						// Un fallo suelto no aborta la espera; recién 5 SEGUIDOS rinden
						// el polling (el evento de Echo sigue siendo la otra vía).
						fallos_consecutivos = fallos_consecutivos + 1

						if (fallos_consecutivos >= 5) {
							terminar_espera_sin_invalidar()
							console.log('Polling del chat IA rendido tras 5 fallos de red seguidos')
							return
						}

						agendar_proxima_consulta()
					})
			}

			function agendar_proxima_consulta() {

				/* Punto de chequeo: el agendador del siguiente ciclo. */
				if (token_corrida !== espera.token) return

				let transcurrido = Date.now() - inicio

				// 🔴 360000 (6 min) y NO 300000, y el número está ATADO a tres del backend
				// (misión agente-ia-mano-derecha, bloque A3, 16/9/2026). La cadena, con la
				// cuenta hecha:
				//
				//   timeout por llamada a Anthropic   60 s  (AsistenteIaService::TIMEOUT_SEGUNDOS)
				//   presupuesto del loop de tools    210 s  (PRESUPUESTO_SEGUNDOS)
				//   peor caso real           210 + 60 = 270 s  (el presupuesto se chequea ANTES
				//                                   de cada llamada: la que está en vuelo no se corta)
				//   timeout del job                  300 s  (ResponderMensajeChatIaJob)
				//   corte de este polling            360 s  (este número)
				//
				// 🔴 POR QUÉ 360 Y NO 300: 300 contra 300 es un EMPATE, no un "mayor", y este
				// escalón tiene que ser el ÚLTIMO de la cadena. Y los dos relojes ni siquiera
				// arrancan juntos: el de la SPA arranca AL DESPACHAR el job y el del job recién
				// cuando el worker lo levanta, así que la espera EN LA COLA corre solo del lado
				// de la SPA. Con los dos en 300 la SPA se rendía ANTES de que el job muriera
				// --justo la ventana que este número tenía que cubrir--. Los 60 s de diferencia
				// son el margen de esa cola.
				//
				// Este corte tiene que quedar por encima de los 270, no de los 210. Y no es
				// cosmético: acá no se muestra solamente el aviso de demora --se llama a
				// terminar_espera_sin_invalidar() y el polling DEJA DE PEDIR--. Con Pusher
				// caído, una respuesta que llega a los 200 s no le aparecía nunca al dueño en
				// esa pestaña. Con el presupuesto viejo de 150 s el agujero ya existía; con
				// 210 se agrandaba.
				//
				// Si alguien toca uno de los cinco números, tiene que tocar los cinco.
				if (transcurrido >= 360000) {
					terminar_espera_sin_invalidar()
					// El mensaje sigue 'pendiente' en el backend: el indicador de
					// pensando queda, con el aviso de demora abajo, y si al final la
					// respuesta llega el evento de Echo la registra igual.
					commit('setRespuestaDemorada', true)
					return
				}

				/* Cada 3s el primer medio minuto; cada 6s después (menos ruido). */
				let intervalo = transcurrido < 30000 ? 3000 : 6000

				espera.timer_id = setTimeout(function () {

					/* Punto de chequeo: al disparar el timer. */
					if (token_corrida !== espera.token) return

					consultar()

				}, intervalo)
			}

			consultar()
		},
		/**
		 * ÚNICO lugar autorizado a invalidar el token de la espera (regla del molde,
		 * grupo 303). Lo usan: una espera nueva al arrancar, fetchMessage cuando el
		 * mensaje esperado se resolvió por evento, y el borrado de la conversación.
		 */
		cancelarEsperaDeRespuesta({ commit }) {
			espera.token = espera.token + 1
			if (espera.timer_id) {
				clearTimeout(espera.timer_id)
				espera.timer_id = null
			}
			espera.message_id = null
			espera.conversation_id = null
			commit('setRespuestaDemorada', false)
		},
		/**
		 * Me gusta / no me gusta de una respuesta del agente, con el comentario del no me gusta
		 * (misión agente-mejoras-uso-real, 29/10/2026, contrato C1):
		 * `PUT api/ai-mensajes/{message_id}/valoracion` con `{ valoracion, comentario }`, que
		 * devuelve `{ model: { id, valoracion, valoracion_comentario, valorado_at } }`.
		 *
		 * Optimista, como un "me gusta" de cualquier chat: el mensaje cambia en pantalla al toque
		 * (patchMessage), y la promesa rechaza si el PUT falla para que
		 * mensaje/agente/ValoracionMensaje.vue avise.
		 *
		 * 🔴 EN FILA POR MENSAJE (`colas_de_valoracion`, arriba de todo). Cada pedido sale recién
		 * cuando terminó el anterior del mismo mensaje, así el servidor los guarda en el orden en
		 * que se tocaron. La fila recuerda lo último que el servidor CONFIRMÓ, y eso decide qué se
		 * ve al terminar:
		 *   - Si terminó el último pedido de la fila, en pantalla queda lo que devolvió el servidor
		 *     (es la verdad: un comentario de puros espacios, por ejemplo, lo guarda como null) o,
		 *     si falló, lo último confirmado. NO lo que había antes de tocar, que podía ser otro
		 *     cambio optimista todavía sin guardar.
		 *   - Si detrás viene otro pedido, no se toca la pantalla: ya muestra el cambio más nuevo,
		 *     y el que lo cierre va a dejar la verdad.
		 * Al abrir una fila nueva, lo de la pantalla cuenta como confirmado: sin pedidos en vuelo,
		 * lo que se ve es lo que vino del servidor.
		 *
		 * Reglas del contrato que se reflejan también en lo optimista: `null` saca la valoración y
		 * el comentario; con `me_gusta` el comentario se borra; el comentario solo viaja con
		 * `no_me_gusta` y si hay algo escrito o elegido (si no, no se manda la clave).
		 *
		 * 🔴 Las dos banderas no decoran. `skip_global_error_event`: el aviso de un fallo lo da el
		 * componente (sin la bandera, el interceptor de main.js tiraría ADEMÁS su toast genérico).
		 * `skip_navigation_cancel`: el chat es global (App.vue) y cambiar de pantalla con el PUT en
		 * vuelo --tocar «Ver en …» justo después de valorar-- lo cancelaría en el navegador aunque el
		 * API ya lo hubiera guardado, y la pantalla volvería atrás algo que quedó registrado.
		 *
		 * Los valores del mensaje se leen con `|| null`: contra un API viejo, o una base que todavía
		 * no tiene las columnas, `valoracion` y `valoracion_comentario` no vienen.
		 *
		 * @param {Object} payload { message_id, valoracion: 'me_gusta'|'no_me_gusta'|null, comentario? }
		 * @returns {Promise} resuelve con el `model` del API; rechaza con el error de axios.
		 */
		valorarMensaje({ commit, state }, payload) {
			let message_id = payload.message_id
			let clave = String(message_id)
			let valoracion = payload.valoracion || null
			let comentario = null
			if (valoracion == 'no_me_gusta' && typeof payload.comentario == 'string' && payload.comentario.trim() != '') {
				comentario = payload.comentario.trim()
			}

			let cola = colas_de_valoracion[clave]
			if (!cola) {
				let actual = state.messages.find(m => m.id == message_id)
				cola = {
					ultima: Promise.resolve(),
					confirmado: {
						valoracion: actual ? (actual.valoracion || null) : null,
						valoracion_comentario: actual ? (actual.valoracion_comentario || null) : null,
					},
					emitidos: 0,
					pendientes: 0,
				}
				colas_de_valoracion[clave] = cola
			}
			cola.emitidos = cola.emitidos + 1
			cola.pendientes = cola.pendientes + 1
			let turno = cola.emitidos

			// true si después de este pedido no se pidió otro para el mismo mensaje.
			let es_el_ultimo = function () {
				return turno === cola.emitidos
			}
			// Cierra el pedido; la fila se borra cuando ya no le queda ninguno.
			let terminar = function () {
				cola.pendientes = cola.pendientes - 1
				if (cola.pendientes === 0 && colas_de_valoracion[clave] === cola) {
					delete colas_de_valoracion[clave]
				}
			}

			commit('patchMessage', {
				id: message_id,
				valoracion: valoracion,
				valoracion_comentario: comentario,
			})

			let body = { valoracion: valoracion }
			if (comentario) {
				body.comentario = comentario
			}

			let esta = cola.ultima
				.then(() => {
					return axios.put('/api/ai-mensajes/' + message_id + '/valoracion', body, {
						skip_global_error_event: true,
						skip_navigation_cancel: true,
					})
				})
				.then(res => {
					let model = res && res.data && res.data.model ? res.data.model : null
					if (model && model.id) {
						cola.confirmado = {
							valoracion: model.valoracion || null,
							valoracion_comentario: model.valoracion_comentario || null,
							valorado_at: model.valorado_at || null,
						}
					} else {
						cola.confirmado = {
							valoracion: valoracion,
							valoracion_comentario: comentario,
						}
					}
					if (es_el_ultimo()) {
						commit('patchMessage', Object.assign({ id: message_id }, cola.confirmado))
					}
					terminar()
					return model
				}, err => {
					if (es_el_ultimo()) {
						commit('patchMessage', Object.assign({ id: message_id }, cola.confirmado))
					}
					terminar()
					console.log(err)
					return Promise.reject(err)
				})

			// La fila sigue aunque este pedido falle: el siguiente sale igual.
			cola.ultima = esta.catch(() => null)
			return esta
		},
		/**
		 * Persiste las preferencias de UI de la PERSONA (posición del botón flotante,
		 * ancho de la sidebar, ancho del modal) con un debounce de 500 ms: una sola
		 * escritura por gesto, y si dos gestos se pisan los payloads se funden. El endpoint
		 * resuelve con Auth::user() (mismo criterio que set-dark-mode: es por persona, no
		 * por cuenta).
		 *
		 * ⚠️ El .catch() de abajo se traga el error a propósito (una coordenada perdida no
		 * justifica molestar al usuario), y eso vuelve INVISIBLE un 422 por rango. Los
		 * rangos que valida el endpoint y los que clampa Panel.vue tienen que decir el
		 * mismo número: si divergen, el ancho se pierde en silencio y recién se nota al
		 * recargar.
		 *
		 * @param {Object} payload { chat_ia_fab_position?, chat_ia_sidebar_width?, chat_ia_panel_width? }
		 */
		savePreferences(context, payload) {
			preferencias_pendientes = Object.assign({}, preferencias_pendientes || {}, payload)
			if (preferencias_timer_id) {
				clearTimeout(preferencias_timer_id)
			}
			preferencias_timer_id = setTimeout(() => {
				let body = preferencias_pendientes
				preferencias_pendientes = null
				preferencias_timer_id = null
				axios.put('/api/user/set-chat-ia-preferencias', body)
					.catch(err => {
						// La preferencia quedó igual en localStorage / estado local: no es
						// bloqueante y no se molesta al usuario por una coordenada.
						console.log(err)
					})
			}, 500)
		},
		/**
		 * Ficha de un artículo para la tarjeta del hover (§2 del contrato de la misión
		 * agente-ia-mano-derecha): foto, precio, listas, proveedor y stock por depósito en
		 * UN request.
		 *
		 * Se memoriza por id: el mouse cruza el mismo nombre varias veces mientras se lee
		 * un mensaje, y sin esto cada pasada sería un pedido nuevo. El precio y el stock
		 * quedan congelados hasta recargar la página, y está bien para lo que es: una
		 * ojeada de dos segundos, no la pantalla desde la que se decide nada. El listado de
		 * artículos y Vender siguen siendo la fuente.
		 *
		 * 🔴 `skip_global_error_event`: el fallo lo cuenta la propia tarjeta. Sin la
		 * bandera, el interceptor de main.js además dispara errorEvent y la persona ve un
		 * toast de error por pasar el mouse por encima de una palabra.
		 *
		 * @param {Object} contexto
		 * @param {Number} article_id
		 * @returns {Promise} resuelve con la ficha; rechaza sin valor útil (la tarjeta solo
		 *                    necesita saber que no se pudo).
		 */
		fetchFichaArticulo({ state, commit }, article_id) {
			if (!article_id) {
				return Promise.reject()
			}
			if (state.fichas_de_articulos[article_id]) {
				return Promise.resolve(state.fichas_de_articulos[article_id])
			}
			return axios.get('/api/articles/' + article_id + '/ficha-asistente', {
				skip_global_error_event: true,
			})
				.then(res => {
					// El contrato dibuja la ficha en la raíz de la respuesta, pero el resto
					// de este API contesta { model: ... }: se aceptan las dos formas para
					// que un ajuste en esa punta no deje la tarjeta vacía sin explicación.
					let ficha = (res.data && res.data.model) ? res.data.model : res.data
					commit('setFichaDeArticulo', { id: article_id, ficha: ficha })
					return ficha
				})
				.catch(err => {
					console.log(err)
					return Promise.reject()
				})
		},
		/**
		 * El cliente completo, con sus `credit_accounts`, para abrir el modal de cuenta
		 * corriente desde una mención (§3 del contrato).
		 *
		 * El camino es `GET clients/{id}/para-cuenta-corriente`, que devuelve lo justo y ya
		 * resuelve del lado servidor qué cuentas corresponden (la de dólares solo con la
		 * extensión `ventas_en_dolares`).
		 *
		 * ⚠️ Y si ese endpoint no está, se cae a `GET client/{id}` —el mismo que usa el
		 * header del sidebar de WhatsApp por `client/getModel`, que trae el cliente con
		 * `Client::scopeWithAll()`—. No es un adorno: los dos repos no llegan a producción
		 * al mismo tiempo, así que puede haber esta SPA hablando con un API que todavía no
		 * tiene la ruta. El 404 se comprueba UNA vez por carga de página y de ahí en más se
		 * va derecho al viejo. El viejo pesa más pero trae de más, no de menos
		 * (`limite_credito`, `current_acounts_count`), así que el modal se ve igual o mejor.
		 *
		 * @param {Object} contexto
		 * @param {Number} client_id
		 * @returns {Promise} resuelve con el cliente; rechaza sin valor útil.
		 */
		fetchClienteParaCuentaCorriente(contexto, client_id) {
			if (!client_id) {
				return Promise.reject()
			}
			let pedir_al_viejo = function () {
				return axios.get('/api/client/' + client_id, { skip_global_error_event: true })
					.then(res => {
						return (res.data && res.data.model) ? res.data.model : res.data
					})
			}

			if (sin_endpoint_de_cuenta_corriente) {
				return pedir_al_viejo()
					.catch(err => {
						console.log(err)
						return Promise.reject()
					})
			}

			return axios.get('/api/clients/' + client_id + '/para-cuenta-corriente', {
				skip_global_error_event: true,
			})
				.then(res => {
					return (res.data && res.data.model) ? res.data.model : res.data
				})
				.catch(err => {
					let status = err.response ? err.response.status : 0
					// 404 y 405 son los dos que devuelve Laravel cuando la ruta no existe
					// (según cómo esté armado el grupo). Un 403, un 500 o un corte de red
					// NO son "no está la ruta" y no habilitan el camino viejo.
					if (status != 404 && status != 405) {
						console.log(err)
						return Promise.reject()
					}
					sin_endpoint_de_cuenta_corriente = true
					return pedir_al_viejo()
						.catch(err_viejo => {
							console.log(err_viejo)
							return Promise.reject()
						})
				})
		},
		/**
		 * Trae el consumo de IA del mes del dueño para el footer del panel (S2, misión
		 * foto-sucursal-y-asistente-configurable): tokens/interacciones del mes contra el tope
		 * del plan, más el modo de pensamiento activo. Lo dispara el panel al abrirse.
		 *
		 * 🔴 skip_global_error_event: si el API es viejo y la ruta no existe (404), el consumo
		 * queda null y el footer NO se muestra (degradación limpia, igual que las tarjetas de
		 * carga contra un API sin ese endpoint). Sin la bandera, el interceptor de main.js
		 * dispararía un toast de error al abrir el panel contra un backend sin `mi-consumo-ia`.
		 *
		 * @returns {Promise}
		 */
		fetchMiConsumo({ commit, state }) {
			const revision = state.revision_sesion
			return axios.get('/api/mi-consumo-ia', {
				skip_global_error_event: true,
				skip_navigation_cancel: true,
			})
				.then(res => {
					if (state.revision_sesion !== revision) return
					commit('setMiConsumo', res.data)
					return res.data
				})
				.catch(err => {
					if (state.revision_sesion !== revision) return
					commit('setMiConsumo', null)
					console.log(err)
				})
		},
		/**
		 * Trae el detalle del consumo del plan en dólares (GET api/mi-consumo-ia/detalle): saldo, gastado,
		 * rubros, tokens por agente, búsquedas de Serper (paginadas), imágenes y embeddings de un período.
		 *
		 * 🔴 skip_global_error_event y skip_navigation_cancel por el mismo motivo que fetchMcpConexion: el
		 * modal vive en el anfitrión global y el fallo se muestra en la sección con «Reintentar», sin el
		 * toast genérico. Un 404 (API viejo sin la ruta) NO es un error para mostrar: se marca
		 * `consumo_detalle_no_disponible` y se RESUELVE. Cualquier otro fallo se marca y se rechaza.
		 * Una respuesta que llega después de un cambio de sesión se descarta (revision_sesion).
		 *
		 * @param {Object} [payload] { periodo: 'AAAA-MM' (opcional), pagina: N (opcional) }
		 * @returns {Promise} resuelve con el detalle (o null si el API no tiene la función).
		 */
		fetchConsumoDetalle({ commit, state }, { periodo, pagina } = {}) {
			const revision = state.revision_sesion
			const params = {}
			if (periodo) {
				params.periodo = periodo
			}
			if (pagina) {
				params.pagina = pagina
			}
			commit('setConsumoDetalleCargando', true)
			commit('setConsumoDetalleError', null)
			return axios.get('/api/mi-consumo-ia/detalle', {
				params,
				skip_global_error_event: true,
				skip_navigation_cancel: true,
			})
				.then(res => {
					if (state.revision_sesion !== revision) return null
					commit('setConsumoDetalleCargando', false)
					commit('setConsumoDetalleNoDisponible', false)
					commit('setConsumoDetalle', res.data)
					return res.data
				})
				.catch(err => {
					if (state.revision_sesion !== revision) return null
					commit('setConsumoDetalleCargando', false)
					const status = err && err.response ? err.response.status : 0
					if (status == 404) {
						commit('setConsumoDetalleNoDisponible', true)
						commit('setConsumoDetalle', null)
						return null
					}
					const mensaje = err && err.response && err.response.data && err.response.data.message
						? err.response.data.message
						: 'No pudimos cargar el uso de tu plan.'
					commit('setConsumoDetalleError', mensaje)
					console.log(err)
					return Promise.reject(err)
				})
		},
		/**
		 * Trae la config del agente del dueño (S3): confianza y modo de pensamiento.
		 *
		 * 🔴 skip_global_error_event: contra un API viejo la ruta no existe (404) y la config
		 * queda como estaba (null → el modal usa los defaults del sistema); sin la bandera, el
		 * interceptor de main.js tiraría un toast al abrir el modal contra ese backend.
		 *
		 * @returns {Promise}
		 */
		fetchAsistenteConfig({ commit }) {
			return axios.get('/api/user/asistente-config', {
				skip_global_error_event: true,
			})
				.then(res => {
					commit('setAsistenteConfig', res.data)
					return res.data
				})
				.catch(err => {
					// No se pisa lo que hubiera: si en esta sesión ya se eligió algo, queda.
					console.log(err)
				})
		},
		/**
		 * Guarda la config del agente del dueño (S3). El error se propaga para que el modal
		 * avise con un toast propio (por eso skip_global_error_event: no queremos ADEMÁS el
		 * toast genérico del interceptor). Refleja en el store lo que devuelve el API, o el
		 * payload enviado si la respuesta no trae los campos.
		 *
		 * El payload viaja ENTERO, sin filtrar claves: `proveedor` (misión proveedores-ia-deepseek)
		 * llega al API tal como lo manda el modal, y una clave que el API no conozca la ignora.
		 *
		 * @param {Object} payload { confianza, pensamiento, proveedor }
		 * @returns {Promise}
		 */
		guardarAsistenteConfig({ commit }, payload) {
			return axios.put('/api/user/asistente-config', payload, {
				skip_global_error_event: true,
			})
				.then(res => {
					let data = res.data && res.data.confianza ? res.data : payload
					commit('setAsistenteConfig', data)
					return data
				})
		},
		/**
		 * Trae la ficha de la conexión MCP del dueño (misión asistente-mcp): si hay una clave
		 * activa, desde cuándo, cuándo se usó por última vez y la URL del servidor. La dispara el
		 * modal de configuración al abrirse.
		 *
		 * 🔴 skip_global_error_event: contra un API viejo la ruta no existe y el GET da 404 (o 405,
		 * según cómo esté armado el grupo de rutas). Eso NO es un error para mostrar: se marca
		 * `mcp_conexion_no_disponible` y se RESUELVE, así el modal muestra "Tu sistema todavía no
		 * tiene esta función" y sigue andando. Cualquier otro fallo (403, 500, corte de red) sí se
		 * propaga, para que el modal lo distinga de "no está la función".
		 *
		 * @returns {Promise} resuelve con la ficha (o null si el API no tiene la función).
		 */
		fetchMcpConexion({ commit }) {
			return axios.get('/api/mcp/conexion', {
				skip_global_error_event: true,
				// `skip_navigation_cancel`: el modal vive en AsistenteIaFloatingButton, que es global
				// (App.vue), así que el interceptor de request de main.js le colgaría el CancelToken
				// de navegación y cambiar de pantalla con el pedido en vuelo lo cancelaría. Acá se
				// vería como un "No pudimos consultar" falso; en el POST es peor: el API ya creó la
				// clave pero la respuesta —la ÚNICA vez que viaja— se pierde y el dueño no la ve.
				skip_navigation_cancel: true,
			})
				.then(res => {
					commit('setMcpConexionNoDisponible', false)
					commit('setMcpConexion', res.data)
					return res.data
				})
				.catch(err => {
					let status = err && err.response ? err.response.status : 0
					if (status == 404 || status == 405) {
						commit('setMcpConexionNoDisponible', true)
						commit('setMcpConexion', null)
						return null
					}
					console.log(err)
					return Promise.reject(err)
				})
		},
		/**
		 * Genera una clave de conexión nueva (POST). El API revoca las anteriores de la persona y
		 * devuelve 201 { token, url, activa: true, creada_at, ultimo_uso_at: null, ejemplos:
		 * { claude_code, claude_desktop, anthropic_api } }.
		 *
		 * 🔴 Al store va la ficha SIN `token` ni `ejemplos` (ver el comentario de `mcp_conexion`):
		 * la clave se muestra una sola vez y no se persiste en ningún lado del navegador. La
		 * respuesta COMPLETA se devuelve al modal, que es el único que la ve, la muestra desde su
		 * estado local y la tira al cerrarse.
		 *
		 * El error se propaga para que el modal avise con un toast propio (por eso
		 * skip_global_error_event: no queremos ADEMÁS el toast genérico del interceptor).
		 *
		 * @returns {Promise} resuelve con la respuesta completa del API (con el token).
		 */
		crearMcpConexion({ commit }) {
			return axios.post('/api/mcp/conexion', {}, {
				skip_global_error_event: true,
				// `skip_navigation_cancel`: si el dueño navega con el POST en vuelo, el API ya creó
				// la clave (y revocó la anterior) pero la respuesta se cancelaría acá, y la clave,
				// que viaja UNA sola vez, no se mostraría nunca. Ver fetchMcpConexion.
				skip_navigation_cancel: true,
			})
				.then(res => {
					let data = res.data || {}
					let ficha = {}
					Object.keys(data).forEach(clave => {
						if (clave != 'token' && clave != 'ejemplos') {
							ficha[clave] = data[clave]
						}
					})
					commit('setMcpConexionNoDisponible', false)
					commit('setMcpConexion', ficha)
					return data
				})
		},
		/**
		 * Revoca la conexión (DELETE): la clave deja de autenticar en el acto y las apps que la
		 * tenían configurada dejan de funcionar. El API devuelve 200 { activa: false, nombre: 'mcp',
		 * creada_at: null, ultimo_uso_at: null, url }, que pasa a ser la ficha. El error se propaga
		 * para que el modal avise con un toast propio.
		 *
		 * @returns {Promise} resuelve con la ficha ya revocada.
		 */
		revocarMcpConexion({ commit }) {
			return axios.delete('/api/mcp/conexion', {
				skip_global_error_event: true,
				// `skip_navigation_cancel`: la revocación ya ocurrió en el API aunque el dueño
				// navegue; la ficha del store tiene que enterarse igual. Ver fetchMcpConexion.
				skip_navigation_cancel: true,
			})
				.then(res => {
					let ficha = res.data && typeof res.data == 'object' ? res.data : {}
					if (typeof ficha.activa == 'undefined') {
						ficha.activa = false
					}
					commit('setMcpConexion', ficha)
					return ficha
				})
		},
		/**
		 * Prende o apaga el permiso «Puede importar Excel» de la clave viva (PUT, misión mcp-listas-excel).
		 * El API cambia las habilidades del MISMO token (la clave que ya tiene la automatización no se
		 * rota) y devuelve la misma ficha que GET api/mcp/conexion, que pasa a ser la del store.
		 *
		 * El valor viaja siempre como booleano real. Si el pedido falla (403, 409 sin clave, corte de red)
		 * la promesa se rechaza SIN tocar la ficha que ya estaba: el modal vuelve el switch a su valor
		 * anterior y avisa con un toast propio (por eso skip_global_error_event).
		 *
		 * @param {Boolean} puede true prende el permiso; false lo apaga.
		 * @returns {Promise} resuelve con la ficha actualizada.
		 */
		cambiarPermisoImportarExcelMcp({ commit }, puede) {
			return axios.put('/api/mcp/conexion/permisos', { puede_importar_excel: Boolean(puede) }, {
				skip_global_error_event: true,
				// `skip_navigation_cancel`: el permiso ya cambió en el API aunque el dueño navegue;
				// la ficha del store tiene que enterarse igual. Ver fetchMcpConexion.
				skip_navigation_cancel: true,
			})
				.then(res => {
					commit('setMcpConexion', res.data)
					return res.data
				})
		},
		/**
		 * Trae la ficha de la conexión de ChatGPT del dueño (misión mcp-chatgpt-oauth): si está conectada, desde
		 * cuándo, el último uso, la URL del servidor MCP y el permiso de importar Excel.
		 *
		 * Un 404 o 405 (API viejo sin la ruta) NO es un error para mostrar: se marca
		 * `mcp_chatgpt_no_disponible`, se deja la ficha en null y se RESUELVE, así la tarjeta dice «Disponible
		 * próximamente». Cualquier otro fallo (403, 500, corte de red) se propaga.
		 *
		 * @returns {Promise} resuelve con la ficha (o null si el API no tiene la función).
		 */
		fetchMcpChatgpt({ commit }) {
			return axios.get('/api/mcp/conexion/chatgpt', {
				skip_global_error_event: true,
				// Mismo motivo que fetchMcpConexion: el modal es global y no debe cancelarse al navegar.
				skip_navigation_cancel: true,
			})
				.then(res => {
					commit('setMcpChatgptNoDisponible', false)
					commit('setMcpChatgpt', res.data)
					return res.data
				})
				.catch(err => {
					let status = err && err.response ? err.response.status : 0
					if (status == 404 || status == 405) {
						commit('setMcpChatgptNoDisponible', true)
						commit('setMcpChatgpt', null)
						return null
					}
					console.log(err)
					return Promise.reject(err)
				})
		},
		/**
		 * Prende o apaga el permiso «Puede importar Excel» de la conexión de ChatGPT (PUT). Viaja siempre como
		 * booleano real. Si el pedido falla (409 sin conexión, 403, corte de red) la promesa se rechaza SIN
		 * tocar la ficha: la tarjeta vuelve el switch atrás y avisa con un toast propio.
		 *
		 * @param {Boolean} puede true prende el permiso; false lo apaga.
		 * @returns {Promise} resuelve con la ficha actualizada.
		 */
		cambiarPermisoImportarExcelChatgpt({ commit }, puede) {
			return axios.put('/api/mcp/conexion/chatgpt/permisos', { puede_importar_excel: Boolean(puede) }, {
				skip_global_error_event: true,
				skip_navigation_cancel: true,
			})
				.then(res => {
					commit('setMcpChatgpt', res.data)
					return res.data
				})
		},
		/**
		 * Desconecta ChatGPT (DELETE): los tokens se revocan en el API y ChatGPT tiene que autorizar de nuevo.
		 * El API devuelve la ficha con `conectada: false`, que pasa a ser la del store. El error se propaga
		 * para que la tarjeta avise con un toast propio.
		 *
		 * @returns {Promise} resuelve con la ficha ya desconectada.
		 */
		desconectarMcpChatgpt({ commit }) {
			return axios.delete('/api/mcp/conexion/chatgpt', {
				skip_global_error_event: true,
				skip_navigation_cancel: true,
			})
				.then(res => {
					let ficha = res.data && typeof res.data == 'object' ? res.data : {}
					if (typeof ficha.conectada == 'undefined') {
						ficha.conectada = false
					}
					commit('setMcpChatgpt', ficha)
					return ficha
				})
		},
	},
}
