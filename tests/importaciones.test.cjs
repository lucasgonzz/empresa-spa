// Reglas puras de "Importaciones: despachos con costo puesto" (mision importaciones-despachos, d3, CA15):
// src/utils/importaciones.js — validacion del despacho con los MISMOS textos que la API, armado del cuerpo del
// POST/PUT api/import-dispatches, y etiquetas de tipo de gasto y de estado; y los nombres de los roles y de los
// origenes contables nuevos en src/store/accounting.js.
//
// Contrato con empresa-api: tests/Feature/Importaciones/ImportacionesTestCase.php (en el worktree
// empresa-api-importaciones-despachos). Textos exactos: PLAN.md §6 (CA15) y §9.
//
// Contrato de las funciones que fijan estos tests (el plan solo nombra las funciones y los textos):
//  - validar_despacho(form) -> [texto, ...] (vacio si es valido), en el orden proveedor, tipo de cambio, renglones.
//    form: { number, dispatch_date, provider_id, moneda_id (1|2), exchange_rate, allocation_method, address_id,
//    items: [{ article_id, amount, fob_unit, unit_weight, lot_code, lot_expiration_date, update_cost }],
//    costs: [{ type, moneda_id, amount, vat, vat_perception, income_tax_perception, iibb_perception }] }.
//    El tipo de cambio solo se exige si la moneda es dolar (moneda_id 2).
//  - armar_payload(form) -> cuerpo del POST/PUT: numeros como numeros (los inputs mandan texto), textos sin espacios
//    sobrantes, importes vacios en 0, pesos y lotes vacios en null y `update_cost` como 1 o 0.
//  - etiqueta_tipo_gasto(tipo) -> texto del tipo de gasto (el valor tal cual si no se conoce).
//  - etiqueta_estado(estado) -> 'En tránsito' | 'Liquidado'.
//
// Ejecutar con: node --test tests/importaciones.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/importaciones.js')
}

/** Store de contabilidad con axios falso (no se hace ningun pedido: solo se leen los nombres). */
function store_de_contabilidad() {
	const axios = { defaults: {}, get: () => Promise.resolve({ data: {} }), post: () => Promise.resolve({ data: {} }), put: () => Promise.resolve({ data: {} }) }
	return cargar('store/accounting.js', {
		'axios': { __esModule: true, default: axios },
		'@/runtime_config': { env: () => 'http://api.test' },
		'moment': { __esModule: true, default: require('moment') },
	})
}

/** Formulario valido del escenario base del plan: despacho en dolares a TC 1.000 con dos renglones. */
function formulario_valido(cambios) {
	return Object.assign({
		number: '30001IC04000123A',
		dispatch_date: '2030-05-10',
		provider_id: 7,
		moneda_id: 2,
		exchange_rate: 1000,
		allocation_method: 'value',
		address_id: 1,
		items: [
			{ article_id: 11, amount: 100, fob_unit: 80, unit_weight: 1, lot_code: '', lot_expiration_date: '', update_cost: true },
			{ article_id: 12, amount: 50, fob_unit: 40, unit_weight: 2, lot_code: '', lot_expiration_date: '', update_cost: true },
		],
		costs: [],
	}, cambios || {})
}

const TEXTOS = {
	proveedor: 'Elegí el proveedor del exterior.',
	tipo_de_cambio: 'Cargá el tipo de cambio del despacho.',
	renglones: 'Agregá al menos un artículo.',
}

// --- validar_despacho (CA15) --------------------------------------------------------------------

test('validar_despacho: un formulario valido no devuelve errores', () => {
	assert.deepEqual(util().validar_despacho(formulario_valido()), [])
})

test('validar_despacho: los numeros que llegan como texto de los inputs tambien son validos', () => {
	assert.deepEqual(util().validar_despacho(formulario_valido({ exchange_rate: '1000', provider_id: '7' })), [])
})

test('validar_despacho: sin proveedor devuelve el texto de la API', () => {
	assert.deepEqual(util().validar_despacho(formulario_valido({ provider_id: null })), [TEXTOS.proveedor])
	assert.deepEqual(util().validar_despacho(formulario_valido({ provider_id: 0 })), [TEXTOS.proveedor])
})

test('validar_despacho: en dolares sin tipo de cambio devuelve el texto de la API', () => {
	assert.deepEqual(util().validar_despacho(formulario_valido({ exchange_rate: '' })), [TEXTOS.tipo_de_cambio])
	assert.deepEqual(util().validar_despacho(formulario_valido({ exchange_rate: 0 })), [TEXTOS.tipo_de_cambio])
	assert.deepEqual(util().validar_despacho(formulario_valido({ exchange_rate: null })), [TEXTOS.tipo_de_cambio])
})

test('validar_despacho: en pesos no se exige tipo de cambio', () => {
	assert.deepEqual(util().validar_despacho(formulario_valido({ moneda_id: 1, exchange_rate: '' })), [])
})

test('validar_despacho: sin renglones devuelve el texto de la API', () => {
	assert.deepEqual(util().validar_despacho(formulario_valido({ items: [] })), [TEXTOS.renglones])
})

test('validar_despacho: con todo faltante devuelve los tres textos en orden', () => {
	const errores = util().validar_despacho(formulario_valido({ provider_id: null, exchange_rate: '', items: [] }))
	assert.deepEqual(errores, [TEXTOS.proveedor, TEXTOS.tipo_de_cambio, TEXTOS.renglones])
})

// --- armar_payload (CA15) -----------------------------------------------------------------------

