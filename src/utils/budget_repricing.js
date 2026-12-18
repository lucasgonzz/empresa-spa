/**
 * Reglas puras (sin Vue ni store) de la acción «Recalcular precios» de un presupuesto reabierto en
 * VENDER (misión soporte-t205-m62, ticket #205).
 *
 * Idea central: un renglón re-preciado pasa a ser exactamente lo que sería ese artículo agregado AHORA
 * en VENDER con la lista elegida (un objeto SIN `pivot`, armado desde la fila vigente del catálogo),
 * conservando lo que es del renglón: cantidad, variante, descuento, nombre y lista propios. Así lo
 * precia la rama de catálogo de getPriceVender (la misma de un artículo nuevo: precio, costo, moneda y
 * cotización salen igual) y el PUT del presupuesto lo manda plano, como a cualquier renglón nuevo.
 */

/**
 * Claves del renglón viejo que derivan del precio/costo guardado (o de su moneda y cotización) y que NO
 * deben viajar al renglón re-preciado: se recalculan igual que en un artículo nuevo. Es una lista NEGRA a
 * propósito (APRENDER_NO_PARCHEAR, "lista BLANCA"): lo que no está acá se conserva, así una clave nueva
 * del renglón no se pierde en silencio.
 *
 * @type {string[]}
 */
const DERIVED_KEYS = [
	'pivot',
	'cost',
	'costo_real',
	'price',
	'final_price',
	'final_price_blanco',
	'price_types',
	'price_type_monedas',
	'article_price_ranges',
	'price_vender',
	'price_vender_sin_recargos',
	'price_vender_sin_descuentos',
	'price_vender_original',
	'price_vender_description',
	'calculated_price_vender',
	'cotizacion_aplicada',
	'cotizacion_origen',
	'moneda_base_precio',
	'moneda_base_costo',
	'porcentaje_oferta_por_cantidad',
]

/**
 * Claves que son DEL RENGLÓN (no del catálogo): la fila vigente no las pisa.
 *
 * @type {string[]}
 */
const ROW_OWN_KEYS = [
	'amount',
	'discount',
	'name_vender_personalizado',
	'price_type_personalizado_id',
	'article_variant_id',
]

/**
 * Textos (en español, se muestran tal cual) de por qué un renglón conservó su precio.
 *
 * @type {Object<string, string>}
 */
const REASONS = {
	articulo_no_encontrado: 'El artículo ya no está en el catálogo: se conservó su precio.',
	variante_no_encontrada: 'La variante ya no existe: se conservó su precio.',
	combo: 'Los combos no se recalculan: se conservó su precio.',
	custom_price: 'Tiene un precio escrito a mano: se conservó.',
	multiple_prices: 'Tiene varios precios escritos a mano: se conservaron.',
	service: 'Sin precio de lista: se conserva.',
	promotion: 'Sin precio de lista: se conserva.',
	generic: 'No se pudo recalcular: se conservó su precio.',
}

/**
 * Indica si la acción está disponible: sólo editando un presupuesto sin confirmar. Es la misma regla que
 * deshabilita «Actualizar en VENDER» (BtnActualizarEnVender.vue) y excluye la edición de una venta guardada.
 *
 * @param {Object} context
 * @param {Object|null} context.budget Presupuesto abierto en VENDER (o null/undefined).
 * @param {boolean} context.editando_venta_previa true si se edita una venta ya guardada.
 * @returns {boolean}
 */
export function repricing_available({ budget, editando_venta_previa }) {
	if (!budget || editando_venta_previa) {
		return false
	}

	return Number(budget.budget_status_id) !== 2
}

/**
 * Clasifica un renglón del remito según cómo se re-precia.
 *
 * @param {Object} item Renglón del remito.
 * @returns {string} 'saved_article' | 'new_article' | 'custom_price' | 'multiple_prices' | 'combo' |
 *                   'service' | 'promotion'
 */
export function classify_row(item) {
	if (item.is_combo) {
		return 'combo'
	}

	if (item.is_promocion_vinoteca) {
		return 'promotion'
	}

	// Servicios y todo renglón que no es artículo: no tienen precio de lista.
	if (!item.is_article) {
		return 'service'
	}

	if (item.price_vender_personalizado) {
		return 'custom_price'
	}

	if (Array.isArray(item.varios_precios) && item.varios_precios.length) {
		return 'multiple_prices'
	}

	// Sin pivot es un artículo agregado durante la edición: ya se precia con la lista.
	return item.pivot ? 'saved_article' : 'new_article'
}

/**
 * Renglones que hay que pedir al catálogo: sólo los artículos guardados, en el orden del remito.
 *
 * @param {Object[]} items Renglones del remito.
 * @returns {Array<{article_id: number, article_variant_id: number}>}
 */
