import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

import Vue from 'vue'
import moment from 'moment'

/**
 * Store de la pantalla "Lotes y vencimientos" (extensión `lotes_vencimientos`).
 *
 * No es un ABM genérico: la API de lotes (`GET api/article-lots`) devuelve un paginador de Laravel
 * con filtros propios (estado de vencimiento, depósito, artículo, "con saldo"), así que el módulo
 * guarda su propio estado en vez de colgarse del factory `__base_store`.
 *
 * Contrato (empresa-api, tests/Feature/Lotes):
 * - GET api/article-lots?estado=vencidos|por_vencer_7|por_vencer_30|todos&con_saldo=1|0
 *   &article_id=&address_id=&page= → { models: paginador de Laravel, models.data = lotes }.
 * - Todo con .then()/.catch(), sin async/await.
 */

/** Formato de fecha que intercambian la SPA y la API. */
const FORMATO_FECHA = 'YYYY-MM-DD'

/** Los cuatro filtros de vencimiento, en el orden en que se muestran. */
export const ESTADOS_DE_VENCIMIENTO = [
	{ key: 'vencidos', texto: 'Vencidos' },
	{ key: 'por_vencer_7', texto: 'Vencen en 7 días' },
	{ key: 'por_vencer_30', texto: 'Vencen en 30 días' },
	{ key: 'todos', texto: 'Todos' },
]

/**
 * Cantidad de días que faltan para que venza un lote (negativo si ya venció).
 *
 * Si la API manda `dias_para_vencer` se usa tal cual (la fecha de "hoy" la decide el servidor, no
 * el reloj de la máquina); si no, se calcula contra el día de hoy del navegador.
 *
 * @param {Object} fila Lote tal como lo devuelve la API.
 * @returns {Number|null} Días, o null si el lote no tiene vencimiento.
 */
export function dias_para_vencer(fila) {
	if (fila && fila.dias_para_vencer !== undefined && fila.dias_para_vencer !== null && fila.dias_para_vencer !== '') {
		return Number(fila.dias_para_vencer)
	}
	if (!fila || !fila.expiration_date) {
		return null
	}
	/* Solo se compara la parte de la fecha: la API puede mandar 'YYYY-MM-DD' o un datetime ISO. */
	let vence = moment(String(fila.expiration_date).substring(0, 10), FORMATO_FECHA)
	let hoy = moment().startOf('day')
	return vence.diff(hoy, 'days')
}

/**
 * Estado visual de un lote según los días que le quedan.
 *
 * @param {Number|null} dias Resultado de `dias_para_vencer`.
 * @returns {String} 'vencido' | 'por_vencer' | 'vigente' | 'sin_vencimiento'
 */
export function estado_visual(dias) {
	if (dias === null || dias === undefined) {
		return 'sin_vencimiento'
	}
	if (dias < 0) {
		return 'vencido'
	}
	if (dias <= 30) {
		return 'por_vencer'
	}
	return 'vigente'
}

/**
 * Frase corta que dice cuánto falta (o cuánto pasó) del vencimiento.
 *
 * @param {Number|null} dias Resultado de `dias_para_vencer`.
 * @returns {String}
 */
export function texto_de_dias(dias) {
	if (dias === null || dias === undefined) {
		return 'Sin vencimiento'
	}
	if (dias < 0) {
		let pasados = Math.abs(dias)
		return pasados == 1 ? 'Venció ayer' : 'Venció hace ' + pasados + ' días'
	}
	if (dias == 0) {
		return 'Vence hoy'
	}
	if (dias == 1) {
		return 'Vence mañana'
	}
	return 'Vence en ' + dias + ' días'
}

/**
 * Pasa una fecha 'YYYY-MM-DD' (o datetime ISO) a 'DD/MM/YYYY'. Vacío si no hay fecha.
 *
 * @param {String|null} fecha
 * @returns {String}
 */
export function fecha_corta(fecha) {
	if (!fecha) {
		return ''
	}
	let momento = moment(String(fecha).substring(0, 10), FORMATO_FECHA)
	return momento.isValid() ? momento.format('DD/MM/YYYY') : ''
}

