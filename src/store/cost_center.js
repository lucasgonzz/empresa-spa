import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Store de "Centros de costo" (extensión `centros_de_costo`, misión centros-de-costo).
 *
 * No es un ABM genérico: guarda la lista de centros del dueño y pide los informes por rango.
 *
 * Contrato (empresa-api, tests/Feature/CentrosDeCosto):
 * - GET    api/cost-center                          -> { models: [{ id, code, name, is_active }] } (activos e inactivos)
 * - POST   api/cost-center                          -> { model }   PUT/DELETE api/cost-center/{id}
 * - GET    api/cost-center-allocations/{tipo}/{id}  -> { models: [{ cost_center_id, percentage, amount, imputed_amount }] }
 * - GET    api/cost-center-report?desde&hasta       -> { models, totales_por_moneda }
 * - GET    api/contabilidad/resultados-por-centro   -> { models, total } (sólo con contabilidad)
 * - Los errores de validación llegan como 422 con `message` y se muestran tal cual.
 *
 * Todo con promesas (.then()/.catch()).
 */

/** Rutas de la API (relativas a la base de axios). */
const BASE_API = 'api/cost-center'

/**
 * Prende o apaga el indicador global de carga.
 *
 * @param {Function} commit Commit del módulo.
 * @param {Boolean} cargando
 * @param {String} mensaje
 * @returns {void}
 */
function indicar_carga(commit, cargando, mensaje) {
	commit('auth/setMessage', cargando ? mensaje : '', { root: true })
	commit('auth/setLoading', cargando, { root: true })
}

/**
 * Mensaje de error textual de la API (422) o uno genérico.
 *
 * @param {Object} err Error de axios.
 * @param {String} por_defecto
 * @returns {String}
 */
export function mensaje_de_error(err, por_defecto) {
	if (err && err.response && err.response.data && err.response.data.message) {
		return err.response.data.message
	}
	return por_defecto
}

export default {
	namespaced: true,
	state: {
		/* Centros del dueño (activos e inactivos). */
		centros: [],
		centros_cargados: false,
	},
	getters: {
		/**
		 * Centros activos (los que se ofrecen en imputaciones nuevas).
		 *
		 * @param {Object} state
		 * @returns {Array}
		 */
		activos(state) {
			return state.centros.filter(function(centro) {
				return Number(centro.is_active) == 1
			})
		},
	},
	mutations: {
		set_centros(state, centros) {
			state.centros = centros
			state.centros_cargados = true
		},
	},
	actions: {
		/**
		 * Trae los centros del dueño (una sola vez, salvo `forzar`).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Boolean} forzar Vuelve a pedirlos aunque ya estén cargados.
		 * @returns {Promise}
		 */
		cargar({ state, commit }, forzar) {
			if (state.centros_cargados && !forzar) {
				return Promise.resolve(state.centros)
			}
			return axios.get(BASE_API)
			.then(function(res) {
				commit('set_centros', res.data.models || [])
				return res.data.models
			})
			.catch(function(err) {
				console.log(err)
				return []
			})
		},
		/**
		 * Alta o edición de un centro. Rechaza con el error de axios (el mensaje 422 se lee con `mensaje_de_error`).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} centro { id (opcional), code, name, is_active }
		 * @returns {Promise}
		 */
		guardar({ dispatch, commit }, centro) {
			indicar_carga(commit, true, 'Guardando el centro de costo')
			let pedido = centro.id ? axios.put(BASE_API + '/' + centro.id, centro) : axios.post(BASE_API, centro)
			return pedido
			.then(function(res) {
				indicar_carga(commit, false)
				return dispatch('cargar', true).then(function() {
					return res.data.model
				})
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				throw err
			})
		},
		/**
		 * Borra un centro sin uso. Rechaza con el error de axios si tiene imputaciones o asientos.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id
		 * @returns {Promise}
		 */
		borrar({ dispatch, commit }, id) {
			indicar_carga(commit, true, 'Borrando el centro de costo')
			return axios.delete(BASE_API + '/' + id)
			.then(function() {
				indicar_carga(commit, false)
				return dispatch('cargar', true)
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				throw err
			})
		},
		/**
		 * Distribución guardada de un gasto o una compra.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} pedido { tipo: 'expense'|'provider_order', id }
		 * @returns {Promise} Lista de renglones (vacía si falla).
		 */
		cargar_distribucion(contexto, pedido) {
			return axios.get('api/cost-center-allocations/' + pedido.tipo + '/' + pedido.id)
			.then(function(res) {
				return res.data.models || []
			})
			.catch(function(err) {
				console.log(err)
				return []
			})
		},
		/**
		 * Informe operativo de imputaciones por centro y moneda.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} rango { desde, hasta }
		 * @returns {Promise} Cuerpo del informe, o null si falló.
		 */
		cargar_informe({ commit }, rango) {
			indicar_carga(commit, true, 'Armando el informe de imputaciones')
			return axios.get(BASE_API + '-report', { params: rango })
			.then(function(res) {
				indicar_carga(commit, false)
				return res.data
			})
			.catch(function(err) {
				console.log(err)
				indicar_carga(commit, false)
				return null
			})
		},
		/**
		 * Resultados por centro, leídos del mayor (requiere contabilidad).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} rango { desde, hasta }
		 * @returns {Promise} Cuerpo del informe, o null si falló.
		 */
		cargar_resultados({ commit }, rango) {
			indicar_carga(commit, true, 'Armando los resultados por centro')
			return axios.get('api/contabilidad/resultados-por-centro', { params: rango })
			.then(function(res) {
				indicar_carga(commit, false)
				return res.data
			})
			.catch(function(err) {
				console.log(err)
				indicar_carga(commit, false)
				return null
			})
		},
	},
}
