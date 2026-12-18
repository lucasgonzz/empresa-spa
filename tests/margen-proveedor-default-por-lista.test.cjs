const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const tarjeta = cargar('components/listado/components/price-type-input/Index.vue').default
const modelo_lista = cargar('models/price_type.js').default
const model_functions = cargar('mixins/model_functions.js', {
	'moment': function () {},
	'@/common-vue/mixins/dates': {},
	'@/mixins/vender/select_payment_methods': {},
	'@/offline/db': {},
}).default.methods

const listas = [
	{ id: 7, es_precio_final: 1, default_use_provider_margin: true, percentage: 20 },
	{ id: 8, default_use_provider_margin: '1', percentage: 25 },
	{ id: 9, default_use_provider_margin: false, percentage: 30 },
].map(lista => ({ ...lista, supports_article_price_type_provider_margin: true }))

/** Modela la ficha de alta real, con la relación del proveedor y pivotes reactivos. */
function articulo_nuevo(props = {}) {
	return Vue.observable({
		id: null,
		provider_id: 40,
		provider: { id: 40, percentage_gain: '70.00' },
		percentage_gain: 20,
		apply_provider_percentage_gain: 0,
		price: null,
		price_types: [],
		...props,
	})
}

/** Monta los computed y watchers que usa cada instancia de la tarjeta. */
function abrir(articulo, lista, permiso = true) {
	return new Vue({
		...tarjeta,
		propsData: { price_type: lista },
		beforeCreate() {
			// Vuex observa también el objeto contenedor, para recibir nuevas propiedades del modelo.
			this.$store = { state: Vue.observable({ article: { model: articulo }, global_notification: {} }) }
			this.$api = { get: () => Promise.resolve({ data: { model: articulo } }) }
		},
		methods: {
			...tarjeta.methods,
			can: () => permiso,
			hasExtencion: () => false,
		},
	})
}

/** Ejecuta el hook efectivamente cableado al guardado de Listado, sin montar tarjetas. */
function payload(articulo, catalogo = listas, permiso = true, cambios = {}) {
	const fuente = readFileSync(path.join(__dirname, '../src/views/Listado.vue'), 'utf8')
	const hook = fuente.match(/props_to_send_on_save_function="([^"]+)"/)[1]
	const ctx = {
		...model_functions,
		model: articulo,
		$store: {
			state: { price_type: { models: catalogo }, article: { models: [] } },
			getters: { 'price_type/listas': catalogo },
		},
		can: () => permiso,
		ownerUsesListasDePrecio: () => true,
		hasExtencion: () => false,
	}
	return ctx[hook]({ ...articulo, ...cambios })
}

function estado_de_lista(articulo, id) {
	return (articulo.price_types || []).find(fila => fila.id == id)?.pivot.use_provider_margin
}

test('la opción es independiente, nace apagada y está en General para editar cualquier lista', () => {
	const prop = modelo_lista.properties.find(campo => campo.key === 'default_use_provider_margin')
	assert.ok(prop, 'Debe existir la preferencia por lista')
	assert.equal(prop.type, 'checkbox')
	assert.equal(prop.value, 0)
	const grupo = modelo_lista.properties.slice(0, modelo_lista.properties.indexOf(prop)).filter(campo => campo.group_title).pop()
	assert.equal(grupo.group_title, 'General')
	const ctx = { $store: { state: { price_type: { models: listas } } }, can: () => true }
	assert.equal(model_functions[prop.v_if_function].call(ctx, prop, listas[0]), true)
	assert.equal(model_functions[prop.v_if_function].call(ctx, prop, listas[2]), true)
	assert.equal(model_functions[prop.v_if_function].call({ $store: { state: { price_type: { models: [] } } } }, prop, {}), true)
})

test('en la misma alta Final y Distribuidor se tildan, Mayorista y lista antigua siguen apagadas', () => {
	const articulo = articulo_nuevo()
	const tarjetas = listas.map(lista => abrir(articulo, lista))
	const antigua = abrir(articulo, { id: 10, supports_article_price_type_provider_margin: true })
	assert.deepEqual(tarjetas.map(vista => vista.usa_margen_proveedor), [true, true, false])
	assert.equal(antigua.usa_margen_proveedor, false)
	assert.equal(estado_de_lista(articulo, 7), undefined)
	assert.equal(estado_de_lista(articulo, 8), undefined)
})

