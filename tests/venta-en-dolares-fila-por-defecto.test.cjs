// Misión venta-en-dolares, ronda 2: filas por moneda por defecto de PriceTypeMonedas.vue.
// Cuenta híbrida (flag 1 y sin extensión): pesos con la pivot de la lista y cotizar 0; dólares cotizado desde pesos.
// Cuenta legada (con la extensión): igual que antes (tilde según users.cotizar_precios_en_dolares).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const componente = cargar('components/listado/components/price-type-input/PriceTypeMonedas.vue').default

const MONEDAS = [{ id: 1, name: 'Pesos' }, { id: 2, name: 'Dólares' }]

function abrir({ owner, extensiones = [], filas = [] }) {
	const lista = { id: 8, pivot: { percentage: 30, final_price: 15730, setear_precio_final: 1 } }
	const articulo = { id: 5, price_types: [lista], price_type_monedas: filas }
	return new Vue({
		...componente,
		propsData: { article_price_type: lista },
		computed: {
			...componente.computed,
			owner: () => owner,
			owner_extencions: () => extensiones,
		},
		beforeCreate() {
			this.$store = { state: { article: { model: Vue.observable(articulo) }, moneda: { models: MONEDAS } } }
		},
	})
}

test('cuenta híbrida sin filas: pesos con la pivot y cotizar 0, dólares cotizado desde pesos', () => {
	const vista = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 0 } })
	const pesos = vista.local.ptm[1]
	const dolares = vista.local.ptm[2]
	assert.equal(pesos.cotizar_desde_otra_moneda, 0)
	assert.equal(pesos.percentage, 30)
	assert.equal(pesos.final_price, 15730)
	assert.equal(pesos.setear_precio_final, 1)
	assert.equal(dolares.cotizar_desde_otra_moneda, 1)
	assert.equal(vista.is_inputs_disabled(1, 'final_price'), false)
})

test('cuenta híbrida con dueño que cotiza en dólares: igual, pesos propios y dólares cotizado', () => {
	const vista = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 1 } })
	assert.equal(vista.local.ptm[1].cotizar_desde_otra_moneda, 0)
	assert.equal(vista.local.ptm[2].cotizar_desde_otra_moneda, 1)
})

test('cuenta híbrida: una fila guardada no se pisa con la pivot', () => {
	const guardada = { price_type_id: 8, moneda_id: 1, percentage: 5, final_price: 100, setear_precio_final: 0, cotizar_desde_otra_moneda: 0 }
	const vista = abrir({ owner: { vende_en_dolares: 1 }, filas: [guardada] })
	assert.equal(vista.local.ptm[1].percentage, 5)
	assert.equal(vista.local.ptm[2].cotizar_desde_otra_moneda, 1)
})

test('cuenta legada sin filas: igual que hoy según cotizar_precios_en_dolares', () => {
	const ext = [{ slug: 'ventas_en_dolares' }]
	const a = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 0 }, extensiones: ext })
	assert.equal(a.local.ptm[1].cotizar_desde_otra_moneda, 1)
	assert.equal(a.local.ptm[2].cotizar_desde_otra_moneda, 0)
	assert.equal(a.local.ptm[1].percentage, '')
	const b = abrir({ owner: { vende_en_dolares: 1, cotizar_precios_en_dolares: 1 }, extensiones: ext })
	assert.equal(b.local.ptm[2].cotizar_desde_otra_moneda, 1)
	assert.equal(b.local.ptm[1].cotizar_desde_otra_moneda, 0)
	const c = abrir({ owner: { vende_en_dolares: null, cotizar_precios_en_dolares: 0 }, extensiones: ext })
	assert.equal(c.local.ptm[1].cotizar_desde_otra_moneda, 1)
})
