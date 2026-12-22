// Store de unidades de medida (misión unidades-medida-familias): el formulario del ABM trabaja en
// vivo (`full_reactivity`), así que tiene que editar una COPIA de la fila. Si no, cerrar sin guardar
// (o un rechazo de la API) deja lo tipeado en la tabla y en el select hasta recargar.
//
// Ejecutar con: node --test tests/unidades-de-medida-store.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const babel = require('@babel/core')
const Vue = require('vue')
const Vuex = require('vuex')

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.use(Vuex)

const raiz_src = path.resolve(__dirname, '..', 'src')
const cache_modulos = new Map()

/**
 * Carga un .js de src/ con sus imports y require() en tiempo de ejecución resueltos.
 *
 * @param {string} ruta Ruta relativa a src/, con o sin extensión.
 * @returns {object} Exports del módulo.
 */
function cargar_real(ruta) {
	if (!/\.(js|json)$/.test(ruta)) {
		ruta = fs.existsSync(path.join(raiz_src, ruta + '.js')) ? ruta + '.js' : ruta + '/index.js'
	}
	if (cache_modulos.has(ruta)) {
		return cache_modulos.get(ruta)
	}
	const archivo = path.join(raiz_src, ruta)
	const codigo = babel.transformSync(fs.readFileSync(archivo, 'utf8'), {
		babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'],
	}).code
	const exports = {}
	cache_modulos.set(ruta, exports)
	const envoltura = vm.runInThisContext('(function (exports, require) {' + codigo + '\n})', { filename: archivo })
	envoltura(exports, nombre => {
		if (nombre.startsWith('@/')) {
			return cargar_real(nombre.slice(2))
		}
		if (nombre.startsWith('./') || nombre.startsWith('../')) {
			return cargar_real(path.posix.join(path.posix.dirname(ruta), nombre))
		}
		return require(nombre)
	})
	return exports
}

/** @returns {object} Un Vuex real con el store de unidades y una fila ya descargada. */
function armar_store() {
	const modulo = cargar_real('store/unidad_medida.js').default
	const store = new Vuex.Store({ modules: { unidad_medida: modulo } })
	store.commit('unidad_medida/setModels', [
		{ id: 30, name: 'Bolsa', user_id: 7, family: 'mass', equivalence: 25 },
	])
	return store
}

/** Abre el formulario sobre la fila de la tabla, como hace display.js. */
const abrir = (store, properties = []) => store.commit('unidad_medida/setModel', {
	model: store.state.unidad_medida.models[0],
	properties,
})

test('lo que se tipea en el formulario no toca la fila de la tabla ni del select', () => {
	const store = armar_store()
	abrir(store)
	const formulario = store.state.unidad_medida.model
	Vue.set(formulario, 'name', 'Bolsón')
	Vue.set(formulario, 'family', 'volume')
	Vue.set(formulario, 'equivalence', '3')
	assert.deepEqual(
		['name', 'family', 'equivalence'].map(clave => store.state.unidad_medida.models[0][clave]),
		['Bolsa', 'mass', 25]
	)
	// Cerrar sin guardar y volver a abrir muestra lo que está guardado.
	abrir(store)
	assert.equal(store.state.unidad_medida.model.name, 'Bolsa')
})

test('la copia sigue siendo reactiva y conserva id y propiedades preparadas', () => {
	const store = armar_store()
	abrir(store, [{ key: 'family', value: 'mass' }])
	const formulario = store.state.unidad_medida.model
	assert.equal(formulario.id, 30)
	assert.ok(formulario.__ob__, 'el formulario tiene que ser observable para que la nota se redibuje')
	assert.notEqual(formulario, store.state.unidad_medida.models[0])
})

test('al guardar, la respuesta de la API actualiza la tabla', () => {
	const store = armar_store()
	abrir(store)
	store.commit('unidad_medida/add', { id: 30, name: 'Bolsón', user_id: 7, family: 'mass', equivalence: 30 })
	assert.equal(store.state.unidad_medida.models.length, 1)
	assert.equal(store.state.unidad_medida.models[0].name, 'Bolsón')
})

test('el alta sigue arrancando con los valores por defecto del modelo', () => {
	const store = armar_store()
	store.commit('unidad_medida/setModel', { model: null, properties: [] })
	const nueva = store.state.unidad_medida.model
	assert.equal(nueva.id, null)
	assert.equal(nueva.family, 'unit')
})
