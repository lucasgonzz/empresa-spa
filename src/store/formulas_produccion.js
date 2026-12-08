import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

import { normalizar_analisis, normalizar_formula, normalizar_orden } from '@/utils/formulas_produccion'

/**
 * Store de "Fórmulas y producción" (extensión `formulas_produccion`).
 *
 * No es un ABM genérico: la fórmula y la orden de producción tienen endpoints propios (vista
 * previa de costo, vista previa de orden, anular), así que guarda su estado a mano, como
 * `store/article_lot.js`.
 *
 * Contrato (empresa-api, tests/Feature/FormulasProduccion):
 * - GET api/formulas → { models } · GET api/formulas/{id} → { model, cost }
 * - POST api/formulas · PUT api/formulas/{id} → { model }
 * - POST api/formulas/preview-cost → { cost } (no escribe)
 * - POST api/formulas/{id}/use-cost → copia el costo por unidad al costo del artículo
 * - GET api/production-runs → { models } · GET api/production-runs/{id} → { model }
 * - POST api/production-runs/preview → vista previa (no escribe)
 * - POST api/production-runs → 201 (orden nueva) o 200 (mismo client_token) → { model }
 * - POST api/production-runs/{id}/cancel → anula la orden
 * - GET api/production-plans/pending-orders → { sales } (o { requires_extension, sales: [] })
 * - POST api/production-plans/analyze → análisis · POST api/production-plans → { models, warnings }
 *
 * Todas las acciones prenden y apagan el loading global (auth/setMessage + auth/setLoading) en el
 * `then` y en el `catch`, y devuelven la promesa: en un error la rechazan para que el componente
 * pueda mostrar el mensaje de la API (los 422 traen `message`).
 */

/**
 * Corre un pedido mostrando el estado de carga global y lo apaga siempre, salga bien o mal.
 *
 * @param {Object} commit `commit` del contexto de Vuex.
 * @param {String} mensaje Texto del indicador global de carga.
 * @param {Function} pedido Función que devuelve la promesa del pedido.
 * @returns {Promise} Resuelve con lo que devuelva el pedido; rechaza con el error original.
 */
function con_carga_global(commit, mensaje, pedido) {
	commit('auth/setMessage', mensaje, { root: true })
	commit('auth/setLoading', true, { root: true })
	return pedido()
	.then(function(resultado) {
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		return resultado
	})
	.catch(function(err) {
		console.log(err)
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		return Promise.reject(err)
	})
}

/**
 * Saca la lista de filas de una respuesta que puede ser un array o un paginador de Laravel.
 *
 * @param {Array|Object} contenido `res.data.models`.
 * @returns {Array}
 */
function filas_de(contenido) {
	if (Array.isArray(contenido)) {
		return contenido
	}
	return contenido && Array.isArray(contenido.data) ? contenido.data : []
}

