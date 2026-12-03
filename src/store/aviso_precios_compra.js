import axios from 'axios'
axios.defaults.withCredentials = true

/** Milisegundos que se espera sin nuevos pedidos antes de preguntarle al servidor. */
const ESPERA_EN_MS = 600

/**
 * Estado vacío de un contexto.
 *
 * @returns {Object}
 */
function estado_vacio() {
	return {
		/* {article_id: fila de la respuesta}. */
		por_articulo: {},
		/* Porcentaje a partir del cual un renglón se resalta. */
		umbral: null,
		/* Si la compra consultada actualiza precios. */
		update_prices: null,
		/* Si la persona ve los costos (si no, los importes vienen vacíos). */
		can_see_cost: true,
	}
}

/**
 * Cada contexto (la compra que se está cargando y la revisión de un escaneo) tiene su propio temporizador,
 * su propia numeración de pedidos y su propia lista de quienes esperan: lo de uno nunca pisa ni cancela lo
 * del otro. El estado va en `state` (compra) y en `state.escaneo` (revisión del escaneo).
 */
const contextos = {
	compra: { temporizador: null, secuencia: 0, esperando: [], set: 'set_respuesta', limpiar: 'limpiar_compra' },
	escaneo: { temporizador: null, secuencia: 0, esperando: [], set: 'set_respuesta_escaneo', limpiar: 'limpiar_escaneo' },
}

/**
 * Pide los avisos de un contexto: espera 600 ms sin nuevos pedidos, junta los seguidos en uno y aplica sólo la
 * respuesta del último enviado. La promesa siempre se resuelve (también la de un pedido reemplazado).
 *
 * @param {Object} commit Función commit de Vuex.
 * @param {String} nombre 'compra' o 'escaneo'.
 * @param {Object} payload Cuerpo de `armar_pedido`.
 * @returns {Promise}
 */
function pedir_en(commit, nombre, payload) {
	const contexto = contextos[nombre]

	return new Promise(resolver => {
		contexto.esperando.push(resolver)

		clearTimeout(contexto.temporizador)

		contexto.temporizador = setTimeout(() => {
			const a_avisar = contexto.esperando
			contexto.esperando = []
			contexto.secuencia++
			const mi_numero = contexto.secuencia

			axios.post('/api/provider-order/price-warnings', payload)
			.then(res => {
				// Una respuesta vieja (o de un contexto ya limpiado) nunca pisa a una nueva.
				if (mi_numero === contexto.secuencia) {
					commit(contexto.set, res.data)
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
}

/**
 * Vacía un contexto: cancela el temporizador pendiente, descarta lo que viene en camino (subiendo la numeración),
 * libera a quienes esperaban y deja el estado en blanco.
 *
 * @param {Object} commit Función commit de Vuex.
 * @param {String} nombre 'compra' o 'escaneo'.
 * @returns {Promise}
 */
function limpiar_en(commit, nombre) {
	const contexto = contextos[nombre]

	clearTimeout(contexto.temporizador)
	contexto.temporizador = null
	contexto.secuencia++

	const a_avisar = contexto.esperando
	contexto.esperando = []
	a_avisar.forEach(avisar => avisar())

	commit(contexto.limpiar)

	return Promise.resolve()
}

/**
 * Copia en `destino` lo que contestó el servidor.
 *
 * @param {Object} destino Estado de un contexto.
 * @param {Object} data Cuerpo de la respuesta: {umbral, update_prices, can_see_cost, rows}.
 */
function aplicar_respuesta(destino, data) {
	const por_articulo = {}

	;((data && data.rows) || []).forEach(fila => {
		por_articulo[fila.article_id] = fila
	})

	destino.por_articulo = por_articulo
	destino.umbral = data ? data.umbral : null
	destino.update_prices = data ? data.update_prices : null
	destino.can_see_cost = data ? data.can_see_cost !== false : true
}

/**
 * Aviso de precio en compras (misión aviso-precio-compras).
 *
 * Guarda, por artículo, lo que contestó `POST api/provider-order/price-warnings`: costo anterior, variación en
 * % y si supera el umbral. Hay DOS estados independientes: el de la compra que se está cargando (`state`) y el
 * de la revisión de un escaneo (`state.escaneo`), para que cancelar un escaneo no deje sus números en la compra
 * ni al revés. Es un pedido de FONDO mientras la persona escribe: espera 600 ms, numera cada envío y no usa el
 * indicador global de carga (taparía el formulario en cada tecla). Un error nunca se propaga.
 */
export default {
	namespaced: true,
	state: Object.assign(estado_vacio(), { escaneo: estado_vacio() }),
	mutations: {
		/**
		 * Reemplaza los avisos de la compra con la respuesta del servidor.
		 *
		 * @param {Object} state
		 * @param {Object} data Cuerpo de la respuesta.
		 */
		set_respuesta(state, data) {
			aplicar_respuesta(state, data)
		},
		/**
		 * Reemplaza los avisos de la revisión del escaneo con la respuesta del servidor.
		 *
		 * @param {Object} state
		 * @param {Object} data Cuerpo de la respuesta.
		 */
		set_respuesta_escaneo(state, data) {
			aplicar_respuesta(state.escaneo, data)
		},
		/**
		 * Vacía los avisos de la compra.
		 *
		 * @param {Object} state
		 */
		limpiar_compra(state) {
			aplicar_respuesta(state, null)
		},
		/**
		 * Vacía los avisos de la revisión del escaneo.
		 *
		 * @param {Object} state
		 */
		limpiar_escaneo(state) {
			aplicar_respuesta(state.escaneo, null)
		},
	},
	actions: {
		/**
		 * Pide los avisos de la compra que se está cargando.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo de `armar_pedido`.
		 * @returns {Promise}
		 */
		pedir({ commit }, payload) {
			return pedir_en(commit, 'compra', payload)
		},
		/**
		 * Pide los avisos de la revisión de un escaneo.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload Cuerpo de `armar_pedido`.
		 * @returns {Promise}
		 */
		pedir_escaneo({ commit }, payload) {
			return pedir_en(commit, 'escaneo', payload)
		},
		/**
		 * Vacía el estado de la compra y cancela lo pendiente (cambió de compra o se quedó sin pedido).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		limpiar_compra({ commit }) {
			return limpiar_en(commit, 'compra')
		},
		/**
		 * Vacía el estado de la revisión del escaneo y cancela lo pendiente.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		limpiar_escaneo({ commit }) {
			return limpiar_en(commit, 'escaneo')
		},
	},
}
