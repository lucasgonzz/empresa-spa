/*
 * Test de la corrección de ThirdPartyForm.vue: le faltaba la etiqueta </style>. vue-template-compiler lo
 * tolera, pero vue-loader descarta el bloque en el build y el formulario quedaba sin estilos. Este test
 * exige que cada .vue del módulo cierre todos sus bloques <template>, <script> y <style>.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const carpeta = path.join(__dirname, '..', 'src', 'components', 'ventas', 'modals', 'afip-ticket', 'billing-third-parties')

/** Cuenta las apariciones de una expresión en un texto. */
function contar(texto, expresion) {
	return (texto.match(expresion) || []).length
}

fs.readdirSync(carpeta).filter(nombre => nombre.endsWith('.vue')).forEach(nombre => {
	test(nombre + ' cierra todos sus bloques template, script y style', () => {
		const fuente = fs.readFileSync(path.join(carpeta, nombre), 'utf8')
		;['template', 'script', 'style'].forEach(bloque => {
			const abiertos = contar(fuente, new RegExp('^<' + bloque + '(\\s|>)', 'gm'))
			const cerrados = contar(fuente, new RegExp('^</' + bloque + '>', 'gm'))
			assert.equal(abiertos, cerrados, nombre + ': ' + abiertos + ' <' + bloque + '> contra ' + cerrados + ' </' + bloque + '>')
		})
	})
})
