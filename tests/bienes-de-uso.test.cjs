// Reglas puras de "Bienes de uso y amortizaciones" (mision bienes-de-uso, d2, CA17):
// src/utils/bienes_de_uso.js — validacion del alta del bien y de la baja con los MISMOS textos que la API,
// armado del cuerpo de cada pedido, cuota mensual lineal, meses que se pueden amortizar y etiquetas; y los
// nombres de los roles y de los origenes contables nuevos en src/store/accounting.js.
//
// Contrato con empresa-api: tests/Feature/BienesDeUso/BienesDeUsoTestCase.php (en el worktree
// empresa-api-bienes-de-uso). Textos exactos: PLAN.md §6 (CA2, CA9 y CA17).
//
// Contrato de las funciones que fijan estos tests (el plan solo nombra las funciones):
//  - validar_bien(form) -> [texto, ...] (vacio si es valido), en el orden nombre, rubro, fecha, origen, vida, residual.
//    form: { name, fixed_asset_category_id, acquired_at, origin_value, useful_life_months, residual_value }.
//  - armar_payload_bien(form) -> cuerpo del POST/PUT (numeros como numeros, textos sin espacios sobrantes).
//  - validar_baja(form, bien) -> [texto, ...]; form: { date, type: 'sale'|'write_off', price }, bien: { acquired_at, disposed_at }.
//  - armar_payload_baja(form) -> cuerpo del POST dispose; sin `price` si no es venta.
//  - cuota_mensual(origen, residual, vida) -> numero redondeado a 2 decimales (0 si la vida no es valida).
//  - meses_para_amortizar(hoy 'AAAA-MM-DD', cantidad) -> ['AAAA-MM', ...] del mes anterior hacia atras.
//  - etiqueta_estado(bien) -> texto del estado del bien (vigente / vendido / dado de baja).
//
// Ejecutar con: node --test tests/bienes-de-uso.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/bienes_de_uso.js')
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

/** Formulario valido del escenario base del plan: freezer de $1.200.000, 60 meses, alta 01/01/2027. */
function formulario_valido(cambios) {
	return Object.assign({
		name: 'Freezer horizontal',
		fixed_asset_category_id: 3,
		acquired_at: '2027-01-01',
		origin_value: 1200000,
		useful_life_months: 60,
		residual_value: 0,
	}, cambios || {})
}

const TEXTOS = {
	nombre: 'Poné el nombre del bien.',
	rubro: 'Elegí el rubro.',
	fecha: 'Poné la fecha de alta.',
	origen: 'El valor de origen tiene que ser mayor a cero.',
	vida: 'La vida útil tiene que ser de al menos 1 mes.',
	residual: 'El valor residual tiene que ser menor al valor de origen.',
}

// --- validar_bien (CA2 / CA17) ------------------------------------------------------------------

test('validar_bien: un formulario valido no devuelve errores', () => {
	assert.deepEqual(util().validar_bien(formulario_valido()), [])
})

test('validar_bien: los numeros que llegan como texto de los inputs tambien son validos', () => {
	assert.deepEqual(util().validar_bien(formulario_valido({ origin_value: '1200000', useful_life_months: '60', residual_value: '' })), [])
})

test('validar_bien: todo vacio devuelve los seis textos exactos de la API, en el mismo orden', () => {
	const errores = util().validar_bien({
		name: '',
		fixed_asset_category_id: null,
		acquired_at: '',
		origin_value: 0,
		useful_life_months: 0,
		residual_value: -1,
	})
	assert.deepEqual(errores, [TEXTOS.nombre, TEXTOS.rubro, TEXTOS.fecha, TEXTOS.origen, TEXTOS.vida, TEXTOS.residual])
})

