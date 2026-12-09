// Formulario de la caja: prop «Sucursales adicionales donde se usa» (misión soporte-t193-m57, ronda 2).
// El buscador de common-vue filtra con `belongs_to_many.props_to_filter` (no lee `search_on_models_by`), y
// sin `save_if_not_exist: false` un segundo Enter intentaría crear una sucursal. El campo se muestra siempre
// (sin v_if_function: el formulario trabaja sobre una copia no reactiva y no se recalcularía al cambiar la sucursal).
//
// Ejecutar con: node --test tests/caja-formulario-sucursales.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** La prop `addresses` del modelo de caja (undefined si no existe). */
function prop_addresses() {
	return cargar('models/caja.js').default.properties.find(prop => prop.key === 'addresses')
}

test('la prop addresses existe y es un buscador de sucursales', () => {
	const prop = prop_addresses()
	assert.ok(prop, 'falta la prop addresses')
	assert.equal(prop.type, 'search')
	assert.equal(prop.store, 'address')
})

test('no crea sucursales desde el buscador', () => {
	assert.equal(prop_addresses().save_if_not_exist, false)
})

test('busca y muestra por calle', () => {
	const bm = prop_addresses().belongs_to_many
	assert.equal(bm.model_name, 'address')
	assert.ok(bm.props_to_filter.includes('street'))
	assert.ok(bm.props_to_show.some(p => p.key === 'street'))
})

test('sin v_if_function ni search_on_models_by (nadie los lee o no se recalculan)', () => {
	const prop = prop_addresses()
	assert.equal('v_if_function' in prop, false)
	assert.equal('search_on_models_by' in prop, false)
})
