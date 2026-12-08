// Reglas puras de "Cuentas por unidad" (mision cuentas-por-unidad, bloque c3, CA16):
// src/utils/cuentas_por_unidad.js — de que unidad es un movimiento de cuenta corriente, como se filtra la lista, que unidad
// se sugiere al cobrar, las fichas de saldo por unidad, las cajas de Tesoreria por unidad y el parametro que viaja a la API.
//
// Contrato con empresa-api: tests/Feature/CuentasPorUnidad/ (worktree empresa-api-cuentas-por-unidad). El saldo por unidad
// llega de `GET api/business-units/credit-account/{id}/saldos` con la forma
// `{ unidades: [{id, name, color, saldo}], sin_unidad, consolidado }`.
//
// Contrato de las funciones que fijan estos tests (el plan solo nombra las funciones y sus argumentos; las formas salen de aca):
//  - Los movimientos de cuenta corriente son los de `GET api/current-acount/{id}/{n}`: `business_unit_id` propio (pagos, NC,
//    ND, saldo inicial; null en una venta o compra), `sale` y `provider_order` con su `address_id`. Las sucursales traen
//    `business_unit_id` (c1). null = sin unidad.
//  - unidad_del_movimiento(mov, addresses) -> id de unidad o null. Regla: `business_unit_id` propio si no es null; si no, la
//    unidad de la sucursal de su venta (`sale.address_id`); si no, la de la sucursal de su compra (`provider_order.address_id`);
//    si nada (o la sucursal no tiene unidad o no esta en la lista), null.
//  - filtrar_movimientos_por_unidad(movs, addresses, unidad_id) -> SUBCONJUNTO de los mismos objetos recibidos, en el mismo
//    orden. unidad_id null (o undefined) = todos (la misma lista); 0 = los que no tienen unidad; otro numero = los de esa unidad.
//  - unidad_por_defecto_del_pago({elegidos, payment_methods, cajas, user, addresses}) -> unidad sugerida para el cobro, en este
//    orden de prioridad: la del primer movimiento elegido que tenga unidad (misma regla que unidad_del_movimiento) -> la de la
//    primera caja con unidad entre las filas de pago (`payment_methods[].caja_id`, la caja se busca en `cajas`) -> la de la
//    sucursal del usuario (`user.address_id`) -> null.
//  - filas_de_saldos(respuesta) -> [{ nombre, color, saldo, es_total }]: una fila por unidad, la fila "Sin unidad" SOLO si
//    `sin_unidad` es distinto de 0 y al final "Total" (el `consolidado`).
//  - cajas_de_tesoreria(cajas, unidad_id) -> SUBCONJUNTO de las mismas cajas. null = todas; 0 = las sin unidad; otro = las de esa unidad.
//  - parametros_de_unidad(unidad_id, activa) -> `{}` si la extension no esta activa o no hay unidad; si no, `{ business_unit_id }`.
//
// Ejecutar con: node --test tests/cuentas-por-unidad.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/cuentas_por_unidad.js')
}

/** Ids de una lista de registros. */
function ids(lista) {
	return lista.map(registro => registro.id)
}

/** Datos del plan (CA16): la sucursal 1 es de la unidad 10, la 2 de la 20 y la 3 no tiene unidad. */
const addresses = [
	{ id: 1, business_unit_id: 10 },
	{ id: 2, business_unit_id: 20 },
	{ id: 3, business_unit_id: null },
]

/** Cajas del escenario: 11 de la unidad 10, 12 de la 20 y 13 sin unidad. */
const cajas = [
	{ id: 11, business_unit_id: 10 },
	{ id: 12, business_unit_id: 20 },
	{ id: 13, business_unit_id: null },
]

// ------------------------------------------------------------------------------------------------------------------
// unidad_del_movimiento
// ------------------------------------------------------------------------------------------------------------------

test('unidad_del_movimiento: una venta toma la unidad de su sucursal', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento({ business_unit_id: null, sale: { address_id: 2 } }, addresses), 20)
})

test('unidad_del_movimiento: la unidad grabada en el movimiento manda sobre la de la sucursal', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento({ business_unit_id: 10, sale: { address_id: 2 } }, addresses), 10)
})

test('unidad_del_movimiento: una compra toma la unidad de la sucursal de la compra', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento({ provider_order: { address_id: 1 } }, addresses), 10)
})

test('unidad_del_movimiento: sin nada devuelve null (Sin unidad)', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento({}, addresses), null)
})

test('unidad_del_movimiento: una sucursal sin unidad o desconocida da null', () => {
	const { unidad_del_movimiento } = util()
	assert.equal(unidad_del_movimiento({ sale: { address_id: 3 } }, addresses), null)
	assert.equal(unidad_del_movimiento({ sale: { address_id: 99 } }, addresses), null)
})

// ------------------------------------------------------------------------------------------------------------------
// filtrar_movimientos_por_unidad
// ------------------------------------------------------------------------------------------------------------------

/** Cuatro movimientos: venta de la unidad 10, venta de la 20, un pago grabado en la 10 y una nota sin unidad. */
const movimientos = [
	{ id: 1, business_unit_id: null, sale: { address_id: 1 } },
	{ id: 2, business_unit_id: null, sale: { address_id: 2 } },
	{ id: 3, business_unit_id: 10 },
	{ id: 4, business_unit_id: null },
]

test('filtrar_movimientos_por_unidad: con una unidad devuelve sólo los de esa unidad', () => {
	const { filtrar_movimientos_por_unidad } = util()
	assert.deepEqual(ids(filtrar_movimientos_por_unidad(movimientos, addresses, 10)), [1, 3])
	assert.deepEqual(ids(filtrar_movimientos_por_unidad(movimientos, addresses, 20)), [2])
})

