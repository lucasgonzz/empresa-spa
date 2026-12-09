// Sucursales adicionales de una caja (misión soporte-t193-m57, ticket #193): una caja puede usarse para cobrar
// desde más de una sucursal. La regla es una sola y vive en src/utils/sucursales_de_caja.js (espejo de la que
// aplica la API):
//   - alcance de la caja = si `address_id` está vacío -> todas; si no -> su sucursal + `addresses` (adicionales).
//   - selector (lenient): `sirve_en_sucursal`.
//   - guardado (estricto sólo con adicionales): `rechaza_por_sucursal`.
//
// Cubre CA9 y CA10 del PLAN.md. Ejecutar con: node --test tests/sucursales-de-caja.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/sucursales_de_caja.js')
}

// Sucursales del escenario base: A = Oficina, B = Oficina gofrado, C = Casa Marcos.
const SUC_A = 1
const SUC_B = 2
const SUC_C = 3

// Cajas del escenario base (todas abiertas, moneda 1, sin lista de empleados salvo que se diga).
const compartida = { id: 10, name: 'Compartida', abierta: 1, moneda_id: 1, address_id: SUC_A, addresses: [{ id: SUC_B, street: 'Gofrado' }], users: [] }
const exclusiva = { id: 20, name: 'Exclusiva', abierta: 1, moneda_id: 1, address_id: SUC_C, addresses: [], users: [] }
const de_todas = { id: 30, name: 'De todas', abierta: 1, moneda_id: 1, address_id: null, addresses: [], users: [] }
const cajas = [compartida, exclusiva, de_todas]

const admin = { id: 1, owner_id: 99, admin_access: 1, permissions: [] }
const empleado = { id: 2, owner_id: 99, admin_access: 0, permissions: [] }

/** Ids de una lista de cajas. */
function ids(lista) {
	return lista.map(caja => caja.id)
}

/** Opciones del selector con valores por defecto: sin sucursal, sin moneda, admin, sin multiempresa. */
function opciones(extra) {
	return Object.assign({ address_id: null, moneda_id: null, user: admin, addresses: [], multiempresa: false }, extra || {})
}

test('CA9 sirve_en_sucursal: la propia, la adicional, la de todas y sin sucursal elegida', () => {
	const { sirve_en_sucursal } = util()
	assert.equal(sirve_en_sucursal(compartida, SUC_A), true)
	assert.equal(sirve_en_sucursal(compartida, SUC_B), true)
	assert.equal(sirve_en_sucursal(compartida, SUC_C), false)
	assert.equal(sirve_en_sucursal(exclusiva, SUC_C), true)
	assert.equal(sirve_en_sucursal(exclusiva, SUC_A), false)
	assert.equal(sirve_en_sucursal(de_todas, SUC_A), true)
	// Sin sucursal elegida se ofrece todo.
	assert.equal(sirve_en_sucursal(compartida, null), true)
	// Ids como texto (vienen de selects) también valen.
	assert.equal(sirve_en_sucursal(compartida, String(SUC_B)), true)
})

test('CA9 ids_de_sucursales_adicionales: sin la propia, sin repetidos, undefined = ninguna', () => {
	const { ids_de_sucursales_adicionales } = util()
	assert.deepEqual(ids_de_sucursales_adicionales(compartida), [SUC_B])
	assert.deepEqual(ids_de_sucursales_adicionales({ address_id: SUC_A, addresses: [{ id: SUC_A }, { id: SUC_B }, { id: SUC_B }] }), [SUC_B])
	assert.deepEqual(ids_de_sucursales_adicionales({ address_id: SUC_A }), [])
	assert.deepEqual(ids_de_sucursales_adicionales(null), [])
})

test('CA9 selector: desde el origen A ofrece Compartida y De todas, no Exclusiva', () => {
	const { cajas_para_el_selector } = util()
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones({ address_id: SUC_A }))), [10, 30])
})

test('CA9 selector: desde el origen B (adicional) ofrece la misma caja Compartida', () => {
	const { cajas_para_el_selector } = util()
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones({ address_id: SUC_B }))), [10, 30])
})

test('CA9 selector: la tercera sucursal queda excluida y la caja exclusiva se ofrece sólo en la suya', () => {
	const { cajas_para_el_selector } = util()
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones({ address_id: SUC_C }))), [20, 30])
})

test('CA9 selector: sin sucursal elegida ofrece las tres', () => {
	const { cajas_para_el_selector } = util()
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones())), [10, 20, 30])
})

test('CA9 selector: una caja cerrada no se ofrece aunque sirva en la sucursal', () => {
	const { cajas_para_el_selector } = util()
	const cerrada = Object.assign({}, compartida, { abierta: 0 })
	assert.deepEqual(ids(cajas_para_el_selector([cerrada, de_todas], opciones({ address_id: SUC_B }))), [30])
})

