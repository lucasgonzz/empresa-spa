/**
 * Pedido de «Resetear Stock a 0» del listado de artículos.
 *
 * Funciones puras (sin Vue ni red) que arman el pedido según el origen: con «todos los filtrados» se mandan los
 * FILTROS (el back reaplica el filtro sobre todos los resultados, no sólo los descargados); con selección manual
 * se mandan los ids, como siempre.
 */

/** Texto del modal mientras el back cuenta los artículos del filtro. */
export const counting_text = 'Contando los artículos filtrados…'

/** Texto del modal en modo selección manual (el de siempre). */
export const selection_confirm_text = '¿Seguro que quiere resetear el stock a 0?'

/**
 * Formatea un número entero con punto como separador de miles (30000 -> "30.000").
 *
 * @param {number} total Número a formatear.
 * @returns {string}
 */
export function format_thousands(total) {
	return String(Number(total) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/**
 * Texto de confirmación con el total real de artículos filtrados.
 *
 * @param {number} total Total de artículos que coinciden con el filtro.
 * @returns {string}
 */
export function filtered_confirm_text(total) {
	return 'Se va a poner en 0 el stock de los ' + format_thousands(total)
		+ ' artículos filtrados (todos, no sólo los de la página). ¿Seguro?'
}

/**
 * Arma el pedido HTTP del reseteo según el origen.
 *
 * @param {boolean} use_filtered_source true = todos los filtrados; false = selección manual.
 * @param {Array} active_filters Filtros activos del listado (sólo para filtrados).
 * @param {Array} ids Ids de los artículos seleccionados (sólo para selección).
 * @returns {{method: string, url: string, body: Object}}
 */
export function build_reset_request(use_filtered_source, active_filters, ids) {
	if (use_filtered_source) {
		return {
			method: 'post',
			url: 'article/reset-stock/to-0/filtrados',
			body: { filters: active_filters },
		}
	}
	return {
		method: 'put',
		url: 'article/reset-stock/to-0',
		body: { articles_id: ids },
	}
}

/**
 * Decide si el reseteo manda los FILTROS al back (camino nuevo) o los IDS de lo que ve el usuario (camino de siempre).
 *
 * Con «filtrados» sólo se mandan filtros cuando la tabla está recortada ÚNICAMENTE por filtros de columna. Si el
 * store marcó `filtered_without_filter_form` (texto del buscador, sucursal de la barra o ningún filtro con valor),
 * el back reaplicaría un filtro más amplio que la tabla y pondría en cero artículos que el usuario no ve: ahí se
 * usan los ids de lo descargado, como antes.
 *
 * @param {boolean} use_filtered_source true = menú de «todos los filtrados»; false = selección manual.
 * @param {boolean} filtered_without_filter_form Flag del store del módulo article.
 * @returns {boolean} true = mandar filtros (contar + POST); false = mandar ids (PUT).
 */
export function should_send_filters(use_filtered_source, filtered_without_filter_form) {
	return !!use_filtered_source && !filtered_without_filter_form
}
