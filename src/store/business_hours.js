import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Lo único que el resto del sistema necesita saber del horario del negocio: si hay alguno cargado.
 *
 * Lo lee la ficha del empleado para avisar que «sólo dentro del horario laboral» no limita nada mientras no
 * haya horarios. La pantalla ABM > Horarios pide y guarda el detalle por su cuenta.
 */
export default {
	namespaced: true,
	state: {
		/* true/false según el negocio tenga horarios; null = no se sabe (sin preguntar, error o API anterior). */
		has_data: null,
	},
	mutations: {
		/**
		 * Guarda si hay horarios cargados.
		 *
		 * @param {Object} state
		 * @param {boolean} value
		 */
		set_has_data(state, value) {
			state.has_data = !!value
		},
	},
	actions: {
		/**
		 * Pregunta a la API si el negocio tiene horarios. Un error se atrapa y no cambia nada: contra una API
		 * anterior (404) el dato sigue en «no se sabe» y no se muestra ningún aviso.
		 *
		 * @param {Object} context
		 * @returns {Promise}
		 */
		fetch_has_data({ commit }) {
			return axios.get('/api/business-hours', { skip_global_error_event: true })
				.then(function (response) {
					commit('set_has_data', response.data.hay_dato)
				})
				.catch(function () {})
		},
	},
}
