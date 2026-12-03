/**
 * Lógica pura de "Facturas de crédito MiPyME" (extensión `fce_mipyme`).
 *
 * Acá vive todo lo que no necesita Vue ni la red, para poder probarlo con `node --test`
 * (tests/facturas-de-credito.test.cjs):
 * - armado del cuerpo de `PUT api/fce-trackings/{id}` por acción,
 * - validación local de motivo vacío y fecha futura, con los mismos textos que la API,
 * - etiquetas y tonos de color de los estados y de las alertas.
 *
 * Contrato con empresa-api: tests/Feature/FceMipyme/FceMipymeTestCase.php.
 */

/** Acciones que acepta la API y los datos que cada una lleva en el cuerpo. */
const DATOS_POR_ACCION = {
	accept: ['date'],
	reject: ['date', 'reason'],
	reset_pending: [],
	transfer_to_agent: ['date', 'agent_name'],
	undo_transfer: [],
	mark_collected: ['date'],
	unmark_collected: [],
	notes: ['notes'],
}

/** Textos de error: son los mismos que devuelve la API. */
export const MENSAJE_SIN_MOTIVO = 'Escribí el motivo del rechazo'
export const MENSAJE_FECHA_FUTURA = 'La fecha no puede ser posterior a hoy'

/** Acciones que llevan fecha (y por lo tanto validan que no sea futura). */
const ACCIONES_CON_FECHA = ['accept', 'reject', 'transfer_to_agent', 'mark_collected']

/** Etiquetas del estado frente al comprador. */
const ETIQUETAS_DE_ACEPTACION = {
	pending: 'Pendiente de aceptación',
	accepted: 'Aceptada',
	rejected: 'Rechazada',
	tacit: 'Aceptada por vencimiento del plazo',
}

/** Etiquetas del estado de cobro. */
const ETIQUETAS_DE_COBRO = {
	collected: 'Cobrada',
	partial: 'Cobrada en parte',
	uncollected: 'Sin cobrar',
	no_account: 'Sin cuenta corriente',
}

/** Nombres de las cuatro alertas (las tarjetas del resumen). */
const ETIQUETAS_DE_ALERTA = {
	due_soon: 'Vencen en 7 días',
	overdue: 'Vencidas sin cobrar',
	acceptance_soon: 'Plazo de aceptación por cumplirse',
	rejected_without_credit_note: 'Rechazadas sin nota de crédito',
}

/** Tono de cada estado o alerta: danger (rojo tenue), warning (ámbar), success (verde) o neutral. */
const TONOS = {
	overdue: 'danger',
	rejected: 'danger',
	rejected_without_credit_note: 'danger',
	due_soon: 'warning',
	acceptance_soon: 'warning',
	partial: 'warning',
	collected: 'success',
	accepted: 'success',
	tacit: 'success',
}

/**
 * Texto de un valor sin espacios en los bordes ('' si no hay).
 *
 * @param {*} valor
 * @returns {String}
 */
function limpiar(valor) {
	if (valor === null || valor === undefined) {
		return ''
	}
	return String(valor).trim()
}

/**
 * Arma el cuerpo del PUT de una acción: solo lleva lo que esa acción usa y nada vacío.
 *
 * @param {String} accion accept | reject | reset_pending | transfer_to_agent | undo_transfer | mark_collected | unmark_collected | notes.
 * @param {Object} datos { date, reason, agent_name, notes } (puede traer restos de otras acciones).
 * @returns {Object} Cuerpo del pedido.
 * @throws {Error} Si la acción no existe.
 */
export function armar_payload_seguimiento(accion, datos) {
	if (!Object.prototype.hasOwnProperty.call(DATOS_POR_ACCION, accion)) {
		throw new Error('La acción "' + accion + '" no existe.')
	}
	let origen = datos || {}
	let payload = { action: accion }
	DATOS_POR_ACCION[accion].forEach(function(clave) {
		let valor = limpiar(origen[clave])
		if (valor !== '') {
			payload[clave] = valor
		}
	})
	return payload
}

/**
 * Valida en el navegador lo mismo que la API, para avisar antes de pedir.
 *
 * @param {String} accion
 * @param {Object} datos { date, reason }.
 * @param {String} hoy 'AAAA-MM-DD' de hoy.
 * @returns {String} '' si está bien; si no, el mensaje de la API.
 */
export function validar_accion(accion, datos, hoy) {
	let origen = datos || {}
	if (accion == 'reject' && limpiar(origen.reason) === '') {
		return MENSAJE_SIN_MOTIVO
	}
	let fecha = limpiar(origen.date)
	if (ACCIONES_CON_FECHA.indexOf(accion) != -1 && fecha !== '' && fecha > hoy) {
		return MENSAJE_FECHA_FUTURA
	}
	return ''
}

/**
 * @param {String} estado pending | accepted | rejected | tacit.
 * @returns {String} Etiqueta; un estado desconocido se devuelve tal cual y sin estado ''.
 */
export function etiqueta_de_aceptacion(estado) {
	if (estado === null || estado === undefined) {
		return ''
	}
	return ETIQUETAS_DE_ACEPTACION[estado] || String(estado)
}

/**
 * @param {String} estado collected | partial | uncollected | no_account.
 * @returns {String} Etiqueta; un estado desconocido se devuelve tal cual y sin estado ''.
 */
export function etiqueta_de_cobro(estado) {
	if (estado === null || estado === undefined) {
		return ''
	}
	return ETIQUETAS_DE_COBRO[estado] || String(estado)
}

/**
 * @param {String} alerta due_soon | overdue | acceptance_soon | rejected_without_credit_note.
 * @returns {String} Nombre de la alerta; una desconocida se devuelve tal cual.
 */
export function etiqueta_de_alerta(alerta) {
	if (alerta === null || alerta === undefined) {
		return ''
	}
	return ETIQUETAS_DE_ALERTA[alerta] || String(alerta)
}

/**
 * @param {String} estado Estado de aceptación, de cobro o alerta.
 * @returns {String} 'danger' | 'warning' | 'success' | 'neutral'.
 */
export function tono_de_estado(estado) {
	return TONOS[estado] || 'neutral'
}

/**
 * Las cuatro alertas en el orden de las tarjetas del resumen.
 *
 * @returns {Array} Claves de alerta.
 */
export function alertas_del_resumen() {
	return ['due_soon', 'overdue', 'acceptance_soon', 'rejected_without_credit_note']
}
