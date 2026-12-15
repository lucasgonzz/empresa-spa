// Misión soporte-t234-m72 (ticket #234), parte de empresa-spa: criterio CA5 del PLAN.
// Ejecutar con: node --test tests/foto-completa-en-tarjetas.test.cjs
// No levanta servidores: carga el modelo declarativo real de Configuración Online.
//
//  - CA5: el modelo declara una sola vez la casilla `mostrar_foto_completa_en_tarjetas`, justo después de
//    `cantidad_tarjetas_en_escritorio`, dentro del grupo «Diseño».
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Modelo declarativo real de Configuración Online.
const modelo_configuracion = cargar('models/online_configuration.js').default

test('la configuración declara la casilla de foto completa en Diseño', function () {
	const propiedades = modelo_configuracion.properties

	// Una sola declaración de la clave.
	const repetidas = propiedades.filter(function (prop) {
		return prop.key === 'mostrar_foto_completa_en_tarjetas'
	})
	assert.equal(repetidas.length, 1, 'mostrar_foto_completa_en_tarjetas debe declararse exactamente una vez')

	// Posición de la última opción de tarjetas: es la referencia contra la que se mide la ubicación.
	const indice_escritorio = propiedades.findIndex(function (prop) {
		return prop.key === 'cantidad_tarjetas_en_escritorio'
	})
	assert.ok(indice_escritorio >= 0, 'el modelo debe seguir declarando cantidad_tarjetas_en_escritorio')

	// Inmediatamente después tiene que estar la casilla nueva.
	const casilla = propiedades[indice_escritorio + 1]
	assert.ok(casilla && casilla.key === 'mostrar_foto_completa_en_tarjetas',
		'mostrar_foto_completa_en_tarjetas debe declararse justo después de cantidad_tarjetas_en_escritorio')
	assert.equal(casilla.type, 'checkbox')
	assert.equal(casilla.text, 'Mostrar la foto completa en las tarjetas de búsqueda y de categorías')
	assert.equal(casilla.v_if_function, 'mostrar_si_la_api_manda_la_clave')
	assert.equal(typeof casilla.description, 'string')
	assert.ok(casilla.description.trim().length > 0, 'la descripción para el dueño no puede estar vacía')

	// Pertenece al grupo «Diseño» (el último título de grupo anterior).
	let grupo = null
	for (let i = 0; i <= indice_escritorio + 1; i++) {
		if (propiedades[i].group_title) {
			grupo = propiedades[i].group_title
		}
	}
	assert.equal(grupo, 'Diseño')
})
