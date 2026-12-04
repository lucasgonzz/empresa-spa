// Importaciones: todo tag custom que usa el template de un componente de src/components/import-dispatches tiene que
// estar registrado en `components` (un tag sin registrar se renderiza como elemento HTML crudo, sin input, y no falla
// el build). Los `b-*` son de BootstrapVue y estan registrados globalmente.
// Ejecutar con: node --test tests/importaciones-componentes-registrados.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const carpeta = path.join(__dirname, '..', 'src', 'components', 'import-dispatches')

/** @param {String} kebab 'search-component' @returns {String} 'SearchComponent' */
function a_pascal(kebab) {
	return kebab.split('-').map(function(parte) {
		return parte.charAt(0).toUpperCase() + parte.slice(1)
	}).join('')
}

fs.readdirSync(carpeta).filter(function(archivo) {
	return archivo.endsWith('.vue')
}).forEach(function(archivo) {
	test(archivo + ': todo tag custom del template esta registrado en components', () => {
		const fuente = fs.readFileSync(path.join(carpeta, archivo), 'utf8')
		const template = fuente.split('<script>')[0]
		const script = fuente.split('<script>')[1] || ''
		const bloque = (script.match(/components:\s*\{([\s\S]*?)\n\t\},/) || [null, ''])[1]
		const tags = new Set()
		const regex = /<([a-z][a-z0-9]*(?:-[a-z0-9]+)+)[\s>\/]/g
		let coincidencia
		while ((coincidencia = regex.exec(template)) !== null) {
			if (coincidencia[1].indexOf('b-') !== 0) {
				tags.add(coincidencia[1])
			}
		}
		tags.forEach(function(tag) {
			assert.ok(new RegExp('\\b' + a_pascal(tag) + '\\s*:').test(bloque), archivo + ' usa <' + tag + '> sin registrarlo en components')
		})
	})
})

test('DispatchFormModal registra el buscador de proveedor y de articulos', () => {
	const fuente = fs.readFileSync(path.join(carpeta, 'DispatchFormModal.vue'), 'utf8')
	assert.ok(fuente.indexOf("SearchComponent: () => import('@/common-vue/components/search/Index')") !== -1)
})