test('sin proveedor válido queda apagado, el cero válido aplica y la lista ajena no influye', () => {
	const articulo = articulo_nuevo({ provider_id: null })
	const vista = abrir(articulo, listas[0])
	assert.equal(vista.usa_margen_proveedor, false)
	articulo.provider_id = 40
	articulo.provider.percentage_gain = null
	assert.equal(vista.usa_margen_proveedor, false)
	articulo.provider.percentage_gain = '0.00'
	assert.equal(vista.usa_margen_proveedor, true)
	assert.equal(vista.margen_proveedor, 0)
	Vue.set(articulo, 'provider_price_list', { provider_id: 41, percentage: 90 })
	assert.equal(vista.margen_proveedor, 0)
	Vue.set(articulo, 'provider_price_list', { provider_id: 40, percentage: 55 })
	assert.equal(vista.margen_proveedor, 55)
	articulo.provider_price_list.percentage = 'invalido'
	assert.equal(vista.usa_margen_proveedor, false)
})

test('destildar una lista sobrevive a cambios de proveedor y remontaje, las demás siguen el proveedor', () => {
	const articulo = articulo_nuevo()
	const final = abrir(articulo, listas[0])
	const distribuidor = abrir(articulo, listas[1])
	assert.equal(final.usa_margen_proveedor, true)
	final.cambiar_margen_proveedor(false)
	final.$destroy()
	articulo.provider_id = 41
	articulo.provider = { id: 41, percentage_gain: null }
	assert.equal(distribuidor.usa_margen_proveedor, false)
	articulo.provider.percentage_gain = 30
	assert.equal(distribuidor.usa_margen_proveedor, true)
	const reabierta = abrir(articulo, listas[0])
	assert.equal(reabierta.usa_margen_proveedor, false)
	assert.equal(estado_de_lista(payload(articulo), 7), false)
	assert.equal(estado_de_lista(payload(articulo), 8), true)
})

test('guardar desde General aplica los pivotes activos aunque no se hayan montado las tarjetas', () => {
	const articulo = articulo_nuevo({ price_types: [{ id: 9, pivot: { percentage: 30 } }] })
	const enviado = payload(articulo)
	assert.equal(estado_de_lista(enviado, 7), true)
	assert.equal(estado_de_lista(enviado, 8), true)
	assert.equal(estado_de_lista(enviado, 9), undefined)
	assert.equal(enviado.price_types.find(fila => fila.id === 9).pivot.percentage, 30)
	assert.equal(enviado.price_types.find(fila => fila.id === 7).pivot.percentage, undefined)
	assert.equal(enviado.price_types.find(fila => fila.id === 7).pivot.setear_precio_final, undefined)
	assert.equal(articulo.price_types.length, 1)
	assert.equal(articulo.percentage_gain, 20)
})

test('el precio manual y las decisiones explícitas del pivote conservan su valor', () => {
	const articulo = articulo_nuevo({
		price: 880,
		percentage_gain: null,
		price_types: [
			{ id: 8, pivot: { setear_precio_final: 1, final_price: 990, percentage: 13, use_provider_margin: false } },
			{ id: 9, pivot: { percentage: 30, use_provider_margin: true } },
		],
	})
	const final = abrir(articulo, listas[0])
	assert.equal(final.precio_final_manual, true)
	const enviado = payload(articulo)
	assert.equal(enviado.price, 880)
	assert.equal(estado_de_lista(enviado, 7), undefined)
	assert.equal(estado_de_lista(enviado, 8), false)
	assert.equal(enviado.price_types.find(fila => fila.id === 8).pivot.final_price, 990)
	assert.equal(estado_de_lista(enviado, 9), true)
})

test('edición existente y nueva lista dentro de una ficha guardada no inicializan defaults', () => {
	const articulo = articulo_nuevo({ id: 55, price_types: [{ id: 7, pivot: {} }, { id: 8, pivot: { use_provider_margin: false } }] })
	assert.equal(abrir(articulo, listas[0]).usa_margen_proveedor, false)
	assert.equal(abrir(articulo, listas[1]).usa_margen_proveedor, false)
	const lista_nueva = { ...listas[1], id: 21 }
	assert.equal(abrir(articulo, lista_nueva).usa_margen_proveedor, false)
	assert.equal(estado_de_lista(payload(articulo, [...listas, lista_nueva]), 21), undefined)
})