/**
 * Saldos por depósito de un lote, sin importar cómo los nombre la API.
 *
 * Acepta la relación como `article_lot_addresses`, `saldos` o `addresses`; cada saldo puede traer
 * el nombre del depósito en `address_name`, `street` o `address.street`. El saldo es `amount`.
 *
 * @param {Object} fila Lote tal como lo devuelve la API.
 * @returns {Array} [{ address_id, address_name, amount }]
 */
export function saldos_del_lote(fila) {
	let origen = []
	if (Array.isArray(fila.article_lot_addresses)) {
		origen = fila.article_lot_addresses
	} else if (Array.isArray(fila.saldos)) {
		origen = fila.saldos
	} else if (Array.isArray(fila.addresses)) {
		origen = fila.addresses
	}
	let saldos = []
	origen.forEach(function(saldo) {
		let nombre = saldo.address_name || saldo.street || (saldo.address && saldo.address.street) || ''
		let cantidad = saldo.amount
		if (cantidad === undefined && saldo.pivot) {
			cantidad = saldo.pivot.amount
		}
		saldos.push({
			address_id: saldo.address_id !== undefined ? saldo.address_id : saldo.id,
			address_name: nombre,
			amount: Number(cantidad || 0),
		})
	})
	return saldos
}

/**
 * Arma la fila que dibujan la tabla y el detalle a partir de un lote de la API.
 *
 * Toda la lectura de nombres de campo de la API vive acá: si el contrato cambia un nombre, se
 * corrige en este único lugar.
 *
 * @param {Object} fila Lote tal como lo devuelve la API.
 * @returns {Object} Lote listo para mostrar.
 */
export function normalizar_lote(fila) {
	let saldos = saldos_del_lote(fila)
	let total = fila.saldo_total !== undefined && fila.saldo_total !== null
		? Number(fila.saldo_total)
		: saldos.reduce(function(suma, saldo) { return suma + saldo.amount }, 0)
	let dias = dias_para_vencer(fila)
	let nombre_articulo = fila.article_name || (fila.article && fila.article.name) || ''
	return {
		id: fila.id,
		code: fila.code,
		article_id: fila.article_id || (fila.article && fila.article.id) || null,
		article_name: nombre_articulo,
		expiration_date: fila.expiration_date || null,
		notes: fila.notes || '',
		is_unidentified: Number(fila.is_unidentified) == 1,
		saldos: saldos,
		saldo_total: total,
		dias: dias,
		estado: estado_visual(dias),
	}
}