test('validar_bien: cada dato invalido por separado da su texto exacto', () => {
	assert.deepEqual(util().validar_bien(formulario_valido({ name: '   ' })), [TEXTOS.nombre])
	assert.deepEqual(util().validar_bien(formulario_valido({ fixed_asset_category_id: null })), [TEXTOS.rubro])
	assert.deepEqual(util().validar_bien(formulario_valido({ acquired_at: '' })), [TEXTOS.fecha])
	assert.ok(util().validar_bien(formulario_valido({ origin_value: 0 })).indexOf(TEXTOS.origen) !== -1)
	assert.ok(util().validar_bien(formulario_valido({ origin_value: -500 })).indexOf(TEXTOS.origen) !== -1)
	assert.deepEqual(util().validar_bien(formulario_valido({ useful_life_months: 0 })), [TEXTOS.vida])
	assert.deepEqual(util().validar_bien(formulario_valido({ useful_life_months: 12.5 })), [TEXTOS.vida])
	assert.deepEqual(util().validar_bien(formulario_valido({ residual_value: -1 })), [TEXTOS.residual])
})

test('validar_bien: el residual igual o mayor al origen es invalido', () => {
	assert.deepEqual(util().validar_bien(formulario_valido({ residual_value: 1200000 })), [TEXTOS.residual])
	assert.deepEqual(util().validar_bien(formulario_valido({ residual_value: 1500000 })), [TEXTOS.residual])
	assert.deepEqual(util().validar_bien(formulario_valido({ residual_value: 1199999.99 })), [])
})

// --- armar_payload_bien -----------------------------------------------------------------------------

test('armar_payload_bien: numeros como numeros, textos sin espacios y vacios como null', () => {
	assert.deepEqual(
		util().armar_payload_bien({
			name: '  Freezer horizontal ',
			identification: ' FZ-0001 ',
			fixed_asset_category_id: '3',
			acquired_at: '2027-01-01',
			origin_value: '1200000',
			useful_life_months: '60',
			residual_value: '',
			notes: '   ',
		}),
		{
			name: 'Freezer horizontal',
			identification: 'FZ-0001',
			fixed_asset_category_id: 3,
			acquired_at: '2027-01-01',
			origin_value: 1200000,
			useful_life_months: 60,
			residual_value: 0,
			notes: null,
		}
	)
})

// --- validar_baja y armar_payload_baja (CA9 / CA17) ----------------------------------------------

test('validar_baja: una baja valida (venta con precio) no devuelve errores', () => {
	assert.deepEqual(
		util().validar_baja({ date: '2027-07-15', type: 'sale', price: 1000000 }, { acquired_at: '2027-01-01', disposed_at: null }),
		[]
	)
	assert.deepEqual(
		util().validar_baja({ date: '2027-04-10', type: 'write_off', price: '' }, { acquired_at: '2027-01-01', disposed_at: null }),
		[]
	)
})

test('validar_baja: la fecha anterior al alta da el texto exacto con la fecha de alta en dd/mm/aaaa', () => {
	assert.deepEqual(
		util().validar_baja({ date: '2026-12-31', type: 'write_off' }, { acquired_at: '2027-01-01', disposed_at: null }),
		['La fecha de baja no puede ser anterior a la fecha de alta (01/01/2027).']
	)
})

test('validar_baja: una venta sin precio pide el precio; una baja sin venta no', () => {
	assert.deepEqual(
		util().validar_baja({ date: '2027-07-15', type: 'sale', price: '' }, { acquired_at: '2027-01-01', disposed_at: null }),
		['Poné el precio de venta.']
	)
	assert.deepEqual(
		util().validar_baja({ date: '2027-07-15', type: 'sale' }, { acquired_at: '2027-01-01', disposed_at: null }),
		['Poné el precio de venta.']
	)
})

test('validar_baja: un bien ya dado de baja no se vuelve a dar de baja', () => {
	assert.deepEqual(
		util().validar_baja({ date: '2027-07-20', type: 'write_off' }, { acquired_at: '2027-01-01', disposed_at: '2027-07-15' }),
		['El bien ya está dado de baja.']
	)
})

test('validar_baja: con fecha anterior al alta y venta sin precio devuelve los dos textos, en ese orden', () => {
	assert.deepEqual(
		util().validar_baja({ date: '2026-06-01', type: 'sale', price: '' }, { acquired_at: '2027-01-01', disposed_at: null }),
		['La fecha de baja no puede ser anterior a la fecha de alta (01/01/2027).', 'Poné el precio de venta.']
	)
})