test('sin permiso, sin margen, con configuración apagada o API vieja no se escribe la preferencia', () => {
	const articulo = articulo_nuevo()
	assert.equal(abrir(articulo, listas[0], false).usa_margen_proveedor, false)
	assert.equal(estado_de_lista(payload(articulo, listas, false), 7), undefined)
	const vieja = { id: 7, es_precio_final: 1, default_use_provider_margin: true }
	assert.equal(abrir(articulo, vieja).usa_margen_proveedor, false)
	assert.equal(estado_de_lista(payload(articulo, [vieja]), 7), undefined)
	assert.equal(estado_de_lista(payload(articulo, [{ ...listas[0], default_use_provider_margin: 0 }]), 7), undefined)
	assert.equal(estado_de_lista(payload(articulo, [{ ...listas[0], default_use_provider_margin: undefined }]), 7), undefined)
	articulo.provider.percentage_gain = null
	assert.equal(estado_de_lista(payload(articulo), 7), undefined)
})

test('elegir Setear precio final durante el alta mantiene el precio manual al remontar la tarjeta', () => {
	const articulo = articulo_nuevo()
	const vista = abrir(articulo, listas[0])
	assert.equal(vista.usa_margen_proveedor, true)
	vista.cambiar_modo_precio_final(true)
	articulo.price = 880
	assert.equal(articulo.percentage_gain, null)
	assert.equal(articulo.apply_provider_percentage_gain, 0)
	vista.$destroy()
	assert.equal(abrir(articulo, listas[0]).precio_final_manual, true)
	const enviado = payload(articulo)
	assert.equal(enviado.price, 880)
	assert.equal(estado_de_lista(enviado, 7), undefined)
	assert.equal(estado_de_lista(enviado, 8), true)
})

test('precio manual de una lista propia no se autoactiva, incluso si el default está prendido', () => {
	const articulo = articulo_nuevo({
		price_types: [{ id: 8, pivot: { setear_precio_final: 1, final_price: 990, percentage: 25 } }],
	})
	assert.equal(abrir(articulo, listas[1]).usa_margen_proveedor, false)
	const enviado = payload(articulo)
	assert.equal(estado_de_lista(enviado, 7), true)
	assert.equal(estado_de_lista(enviado, 8), undefined)
	assert.equal(enviado.price_types.find(fila => fila.id === 8).pivot.final_price, 990)
})

test('una lista por moneda conserva el valor manual y aplica el default a la moneda con margen', () => {
	const articulo = articulo_nuevo({
		price_type_monedas: [
			{ price_type_id: 8, moneda_id: 1, setear_precio_final: 1, final_price: 990, cotizar_desde_otra_moneda: 0 },
			{ price_type_id: 8, moneda_id: 2, setear_precio_final: 0, percentage: 25, cotizar_desde_otra_moneda: 0 },
		],
	})
	const enviado = payload(articulo)
	assert.equal(estado_de_lista(enviado, 8), true)
	assert.deepEqual(enviado.price_type_monedas, articulo.price_type_monedas)
	articulo.price_type_monedas[1].setear_precio_final = 1
	articulo.price_type_monedas[1].final_price = 10
	assert.equal(estado_de_lista(payload(articulo), 8), undefined)
})

test('el hook conserva el filtro de descripciones aun cuando también agrega márgenes por defecto', () => {
	const articulo = articulo_nuevo({ general_description: null, descripcion: 'vieja', online_store_description: '<p>Nuevo</p>' })
	const { marcar_descripcion_editada } = cargar('utils/descripcion_por_canal.js')
	marcar_descripcion_editada(articulo, 'online_store_description')
	const enviado = payload(articulo)
	assert.equal(enviado.online_store_description, '<p>Nuevo</p>')
	assert.equal('general_description' in enviado, false)
	assert.equal('descripcion' in enviado, false)
	assert.equal(estado_de_lista(enviado, 7), true)
})

test('la configuración no se muestra al editar o crear listas en una API anterior con listas cargadas', () => {
	const prop = modelo_lista.properties.find(campo => campo.key === 'default_use_provider_margin')
	assert.ok(prop)
	const vieja = { id: 1, es_precio_final: 1 }
	const ctx = { $store: { state: { price_type: { models: [vieja] } } } }
	assert.equal(model_functions[prop.v_if_function].call(ctx, prop, vieja), false)
	assert.equal(model_functions[prop.v_if_function].call(ctx, prop, {}), false)
})
