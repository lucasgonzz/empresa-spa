// Ronda 2 de revisión de "Facturas de crédito MiPyME" (misión fce-mipyme):
//  - "Ver venta" abre la venta de la fila (show_model('sale', sale_id)), no el listado general;
//  - los importes se muestran con el símbolo de la moneda de cada fila y el resumen no mezcla monedas;
//  - "hoy" es la fecha LOCAL, no la de UTC.
//
// Contrato con empresa-api: tests/Feature/FceMipyme/9_Ronda_2_memoria_y_monedas_Test.php.
// Ejecutar con: node --test tests/facturas-de-credito-ronda2.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

function util() {
	return cargar('utils/facturas_de_credito.js')
}

test('ver_venta: abre la venta de la fila con show_model', () => {
	const tabla = cargar('components/facturas-de-credito/TablaDeFacturas.vue').default
	const llamadas = []
	const contexto = { show_model: (modelo, id) => llamadas.push([modelo, id]) }
	tabla.methods.ver_venta.call(contexto, { id: 3, sale_id: 77 })
	assert.deepEqual(llamadas, [['sale', 77]])
})

test('ver_venta: una fila sin venta no abre nada', () => {
	const tabla = cargar('components/facturas-de-credito/TablaDeFacturas.vue').default
	const llamadas = []
	const contexto = { show_model: (modelo, id) => llamadas.push([modelo, id]) }
	tabla.methods.ver_venta.call(contexto, { id: 3, sale_id: null })
	assert.deepEqual(llamadas, [])
})

test('simbolo_de_moneda: pesos, dólares y códigos desconocidos', () => {
	const u = util()
	assert.equal(u.simbolo_de_moneda('PES'), '$')
	assert.equal(u.simbolo_de_moneda('DOL'), 'US$')
	assert.equal(u.simbolo_de_moneda('EUR'), 'EUR')
	assert.equal(u.simbolo_de_moneda(null), '$')
	assert.equal(u.simbolo_de_moneda(''), '$')
})

test('importes_de_alerta: un renglón por moneda, pesos primero, sin mezclar', () => {
	const resumen = {
		overdue: { count: 2, amount: 1500000 },
		by_currency: {
			DOL: { overdue: { count: 1, amount: 1000 }, due_soon: { count: 0, amount: 0 } },
			PES: { overdue: { count: 1, amount: 1500000 }, due_soon: { count: 0, amount: 0 } },
		},
	}
	assert.deepEqual(util().importes_de_alerta(resumen, 'overdue'), [
		{ moneda: 'PES', simbolo: '$', count: 1, amount: 1500000 },
		{ moneda: 'DOL', simbolo: 'US$', count: 1, amount: 1000 },
	])
})

test('importes_de_alerta: las monedas sin facturas en esa alerta no aparecen y las alertas sin importe devuelven vacío', () => {
	const resumen = {
		by_currency: {
			PES: { overdue: { count: 0, amount: 0 }, due_soon: { count: 2, amount: 50 } },
			DOL: { overdue: { count: 0, amount: 0 }, due_soon: { count: 0, amount: 0 } },
		},
	}
	assert.deepEqual(util().importes_de_alerta(resumen, 'overdue'), [])
	assert.deepEqual(util().importes_de_alerta(resumen, 'due_soon'), [{ moneda: 'PES', simbolo: '$', count: 2, amount: 50 }])
	assert.deepEqual(util().importes_de_alerta(resumen, 'acceptance_soon'), [])
	assert.deepEqual(util().importes_de_alerta({}, 'overdue'), [])
})

test('fecha_de_hoy: usa los componentes locales de la fecha, no UTC', () => {
	// 23:30 locales del 3/12: en UTC-3 ya es el 4/12 en UTC; la fecha local sigue siendo el 3.
	assert.equal(util().fecha_de_hoy(new Date(2026, 11, 3, 23, 30)), '2026-12-03')
	assert.equal(util().fecha_de_hoy(new Date(2026, 0, 5, 0, 10)), '2026-01-05')
	assert.match(util().fecha_de_hoy(), /^\d{4}-\d{2}-\d{2}$/)
})
