// Reglas puras de "Producción desde pedidos" (misión produccion-desde-pedidos, bloque a2b, CA19):
// src/utils/formulas_produccion.js — cuerpo del pedido de planificación (con client_token de hasta
// 32 caracteres y cantidades editadas), lectura del análisis de producción (a producir, faltante,
// productos sin fórmula y con variantes), texto del margen contra precio, ruta del parte de
// producción y estado "Planificada" de una orden abierta.
//
// Contrato de las funciones nuevas (el PLAN no fija los nombres: los fijan estos tests):
//   armar_payload_plan(sale_ids, production_date, productos, client_token)
//   generar_client_token_de_plan()
//   normalizar_analisis(datos)
//   texto_de_margen(margen)
//   aviso_de_margen(margen, margen_minimo)
//   ruta_del_parte(orden_id, del_dia)
//   normalizar_orden(modelo)           (ya existe: suma el estado "Planificada")
//   armar_payload_orden(...)           (ya existe: suma `planned_run_id`)
//   armar_payload_formula(...)         (ya existe: suma `cost_follows_formula` y `min_margin_percentage`)
//
// Ejecutar con: node --test tests/produccion-desde-pedidos.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const f = cargar('utils/formulas_produccion.js')

// --- Cuerpo del pedido de planificación --------------------------------------------------------

test('armar_payload_plan manda las ventas, la fecha, el token y solo las cantidades que se editaron', () => {
	const productos = [
		{ recipe_id: 1, to_produce: 16, a_producir: '20' },
		{ recipe_id: 2, to_produce: 25, a_producir: '0' },
		{ recipe_id: 3, to_produce: 5, a_producir: '5' },
	]
	const payload = f.armar_payload_plan([10, 11], '2027-01-02', productos, 'plan-abc')
	assert.deepEqual(payload.sale_ids, [10, 11])
	assert.equal(payload.production_date, '2027-01-02')
	assert.equal(payload.client_token, 'plan-abc')
	/* El 0 se manda (es "no producir este"); lo que no se tocó no se manda. */
	assert.deepEqual(payload.items, [
		{ recipe_id: 1, amount: 20 },
		{ recipe_id: 2, amount: 0 },
	])
})

test('armar_payload_plan sin ediciones no manda items y sin fecha no manda production_date', () => {
	const payload = f.armar_payload_plan([10], '', [{ recipe_id: 1, to_produce: 16, a_producir: '16' }], 'plan-abc')
	assert.equal('items' in payload, false)
	assert.equal('production_date' in payload, false)
	assert.deepEqual(payload.sale_ids, [10])
})

test('armar_payload_plan acepta la coma decimal y corta el token a 32 caracteres', () => {
	const payload = f.armar_payload_plan([10], '2027-01-02', [{ recipe_id: 1, to_produce: 16, a_producir: '17,5' }], 'x'.repeat(40))
	assert.deepEqual(payload.items, [{ recipe_id: 1, amount: 17.5 }])
	assert.equal(payload.client_token.length, 32)
})

test('generar_client_token_de_plan entra en los 32 caracteres que admite la API y cambia cada vez', () => {
	const a = f.generar_client_token_de_plan()
	const b = f.generar_client_token_de_plan()
	assert.ok(a.length <= 32)
	assert.ok(a.startsWith('plan-'))
	assert.notEqual(a, b)
})

test('armar_payload_orden manda planned_run_id para producir una planificada y no lo manda si no hay', () => {
	const planificada = f.armar_payload_orden({ recipe_id: 7, amount: 16, planned_run_id: 3 }, {}, 'tok-1')
	assert.equal(planificada.planned_run_id, 3)
	assert.equal(planificada.recipe_id, 7)
	const manual = f.armar_payload_orden({ recipe_id: 7, amount: 16 }, {}, 'tok-2')
	assert.equal('planned_run_id' in manual, false)
})

