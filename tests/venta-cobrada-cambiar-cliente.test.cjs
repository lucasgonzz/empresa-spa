// Ventas: cambiar o agregar SOLO el cliente de una venta ya cobrada (misión venta-cobrada-cambiar-cliente,
// 10/12/2026). Origen: Ferre Total, venta N° 66040: el dueño quería agregarle un cliente olvidado y el
// sistema respondía «La venta ya movio una caja y no se puede modificar».
//
// Cubre CA13 del plan: la regla del botón (espejo liviano de la regla del servidor) y el texto del error.
//
// Ejecutar con: node --test tests/venta-cobrada-cambiar-cliente.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const {
	se_puede_cambiar_cliente_de_venta,
	mensaje_de_error_de_cambio,
} = cargar('utils/cambio_de_cliente_de_venta.js')

/**
 * Venta base: cobrada en una caja, sin cliente, sin factura, no cerrada, con un método de pago.
 * Cada test pisa sólo lo que necesita.
 */
function venta(overrides = {}) {
	return Object.assign({
		id: 66040,
		client_id: null,
		omitir_en_cuenta_corriente: 0,
		is_cerrada: 0,
		is_consolidacion_facturacion: 0,
		consolidacion_facturacion_id: null,
		afip_tickets: [],
		current_acount_payment_methods: [{ id: 1 }],
	}, overrides)
}

test('cobrada con caja y sin cliente: se puede agregar el cliente', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta()), true)
})

test('cobrada con cliente de contado (omitir cuenta corriente): se puede cambiar', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ client_id: 5, omitir_en_cuenta_corriente: 1 })), true)
})

test('con cualquier ticket AFIP (con o sin CAE) no se puede', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ afip_tickets: [{ id: 1, cae: '12345678901234' }] })), false)
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ afip_tickets: [{ id: 2, cae: null }] })), false)
})

test('cerrada no se puede', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ is_cerrada: 1 })), false)
})

test('consolidada (contenedora o incluida en una consolidación) no se puede', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ is_consolidacion_facturacion: 1 })), false)
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ consolidacion_facturacion_id: 77 })), false)
})

test('a cuenta corriente (cliente sin omitir) no se puede', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ client_id: 5, omitir_en_cuenta_corriente: 0 })), false)
})

test('sin métodos de pago (o sin la lista) no se puede', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ current_acount_payment_methods: [] })), false)
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ current_acount_payment_methods: undefined })), false)
})

test('sin venta no se puede, y las listas ausentes no rompen', () => {
	assert.equal(se_puede_cambiar_cliente_de_venta(null), false)
	assert.equal(se_puede_cambiar_cliente_de_venta(undefined), false)
	assert.equal(se_puede_cambiar_cliente_de_venta(venta({ afip_tickets: undefined })), true)
})

test('el error del servidor (409/422) se muestra con su message', () => {
	const error = { response: { status: 409, data: { message: 'La venta ya fue facturada: con comprobante AFIP emitido no se le puede cambiar el cliente.', motivo: 'facturada' } } }
	assert.equal(
		mensaje_de_error_de_cambio(error),
		'La venta ya fue facturada: con comprobante AFIP emitido no se le puede cambiar el cliente.'
	)
})

test('un 404 sin message (ruta inexistente: SPA nueva contra API vieja) pide actualizar el sistema', () => {
	assert.equal(
		mensaje_de_error_de_cambio({ response: { status: 404, data: {} } }),
		'Esta acción necesita la actualización del sistema.'
	)
})

test('un 404 con message (venta inexistente) conserva el message del servidor', () => {
	assert.equal(
		mensaje_de_error_de_cambio({ response: { status: 404, data: { message: 'La venta no existe o ya fue eliminada.' } } }),
		'La venta no existe o ya fue eliminada.'
	)
})

test('sin respuesta del servidor: texto genérico', () => {
	assert.equal(mensaje_de_error_de_cambio(new Error('Network Error')), 'No se pudo cambiar el cliente.')
	assert.equal(mensaje_de_error_de_cambio(null), 'No se pudo cambiar el cliente.')
})