export function repricing_request_rows(items) {
	let request_rows = []

	items.forEach(item => {
		if (classify_row(item) == 'saved_article') {
			request_rows.push({
				article_id: item.id,
				article_variant_id: Number(item.article_variant_id || 0),
			})
		}
	})

	return request_rows
}

/**
 * Arma el renglón re-preciado: parte del viejo, le saca lo que deriva del precio guardado y le pone encima
 * la fila vigente del catálogo, sin pisar lo que es del renglón. No muta `old_item` ni su `pivot`.
 *
 * @param {Object} old_item Renglón guardado.
 * @param {Object} fresh_row Fila vigente (campo `articulo` de la respuesta de la API).
 * @returns {Object} Renglón nuevo, sin pivot.
 */
export function build_repriced_row(old_item, fresh_row) {
	// Copia superficial del renglón viejo: el original (y su pivot) quedan intactos.
	let new_item = Object.assign({}, old_item)

	DERIVED_KEYS.forEach(key => {
		delete new_item[key]
	})

	// Fila vigente: para una variante se combina con el artículo, como ArticleBarCode.vue.
	let fresh = fresh_row.is_variant && fresh_row.article
		? Object.assign({}, fresh_row.article, fresh_row)
		: Object.assign({}, fresh_row)

	ROW_OWN_KEYS.forEach(key => {
		delete fresh[key]
	})

	Object.assign(new_item, fresh)

	new_item.is_article = true

	// Variante coherente con la que tenía el renglón.
	let variant_id = Number(old_item.article_variant_id || 0)

	if (variant_id > 0) {
		new_item.is_variant = true
		new_item.variant_id = variant_id
		new_item.variant_description = fresh.variant_description || old_item.variant_description
	}

	return new_item
}

/**
 * Aplica la respuesta del catálogo a los renglones del remito.
 *
 * @param {Object[]} items Renglones actuales (no se modifica el arreglo ni los renglones).
 * @param {Object[]} response_rows Campo `renglones` de la API, una entrada por 'saved_article' y en el mismo
 *        orden que repricing_request_rows: {article_id, article_variant_id, articulo, motivo}.
 * @returns {{items: Object[], rows: Object[]}} `items` es un arreglo NUEVO (los renglones no re-preciados
 *          quedan como el mismo objeto); `rows` tiene una entrada por renglón: {index, name, amount, kind,
 *          status ('repriced'|'kept'|'review'), reason}.
 */
export function apply_repricing(items, response_rows) {
	let new_items = []
	let rows = []
	// Posición de la próxima entrada de la respuesta a consumir.
	let response_index = 0

	items.forEach((item, index) => {
		let kind = classify_row(item)
		let status = 'kept'
		let reason = ''
		let result_item = item

		if (kind == 'saved_article') {
			let response = response_rows[response_index]
			response_index++

			if (response && response.articulo && !response.motivo) {
				result_item = build_repriced_row(item, response.articulo)
				status = 'repriced'
			} else {
				status = 'review'
				reason = REASONS[response && response.motivo] || REASONS.generic
			}
		} else if (kind == 'new_article') {
			status = 'repriced'
		} else if (kind == 'service' || kind == 'promotion') {
			status = 'kept'
			reason = REASONS[kind]
		} else {
			// combo, custom_price, multiple_prices
			status = 'review'
			reason = REASONS[kind]
		}

		new_items.push(result_item)
		rows.push({
			index: index,
			name: item.name,
			// Nombre de la variante del renglón (vacío si no tiene), para distinguirla en la tabla del resultado.
			variant_description: item.variant_description || '',
			amount: item.amount,
			kind: kind,
			status: status,
			reason: reason,
		})
	})

	return { items: new_items, rows: rows }
}

/**
 * Arma lo que muestra el resultado: cada fila con su precio de antes y de ahora, los conteos y los totales.
 *
 * @param {Object[]} rows Filas de apply_repricing.
 * @param {Array} prices_before price_vender de cada renglón antes (por índice).
 * @param {Array} prices_after price_vender de cada renglón después (por índice).
 * @param {number} total_before Total de VENDER antes.
 * @param {number} total_after Total de VENDER después.
 * @returns {{rows: Object[], counts: {repriced: number, kept: number, review: number}, total_before: number, total_after: number}}
 */
export function summarize_repricing(rows, prices_before, prices_after, total_before, total_after) {
	let counts = { repriced: 0, kept: 0, review: 0, blocked: 0 }
	let summary_rows = []

	rows.forEach(row => {
		counts[row.status]++
		summary_rows.push(Object.assign({}, row, {
			precio_antes: prices_before[row.index],
			precio_ahora: prices_after[row.index],
		}))
	})

	return {
		rows: summary_rows,
		counts: counts,
		total_before: total_before,
		total_after: total_after,
	}
}
