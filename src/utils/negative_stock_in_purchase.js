/**
 * Casilla «Sobrescribir stock de los negativos» de la tabla de artículos de una compra.
 *
 * Funciones puras (sin Vue ni red) para decidir en qué renglones se ofrece la casilla y para tildar de una vez
 * todos los renglones con stock negativo. La regla de fondo vive en empresa-api (NegativeStockReplacementHelper):
 * acá sólo se decide qué le mostramos a la persona.
 */

/**
 * Convierte un valor que puede llegar como texto de la API ("-2.00") en número. Lo no numérico vale 0.
 *
 * @param {*} value Valor a convertir.
 * @returns {number}
 */
function to_number(value) {
	let number = Number(value)
	return isNaN(number) ? 0 : number
}

/**
 * Stock del artículo en el ámbito que recibe la compra: si el artículo reparte por depósitos y la compra tiene
 * depósito, es el stock de ese depósito (0 si el artículo no está ahí); si no, el stock global.
 *
 * @param {Object} articulo Artículo del renglón (con `addresses` y `stock`).
 * @param {Object} compra Compra (con `address_id`).
 * @returns {number}
 */
export function stock_in_receiving_scope(articulo, compra) {
	let addresses = (articulo && articulo.addresses) || []
	if (addresses.length && compra && compra.address_id) {
		// Stock del depósito de la compra; queda en 0 si el artículo no figura en él.
		let scope_stock = 0
		addresses.forEach(address => {
			if (Number(address.id) === Number(compra.address_id)) {
				scope_stock = to_number(address.pivot && address.pivot.amount)
			}
		})
		return scope_stock
	}
	return to_number(articulo && articulo.stock)
}

/**
 * Indica si el renglón muestra la casilla: la compra actualiza stock, el artículo no usa lotes y su stock del
 * ámbito es negativo, o el renglón ya viene tildado (para poder destildar una compra ya recibida).
 *
 * @param {Object} articulo Artículo del renglón.
 * @param {Object} compra Compra.
 * @returns {boolean}
 */
export function shows_overwrite_checkbox(articulo, compra) {
	if (Number(compra && compra.update_stock) !== 1) {
		return false
	}
	if (Number(articulo && articulo.usa_lotes) === 1) {
		return false
	}
	let already_checked = Number(articulo && articulo.pivot && articulo.pivot.overwrite_negative_stock) === 1
	return stock_in_receiving_scope(articulo, compra) < 0 || already_checked
}

/**
 * Indica si el renglón es un negativo tildable (stock del ámbito < 0 y la casilla se ofrece).
 *
 * @param {Object} articulo Artículo del renglón.
 * @param {Object} compra Compra.
 * @returns {boolean}
 */
function is_negative_candidate(articulo, compra) {
	return shows_overwrite_checkbox(articulo, compra) && stock_in_receiving_scope(articulo, compra) < 0
}

/**
 * Indica si algún renglón es un negativo tildable (decide si se ofrece «Todos los negativos»).
 *
 * @param {Array} articulos Renglones de la tabla.
 * @param {Object} compra Compra.
 * @returns {boolean}
 */
export function has_negative_candidates(articulos, compra) {
	let found = false
	;(articulos || []).forEach(articulo => {
		if (is_negative_candidate(articulo, compra)) {
			found = true
		}
	})
	return found
}

/**
 * Tilda la casilla en todos los renglones con stock negativo. Los demás no se tocan.
 *
 * @param {Array} articulos Renglones de la tabla.
 * @param {Object} compra Compra.
 * @param {Function} set Asignador reactivo (this.$set).
 * @returns {number} Cuántos renglones marcó.
 */
export function mark_all_negatives(articulos, compra, set) {
	// Cantidad de renglones tildados en esta pasada.
	let marked = 0
	;(articulos || []).forEach(articulo => {
		if (is_negative_candidate(articulo, compra)) {
			if (!articulo.pivot) {
				set(articulo, 'pivot', {})
			}
			set(articulo.pivot, 'overwrite_negative_stock', 1)
			marked++
		}
	})
	return marked
}
