import axios from 'axios'
import moment from 'moment'
import __base_store from '@/store/__base_store'

/**
 * Store de sincronización hacia Mercado Libre de artículos (Publicaciones salientes).
 *
 * El listado del día va paginado por la API (`paginar_por_fecha`). Además tiene un modo "errores":
 * las publicaciones con error sin corregir de TODAS las fechas (misión meli-salientes-errores,
 * 10/12/2026).
 */
export default __base_store({
	state: {
		model_name: 'sync_to_meli_article',
		from_dates: true,
		paginar_por_fecha: true,
		// `true` mientras la tabla muestra las publicaciones con error de todas las fechas
		modo_errores: false,
		// Números de las tarjetas; null = todavía no llegaron (la tarjeta muestra "—")
		resumen_salientes: {
			errores_vigentes: null,
			publicaciones_sincronizadas: null,
		},
	},
	mutations: {
		/**
		 * Pisa la del factory: además de invalidar las consultas en vuelo, sale del modo errores.
		 * La llaman getModels, runFilter y runGlobalSearch, así que cambiar de día o rango,
		 * Historico, tocar la solapa, buscar, filtrar u ordenar por columna salen del modo sin que
		 * ningún componente común tenga que saber que existe.
		 *
		 * @param {Object} state
		 * @returns {void}
		 */
		incrementar_consulta_vigente_token(state) {
			state.consulta_vigente_token++
			state.modo_errores = false
		},
		set_modo_errores(state, value) {
			state.modo_errores = value
		},
		set_resumen_salientes(state, value) {
			state.resumen_salientes = value
		},
	},
	actions: {
		/**
		 * Carga en la tabla las publicaciones con error sin corregir, de todas las fechas.
		 *
		 * @param {Object} context commit, state
		 * @param {Object} [payload]
		 * @param {Number} [payload.page] Página a pedir (default 1).
		 * @param {String} [payload.modo] 'nuevo' (entrar al modo, con skeleton) | 'pagina' (cambio de
		 *   página desde la barra, con el overlay global y sin desmontar la barra).
		 * @returns {Promise}
		 */
		ver_errores_vigentes({commit, state}, payload = {}) {
			let page = (payload && payload.page) || 1
			let modo = (payload && payload.modo) || 'nuevo'

			if (modo == 'nuevo') {
				// Invalida búsquedas en vuelo antes de prender el modo (esta mutation lo apaga)
				commit('incrementar_consulta_vigente_token')
			}
			commit('incrementar_descarga_de_models_token')
			// Si al volver cambió alguno de los dos (otro día, otra página, una búsqueda), se descarta
			let token_de_descarga = state.descarga_de_models_token
			let token_de_consulta = state.consulta_vigente_token

			commit('set_modo_errores', true)
			commit('setFiltered', [])
			commit('setIsFiltered', false)
			commit('set_filtered_without_filter_form', false)
			commit('setGlobalSearchPayload', null)
			commit('set_listado_por_defecto', false)

			if (modo == 'pagina') {
				commit('auth/setMessage', 'Cargando publicaciones con error', {root: true})
				commit('auth/setLoading', true, {root: true})
			} else {
				// 🔴 `setLoading` antes que `setFilterPage`, como en `_getModelsPaginadoPorFecha`: la
				// barra se desmonta con `loading` y así su watcher no pide una segunda página
				commit('setLoading', true)
				commit('setFilterPage', page)
			}

			/** Apaga los indicadores de este pedido. `loading` solo si ninguna descarga lo reemplazó. */
			let apagar_indicadores = () => {
				if (modo == 'pagina') {
					commit('auth/setLoading', false, {root: true})
					commit('auth/setMessage', '', {root: true})
				}
				if (state.descarga_de_models_token === token_de_descarga) {
					commit('setLoading', false)
				}
			}

			let url = '/api/sync-to-meli-article/errores-vigentes?per_page=' + state.filter_per_page + '&page=' + page

			return axios.get(url)
			.then(res => {
				apagar_indicadores()
				if (state.descarga_de_models_token !== token_de_descarga || state.consulta_vigente_token !== token_de_consulta) {
					return
				}
				let paginador = res.data.models
				commit('setModels', paginador.data)
				commit('set_paginado_por_fecha', true)
				commit('setTotalFilterPages', paginador.last_page)
				commit('setTotalFilterResults', paginador.total)
				commit('setFilterPage', paginador.current_page)
			})
			.catch(err => {
				console.log(err)
				apagar_indicadores()
			})
		},
		/**
		 * Pisa la del factory: en modo errores la página se pide al listado de errores; si no, hace
		 * lo mismo que el base (la página del día).
		 *
		 * @param {Object} context commit, state, dispatch
		 * @returns {Promise}
		 */
		cambiar_pagina_por_fecha({commit, state, dispatch}) {
			if (state.modo_errores) {
				return dispatch('ver_errores_vigentes', {page: state.filter_page, modo: 'pagina'})
			}
			if (!state.from_dates) {
				return Promise.resolve()
			}
			commit('incrementar_descarga_de_models_token')
			return dispatch('_getModelsPaginadoPorFecha', {page: state.filter_page, modo: 'pagina'})
		},
		/**
		 * Trae los números de las tarjetas. Sin overlay global: es informativo y no frena la tabla.
		 *
		 * @param {Object} context commit
		 * @returns {Promise}
		 */
		get_resumen({commit}) {
			return axios.get('/api/sync-to-meli-article/resumen')
			.then(res => {
				commit('set_resumen_salientes', res.data.resumen)
			})
			.catch(err => {
				console.log(err)
			})
		},
		/**
		 * Sale del modo errores (o de un histórico) y vuelve a las publicaciones de hoy.
		 *
		 * @param {Object} context commit, dispatch
		 * @returns {Promise}
		 */
		volver_a_hoy({commit, dispatch}) {
			commit('setFromDates', true)
			commit('setFromDate', moment().format('YYYY-MM-DD'))
			commit('setUntilDate', '')
			return dispatch('getModels')
		},
	},
})
