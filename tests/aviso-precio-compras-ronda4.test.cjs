// Misión aviso-precio-compras, ronda 4 (SPA): el aviso reacciona a la edición del costo de un renglón.
//
// Hallazgo medido en el navegador: un artículo agregado con el buscador llega al formulario como objeto ya observado
// por Vue y ModelForm le asigna `pivot = {}` DESPUÉS (asignación común), así que el `pivot` NO es reactivo: escribir
// el costo en el input cambia el modelo pero ningún computed ni watcher se entera. El primer pedido sale (al agregar
// el artículo) y los siguientes nunca. No se toca common-vue: el computed `pedido_de_avisos` del orquestador vuelve
// reactivo el pivote (Vue.observable, que observa el objeto en el lugar) antes de leerlo.
//
// Ejecutar con: node --test tests/aviso-precio-compras-ronda4.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false

/** El componente de la compra, con sus imports lazy y mixins reemplazados. */
function orquestador() {
	return cargar('components/provider/components/orders/Index.vue', {
		'@/mixins/provider_order/models_to_show': { default: {} },
		'moment': {},
	}).default
}

/** Espera a que Vue vacíe su cola de watchers. */
function tick() {
	return new Promise(resolver => Vue.nextTick(resolver))
}

test('R4: editar el costo de un renglón cuyo pivote NO es reactivo dispara un pedido nuevo con el costo nuevo', async () => {
	const componente = orquestador()

	// El estado de Vuex de mentira: reactivo, como el real.
	const estado = Vue.observable({
		provider_order: { model: { id: null, provider_id: 2, precios_incluyen_iva: 0, moneda_id: 1, articles: [] } },
	})

	const vm = new Vue({
		computed: { pedido: componente.computed.pedido_de_avisos },
		methods: { hasExtencion: () => true },
		created() { this.$store = { state: estado } },
	})

	const pedidos = []

	vm.$watch('pedido', pedido => { pedidos.push(pedido) }, { deep: true })

	// Un artículo como el que trae el buscador: objeto ya observado, al que luego se le asigna `pivot` (sin $set).
	const articulo = Vue.observable({ id: 13, name: 'Azucar refinada x 25 kg' })
	articulo.pivot = { cost: '1350.00', cost_in_dollars: 0 }
	estado.provider_order.model.articles.push(articulo)

	assert.equal(articulo.pivot.__ob__, undefined, 'premisa: el pivote llega sin observar (como en la pantalla real)')

	await tick()

	assert.equal(pedidos.length, 1, 'al agregar el artículo sale el primer pedido')
	assert.equal(pedidos[0].rows[0].cost, '1350.00')

	// La persona tipea el costo: v-model escribe en el pivote.
	articulo.pivot.cost = '1500.00'

	await tick()

	assert.equal(pedidos.length, 2, 'editar el costo tiene que disparar un pedido nuevo')
	assert.equal(pedidos[1].rows[0].cost, '1500.00', 'con el costo nuevo')
})

test('R4: un pivote ya reactivo no se vuelve a observar ni cambia nada', async () => {
	const componente = orquestador()

	const estado = Vue.observable({
		provider_order: { model: { id: null, provider_id: 2, articles: [{ id: 13, pivot: { cost: '1350.00', cost_in_dollars: 0 } }] } },
	})

	const vm = new Vue({
		computed: { pedido: componente.computed.pedido_de_avisos },
		methods: { hasExtencion: () => true },
		created() { this.$store = { state: estado } },
	})

	const pedidos = []

	vm.$watch('pedido', pedido => { pedidos.push(pedido) }, { deep: true })

	estado.provider_order.model.articles[0].pivot.cost = '1400.00'

	await tick()

	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].rows[0].cost, '1400.00')
})
