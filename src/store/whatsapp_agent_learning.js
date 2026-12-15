import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Store de los aprendizajes del agente de WhatsApp (misión aprendizajes-agente-wpp).
 *
 * Módulo plano y con namespace (NO usa `__base_store`: los endpoints no son un ABM). Cubre dos cosas:
 *  - el botón «Corregir» de una respuesta ya enviada del agente (`createCorrection`);
 *  - la pantalla «Aprendizajes» de la configuración del agente (sólo dueño): `fetch` y las acciones sobre
 *    reglas y correcciones.
 *
 * Todas las acciones prenden el indicador global de carga (`auth/setLoading`) y lo apagan al terminar, con éxito
 * o con error. Los errores se relanzan para que el componente muestre su mensaje.
 */

// Ruta base de la pantalla de aprendizajes.
const RUTA_APRENDIZAJES = '/api/whatsapp-agent-learnings'

/**
 * Datos de la pantalla vacíos (lo que se muestra antes de la primera carga).
 *
 * @returns {Object} Listas vacías, tope de 30 y contadores en cero.
 */
function datos_vacios() {
	return {
		propuestas: [],
		activas: [],
		inactivas: [],
		avisos_de_datos: [],
		sin_procesar: [],
		historial: [],
		tope: 30,
		activas_count: 0,
		pendientes_count: 0,
	}
}

/**
 * Prende el indicador global de carga con un mensaje.
 *
 * @param {Function} commit Commit del contexto de la acción.
 * @param {string} mensaje Qué está haciendo.
 */
function prender_carga(commit, mensaje) {
	commit('auth/setMessage', mensaje, { root: true })
	commit('auth/setLoading', true, { root: true })
}

/**
 * Apaga el indicador global de carga.
 *
 * @param {Function} commit Commit del contexto de la acción.
 */
function apagar_carga(commit) {
	commit('auth/setLoading', false, { root: true })
	commit('auth/setMessage', '', { root: true })
}

/**
 * Corre un pedido que cambia algo de la pantalla y, si salió bien, recarga la pantalla.
 *
 * @param {Object} contexto Contexto de la acción (`commit`, `dispatch`).
 * @param {string} mensaje Mensaje del indicador de carga.
 * @param {Function} pedido Función que devuelve la promesa del pedido.
 * @returns {Promise} Promesa con el cuerpo de la respuesta del pedido.
 */
function cambiar_y_recargar(contexto, mensaje, pedido) {
	prender_carga(contexto.commit, mensaje)
	return pedido()
		.then(res => {
			return Promise.resolve(contexto.dispatch('fetch')).then(() => {
				apagar_carga(contexto.commit)
				return res.data
			})
		})
		.catch(err => {
			apagar_carga(contexto.commit)
			throw err
		})
}

export default {
	namespaced: true,
	state: {
		// Respuesta del GET de la pantalla (null hasta la primera carga).
		data: null,
		// Está cargando la pantalla.
		loading: false,
		// La API todavía no tiene esta función (404): la pantalla muestra «No disponible todavía».
		not_available: false,
	},
	mutations: {
		/**
		 * Guarda la respuesta del GET.
		 *
		 * @param {Object} state
		 * @param {Object} data Cuerpo de la respuesta.
		 */
		setData(state, data) {
			state.data = Object.assign(datos_vacios(), data || {})
			state.not_available = false
		},
		/**
		 * Marca si la API no tiene la función todavía.
		 *
		 * @param {Object} state
		 * @param {boolean} value
		 */
		setNotAvailable(state, value) {
			state.not_available = value
		},
		/**
		 * Marca si la pantalla está cargando.
		 *
		 * @param {Object} state
		 * @param {boolean} value
		 */
		setLoading(state, value) {
			state.loading = value
		},
	},
	actions: {
		/**
		 * Carga todo lo de la pantalla (propuestas, activas, avisos, historial). Un 404 significa «la API es
		 * anterior a esta función»: no es un error, la pantalla lo avisa.
		 *
		 * @returns {Promise}
		 */
		fetch({ commit }) {
			commit('setLoading', true)
			prender_carga(commit, 'Cargando los aprendizajes del agente')
			return axios.get(RUTA_APRENDIZAJES)
				.then(res => {
					commit('setData', res.data)
					commit('setLoading', false)
					apagar_carga(commit)
					return res.data
				})
				.catch(err => {
					commit('setLoading', false)
					apagar_carga(commit)
					if (err && err.response && err.response.status == 404) {
						commit('setNotAvailable', true)
						return null
					}
					throw err
				})
		},
		/**
		 * «Corregir» una respuesta ya enviada del agente. Al cliente no se le manda nada.
		 *
		 * @param {Object} payload `{ message_id, text, scope }` con scope 'siempre' | 'caso'.
		 * @returns {Promise} Cuerpo de la respuesta (`{ model }`).
		 */
		createCorrection({ commit }, payload) {
			prender_carga(commit, 'Guardando la corrección')
			return axios.post('/api/whatsapp-chats/messages/' + payload.message_id + '/correction', {
				text: payload.text,
				scope: payload.scope,
			})
				.then(res => {
					apagar_carga(commit)
					return res.data
				})
				.catch(err => {
					apagar_carga(commit)
					throw err
				})
		},
		/**
		 * Cambia el estado de una regla (aceptar, rechazar, desactivar, reactivar).
		 *
		 * @param {Object} payload `{ id, status }` con status 'activa' | 'rechazada' | 'desactivada'.
		 * @returns {Promise}
		 */
		setRuleStatus(contexto, payload) {
			return cambiar_y_recargar(contexto, 'Actualizando la regla', () => {
				return axios.put(RUTA_APRENDIZAJES + '/rules/' + payload.id + '/status', { status: payload.status })
			})
		},
		/**
		 * Edita el texto de una regla.
		 *
		 * @param {Object} payload `{ id, text }`.
		 * @returns {Promise}
		 */
		updateRuleText(contexto, payload) {
			return cambiar_y_recargar(contexto, 'Guardando la regla', () => {
				return axios.put(RUTA_APRENDIZAJES + '/rules/' + payload.id, { text: payload.text })
			})
		},
		/**
		 * Reintenta destilar una corrección que falló.
		 *
		 * @param {number} id Id de la corrección.
		 * @returns {Promise}
		 */
		retryCorrection(contexto, id) {
			return cambiar_y_recargar(contexto, 'Reintentando la corrección', () => {
				return axios.post(RUTA_APRENDIZAJES + '/corrections/' + id + '/retry')
			})
		},
		/**
		 * Da por resuelto un aviso de dato.
		 *
		 * @param {number} id Id de la corrección.
		 * @returns {Promise}
		 */
		resolveNotice(contexto, id) {
			return cambiar_y_recargar(contexto, 'Actualizando el aviso', () => {
				return axios.put(RUTA_APRENDIZAJES + '/corrections/' + id + '/resolve-notice')
			})
		},
	},
}
