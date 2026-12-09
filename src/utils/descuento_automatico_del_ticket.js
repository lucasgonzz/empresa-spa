/**
 * Descuento automático por medio de pago, sólo para la línea informativa del ticket (t221).
 *
 * Utilidad pura (sin imports): el importe sale SIEMPRE de lo guardado en la venta, nunca de la
 * configuración actual de descuentos. No toca el total ni el corrido del pie: sólo arma datos y texto.
 * La misma regla vive en PHP (DescuentoAutomaticoDelTicketHelper), con los mismos números.
 */

/**
 * Convierte un valor crudo de la API (número, string decimal de Laravel, null) a número.
 *
 * @param {*} valor Valor crudo.
 * @returns {number|null} null si no hay valor o no es numérico.
 */
function numero_o_null(valor) {
	if (valor === null || typeof valor === 'undefined' || valor === '') {
		return null
	}
	const numero = Number(valor)
	return isNaN(numero) ? null : numero
}

/**
 * Redondea a dos decimales.
 *
 * @param {number} valor Número a redondear.
 * @returns {number}
 */
function redondear_a_centavos(valor) {
	return Math.round((valor + Number.EPSILON) * 100) / 100
}

/**
 * Calcula los renglones de descuento automático de una venta (regla §2.1 del plan).
 *
 * Por cada fila del pivot de medios de pago, la primera regla que aplique:
 * - R1: `auto_discount_amount` > 0 (conservado al vender un pago mixto).
 * - R2: `discount_amount` > 0 (legado).
 * - R3: medio único, sin importe guardado y 0 < `discount_percentage` < 100: el importe se calcula con el
 *   `sub_total` de la venta; si hay descuentos/recargos aplicados directo a los renglones, o no hay
 *   sub_total, se informa el porcentaje sin importe.
 *
 * @param {object} sale Venta con `current_acount_payment_methods` (y su `pivot`).
 * @returns {Array<{medio: string, porcentaje: number|null, importe: number|null}>} Vacío si no hay descuento.
 */
export function renglones_descuento_automatico(sale) {
	const renglones = []
	if (!sale || !Array.isArray(sale.current_acount_payment_methods)) {
		return renglones
	}
	const filas = sale.current_acount_payment_methods.filter(function (medio) {
		return medio && medio.pivot
	})

	filas.forEach(function (medio) {
		const pivot = medio.pivot
		const nombre = medio.name ? String(medio.name) : ''

		// R1: descuento conservado al vender (pago mixto).
		const auto_importe = numero_o_null(pivot.auto_discount_amount)
		if (auto_importe !== null && auto_importe > 0) {
			const auto_porcentaje = numero_o_null(pivot.auto_discount_percentage)
			renglones.push({
				medio: nombre,
				porcentaje: auto_porcentaje !== null && auto_porcentaje > 0 ? auto_porcentaje : null,
				importe: auto_importe,
			})
			return
		}

		// R2: legado, el pivot ya guarda el importe.
		const importe_legado = numero_o_null(pivot.discount_amount)
		if (importe_legado !== null && importe_legado > 0) {
			const porcentaje_legado = numero_o_null(pivot.discount_percentage)
			renglones.push({
				medio: nombre,
				porcentaje: porcentaje_legado !== null && porcentaje_legado > 0 ? porcentaje_legado : null,
				importe: importe_legado,
			})
			return
		}

		// R3: medio único con porcentaje guardado y sin importe.
		// Un discount_amount en 0 cuenta como ausente (igual que en PHP).
		if (filas.length !== 1 || (importe_legado !== null && importe_legado !== 0)) {
			return
		}
		const porcentaje = numero_o_null(pivot.discount_percentage)
		if (porcentaje === null || porcentaje <= 0 || porcentaje >= 100) {
			return
		}
		const sub_total = numero_o_null(sale.sub_total)
		const descuentos = Array.isArray(sale.discounts) ? sale.discounts : []
		const recargos = Array.isArray(sale.surchages) ? sale.surchages : []
		const factores_directos = (Number(sale.aplicar_descuentos_directo_a_items) && descuentos.length > 0)
			|| (Number(sale.aplicar_recargos_directo_a_items) && recargos.length > 0)
		let importe = null
		if (sub_total !== null && sub_total > 0 && !factores_directos) {
			importe = redondear_a_centavos(sub_total * porcentaje / (100 - porcentaje))
		}
		renglones.push({ medio: nombre, porcentaje: porcentaje, importe: importe })
	})

	return renglones
}

/**
 * Arma el texto de una línea informativa (regla §2.2 del plan).
 *
 * @param {{medio: string, porcentaje: number|null, importe: number|null}} renglon Renglón calculado.
 * @param {function} formatear_precio Formateador de precio del ticket (recibe el importe).
 * @param {function} formatear_porcentaje Formateador de porcentaje (5 -> "5", 2.5 -> "2,5").
 * @returns {string} Ej.: "Incluye descuento por pago en Efectivo (5%): $5,00".
 */
export function texto_descuento_automatico(renglon, formatear_precio, formatear_porcentaje) {
	let texto = 'Incluye descuento por pago en ' + renglon.medio
	if (renglon.porcentaje !== null) {
		texto += ' (' + formatear_porcentaje(renglon.porcentaje) + '%)'
	}
	if (renglon.importe !== null) {
		texto += ': ' + formatear_precio(renglon.importe)
	}
	return texto
}
