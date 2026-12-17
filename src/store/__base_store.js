import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

import moment from 'moment'
import generals from '@/common-vue/mixins/generals'
import filters_mixin from '@/common-vue/mixins/filters'

/**
 * Tope de iteraciones del encadenado de páginas por store, por corrida. Un `last_page`
 * disparatado del backend dejaría al front pidiendo páginas para siempre; este número es
 * generoso (cientos de páginas) para no cortar catálogos grandes en uso real.
 */
const TOPE_PAGINAS_SEGURIDAD = 500

/**
 * Factory de módulo base Vuex para stores de modelos.
 *
 * Objetivo:
 * - Evitar duplicación (la mayoría de stores comparten state/mutations/actions).
 * - Permitir override total (Opción A): cualquier store puede agregar o reescribir state/mutations/actions.
 * - Evitar state compartido entre módulos: el state se construye por función (nuevo objeto por store).
 *
 * Notas:
 * - Mantiene el estilo del proyecto (promesas .then/.catch, sin async/await).
 * - Pensado para stores "CRUD + filtros + selección" usados por la tabla común.
 *
 * @param {Object} options Configuración/overrides del store concreto.
 * @param {Object|Function} options.state Estado extra u override. Si es función, se invoca al construir state.
 * @param {Object} options.mutations Mutations extra u override.
 * @param {Object} options.actions Actions extra u override.
 * @param {Object} options.getters Getters extra u override.
 * @param {Object} options.modules Submódulos Vuex.
 * @returns {Object} Módulo Vuex namespaced listo para registrar.
 */
