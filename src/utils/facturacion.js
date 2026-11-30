// Compatibilidad con formularios y ventas offline anteriores al contrato de ausencia explícita.
export function incoterms_opcional(valor) {
	return valor === 0 || valor === '0' || valor === '' || typeof valor === 'undefined' ? null : valor
}

export function mensaje_error_facturacion(error) {
	let respuesta = error && error.response
	if (respuesta && respuesta.status === 422 && respuesta.data && typeof respuesta.data.message === 'string') {
		return respuesta.data.message
	}
	return 'No se pudo confirmar la facturación. Revisá los comprobantes de la venta antes de volver a emitir para evitar duplicados.'
}

export function aviso_resultado_fiscal(datos) {
	let estado = datos && datos.estado
	if (!estado) {
		// Una API anterior sólo devuelve la venta. El último intento decide, incluso
		// si una porción anterior de esa venta ya tiene CAE.
		let venta = datos && datos.sale
		let tickets = venta && venta.afip_tickets ? venta.afip_tickets : []
		let ultimo = tickets.reduce((actual, ticket) => !actual || ticket.id > actual.id ? ticket : actual, null)
		estado = ultimo && ultimo.cae ? 'emitida' : (ultimo && ultimo.resultado === 'R' ? 'rechazada' : 'pendiente_verificacion')
	}
	// Falta el certificado de ARCA en este sistema: la API manda un texto propio y cierto
	// («No se envió nada a ARCA…»); se muestra tal cual en lugar del genérico de pendiente.
	if (estado === 'pendiente_verificacion' && datos && datos.motivo === 'sin_certificado' && typeof datos.message === 'string' && datos.message.trim()) {
		return datos.message
	}
	if (estado !== 'emitida' && estado !== 'rechazada') {
		return 'El comprobante está pendiente de verificación. Consultá el comprobante de la venta antes de volver a emitir; todavía no se confirmó su autorización.'
	}
	if (estado === 'rechazada') {
		return 'El comprobante fue rechazado. Revisá los errores del comprobante de la venta y corregí los datos antes de volver a emitir.'
	}
	return null
}

// Es una revisión local posterior al CAE: no convierte una autorización en rechazo ni invita a reemitir.
export function aviso_revision_fiscal(datos) {
	if (!datos || datos.saldo_facturado_en_revision !== true) {
		return null
	}
	return typeof datos.message === 'string' && datos.message.trim()
		? datos.message
		: 'El comprobante autorizado quedó guardado, pero el total facturado necesita revisión. No vuelvas a emitir: pedí a soporte revisar y reparar el acumulado.'
}
