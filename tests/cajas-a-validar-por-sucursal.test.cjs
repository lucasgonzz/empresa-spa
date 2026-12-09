// Qué cajas se validan contra la sucursal de la venta (misión soporte-t193-m57, ronda 1 de revisión).
// Con reparto el servidor usa SÓLO las cajas de las filas e ignora `caja_id` (que en el store queda
// desactualizado porque el selector está oculto): el chequeo de Vender tiene que hacer lo mismo.
//
// Ejecutar con: node --test tests/cajas-a-validar-por-sucursal.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta la función, falla cada test por su cuenta. */
function util() {
	return cargar('utils/sucursales_de_caja.js')
}

const SUC_A = 1
const SUC_C = 3
const compartida = { id: 10, name: 'Compartida', address_id: SUC_A, addresses: [{ id: 2 }] }
const principal = { id: 20, name: 'Principal', address_id: SUC_C, addresses: [] }
const cajas = [compartida, principal]

/** Cajas que rechazaría el chequeo para la sucursal indicada. */
function rechazadas(caja_id, filas, address_id) {
	const { cajas_a_validar, rechaza_por_sucursal } = util()
	return cajas_a_validar(caja_id, filas)
		.map(id => cajas.find(caja => caja.id == id))
		.filter(caja => rechaza_por_sucursal(caja, address_id))
		.map(caja => caja.id)
}

test('sin reparto se valida la caja única de la venta', () => {
	const { cajas_a_validar } = util()
	assert.deepEqual(cajas_a_validar(10, []), [10])
	assert.deepEqual(cajas_a_validar(10, undefined), [10])
	assert.deepEqual(cajas_a_validar(0, []), [])
	assert.deepEqual(rechazadas(10, [], SUC_C), [10])
})

test('con reparto un caja_id desactualizado no se valida: sólo las filas', () => {
	const { cajas_a_validar } = util()
	const filas = [{ caja_id: 20 }, { caja_id: 20 }]
	assert.deepEqual(cajas_a_validar(10, filas), [20, 20])
	// Caja Compartida quedó en el store, pero la venta es de Casa Marcos con dos filas en Principal.
	assert.deepEqual(rechazadas(10, filas, SUC_C), [])
})

test('con reparto una fila fuera de alcance se rechaza', () => {
	const filas = [{ caja_id: 20 }, { caja_id: 10 }]
	assert.deepEqual(rechazadas(20, filas, SUC_C), [10])
})

test('con reparto las filas sin caja se ignoran', () => {
	const { cajas_a_validar } = util()
	assert.deepEqual(cajas_a_validar(10, [{ caja_id: 0 }, { caja_id: null }, { caja_id: 20 }]), [20])
})