test('CA9 selector: la moneda excluye la caja de otra moneda y conserva la de moneda null', () => {
	const { cajas_para_el_selector } = util()
	const sin_moneda = Object.assign({}, de_todas, { moneda_id: null })
	assert.deepEqual(ids(cajas_para_el_selector([compartida, sin_moneda], opciones({ address_id: SUC_B, moneda_id: 2 }))), [30])
	assert.deepEqual(ids(cajas_para_el_selector([compartida, sin_moneda], opciones({ address_id: SUC_B, moneda_id: 1 }))), [10, 30])
})

test('CA9 selector: un empleado fuera de la lista de la caja no la ve y el administrador sí', () => {
	const { cajas_para_el_selector } = util()
	const restringida = Object.assign({}, compartida, { users: [{ id: 77 }] })
	assert.deepEqual(ids(cajas_para_el_selector([restringida, de_todas], opciones({ address_id: SUC_B, user: empleado }))), [30])
	assert.deepEqual(ids(cajas_para_el_selector([restringida, de_todas], opciones({ address_id: SUC_B, user: admin }))), [10, 30])
	// Un empleado que sí está en la lista la ve desde la sucursal adicional.
	const con_empleado = Object.assign({}, compartida, { users: [{ id: empleado.id }] })
	assert.deepEqual(ids(cajas_para_el_selector([con_empleado], opciones({ address_id: SUC_B, user: empleado }))), [10])
})

test('CA9 selector: con una API vieja (addresses undefined) se comporta como hoy', () => {
	const { cajas_para_el_selector } = util()
	const vieja = { id: 40, name: 'Vieja', abierta: 1, moneda_id: 1, address_id: SUC_A, users: [] }
	assert.deepEqual(ids(cajas_para_el_selector([vieja, de_todas], opciones({ address_id: SUC_A }))), [40, 30])
	assert.deepEqual(ids(cajas_para_el_selector([vieja, de_todas], opciones({ address_id: SUC_B }))), [30])
})

test('CA9 selector: con multiempresa una caja de otra unidad sigue excluida aunque sirva en la sucursal', () => {
	const { cajas_para_el_selector } = util()
	// A es de la unidad 10, B de la unidad 20. La caja es de la unidad 20 con sucursal propia B y adicional A.
	const direcciones = [{ id: SUC_A, business_unit_id: 10 }, { id: SUC_B, business_unit_id: 20 }]
	const de_otra_unidad = { id: 50, name: 'Otra unidad', abierta: 1, moneda_id: 1, address_id: SUC_B, business_unit_id: 20, addresses: [{ id: SUC_A }], users: [] }
	const de_la_unidad = { id: 60, name: 'Propia', abierta: 1, moneda_id: 1, address_id: SUC_A, business_unit_id: 10, addresses: [], users: [] }
	assert.deepEqual(ids(cajas_para_el_selector([de_otra_unidad, de_la_unidad], opciones({ address_id: SUC_A, addresses: direcciones, multiempresa: true }))), [60])
	// Sin la extensión el filtro por unidad no corre y la caja sirve por su sucursal adicional.
	assert.deepEqual(ids(cajas_para_el_selector([de_otra_unidad, de_la_unidad], opciones({ address_id: SUC_A, addresses: direcciones, multiempresa: false }))), [50, 60])
})

test('CA10 rechaza_por_sucursal: sólo la caja con adicionales usada desde una sucursal fuera de su alcance', () => {
	const { rechaza_por_sucursal } = util()
	assert.equal(rechaza_por_sucursal(compartida, SUC_C), true)
	assert.equal(rechaza_por_sucursal(compartida, SUC_A), false)
	assert.equal(rechaza_por_sucursal(compartida, SUC_B), false)
})

test('CA10 rechaza_por_sucursal: caja de una sola sucursal, de todas y sin sucursal elegida no se validan', () => {
	const { rechaza_por_sucursal } = util()
	// Igual que hoy: la caja de una sola sucursal no se endurece (compatibilidad).
	assert.equal(rechaza_por_sucursal(exclusiva, SUC_A), false)
	assert.equal(rechaza_por_sucursal(de_todas, SUC_A), false)
	assert.equal(rechaza_por_sucursal(compartida, null), false)
	assert.equal(rechaza_por_sucursal(compartida, 0), false)
	assert.equal(rechaza_por_sucursal(null, SUC_A), false)
})

test('CA10 rechaza_por_sucursal: con addresses undefined (API vieja) nunca rechaza', () => {
	const { rechaza_por_sucursal } = util()
	assert.equal(rechaza_por_sucursal({ id: 40, address_id: SUC_A }, SUC_C), false)
	assert.equal(rechaza_por_sucursal({ id: 41, address_id: SUC_A, addresses: [] }, SUC_C), false)
})
