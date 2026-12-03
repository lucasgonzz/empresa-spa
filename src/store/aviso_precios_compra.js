import axios from 'axios'
axios.defaults.withCredentials = true

/** Milisegundos que se espera sin nuevos pedidos antes de preguntarle al servidor. */
const ESPERA_EN_MS = 600

/* Temporizador del pedido que está esperando (compartido: hay un solo formulario de compra abierto). */
let temporizador = null

/* Número del último pedido enviado: sólo su respuesta se aplica. */
let secuencia = 0

/* Quienes esperan el próximo envío (cada `pedir` suma uno): se les avisa todos juntos al terminar. */
let esperando = []

/**
 * Aviso de precio en compras (misión aviso-precio-compras).
 *
 * Guarda, por artículo, lo que contestó `POST api/provider-order/price-warnings`: costo anterior, variación en
 * % y si supera el umbral. Es un pedido de FONDO mientras la persona escribe: espera 600 ms sin cambios
 * (junta los pedidos seguidos en uno), numera cada envío para que una respuesta vieja nunca pise a una nueva
 * y no usa el indicador global de carga (taparía el formulario en cada tecla). Un error nunca se propaga: el
 * aviso es informativo y jamás bloquea guardar la compra.
 */
export default {
	namespaced: true,
	state: {
		/* {article_id: fila de la respuesta}. */
		por_articulo: {},
		/* Porcentaje a partir del cual un renglón se resalta. */
		umbral: null,
		/* Si la compra consultada actualiza precios. */
		update_prices: null,
		/* Si la persona ve los costos (si no, los importes vienen vacíos). */
		can_see_cost: true,
	},
	mutations: {
		/**
		 * Reemplaza los avisos con la respuesta del servidor.
		 *
		 * @param {Object} state
		 * @param {Object} data Cuerpo de la respuesta: {umbral, update_prices, can_see_cost, rows}.
		 */
		set_respuesta(state, data) {
			const por_articulo = {}

			;((data && data.rows) || []).forEach(fila => {
				por_articulo[fila.article_id] = fila
			})

			state.por_articulo = por_articulo
			state.umbral = data ? data.umbral : null
			state.update_prices = data ? data.update_prices : null
			state.can_see_cost = data ? data.can_see_cost !== false : true
		},
	},
	actions: {
		/**
		 * Pide los avisos de la compra. La promesa siempre se resuelve (también la de un pedido que otro
		 * reemplazó), cuando termina el pedido que los juntó.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo de `armar_pedido`.
		 * @returns {Promise}
		 */
		pedir({ commit }, payload) {
			return new Promise(resolver => {
				esperando.push(resolver)

				clearTimeout(temporizador)

				temporizador = setTimeout(() => {
					const a_avisar = esperando
					esperando = []
					secuencia++
					const mi_numero = secuencia

					axios.post('/api/provider-order/price-warnings', payload)
					.then(res => {
						// Una respuesta vieja nunca pisa a una nueva.
						if (mi_numero === secuencia) {
							commit('set_respuesta', res.data)
						}
					})
					.catch(err => {
						console.warn('No se pudo pedir el aviso de precios de la compra', err)
					})
					.then(() => {
						a_avisar.forEach(avisar => avisar())
					})
				}, ESPERA_EN_MS)
			})
		},
	},
}
