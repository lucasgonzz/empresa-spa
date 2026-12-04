// Que todo componente propio que usa un template de la solapa Transferencias esté registrado en `components`
// (misión transferencias-entre-unidades, c2).
//
// Por qué existe: en otra misión un `search-component` usado en el template pero sin registrar dejó el formulario inutilizable
// y ningún test lo vio (Vue solo avisa en consola y renderiza una etiqueta desconocida). Este test cruza las etiquetas de cada
// template de `src/components/business-units/transfers/` (y del orquestador de la solapa, `business-units/Index.vue`) con lo
// que declara su bloque `components`. Los componentes de bootstrap-vue (`b-*`) y las etiquetas HTML no cuentan.
//
// Ejecutar con: node --test tests/transferencias-componentes-registrados.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')

const raiz = path.resolve(__dirname, '..')
const carpeta = path.join(raiz, 'src', 'components', 'business-units', 'transfers')

/** Etiquetas que no son componentes propios: HTML, SVG y las de Vue / vue-router / bootstrap-vue. */
const NO_PROPIAS = new Set([
	'template', 'slot', 'component', 'transition', 'transition-group', 'keep-alive', 'router-link', 'router-view',
	'div', 'span', 'p', 'a', 'ul', 'ol', 'li', 'strong', 'em', 'i', 'b', 'br', 'hr', 'label', 'button', 'input', 'select',
	'option', 'textarea', 'form', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'small',
	'img', 'svg', 'path', 'section', 'header', 'footer', 'nav',
])

/**
 * Archivos .vue que se revisan: los de la carpeta nueva y el orquestador de la solapa.
 *
 * @returns {Array} Rutas absolutas.
 */
function archivos() {
	let lista = fs.readdirSync(carpeta).filter(function(nombre) {
		return nombre.endsWith('.vue')
	}).map(function(nombre) {
		return path.join(carpeta, nombre)
	})
	lista.push(path.join(raiz, 'src', 'components', 'business-units', 'Index.vue'))
	return lista
}

/**
 * Etiquetas distintas que usa el template de un componente.
 *
 * @param {String} fuente Código del .vue.
 * @returns {Array}
 */
function etiquetas_del_template(fuente) {
	let sfc = compiler.parseComponent(fuente)
	let etiquetas = new Set()
	let regex = /<([A-Za-z][A-Za-z0-9-]*)/g
	let coincidencia
	while ((coincidencia = regex.exec(sfc.template ? sfc.template.content : '')) !== null) {
		etiquetas.add(coincidencia[1])
	}
	return Array.from(etiquetas)
}

/**
 * Texto del bloque `components: { ... }` del script (vacío si no tiene).
 *
 * @param {String} fuente Código del .vue.
 * @returns {String}
 */
function bloque_de_components(fuente) {
	let script = compiler.parseComponent(fuente).script
	let texto = script ? script.content : ''
	let inicio = texto.indexOf('components:')
	if (inicio == -1) {
		return ''
	}
	let abre = texto.indexOf('{', inicio)
	let nivel = 0
	for (let i = abre; i < texto.length; i++) {
		if (texto[i] == '{') {
			nivel++
		} else if (texto[i] == '}') {
			nivel--
			if (nivel == 0) {
				return texto.slice(abre, i + 1)
			}
		}
	}
	return ''
}

/**
 * "search-component" -> "SearchComponent".
 *
 * @param {String} etiqueta
 * @returns {String}
 */
function a_pascal(etiqueta) {
	return etiqueta.split('-').map(function(parte) {
		return parte.charAt(0).toUpperCase() + parte.slice(1)
	}).join('')
}

test('la carpeta de transferencias tiene el orquestador Index.vue y los cinco componentes del plan', () => {
	let nombres = fs.readdirSync(carpeta).sort()
	assert.deepEqual(nombres, ['Index.vue', 'NewTransferModal.vue', 'ReceiveModal.vue', 'ResolveMissingModal.vue', 'SendModal.vue', 'TransfersTable.vue'])
})

archivos().forEach(function(archivo) {
	test('todo componente propio del template de ' + path.relative(raiz, archivo) + ' está registrado en components', () => {
		let fuente = fs.readFileSync(archivo, 'utf8')
		let registrados = bloque_de_components(fuente)
		let sin_registrar = etiquetas_del_template(fuente).filter(function(etiqueta) {
			return !NO_PROPIAS.has(etiqueta.toLowerCase()) && !/^b-/.test(etiqueta)
		}).filter(function(etiqueta) {
			let pascal = a_pascal(etiqueta)
			return !new RegExp('\\b' + pascal + '\\b').test(registrados)
		})
		assert.deepEqual(sin_registrar, [], 'Etiquetas usadas en el template y sin registrar en components')
	})
})

test('el buscador de artículos de NewTransferModal queda registrado (el caso que dejó un formulario inutilizable)', () => {
	let fuente = fs.readFileSync(path.join(carpeta, 'NewTransferModal.vue'), 'utf8')
	assert.match(fuente, /<search-component/)
	assert.match(bloque_de_components(fuente), /SearchComponent/)
})
