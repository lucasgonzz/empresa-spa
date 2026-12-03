// Reglas puras de "Fórmulas y producción" (misión formulas-produccion-lotes, bloque a2a, CA21):
// src/utils/formulas_produccion.js — filtro de unidades por magnitud, formato de cantidades
// ("0,50 l"), armado de los cuerpos de la API (con client_token y lotes elegidos), lectura de la
// vista previa y texto de avisos, faltantes y trazabilidad de producción.
//
// Ejecutar con: node --test tests/formulas-produccion.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const f = cargar('utils/formulas_produccion.js')

// --- Unidades por magnitud ---------------------------------------------------------------------

test('un insumo de peso solo ofrece mg, g, kg e "igual que el insumo"', () => {
	const claves = f.unidades_para_magnitud('mass').map((u) => u.key)
	assert.deepEqual(claves, ['mg', 'g', 'kg', 'same'])
})

test('un insumo de volumen ofrece ml, cc, l; uno de longitud, cm y m', () => {
	assert.deepEqual(f.unidades_para_magnitud('volume').map((u) => u.key), ['ml', 'cc', 'l', 'same'])
	assert.deepEqual(f.unidades_para_magnitud('length').map((u) => u.key), ['cm', 'm', 'same'])
})

test('un insumo sin magnitud (rollo, par) o por unidad solo admite "igual que el insumo"', () => {
	assert.deepEqual(f.unidades_para_magnitud(null).map((u) => u.key), ['same'])
	assert.deepEqual(f.unidades_para_magnitud('unit').map((u) => u.key), ['same'])
})

test('magnitud_de_unidad_medida: usa la columna y, si falta, deduce por el nombre sin tildes', () => {
	assert.equal(f.magnitud_de_unidad_medida({ name: 'Kilo', magnitude: 'mass' }), 'mass')
	assert.equal(f.magnitud_de_unidad_medida({ name: 'Litro' }), 'volume')
	assert.equal(f.magnitud_de_unidad_medida({ name: 'Centímetro' }), 'length')
	assert.equal(f.magnitud_de_unidad_medida({ name: 'KG' }), 'mass')
	assert.equal(f.magnitud_de_unidad_medida({ name: 'Rollo' }), null)
	assert.equal(f.magnitud_de_unidad_medida(null), null)
})

test('unidad_inicial_para_magnitud y unidad_es_valida_para', () => {
	assert.equal(f.unidad_inicial_para_magnitud('mass'), 'g')
	assert.equal(f.unidad_inicial_para_magnitud('volume'), 'ml')
	assert.equal(f.unidad_inicial_para_magnitud(null), 'same')
	assert.equal(f.unidad_es_valida_para('g', 'volume'), false)
	assert.equal(f.unidad_es_valida_para('ml', 'volume'), true)
	assert.equal(f.unidad_es_valida_para('same', null), true)
})

// --- Formato -----------------------------------------------------------------------------------

test('formatear_cantidad: coma decimal, mínimo 2 decimales, máximo 4, unidad pegada', () => {
	assert.equal(f.formatear_cantidad(0.5, 'l'), '0,50 l')
	assert.equal(f.formatear_cantidad('17.4', 'l'), '17,40 l')
	assert.equal(f.formatear_cantidad(0.0075, 'kg'), '0,0075 kg')
	assert.equal(f.formatear_cantidad(0.015, 'kg'), '0,015 kg')
	assert.equal(f.formatear_cantidad(1250), '1.250,00')
	assert.equal(f.formatear_cantidad(null, 'l'), '')
	assert.equal(f.formatear_cantidad('abc', 'l'), '')
})

test('formatear_plata: dos decimales, punto de miles y signo de pesos', () => {
	assert.equal(f.formatear_plata(2659.25), '$ 2.659,25')
	assert.equal(f.formatear_plata('31746'), '$ 31.746,00')
	assert.equal(f.formatear_plata(null), '')
})

test('fecha_corta pasa AAAA-MM-DD (o datetime) a DD/MM/AAAA', () => {
	assert.equal(f.fecha_corta('2027-06-30'), '30/06/2027')
	assert.equal(f.fecha_corta('2027-01-10T00:00:00.000000Z'), '10/01/2027')
	assert.equal(f.fecha_corta(null), '')
})

test('leer_numero acepta coma decimal', () => {
	assert.equal(f.leer_numero('2,5'), 2.5)
	assert.equal(f.leer_numero(3), 3)
	assert.ok(isNaN(f.leer_numero('')))
})