export default {
	namespaced: true,
	state: {
		/* Fórmulas del negocio, ya normalizadas. */
		formulas: [],

		/* Órdenes de producción, ya normalizadas (la más nueva primero). */
		ordenes: [],

		/* Datos de paginación de las órdenes. */
		paginacion: {
			page: 1,
			per_page: 15,
			total: 0,
		},

		/* Si el listado de fórmulas ya se pidió al menos una vez (para el selector de la orden). */
		cargado_formulas: false,
	},
	mutations: {
		set_formulas(state, formulas) {
			state.formulas = formulas
			state.cargado_formulas = true
		},
		set_ordenes(state, ordenes) {
			state.ordenes = ordenes
		},
		set_paginacion(state, paginacion) {
			state.paginacion = paginacion
		},
	},
	actions: {
		/**
		 * Pide el listado de fórmulas.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_formulas({ commit }) {
			return con_carga_global(commit, 'Cargando fórmulas', function() {
				return axios.get('api/formulas')
			})
			.then(function(res) {
				let formulas = []
				filas_de(res.data.models).forEach(function(fila) {
					formulas.push(normalizar_formula(fila))
				})
				commit('set_formulas', formulas)
				return formulas
			})
		},

		/**
		 * Pide una fórmula con su costo teórico.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id Id de la fórmula (de la receta).
		 * @returns {Promise} Resuelve con { formula, cost }.
		 */
		cargar_formula({ commit }, id) {
			return con_carga_global(commit, 'Cargando la fórmula', function() {
				return axios.get('api/formulas/' + id)
			})
			.then(function(res) {
				return { formula: normalizar_formula(res.data.model), cost: res.data.cost || null, margin: res.data.margin || null }
			})
		},

		/**
		 * Calcula el costo de una fórmula sin guardarla.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo de la fórmula (`armar_payload_formula`).
		 * @returns {Promise} Resuelve con el `cost` de la API.
		 */
		calcular_costo({ commit }, payload) {
			return con_carga_global(commit, 'Calculando el costo', function() {
				return axios.post('api/formulas/preview-cost', payload)
			})
			.then(function(res) {
				return res.data.cost
			})
		},

		/**
		 * Guarda una fórmula nueva (sin `id`) o modifica una existente.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload { id (opcional), cuerpo }
		 * @returns {Promise} Resuelve con la fórmula guardada, normalizada.
		 */
		guardar_formula({ commit }, payload) {
			return con_carga_global(commit, 'Guardando la fórmula', function() {
				if (payload.id) {
					return axios.put('api/formulas/' + payload.id, payload.cuerpo)
				}
				return axios.post('api/formulas', payload.cuerpo)
			})
			.then(function(res) {
				return normalizar_formula(res.data.model)
			})
		},

		/**
		 * Copia el costo por unidad de la fórmula al costo del artículo producido.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id Id de la fórmula.
		 * @returns {Promise}
		 */
		usar_costo({ commit }, id) {
			return con_carga_global(commit, 'Actualizando el costo del artículo', function() {
				return axios.post('api/formulas/' + id + '/use-cost')
			})
		},

		/**
		 * Pide una página de órdenes de producción.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload { page } (opcional; por defecto la primera).
		 * @returns {Promise}
		 */
		cargar_ordenes({ commit }, payload) {
			let pagina = payload && payload.page ? payload.page : 1
			return con_carga_global(commit, 'Cargando órdenes de producción', function() {
				return axios.get('api/production-runs', { params: { page: pagina } })
			})
			.then(function(res) {
				let contenido = res.data.models
				let ordenes = []
				filas_de(contenido).forEach(function(fila) {
					ordenes.push(normalizar_orden(fila))
				})
				commit('set_ordenes', ordenes)
				commit('set_paginacion', {
					page: Array.isArray(contenido) ? 1 : (contenido.current_page || 1),
					per_page: Array.isArray(contenido) ? (ordenes.length || 15) : (contenido.per_page || 15),
					total: Array.isArray(contenido) ? ordenes.length : (contenido.total || 0),
				})
				return ordenes
			})
		},

		/**
		 * Pide una orden con sus insumos consumidos.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id Id de la orden.
		 * @returns {Promise} Resuelve con la orden normalizada.
		 */
		cargar_orden({ commit }, id) {
			return con_carga_global(commit, 'Cargando la orden', function() {
				return axios.get('api/production-runs/' + id)
			})
			.then(function(res) {
				return normalizar_orden(res.data.model)
			})
		},

		/**
		 * Vista previa de una orden: qué insumos y qué lotes va a usar, cuánto cuesta. No escribe.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo de la orden (`armar_payload_orden`).
		 * @returns {Promise} Resuelve con la respuesta cruda de la API.
		 */
		vista_previa_de_orden({ commit }, payload) {
			return con_carga_global(commit, 'Calculando qué se va a usar', function() {
				return axios.post('api/production-runs/preview', payload)
			})
			.then(function(res) {
				return res.data
			})
		},

		/**
		 * Confirma la orden: descuenta los insumos y da de alta el producto.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo de la orden (`armar_payload_orden`, con `client_token`).
		 * @returns {Promise} Resuelve con la orden creada, normalizada.
		 */
		confirmar_orden({ commit }, payload) {
			return con_carga_global(commit, 'Confirmando la producción', function() {
				return axios.post('api/production-runs', payload)
			})
			.then(function(res) {
				return normalizar_orden(res.data.model)
			})
		},

		/**
		 * Pide los pedidos (ventas por remitos) con algo pendiente de entregar.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise} Resuelve con { sales, requires_extension }.
		 */
		cargar_pedidos({ commit }) {
			return con_carga_global(commit, 'Cargando pedidos pendientes', function() {
				return axios.get('api/production-plans/pending-orders')
			})
			.then(function(res) {
				return { sales: res.data.sales || [], requires_extension: res.data.requires_extension || null }
			})
		},

		/**
		 * Analiza cuánto hay que producir para los pedidos elegidos (no escribe).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Array} sale_ids Ventas elegidas.
		 * @returns {Promise} Resuelve con el análisis normalizado.
		 */
		analizar_pedidos({ commit }, sale_ids) {
			return con_carga_global(commit, 'Calculando qué producir', function() {
				return axios.post('api/production-plans/analyze', { sale_ids: sale_ids })
			})
			.then(function(res) {
				return normalizar_analisis(res.data)
			})
		},

		/**
		 * Genera las órdenes planificadas de los pedidos elegidos.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo (`armar_payload_plan`, con `client_token`).
		 * @returns {Promise} Resuelve con { ordenes, avisos }.
		 */
		generar_ordenes_planificadas({ commit }, payload) {
			return con_carga_global(commit, 'Creando las órdenes planificadas', function() {
				return axios.post('api/production-plans', payload)
			})
			.then(function(res) {
				let ordenes = []
				;(res.data.models || []).forEach(function(fila) {
					ordenes.push(normalizar_orden(fila))
				})
				return { ordenes: ordenes, avisos: res.data.warnings || [] }
			})
		},

		/**
		 * Anula una orden: los insumos vuelven a los mismos lotes y el producto sale del stock.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} id Id de la orden.
		 * @returns {Promise}
		 */
		anular_orden({ commit }, id) {
			return con_carga_global(commit, 'Anulando la orden', function() {
				return axios.post('api/production-runs/' + id + '/cancel')
			})
		},
	},
}
