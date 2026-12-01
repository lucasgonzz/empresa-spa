// Misión soporte-t173-m52 (empresa-spa): descuento del cartel de ofertas vinculado a la plantilla de PDF.
//
// La plantilla de PDF de ofertas (article_pdfs) ahora puede vincular un descuento general
// (`discount_id`). El ABM lo ofrece como un select:
//   (a) `descuentos_generales_para_cartel`  (mixins/model_functions.js): arma las opciones.
//   (b) `descuento_del_cartel_inicial`      (mixins/model_functions.js): valor inicial = null.
//   (c) la prop `discount_id` del modelo src/models/article_pdf.js.
//
// Ejecutar con: node --test tests/cartel-descuento-vinculado.test.cjs
// Sin servidores ni Playwright: funciones puras con el cargador de módulos ESM.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const modelo = cargar('models/article_pdf.js').default

// El mixin importa moment, dexie y otros mixins que estas funciones no usan: se reemplazan por vacíos.
const mixin = cargar('mixins/model_functions.js', {
	'moment': function () {},
	'@/common-vue/mixins/dates': {},
	'@/mixins/vender/select_payment_methods': {},
	'@/offline/db': {},
}).default

/** Descuentos del store: uno general, uno de cliente, uno en 0, uno en 100 y uno con decimales. */
const descuentos = [
	{ id: 1, name: 'Contado', percentage: 5, client_id: null },
	{ id: 2, name: 'Cliente X', percentage: 10, client_id: 7 },
	{ id: 3, name: 'Cero', percentage: 0 },
	{ id: 4, name: 'Total', percentage: 100 },
	{ id: 5, name: 'Mayorista', percentage: 7.5 },
]

/** Contexto `this` mínimo: sólo el store de descuentos. */
function contexto(lista) {
	return { $store: { state: { discount: { models: lista } } } }
}

const sin_vincular = { value: null, text: 'Sin vincular (usa los descuentos de los métodos de pago)' }

test('las opciones son "Sin vincular" y sólo los descuentos generales con 0 < % < 100', function () {
	const opciones = mixin.methods.descuentos_generales_para_cartel.call(contexto(descuentos), {}, {}, 'article_pdf')
	assert.deepEqual(opciones, [
		sin_vincular,
		{ value: 1, text: 'Contado (5 %)' },
		{ value: 5, text: 'Mayorista (7,5 %)' },
	])
})

test('si el modelo trae un descuento que ya no está, se agrega una opción para no dejar el select en blanco', function () {
	const opciones = mixin.methods.descuentos_generales_para_cartel.call(contexto(descuentos), {}, { discount_id: 9 }, 'article_pdf')
	assert.deepEqual(opciones[opciones.length - 1], { value: 9, text: 'Descuento que ya no está disponible: elegí otro' })
	assert.equal(opciones.length, 4)
})

test('si el vínculo del modelo está entre las opciones no se agrega nada', function () {
	const opciones = mixin.methods.descuentos_generales_para_cartel.call(contexto(descuentos), {}, { discount_id: 1 }, 'article_pdf')
	assert.equal(opciones.length, 3)
})

test('el valor inicial de una plantilla nueva es null', function () {
	assert.equal(mixin.methods.descuento_del_cartel_inicial(), null)
})

test('el modelo declara el select discount_id con las dos funciones', function () {
	const prop = modelo.properties.find(function (p) { return p.key === 'discount_id' })
	assert.ok(prop, 'falta la prop discount_id')
	assert.equal(prop.type, 'select')
	assert.equal(prop.store, 'discount')
	assert.equal(prop.dynamic_options_function, 'descuentos_generales_para_cartel')
	assert.equal(prop.value_function, 'descuento_del_cartel_inicial')
})
