// Cuentas por unidad (c3), ronda 3: el SPA aplica el MISMO corte de activación que la API. La deducción de la unidad por la
// sucursal sólo vale para movimientos con fecha >= `activa_desde` (lo expone `GET api/business-units/credit-account/{id}/saldos`);
// una venta anterior sin unidad grabada es "Sin unidad", y una deuda "Sin unidad" no sugiere una unidad que la API rechazaría.
// Ejecutar con: node --test tests/cuentas-por-unidad-ronda-3.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

function util() {
	return cargar('utils/cuentas_por_unidad.js')
}

const addresses = [{ id: 1, business_unit_id: 10 }, { id: 3, business_unit_id: null }]
const cajas = [{ id: 11, business_unit_id: 10 }]
const activa_desde = '2026-11-05T13:00:00.000000Z'

const venta_vieja = { id: 1, business_unit_id: null, created_at: '2026-11-01T13:00:00.000000Z', sale: { address_id: 1 } }
const venta_nueva = { id: 2, business_unit_id: null, created_at: '2026-11-06T13:00:00.000000Z', sale: { address_id: 1 } }
const cobro_viejo_con_unidad = { id: 3, business_unit_id: 10, created_at: '2026-11-01T13:00:00.000000Z' }

test('unidad_del_movimiento: una venta anterior a la activación es Sin unidad y una posterior va a la unidad de su sucursal', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento(venta_vieja, addresses, activa_desde), null)
	assert.equal(unidad_del_movimiento(venta_nueva, addresses, activa_desde), 10)
})

test('unidad_del_movimiento: la unidad grabada manda aunque el movimiento sea anterior; sin corte se deduce como siempre', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento(cobro_viejo_con_unidad, addresses, activa_desde), 10)
	assert.equal(unidad_del_movimiento(venta_vieja, addresses, null), 10)
	assert.equal(unidad_del_movimiento(venta_vieja, addresses), 10)
})

test('unidad_del_movimiento: justo en el instante de la activación ya cuenta', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento(Object.assign({}, venta_nueva, { created_at: activa_desde }), addresses, activa_desde), 10)
})

test('filtrar_movimientos_por_unidad: con el corte, la venta vieja no aparece en la unidad y sí en Sin unidad', () => {
	const { filtrar_movimientos_por_unidad } = util()
	const movimientos = [venta_vieja, venta_nueva, cobro_viejo_con_unidad]
	assert.deepEqual(filtrar_movimientos_por_unidad(movimientos, addresses, 10, activa_desde).map(m => m.id), [2, 3])
	assert.deepEqual(filtrar_movimientos_por_unidad(movimientos, addresses, 0, activa_desde).map(m => m.id), [1])
})

test('unidad_por_defecto_del_pago: cobrar una venta vieja (Sin unidad) no propone la unidad de la caja ni la de la sucursal', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({
		elegidos: [venta_vieja],
		payment_methods: [{ caja_id: 11 }],
		cajas,
		user: { address_id: 1 },
		addresses,
		activa_desde,
	})
	assert.equal(unidad, null)
})

test('unidad_por_defecto_del_pago: cobrar una venta nueva propone la unidad de su sucursal', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({ elegidos: [venta_nueva], payment_methods: [], cajas, user: { address_id: 3 }, addresses, activa_desde })
	assert.equal(unidad, 10)
})