test('armar_payload_baja: una baja sin venta NO manda price aunque el formulario tenga un precio de antes', () => {
	const payload = util().armar_payload_baja({ date: '2027-04-10', type: 'write_off', price: '500000', notes: ' Se rompio el compresor ' })
	assert.equal('price' in payload, false)
	assert.equal(payload.date, '2027-04-10')
	assert.equal(payload.type, 'write_off')
	assert.equal(payload.notes, 'Se rompio el compresor')
})

test('armar_payload_baja: una venta manda el precio como numero', () => {
	const payload = util().armar_payload_baja({ date: '2027-07-15', type: 'sale', price: '1000000', notes: '' })
	assert.equal(payload.price, 1000000)
	assert.equal(payload.type, 'sale')
	assert.equal(payload.date, '2027-07-15')
})

// --- cuota_mensual -----------------------------------------------------------------------------------

test('cuota_mensual: 1.200.000 en 60 meses sin residual es 20.000', () => {
	assert.equal(util().cuota_mensual(1200000, 0, 60), 20000)
})

test('cuota_mensual: 1.000.000 en 36 meses redondea a 27.777,78', () => {
	assert.equal(util().cuota_mensual(1000000, 0, 36), 27777.78)
})

test('cuota_mensual: descuenta el residual y acepta numeros como texto', () => {
	assert.equal(util().cuota_mensual(500000, 50000, 24), 18750)
	assert.equal(util().cuota_mensual('500000', '50000', '24'), 18750)
})

test('cuota_mensual: sin vida util valida devuelve 0 (no divide por cero)', () => {
	assert.equal(util().cuota_mensual(1200000, 0, 0), 0)
	assert.equal(util().cuota_mensual(1200000, 0, ''), 0)
})

// --- meses_para_amortizar -----------------------------------------------------------------------------

test('meses_para_amortizar: del mes anterior hacia atras, nunca el mes en curso', () => {
	assert.deepEqual(util().meses_para_amortizar('2027-02-10', 3), ['2027-01', '2026-12', '2026-11'])
	assert.deepEqual(util().meses_para_amortizar('2027-03-01', 1), ['2027-02'])
	assert.deepEqual(util().meses_para_amortizar('2027-01-15', 2), ['2026-12', '2026-11'])
})

// --- etiqueta_estado -----------------------------------------------------------------------------------

test('etiqueta_estado: vigente, vendido y dado de baja tienen textos distintos y no vacios', () => {
	const vigente = util().etiqueta_estado({ disposed_at: null, disposal_type: null })
	const vendido = util().etiqueta_estado({ disposed_at: '2027-07-15', disposal_type: 'sale' })
	const baja = util().etiqueta_estado({ disposed_at: '2027-04-10', disposal_type: 'write_off' })
	;[vigente, vendido, baja].forEach(texto => {
		assert.equal(typeof texto, 'string')
		assert.notEqual(texto.trim(), '')
	})
	assert.equal(new Set([vigente, vendido, baja]).size, 3)
})

// --- store de contabilidad: roles y origenes nuevos --------------------------------------------------

test('etiqueta_de_origen: los dos origenes contables nuevos tienen nombre en castellano y su numero', () => {
	const modulo = store_de_contabilidad()
	assert.equal(modulo.etiqueta_de_origen('fixed_asset_depreciation_runs', 5), 'Amortización de bienes de uso #5')
	assert.equal(modulo.etiqueta_de_origen('fixed_assets', 7), 'Baja de bien de uso #7')
})

test('etiqueta_de_rol: los cinco roles nuevos tienen nombre en castellano (no el slug)', () => {
	const modulo = store_de_contabilidad()
	const roles = ['fixed_assets', 'accumulated_depreciation', 'depreciation_expense', 'fixed_asset_disposal_result', 'fixed_asset_sale_receivable']
	roles.forEach(rol => {
		const nombre = modulo.etiqueta_de_rol(rol)
		assert.notEqual(nombre, rol, 'El rol ' + rol + ' se muestra con su slug: falta el nombre en castellano')
		assert.notEqual(String(nombre).trim(), '')
	})
})