// --- Cuerpos de la API -------------------------------------------------------------------------

test('armar_payload_formula manda números y la unidad de cada insumo', () => {
	const payload = f.armar_payload_formula({
		article_id: 9,
		yield_amount: '2',
		waste_percentage: '',
		fixed_cost_percentage: '10',
		inputs: [
			{ article_id: 1, formula_amount: '2900', formula_unit: 'ml' },
			{ article_id: 2, formula_amount: 800, formula_unit: 'g' },
			{ article_id: 3, formula_amount: 15 },
		],
	})
	assert.equal(payload.article_id, 9)
	assert.equal(payload.yield_amount, 2)
	assert.equal(payload.waste_percentage, 0)
	assert.equal(payload.fixed_cost_percentage, 10)
	assert.deepEqual(payload.inputs[0], { article_id: 1, formula_amount: 2900, formula_unit: 'ml' })
	assert.equal(payload.inputs[2].formula_unit, 'same')
})

test('problemas_de_la_formula detecta lo que falta antes de ir a la API', () => {
	assert.equal(f.problemas_de_la_formula({ article_id: 9, yield_amount: 2, inputs: [{ article_id: 1, formula_amount: 5 }] }).length, 0)
	const vacia = f.problemas_de_la_formula({ yield_amount: 0, inputs: [] })
	assert.equal(vacia.length, 3)
	const sin_cantidad = f.problemas_de_la_formula({ article_id: 9, yield_amount: 1, inputs: [{ article_id: 1, name: 'Leche', formula_amount: '' }] })
	assert.deepEqual(sin_cantidad, ['Indicá la cantidad de Leche.'])
})

test('generar_client_token entra en las 40 columnas de la API y cambia cada vez', () => {
	const a = f.generar_client_token()
	const b = f.generar_client_token()
	assert.ok(a.length <= 40)
	assert.notEqual(a, b)
})

test('armar_payload_orden lleva el client_token, omite lo vacío y manda solo los lotes elegidos', () => {
	const payload = f.armar_payload_orden(
		{ recipe_id: 7, amount: '12', address_id: 3, to_address_id: 3, production_date: '2026-12-01', lot_code: '', expiration_date: '', obtained_amount: '', allow_missing_stock: false },
		{ 10: 55, 11: 0, 12: null },
		'tok-1'
	)
	assert.equal(payload.recipe_id, 7)
	assert.equal(payload.amount, 12)
	assert.equal(payload.client_token, 'tok-1')
	assert.equal(payload.production_date, '2026-12-01')
	assert.equal(payload.allow_missing_stock, false)
	assert.equal('lot_code' in payload, false)
	assert.equal('expiration_date' in payload, false)
	assert.equal('obtained_amount' in payload, false)
	assert.deepEqual(payload.inputs, [{ article_id: 10, article_lot_id: 55 }])
})

test('armar_payload_orden manda la cantidad obtenida real y el "confirmar igual"', () => {
	const payload = f.armar_payload_orden({ recipe_id: 7, amount: 12, obtained_amount: '11', lot_code: 'L-1', allow_missing_stock: true }, {}, 'tok-2')
	assert.equal(payload.obtained_amount, 11)
	assert.equal(payload.lot_code, 'L-1')
	assert.equal(payload.allow_missing_stock, true)
	assert.deepEqual(payload.inputs, [])
})

// --- Vista previa ------------------------------------------------------------------------------

const respuesta_vista_previa = {
	tandas: 6,
	inputs: [
		{
			article_id: 1, formula_amount: 2900, formula_unit: 'ml', exact_amount: 17.4, amount: 17.4,
			lots: [
				{ article_lot_id: 101, code: 'L1', expiration_date: '2027-01-10', amount: 3 },
				{ article_lot_id: 102, code: 'L2', expiration_date: '2027-01-20', amount: 14.4 },
			],
			shortage: 0.5, cost: 20010,
		},
		{ article_id: 2, formula_amount: 800, formula_unit: 'g', exact_amount: 4.8, amount: 4.8, lots: [], shortage: 0, cost: 7200 },
	],
	materials_cost: 28860, total_cost: 31746, unit_cost: 2645.5,
	lot_code: 'L-20270101-01', expiration_date: '2027-06-30',
	warnings: ['Estabilizante: se descuentan 0,01 kg en lugar de 0,0075 kg (el stock se guarda con 2 decimales). Para dosis chicas, cargá el insumo en gramos.'],
	errors: [],
}
const articulos = { 1: { name: 'Leche', unit_name: 'Litro' }, 2: { name: 'Azúcar', unit_name: 'Kilo' } }

