const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')
const { welcome_steps } = cargar('tours/welcome.js')

test('CA5 sin chat habilitado se indica WhatsApp y se reserva Agentes para cuando esté disponible', () => {
	const step = welcome_steps(false)[0]
	assert.equal(step.indicacion, true)
	assert.equal(step.ancla, undefined)
	assert.match(step.texto, /Soporte por WhatsApp/)
	assert.match(step.texto, /cuando .*habilitado.*Agentes.*Soporte/i)
	assert.doesNotMatch(step.texto, /\d|https?:/)
})

test('CA5 con chat habilitado se señala directamente el acceso a Soporte', () => {
	const step = welcome_steps(true)[0]
	assert.equal(step.ancla, 'soporte.abrir')
	assert.match(step.texto, /Agentes.*Soporte/)
	assert.doesNotMatch(step.texto, /WhatsApp/)
})
