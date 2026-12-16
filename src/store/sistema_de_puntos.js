import axios from 'axios'
import __base_store from '@/store/__base_store'

const sistema_de_puntos = __base_store({
	state: {
		model_name: 'sistema_de_puntos',
		filtrado_por_medio_de_pago_disponible: false,
	},
	mutations: {
		setFiltradoPorMedioDePagoDisponible(state, disponible) {
			state.filtrado_por_medio_de_pago_disponible = disponible === true
		},
	},
	actions: {
		_getModels({commit, state}) {
			const token = state.descarga_de_models_token
			commit('setLoading', true)
			return axios.get('/api/sistema-de-puntos')
			.then(({data}) => {
				if (token === state.descarga_de_models_token) {
					// La señal también llega si el comercio todavía no creó ningún programa.
					commit('setFiltradoPorMedioDePagoDisponible', data.filtrado_por_medio_de_pago_disponible)
					commit('setModels', data.models)
				}
			})
			.catch(error => console.log(error))
			.finally(() => {
				if (token === state.descarga_de_models_token) {
					commit('setLoading', false)
				}
			})
		},
	},
})

// El ABM abre por la búsqueda paginada genérica, que no pasa por el índice del programa.
const listar_por_defecto = sistema_de_puntos.actions.runListadoPorDefecto
sistema_de_puntos.actions.runListadoPorDefecto = (contexto, payload) => {
	const listado = listar_por_defecto(contexto, payload)
	const capacidad = axios.get('/api/sistema-de-puntos')
	.then(({ data }) => contexto.commit('setFiltradoPorMedioDePagoDisponible', data.filtrado_por_medio_de_pago_disponible))
	.catch(error => console.log(error))
	return Promise.all([listado, capacidad]).then(([resultado]) => resultado)
}

export default sistema_de_puntos
