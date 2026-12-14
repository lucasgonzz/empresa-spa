// Misión venta-en-dolares, ronda 3: moneda nativa del artículo en las filas por defecto de la cuenta híbrida.
// Criterio de la API (PriceTypeHelper::moneda_nativa_del_precio): dólares si el artículo tiene costo en dólares
// y el dueño NO cotiza los precios a pesos; en cualquier otro caso, pesos.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const componente = cargar('components/listado/components/price-type-input/PriceTypeMonedas.vue').default
const MONEDAS = [{ id: 1, name: 'Pesos' }, { id: 2, name: 'Dólares' }]

function abrir({ owner, extensiones = [], cost_in_dollars = 0 }) {
	const lista = { id: 8, pivot: { percentage: 30, final_price: 120, setear_precio_final: 0 } }
	const articulo = { id: 5, cost_in_dollars, price_types: [lista], price_type_monedas: [] }
	return new Vue({
		...componente,
		propsData: { article_price_type: lista },
		computed: { ...componente.computed, owner: () => owner, owner_extencions: () => extensiones },
		beforeCreate() {
			this.$store = { state: { article: { model: Vue.observable(articulo) }, moneda: { models: MONEDAS } } }
		},
	})
}

test('híbrida con costo en dólares: la pivot va a la fila de dólares y los pesos se cotizan desde ella', () => {
	const v = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 0 }, cost_in_dollars: 1 })
	assert.equal(v.local.ptm[2].cotizar_desde_otra_moneda, 0)
	assert.equal(v.local.ptm[2].percentage, 30)
	assert.equal(v.local.ptm[2].final_price, 120)
	assert.equal(v.local.ptm[1].cotizar_desde_otra_moneda, 1)
	assert.equal(v.local.ptm[1].percentage, '')
})

test('híbrida con costo en dólares pero dueño que cotiza a pesos: nativa pesos', () => {
	const v = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 1 }, cost_in_dollars: '1' })
	assert.equal(v.local.ptm[1].cotizar_desde_otra_moneda, 0)
	assert.equal(v.local.ptm[1].percentage, 30)
	assert.equal(v.local.ptm[2].cotizar_desde_otra_moneda, 1)
})

test('híbrida con costo en pesos (cost_in_dollars 0 o "0"): sin cambios', () => {
	for (const costo of [0, '0', null]) {
		const v = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 0 }, cost_in_dollars: costo })
		assert.equal(v.local.ptm[1].cotizar_desde_otra_moneda, 0)
		assert.equal(v.local.ptm[1].percentage, 30)
		assert.equal(v.local.ptm[2].cotizar_desde_otra_moneda, 1)
	}
})

test('cuenta legada con costo en dólares: igual que hoy', () => {
	const v = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 0 }, extensiones: [{ slug: 'ventas_en_dolares' }], cost_in_dollars: 1 })
	assert.equal(v.local.ptm[1].cotizar_desde_otra_moneda, 1)
	assert.equal(v.local.ptm[2].cotizar_desde_otra_moneda, 0)
	assert.equal(v.local.ptm[1].percentage, '')
})
