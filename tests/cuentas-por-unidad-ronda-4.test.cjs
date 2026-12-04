// Cuentas por unidad (c3), ronda 4: la unidad sugerida para un cobro común es la de la deuda pendiente MÁS ANTIGUA del cliente (que
// puede ser "Sin unidad"), y no se sugiere nada hasta que llegaron los saldos (que traen el corte de activación).
// Ejecutar con: node --test tests/cuentas-por-unidad-ronda-4.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

function util() {
	return cargar('utils/cuentas_por_unidad.js')
}

const addresses = [{ id: 1, business_unit_id: 10 }]
const cajas = [{ id: 11, business_unit_id: 10 }]
const activa_desde = '2026-11-05T13:00:00.000000Z'
const vieja = { id: 1, debe: 1000, status: 'sin_pagar', business_unit_id: null, created_at: '2026-11-01T13:00:00.000000Z', sale: { address_id: 1 } }
const nueva = { id: 2, debe: 500, status: 'sin_pagar', business_unit_id: null, created_at: '2026-11-06T13:00:00.000000Z', sale: { address_id: 1 } }
const pagada_vieja = { id: 3, debe: 200, status: 'pagado', business_unit_id: null, created_at: '2026-11-02T13:00:00.000000Z', sale: { address_id: 1 } }
const base = { elegidos: [], payment_methods: [{ caja_id: 11 }], cajas, user: { address_id: 1 }, addresses, activa_desde }

test('cobro común: la sugerida es la unidad de la deuda pendiente más antigua, aunque sea Sin unidad (no la de la caja)', () => {
	const { unidad_por_defecto_del_pago } = util()
	assert.equal(unidad_por_defecto_del_pago(Object.assign({}, base, { movimientos: [nueva, vieja] })), null)
})

test('cobro común: si la deuda más antigua es de una unidad, esa; una deuda ya pagada no cuenta', () => {
	const { unidad_por_defecto_del_pago } = util()
	assert.equal(unidad_por_defecto_del_pago(Object.assign({}, base, { movimientos: [pagada_vieja, nueva] })), 10)
})

test('cobro común sin deuda pendiente: la unidad de la caja, como antes', () => {
	const { unidad_por_defecto_del_pago } = util()
	assert.equal(unidad_por_defecto_del_pago(Object.assign({}, base, { movimientos: [pagada_vieja] })), 10)
	assert.equal(unidad_por_defecto_del_pago(Object.assign({}, base, { movimientos: [] })), 10)
})

test('unidad_sugerida_para_cobro: sin saldos (o de otra cuenta) no sugiere nada', () => {
	const { unidad_sugerida_para_cobro } = util()
	const datos = Object.assign({}, base, { movimientos: [], credit_account_id: 7 })
	assert.equal(unidad_sugerida_para_cobro(Object.assign({}, datos, { saldos: null })), null)
	assert.equal(unidad_sugerida_para_cobro(Object.assign({}, datos, { saldos: { credit_account_id: 8, activa_desde } })), null)
})

test('unidad_sugerida_para_cobro: con los saldos de la cuenta aplica el corte de activación', () => {
	const { unidad_sugerida_para_cobro } = util()
	const saldos = { credit_account_id: 7, activa_desde }
	assert.equal(unidad_sugerida_para_cobro(Object.assign({}, base, { movimientos: [vieja, nueva], credit_account_id: 7, saldos })), null)
	assert.equal(unidad_sugerida_para_cobro(Object.assign({}, base, { movimientos: [nueva], credit_account_id: 7, saldos })), 10)
})
