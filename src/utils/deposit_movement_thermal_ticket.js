// Ticket #249 (misión soporte-t249-m80): botón «Imprimir ticket» en los movimientos de depósito guardados.
//
// Funciones puras (sin imports, sin acceso a la interfaz) para decidir si se muestra el botón, validar el
// ancho del rollo del puesto, preparar el envío a la impresora y traducir los errores. El ticket en sí
// (ESC/POS, sin precios) lo arma la API en GET deposit-movement/{id}/thermal-ticket.

/** Ancho mínimo de rollo (mm) que acepta la API para el ticket de movimientos. */
export const MIN_WIDTH_MM = 40

/** Ancho máximo de rollo (mm) que acepta la API para el ticket de movimientos. */
export const MAX_WIDTH_MM = 120

/** Mensaje cuando el puesto no tiene ninguna impresora de tickets elegida. */
export const NO_PRINTER_MESSAGE = 'No hay ninguna impresora de tickets configurada en este puesto. Configurala desde el menú Imprimir de una venta (engranaje) y volvé a intentar.'

/** Mensaje cuando la API responde 403 sin texto (opción apagada en el negocio). */
const MESSAGE_FORBIDDEN = 'La impresión de tickets de movimientos de depósito no está activada en este negocio.'

/** Mensaje cuando la API responde 404 sin texto. */
const MESSAGE_NOT_FOUND = 'No se encontró el movimiento de depósito.'

/** Mensaje cuando no hubo respuesta del servidor (red caída, timeout). */
const MESSAGE_NETWORK = 'No se pudo conectar con el sistema para armar el ticket. Revisá la conexión y volvé a intentar.'

/**
 * Cantidad de caracteres por renglón de un rollo (misma fórmula que el Ticket 2.0 y que la API:
 * 80 mm = 48 caracteres).
 *
 * @param {number} width_mm Ancho del rollo en milímetros.
 * @returns {number}
 */
export function chars_per_line(width_mm) {
	return Math.floor((Number(width_mm) * 48) / 80)
}

/**
 * Valida que el ancho configurado en el puesto sea de un rollo de ticket.
 *
 * @param {number|string} width_mm Ancho del puesto en milímetros.
 * @returns {{valid: boolean, message: string}} message vacío si es válido; si no, el mismo texto que el 422 de la API.
 */
export function validate_width(width_mm) {
	let numero = Number(width_mm)
	let valid = typeof width_mm !== 'boolean' && width_mm !== '' && width_mm !== null && isFinite(numero)
		&& numero >= MIN_WIDTH_MM && numero <= MAX_WIDTH_MM

	if (valid) {
		return { valid: true, message: '' }
	}

	return {
		valid: false,
		message: 'El ancho configurado en este puesto (' + width_mm + ' mm) no corresponde a un rollo de ticket. '
			+ 'Configurá un rollo de entre 40 y 120 mm (por ejemplo 55, 58 u 80 mm) en la impresora del puesto.',
	}
}

/**
 * Decide si se dibuja el botón «Imprimir ticket».
 *
 * Sólo con un movimiento ya guardado (con id), que no sea una transferencia entre unidades de negocio y con
 * la opción del dueño encendida (1, true o "1", como hace el ticket de venta).
 *
 * @param {Object|null} model Movimiento de depósito del modal.
 * @param {Object|null} owner Dueño del negocio (trae la opción).
 * @returns {boolean}
 */
export function show_thermal_ticket_button(model, owner) {
	if (!model || !model.id || model.transfer_status || !owner) {
		return false
	}

	return owner.deposit_movement_thermal_ticket === true || Number(owner.deposit_movement_thermal_ticket) === 1
}

/**
 * Pasa el payload en base64 de la API a la lista de partes que espera el mixin de impresión
 * (`content`). Cada carácter queda en el rango 0-255, así que `contenido_a_base64` del mixin de venta
 * reenvía exactamente los mismos bytes.
 *
 * @param {string} payload_base64
 * @returns {Array<string>} Un solo elemento: los bytes como cadena binaria.
 */
export function payload_to_content(payload_base64) {
	return [atob(payload_base64)]
}

/**
 * Arma cómo se envía el ticket según el destino elegido en el puesto.
 *
 * @param {Object|null} destination {origen: 'agente'|'qz', print_agent_id, nombre}
 * @param {string} payload_base64 Ticket ya armado (no se usa para decidir el canal).
 * @returns {Object|null} Datos del canal, o null si no hay impresora.
 */
export function build_dispatch(destination, payload_base64) {
	if (!destination) {
		return null
	}

	if (destination.origen === 'agente') {
		return {
			channel: 'agente',
			print_agent_id: destination.print_agent_id,
			printer_name: destination.nombre,
		}
	}

	return {
		channel: 'qz',
		printer_name: destination.nombre,
		config: {
			encoding: 'ISO-8859-1',
			copies: 1,
			forceRaw: true,
		},
	}
}

/**
 * Texto comprensible para un error del pedido del ticket.
 *
 * @param {Object} error Error de axios.
 * @returns {string}
 */
export function error_message(error) {
	let response = error && error.response

	if (!response) {
		return MESSAGE_NETWORK
	}

	if (response.data && response.data.message) {
		return response.data.message
	}

	if (response.status === 403) {
		return MESSAGE_FORBIDDEN
	}

	if (response.status === 404) {
		return MESSAGE_NOT_FOUND
	}

	return 'No se pudo armar el ticket del movimiento. Volvé a intentar en unos minutos.'
}
