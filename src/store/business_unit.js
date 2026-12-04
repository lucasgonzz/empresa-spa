import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Store de "Unidades de negocio" (extensión `multiempresa`, misión unidades-de-negocio, c1).
 *
 * Contrato (empresa-api, tests/Feature/UnidadesDeNegocio):
 * - GET    api/business-units            -> { models: [{ id, name, color, address_ids, caja_ids, afip_information_ids }],
 *                                           sin_unidad: { address_ids, caja_ids, afip_information_ids } }
 * - POST   api/business-units            -> 201 { model }   PUT/DELETE api/business-units/{id}
 * - GET    api/business-units/dashboard?desde&hasta -> { unidades, sin_unidad, consolidado }
 * - GET    api/business-units/opciones -> [{ id, name, color }] (cuentas por unidad, c3; sin permiso extra)
 * - GET    api/business-units/credit-account/{id}/saldos -> { unidades: [{ id, name, color, saldo }], sin_unidad, consolidado }
 * - Los errores de negocio llegan como 422 con `message` y se muestran tal cual.
 *
 * Todo con promesas (.then()/.catch()).
 */

/** Ruta de la API (relativa a la base de axios). */
const BASE_API = 'api/business-units'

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
		/* Unidades del dueño con sus ids de sucursales, cajas y puntos de venta. */
		unidades: [],
		/* Lo que no está en ninguna unidad. */
		sin_unidad: { address_ids: [], caja_ids: [], afip_information_ids: [] },
		/* Tablero del último período pedido (null = todavía no se pidió). */
		tablero: null,
		/* Unidades para los selectores de cobro, notas y saldo inicial (cuentas por unidad, c3). null = todavía no se pidieron. */
		opciones: null,
		/* Saldos por unidad de la cuenta corriente abierta (respuesta de la API; null = todavía no se pidieron). */
		saldos_de_cuenta: null,
		/* Unidad elegida en Tesorería: null = todas, 0 = sin unidad, otro = esa unidad. */
		unidad_tesoreria: null,
		/* Unidad elegida en las fichas de la cuenta corriente: null = todos los movimientos, 0 = sin unidad, otro = esa unidad. */
		unidad_filtro_cuenta: null,
	},
	mutations: {
		set_listado(state, datos) {
			state.unidades = datos.models || []
			state.sin_unidad = datos.sin_unidad || { address_ids: [], caja_ids: [], afip_information_ids: [] }
		},
		set_tablero(state, tablero) {
			state.tablero = tablero
		},
		set_opciones(state, opciones) {
			state.opciones = opciones
		},
		set_saldos_de_cuenta(state, saldos) {
			state.saldos_de_cuenta = saldos
		},
		set_unidad_tesoreria(state, unidad_id) {
			state.unidad_tesoreria = unidad_id
		},
		set_unidad_filtro_cuenta(state, unidad_id) {
			state.unidad_filtro_cuenta = unidad_id
		},
	},
	actions: {
		/**
		 * Trae las unidades del dueño (la primera lectura crea "Principal" en la API).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar({ commit }) {
			indicar_carga(commit, true, 'Cargando las unidades de negocio')
			return axios.get(BASE_API)
			.then(function(res) {
				indicar_carga(commit, false)
				commit('set_listado', res.data)
				return res.data
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				console.log(err)
				return null
			})
		},
		/**
		 * Alta o edición de una unidad. Rechaza con el error de axios (el 422 se lee con `mensaje_de_error`).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} unidad Cuerpo ya armado con `armar_payload_unidad`, más `id` si se edita.
		 * @returns {Promise}
		 */
		guardar({ dispatch, commit }, unidad) {
			indicar_carga(commit, true, 'Guardando la unidad de negocio')
			let pedido = unidad.id ? axios.put(BASE_API + '/' + unidad.id, unidad) : axios.post(BASE_API, unidad)
			return pedido
			.then(function(res) {
				indicar_carga(commit, false)
				return dispatch('recargar_recursos').then(function() {
					return res.data.model
				})
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				throw err
			})
		},
		/**
		 * Borra una unidad (sus recursos quedan sin unidad). Rechaza si es la única.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id
		 * @returns {Promise}
		 */
		borrar({ dispatch, commit }, id) {
			indicar_carga(commit, true, 'Borrando la unidad de negocio')
			return axios.delete(BASE_API + '/' + id)
			.then(function() {
				indicar_carga(commit, false)
				return dispatch('recargar_recursos')
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				throw err
			})
		},
		/**
		 * Vuelve a pedir las unidades Y las sucursales, cajas y puntos de venta: la API reasigna `business_unit_id` (y
		 * mueve las cajas y puntos de venta que acompañan a una sucursal), y Vender filtra con lo que hay en esos stores.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		recargar_recursos({ dispatch }) {
			dispatch('address/getModels', null, { root: true })
			dispatch('caja/getModels', null, { root: true })
			dispatch('afip_information/getModels', null, { root: true })
			return dispatch('cargar')
		},
		/**
		 * Trae las unidades para los selectores de los formularios de cobro. Una sola vez por sesión: si ya están, no vuelve a
		 * pedirlas. No pide permiso de lectura de unidades, así que sirve para cualquier empleado.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise} Resuelve con la lista de opciones (vacía si falla).
		 */
		cargar_opciones({ commit, state }) {
			if (state.opciones !== null) {
				return Promise.resolve(state.opciones)
			}
			return axios.get(BASE_API + '/opciones')
			.then(function(res) {
				commit('set_opciones', res.data)
				return res.data
			})
			.catch(function(err) {
				console.log(err)
				return []
			})
		},
		/**
		 * Pide el saldo de una cuenta corriente repartido por unidad.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} credit_account_id
		 * @returns {Promise} Resuelve con los saldos (null si falla).
		 */
		pedir_saldos_de_cuenta({ commit }, credit_account_id) {
			indicar_carga(commit, true, 'Calculando el saldo por unidad')
			return axios.get(BASE_API + '/credit-account/' + credit_account_id + '/saldos')
			.then(function(res) {
				indicar_carga(commit, false)
				commit('set_saldos_de_cuenta', res.data)
				return res.data
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				console.log(err)
				commit('set_saldos_de_cuenta', null)
				return null
			})
		},
		/**
		 * Pide el tablero consolidado de un período.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} periodo { desde, hasta } ('AAAA-MM-DD')
		 * @returns {Promise} Resuelve con el tablero; rechaza con el error de axios (422 con el texto).
		 */
		pedir_tablero({ commit }, periodo) {
			indicar_carga(commit, true, 'Armando el tablero')
			return axios.get(BASE_API + '/dashboard', { params: { desde: periodo.desde, hasta: periodo.hasta } })
			.then(function(res) {
				indicar_carga(commit, false)
				commit('set_tablero', res.data)
				return res.data
			})
			.catch(function(err) {
				indicar_carga(commit, false)
				throw err
			})
		},
	},
}
