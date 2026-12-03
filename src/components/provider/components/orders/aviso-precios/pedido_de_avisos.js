/**
 * Armado del pedido del aviso de precio en compras (misión aviso-precio-compras).
 *
 * Funciones puras: toman lo que hay en pantalla (los renglones de la compra o las filas de la revisión de un
 * escaneo) y arman el cuerpo de `POST api/provider-order/price-warnings`. Sin map(): el estilo del repo prefiere
 * forEach y filter.
 */

/**
 * ¿El valor es un costo cargado? Null, undefined y texto vacío no cuentan.
 *
 * @param {*} costo Valor del costo tal como está en el formulario.
 * @returns {Boolean}
 */
function hay_costo(costo) {
	return costo !== null && costo !== undefined && costo !== ''
}

/**
 * Filas del pedido a partir de los artículos de la compra.
 *
 * @param {Array} articulos Artículos del formulario: [{id, pivot: {cost, cost_in_dollars}}].
 * @returns {Array} [{article_id, cost, cost_in_dollars, iva_id?}] sólo de los renglones con artículo y costo cargado.
 */
export function filas_de_compra(articulos) {
	const filas = []

	;(articulos || []).forEach(articulo => {
		const pivote = articulo && articulo.pivot ? articulo.pivot : {}

		if (!articulo || !articulo.id || !hay_costo(pivote.cost)) {
			return
		}

		const fila = {
			article_id: articulo.id,
			cost: pivote.cost,
			cost_in_dollars: Number(pivote.cost_in_dollars) ? 1 : 0,
		}

		// El IVA del renglón (el que usa la compra al guardar) manda sobre el del catálogo: sólo si lo tiene.
		if (pivote.iva_id) {
			fila.iva_id = pivote.iva_id
		}

		filas.push(fila)
	})

	return filas
}

/**
 * Filas del pedido a partir de la revisión de un escaneo de factura.
 *
 * @param {Array} articulos Filas de la revisión: [{incluir, article_id, costo_unitario}].
 * @returns {Array} [{article_id, cost, cost_in_dollars: 0}] sólo de las filas incluidas con artículo y costo.
 */
export function filas_de_escaneo(articulos) {
	const filas = []

	;(articulos || []).forEach(articulo => {
		if (!articulo || articulo.incluir === false || !articulo.article_id || !hay_costo(articulo.costo_unitario)) {
			return
		}

		const fila = {
			article_id: articulo.article_id,
			cost: articulo.costo_unitario,
			cost_in_dollars: 0,
		}

		// Alícuota de la factura para este renglón (null = la del catálogo): sólo si la tiene.
		if (articulo.iva_id) {
			fila.iva_id = articulo.iva_id
		}

		filas.push(fila)
	})

	return filas
}

/**
 * Cuerpo del pedido.
 *
 * @param {Object} compra La compra: {id, provider_id, precios_incluyen_iva, moneda_id}.
 * @param {Array} filas Filas de `filas_de_compra` o `filas_de_escaneo`.
 * @param {Boolean} tiene_extension Si el comercio tiene la extensión `aviso_precio_compras`.
 * @returns {Object|null} El cuerpo, o null si no hay que pedir nada (sin extensión, sin filas o sin proveedor).
 */
export function armar_pedido(compra, filas, tiene_extension) {
	if (!tiene_extension || !filas || !filas.length || !compra || !compra.provider_id) {
		return null
	}

	return {
		provider_order_id: compra.id || null,
		provider_id: compra.provider_id,
		precios_incluyen_iva: compra.precios_incluyen_iva ? 1 : 0,
		moneda_id: compra.moneda_id || 1,
		rows: filas,
	}
}
