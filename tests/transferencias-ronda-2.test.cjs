// Ronda 2 de "Transferencias entre unidades" (misión transferencias-entre-unidades, c2): el pedido con variantes.
// Un artículo con variantes se pide por variante (como en el movimiento de depósito): el modal las ofrece, la validación
// pide elegirla con el mismo texto que la API y el cuerpo del POST las manda en `pivot.article_variant_id`.
//
// Ejecutar con: node --test tests/transferencias-ronda-2.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test. */
function util() {
	return cargar('utils/transferencias_entre_unidades.js')
}

/** Pedido base: una remera con variantes y un cucurucho sin. */
function formulario(extra) {
	return Object.assign({
		from_address_id: 1,
		to_address_id: 2,
		notes: 'Pedido de prueba',
		articulos: [
			{ id: 10, name: 'Remera', amount: '4', variants: [{ id: 101, variant_description: 'Talle M' }, { id: 102, variant_description: 'Talle L' }], article_variant_id: null },
			{ id: 11, name: 'Cucurucho', amount: '20', variants: [], article_variant_id: null },
		],
	}, extra || {})
}

test('validar_pedido: un artículo con variantes sin variante elegida pide elegirla (texto de la API)', () => {
	const { validar_pedido } = util()
	assert.equal(validar_pedido(formulario()), 'Elegí la variante de «Remera».')
})

test('validar_pedido: con la variante elegida no hay error', () => {
	const { validar_pedido } = util()
	const form = formulario()
	form.articulos[0].article_variant_id = 101
	assert.equal(validar_pedido(form), null)
})

test('validar_pedido: un renglón en cero no obliga a elegir variante', () => {
	const { validar_pedido } = util()
	const form = formulario()
	form.articulos[0].amount = '0'
	assert.equal(validar_pedido(form), null)
})

test('validar_pedido: origen, destino y artículos', () => {
	const { validar_pedido } = util()
	assert.equal(validar_pedido(formulario({ from_address_id: null })), 'Elegí la sucursal de origen y la de destino.')
	assert.equal(validar_pedido(formulario({ to_address_id: 1 })), 'El depósito de origen y el de destino tienen que ser distintos.')
	assert.equal(validar_pedido(formulario({ articulos: [] })), 'Agregá al menos un artículo con cantidad mayor a cero.')
})

test('armar_payload_pedido: manda la variante en el pivote, igual que el movimiento de depósito', () => {
	const { armar_payload_pedido } = util()
	const form = formulario()
	form.articulos[0].article_variant_id = 102
	assert.deepEqual(armar_payload_pedido(form), {
		from_address_id: 1,
		to_address_id: 2,
		notes: 'Pedido de prueba',
		articles: [
			{ id: 10, pivot: { amount: 4, article_variant_id: 102 } },
			{ id: 11, pivot: { amount: 20, article_variant_id: null } },
		],
	})
})

test('armar_payload_pedido: deja afuera los renglones sin cantidad', () => {
	const { armar_payload_pedido } = util()
	const form = formulario()
	form.articulos[1].amount = ''
	form.articulos[0].article_variant_id = 101
	assert.equal(armar_payload_pedido(form).articles.length, 1)
})

test('opciones_de_variante: «Variante» sin elegir y una opción por variante', () => {
	const { opciones_de_variante } = util()
	assert.deepEqual(opciones_de_variante([{ id: 101, variant_description: 'Talle M' }]), [
		{ value: null, text: 'Variante' },
		{ value: 101, text: 'Talle M' },
	])
	assert.deepEqual(opciones_de_variante(undefined), [{ value: null, text: 'Variante' }])
})

test('NewTransferModal ofrece el select de variante cuando el artículo las tiene', () => {
	const fuente = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'components', 'business-units', 'transfers', 'NewTransferModal.vue'), 'utf8')
	assert.match(fuente, /v-if="articulo\.variants\.length"/)
	assert.match(fuente, /v-model="articulo\.article_variant_id"/)
	assert.match(fuente, /armar_payload_pedido\(form\)/)
})
