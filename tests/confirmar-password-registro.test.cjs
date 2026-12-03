// Misión soporte-t201-m55 (ticket #201), parte de empresa-spa: criterio CA4 del PLAN.
// Ejecutar con: node --test tests/confirmar-password-registro.test.cjs
// No levanta servidores: carga el modelo declarativo real de Configuración Online.
//
//  - CA4: el modelo declara el interruptor `repetir_contrasena_al_registrarse` (casilla con descripción
//    para el dueño) en el grupo «Registro de clientes», justo después de `pedir_barrio_al_registrarse`.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Modelo declarativo real de Configuración Online.
const modelo_configuracion = cargar('models/online_configuration.js').default

test('la configuración declara el interruptor junto a pedir el barrio', function () {
	const propiedades = modelo_configuracion.properties
	// Posición del campo del barrio: es la referencia contra la que se mide la ubicación del nuevo.
	const indice_barrio = propiedades.findIndex(function (prop) {
		return prop.key === 'pedir_barrio_al_registrarse'
	})
	assert.ok(indice_barrio >= 0, 'el modelo debe seguir declarando pedir_barrio_al_registrarse')

	// Inmediatamente después del barrio tiene que estar el interruptor nuevo.
	const casilla = propiedades[indice_barrio + 1]
	assert.ok(casilla && casilla.key === 'repetir_contrasena_al_registrarse',
		'repetir_contrasena_al_registrarse debe declararse justo después de pedir_barrio_al_registrarse')
	assert.equal(casilla.type, 'checkbox')
	assert.equal(casilla.text, 'Pedir que el cliente confirme la contraseña al registrarse')
	assert.equal(typeof casilla.description, 'string')
	assert.ok(casilla.description.trim().length > 0, 'la descripción para el dueño no puede estar vacía')

	// Y pertenece al grupo «Registro de clientes» (el último título de grupo anterior).
	let grupo = null
	for (let i = 0; i <= indice_barrio + 1; i++) {
		if (propiedades[i].group_title) {
			grupo = propiedades[i].group_title
		}
	}
	assert.equal(grupo, 'Registro de clientes')

	// Una sola declaración de la clave.
	const repetidas = propiedades.filter(function (prop) {
		return prop.key === 'repetir_contrasena_al_registrarse'
	})
	assert.equal(repetidas.length, 1)
})
