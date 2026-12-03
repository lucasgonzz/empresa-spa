// Ronda 2 de "Unidades de negocio": el filtro por unidad nunca vacía lo propio de la sucursal elegida en Vender, la caja
// por defecto no se elige si el filtro la esconde, y las cajas y puntos de venta que acompañan a una sucursal que se tilda.
//
// Ejecutar con: node --test tests/unidades-de-negocio-ronda-2.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

function util() {
	return cargar('utils/unidades_de_negocio.js')
}

function ids(lista) {
	return lista.map(registro => registro.id)
}

/** La sucursal 1 es de la unidad 10 y la 2 de la 20. */
const addresses = [
	{ id: 1, business_unit_id: 10 },
	{ id: 2, business_unit_id: 20 },
]

test('una caja de la sucursal elegida se ve aunque su unidad sea otra', () => {
	const { cajas_de_la_unidad } = util()
	const cajas = [
		{ id: 11, business_unit_id: 10, address_id: 1 },
		{ id: 12, business_unit_id: 20, address_id: 1 },
		{ id: 13, business_unit_id: 20, address_id: 2 },
		{ id: 14, business_unit_id: null, address_id: null },
	]
	assert.deepEqual(ids(cajas_de_la_unidad(cajas, addresses, 1, true)), [11, 12, 14])
})

test('un punto de venta de la sucursal elegida se ve aunque su unidad sea otra', () => {
	const { puntos_de_venta_de_la_unidad } = util()
	const puntos = [
		{ id: 21, business_unit_id: 20, address_id: 1 },
		{ id: 22, business_unit_id: 20, address_id: 2 },
	]
	assert.deepEqual(ids(puntos_de_venta_de_la_unidad(puntos, addresses, 1, true)), [21])
})

test('es_visible_en_la_unidad: la caja por defecto escondida por el filtro no se elige', () => {
	const { es_visible_en_la_unidad } = util()
	const ajena = { id: 13, business_unit_id: 20, address_id: 2 }
	const propia = { id: 12, business_unit_id: 20, address_id: 1 }
	assert.equal(es_visible_en_la_unidad(ajena, addresses, 1, true), false)
	assert.equal(es_visible_en_la_unidad(propia, addresses, 1, true), true)
	assert.equal(es_visible_en_la_unidad(ajena, addresses, 1, false), true)
	assert.equal(es_visible_en_la_unidad(null, addresses, 1, true), false)
})

test('acompanantes_de_la_sucursal: sólo los de la sucursal sin unidad o en la unidad de origen', () => {
	const { acompanantes_de_la_sucursal } = util()
	const sucursal = { id: 5, business_unit_id: 10 }
	const cajas = [
		{ id: 31, address_id: 5, business_unit_id: 10 },
		{ id: 32, address_id: 5, business_unit_id: 99 },
		{ id: 33, address_id: 6, business_unit_id: 10 },
		{ id: 34, address_id: null, business_unit_id: 10 },
	]
	assert.deepEqual(acompanantes_de_la_sucursal(cajas, sucursal), [31])
	assert.deepEqual(acompanantes_de_la_sucursal([{ id: 35, address_id: 7, business_unit_id: null }], { id: 7, business_unit_id: null }), [35])
})
