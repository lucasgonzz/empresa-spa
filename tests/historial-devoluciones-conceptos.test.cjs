// Misión historial-devoluciones-cliente: la tarjeta Devolucion.vue también muestra servicios y conceptos.
// Ejecutar con: node --test tests/historial-devoluciones-conceptos.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.silent = true

/**
 * Renderiza la tarjeta con la devolución dada y devuelve el árbol de VNodes.
 *
 * @param {object} devolucion Devolución del contrato.
 * @returns {object}
 */
function render(devolucion) {
	const componente = cargar('components/ventas/modals/devoluciones/Devolucion.vue', {
		moment: () => ({ format: () => '01/01/2026 10:00' }),
		'@/runtime_config': { env: () => '' },
	}).default
	return new Vue({
		...componente,
		propsData: { devolucion },
		methods: { ...componente.methods, price: valor => '$' + valor },
	})._render()
}

/**
 * Junta el texto visible de un árbol de VNodes.
 *
 * @param {object|Array} nodo VNode o lista.
 * @returns {string}
 */
function texto_de(nodo) {
	if (!nodo) {
		return ''
	}
	if (Array.isArray(nodo)) {
		return nodo.map(texto_de).join(' ')
	}
	return (nodo.text || '') + ' ' + texto_de(nodo.children)
}

const base = { id: 1, num_receipt: 5, total: 300, moneda_id: 1 }
const articulos = [{ nombre: 'Aceite', cantidad: 1, precio: 100, subtotal: 100 }]

test('con servicios y conceptos los une a los artículos y el encabezado es Concepto', () => {
	const texto = texto_de(render({
		...base,
		articulos,
		servicios: [{ nombre: 'Mano de obra', cantidad: 1, precio: 150, subtotal: 150 }],
		conceptos: [{ nombre: 'Flete', cantidad: 1, precio: 50, subtotal: 50 }],
	}))
	assert.match(texto, /Aceite/)
	assert.match(texto, /Mano de obra/)
	assert.match(texto, /Flete/)
	assert.match(texto, /Concepto/)
	assert.doesNotMatch(texto, /Artículo/)
})

test('sin servicios ni conceptos conserva el encabezado Artículo', () => {
	const texto = texto_de(render({ ...base, articulos, servicios: [], conceptos: [] }))
	assert.match(texto, /Aceite/)
	assert.match(texto, /Artículo/)
	assert.doesNotMatch(texto, /Concepto/)
})
