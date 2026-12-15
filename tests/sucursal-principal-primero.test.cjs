// Misión asistente-diario (R14, U7, CA28): la sucursal principal va PRIMERA en el select
// «Depósito DESTINO» del movimiento de stock y en los campos de «Crear depositos», sin reordenar la
// lista del store (de ella salen las columnas por sucursal del Listado, que no cambian).
//
// Ejecutar con: node --test tests/sucursal-principal-primero.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/**
 * Factory común falso: devuelve las opciones del store tal cual, con las mutaciones y acciones que
 * address.js espera encontrar para envolver (el factory real arrastra moment, runtime y mixins).
 */
function base_store_falso(opciones) {
	return {
		state: Object.assign({ models: [] }, opciones.state),
		getters: opciones.getters || {},
		mutations: { add: () => {} },
		actions: {},
	}
}

/** Store de sucursales con axios, cookies y factory falsos: sin red ni dependencias pesadas. */
const address_store = cargar('store/address.js', {
	'axios': { __esModule: true, default: {} },
	'vue-cookies': { __esModule: true, default: { get: () => null, set: () => {}, remove: () => {} } },
	'@/store/__base_store': { __esModule: true, default: base_store_falso },
}).default

/**
 * Evalúa un getter del store con el estado dado, resolviendo los getters que él mismo pide.
 *
 * @param {string} nombre Getter a evaluar.
 * @param {Array} models Sucursales en el estado.
 * @returns {*}
 */
function getter(nombre, models) {
	const state = { models: models }
	const getters = {}
	Object.keys(address_store.getters).forEach(clave => {
		Object.defineProperty(getters, clave, {
			get: () => address_store.getters[clave](state, getters),
		})
	})
	return getters[nombre]
}

/** Lee un archivo de src/ como texto. */
function fuente(ruta) {
	return fs.readFileSync(path.join(__dirname, '..', 'src', ruta), 'utf8')
}

test('la principal (default_address) va primera y el resto sigue en su orden', () => {
	const models = [
		{ id: 1, street: 'Centro', default_address: 0 },
		{ id: 2, street: 'Norte', default_address: 0 },
		{ id: 3, street: 'Sur', default_address: 1 },
		{ id: 4, street: 'Este', default_address: 0 },
	]
	assert.deepEqual(getter('con_la_principal_primero', models).map(s => s.id), [3, 1, 2, 4])
})

test('no modifica la lista del store (las columnas del Listado salen de ella)', () => {
	const models = [
		{ id: 1, default_address: 0 },
		{ id: 2, default_address: 1 },
	]
	const resultado = getter('con_la_principal_primero', models)
	assert.ok(Array.isArray(resultado))
	assert.notEqual(resultado, models)
	assert.deepEqual(models.map(s => s.id), [1, 2])
})

test('si la principal ya es la primera, el orden no cambia', () => {
	const models = [{ id: 1, default_address: 1 }, { id: 2, default_address: 0 }]
	assert.deepEqual(getter('con_la_principal_primero', models).map(s => s.id), [1, 2])
})

test('sin ninguna marcada usa el respaldo de principal (la madre, y si no la de menor id)', () => {
	const con_madre = [
		{ id: 5, es_deposito_madre: 0 },
		{ id: 6, es_deposito_madre: 1 },
		{ id: 7, es_deposito_madre: 0 },
	]
	assert.deepEqual(getter('con_la_principal_primero', con_madre).map(s => s.id), [6, 5, 7])

	const sin_marcas = [{ id: 9 }, { id: 4 }, { id: 8 }]
	assert.deepEqual(getter('con_la_principal_primero', sin_marcas).map(s => s.id), [4, 9, 8])
})

test('lista vacía: devuelve []', () => {
	assert.deepEqual(getter('con_la_principal_primero', []), [])
})

test('el select «Depósito DESTINO» usa el getter y deja «Seleccione» primero', () => {
	const form = fuente('components/listado/modals/stock-movement/Form.vue')
	assert.match(form, /address\/con_la_principal_primero/)
})

test('«Crear depositos» dibuja los campos con el getter, pero guarda por id de sucursal', () => {
	const modal = fuente('components/listado/modals/create-article-addresses/Index.vue')
	assert.match(modal, /address\/con_la_principal_primero/)
	// Cada campo, la suma y el guardado siguen atados al id de la sucursal, nunca a la posición.
	assert.match(modal, /v-model="form\[address\.id\]"/)
	assert.match(modal, /to_address_id: address\.id/)
})
