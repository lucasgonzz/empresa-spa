// Reglas puras de "Facturas de crédito MiPyME" (misión fce-mipyme, CA18):
// src/utils/facturas_de_credito.js — cuerpo del PUT api/fce-trackings/{id} por acción, validación local
// de motivo vacío y fecha futura (con los mismos textos que la API) y etiquetas / tonos de los estados.
//
// Contrato con empresa-api: tests/Feature/FceMipyme/FceMipymeTestCase.php (en el worktree
// empresa-api-fce-mipyme). Textos exactos: PLAN.md §6 (CA11 y CA18).
//
// Ejecutar con: node --test tests/facturas-de-credito.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/facturas_de_credito.js')
}

// --- Cuerpo del PUT por acción ----------------------------------------------------------------

test('armar_payload_seguimiento: aceptar manda la acción y la fecha elegida', () => {
	assert.deepEqual(
		util().armar_payload_seguimiento('accept', { date: '2026-11-25' }),
		{ action: 'accept', date: '2026-11-25' }
	)
})

test('armar_payload_seguimiento: sin fecha no manda la clave (la API usa hoy)', () => {
	const payload = util().armar_payload_seguimiento('accept', { date: '' })
	assert.deepEqual(payload, { action: 'accept' })
	assert.equal('date' in payload, false)
})

test('armar_payload_seguimiento: rechazar manda fecha y motivo sin espacios sobrantes', () => {
	assert.deepEqual(
		util().armar_payload_seguimiento('reject', { date: '2026-11-26', reason: '  Mercadería con faltantes  ' }),
		{ action: 'reject', date: '2026-11-26', reason: 'Mercadería con faltantes' }
	)
})

test('armar_payload_seguimiento: transmitida al agente manda fecha y nombre; sin nombre no viaja la clave', () => {
	assert.deepEqual(
		util().armar_payload_seguimiento('transfer_to_agent', { date: '2026-11-28', agent_name: ' Caja de Valores ' }),
		{ action: 'transfer_to_agent', date: '2026-11-28', agent_name: 'Caja de Valores' }
	)
	const sin_nombre = util().armar_payload_seguimiento('transfer_to_agent', { date: '2026-11-28', agent_name: '   ' })
	assert.equal('agent_name' in sin_nombre, false)
})

test('armar_payload_seguimiento: las acciones sin datos viajan sólo con la acción', () => {
	const acciones = ['reset_pending', 'undo_transfer', 'unmark_collected']
	acciones.forEach(accion => {
		// Aunque el modal tenga restos cargados, estas acciones no llevan nada más.
		assert.deepEqual(
			util().armar_payload_seguimiento(accion, { date: '2026-11-01', reason: 'x', agent_name: 'y', notes: 'z' }),
			{ action: accion }
		)
	})
})

test('armar_payload_seguimiento: marcar cobrada manda la fecha y las notas mandan sólo el texto', () => {
	assert.deepEqual(
		util().armar_payload_seguimiento('mark_collected', { date: '2026-12-02' }),
		{ action: 'mark_collected', date: '2026-12-02' }
	)
	assert.deepEqual(
		util().armar_payload_seguimiento('notes', { notes: ' Llamar el lunes ', date: '2026-12-02' }),
		{ action: 'notes', notes: 'Llamar el lunes' }
	)
})

test('armar_payload_seguimiento: una acción desconocida se rechaza en vez de mandar un pedido inválido', () => {
	assert.throws(() => util().armar_payload_seguimiento('borrar_todo', {}), /acci/i)
})

// --- Validación local con los textos de la API --------------------------------------------------

test('validar_accion: rechazar sin motivo (vacío o sólo espacios) da el texto de la API', () => {
	assert.equal(util().validar_accion('reject', { date: '2026-12-01', reason: '' }, '2026-12-03'), 'Escribí el motivo del rechazo')
	assert.equal(util().validar_accion('reject', { date: '2026-12-01', reason: '   ' }, '2026-12-03'), 'Escribí el motivo del rechazo')
	assert.equal(util().validar_accion('reject', { date: '2026-12-01' }, '2026-12-03'), 'Escribí el motivo del rechazo')
})

