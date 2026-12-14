/**
 * Cambiar o agregar SOLO el cliente de una venta ya cobrada (misión venta-cobrada-cambiar-cliente,
 * 10/12/2026).
 *
 * Origen: Ferre Total, venta N° 66040. El dueño quería agregarle un cliente que se había olvidado y la
 * venta ya había movido una caja, así que «Actualizar venta» no estaba disponible. El servidor ahora
 * tiene un camino acotado (PUT sale/{id}/client) que cambia únicamente client_id.
 *
 * ESTO ES UN ESPEJO LIVIANO, NO LA AUTORIDAD: decide si se muestra el botón. Los rechazos que sólo el
 * servidor conoce (remitos, plan de pago, canje de puntos, candado fiscal) llegan como 409 y se leen
 * en el modal con mensaje_de_error_de_cambio().
 *
 * Funciones puras (sin permisos ni store): las usa el mixin se_puede_actualizar.js y las prueba
 * tests/venta-cobrada-cambiar-cliente.test.cjs.
 */

/**
 * Indica si la venta cumple las condiciones de datos para cambiarle sólo el cliente.
 *
 * Condiciones: la venta existe, no está cerrada, no es consolidada (ni contenedora ni incluida en una),
 * no tiene ningún ticket AFIP (con CAE o sin él: un intento sin resolver puede ser una factura que
 * todavía no llegó), es de contado (sin cliente, o con cliente que omite la cuenta corriente) y tiene
 * al menos un método de pago cobrado.
 *
 * @param {Object|null} sale Venta del store ({ client_id, omitir_en_cuenta_corriente, is_cerrada,
 *        is_consolidacion_facturacion, consolidacion_facturacion_id, afip_tickets,
 *        current_acount_payment_methods }).
 * @returns {boolean}
 */
export function se_puede_cambiar_cliente_de_venta(sale) {

	if (!sale) {
		return false
	}

	// Una venta cerrada no se toca.
	if (sale.is_cerrada) {
		return false
	}

	// Consolidada: la contenedora o una venta que ya fue incluida en una consolidación.
	if (sale.is_consolidacion_facturacion || sale.consolidacion_facturacion_id) {
		return false
	}

	// Cualquier ticket AFIP bloquea, tenga o no CAE.
	if ((sale.afip_tickets || []).length) {
		return false
	}

	// A cuenta corriente (con cliente y sin omitir): el cliente se cambia desde «Actualizar venta».
	if (sale.client_id && !sale.omitir_en_cuenta_corriente) {
		return false
	}

	// Sin cobro registrado no hay venta cobrada de la que hablar.
	if (!(sale.current_acount_payment_methods || []).length) {
		return false
	}

	return true
}

/**
 * Texto para mostrar cuando el servidor rechaza el cambio de cliente.
 *
 * - Con `message` en la respuesta (409/422/404 de venta inexistente): ese texto, que ya está en
 *   castellano y explica el motivo.
 * - 404 sin `message`: la ruta no existe, es decir la SPA nueva hablando con una API que todavía no se
 *   actualizó.
 * - Cualquier otra cosa (sin respuesta, error de red): texto genérico.
 *
 * @param {Object|null} error Error de axios ({ response: { status, data: { message } } }).
 * @returns {string}
 */
export function mensaje_de_error_de_cambio(error) {

	let respuesta = error && error.response ? error.response : null

	if (respuesta && respuesta.data && respuesta.data.message) {
		return respuesta.data.message
	}

	if (respuesta && respuesta.status == 404) {
		return 'Esta acción necesita la actualización del sistema.'
	}

	return 'No se pudo cambiar el cliente.'
}
