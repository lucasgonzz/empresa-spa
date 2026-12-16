import __base_store from '@/store/__base_store'
import axios from 'axios'
import generals from '@/common-vue/mixins/generals'

import stock_movement from '@/store/article/stock_movement'
import edit_addresses_stock from '@/store/article/edit_addresses_stock'
import edit_variants_stock from '@/store/article/edit_variants_stock'

/**
 * Store de artículos (modelo `article`) construido desde el factory común.
 *
 * Notas:
 * - Activa la feature opcional `local_storage` (solo para este módulo).
 * - Mantiene módulos internos y state/mutations/actions extra propios de artículos.
 */
export default __base_store({
	features: {
		/**
		 * Feature: cache en localStorage.
		 * Apagada por default en `__base_store`, se habilita solo aquí.
		 */
		local_storage: true,
	},
	modules: {
		stock_movement,
		edit_addresses_stock,
		edit_variants_stock,
	},
	state: {
		model_name: 'article',
		route_prefix: 'index/from-status',
		from_dates: false,
		not_download_on_mobile: true,

		use_per_page: true,
		/** Cantidad de modelos por página en listado (artículos es pesado). */
		per_page: 200,

		/** Cantidad de filas por página en búsqueda filtrada (POST search). */
		filter_per_page: 50,

		/** Descripción auxiliar para el cálculo/explicación de precio final. */
		final_price_description: [],

		/**
		 * Desglose ESTRUCTURADO del cálculo del precio (clave `detalle` de la respuesta de
		 * empresa-api): cada entrada es { tipo, clave, etiqueta, detalle, valor, texto }. Convive
		 * con `final_price_description` de arriba, que es el mismo desglose en texto plano y sigue
		 * siendo el fallback: ventas, compras y Vender solo tienen esa versión.
		 */
		final_price_detalle: [],

		/** Prendido mientras el servidor calcula el desglose. El modal se abre antes de pedirlo. */
		final_price_description_cargando: false,

		/** Mensaje de error si el pedido del desglose falló. Null cuando no hubo error. */
		final_price_description_error: null,

		/**
		 * Contador del pedido de desglose en vuelo.
		 *
		 * Existe porque el modal del artículo tiene un "?" por cada lista de precios y el endpoint
		 * tarda (recalcula, guarda y encola sincronizaciones): tocar dos seguidos es lo normal. Sin
		 * esto, la respuesta del primero llega después y pisa el desglose del segundo, o le apaga el
		 * spinner. Cada llamada se queda con su número y descarta su propia respuesta si el
		 * contador ya avanzó.
		 */
		final_price_description_pedido: 0,

		/**
		 * Feature localStorage: flags de control.
		 * `use_local_storage` se activa manualmente desde UI/acción correspondiente.
		 */
		use_local_storage: false,
		local_storage_canceled: false,

		/**
		 * true cuando `filtered` viene de búsqueda en listado sin `filters` en el store
		 * (p. ej. buscador-articulos). Oculta actualizar/eliminar masivos por filtro en UI.
		 */
		filtered_without_filter_form: false,

		/**
		 * Sucursal elegida en el select de la barra del Listado. 0 = todas las sucursales, que es
		 * el estado por defecto: entrar al Listado no filtra por sucursal.
		 *
		 * Convive con `extra_filters_de_barra` (state del factory) y no lo reemplaza: el select
		 * necesita un escalar para su v-model, y el request necesita el array con la forma
		 * { key, operator, value }. Los dos los escribe la MISMA mutation, de una sola vez, para
		 * que no puedan quedar diciendo cosas distintas.
		 */
		address_id_filtro: 0,

		/**
		 * Articulos "por defecto en VENDER" (extension articles_default_in_vender) para cuentas
		 * download_articles. Separado de `models` a proposito: si se mezclaran, `models.length` dejaria
		 * de ser 0 y el guard de nav.js (setRoute) pensaria que el catalogo completo ya se bajo, y nunca
		 * dispararia la descarga real (medido con elkioscoverde, 7/9/2026: 81.755 articulos que dejarian
		 * de bajarse).
		 */
		default_models: [],

		/**
		 * La API que sirve el catálogo guarda la descripción por canal (misión descripcion-articulo-por-canal):
		 * se prende con `description_channels_available: true` en la respuesta del índice de artículos
		 * (`index/from-status`, el que carga `_getModels`). Sirve para el alta, donde el artículo en blanco no
		 * trae ninguna clave. Con la API anterior la clave no viene y queda en false (formulario viejo).
		 */
		description_channels_available: false,
	},
	getters: {
		/**
		 * Opt-in de equivalentes en el Listado (misión servian-equivalentes-en-vender). Se pide `con_equivalentes`
		 * sólo cuando el usuario tiene la extensión Autopartes y ejecutó el buscador general con un criterio con
		 * valor: texto libre o filtros fijos elegidos ahí (atajos incluidos). Carga inicial, orden, paginado del
		 * catálogo y filtros de columna o de barra por sí solos no lo piden: el cuerpo queda idéntico al de siempre.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Object} getters Getters del módulo.
		 * @param {Object} rootState Estado raíz (usuario y sus extensiones).
		 * @returns {Object|undefined} Claves extra del cuerpo, o undefined sin opt-in.
		 */
		cuerpo_extra_de_busqueda(state, getters, rootState) {
			const usuario = rootState.auth ? rootState.auth.user : null
			if (!usuario || state.listado_por_defecto) {
				return undefined
			}
			const extensiones = (usuario.owner_id ? usuario.owner_extencions : usuario.extencions) || []
			if (!extensiones.some(extension => extension.slug == 'compatibilidad_vehiculos')) {
				return undefined
			}
			const buscador = state.global_search_payload
			if (!buscador) {
				return undefined
			}
			const hay_texto = ('' + (buscador.query_value || '')).trim() !== ''
			const hay_filtros_fijos = (buscador.extra_filters || []).some(filtro => {
				return filtro && filtro.value !== null && typeof filtro.value != 'undefined'
					&& filtro.value !== '' && filtro.value !== 'todos' && filtro.value !== 'con_o_sin_stock'
					&& !(Array.isArray(filtro.value) && !filtro.value.length)
			})
			return (hay_texto || hay_filtros_fijos) ? { con_equivalentes: true } : undefined
		},
	},
	mutations: {
		setDescriptionChannelsAvailable(state, value) {
			state.description_channels_available = !!value
		},
		/**
		 * Elige la sucursal por la que se filtra el Listado, y deja armado el filtro extra que
		 * `runGlobalSearch` le manda al backend en cada request.
		 *
		 * El operador `address_stock_seteado` lo entiende ExtraFiltersHelper de la API: deja pasar
		 * los artículos que tienen seteada la relación con esa sucursal, con stock 0, negativo o
		 * positivo. Con 0 no se manda ningún filtro (todas las sucursales).
		 *
		 * La `key` va en 'address_id' aunque el backend no la use para nada en este operador: el
		 * helper descarta los filtros sin `key` antes de mirar el operador, así que omitirla haría
		 * que el filtro se ignorara en silencio.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Number} value id de la sucursal, o 0 para todas.
		 */
		set_address_id_filtro(state, value) {
			state.address_id_filtro = value

			if (!value) {
				state.extra_filters_de_barra = []
				return
			}

			state.extra_filters_de_barra = [
				{
					key: 'address_id',
					operator: 'address_stock_seteado',
					value: value,
				}
			]
		},
		/**
		 * Override de la mutation del factory, para que el select de sucursal no se desincronice
		 * del filtro que efectivamente se manda.
		 *
		 * Quien la llama es el boton "Quitar filtros" (BtnRestartFilter), que es generico y no sabe
		 * que existe `address_id_filtro`. Sin este override, ese boton dejaba el array vacio —o sea
		 * el listado sin filtrar— pero el select seguia mostrando una sucursal elegida: la pantalla
		 * diciendo una cosa y la consulta haciendo otra, que es peor que cualquiera de las dos.
		 *
		 * @param {Object} state Estado del módulo.
		 * @param {Array} value Filtros de barra. Vacío = se limpiaron.
		 */
		set_extra_filters_de_barra(state, value) {
			state.extra_filters_de_barra = value

			if (!value.length) {
				state.address_id_filtro = 0
			}
		},
		/**
		 * Guarda explicación/steps del precio final (usado en UI).
		 */
		set_final_price_description(state, value) {
			state.final_price_description = value
		},
		/**
		 * Guarda el desglose estructurado del precio (ver `final_price_detalle` en el state).
		 */
		set_final_price_detalle(state, value) {
			state.final_price_detalle = value
		},
		/**
		 * Prende/apaga el indicador de carga del desglose del precio.
		 */
		set_final_price_description_cargando(state, value) {
			state.final_price_description_cargando = value
		},
		/**
		 * Guarda el mensaje de error del desglose del precio (null para limpiarlo).
		 */
		set_final_price_description_error(state, value) {
			state.final_price_description_error = value
		},
		/**
		 * Número del pedido de desglose en vuelo (ver el comentario del state).
		 */
		set_final_price_description_pedido(state, value) {
			state.final_price_description_pedido = value
		},
		/**
		 * Marca filtrado sin criterios en store (búsqueda rápida vs modal de filtros).
		 */
		set_filtered_without_filter_form(state, value) {
			state.filtered_without_filter_form = value
		},
		/**
		 * Guarda los articulos por defecto en un array aparte de `models` (ver comentario del state).
		 * No usar `addModels` ac.
		 */
		setDefaultModels(state, value) {
			state.default_models = value || []
		},
		/**
		 * Al setear filtros del modal, el filtrado pasa a tener criterios persistidos.
		 */
		setFilters(state, value) {
			state.filters = value
			state.filtered_without_filter_form = false
		},
		/**
		 * Al salir del modo filtrado, limpia el flag de búsqueda sin filter_form.
		 */
		setIsFiltered(state, value) {
			state.is_filtered = value
			if (!value) {
				state.filtered_without_filter_form = false
			}
		},
		/**
		 * Descuenta stock localmente en memoria para reflejar ventas/movimientos.
		 */
		removeStock(state, articles) {
			let state_model
			let index
			let stock_resultante
			articles.forEach(article => {
				if (article.is_article) {
					state_model = state.models.find(model => {
						return model.id == article.id
					})
					index = state.models.findIndex(item => {
						return item.id == article.id
					})
					if (typeof state_model != 'undefined' && state_model.stock) {
						stock_resultante = state_model.stock - article.amount
						if (stock_resultante > 0) {
							state_model.stock = stock_resultante
						} else {
							state_model.stock = 0
						}
						state.models.splice(index, 1, state_model)
					}
				}
			})
		},
	},
	actions: {
		/**
		 * En artículos, el loader de filtrado se usa en UI para paginar resultados.
		 */
		loadMoreFiltered({state, commit}) {
			commit('setLoadingFiltered', true)
			commit('incrementFilterPage')
			return axios.post(`/api/search/${generals.methods.routeString(state.model_name)}/null/1?page=${state.filter_page}`, {
				filters: state.filters,
				per_page: state.filter_per_page,
			})
				.then(res => {
					commit('setLoadingFiltered', false)
					commit('addFiltered', res.data.data)
				})
				.catch(err => {
					console.log(err)
					commit('setLoadingFiltered', false)
				})
		},
	},
})