test('armar_payload_formula manda la opción de costo automático y el margen mínimo', () => {
	const con_opcion = f.armar_payload_formula({
		article_id: 9, yield_amount: 2, waste_percentage: 0, fixed_cost_percentage: 10,
		cost_follows_formula: true, min_margin_percentage: '35',
		inputs: [{ article_id: 1, formula_amount: 5, formula_unit: 'g' }],
	})
	assert.equal(con_opcion.cost_follows_formula, 1)
	assert.equal(con_opcion.min_margin_percentage, 35)

	const sin_opcion = f.armar_payload_formula({
		article_id: 9, yield_amount: 2, cost_follows_formula: false, min_margin_percentage: '',
		inputs: [{ article_id: 1, formula_amount: 5, formula_unit: 'g' }],
	})
	assert.equal(sin_opcion.cost_follows_formula, 0)
	assert.equal(sin_opcion.min_margin_percentage, null)
})

// --- Análisis de producción --------------------------------------------------------------------

const ANALISIS_DE_LA_API = {
	products: [
		{
			recipe_id: 1, article_id: 100, article_name: 'Balde helado DDL', pending: '28.00', stock_available: '12.00', planned: '0.00',
			to_produce: '16.00', batch_count: '8.000000', unit_cost: '2659.25',
			sales: [{ sale_id: 10, num: 5, client_name: 'Heladería Sur', pending: '20.00' }, { sale_id: 11, num: 6, client_name: 'Heladería Centro', pending: '8.00' }],
		},
	],
	without_formula: [{ article_id: 300, name: 'Cucurucho', pending: '50.00', stock_available: '100.00' }],
	with_variants: [{ article_id: 200, name: 'Pote chocolate', pending: '3.00', message: 'Los artículos con variantes no se planifican desde pedidos: cargá la orden a mano.' }],
	inputs: [
		{ article_id: 1000, name: 'Leche', amount: '48.20', stock_unit: 'l', stock_available: '43.00', shortage: '5.20' },
		{ article_id: 1001, name: 'Azucar', amount: '18.90', stock_unit: 'kg', stock_available: '50.00', shortage: '0.00' },
	],
	estimated_cost: '90048.00',
	warnings: ['Faltan insumos para producir todo: Leche 5,20 l.'],
}

test('normalizar_analisis lee los productos con números y deja el "a producir" editable igual a lo calculado', () => {
	const analisis = f.normalizar_analisis(ANALISIS_DE_LA_API)
	assert.equal(analisis.productos.length, 1)
	const balde = analisis.productos[0]
	assert.equal(balde.recipe_id, 1)
	assert.equal(balde.article_name, 'Balde helado DDL')
	assert.equal(balde.pending, 28)
	assert.equal(balde.stock_available, 12)
	assert.equal(balde.to_produce, 16)
	assert.equal(balde.batch_count, 8)
	assert.equal(balde.unit_cost, 2659.25)
	assert.equal(Number(balde.a_producir), 16)
	assert.equal(balde.sales.length, 2)
	assert.equal(balde.sales[0].client_name, 'Heladería Sur')
	assert.equal(analisis.estimated_cost, 90048)
	assert.deepEqual(analisis.avisos, ['Faltan insumos para producir todo: Leche 5,20 l.'])
})

test('normalizar_analisis marca el faltante de cada insumo con su texto ("5,20 l") y lo que alcanza', () => {
	const analisis = f.normalizar_analisis(ANALISIS_DE_LA_API)
	const leche = analisis.insumos.filter((i) => i.name == 'Leche')[0]
	const azucar = analisis.insumos.filter((i) => i.name == 'Azucar')[0]
	assert.equal(leche.alcanza, false)
	assert.equal(leche.shortage, 5.2)
	assert.equal(leche.faltante_texto, '5,20 l')
	assert.equal(azucar.alcanza, true)
	assert.equal(azucar.faltante_texto, '')
})

test('normalizar_analisis separa los productos sin fórmula y los renglones con variantes', () => {
	const analisis = f.normalizar_analisis(ANALISIS_DE_LA_API)
	assert.equal(analisis.sin_formula.length, 1)
	assert.equal(analisis.sin_formula[0].name, 'Cucurucho')
	assert.equal(analisis.sin_formula[0].pending, 50)
	assert.equal(analisis.con_variantes.length, 1)
	assert.equal(analisis.con_variantes[0].message, 'Los artículos con variantes no se planifican desde pedidos: cargá la orden a mano.')
})

