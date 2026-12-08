// Cuentas por unidad (c3): la TABLA de Tesorería se filtra por la unidad elegida aunque el listado esté "filtrado" en el store (el
// listado por defecto lo marca) y la tabla común ignore la lista de la vista. Sin unidad no cambia nada.
// Ejecutar con: node --test tests/tesoreria-por-unidad.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

function util() {
	return cargar('utils/cuentas_por_unidad.js')
}

const fabrica = { id: 1, name: 'Caja Fábrica', business_unit_id: 10 }
const local = { id: 2, name: 'Caja Local', business_unit_id: 20 }
const suelta = { id: 3, name: 'Caja Efectivo', business_unit_id: null }
const secreta = { id: 4, name: 'Caja que no ve', business_unit_id: 10 }
const visibles = [fabrica, local, suelta]

test('cajas_a_mostrar: sin unidad devuelve las visibles, la misma lista de siempre', () => {
	const { cajas_a_mostrar } = util()
	assert.equal(cajas_a_mostrar({ visibles, filtradas: [], esta_filtrado: true, unidad_id: null }), visibles)
})

test('cajas_a_mostrar: con una unidad deja sólo las cajas de esa unidad, también con el listado filtrado en el store', () => {
	const { cajas_a_mostrar } = util()
	const todas = [fabrica, local, suelta, secreta]
	assert.deepEqual(cajas_a_mostrar({ visibles, filtradas: todas, esta_filtrado: true, unidad_id: 10 }), [fabrica])
	assert.deepEqual(cajas_a_mostrar({ visibles, filtradas: todas, esta_filtrado: true, unidad_id: 20 }), [local])
	assert.deepEqual(cajas_a_mostrar({ visibles, filtradas: [], esta_filtrado: false, unidad_id: 10 }), [fabrica])
})

test('cajas_a_mostrar: "Sin unidad" y la búsqueda del usuario se combinan con la unidad', () => {
	const { cajas_a_mostrar } = util()
	assert.deepEqual(cajas_a_mostrar({ visibles, filtradas: visibles, esta_filtrado: true, unidad_id: 0 }), [suelta])
	assert.deepEqual(cajas_a_mostrar({ visibles, filtradas: [local, suelta], esta_filtrado: true, unidad_id: 10 }), [])
})
