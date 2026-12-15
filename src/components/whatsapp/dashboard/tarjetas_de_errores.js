/**
 * Armado de las tarjetas del grupo «Errores» del tablero de WhatsApp (misión errores-whatsapp-resumen).
 * Función pura (sin store ni Vue) para poder probarla sin navegador.
 */

// Ícono de Bootstrap Icons por tipo de error.
const ICONOS_POR_TIPO = {
	mensaje_no_guardado: 'bi-database-x',
	envio_fallido: 'bi-send-x-fill',
	entrega_fallida: 'bi-envelope-x-fill',
	agente_fallo: 'bi-robot',
	adjunto_no_descargado: 'bi-paperclip',
	conexion_webhook: 'bi-wifi-off',
}

// Ícono de los tipos que esta versión de la SPA todavía no conoce.
const ICONO_POR_DEFECTO = 'bi-exclamation-triangle-fill'

/**
 * Convierte el resumen de la API en las tarjetas del grupo «Errores».
 *
 * @param {Object|null} resumen `state.whatsapp_chat.resumen` (errores_disponible, errores_por_tipo).
 * @returns {Array} [] si la API no soporta errores; una tarjeta «Sin errores» si no hay pendientes;
 *          si hay, una tarjeta clicable por tipo con valor = sin_resolver.
 */
export function armar_tarjetas_de_errores(resumen) {
	if (!resumen || !resumen.errores_disponible) {
		return []
	}
	const tipos = Array.isArray(resumen.errores_por_tipo) ? resumen.errores_por_tipo : []
	if (!tipos.length) {
		return [{
			key: 'errores_sin_errores',
			etiqueta: 'Sin errores',
			icono: 'bi-check-circle-fill',
			valor: 0,
			sin_ver: 0,
			clase: 'whatsapp-dashboard__tarjeta--sin-errores',
			clicable: false,
		}]
	}
	const tarjetas = []
	tipos.forEach(tipo => {
		const sin_ver = Number(tipo.sin_ver) || 0
		tarjetas.push({
			key: 'error_' + tipo.type,
			type: tipo.type,
			etiqueta: tipo.label,
			icono: ICONOS_POR_TIPO[tipo.type] || ICONO_POR_DEFECTO,
			valor: Number(tipo.sin_resolver) || 0,
			sin_ver: sin_ver,
			clase: 'whatsapp-dashboard__tarjeta--error' + (sin_ver > 0 ? ' whatsapp-dashboard__tarjeta--error--sin-ver' : ''),
			clicable: true,
		})
	})
	return tarjetas
}
