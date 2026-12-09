// Importaciones (d3), ronda 2: validar_despacho exige cantidad y FOB mayores a cero por renglon y el tipo de cambio
// propio de cada gasto en dolares de un despacho en pesos, con los MISMOS textos que la API; armar_payload manda el
// tipo de cambio del gasto. Ejecutar con: node --test tests/importaciones-ronda2.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

function util() {
	return cargar('utils/importaciones.js')
}

function formulario(cambios) {
	return Object.assign({
		provider_id: 7, moneda_id: 2, exchange_rate: 1000,
		items: [{ article_id: 11, name: 'Cacao en polvo', amount: 100, fob_unit: 80 }],
		costs: [],
	}, cambios || {})
}

test('validar_despacho: un renglon con cantidad o FOB en cero nombra al articulo', () => {
	const texto = 'Cacao en polvo: la cantidad y el FOB tienen que ser mayores a cero.'
	assert.deepEqual(util().validar_despacho(formulario({ items: [{ article_id: 11, name: 'Cacao en polvo', amount: 0, fob_unit: 80 }] })), [texto])
	assert.deepEqual(util().validar_despacho(formulario({ items: [{ article_id: 11, name: 'Cacao en polvo', amount: '100', fob_unit: '' }] })), [texto])
})

test('validar_despacho: un gasto en dolares de un despacho en pesos pide su tipo de cambio', () => {
	const gasto = { type: 'freight', moneda_id: 2, exchange_rate: '', amount: 1000 }
	const en_pesos = { moneda_id: 1, exchange_rate: '' }
	assert.deepEqual(util().validar_despacho(formulario(Object.assign({ costs: [gasto] }, en_pesos))), ['Indicá el tipo de cambio del gasto en dólares «Flete».'])
	assert.deepEqual(util().validar_despacho(formulario(Object.assign({ costs: [Object.assign({}, gasto, { exchange_rate: '1000' })] }, en_pesos))), [])
})

test('validar_despacho: en un despacho en dolares el gasto en dolares usa el del despacho', () => {
	assert.deepEqual(util().validar_despacho(formulario({ costs: [{ type: 'freight', moneda_id: 2, exchange_rate: '', amount: 1000 }] })), [])
})

test('armar_payload: el gasto lleva su tipo de cambio como numero (o null)', () => {
	const payload = util().armar_payload(formulario({ costs: [{ type: 'freight', moneda_id: '2', exchange_rate: '1100', amount: '1000' }, { type: 'other', moneda_id: 1, exchange_rate: '', amount: 5 }] }))
	assert.strictEqual(payload.costs[0].exchange_rate, 1100)
	assert.strictEqual(payload.costs[1].exchange_rate, null)
})