test('normalizar_vista_previa deja nombres, lotes propuestos y totales', () => {
	const vp = f.normalizar_vista_previa(respuesta_vista_previa, articulos)
	assert.equal(vp.tandas, 6)
	assert.equal(vp.inputs[0].name, 'Leche')
	assert.equal(vp.inputs[0].lots.length, 2)
	assert.equal(vp.inputs[0].lots[1].code, 'L2')
	assert.equal(vp.unit_cost, 2645.5)
	assert.equal(vp.lot_code, 'L-20270101-01')
	assert.equal(vp.warnings.length, 1)
})

test('faltantes_de_vista_previa nombra el insumo y la cantidad que falta', () => {
	const vp = f.normalizar_vista_previa(respuesta_vista_previa, articulos)
	assert.deepEqual(f.faltantes_de_vista_previa(vp), ['Leche: faltan 0,50 litro'])
})

test('puede_confirmarse: con faltante pide "confirmar igual"; con error nunca', () => {
	const con_faltante = f.normalizar_vista_previa(respuesta_vista_previa, articulos)
	assert.equal(f.puede_confirmarse(null, false), false)
	assert.equal(f.puede_confirmarse(con_faltante, false), false)
	assert.equal(f.puede_confirmarse(con_faltante, true), true)

	const con_error = f.normalizar_vista_previa(Object.assign({}, respuesta_vista_previa, { errors: ['Colorante: la cantidad a descontar (0,002 kg) es menor que 0,01 kg.'] }), articulos)
	assert.equal(f.puede_confirmarse(con_error, true), false)

	const sin_problemas = f.normalizar_vista_previa(Object.assign({}, respuesta_vista_previa, { inputs: [respuesta_vista_previa.inputs[1]] }), articulos)
	assert.equal(f.puede_confirmarse(sin_problemas, false), true)
})

test('mensaje_de_error toma el message del 422 de la API', () => {
	assert.equal(f.mensaje_de_error({ response: { data: { message: 'Faltan insumos: Leche 0,50 l.' } } }), 'Faltan insumos: Leche 0,50 l.')
	assert.ok(f.mensaje_de_error({}).length > 0)
})

// --- Lecturas de fórmulas y órdenes ------------------------------------------------------------

test('normalizar_formula lee los insumos con su unidad de fórmula', () => {
	const formula = f.normalizar_formula({
		id: 4, article_id: 9, yield_amount: '2.0000', waste_percentage: '0.0000', fixed_cost_percentage: '10.0000',
		article: { id: 9, name: 'Balde helado DDL' },
		inputs: [{ article_id: 1, name: 'Leche', formula_amount: '2900.0000', formula_unit: 'ml' }],
	})
	assert.equal(formula.article_name, 'Balde helado DDL')
	assert.equal(formula.inputs[0].formula_unit, 'ml')
	assert.equal(formula.yield_amount, '2.0000')
})

test('normalizar_orden marca como anulada la que tiene fecha de anulación', () => {
	const viva = f.normalizar_orden({ id: 1, run_number: 1, article: { name: 'Balde' }, obtained_amount: '12.0000', total_cost: '31746.00', unit_cost: '2645.5000', inputs: [] })
	assert.equal(viva.anulada, false)
	assert.equal(viva.estado, 'Confirmada')
	assert.equal(viva.article_name, 'Balde')
	assert.equal(viva.unit_cost, 2645.5)
	const anulada = f.normalizar_orden({ id: 2, run_number: 2, canceled_at: '2026-12-02 10:00:00', inputs: [] })
	assert.equal(anulada.anulada, true)
	assert.equal(anulada.estado, 'Anulada')
})

// --- Trazabilidad de producción ----------------------------------------------------------------

test('descripcion_de_trazabilidad_de_produccion cuenta de dónde vino y a dónde fue', () => {
	assert.equal(f.descripcion_de_trazabilidad_de_produccion({ tipo: 'produccion', run_number: 1 }), 'Producción — orden N° 1')
	assert.equal(
		f.descripcion_de_trazabilidad_de_produccion({ tipo: 'consumo_produccion', run_number: 1, product_name: 'Balde helado DDL', product_lot_code: 'L-20261201-01' }),
		'Se usó en la orden N° 1: Balde helado DDL (lote L-20261201-01)'
	)
	assert.equal(f.descripcion_de_trazabilidad_de_produccion({ tipo: 'venta' }), '')
})

// --- Insumos en bulto y lotes para elegir (ronda 2) --------------------------------------------

