import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Valores iniciales de la búsqueda avanzada de movimientos (sin ningún filtro).
 *
 * @returns {Object}
 */
function busqueda_avanzada_inicial() {
	return {
		// Sucursal (origen o destino del movimiento). null = todas.
		address_id: null,
		// Rango de fechas (AAAA-MM-DD), ambos extremos inclusivos.
		fecha_desde: '',
		fecha_hasta: '',
		// Cantidad del movimiento, con signo (las salidas son negativas).
		cantidad_min: '',
		cantidad_max: '',
		// Stock que quedó después del movimiento.
		stock_resultante_min: '',
		stock_resultante_max: '',
		// Sobre qué stock se mide el resultante: 'global' (del artículo) o 'deposito' (de la sucursal elegida).
		stock_resultante_en: 'global',
	}
}

/**
 * ¿El valor del filtro cuenta como cargado? El 0 numérico sí cuenta; '', null y undefined no.
 *
 * @param {*} valor
 * @returns {Boolean}
 */
function tiene_valor(valor) {
	return valor !== '' && valor !== null && valor !== undefined
}

/**
 * Arma los parámetros de la consulta con sólo los filtros que tienen valor.
 * `stock_resultante_en` se manda únicamente si hay algún límite de resultante, y sólo como
 * 'deposito' si además hay sucursal elegida (sin sucursal, el resultante es el global).
 *
 * @param {Object} busqueda Estado `busqueda_avanzada` del store.
 * @returns {Object} Parámetros para axios (vacío si no hay filtros).
 */
export function armar_parametros_busqueda(busqueda) {
	let params = {}
	const campos = ['address_id', 'fecha_desde', 'fecha_hasta', 'cantidad_min', 'cantidad_max', 'stock_resultante_min', 'stock_resultante_max']

	campos.forEach(campo => {
		if (tiene_valor(busqueda[campo])) {
			params[campo] = busqueda[campo]
		}
	})

	// Sólo tiene sentido indicar sobre qué stock se mide si hay algún límite de resultante.
	if (tiene_valor(busqueda.stock_resultante_min) || tiene_valor(busqueda.stock_resultante_max)) {
		let en_deposito = busqueda.stock_resultante_en === 'deposito' && tiene_valor(busqueda.address_id)
		params.stock_resultante_en = en_deposito ? 'deposito' : 'global'
	}

	return params
}

/**
 * Cantidad de filtros avanzados activos (para el contador del botón "Búsqueda avanzada").
 * `stock_resultante_en` no cuenta: sólo modifica a los límites de resultante.
 *
 * @param {Object} busqueda Estado `busqueda_avanzada` del store.
 * @returns {Number}
 */
export function cantidad_de_filtros_activos(busqueda) {
	let cantidad = 0
	const campos = ['address_id', 'fecha_desde', 'fecha_hasta', 'cantidad_min', 'cantidad_max', 'stock_resultante_min', 'stock_resultante_max']

	campos.forEach(campo => {
		if (tiene_valor(busqueda[campo])) {
			cantidad++
		}
	})

	return cantidad
}

export default {
	namespaced: true,
	state: {
		models: [],
		ultimos_movimientos: 10,
		concepto_id: 0,
		loading: false,
		// Panel de búsqueda avanzada (sucursal, fechas, cantidad, stock resultante).
		busqueda_avanzada_visible: false,
		busqueda_avanzada: busqueda_avanzada_inicial(),
	},
	getters: {
		/**
		 * Cantidad de filtros avanzados activos.
		 */
		filtros_avanzados_activos(state) {
			return cantidad_de_filtros_activos(state.busqueda_avanzada)
		},
	},
	mutations: {
		setModels(state, value) {
			state.models = value 
		},
		setLoading(state, value) {
			state.loading = value 
		},
		set_ultimos_movimientos(state, value) {
			state.ultimos_movimientos = value 
		},
		set_concepto_id(state, value) {
			state.concepto_id = value 
		},
		/**
		 * Muestra u oculta el panel de búsqueda avanzada.
		 */
		set_busqueda_avanzada_visible(state, value) {
			state.busqueda_avanzada_visible = value
		},
		/**
		 * Cambia un filtro avanzado. Si se vacía la sucursal, el resultante vuelve a medirse en el stock global.
		 *
		 * @param {Object} payload {campo, valor}
		 */
		set_filtro_avanzado(state, payload) {
			state.busqueda_avanzada[payload.campo] = payload.valor
			if (payload.campo === 'address_id' && !tiene_valor(payload.valor)) {
				state.busqueda_avanzada.stock_resultante_en = 'global'
			}
		},
		/**
		 * Vuelve todos los filtros avanzados a su valor inicial (no toca "últimos N" ni el concepto).
		 */
		limpiar_busqueda_avanzada(state) {
			state.busqueda_avanzada = busqueda_avanzada_inicial()
		},
	},
	actions: {
		getModels({state, commit}, article) {
			commit('setLoading', true)
			return axios.get('api/stock-movement/'+article.id+'/'+state.ultimos_movimientos+'/'+state.concepto_id, {
				params: armar_parametros_busqueda(state.busqueda_avanzada),
			})
			.then(res => {
				commit('setLoading', false)
				commit('setModels', res.data.models) 
			})
			.catch(err => {
				commit('setLoading', false)
			})
		}
	}
}