test('validar_accion: una fecha posterior a hoy da el texto de la API en toda acción con fecha', () => {
	const acciones = [
		['accept', { date: '2026-12-10' }],
		['reject', { date: '2026-12-10', reason: 'Faltantes' }],
		['transfer_to_agent', { date: '2026-12-10' }],
		['mark_collected', { date: '2026-12-10' }],
	]
	acciones.forEach(par => {
		assert.equal(util().validar_accion(par[0], par[1], '2026-12-03'), 'La fecha no puede ser posterior a hoy', par[0])
	})
})

test('validar_accion: la fecha de hoy y las anteriores pasan, y sin fecha también (usa hoy)', () => {
	assert.equal(util().validar_accion('accept', { date: '2026-12-03' }, '2026-12-03'), '')
	assert.equal(util().validar_accion('accept', { date: '2026-11-25' }, '2026-12-03'), '')
	assert.equal(util().validar_accion('accept', {}, '2026-12-03'), '')
	assert.equal(util().validar_accion('reject', { date: '2026-12-03', reason: 'Faltantes' }, '2026-12-03'), '')
})

test('validar_accion: las acciones sin fecha ni motivo no validan nada', () => {
	assert.equal(util().validar_accion('reset_pending', { date: '2099-01-01' }, '2026-12-03'), '')
	assert.equal(util().validar_accion('undo_transfer', {}, '2026-12-03'), '')
	assert.equal(util().validar_accion('notes', { notes: 'algo' }, '2026-12-03'), '')
})

// --- Etiquetas y tonos de los estados -----------------------------------------------------------

test('etiqueta_de_aceptacion: los cuatro estados frente al comprador', () => {
	const u = util()
	assert.equal(u.etiqueta_de_aceptacion('pending'), 'Pendiente de aceptación')
	assert.equal(u.etiqueta_de_aceptacion('accepted'), 'Aceptada')
	assert.equal(u.etiqueta_de_aceptacion('rejected'), 'Rechazada')
	assert.equal(u.etiqueta_de_aceptacion('tacit'), 'Aceptada por vencimiento del plazo')
})

test('etiqueta_de_cobro: los cuatro estados de cobro', () => {
	const u = util()
	assert.equal(u.etiqueta_de_cobro('collected'), 'Cobrada')
	assert.equal(u.etiqueta_de_cobro('partial'), 'Cobrada en parte')
	assert.equal(u.etiqueta_de_cobro('uncollected'), 'Sin cobrar')
	assert.equal(u.etiqueta_de_cobro('no_account'), 'Sin cuenta corriente')
})

test('etiquetas: un estado que la API todavía no conoce se muestra tal cual en vez de romper', () => {
	assert.equal(util().etiqueta_de_aceptacion('nuevo_estado'), 'nuevo_estado')
	assert.equal(util().etiqueta_de_cobro('otro'), 'otro')
	assert.equal(util().etiqueta_de_aceptacion(null), '')
})

test('etiqueta_de_alerta: los nombres de las cuatro tarjetas del resumen', () => {
	const u = util()
	assert.equal(u.etiqueta_de_alerta('due_soon'), 'Vencen en 7 días')
	assert.equal(u.etiqueta_de_alerta('overdue'), 'Vencidas sin cobrar')
	assert.equal(u.etiqueta_de_alerta('acceptance_soon'), 'Plazo de aceptación por cumplirse')
	assert.equal(u.etiqueta_de_alerta('rejected_without_credit_note'), 'Rechazadas sin nota de crédito')
})

test('tono_de_estado: vencida en rojo, por vencer en ámbar, cobrada en verde y lo demás neutro', () => {
	const u = util()
	assert.equal(u.tono_de_estado('overdue'), 'danger')
	assert.equal(u.tono_de_estado('rejected'), 'danger')
	assert.equal(u.tono_de_estado('due_soon'), 'warning')
	assert.equal(u.tono_de_estado('collected'), 'success')
	assert.equal(u.tono_de_estado('no_account'), 'neutral')
	assert.equal(u.tono_de_estado('estado_inexistente'), 'neutral')
})
