import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Store de "Transferencias entre unidades" (extensión `multiempresa`, misión transferencias-entre-unidades, c2).
 *
 * Contrato (empresa-api, tests/Feature/TransferenciasEntreUnidades):
 * - GET    api/unit-transfers?estado=abiertas|cerradas&desde&hasta -> { models }
 * - GET    api/unit-transfers/in-transit                           -> { models: [{ article_id, article_name, article_variant_id,
 *                                                                     article_lot_id, lot_code, amount }] }
 * - GET    api/unit-transfers/{id}                                 -> { model } con `lines`
 * - POST   api/unit-transfers                                      -> 201 { model }   DELETE api/unit-transfers/{id}
 * - POST   api/unit-transfers/{id}/send | receive | reject | resolve-missing -> { model }
 * - Los errores de negocio llegan como 422 con `message` y se muestran tal cual.
 *
 * Todo con promesas (.then()/.catch()).
 */

/** Ruta de la API (relativa a la base de axios). */
const BASE_API = 'api/unit-transfers'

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

/**
 * Pide una acción que escribe (POST/DELETE) con el indicador de carga; rechaza con el error de axios.
 *
 * @param {Function} commit Commit del módulo.
 * @param {Function} pedido Función que devuelve la promesa de axios.
 * @param {String} mensaje Texto del indicador de carga.
 * @returns {Promise} Resuelve con `data` de la respuesta.
 */
function escribir(commit, pedido, mensaje) {
	indicar_carga(commit, true, mensaje)
	return pedido()
	.then(function(res) {
		indicar_carga(commit, false)
		return res.data
	})
	.catch(function(err) {
		indicar_carga(commit, false)
		throw err
	})
}

export default {
	namespaced: true,
	state: {
		/* Transferencias del último listado pedido. */
		transferencias: [],
		/* Lo que está en camino, por artículo y lote. */
		en_camino: [],
	},
	mutations: {
		set_transferencias(state, lista) {
			state.transferencias = lista || []
		},
		set_en_camino(state, lista) {
			state.en_camino = lista || []
		},
	},
	actions: {
		/**
		 * Trae el listado de abiertas o cerradas.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} filtros { estado, desde, hasta }
		 * @returns {Promise}
		 */
		cargar({ commit }, filtros) {
			indicar_carga(commit, true, 'Cargando las transferencias')
			return axios.get(BASE_API, { params: filtros || {} })
			.then(function(res) {
				indicar_carga(commit, false)
				commit('set_transferencias', res.data.models)
				return res.data.models
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				console.log(err)
				return null
			})
		},
		/**
		 * Trae lo que está en camino.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_en_camino({ commit }) {
			return axios.get(BASE_API + '/in-transit')
			.then(function(res) {
				commit('set_en_camino', res.data.models)
				return res.data.models
			})
			.catch(function(err) {
				console.log(err)
				return null
			})
		},
		/**
		 * Detalle de una transferencia con sus renglones.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id
		 * @returns {Promise} Resuelve con el modelo; rechaza con el error de axios.
		 */
		detalle({ commit }, id) {
			return escribir(commit, function() {
				return axios.get(BASE_API + '/' + id)
			}, 'Cargando la transferencia').then(function(data) {
				return data.model
			})
		},
		/**
		 * Crea un pedido.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload { from_address_id, to_address_id, notes, articles }
		 * @returns {Promise} Resuelve con el modelo creado.
		 */
		crear({ commit }, payload) {
			return escribir(commit, function() {
				return axios.post(BASE_API, payload)
			}, 'Guardando el pedido').then(function(data) {
				return data.model
			})
		},
		/**
		 * Borra un pedido sin enviar.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id
		 * @returns {Promise}
		 */
		borrar({ commit }, id) {
			return escribir(commit, function() {
				return axios.delete(BASE_API + '/' + id)
			}, 'Borrando el pedido')
		},
		/**
		 * Envía (saca el stock del origen).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} datos { id, payload } con `payload` de `armar_payload_envio`.
		 * @returns {Promise} Resuelve con el modelo.
		 */
		enviar({ commit }, datos) {
			return escribir(commit, function() {
				return axios.post(BASE_API + '/' + datos.id + '/send', datos.payload)
			}, 'Enviando la mercadería').then(function(data) {
				return data.model
			})
		},
		/**
		 * Confirma lo recibido.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} datos { id, payload } con `payload` de `armar_payload_recepcion` (más `notes`).
		 * @returns {Promise} Resuelve con el modelo.
		 */
		recibir({ commit }, datos) {
			return escribir(commit, function() {
				return axios.post(BASE_API + '/' + datos.id + '/receive', datos.payload)
			}, 'Confirmando la recepción').then(function(data) {
				return data.model
			})
		},
		/**
		 * Rechaza todo: vuelve al origen.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} datos { id, notes }
		 * @returns {Promise} Resuelve con el modelo.
		 */
		rechazar({ commit }, datos) {
			return escribir(commit, function() {
				return axios.post(BASE_API + '/' + datos.id + '/reject', { notes: datos.notes || '' })
			}, 'Rechazando la transferencia').then(function(data) {
				return data.model
			})
		},
		/**
		 * Resuelve un faltante.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} datos { id, line_id, kind, amount }
		 * @returns {Promise} Resuelve con el modelo.
		 */
		resolver_faltante({ commit }, datos) {
			return escribir(commit, function() {
				return axios.post(BASE_API + '/' + datos.id + '/resolve-missing', { line_id: datos.line_id, kind: datos.kind, amount: datos.amount })
			}, 'Resolviendo el faltante').then(function(data) {
				return data.model
			})
		},
	},
}