export default function __base_store(options = {}) {
	/** Estado custom del store concreto (puede ser objeto o función). */
	let custom_state = options.state
	/** Features opcionales del store (apagadas por default). */
	let features = options.features || {}
	/** Mutations custom del store concreto (se mergean, y pueden pisar las base). */
	let custom_mutations = options.mutations || {}
	/** Actions custom del store concreto (se mergean, y pueden pisar las base). */
	let custom_actions = options.actions || {}
	/** Getters custom del store concreto (se mergean, y pueden pisar las base). */
	let custom_getters = options.getters || {}
	/** Submódulos custom del store concreto (ej: article tiene modules internos). */
	let custom_modules = options.modules || {}

	/**
	 * Construye el state base del módulo.
	 * Se retorna como función para que cada módulo tenga su propio state (no compartido).
	 */
	function base_state() {
		/** Estado base compartido por la mayoría de modelos (tabla, filtros, selección, etc). */
		let base = {
			model_name: '',
			route_prefix: '',
			from_dates: false,
			is_selecteable: false,

			use_per_page: false,

			from_date: moment().format('YYYY-MM-DD'),
			until_date: '',

			page: 1,
			per_page: 50,
			total_pages: 1,

			models: [],
			model: {},
			selected: [],
			filters: [],
			filtered: [],
			is_filtered: false,
			filter_page: 1,
			total_filter_pages: null,
			total_filter_results: 0,
			filter_per_page: 50,
			loading_filtered: false,

			// Token de "intencion vigente" sobre esta tabla: que fecha/rango mira el usuario, o que
			// busqueda disparo. Lo incrementa `incrementar_consulta_vigente_token`, llamada desde
			// getModels (cambio de fecha, de rango o de modo, vía ControlFecha.vue) y al arrancar
			// runFilter/runGlobalSearch (busqueda nueva o cambio de pagina). Cada una de esas acciones
			// captura el valor vigente ANTES de salir a pedir al backend, y en su `.then()` solo
			// commitea el resultado si el token no cambio mientras la request viajaba.
			//
			// 🔴 Guarda puntual contra la carrera documentada el 21/9/2026 (mision
			// compras-tabla-vacia-por-fecha, cliente Arfren): sin esto, una respuesta de
			// runGlobalSearch/runFilter que llega DESPUES de que el usuario ya cambio de dia
			// (ControlFecha.vue::changeFromDate, que resetea is_filtered=false y pide el dia nuevo con
			// getModels) pisa is_filtered=true + filtered=[...] con datos que no tienen nada que ver
			// con el dia que la pantalla esta mostrando ahora. display/Index.vue renderiza `filtered`
			// en cuanto is_filtered es true, asi que la tabla queda mostrando el resultado viejo de la
			// busqueda (a veces vacio) mientras el total (que no mira is_filtered, lee `models`
			// directo) ya tiene el valor correcto del dia nuevo. Sin error de consola ni de red: la
			// respuesta que pierde la carrera es un 200 normal, solo que tardio.
			//
			// No sacar este guard "para simplificar" ni reemplazarlo por un debounce/throttle en el
			// input: el problema no es que se disparen muchas requests, es que pueden volver en
			// cualquier orden, y el guard es lo unico que garantiza que gane la mas nueva.
			consulta_vigente_token: 0,

			// Token de la "descarga de models" vigente: identifica a la cadena de `_getModels` (pagina 1, 2,
			// 3...) que tiene derecho a escribir en `models`. Lo incrementa `incrementar_descarga_de_models_
			// token` cada vez que arranca `getModels` (el base y el wrapper de localStorage de `article`).
			// Cada cadena captura el valor vigente al empezar, se lo pasa a sus paginas siguientes y, cuando
			// llega una respuesta, solo escribe si el token sigue siendo el suyo.
			//
			// 🔴 Guarda contra la carrera medida el 13/10/2026 (T0.9 del relevamiento de demo2 4.3.9): el
			// click en el menu (nav.js::setRoute) y el created() de la pantalla piden `getModels` casi a la
			// vez, porque la guarda `!models.length` de la pantalla no protege mientras la primera respuesta
			// sigue en vuelo. En un store con `use_per_page` (`provider`, `client`, `article`,
			// `sync_to_tn_article`) las dos cadenas comparten `state.page` y cada respuesta
			// hace `addModels` (concat): quedaba 20 + 20 = 40 filas, cada proveedor dos veces. En los stores
			// que no paginan `setModels` reemplaza y el solape no se notaba.
			//
			// Con una sola cadena en vuelo el token no cambia y el comportamiento es el de siempre. Con dos,
			// la respuesta de la cadena vieja se descarta entera (no toca `models`, `page` ni `loading`, y
			// no encadena la pagina siguiente) y gana la ultima en arrancar.
			//
			// 🔴 NO reutilizar `consulta_vigente_token`: a ese lo incrementan tambien runFilter y
			// runGlobalSearch, asi que una busqueda tipeada mientras baja el catalogo cortaria la descarga
			// de `models` a medias. Son dos intenciones distintas y cada una lleva su propio token.
			//
			// OJO, no lo cubre todo: `panel_control` tambien es `use_per_page`, pero es un store plano (no
			// sale de este factory) con su propio getModels/_getModels, asi que este token no lo alcanza y su
			// solape sigue siendo posible. Tampoco se consulta en `sale` ni en `whatsapp_bot_config`, que
			// traen su `_getModels` propio (ahi el token se incrementa y no se mira: inocuo).
			descarga_de_models_token: 0,

			delete: null,
			delete_image_prop: null,
			delete_image_model: null,

			prop_model_to_delete: null,

			display: 'table',

			loading: false,

			props_to_show: [],

			// Columnas de la tabla por ámbito de vista: { por_entregar: [...props] }. Existe porque
			// una misma tabla puede mirarse desde más de una pantalla con columnas distintas sin
			// pisar `props_to_show`, que es la del listado principal del módulo. El primer caso es
			// Ventas > Por Entregar, que comparte el store `sale` con el listado de Ventas
			// (preference_type `table_por_entregar`, ver column_preferences_helper.js). Arranca
			// vacío y ningún módulo lo escribe salvo el que lo necesita.
			props_to_show_por_ambito: {},

			// Flag que indica si el estado filtered fue cargado por un buscador rápido sin usar el FilterForm (ej. el buscador general).
			// Permite distinguir entre "filtrado por formulario" y "filtrado por buscador rápido".
			filtered_without_filter_form: false,

			// Payload completo (query_value, props, relation_props, extra_filters) de la última búsqueda
			// disparada por el buscador general (BuscadorGeneral). Se persiste para que la paginación
			// pueda repetir la misma búsqueda solo cambiando la página, sin volver a armar el payload.
			global_search_payload: null,

			// Filtros extra que vienen de un control SIEMPRE VISIBLE de la barra del módulo (hoy: el
			// select de sucursal del Listado de artículos), en la forma { key, operator, value } que
			// entiende ExtraFiltersHelper del backend.
			//
			// 🔴 Vive acá y NO adentro de global_search_payload, por la misma razón que state.filters:
			// el payload se persiste para que la paginación repita la búsqueda, así que un criterio
			// guardado ahí adentro seguiría aplicándose después de que el usuario lo sacó. Los
			// criterios que el usuario puede cambiar en cualquier momento se leen del state EN CADA
			// request; el payload persistido solo describe la búsqueda de texto.
			//
			// Arranca vacío y ningún módulo lo escribe salvo el que lo necesita: para todos los demás
			// stores construidos con este factory, esto no cambia absolutamente nada.
			extra_filters_de_barra: [],

			// Desglose de coincidencias de la ultima busqueda del buscador general (grupo 274): que
			// propiedad aporto cada resultado de la pagina que se esta viendo. null cuando la respuesta
			// no lo trae (listado por defecto, o busqueda sin criterio de texto).
			global_search_matches: null,

			// Contador que se incrementa SOLO cuando el usuario dispara una busqueda nueva (no en los
			// cambios de pagina). El componente de notificacion lo observa para saber cuando mostrarse:
			// sin esto, la notificacion reaparecia en cada clic de la paginacion, que es la clase de
			// insistencia que hace que un cartel util se vuelva molesto.
			global_search_matches_nonce: 0,

			// Contador que se incrementa cada vez que un filtro de columna apaga la busqueda del
			// buscador general (la exclusion mutua que pidio Lucas el 28/8/2026). El buscador lo
			// observa para vaciar lo que muestra: el texto tipeado y los valores de los filtros fijos.
			//
			// 🔴 Hace falta un aviso explicito porque mirar global_search_payload NO alcanza: ese
			// apagado deja el payload SIN criterios pero CON el orden (ver
			// aplicar_filtros_de_columna_exclusivos), o sea exactamente igual al que deja
			// runListadoPorDefecto al entrar al modulo. Y esos dos casos piden cosas opuestas: el
			// primero tiene que resetear los filtros fijos, el segundo NO (pisaria los default_value
			// que el usuario configuro, que se cargan en paralelo).
			buscador_general_apagado_nonce: 0,

			// Flag que distingue "listado por defecto" (filtered poblado por la carga automática al
			// entrar al módulo, con todos los registros paginados) de una búsqueda real escrita por el
			// usuario. La UI lo usa para no mostrar carteles de "filtro activo" (título "con filtro",
			// botón de limpiar búsqueda, botón de quitar filtros) cuando en realidad no hay ningún
			// criterio puesto, solo el listado inicial.
			listado_por_defecto: false,

			// Suma de saldos (pesos y dólares) de TODOS los registros que matchean el filtro vigente
			// en el backend, sin importar la página en la que está parado el usuario. La llena
			// runGlobalSearch con lo que devuelve globalSearch() del backend (SUM en SQL sobre el
			// mismo WHERE que arma la tabla, sin LIMIT/OFFSET). `null` para los modelos que no tienen
			// columnas de saldo (el backend solo lo calcula si la tabla tiene `saldo_pesos`) y para
			// cuando todavía no corrió ninguna búsqueda.
			saldos_filtrados: null,

			// Totales que el SERVIDOR calculó para la busqueda vigente, sobre el conjunto completo y no
			// sobre la pagina que se ve. Los llenan runGlobalSearch y runFilter con `res.data.totales`.
			// `null` cuando la respuesta no los trae: es lo que pasa en TODOS los modelos salvo cuando el
			// store concreto manda una marca en el pedido a traves del getter `cuerpo_extra_de_busqueda`
			// (hoy solo `sale`, en la pantalla de Ventas, ver src/store/sale/index.js) y la API es lo
			// bastante nueva como para responderla. Tambien es `null` con una API vieja, que ignora la
			// marca: el que lo lee (mixins/sale.js) vuelve entonces al calculo del navegador de siempre.
			//
			// 🔴 Se vuelve a null en los mismos lugares donde se resetea `saldos_filtrados` (los dos
			// getModels): son el mismo tipo de dato, "lo que calculo el backend para la busqueda vigente",
			// y no tiene que sobrevivir a una busqueda que ya no esta en pantalla.
			totales_de_busqueda: null,
			/**
			 * Equivalentes de la búsqueda vigente del Listado de artículos: mapa `{ id del original: [fila, …] }` que
			 * devuelve la API en la clave paralela `equivalentes`. Es sólo para dibujar: NO entra en `filtered`, `selected`
			 * ni en el total (de ahí leen seleccionar todos, el contador, exportar y las masivas). `null` si la
			 * respuesta no lo trae, o si se vació `filtered` (volver al catálogo).
			 */
			equivalentes_de_busqueda: null,

			/**
			 * Origen del último dropdown masivo (filtrados vs seleccionados).
			 * Lo usan modales globales fuera del árbol del menú desplegable.
			 */
			options_from_filter: false,

			/**
			 * Lista liviana (id + name, y lo que agregue cada endpoint /options) para selectores y
			 * acumuladores que necesitan el catálogo entero, sin descargar el modelo completo con
			 * withAll() al iniciar sesión (grupo 332, 4/8/2026). Ver acción `getOptions`.
			 */
			options: [],
			// Si ya se pidió una vez en esta sesión: evita re-pedir en cada `created()` que la use.
			options_loaded: false,
			loading_options: false,

			// Si el listado de este store falla por un corte de red (sin `response`), NO se
			// muestra el cartel global "No pudimos conectarnos con el servidor" (interceptor de
			// `main.js`, config `skip_global_error_event`).
			//
			// Arranca en `false` y ningún módulo lo prende salvo el que lo necesita: para todos
			// los demás stores construidos con este factory, esto no cambia absolutamente nada.
			// Pensado para listados DECORATIVOS de una pantalla que ya se arma sin ellos (ver
			// `article_pdf.js`) — nunca para el listado principal de un módulo: ahí, si el pedido
			// se cae, el cartel tiene que seguir avisando.
			omitir_cartel_de_conexion_en_listado: false,

			// Opt-in del store concreto (22/10/2026): con `true`, el listado "Por fecha" (`from_dates`)
			// se pide PAGINADO al servidor (`from-date/...?per_page=N&page=P`) en vez de bajar el día o
			// el rango entero. Es el mecanismo de Ventas (`paginado_por_fecha` de `store/sale`), armado
			// acá de forma genérica. Arranca en `false` y ningún módulo lo prende salvo el que lo
			// necesita: para todos los demás stores de este factory no cambia nada.
			paginar_por_fecha: false,

			// `true` cuando el ÚLTIMO listado "Por fecha" que llegó vino paginado por la API (`models` como
			// paginador de Laravel). Es lo que leen la barra de paginación (para mostrarse sin filtro
			// activo) y la tabla (para mandar el cambio de página al endpoint del día y NO a
			// global-search, que busca en todas las fechas): los dos son componentes comunes que solo
			// conocen `state[model_name]`. Queda en `false` con una API vieja, que ignora `per_page` y
			// devuelve el array entero: la respuesta se mira por su forma, no por lo que se pidió.
			paginado_por_fecha: false,
		}

		/**
		 * Feature: cache en localStorage para stores con endpoints preparados.
		 * Apagado por default. Pensado para `article` (usa updated_at param + endpoint deleted-models).
		 */
		if (features.local_storage) {
			// Flag que activa el cache en localStorage para el módulo.
			base.use_local_storage = false
			// Flag para cortar el uso de localStorage cuando el dataset es demasiado grande.
			base.local_storage_canceled = false
		}

		/** Estado adicional u override del store concreto. */
		let extra = {}
		if (typeof custom_state === 'function') {
			extra = custom_state() || {}
		} else if (custom_state && typeof custom_state === 'object') {
			extra = custom_state
		}

		return Object.assign({}, base, extra)
	}

	/** Mutations base (copiadas de `src/store/__base.js` y usadas por la mayoría de stores). */
	let base_mutations = {
		set_props_to_show(state, value) {
			state.props_to_show = value
		},
		/**
		 * Fija las columnas de un ámbito de vista (ver state.props_to_show_por_ambito).
		 * Reemplaza el objeto entero en vez de asignar la clave: una clave nueva sobre un objeto
		 * ya observado no es reactiva en Vue 2 sin Vue.set, y la vista no se enteraría.
		 *
		 * @param {Object} state
		 * @param {{ambito: string, props: Array}} value
		 */
		set_props_to_show_por_ambito(state, value) {
			state.props_to_show_por_ambito = {
				...state.props_to_show_por_ambito,
				[value.ambito]: value.props,
			}
		},
		set_route_prefix(state, value) {
			state.route_prefix = value
		},
		setLoading(state, value) {
			state.loading = value
		},
		setModel(state, value) {
			if (value.model) {
				state.model = value.model
				if (value.properties.length) {
					value.properties.forEach(prop => {
						state.model[prop.key] = prop.value
					})
				}
			} else {
				let obj = {
					id: null
				}
				require(`@/models/${state.model_name}`).default.properties.forEach(prop => {
					obj[prop.key] = prop.value
				})
				if (value.properties.length) {
					value.properties.forEach(prop => {
						obj[prop.key] = prop.value
					})
				}
				state.model = obj
			}
		},
		addModels(state, value) {
			state.models = state.models.concat(value)
		},
		incrementPage(state) {
			state.page++
		},
		setPage(state, value) {
			state.page = value
		},
		setTotalPages(state, value) {
			state.total_pages = value
		},
		setModels(state, value) {
			if (value) {
				state.models = value
			} else {
				state.models = []
			}
		},
		setSelectedModel(state, value) {
			state.selected_model = value
		},
		setSelected(state, value) {
			state.selected = value
		},
		addSelected(state, value) {
			let index = state.selected.findIndex(selected_model => {
				return selected_model.id == value.id
			})
			if (index != -1) {
				state.selected.splice(index, 1)
			} else {
				state.selected.push(value)
			}
		},
		setFiltered(state, value) {
			state.filtered = value
		},
		setFilters(state, value) {
			state.filters = value
		},
		addFilter(state, filter_to_add) {
			let index = state.filters.findIndex(filter => {
				return filter.key == filter_to_add.key
			})

			if (index == -1) {
				state.filters.unshift(filter_to_add)
			} else {
				state.filters.splice(index, 1, filter_to_add)
			}
		},
		/**
		 * Borra los criterios de VALOR de todos los filtros de columna, dejando los filtros en pie.
		 *
		 * La usa la exclusión mutua entre el buscador general y los filtros de columna (Lucas,
		 * 28/8/2026): "o busca por el buscador general o busca por las columnas, no se deben de
		 * poder combinar". El motivo de fondo es que los dos criterios NO viajan por el mismo
		 * camino: runGlobalSearch manda texto + filtros de columna + extra_filters juntos, pero la
		 * actualización/eliminación masiva manda SOLO `filter_form: state.filters`. Con los dos
		 * puestos, la tabla muestra la intersección y la masiva toca MÁS registros de los que se
		 * ven, en silencio.
		 *
		 * 🔴 Limpia EN EL LUGAR, mutando las propiedades que ya existen en cada filtro (que en Vue 2
		 * es reactivo porque fueron declaradas al construir el filtro). Es lo mismo que hace
		 * limpiar_filtros() de BtnRestartFilter.vue, y NO es un capricho:
		 * - `setFilters([])` vaciaría el array y con eso se cae el resaltado de la lupa
		 *   (filter_is_used() de display/table/Index.vue recorre state.filters), y las plantillas de
		 *   filtros se reconstruirían de cero en el próximo build_table_filters_from_props.
		 * - Reemplazar cada filtro por un objeto nuevo perdería las claves propias que le agrega
		 *   cada módulo.
		 *
		 * 🔴 `ordenar_de` NO se toca: ordenar no es filtrar. Es la misma doctrina que separa
		 * filter_has_active_values() de filter_has_value_criteria() en common-vue/mixins/filters.js:
		 * si acá se limpiara el orden, elegir una búsqueda en el buscador general dejaría la tabla
		 * sin la flecha de orden que el usuario había puesto (y sin el orden en sí).
		 *
		 * @param {Object} state Estado del módulo.
		 */
		limpiar_criterios_de_columna(state) {
			state.filters.forEach(filter => {
				// select y search guardan el "sin elección" como 0, no como '': con '' el control
				// del modal no vuelve a la opción neutra y filter_has_value_criteria lo seguiría
				// contando como criterio puesto.
				filter.igual_que = (filter.type == 'select' || filter.type == 'search') ? 0 : ''
				filter.mayor_que = ''
				filter.menor_que = ''
				filter.que_contenga = ''
				filter.checkbox = -1
				filter.en_blanco = false
				filter.no_en_blanco = false

				// `value` solo existe en algunos tipos de filtro; se limpia únicamente si ya estaba
				// declarada, porque agregarla acá con asignación directa no sería reactiva en Vue 2
				// y encima le inventaría una propiedad a filtros que no la usan.
				if (typeof filter.value !== 'undefined') {
					filter.value = (filter.type == 'select' || filter.type == 'search') ? 0 : ''
				}
			})
		},
		setIsFiltered(state, value) {
			state.is_filtered = value
		},
		/**
		 * Incrementa el token de "intencion vigente" (ver doc completa en `state.consulta_vigente_
		 * token`). Cualquier accion que represente que el usuario paso a otra cosa —cambio de fecha,
		 * nueva busqueda, cambio de pagina— la llama ANTES de salir a pedir al backend, para que una
		 * respuesta de la intencion anterior que siga en vuelo se pueda detectar como vencida cuando
		 * llegue.
		 *
		 * @param {Object} state Estado del modulo.
		 * @returns {void}
		 */
		incrementar_consulta_vigente_token(state) {
			state.consulta_vigente_token++
		},
		/**
		 * Incrementa el token de la "descarga de models" vigente (ver doc completa en
		 * `state.descarga_de_models_token`). La llaman `getModels` (base y wrapper de localStorage) al
		 * arrancar, ANTES de pedir la primera pagina, para que cualquier cadena de paginas anterior que
		 * siga en vuelo quede vencida y descarte su respuesta cuando llegue.
		 *
		 * @param {Object} state Estado del modulo.
		 * @returns {void}
		 */
		incrementar_descarga_de_models_token(state) {
			state.descarga_de_models_token++
		},
		add(state, value) {
			let index = state.models.findIndex(item => {
				return item.id == value.id
			})
			if (index == -1) {
				state.models.unshift(value)
			} else {
				state.models.splice(index, 1, value)
			}

			index = state.filtered.findIndex(item => {
				return item.id == value.id
			})
			if (index != -1) {
				state.filtered.splice(index, 1, value)
			}

			// Si options ya está cargado, insertar o reemplazar también ahí una version
			// reducida del modelo, o el selector no lo va a ofrecer hasta recargar la
			// pagina (grupo 332, 4/8/2026). Las claves se toman de un elemento ya
			// existente en options (las que devuelve el endpoint /options de cada
			// modelo), asi el factory no necesita saber de antemano que columnas trae
			// cada uno.
			if (state.options_loaded) {
				let claves = state.options.length ? Object.keys(state.options[0]) : ['id', 'name']
				let reducido = {}
				claves.forEach(clave => {
					reducido[clave] = value[clave]
				})

				let index_options = state.options.findIndex(item => {
					return item.id == reducido.id
				})
				if (index_options == -1) {
					state.options.unshift(reducido)
				} else {
					state.options.splice(index_options, 1, reducido)
				}
			}
		},
		setDelete(state, value) {
			state.delete = value
		},
		delete(state) {
			// Models
			let index = state.models.findIndex(model => {
				return model.id == state.delete.id
			})
			/*
				🔴 Sin esta guarda, `findIndex` devuelve -1 cuando el registro NO está en memoria y
				`splice(-1, 1)` borra el ÚLTIMO de la lista. Pasa de verdad: un borrado que llega
				de otra sesión (broadcast o `getDeletedModels`) o un borrado de algo que el store
				nunca cargó. En las sucursales significaba perder de la memoria una sucursal que
				sigue existiendo (misión eliminar-sucursal-con-stock, 5/10/2026).

				Cambio compatible: con el registro presente (el caso normal) hace exactamente lo de
				siempre; solo cambia el caso que antes borraba al registro equivocado.
			*/
			if (index != -1) {
				state.models.splice(index, 1)
			}

			// Filtereds
			index = state.filtered.findIndex(model => {
				return model.id == state.delete.id
			})
			if (index != -1) {
				state.filtered.splice(index, 1)
			}

			// Catalogo liviano (`options`): `add` lo mantiene al dia cuando esta cargado, pero el borrado no
			// lo hacia, asi que un registro borrado seguia ofreciendose en los selectores que leen `options`
			// (el filtro fijo de Proveedor / Cliente del buscador general, EndozarCheque, SelectProvider...)
			// hasta recargar la pagina. Elegirlo filtraba articulos que siguen apuntando a ese registro.
			// Misma guarda que la de `models` de arriba: sin el registro en la lista no se borra nada
			// (`splice(-1, 1)` se llevaria el ultimo).
			if (state.options_loaded) {
				index = state.options.findIndex(item => {
					return item.id == state.delete.id
				})
				if (index != -1) {
					state.options.splice(index, 1)
				}
			}

			if (state.selected_model && state.selected_model[state.plural_model_name]) {
				index = state.selected_model[state.plural_model_name].findIndex(model => {
					return model.id == state.delete.id
				})
				// Misma guarda y mismo motivo que la de `models` de arriba.
				if (index != -1) {
					state.selected_model[state.plural_model_name].splice(index, 1)
				}
			}
		},
		setDeleteImageProp(state, value) {
			state.delete_image_prop = value
		},
		setDeleteImageModel(state, value) {
			state.delete_image_model = value
		},
		deleteImage(state, value) {
			let index = state.models.images.findIndex(model => {
				return model.id == state.delete_image.id
			})
			if (index != -1) {
				state.model.images.splice(index, 1)
			}
		},
		setPropModelToDelete(state, value) {
			state.prop_model_to_delete = value
		},
		deletePropModel(state) {
			let index = state.model[state.prop_model_to_delete.key].findIndex(model => {
				return model.id == state.prop_model_to_delete.id
			})
			state.model[state.prop_model_to_delete.key].splice(index, 1)
		},
		setDisplay(state, value) {
			state.display = value
		},
		setFromDate(state, value) {
			state.from_date = value
		},
		setUntilDate(state, value) {
			state.until_date = value
		},
		setIsSelecteable(state, value) {
			state.is_selecteable = value
		},
		setFromDates(state, value) {
			state.from_dates = value
			// Pasar a Historico apaga el modo "Por fecha" paginado (ver `paginado_por_fecha` en el state) e
			// invalida el pedido "Por fecha" que siga en vuelo: sin esto la barra quedaba con los números del
			// día debajo del Historico y una respuesta tardía del día podía pisarla. Solo para los stores
			// que optaron por el modo: para el resto esta mutación sigue siendo la asignación de siempre.
			if (state.paginar_por_fecha && !value) {
				state.paginado_por_fecha = false
				state.descarga_de_models_token++
			}
		},
		incrementFilterPage(state) {
			state.filter_page++
		},
		setFilterPage(state, value) {
			state.filter_page = value
		},
		setFilterPerPage(state, value) {
			let n = parseInt(value, 10)
			if (isNaN(n) || n < 1) {
				n = 5
			}
			if (n > 200) {
				n = 200
			}
			state.filter_per_page = n
		},
		setTotalFilterPages(state, value) {
			state.total_filter_pages = value
		},
		setTotalFilterResults(state, value) {
			state.total_filter_results = value
		},
		/**
		 * Persiste (o limpia, con `null`) la suma de saldos que devolvió el backend para el filtro
		 * vigente. Ver la doc de `saldos_filtrados` en el state.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Object|null} value `{ saldo_pesos, saldo_dolares? }` o `null`.
		 */
		setSaldosFiltrados(state, value) {
			state.saldos_filtrados = value
		},
		/**
		 * Persiste (o limpia, con `null`) los totales que el backend calculó para la búsqueda vigente.
		 * Ver la doc de `totales_de_busqueda` en el state. Cualquier valor falsy se guarda como `null`
		 * para que quien lo lea tenga un solo "no hay" que preguntar.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Object|null} value El objeto `totales` de la respuesta, o `null`.
		 */
		/**
		 * Ver la doc de `equivalentes_de_busqueda` en el state. Cualquier valor falsy se guarda como `null`.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Object|null} value Mapa de equivalentes por id de original.
		 */
		set_equivalentes_de_busqueda(state, value) {
			state.equivalentes_de_busqueda = value ? value : null
		},
		set_totales_de_busqueda(state, value) {
			state.totales_de_busqueda = value ? value : null
		},
		addFiltered(state, value) {
			state.filtered = state.filtered.concat(value)
		},
		setLoadingFiltered(state, value) {
			state.loading_filtered = value
		},

		/**
		 * Activa o desactiva el flag que indica que filtered fue cargado
		 * por un buscador rápido sin pasar por el formulario de filtros (ej. el buscador general).
		 *
		 * @param {Object} state  Estado del módulo.
		 * @param {Boolean} value true cuando viene del buscador rápido, false en cualquier reset.
		 */
		set_filtered_without_filter_form(state, value) {
			state.filtered_without_filter_form = value
		},
		/**
		 * Persiste (o limpia, con `null`) el payload completo de la última búsqueda del buscador general,
		 * para que la paginación pueda repetirla cambiando solo la página.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Object|null} value Payload completo (query_value, props, relation_props, extra_filters) o null.
		 */
		setGlobalSearchPayload(state, value) {
			state.global_search_payload = value
		},
		/**
		 * Reemplaza los filtros extra que aporta la barra del módulo (ver doc del state).
		 *
		 * Reemplaza y no acumula: el control de la barra es la única fuente de verdad de su propio
		 * criterio, así que mandar el array entero es lo que garantiza que sacar el filtro lo saque
		 * de verdad. Un push dejaría el criterio viejo adentro para siempre.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Array} value Filtros en la forma { key, operator, value }.
		 */
		set_extra_filters_de_barra(state, value) {
			state.extra_filters_de_barra = value
		},
		/**
		 * Guarda el desglose de coincidencias de la ultima busqueda, o lo limpia con null.
		 * Incrementa el nonce solo cuando `es_busqueda_nueva` es true (ver doc del state).
		 *
		 * @param {Object} state Estado del modulo.
		 * @param {Object} payload
		 * @param {Object|null} payload.matches Desglose devuelto por el backend, o null.
		 * @param {Boolean} payload.es_busqueda_nueva true cuando la disparo el usuario, false en paginacion.
		 */
		setGlobalSearchMatches(state, payload) {
			state.global_search_matches = (payload && payload.matches) ? payload.matches : null
			if (payload && payload.es_busqueda_nueva) {
				state.global_search_matches_nonce++
			}
		},
		/**
		 * Avisa al buscador general que un filtro de columna acaba de apagar su busqueda, para que
		 * limpie lo que muestra en pantalla (el texto tipeado y los valores de los filtros fijos).
		 *
		 * Es un contador y no un boolean porque lo que se notifica es un EVENTO, no un estado: dos
		 * apagados seguidos tienen que disparar dos limpiezas, y un boolean quedaria en true despues
		 * del primero sin volver a avisar nunca.
		 *
		 * @param {Object} state Estado del modulo.
		 */
		marcar_buscador_general_apagado(state) {
			state.buscador_general_apagado_nonce++
		},
		/**
		 * Activa o desactiva el flag que indica que `filtered` viene de la carga automática
		 * del listado por defecto (no de una búsqueda escrita por el usuario).
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Boolean} value true cuando el listado activo es el "por defecto", false en cualquier
		 *   búsqueda o filtro real del usuario.
		 */
		set_listado_por_defecto(state, value) {
			state.listado_por_defecto = value
		},
		/**
		 * Guarda si la acción masiva se originó en el dropdown de filtrados.
		 *
		 * @param {Object}  state
		 * @param {boolean} value
		 */
		set_options_from_filter(state, value) {
			state.options_from_filter = !!value
		},
		/**
		 * Setea la lista liviana traída por `getOptions`.
		 *
		 * @param {Object} state
		 * @param {Array} value
		 */
		setOptions(state, value) {
			state.options = value
		},
		/**
		 * Marca si `options` ya se pidió con éxito en esta sesión.
		 *
		 * @param {Object} state
		 * @param {Boolean} value
		 */
		setOptionsLoaded(state, value) {
			state.options_loaded = value
		},
		/**
		 * Estado de carga de `getOptions`, para que la UI pueda mostrar un loader.
		 *
		 * @param {Object} state
		 * @param {Boolean} value
		 */
		setLoadingOptions(state, value) {
			state.loading_options = value
		},
		/**
		 * Marca si el último listado "Por fecha" vino paginado por la API (ver doc en el state).
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Boolean} value true cuando `models` es una página de un paginador de Laravel.
		 */
		set_paginado_por_fecha(state, value) {
			state.paginado_por_fecha = !!value
		},
	}

	/**
	 * Feature: cache localStorage (mutations extras + wrappers).
	 * Se agrega solo si está habilitada para evitar afectar a otros módulos.
	 */
	if (features.local_storage) {
		/** Mutation para activar/desactivar localStorage desde el store concreto. */
		base_mutations.setLocalStorage = function (state, value) {
			state.use_local_storage = value
		}
		/** Mutation para marcar cancelación del uso de localStorage por volumen de datos. */
		base_mutations.setLocalStorageCanceled = function (state, value) {
			state.local_storage_canceled = value
		}

		// Wrapper de add: mantiene funcionalidad base + sincroniza localStorage si corresponde.
		let base_add = base_mutations.add
		base_mutations.add = function (state, value) {
			base_add(state, value)
			if (state.use_local_storage && typeof value.update_local_storage == 'undefined') {
				window.localStorage.setItem(
					state.model_name + '_user_id_' + window.localStorage.getItem('user_id'),
					JSON.stringify(state.models)
				)
				window.localStorage.setItem(
					state.model_name + '_updated_user_id_' + window.localStorage.getItem('user_id'),
					moment().format('YYYY-MM-DD HH:mm:ss')
				)
			}
		}

		// Wrapper de delete: mantiene funcionalidad base + sincroniza localStorage si corresponde.
		let base_delete = base_mutations.delete
		base_mutations.delete = function (state) {
			base_delete(state)
			if (state.use_local_storage) {
				window.localStorage.setItem(
					state.model_name + '_user_id_' + window.localStorage.getItem('user_id'),
					JSON.stringify(state.models)
				)
				window.localStorage.setItem(
					state.model_name + '_updated_user_id_' + window.localStorage.getItem('user_id'),
					moment().format('YYYY-MM-DD HH:mm:ss')
				)
			}
		}
	}

	/** Actions base (copiadas de `src/store/__base.js` y usadas por la mayoría de stores). */
	let base_actions = {
		getModels({commit, state, dispatch}) {
			// Cambiar de fecha/rango/modo (ControlFecha.vue) es una intencion nueva del usuario:
			// invalida cualquier runFilter/runGlobalSearch que siga en vuelo de la intencion anterior.
			// Ver doc completa en `state.consulta_vigente_token`.
			commit('incrementar_consulta_vigente_token')
			// Arranca una descarga nueva de `models`: invalida cualquier cadena de paginas anterior que
			// siga en vuelo (ver doc completa en `state.descarga_de_models_token`). Va ANTES del reseteo de
			// page/models y del dispatch de `_getModels`, que es quien captura el token.
			commit('incrementar_descarga_de_models_token')
			// Con el modo selección manual activo, lo tildado a mano se acumula entre búsquedas: no
			// se pisa acá. Se limpia al apagar el modo (BtnSeleccion.vue) o al salir del módulo
			// (beforeRouteLeave de cada vista), nunca por pedir datos de vuelta.
			if (!state.is_selecteable) {
				commit('setSelected', [])
			}
			commit('setFiltered', [])
			commit('setIsFiltered', false)
			commit('setSaldosFiltrados', null)
			// Mismo criterio para los totales de la busqueda (ver `state.totales_de_busqueda`): cargar
			// los modelos del dia/modo vuelve a un listado sin busqueda, y los totales de la anterior
			// ya no describen nada de lo que se ve.
			commit('set_totales_de_busqueda', null)
			commit('set_equivalentes_de_busqueda', null)
			// Resetear el flag de buscador rápido al recargar modelos desde el servidor.
			commit('set_filtered_without_filter_form', false)
			// Limpiar el payload persistido del buscador general para no dejarlo colgado de una búsqueda vieja.
			commit('setGlobalSearchPayload', null)
			// Esta carga ya no es el "listado por defecto" armado por runListadoPorDefecto.
			commit('set_listado_por_defecto', false)
			if (state.use_per_page) {
				commit('setPage', 1)
				commit('setModels', [])
			}
			return dispatch('_getModels')
		},
		_getModels({commit, state, dispatch}, payload = {}) {
			// Listado "Por fecha" paginado por el servidor (opt-in del store, ver `state.paginar_por_fecha`):
			// va por su propia acción. Con el flag apagado, o sin `from_dates` (Historico), este método
			// sigue exactamente como estaba.
			if (state.paginar_por_fecha && state.from_dates) {
				return dispatch('_getModelsPaginadoPorFecha', payload)
			}
			/** Cuántas páginas ya se pidieron en esta corrida del encadenado (arranca en 1). */
			let intentos = payload.intentos || 1
			/**
			 * Token de la descarga a la que pertenece esta pagina (ver `state.descarga_de_models_token`).
			 * La primera pagina lo toma del state, que `getModels` acaba de incrementar; las siguientes lo
			 * reciben por `payload.token` de la pagina anterior, para que toda la cadena lleve el mismo.
			 * Se compara contra `undefined` y no por truthiness: un `_getModels` despachado sin pasar por
			 * `getModels` podria traer token 0, que es un valor valido.
			 */
			let token = payload.token !== undefined ? payload.token : state.descarga_de_models_token
			commit('setLoading', true)
			let url = '/api/' + generals.methods.routeString(state.model_name)
			if (state.plural_model_name) {
				if (state.selected_model) {
					url += '/' + state.selected_model.id
				} else {
					url += '/0'
				}
			}
			if (state.route_prefix != '' || state.route_prefix === 0) {
				url += '/' + state.route_prefix
			}
			if (state.from_dates) {
				url += '/from-date/' + state.from_date
			}
			if (state.until_date != '') {
				url += '/' + state.until_date
			}
			if (state.use_per_page) {
				url += '?page=' + state.page + '&per_page=' + state.per_page
			}
			return axios.get(url, {
				skip_global_error_event: state.omitir_cartel_de_conexion_en_listado,
			})
			.then(res => {
				// Respuesta de una descarga vencida: otra `getModels` arranco mientras esta pagina viajaba.
				// Se descarta entera (ni `models`, ni `page`, ni `loading`, ni pagina siguiente): la cadena
				// vigente es la duena de todo eso y es la que cierra el `loading` al terminar.
				if (state.descarga_de_models_token !== token) {
					return
				}
				// Señal de la API nueva de artículos (descripción por canal): sólo el store de article la usa.
				if (state.model_name == 'article' && res.data && res.data.description_channels_available === true) {
					commit('setDescriptionChannelsAvailable', true)
				}
				if (state.use_per_page) {
					let loaded_models = res.data.models.data
					if (res.data.models.current_page == 1) {
						commit('setTotalPages', res.data.models.last_page)
					}
					console.log('se cargo ' + state.model_name + ' page: ' + state.page)
					commit('incrementPage')
					commit('addModels', loaded_models)

					// Pongo esto momentaneamente para que funcione la paginacion en display/table/pagination
					commit('setTotalFilterPages', res.data.models.last_page)
					commit('setTotalFilterResults', res.data.models.total)

					/*
						La condición es current_page < last_page, no comparar la cantidad de filas
						recibidas contra el per_page del store. Esa comparación asumía que el front y
						el backend usaban el mismo tamaño de página sin que nadie lo verificara: el
						store de article decía 200, el controller paginaba de a 500, la igualdad nunca
						daba verdadero y el listado se cortaba en la primera página (4/8/2026). El
						backend ya devuelve current_page y last_page en la misma respuesta.
					*/
					if (res.data.models.current_page < res.data.models.last_page) {
						if (intentos >= TOPE_PAGINAS_SEGURIDAD) {
							console.log('se corto la descarga de ' + state.model_name + ' por alcanzar el tope de seguridad de ' + TOPE_PAGINAS_SEGURIDAD + ' paginas (revisar last_page del backend)')
							commit('setLoading', false)
							commit('setPage', 1)
						} else {
							dispatch('_getModels', {intentos: intentos + 1, token: token})
						}
					} else {
						commit('setLoading', false)
						commit('setPage', 1)
					}
				} else {
					commit('setLoading', false)
					commit('setModels', res.data.models)
				}
			})
			.catch(err => {
				// Mismo descarte que en el `.then`: el error de una cadena vencida no le apaga el `loading`
				// a la vigente. Se loguea igual para no perder el rastro.
				if (state.descarga_de_models_token !== token) {
					console.log(err)
					return
				}
				commit('setLoading', false)
				console.log(err)
			})
		},
		/**
		 * Pide UNA página del listado "Por fecha" al servidor (`from-date/{desde}/{hasta?}?per_page=N&page=P`).
		 * La llama `_getModels` cuando el store tiene `paginar_por_fecha` y `from_dates` en true.
		 *
		 * Dos modos, según `payload.modo`:
		 * - 'nuevo' (default): carga nueva del día o rango (entrar a la pantalla, cambiar de día o de
		 *   rango). Prende `loading` (skeleton) y vuelve a la página pedida (1).
		 * - 'pagina': cambio de página desde la barra. Overlay global con mensaje; NO toca `loading`,
		 *   así la barra de paginación no se desmonta ni parpadea.
		 *
		 * La respuesta se mira por su FORMA: un paginador de Laravel (`models.data`) prende
		 * `paginado_por_fecha` y deja los números de la barra; un array (API vieja, que ignora
		 * `per_page`) es el día entero y todo queda como antes, sin barra.
		 *
		 * @param {Object} context commit, state
		 * @param {Object} payload
		 * @param {Number} [payload.page] Página a pedir (default 1).
		 * @param {String} [payload.modo] 'nuevo' | 'pagina'.
		 * @returns {Promise}
		 */
		_getModelsPaginadoPorFecha({commit, state}, payload = {}) {
			payload = payload || {}
			/** Página pedida. */
			let page = payload.page || 1
			/** Qué indicador de carga se prende. */
			let modo = payload.modo || 'nuevo'
			/** Token de esta descarga: si al volver ya no es el vigente, la respuesta se descarta (gana la última pedida). */
			let token = state.descarga_de_models_token

			let url = '/api/' + generals.methods.routeString(state.model_name)
			if (state.plural_model_name) {
				if (state.selected_model) {
					url += '/' + state.selected_model.id
				} else {
					url += '/0'
				}
			}
			if (state.route_prefix != '' || state.route_prefix === 0) {
				url += '/' + state.route_prefix
			}
			url += '/from-date/' + state.from_date
			if (state.until_date != '') {
				url += '/' + state.until_date
			}
			url += '?per_page=' + state.filter_per_page + '&page=' + page

			if (modo == 'pagina') {
				commit('auth/setMessage', 'Cargando ' + generals.methods.plural(state.model_name), {root: true})
				commit('auth/setLoading', true, {root: true})
			} else {
				// 🔴 El orden importa: `setLoading(true)` PRIMERO y `setFilterPage` DESPUÉS. La barra de
				// paginación está montada bajo `v-if="!loading"` y observa `filter_page` (emite `filtrar` con
				// cada cambio); con `loading` ya en true se desmonta en el mismo tick y su watcher no llega a
				// pedir una segunda página. Al revés, cambiar de día con la barra parada en la página 3 pedía
				// el día dos veces (mismo hallazgo que en `sale/_getModels`).
				commit('setLoading', true)
				commit('setFilterPage', page)
			}

			/** Apaga los indicadores de ESTE pedido. El overlay se apaga siempre; `loading` solo si la respuesta es la vigente. */
			let apagar_indicadores = () => {
				if (modo == 'pagina') {
					commit('auth/setLoading', false, {root: true})
					commit('auth/setMessage', '', {root: true})
				}
				if (state.descarga_de_models_token === token) {
					commit('setLoading', false)
				}
			}

			return axios.get(url, {
				skip_global_error_event: state.omitir_cartel_de_conexion_en_listado,
			})
			.then(res => {
				apagar_indicadores()
				// Respuesta de un pedido vencido (el usuario cambió de día o de página mientras viajaba): no escribe nada.
				if (state.descarga_de_models_token !== token) {
					return
				}
				let modelos = res.data.models
				if (!modelos || Array.isArray(modelos)) {
					// Camino viejo: array entero (API sin paginar).
					commit('setModels', modelos)
					commit('set_paginado_por_fecha', false)
				} else {
					// Paginador de Laravel.
					commit('setModels', modelos.data)
					commit('set_paginado_por_fecha', true)
					// 🔴 Los números de la barra se escriben SOLO si la pantalla sigue en modo "Por fecha". Si
					// mientras viajaba el pedido el usuario pasó al buscador o al Historico, la barra ya es de esa
					// búsqueda: pisarla con los del día la dejaría diciendo "N resultados" del día sobre una
					// tabla de otra cosa.
					if (!state.is_filtered) {
						commit('setTotalFilterPages', modelos.last_page)
						commit('setTotalFilterResults', modelos.total)
						commit('setFilterPage', modelos.current_page)
					}
				}
			})
			.catch(err => {
				console.log(err)
				apagar_indicadores()
			})
		},
		/**
		 * Cambio de página desde la barra de paginación en modo "Por fecha" paginado: pide la página que
		 * la barra ya escribió en `filter_page`, con overlay y sin tocar `loading`. La tabla común
		 * (`display/table/Index.vue::filtrar`) la despacha cuando `paginado_por_fecha` está prendido y no
		 * hay filtro activo; sin ella la página se le pediría a global-search, que busca en TODAS las fechas.
		 *
		 * Incrementa el token de descarga antes de pedir: dos clics seguidos son dos pedidos y gana el último.
		 *
		 * @returns {Promise}
		 */
		cambiar_pagina_por_fecha({commit, state, dispatch}) {
			// Fuera de "Por fecha" (Historico) no hay día que paginar: la página la maneja global-search.
			if (!state.from_dates) {
				return Promise.resolve()
			}
			commit('incrementar_descarga_de_models_token')
			return dispatch('_getModelsPaginadoPorFecha', {page: state.filter_page, modo: 'pagina'})
		},
		/**
		 * Trae la lista liviana (id + name, y lo que agregue cada endpoint) para selectores y
		 * acumuladores que necesitan el catálogo entero. No usa `getModels`/paginación a propósito:
		 * ese camino trae el modelo completo con withAll() y solo la primera página (grupo 332,
		 * 4/8/2026).
		 *
		 * @param {Object} context commit, state
		 * @param {Boolean} force Si es true, vuelve a pedir aunque ya esté cargado.
		 * @returns {Promise}
		 */
		getOptions({commit, state}, force = false) {
			// Si ya se cargó y no se pide forzar, no vuelve a pedir: esto es lo que permite
			// llamarla desde el created() de varias pantallas sin generar una ráfaga de requests.
			if (state.options_loaded && !force) {
				return Promise.resolve()
			}
			commit('setLoadingOptions', true)
			let url = '/api/' + generals.methods.routeString(state.model_name) + '/options'
			return axios.get(url)
			.then(res => {
				commit('setOptions', res.data.models)
				commit('setOptionsLoaded', true)
				commit('setLoadingOptions', false)
			})
			.catch(err => {
				// Punto critico: NO marcar options_loaded en true acá. Si la request falla y
				// igual quedara marcada, la sesión entera se queda con una lista vacía o parcial
				// que nunca se vuelve a pedir (exactamente el modo de falla que corrige este
				// grupo). Dejar options_loaded en false para que el próximo intento reintente.
				commit('setLoadingOptions', false)
				console.log(err)
			})
		},
		loadMoreFiltered({state, commit}) {
			commit('incrementFilterPage')
			return axios.post(`/api/search/${generals.methods.routeString(state.model_name)}/null/1?page=${state.filter_page}`, {
				filters: state.filters,
				per_page: state.filter_per_page,
			})
			.then(res => {
				commit('addFiltered', res.data.data)
			})
			.catch(err => {
				console.log(err)
			})
		},
		delete({ commit, state }) {
			return axios.delete(`/api/${generals.methods.routeString(state.model_name)}/${state.delete.id}`)
			.then(() => {
				commit('delete')
			})
			.catch((err) => {
				console.log(err)
				return Promise.reject(err)
			})
		},
		deleteImageProp({ commit, state }) {
			return axios.delete(`/api/delete-image-prop/${generals.methods.routeString(state.model_name)}/${state.model.id}/${state.delete_image_prop}`)
			.then((res) => {
				commit('add', res.data.model)
			})
			.catch((err) => {
				console.log(err)
				return Promise.reject(err)
			})
		},
		deleteImageModel({ commit, state }) {
			return axios.delete(`/api/delete-image-model/${generals.methods.routeString(state.model_name)}/${state.model.id}/${state.delete_image_model.id}`)
			.then((res) => {
				commit('add', res.data.model)
			})
			.catch((err) => {
				console.log(err)
				return Promise.reject(err)
			})
		},
		deletePropModel({ commit, state }) {
			return axios.delete(`/api/${generals.methods.routeString(state.prop_model_to_delete.has_many.model_name)}/${state.prop_model_to_delete.id}`)
			.then(res => {
				commit('deletePropModel')
			})
			.catch(err => {
				console.log(err)
				return Promise.reject(err)
			})
		},

		/**
		 * Ejecuta búsqueda filtrada (POST search) con los criterios actuales del store.
		 * Esto permite re-ejecutar el filtro luego de operaciones masivas (ej: eliminar seleccionados).
		 *
		 * Si el store del modelo define el getter `cuerpo_extra_de_busqueda`, lo que devuelva se suma al
		 * body del POST (ver `cuerpo_extra_de_busqueda` más abajo, en runGlobalSearch), y la clave
		 * `totales` de la respuesta, si viene, se guarda en `state.totales_de_busqueda`.
		 *
		 * @param {Object} context commit, state, getters
		 * @param {Object} payload
		 * @param {Number|null} payload.page Página a consultar (si no viene, usa state.filter_page).
		 * @returns {Promise}
		 */
		runFilter({commit, state, getters}, payload = {}) {
			/** Página objetivo: por defecto, la actual del store. */
			let page = (payload && payload.page) ? payload.page : state.filter_page
			/** Cantidad por página para resultados filtrados (alineado con backend search). */
			let per_page = state.filter_per_page || 5
			/** Nombre plural en español del modelo para el mensaje de feedback al usuario. */
			let plural_model_name = generals.methods.plural(state.model_name)

			// Esta llamada pasa a ser la intencion vigente (ver doc de consulta_vigente_token). Se
			// captura el token DESPUES de incrementarlo: es el numero que esta request tiene que
			// seguir viendo vigente cuando vuelva para que su resultado siga valiendo.
			commit('incrementar_consulta_vigente_token')
			let token_de_esta_consulta = state.consulta_vigente_token

			commit('auth/setMessage', 'Filtrando ' + plural_model_name, {root: true})
			commit('auth/setLoading', true, {root: true})

			/** Cuerpo del POST. Sin getter `cuerpo_extra_de_busqueda` es EXACTAMENTE el de siempre. */
			let cuerpo = {
				filters: state.filters,
				papelera: false,
				per_page: per_page,
			}
			// Gancho opt-in del store concreto (ver la doc completa en runGlobalSearch). Los stores que
			// no definen el getter devuelven `undefined` acá y no se les agrega ni una clave.
			let cuerpo_extra = getters.cuerpo_extra_de_busqueda
			if (cuerpo_extra) {
				Object.assign(cuerpo, cuerpo_extra)
			}

			return axios.post('/api/search/' + generals.methods.routeString(state.model_name) + '/null/1?page=' + page, cuerpo)
				.then(res => {
					// El overlay de carga se apaga siempre, gane o pierda la carrera: nada mas lo
					// prende a partir de aca, y dejarlo pisado con "Filtrando..." serio peor que el bug
					// que este guard corrige.
					commit('auth/setLoading', false, {root: true})
					commit('auth/setMessage', '', {root: true})

					// 🔴 Guard de carrera (ver doc completa en `state.consulta_vigente_token`): si el
					// token vigente cambio mientras esta request viajaba, el usuario ya paso a otra
					// cosa (cambio de fecha, otra busqueda) y esta respuesta llego tarde. Se descarta
					// sin commitear nada de lo que sigue: no hace falta ni loguearlo, es trafico normal
					// de una request que perdio la carrera.
					if (state.consulta_vigente_token !== token_de_esta_consulta) {
						return
					}

					/** Filas devueltas por la búsqueda (puede ser vacío y sigue siendo filtrado activo). */
					let rows = res.data.data || []
					commit('setIsFiltered', true)
					commit('setFiltered', rows)
					commit('setTotalFilterPages', res.data.last_page)
					commit('setTotalFilterResults', res.data.total)
					// Totales del universo buscado completo, si el backend los mandó (solo cuando este
					// pedido llevó la marca del getter `cuerpo_extra_de_busqueda`). Con una API vieja o sin
					// marca la clave no está y queda `null`. Va acá, junto al resto del `.then` vigente, y
					// nunca antes del guard de carrera de arriba: una respuesta vencida no escribe nada.
					commit('set_totales_de_busqueda', res.data.totales || null)
					// runFilter reemplaza lo que hay en pantalla por un filtro estructurado: el mapa de equivalentes de la
					// búsqueda anterior ya no describe nada. Va después del guard de carrera (una respuesta tardía no lo toca).
					commit('set_equivalentes_de_busqueda', null)
					// Un filtro real del formulario de filtros nunca es el listado por defecto.
					commit('set_listado_por_defecto', false)
				})
				.catch(err => {
					commit('auth/setLoading', false, {root: true})
					commit('auth/setMessage', '', {root: true})
					console.log(err)
				})
		},

		/**
		 * Ejecuta el buscador general (POST global-search/{model_name}) contra props propias
		 * (OR + AND de keywords) y relaciones (whereHas), más AND de extra_filters propios del módulo.
		 * Persiste el payload completo en el store para que la paginación pueda repetir la misma
		 * búsqueda solo pisando la página, sin volver a armar props/relation_props/extra_filters.
		 *
		 * Gancho opt-in por store (getter `cuerpo_extra_de_busqueda`): si el store concreto lo define y
		 * devuelve un objeto, esas claves se suman al body del POST. Existe para que una pantalla pueda
		 * marcar su pedido ("esto lo hace la pantalla de Ventas") sin meter lógica de un módulo dentro
		 * de este factory común. Los stores que no lo definen —todos menos `sale`— mandan el MISMO body
		 * de siempre, clave por clave. La respuesta puede traer `totales` (cálculo del servidor sobre
		 * todas las páginas), que se guarda en `state.totales_de_busqueda`.
		 *
		 * @param {Object} context commit, state, getters
		 * @param {Object} payload
		 * @param {Number} [payload.page] Página a consultar (si no viene, usa state.filter_page).
		 * @param {String} [payload.query_value] Criterio de texto. Si el payload no trae `props`
		 *   (caso paginación: llega solo `{ page }`), se asume que es un cambio de página y se
		 *   reusa el payload persistido en `state.global_search_payload`.
		 * @param {Array} [payload.props] Props propias del modelo a buscar (OR).
		 * @param {Array} [payload.relation_props] Relaciones a buscar, cada una `{ relation, props }`.
		 * @param {Array} [payload.extra_filters] Filtros extra propios del módulo (AND).
		 * @param {String} [payload.order_by] Columna de orden. Viaja dentro del payload persistido en
		 *   `state.global_search_payload` para que la paginación (que solo manda `{ page }`) repita el
		 *   mismo orden en vez de caer al orden por defecto del backend (created_at DESC).
		 * @param {String} [payload.order_direction] Dirección del orden ('ASC'/'DESC'), misma lógica
		 *   de persistencia que `order_by`.
		 * @param {Boolean} [payload.silencioso] Si es true, no muestra el overlay global de carga
		 *   (`auth/setLoading` / `auth/setMessage`). Pensado para el listado por defecto, que se
		 *   dispara solo al entrar al módulo y no debería sentirse como una búsqueda del usuario.
		 * @returns {Promise}
		 */
		runGlobalSearch({commit, state, getters}, payload = {}) {
			// Esta llamada pasa a ser la intencion vigente (ver doc de consulta_vigente_token), sea
			// busqueda nueva o cambio de pagina: las dos formas pueden solaparse con un cambio de
			// fecha (getModels) o entre si. Se captura el token DESPUES de incrementarlo: es el numero
			// que esta request tiene que seguir viendo vigente cuando vuelva para que su resultado
			// siga valiendo.
			commit('incrementar_consulta_vigente_token')
			let token_de_esta_consulta = state.consulta_vigente_token

			/**
			 * Payload completo a enviar: si viene con `props` es una búsqueda nueva (se persiste,
			 * incluyendo `order_by`/`order_direction` si vinieron, ya que se persiste el payload entero);
			 * si no (solo `{ page }`), es un cambio de página y se reusa el payload persistido.
			 */
			let search_payload = payload
			/** true cuando esta llamada es una búsqueda nueva del usuario (trae `props`), false cuando es un cambio de página (solo `{ page }`, reusa el payload persistido). */
			let es_busqueda_nueva = !!(payload && payload.props)
			if (es_busqueda_nueva) {
				// 🔴 `page` NO se persiste NUNCA dentro de global_search_payload. Ese payload describe
				// el CRITERIO de la búsqueda (qué texto, qué props, qué orden) y se reusa tal cual en
				// cada cambio de página; la página en la que está parado el usuario es otra cosa y vive
				// en state.filter_page.
				//
				// Guardarla acá adentro rompía la paginación entera (8/9/2026): runListadoPorDefecto y
				// el buscador general dispatchean con `page: 1` adentro del payload, ese 1 quedaba
				// persistido, y al paginar se copiaba al body del POST — donde le gana al `?page=N` de
				// la URL, porque `$request->input()` de Laravel une body + query string con el body
				// como operando izquierdo (medido: con ?page=3 y {"page":1}, resolveCurrentPage() da 1).
				// O sea: la URL salía bien, la barra mostraba la página nueva, y el backend devolvía
				// siempre la página 1.
				let payload_a_persistir = Object.assign({}, payload)
				delete payload_a_persistir.page
				commit('setGlobalSearchPayload', payload_a_persistir)
				// Es una búsqueda real del usuario: a partir de ahora deja de ser el listado por defecto.
				commit('set_listado_por_defecto', false)
			} else {
				search_payload = state.global_search_payload || {}
			}

			/** Página objetivo: la que viene en el payload de paginación, o la actual del store. */
			let page = (payload && payload.page) ? payload.page : state.filter_page
			/** Cantidad por página, alineada con el resto de búsquedas filtradas. */
			let per_page = state.filter_per_page || 5
			/** Nombre plural en español del modelo para el mensaje de feedback al usuario. */
			let plural_model_name = generals.methods.plural(state.model_name)
			/** Modo silencioso: no muestra el overlay global de carga (ver doc de la action). */
			let silencioso = !!(payload && payload.silencioso)

			if (!silencioso) {
				commit('auth/setMessage', 'Buscando ' + plural_model_name, {root: true})
				commit('auth/setLoading', true, {root: true})
			}

			// Filtros de columna vigentes (los de la lupa de cada header). Se leen del store EN CADA
			// request y NUNCA se guardan dentro de global_search_payload: ese payload se persiste para
			// que la paginacion repita la misma busqueda, y si los filtros viajaran adentro, un filtro
			// que el usuario borro seguiria aplicandose al cambiar de pagina. state.filters es la unica
			// fuente de verdad de los filtros; el payload persistido solo describe la busqueda de texto.
			let column_filters = []
			state.filters.forEach(filter => {
				if (filters_mixin.methods.filter_has_active_values(filter)) {
					column_filters.push(filter)
				}
			})

			// Con filtros de columna activos, lo que se ve NO es el listado por defecto, aunque la
			// llamada no traiga `props`. El caso: filtrar desde la lupa de una columna termina en
			// filtrar() de display/table/Index.vue, que dispatchea { page: 1 } sin props; con eso
			// `es_busqueda_nueva` queda en false, el commit de arriba no corre, y el flag se queda
			// en el true que le dejo runListadoPorDefecto al entrar al modulo. Resultado: el boton
			// de limpiar filtros (v-if de BtnRestartFilter) no se monta nunca por ese camino, y el
			// tooltip del dropdown de acciones dice "Acciones sobre todos" con un filtro puesto.
			//
			// Va aca y no en filtrar() porque este es el punto por donde pasan TODOS los caminos que
			// aplican filtros de columna, incluida la paginacion, que tambien entra sin `props`.
			//
			// 🔴 Se cuentan los filtros con criterio de VALOR, no los que viajan al backend.
			// column_filters incluye los que solo tienen `ordenar_de`, porque sin ellos la columna
			// no se ordenaria; pero ordenar NO es filtrar. Contarlos aca hacia que ordenar una
			// columna prendiera el cartel de "N filtrados" sin que el usuario filtrara nada, y que
			// la exportacion creyera que habia filtros. Es la misma clase de mentira que este flag
			// vino a arreglar, en el sentido contrario.
			let filtros_con_valor = 0

			state.filters.forEach(filter => {
				if (filters_mixin.methods.filter_has_value_criteria(filter)) {
					filtros_con_valor++
				}
			})

			// Los filtros de barra cuentan igual que los de columna para este flag, y no es un
			// detalle: entran por el MISMO agujero que describe el comentario de arriba. El control
			// de barra dispatchea `{ page: 1 }` sin `props`, con lo cual `es_busqueda_nueva` queda
			// en false, el commit de mas arriba no corre, y el flag se queda en el true que le dejo
			// runListadoPorDefecto al entrar al modulo.
			//
			// Sin esto, con una sucursal elegida el sistema entero cree que esta mostrando el
			// listado COMPLETO mientras la tabla esta filtrada: el boton de limpiar filtros no se
			// monta (su v-if pide !listado_por_defecto) y el tooltip del dropdown de acciones
			// masivas dice "Acciones sobre todos (N)" sobre un conjunto recortado.
			if (filtros_con_valor > 0 || state.extra_filters_de_barra.length) {
				commit('set_listado_por_defecto', false)
			}

			// Filtros extra que viajan al backend: los de la búsqueda persistida (los que arma el
			// buscador general con sus filtros fijos) MÁS los del control de barra del módulo.
			//
			// Se concatenan y no se pisan: son dos criterios distintos que el usuario puede tener
			// puestos a la vez (ej: "categoría Bebidas" en el buscador y "Sucursal Centro" en la
			// barra), y quedarse con uno solo haría desaparecer el otro sin que nada lo muestre.
			//
			// Los de barra se leen del state EN CADA request, igual que column_filters y por el
			// mismo motivo (ver la doc de extra_filters_de_barra en el state).
			let extra_filters_del_payload = (search_payload && search_payload.extra_filters) ? search_payload.extra_filters : []
			let extra_filters_request = extra_filters_del_payload.concat(state.extra_filters_de_barra)

			// Cuerpo del POST. La página viaja SOLO en el query string, nunca acá adentro.
			//
			// 🔴 El `delete` no es redundante con la limpieza de más arriba: es el cinturón del punto
			// único por donde pasan TODAS las requests de este endpoint. `search_payload` puede venir
			// del store (persistido por una versión anterior de la app, o por un camino nuevo que
			// vuelva a meter `page` sin darse cuenta), y basta un `page` ahí adentro para que Laravel
			// lo prefiera por sobre el de la URL y la paginación deje de funcionar entera, en silencio
			// y sin ningún error. Se ataca la familia, no la instancia.
			let cuerpo = Object.assign({}, search_payload, {per_page: per_page, filters: column_filters, extra_filters: extra_filters_request})
			delete cuerpo.page

			// Gancho opt-in del store concreto: claves extra que se suman al cuerpo (ver la doc de la
			// action). Hoy lo define solo `sale`, y solo con el módulo 'ventas' activo, para marcar que el
			// pedido lo hace la pantalla de Ventas.
			//
			// 🔴 Va DESPUÉS del `delete cuerpo.page` y se lee del getter EN CADA request, igual que los
			// filtros de columna y los de barra: describe lo que la pantalla tiene puesto ahora, no la
			// búsqueda persistida en `global_search_payload`. Si viajara adentro de ese payload, un filtro
			// de pantalla que el usuario cambió seguiría aplicándose al paginar.
			//
			// Para cualquier store sin el getter, `getters.cuerpo_extra_de_busqueda` es `undefined` y el
			// cuerpo queda como estaba, byte a byte.
			let cuerpo_extra = getters.cuerpo_extra_de_busqueda
			if (cuerpo_extra) {
				Object.assign(cuerpo, cuerpo_extra)
			}

			return axios.post(
				'/api/global-search/' + generals.methods.routeString(state.model_name) + '?page=' + page,
				cuerpo
			)
				.then(res => {
					// El overlay de carga se apaga siempre, gane o pierda la carrera: nada mas lo
					// prende a partir de aca, y dejarlo pisado con "Buscando..." serio peor que el bug
					// que este guard corrige.
					if (!silencioso) {
						commit('auth/setLoading', false, {root: true})
						commit('auth/setMessage', '', {root: true})
					}

					// 🔴 Guard de carrera (ver doc completa en `state.consulta_vigente_token`): si el
					// token vigente cambio mientras esta request viajaba, el usuario ya paso a otra
					// cosa (cambio de fecha, otra busqueda, otra pagina) y esta respuesta llego tarde.
					// Se descarta sin commitear nada de lo que sigue: no hace falta ni loguearlo, es
					// trafico normal de una request que perdio la carrera. Es la causa concreta y ya
					// verificada del bug de Compras del 21/9/2026 (cliente Arfren): sin este corte,
					// esta misma respuesta pisaba is_filtered=true + filtered=[...] DESPUES de que
					// ControlFecha.vue::changeFromDate ya habia pedido el dia nuevo con getModels.
					if (state.consulta_vigente_token !== token_de_esta_consulta) {
						return
					}

					/** Filas devueltas: el endpoint responde envuelto en `models` (paginador Laravel). */
					let rows = (res.data.models && res.data.models.data) ? res.data.models.data : []
					// Con selección manual activa, cada búsqueda/filtro nuevo NO pisa lo ya tildado
					// (ver el mismo guard en getModels de acá arriba).
					//
					// 🔴 `conservar_seleccion` lo manda el refresco silencioso de Ventas (misión
					// alcance-de-ventas-caminos-faltantes): volver a pedir la MISMA página de la búsqueda después de
					// editar una venta no tiene que destildar lo que el usuario había seleccionado.
					if (!state.is_selecteable && !(payload && payload.conservar_seleccion)) {
						commit('setSelected', [])
					}
					commit('setFilterPage', page)
					commit('setFiltered', rows)
					commit('setIsFiltered', true)
					commit('setTotalFilterPages', res.data.models ? res.data.models.last_page : null)
					commit('setTotalFilterResults', res.data.models ? res.data.models.total : 0)
					// Suma de saldos del universo filtrado completo (sin paginar), calculada en el
					// backend. `null` en los modelos que no tienen columnas de saldo.
					commit('setSaldosFiltrados', res.data.saldos || null)
					// Totales del universo buscado completo, calculados por el backend (ver
					// `state.totales_de_busqueda`). Solo vienen cuando el pedido llevó la marca del getter
					// `cuerpo_extra_de_busqueda` y la API la entiende; si no, queda `null`. Está dentro del
					// `.then` vigente, o sea DESPUÉS del guard de carrera: una respuesta que perdió la
					// carrera no pisa los totales de la búsqueda que sí está en pantalla.
					commit('set_totales_de_busqueda', res.data.totales || null)
					// Equivalentes de la búsqueda vigente (sólo para dibujar; no tocan `filtered` ni el total). Dentro del `.then`
					// vigente: una respuesta que perdió la carrera no pisa el mapa de la que está en pantalla.
					commit('set_equivalentes_de_busqueda', res.data.equivalentes || null)
					// Marca que lo que se ve salio del buscador general de texto libre y NO de un filtro
					// estructurado. El dropdown del embudo lo lee para deshabilitar Actualizar/Eliminar masivos
					// (OptionsDropdown.vue, ocultar_actualizar_eliminar_por_filtro).
					//
					// Va condicionado y no fijo en true porque por aca pasan los DOS caminos: filtrar() de
					// display/table/Index.vue dispatchea runGlobalSearch({ page: 1 }) tanto si el usuario escribio
					// en el buscador general como si uso la lupa de una columna. Con el true fijo, filtrar la
					// columna "N°" y despues pedir una actualizacion masiva por filtro devolvia "No disponible
					// para resultados del buscador general" con un filtro de columna puesto (Lucas, 28/8/2026).
					//
					// El corte es filtros_con_valor y no otra cosa porque es EXACTAMENTE lo que viaja en la masiva:
					// opciones-filtrados-seleccion/Index.vue arma el request con `filter_form: state.filters`, sin
					// el texto del buscador ni extra_filters_de_barra. Con filtros_con_valor > 0 el backend
					// reconstruye el mismo recorte que filtro la tabla; con 0 recibiria un filter_form vacio y
					// tocaria el listado ENTERO, asi que ahi el flag tiene que seguir en true.
					//
					// 🔴 Y los extra_filters_de_barra (hoy: el select de sucursal del Listado) fuerzan el
					// flag en true aunque haya filtros de columna puestos. No es una precaucion de mas:
					// la sucursal recorta con un whereHas del lado del backend (ExtraFiltersHelper), pero
					// el endpoint de la masiva solo aplica ColumnFiltersHelper sobre el `filter_form` que
					// recibe, y ese filter_form NO lleva la sucursal. O sea que con una sucursal elegida
					// la masiva tocaria articulos de OTRAS sucursales, que no estan en la tabla que el
					// usuario esta mirando. Es exactamente la mentira silenciosa que este flag existe
					// para evitar.
					//
					// Por eso la sucursal quedo afuera de la exclusion mutua entre buscador general y
					// filtros de columna (decision de Lucas, 28/8/2026): en vez de limpiarla, se
					// deshabilita la masiva mientras este puesta. Cualquier criterio nuevo que recorte
					// la tabla sin viajar en `filter_form` tiene que sumarse a esta condicion.
					//
					// 🔴 El criterio del buscador general (el texto y sus filtros fijos) entra en la
					// misma bolsa, y por identico motivo: tampoco viaja en `filter_form`. Que puedan
					// convivir con un filtro de columna no es teorico -- "Agregar filtro" guarda el
					// criterio de columna y cierra SIN buscar, a proposito, asi que hasta la proxima
					// ejecucion los dos criterios estan puestos. Sin este termino, esa combinacion
					// dejaba la masiva habilitada y el backend reconstruia SOLO el recorte del filtro
					// de columna: tocaba articulos que el texto habia dejado afuera de la tabla que el
					// usuario estaba mirando.
					let hay_texto_del_buscador = !!(search_payload && search_payload.query_value && String(search_payload.query_value).trim() !== '')
					let hay_criterio_fuera_del_filter_form = hay_texto_del_buscador || extra_filters_del_payload.length > 0
					commit('set_filtered_without_filter_form', filtros_con_valor == 0 || state.extra_filters_de_barra.length > 0 || hay_criterio_fuera_del_filter_form)

					commit('setGlobalSearchMatches', {
						matches: res.data.matches ? res.data.matches : null,
						es_busqueda_nueva: es_busqueda_nueva,
					})
				})
				.catch(err => {
					if (!silencioso) {
						commit('auth/setLoading', false, {root: true})
						commit('auth/setMessage', '', {root: true})
					}
					console.log(err)
				})
		},

		/**
		 * Búsqueda del buscador general con exclusión mutua: primero borra los criterios de las
		 * columnas y recién después dispara la búsqueda.
		 *
		 * Es una de las dos mitades de la regla que dictó Lucas el 28/8/2026: "El usuario o busca
		 * por el buscador general o busca por las columnas. Si busca por el buscador general, se
		 * limpian los filtros de las columnas. Y si va a buscar por las columnas, se limpia el
		 * buscador general. No se deben de poder combinar." La otra mitad es
		 * `aplicar_filtros_de_columna_exclusivos`.
		 *
		 * 🔴 El ORDEN de las dos líneas de abajo es lo único que hace que esto funcione:
		 * runGlobalSearch NO recibe los filtros de columna por payload, los lee de `state.filters`
		 * en vivo mientras arma el request. Limpiar DESPUÉS del dispatch mandaría el request con
		 * los filtros viejos adentro y la pantalla mostraría la intersección igual, con la
		 * agravante de que los controles ya se verían vacíos.
		 *
		 * 🔴 Acá NO se toca `extra_filters_de_barra` (el select de sucursal): por decisión de Lucas
		 * ese criterio queda fuera de la exclusión mutua y convive con las dos búsquedas. Lo que
		 * lo cubre es el flag `set_filtered_without_filter_form`, que con sucursal puesta deshabilita
		 * la masiva (ver el comentario en el `.then()` de runGlobalSearch).
		 *
		 * @param {Object} context commit, dispatch
		 * @param {Object} payload Mismo payload que espera runGlobalSearch.
		 * @returns {Promise}
		 */
		aplicar_busqueda_general_exclusiva({commit, dispatch}, payload = {}) {
			commit('limpiar_criterios_de_columna')
			return dispatch('runGlobalSearch', payload)
		},

		/**
		 * Otra mitad de la exclusión mutua: al confirmar un filtro de columna, apaga la búsqueda
		 * del buscador general (texto + filtros fijos) que hubiera quedado puesta.
		 *
		 * 🔴 Está CONDICIONADA a que haya al menos un filtro de columna con criterio de VALOR. Sin
		 * esa guarda, abrir la lupa de una columna y apretar "Filtrar" sin tipear nada borraría la
		 * búsqueda general que el usuario acababa de hacer, que es justo lo contrario de lo que
		 * espera. Se mira `filter_has_value_criteria` y no `filter_has_active_values` porque la
		 * segunda cuenta el orden, y ordenar no es filtrar (el mismo criterio que usa el flag de
		 * más arriba).
		 *
		 * 🔴 NO commitea `set_filtered_without_filter_form`: de ese flag se encarga runGlobalSearch
		 * en su `.then()`, que es el único lugar que sabe cuántos filtros con valor terminaron
		 * viajando. Dos escritores del mismo flag se pisan y el resultado depende del orden en que
		 * resuelva la promesa.
		 *
		 * 🔴 NO toca `extra_filters_de_barra`, por la misma decisión de Lucas que en la action de
		 * arriba: la sucursal no entra en la exclusión mutua.
		 *
		 * 🔴 Y NO nulea el payload: lo deja SIN criterios pero CON el orden. Nulearlo (que es como
		 * se escribió primero) le comía el `order_by` a todo lo que viniera después, porque el
		 * payload persistido es también el que deja `runListadoPorDefecto` al entrar al módulo, con
		 * `order_by: 'id'` adentro. Sin él, `runGlobalSearch` cae al `state.global_search_payload
		 * || {}` y manda el request sin orden; el backend (SearchController) resuelve entonces
		 * ordenar por `created_at`, que NO es único —un catálogo importado en lote comparte el
		 * mismo timestamp en cientos de artículos— y con LIMIT/OFFSET sobre una clave de orden no
		 * única MySQL puede repetir o saltear filas entre páginas. O sea: filtrar por columna y
		 * pasar a la página 2 devolvía filas repetidas o faltantes, sin ningún error a la vista.
		 *
		 * Como el payload deja de ser null, el apagado se avisa aparte con
		 * `marcar_buscador_general_apagado`: el buscador ya no puede deducirlo mirando si el payload
		 * existe (ver la doc de ese contador en el state).
		 *
		 * @param {Object} context commit, state
		 * @returns {void}
		 */
		aplicar_filtros_de_columna_exclusivos({commit, state}) {
			let hay_criterio_de_valor = false

			state.filters.forEach(filter => {
				if (filters_mixin.methods.filter_has_value_criteria(filter)) {
					hay_criterio_de_valor = true
				}
			})

			if (!hay_criterio_de_valor) {
				return
			}

			/** Payload vigente, para heredarle el orden que ya estaba puesto. */
			let payload_vigente = state.global_search_payload || {}

			commit('setGlobalSearchPayload', {
				query_value: '',
				props: [],
				relation_props: [],
				extra_filters: [],
				// Se hereda el orden que ya estaba puesto; si no había ninguno, el mismo que usa
				// `runListadoPorDefecto` (id DESC), que es una clave única y por eso estable para
				// paginar. Lo que importa es que el request nunca salga sin `order_by`.
				order_by: payload_vigente.order_by ? payload_vigente.order_by : 'id',
				order_direction: payload_vigente.order_direction ? payload_vigente.order_direction : 'DESC',
			})
			commit('setGlobalSearchMatches', {matches: null, es_busqueda_nueva: false})
			commit('marcar_buscador_general_apagado')
		},

		/**
		 * Carga automática de la tabla al entrar a un módulo: pide "todos los registros" (sin ningún
		 * criterio) contra el mismo endpoint que usa el buscador general (`global-search`), en vez del
		 * `index` de siempre, porque el `index` no pagina ni devuelve el total de resultados y este
		 * listado necesita ambas cosas para la barra de paginación.
		 *
		 * Delega en `runGlobalSearch` en modo silencioso (sin overlay de carga) para que abrir el
		 * módulo no se sienta más lento que hoy, y deja marcado `listado_por_defecto` en true para que
		 * la UI no muestre carteles de "filtro activo" sobre este listado.
		 *
		 * @param {Object} context commit, dispatch
		 * @param {Object} payload
		 * @param {Number} [payload.page] Página a consultar (por defecto, 1).
		 * @returns {Promise}
		 */
		runListadoPorDefecto({commit, dispatch, state}, payload = {}) {
			/** Página a pedir: la que venga en el payload, o la primera. */
			let page = (payload && payload.page) ? payload.page : 1

			return dispatch('runGlobalSearch', {
				query_value: '',
				props: [],
				relation_props: [],
				extra_filters: [],
				order_by: 'id',
				order_direction: 'DESC',
				page: page,
				silencioso: true,
			})
				.then(res => {
					// Confirma que lo que se ve es el listado por defecto, no una búsqueda del usuario.
					//
					// Salvo que haya filtros de columna activos: ahí lo que se ve está filtrado, y
					// marcarlo como listado por defecto volvería a esconder el botón de limpiar
					// filtros. Pasa al volver a un módulo que quedó con filtros puestos en el store.
					//
					// Criterios de VALOR, no de orden: un listado ordenado por una columna sigue
					// siendo el listado por defecto. Si contara el orden, volver a un modulo que
					// quedo ordenado -o apretar "Quitar filtros", que deja el orden por defecto-
					// dejaria el flag en false y el cartel de "N filtrados" prendido sin filtros.
					let hay_filtros_de_columna = false
					state.filters.forEach(filter => {
						if (filters_mixin.methods.filter_has_value_criteria(filter)) {
							hay_filtros_de_columna = true
						}
					})

					if (!hay_filtros_de_columna) {
						commit('set_listado_por_defecto', true)
					}

					return res
				})
		},
	}

	/**
	 * Feature: cache localStorage (actions extras + wrappers).
	 * Se agrega solo si está habilitada.
	 */
	if (features.local_storage) {
		let base_get_models = base_actions.getModels
		base_actions.getModels = function ({commit, state, dispatch}) {
			/**
			 * Si usa paginación, opcionalmente precarga modelos desde localStorage.
			 * Esto reduce el tiempo de primera renderización mientras llega el request al server.
			 */
			// Mismo guard que en el getModels base (ver doc completa en `state.consulta_vigente_
			// token`): cambiar de fecha/rango/modo es una intencion nueva del usuario e invalida
			// cualquier runFilter/runGlobalSearch que siga en vuelo de la intencion anterior.
			commit('incrementar_consulta_vigente_token')
			// Arranca una descarga nueva de `models`: invalida cualquier cadena de paginas anterior que
			// siga en vuelo (ver doc completa en `state.descarga_de_models_token`). Va ANTES del reseteo de
			// page/models y del dispatch de `_getModels`, que es quien captura el token.
			commit('incrementar_descarga_de_models_token')
			// Mismo guard que en el getModels base: con selección manual activa, no se pisa lo
			// tildado a mano.
			if (!state.is_selecteable) {
				commit('setSelected', [])
			}
			commit('setFiltered', [])
			commit('setIsFiltered', false)
			commit('setSaldosFiltrados', null)
			// Mismo criterio para los totales de la busqueda (ver `state.totales_de_busqueda`): cargar
			// los modelos del dia/modo vuelve a un listado sin busqueda, y los totales de la anterior
			// ya no describen nada de lo que se ve.
			commit('set_totales_de_busqueda', null)
			commit('set_equivalentes_de_busqueda', null)
			// Resetear el flag de buscador rápido al recargar modelos desde el servidor.
			commit('set_filtered_without_filter_form', false)
			// Limpiar el payload persistido del buscador general para no dejarlo colgado de una búsqueda vieja.
			commit('setGlobalSearchPayload', null)
			// Esta carga ya no es el "listado por defecto" armado por runListadoPorDefecto.
			commit('set_listado_por_defecto', false)
			if (state.use_per_page) {
				commit('setPage', 1)
				commit('setModels', [])
				if (state.use_local_storage) {
					let local_storage_models = window.localStorage.getItem(state.model_name + '_user_id_' + window.localStorage.getItem('user_id'))
					if (local_storage_models) {
						commit('setModels', JSON.parse(local_storage_models))
					}
				}
			}
			return dispatch('_getModels')
		}

		let base__get_models = base_actions._getModels
		base_actions._getModels = function ({commit, state, dispatch}, payload = {}) {
			/**
			 * Este wrapper mantiene el flujo base y agrega los parámetros esperados por endpoints con localStorage.
			 * IMPORTANTE: está pensado para `article` (contrato de API existente).
			 */
			/** Cuántas páginas ya se pidieron en esta corrida del encadenado (arranca en 1). */
			let intentos = payload.intentos || 1
			/**
			 * Token de la descarga a la que pertenece esta pagina (ver `state.descarga_de_models_token`).
			 * La primera pagina lo toma del state, que `getModels` acaba de incrementar; las siguientes lo
			 * reciben por `payload.token` de la pagina anterior, para que toda la cadena lleve el mismo.
			 * Se compara contra `undefined` y no por truthiness: un `_getModels` despachado sin pasar por
			 * `getModels` podria traer token 0, que es un valor valido.
			 */
			let token = payload.token !== undefined ? payload.token : state.descarga_de_models_token
			commit('setLoading', true)
			let url = '/api/' + generals.methods.routeString(state.model_name)
			if (state.plural_model_name) {
				if (state.selected_model) {
					url += '/' + state.selected_model.id
				} else {
					url += '/0'
				}
			}
			if (state.route_prefix != '' || state.route_prefix === 0) {
				url += '/' + state.route_prefix
			}
			if (state.from_dates) {
				url += '/from-date/' + state.from_date
			}
			if (state.until_date != '') {
				url += '/' + state.until_date
			}
			if (state.use_local_storage) {
				url += '/' + window.localStorage.getItem(state.model_name + '_updated_user_id_' + window.localStorage.getItem('user_id'))
			}
			if (state.local_storage_canceled) {
				url += '/null'
			}
			if (state.use_per_page) {
				url += '?page=' + state.page + '&per_page=' + state.per_page
			}
			return axios.get(url)
				.then(res => {
					// Respuesta de una descarga vencida: otra `getModels` arranco mientras esta pagina viajaba.
					// Se descarta entera (ni `models`, ni `page`, ni `loading`, ni pagina siguiente): la cadena
					// vigente es la duena de todo eso y es la que cierra el `loading` al terminar.
					if (state.descarga_de_models_token !== token) {
						return
					}
					if (state.use_per_page) {
						let loaded_models = res.data.models.data
						if (res.data.models.current_page == 1) {
							commit('setTotalPages', res.data.models.last_page)
							// Si hay demasiadas páginas, desactivamos localStorage para evitar peso excesivo.
							if (res.data.models.last_page > 15 && state.use_local_storage) {
								commit('setLocalStorage', false)
								commit('setLocalStorageCanceled', true)
								console.log('se cancelo localStorage porque hay ' + state.total_pages + ' paginas')
							}
						}
						console.log('se cargo ' + state.model_name + ' page: ' + state.page)
						commit('incrementPage')
						if (state.use_local_storage) {
							loaded_models.forEach(model => {
								model.update_local_storage = false
								commit('add', model)
							})
						} else {
							commit('addModels', loaded_models)
						}
						/*
							La condición es current_page < last_page, no comparar la cantidad de filas
							recibidas contra el per_page del store. Esa comparación asumía que el front y
							el backend usaban el mismo tamaño de página sin que nadie lo verificara: el
							store de article decía 200, el controller paginaba de a 500, la igualdad nunca
							daba verdadero y el listado se cortaba en la primera página (4/8/2026). El
							backend ya devuelve current_page y last_page en la misma respuesta.
						*/
						if (res.data.models.current_page < res.data.models.last_page && intentos < TOPE_PAGINAS_SEGURIDAD) {
							dispatch('_getModels', {intentos: intentos + 1, token: token})
						} else {
							if (res.data.models.current_page < res.data.models.last_page) {
								console.log('se corto la descarga de ' + state.model_name + ' por alcanzar el tope de seguridad de ' + TOPE_PAGINAS_SEGURIDAD + ' paginas (revisar last_page del backend)')
							}
							commit('setLoading', false)
							commit('setPage', 1)
							if (state.use_local_storage) {
								if (state.models.length && state.models[0].id < state.models[state.models.length - 1].id) {
									state.models = state.models.reverse()
								}
								window.localStorage.setItem(state.model_name + '_user_id_' + window.localStorage.getItem('user_id'), JSON.stringify(state.models))
								window.localStorage.setItem(state.model_name + '_updated_user_id_' + window.localStorage.getItem('user_id'), moment().format('YYYY-MM-DD HH:mm:ss'))
								dispatch('getDeletedModels')
							}
						}
					} else {
						commit('setLoading', false)
						commit('setModels', res.data.models)
					}
				})
				.catch(err => {
					// Mismo descarte que en el `.then`: el error de una cadena vencida no le apaga el `loading`
					// a la vigente. Se loguea igual para no perder el rastro.
					if (state.descarga_de_models_token !== token) {
						console.log(err)
						return
					}
					commit('setLoading', false)
					console.log(err)
				})
		}

		/**
		 * Trae modelos eliminados desde la última marca (timestamp) guardada en localStorage.
		 * Solo aplica a endpoints que implementen `deleted-models/{updated_at}`.
		 */
		base_actions.getDeletedModels = function ({state, commit}) {
			return axios.get(`/api/${generals.methods.routeString(state.model_name)}/deleted-models/${window.localStorage.getItem(state.model_name + '_updated_user_id_' + window.localStorage.getItem('user_id'))}`)
				.then(res => {
					res.data.models.forEach(model => {
						commit('setDelete', model)
						commit('delete')
					})
					window.localStorage.setItem(state.model_name + '_updated_user_id_' + window.localStorage.getItem('user_id'), moment().format('YYYY-MM-DD HH:mm:ss'))
				})
				.catch(err => {
					console.log(err)
				})
		}
	}

	return {
		namespaced: true,
		state: base_state,
		mutations: Object.assign({}, base_mutations, custom_mutations),
		actions: Object.assign({}, base_actions, custom_actions),
		getters: Object.assign({}, custom_getters),
		modules: Object.assign({}, custom_modules),
	}
}