test('armar_payload: convierte los numeros y quita los espacios sobrantes', () => {
	const form = formulario_valido({
		number: '  30001IC04000123A ',
		provider_id: '7',
		moneda_id: '2',
		exchange_rate: '1000',
		address_id: '1',
		items: [
			{ article_id: '11', amount: '100', fob_unit: '80', unit_weight: '1', lot_code: ' IMP-001 ', lot_expiration_date: '2031-01-31', update_cost: true },
			{ article_id: '12', amount: '50', fob_unit: '40', unit_weight: '', lot_code: '', lot_expiration_date: '', update_cost: false },
		],
		costs: [
			{ type: 'duties', moneda_id: '1', amount: '1000000', vat: '2100000', vat_perception: '600000', income_tax_perception: '', iibb_perception: '' },
		],
	})

	const payload = util().armar_payload(form)

	assert.equal(payload.number, '30001IC04000123A')
	assert.equal(payload.dispatch_date, '2030-05-10')
	assert.strictEqual(payload.provider_id, 7)
	assert.strictEqual(payload.moneda_id, 2)
	assert.strictEqual(payload.exchange_rate, 1000)
	assert.strictEqual(payload.address_id, 1)
	assert.equal(payload.allocation_method, 'value')

	assert.equal(payload.items.length, 2)
	assert.strictEqual(payload.items[0].article_id, 11)
	assert.strictEqual(payload.items[0].amount, 100)
	assert.strictEqual(payload.items[0].fob_unit, 80)
	assert.strictEqual(payload.items[0].unit_weight, 1)
	assert.equal(payload.items[0].lot_code, 'IMP-001')
	assert.equal(payload.items[0].lot_expiration_date, '2031-01-31')
	assert.strictEqual(payload.items[0].update_cost, 1)
	assert.strictEqual(payload.items[1].unit_weight, null)
	assert.strictEqual(payload.items[1].lot_code, null)
	assert.strictEqual(payload.items[1].lot_expiration_date, null)
	assert.strictEqual(payload.items[1].update_cost, 0)

	assert.equal(payload.costs.length, 1)
	assert.equal(payload.costs[0].type, 'duties')
	assert.strictEqual(payload.costs[0].moneda_id, 1)
	assert.strictEqual(payload.costs[0].amount, 1000000)
	assert.strictEqual(payload.costs[0].vat, 2100000)
	assert.strictEqual(payload.costs[0].vat_perception, 600000)
	assert.strictEqual(payload.costs[0].income_tax_perception, 0)
	assert.strictEqual(payload.costs[0].iibb_perception, 0)
})

test('armar_payload: no modifica el formulario que recibe', () => {
	const form = formulario_valido({ number: '  X-1 ' })
	util().armar_payload(form)
	assert.equal(form.number, '  X-1 ')
	assert.equal(form.items[0].update_cost, true)
})

// --- etiquetas (CA15) ---------------------------------------------------------------------------

test('etiqueta_tipo_gasto: los tipos de gasto tienen nombre en castellano', () => {
	assert.equal(util().etiqueta_tipo_gasto('freight'), 'Flete')
	assert.equal(util().etiqueta_tipo_gasto('statistics_fee'), 'Tasa de estadística')
	assert.equal(util().etiqueta_tipo_gasto('customs_broker'), 'Despachante')
})

test('etiqueta_tipo_gasto: todos los tipos del plan tienen nombre (no el slug) y uno desconocido se muestra tal cual', () => {
	;['freight', 'insurance', 'duties', 'statistics_fee', 'customs_broker', 'other'].forEach(tipo => {
		const nombre = util().etiqueta_tipo_gasto(tipo)
		assert.notEqual(nombre, tipo, 'El tipo ' + tipo + ' se muestra con su slug: falta el nombre en castellano')
		assert.notEqual(String(nombre).trim(), '')
	})
	assert.equal(util().etiqueta_tipo_gasto('algo_nuevo'), 'algo_nuevo')
})

test('etiqueta_estado: en transito y liquidado', () => {
	assert.equal(util().etiqueta_estado('in_transit'), 'En tránsito')
	assert.equal(util().etiqueta_estado('settled'), 'Liquidado')
})

// --- store de contabilidad: roles y origenes nuevos (CA15) --------------------------------------

test('etiqueta_de_rol: los cinco roles de importacion tienen nombre en castellano (no el slug)', () => {
	const modulo = store_de_contabilidad()
	const roles = ['goods_in_transit', 'import_vat', 'import_vat_perceptions', 'income_tax_perceptions', 'import_iibb_perceptions']
	roles.forEach(rol => {
		const nombre = modulo.etiqueta_de_rol(rol)
		assert.notEqual(nombre, rol, 'El rol ' + rol + ' se muestra con su slug: falta el nombre en castellano')
		assert.notEqual(String(nombre).trim(), '')
	})
})

test('etiqueta_de_origen: los dos origenes contables nuevos tienen nombre en castellano y su numero', () => {
	const modulo = store_de_contabilidad()
	const despacho = modulo.etiqueta_de_origen('import_dispatches', 5)
	const liquidacion = modulo.etiqueta_de_origen('import_dispatch_settlements', 7)
	assert.notEqual(despacho, 'import_dispatches #5', 'El origen import_dispatches se muestra con su slug: falta el nombre en castellano')
	assert.notEqual(liquidacion, 'import_dispatch_settlements #7', 'El origen import_dispatch_settlements se muestra con su slug: falta el nombre en castellano')
	assert.ok(despacho.endsWith(' #5'), 'El nombre del despacho lleva su numero: ' + despacho)
	assert.ok(liquidacion.endsWith(' #7'), 'El nombre de la liquidacion lleva su numero: ' + liquidacion)
	assert.notEqual(despacho, liquidacion.replace('#7', '#5'), 'Despacho y liquidacion no se llaman igual')
})
