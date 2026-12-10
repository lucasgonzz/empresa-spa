// Misión soporte-t190-m66 (ticket #190), parte de empresa-spa: criterio CA5 del PLAN.
// Ejecutar con: node --test tests/leyenda-retiro-deposito.test.cjs
// No levanta servidores: carga el modelo declarativo real de Configuración Online.
//
//  - CA5: el modelo declara una sola vez la casilla `leyenda_retiro_deposito`, justo después de
//    `ofrecer_envio_zipnova`, dentro del grupo «Carrito y pedidos».
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Modelo declarativo real de Configuración Online.
const modelo_configuracion = cargar('models/online_configuration.js').default

test('la configuración declara la casilla de leyenda de retiro por depósito', function () {
	const propiedades = modelo_configuracion.properties

	// Una sola declaración de la clave.
	const repetidas = propiedades.filter(function (prop) {
		return prop.key === 'leyenda_retiro_deposito'
	})
	assert.equal(repetidas.length, 1, 'leyenda_retiro_deposito debe declararse exactamente una vez')

	// Posición de la casilla de Zipnova: es la referencia contra la que se mide la ubicación.
	const indice_zipnova = propiedades.findIndex(function (prop) {
		return prop.key === 'ofrecer_envio_zipnova'
	})
	assert.ok(indice_zipnova >= 0, 'el modelo debe seguir declarando ofrecer_envio_zipnova')

	// Inmediatamente después de Zipnova tiene que estar la casilla nueva.
	const casilla = propiedades[indice_zipnova + 1]
	assert.ok(casilla && casilla.key === 'leyenda_retiro_deposito',
		'leyenda_retiro_deposito debe declararse justo después de ofrecer_envio_zipnova')
	assert.equal(casilla.type, 'checkbox')
	assert.equal(casilla.text, 'Mostrar «Retirá gratis por nuestro depósito» en la ficha del producto')
	assert.equal(typeof casilla.description, 'string')
	assert.ok(casilla.description.trim().length > 0, 'la descripción para el dueño no puede estar vacía')
	assert.equal(casilla.v_if_function, 'mostrar_si_la_api_manda_la_clave')

	// Pertenece al grupo «Carrito y pedidos» (el último título de grupo anterior).
	let grupo = null
	for (let i = 0; i <= indice_zipnova + 1; i++) {
		if (propiedades[i].group_title) {
			grupo = propiedades[i].group_title
		}
	}
	assert.equal(grupo, 'Carrito y pedidos')
})
