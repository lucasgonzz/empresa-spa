import axios from 'axios'

/**
 * Errores de WhatsApp (misión errores-whatsapp-resumen): lista de los errores de un tipo que se
 * muestra en el modal del tablero, y las acciones «Visto» y «Resuelto».
 *
 * No usa el factory __base_store: no es un ABM de un modelo, son tres llamadas puntuales:
 * - GET  /api/whatsapp-errors?type=&incluir_resueltos=  -> { models: [...] }
 * - PUT  /api/whatsapp-errors/seen    { ids?, type? }   -> { updated, resumen }
 * - PUT  /api/whatsapp-errors/resolve { ids?, type? }   -> { updated, resumen }
 * Las dos PUT devuelven el resumen ya recalculado: se commitea en `whatsapp_chat/setResumen` para
 * que las tarjetas del tablero y la marca del menú bajen sin pedir nada más.
 */
export default {
	namespaced: true,
	state: {
		// Errores del tipo abierto en el modal (último primero).
		lista: [],
		// Tipo cuyo modal está abierto (null si ninguno).
		tipo_abierto: null,
		// true mientras se pide la lista o se marca algo.
		cargando: false,
	},
	mutations: {
		/** Reemplaza la lista del modal. */
		setLista(state, value) {
			state.lista = Array.isArray(value) ? value : []
		},
		/** Guarda el tipo abierto en el modal. */
		setTipoAbierto(state, value) {
			state.tipo_abierto = value || null
		},
		/** Marca si hay una petición en curso. */
		setCargando(state, value) {
			state.cargando = Boolean(value)
		},
	},
	actions: {
		/**
		 * Pide los errores de un tipo.
		 *
		 * @param {Object} context commit
		 * @param {{type: String, incluir_resueltos: Boolean}} payload
		 * @returns {Promise}
		 */
		getErrores({ commit }, payload) {
			const type = payload && payload.type
			const incluir_resueltos = payload && payload.incluir_resueltos ? 1 : 0
			commit('auth/setMessage', 'Cargando errores de WhatsApp', { root: true })
			commit('auth/setLoading', true, { root: true })
			commit('setCargando', true)
			commit('setTipoAbierto', type)
			return axios.get('/api/whatsapp-errors', { params: { type: type, incluir_resueltos: incluir_resueltos } })
			.then(res => {
				commit('setLista', res.data.models)
			})
			.catch(err => {
				console.log(err)
				commit('setLista', [])
				throw err
			})
			.finally(() => {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				commit('setCargando', false)
			})
		},
		/**
		 * Marca como vistos los errores indicados (por ids o por tipo).
		 *
		 * @param {Object} context commit
		 * @param {{ids: Array, type: String}} payload
		 * @returns {Promise}
		 */
		marcarVistos(context, payload) {
			return accion_masiva(context, '/api/whatsapp-errors/seen', payload, 'Marcando errores como vistos')
		},
		/**
		 * Marca como resueltos los errores indicados (por ids o por tipo).
		 *
		 * @param {Object} context commit
		 * @param {{ids: Array, type: String}} payload
		 * @returns {Promise}
		 */
		resolver(context, payload) {
			return accion_masiva(context, '/api/whatsapp-errors/resolve', payload, 'Resolviendo errores')
		},
	},
}

/**
 * PUT común a «visto» y «resuelto»: manda `{ids, type}`, commitea el resumen de la respuesta en el
 * store del chat y vuelve a pedir la lista del tipo abierto para que el modal quede al día.
 *
 * @param {Object} context commit, dispatch, state
 * @param {String} url Ruta del PUT.
 * @param {{ids: Array, type: String}} payload
 * @param {String} mensaje Texto del indicador global de carga.
 * @returns {Promise}
 */
function accion_masiva({ commit, dispatch, state }, url, payload, mensaje) {
	commit('auth/setMessage', mensaje, { root: true })
	commit('auth/setLoading', true, { root: true })
	commit('setCargando', true)
	return axios.put(url, { ids: payload.ids, type: payload.type })
	.then(res => {
		if (res.data && res.data.resumen) {
			commit('whatsapp_chat/setResumen', res.data.resumen, { root: true })
		}
		if (state.tipo_abierto) {
			return dispatch('getErrores', { type: state.tipo_abierto, incluir_resueltos: false })
			.catch(() => {})
		}
	})
	.catch(err => {
		console.log(err)
		throw err
	})
	.finally(() => {
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		commit('setCargando', false)
	})
}