test('cantidad_con_etiqueta usa la etiqueta y la equivalencia que manda la API', () => {
	assert.equal(
		f.cantidad_con_etiqueta(0.032, { stock_unit: 'bolsa (25 kg)', stock_equivalent: '0,80 kg', unit_name: 'Kilo', medida: 25 }),
		'0,032 bolsa (25 kg) (0,80 kg)'
	)
	assert.equal(
		f.cantidad_con_etiqueta(0.032, { stock_unit: 'bolsa (25 kg)', stock_equivalent: { amount: 0.8, unit: 'kg' }, unit_name: 'Kilo', medida: 25 }),
		'0,032 bolsa (25 kg) (0,80 kg)'
	)
})

test('cantidad_con_etiqueta calcula la equivalencia con la medida cuando la API no la manda', () => {
	assert.equal(f.cantidad_con_etiqueta(0.032, { unit_name: 'Kilo', medida: 25 }), '0,032 kilo (0,80 kilo)')
})

test('cantidad_con_etiqueta no agrega equivalencia si el insumo no es un bulto', () => {
	assert.equal(f.cantidad_con_etiqueta(2.9, { unit_name: 'Litro' }), '2,90 litro')
	assert.equal(f.cantidad_con_etiqueta(2.9, { unit_name: 'Litro', medida: 1 }), '2,90 litro')
	assert.equal(f.cantidad_con_etiqueta(2.9, { stock_unit: 'l', unit_name: 'Litro' }), '2,90 l')
	assert.equal(f.cantidad_con_etiqueta(null, { stock_unit: 'l' }), '')
})

test('la vista previa lee la etiqueta de stock y los lotes con saldo del depósito de la orden', () => {
	const vp = f.normalizar_vista_previa({
		inputs: [{
			article_id: 1, amount: 17.4, shortage: 0.5, lots: [], stock_unit: 'l',
			lot_options: [
				{ article_lot_id: 101, code: 'L1', expiration_date: '2027-01-10', balance: 3 },
				{ article_lot_id: 102, code: null, expiration_date: null, balance: 40 },
			],
		}],
	}, { 1: { name: 'Leche', unit_name: 'Litro', medida: 1 } })
	assert.equal(vp.inputs[0].stock_unit, 'l')
	assert.deepEqual(vp.inputs[0].lot_options[0], { id: 101, code: 'L1', expiration_date: '2027-01-10', saldo: 3 })
	assert.equal(vp.inputs[0].lot_options[1].code, 'Sin identificar')
	assert.deepEqual(f.faltantes_de_vista_previa(vp), ['Leche: faltan 0,50 l'])
})

// --- Faltante de un insumo por bulto (ronda 3) -------------------------------------------------

test('el faltante de un insumo por bulto muestra la equivalencia de lo que falta, no de lo que se descuenta', () => {
	const respuesta = {
		inputs: [{
			article_id: 5, amount: 12.8, shortage: 2.8, lots: [],
			stock_unit: 'u. de 25 kg', stock_equivalent: '320,00 kg', shortage_equivalent: '70,00 kg',
		}],
	}
	const vp = f.normalizar_vista_previa(respuesta, { 5: { name: 'Harina', unit_name: 'Kilo', medida: 25 } })
	assert.equal(vp.inputs[0].shortage_equivalent, '70,00 kg')
	assert.deepEqual(f.faltantes_de_vista_previa(vp), ['Harina: faltan 2,80 u. de 25 kg (70,00 kg)'])
})

test('sin shortage_equivalent el faltante calcula la equivalencia con medida sobre el faltante', () => {
	const respuesta = { inputs: [{ article_id: 5, amount: 12.8, shortage: 2.8, lots: [], stock_unit: 'u. de 25 kg', stock_equivalent: '320,00 kg' }] }
	const vp = f.normalizar_vista_previa(respuesta, { 5: { name: 'Harina', unit_name: 'Kilo', medida: 25 } })
	assert.deepEqual(f.faltantes_de_vista_previa(vp), ['Harina: faltan 2,80 u. de 25 kg (70,00 kilo)'])
})

test('texto_de_faltante lo usa también el renglón de la tabla', () => {
	const vp = f.normalizar_vista_previa({ inputs: [{ article_id: 5, amount: 1, shortage: 2.8, lots: [], stock_unit: 'u.', shortage_equivalent: '70,00 kg' }] }, { 5: { name: 'Harina' } })
	assert.equal(f.texto_de_faltante(vp.inputs[0]), '2,80 u. (70,00 kg)')
})