export default {
	namespaced: true,
	state: {
		/* Lotes de la página actual, ya normalizados. */
		models: [],

		/* Datos de paginación que devolvió la API. */
		paginacion: {
			page: 1,
			per_page: 15,
			total: 0,
		},

		/*
		 * Filtros vigentes. `con_saldo` va en 1 por defecto (los lotes agotados no se listan);
		 * `article_id` y `address_id` en 0 significan "todos".
		 */
		filtros: {
			estado: 'todos',
			con_saldo: 1,
			article_id: 0,
			article_name: '',
			address_id: 0,
		},

		/* Cantidad de lotes por cada estado (para los números de los botones de filtro). */
		conteos: {
			vencidos: null,
			por_vencer_7: null,
			por_vencer_30: null,
			todos: null,
		},

		loading: false,

		/* Número de la última carga pedida: una respuesta vieja que llega tarde se descarta. */
		secuencia_carga: 0,
	},
	mutations: {
		set_models(state, models) {
			state.models = models
		},
		set_paginacion(state, paginacion) {
			state.paginacion = paginacion
		},
		set_filtros(state, filtros) {
			state.filtros = Object.assign({}, state.filtros, filtros)
		},
		set_conteos(state, conteos) {
			state.conteos = Object.assign({}, state.conteos, conteos)
		},
		set_loading(state, loading) {
			state.loading = loading
		},
		incrementar_secuencia_carga(state) {
			state.secuencia_carga++
		},
	},
	actions: {
		/**
		 * Pide una página de lotes con los filtros vigentes.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload { page } (opcional; por defecto la primera).
		 * @returns {Promise}
		 */
		cargar({ state, commit }, payload) {
			let pagina = payload && payload.page ? payload.page : 1
			commit('set_loading', true)
			commit('incrementar_secuencia_carga')
			let secuencia = state.secuencia_carga
			commit('auth/setMessage', 'Cargando lotes', { root: true })
			commit('auth/setLoading', true, { root: true })

			return axios.get('api/article-lots', { params: parametros_de_consulta(state.filtros, state.filtros.estado, pagina) })
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				/* Llegó una carga más nueva mientras esta viajaba: lo que trae ya no vale. */
				if (secuencia != state.secuencia_carga) {
					return null
				}
				let paginador = res.data.models
				let filas = Array.isArray(paginador) ? paginador : (paginador.data || [])
				let lotes = []
				filas.forEach(function(fila) {
					lotes.push(normalizar_lote(fila))
				})
				commit('set_models', lotes)
				commit('set_paginacion', {
					page: Array.isArray(paginador) ? 1 : (paginador.current_page || 1),
					per_page: Array.isArray(paginador) ? (filas.length || 15) : (paginador.per_page || 15),
					total: Array.isArray(paginador) ? filas.length : (paginador.total || 0),
				})
				commit('set_loading', false)
				return lotes
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				if (secuencia == state.secuencia_carga) {
					commit('set_loading', false)
				}
				return null
			})
		},

		/**
		 * Cuenta cuántos lotes hay en cada estado de vencimiento, con los demás filtros vigentes
		 * (depósito, artículo, "con saldo"). Son cuatro pedidos livianos: solo importa el total.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_conteos({ state, commit }) {
			let pedidos = []
			ESTADOS_DE_VENCIMIENTO.forEach(function(estado) {
				pedidos.push(
					axios.get('api/article-lots', {
						params: Object.assign(parametros_de_consulta(state.filtros, estado.key, 1), { per_page: 1 }),
					})
					.then(function(res) {
						let paginador = res.data.models
						return { key: estado.key, total: Array.isArray(paginador) ? paginador.length : (paginador.total || 0) }
					})
					.catch(function(err) {
						console.log(err)
						return { key: estado.key, total: null }
					})
				)
			})
			return Promise.all(pedidos).then(function(resultados) {
				let conteos = {}
				resultados.forEach(function(resultado) {
					conteos[resultado.key] = resultado.total
				})
				commit('set_conteos', conteos)
				return conteos
			})
		},

		/**
		 * Recarga la lista (en su página actual) y los números de los filtros. Se usa después de
		 * una baja de lote, que cambia saldos y puede sacar el lote del listado.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		recargar({ state, dispatch }) {
			dispatch('cargar_conteos')
			return dispatch('cargar', { page: state.paginacion.page })
		},

		/**
		 * Deja la marca `usa_lotes` del artículo al día en los artículos que ya están en el store
		 * del Listado, para que el modal de stock vea el cambio sin recargar toda la página.
		 *
		 * @param {Object} contexto Contexto de Vuex (rootState).
		 * @param {Object} payload { article_id, usa_lotes }
		 */
		actualizar_usa_lotes_en_articulos({ rootState }, payload) {
			let articulos = rootState.article && rootState.article.models ? rootState.article.models : []
			articulos.forEach(function(articulo) {
				if (articulo.id == payload.article_id) {
					Vue.set(articulo, 'usa_lotes', payload.usa_lotes)
				}
			})
			let abierto = rootState.article ? rootState.article.model : null
			if (abierto && abierto.id == payload.article_id) {
				Vue.set(abierto, 'usa_lotes', payload.usa_lotes)
			}
		},
	},
}

/**
 * Arma los parámetros de consulta de `GET api/article-lots`.
 *
 * @param {Object} filtros Filtros vigentes del store.
 * @param {String} estado Estado de vencimiento a pedir (cada botón de filtro pide el suyo).
 * @param {Number} pagina Página pedida.
 * @returns {Object} Parámetros para axios.
 */
function parametros_de_consulta(filtros, estado, pagina) {
	let parametros = {
		estado: estado,
		con_saldo: filtros.con_saldo ? 1 : 0,
		page: pagina,
	}
	if (Number(filtros.article_id) > 0) {
		parametros.article_id = filtros.article_id
	}
	if (Number(filtros.address_id) > 0) {
		parametros.address_id = filtros.address_id
	}
	return parametros
}