test('filtrar_movimientos_por_unidad: 0 devuelve los que no tienen unidad', () => {
	const { filtrar_movimientos_por_unidad } = util()
	assert.deepEqual(ids(filtrar_movimientos_por_unidad(movimientos, addresses, 0)), [4])
})

test('filtrar_movimientos_por_unidad: null devuelve todos, tal cual', () => {
	const { filtrar_movimientos_por_unidad } = util()
	assert.deepEqual(ids(filtrar_movimientos_por_unidad(movimientos, addresses, null)), [1, 2, 3, 4])
})

test('filtrar_movimientos_por_unidad: devuelve los mismos objetos, no copias', () => {
	const { filtrar_movimientos_por_unidad } = util()
	const filtrados = filtrar_movimientos_por_unidad(movimientos, addresses, 20)
	assert.equal(filtrados[0], movimientos[1])
})

// ------------------------------------------------------------------------------------------------------------------
// unidad_por_defecto_del_pago
// ------------------------------------------------------------------------------------------------------------------

test('unidad_por_defecto_del_pago: el movimiento elegido manda sobre la caja y la sucursal del usuario', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({
		elegidos: [{ id: 2, business_unit_id: null, sale: { address_id: 2 } }],
		payment_methods: [{ caja_id: 11 }],
		cajas,
		user: { address_id: 1 },
		addresses,
	})
	assert.equal(unidad, 20)
})

test('unidad_por_defecto_del_pago: un elegido sin unidad se saltea y sigue con el siguiente que la tenga', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({
		elegidos: [{ id: 4, business_unit_id: null }, { id: 1, business_unit_id: null, sale: { address_id: 1 } }],
		payment_methods: [],
		cajas,
		user: { address_id: null },
		addresses,
	})
	assert.equal(unidad, 10)
})

test('unidad_por_defecto_del_pago: sin elegidos usa la primera caja con unidad', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({
		elegidos: [],
		payment_methods: [{ caja_id: 13 }, { caja_id: 12 }, { caja_id: 11 }],
		cajas,
		user: { address_id: 1 },
		addresses,
	})
	assert.equal(unidad, 20)
})

test('unidad_por_defecto_del_pago: sin elegidos ni cajas con unidad usa la de la sucursal del usuario', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({
		elegidos: [],
		payment_methods: [{ caja_id: 13 }, { caja_id: null }],
		cajas,
		user: { address_id: 2 },
		addresses,
	})
	assert.equal(unidad, 20)
})

test('unidad_por_defecto_del_pago: si nada tiene unidad devuelve null', () => {
	const { unidad_por_defecto_del_pago } = util()
	const unidad = unidad_por_defecto_del_pago({
		elegidos: [],
		payment_methods: [{ caja_id: 13 }],
		cajas,
		user: { address_id: 3 },
		addresses,
	})
	assert.equal(unidad, null)
})

// ------------------------------------------------------------------------------------------------------------------
// filas_de_saldos
// ------------------------------------------------------------------------------------------------------------------

test('filas_de_saldos: unidades y total, sin la fila "Sin unidad" cuando es 0', () => {
	const { filas_de_saldos } = util()
	const filas = filas_de_saldos({
		unidades: [{ name: 'Fábrica', saldo: 700 }, { name: 'Local', saldo: 500 }],
		sin_unidad: 0,
		consolidado: 1200,
	})
	assert.equal(filas.length, 3)
	assert.deepEqual(filas.map(fila => fila.nombre), ['Fábrica', 'Local', 'Total'])
	assert.deepEqual(filas.map(fila => fila.saldo), [700, 500, 1200])
	assert.deepEqual(filas.map(fila => fila.es_total), [false, false, true])
})

test('filas_de_saldos: con "Sin unidad" distinto de 0 aparece antes del total', () => {
	const { filas_de_saldos } = util()
	const filas = filas_de_saldos({
		unidades: [{ name: 'Fábrica', saldo: 1000 }, { name: 'Local', saldo: 500 }],
		sin_unidad: -300,
		consolidado: 1200,
	})
	assert.equal(filas.length, 4)
	assert.deepEqual(filas.map(fila => fila.nombre), ['Fábrica', 'Local', 'Sin unidad', 'Total'])
	assert.equal(filas[2].saldo, -300)
	assert.equal(filas[3].saldo, 1200)
})

// ------------------------------------------------------------------------------------------------------------------
// cajas_de_tesoreria
// ------------------------------------------------------------------------------------------------------------------

test('cajas_de_tesoreria: null devuelve todas las cajas', () => {
	const { cajas_de_tesoreria } = util()
	assert.deepEqual(ids(cajas_de_tesoreria(cajas, null)), [11, 12, 13])
})

test('cajas_de_tesoreria: con una unidad devuelve las de esa unidad y 0 las que no tienen', () => {
	const { cajas_de_tesoreria } = util()
	assert.deepEqual(ids(cajas_de_tesoreria(cajas, 10)), [11])
	assert.deepEqual(ids(cajas_de_tesoreria(cajas, 0)), [13])
})

// ------------------------------------------------------------------------------------------------------------------
// parametros_de_unidad
// ------------------------------------------------------------------------------------------------------------------

test('parametros_de_unidad: sin la extension o sin unidad no manda nada', () => {
	const { parametros_de_unidad } = util()
	assert.deepEqual(parametros_de_unidad(10, false), {})
	assert.deepEqual(parametros_de_unidad(null, true), {})
})

test('parametros_de_unidad: con la extension y una unidad manda business_unit_id', () => {
	const { parametros_de_unidad } = util()
	assert.deepEqual(parametros_de_unidad(10, true), { business_unit_id: 10 })
})