test('normalizar_analisis tolera una respuesta vacía', () => {
	const analisis = f.normalizar_analisis({})
	assert.deepEqual(analisis.productos, [])
	assert.deepEqual(analisis.insumos, [])
	assert.deepEqual(analisis.sin_formula, [])
	assert.deepEqual(analisis.con_variantes, [])
	assert.deepEqual(analisis.avisos, [])
	assert.equal(analisis.estimated_cost, 0)
})

// --- Margen contra precio ----------------------------------------------------------------------

test('texto_de_margen: porcentaje con coma y símbolo, o "Sin precio de venta"', () => {
	assert.equal(f.texto_de_margen({ margin_percentage: '33.52', below_min_margin: true }), '33,52 %')
	assert.equal(f.texto_de_margen({ margin_percentage: 45.06 }), '45,06 %')
	assert.equal(f.texto_de_margen({ margin_percentage: null, sale_price: null }), 'Sin precio de venta')
	assert.equal(f.texto_de_margen(null), 'Sin precio de venta')
	assert.equal(f.texto_de_margen(undefined), 'Sin precio de venta')
})

test('aviso_de_margen: sólo avisa si está por debajo del mínimo y nombra el mínimo', () => {
	assert.equal(f.aviso_de_margen({ margin_percentage: '33.52', below_min_margin: true }, '35.0000'), 'Por debajo del margen mínimo (35 %)')
	assert.equal(f.aviso_de_margen({ margin_percentage: '45.06', below_min_margin: false }, '35.0000'), '')
	assert.equal(f.aviso_de_margen({ margin_percentage: null, below_min_margin: null }, '35.0000'), '')
	assert.equal(f.aviso_de_margen(null, null), '')
})

// --- Parte de producción -----------------------------------------------------------------------

test('ruta_del_parte: la de una orden y la del día (la pantalla le antepone la URL de la API)', () => {
	assert.equal(f.ruta_del_parte(1), '/production-run/pdf/1')
	assert.equal(f.ruta_del_parte(1, false), '/production-run/pdf/1')
	assert.equal(f.ruta_del_parte(1, true), '/production-run/pdf/1?day=1')
	assert.equal(f.ruta_del_parte(42, true), '/production-run/pdf/42?day=1')
})

// --- Estado de la orden ------------------------------------------------------------------------

test('normalizar_orden: una orden abierta es "Planificada"; cerrada, "Confirmada"; anulada, "Anulada"', () => {
	const planificada = f.normalizar_orden({ id: 1, run_number: 1, article: { name: 'Balde' }, production_batch_status: { slug: 'open', name: 'Abierto' }, planned_amount: '16.0000', inputs: [] })
	assert.equal(planificada.estado, 'Planificada')
	assert.equal(planificada.planificada, true)
	assert.equal(planificada.anulada, false)

	/* Sin el slug (la API a veces manda sólo el nombre del estado). */
	const por_nombre = f.normalizar_orden({ id: 2, run_number: 2, production_batch_status: { name: 'Abierto' }, inputs: [] })
	assert.equal(por_nombre.estado, 'Planificada')

	const cerrada = f.normalizar_orden({ id: 3, run_number: 3, production_batch_status: { slug: 'closed', name: 'Cerrado' }, inputs: [] })
	assert.equal(cerrada.estado, 'Confirmada')
	assert.equal(cerrada.planificada, false)

	const anulada = f.normalizar_orden({ id: 4, run_number: 4, canceled_at: '2027-01-02 10:00:00', production_batch_status: { slug: 'canceled', name: 'Cancelado' }, inputs: [] })
	assert.equal(anulada.estado, 'Anulada')
	assert.equal(anulada.planificada, false)
})

test('normalizar_orden: una orden planificada lleva los pedidos que cubre', () => {
	const orden = f.normalizar_orden({
		id: 1, run_number: 1, production_batch_status: { slug: 'open', name: 'Abierto' }, inputs: [],
		sales: [{ sale_id: 10, num: 5, client_name: 'Heladería Sur', amount: '20.00' }],
	})
	assert.equal(orden.pedidos.length, 1)
	assert.equal(orden.pedidos[0].client_name, 'Heladería Sur')
	assert.equal(orden.pedidos[0].amount, 20)
})
