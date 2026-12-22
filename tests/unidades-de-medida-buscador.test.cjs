// Buscador general de la solapa de unidades de medida (misión unidades-medida-familias): la
// equivalencia no se busca. Sin la marca, "Equivalencia" salía dos veces (el campo del formulario y
// la columna de la tabla comparten el texto).
//
// Ejecutar con: node --test tests/unidades-de-medida-buscador.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

test('las dos props de equivalencia quedan fuera del buscador general', () => {
	const props = cargar('models/unidad_medida.js').default.properties
	const marcadas = props.filter(prop => prop.not_use_in_global_search).map(prop => prop.key)
	assert.deepEqual(marcadas, ['equivalence', 'equivalence_text'])
})
