// Unidades de medida organizadas por familia (misión unidades-medida-familias): el select agrupado
// (getOptions real), el filtro fijo del listado, el modelo declarativo del ABM y sus métodos.
//
// Cubre los criterios CA12, CA13, CA14 y la parte declarativa de CA15 del plan de la misión.
//
// Ejecutar con: node --test tests/unidades-de-medida-familias.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const babel = require('@babel/core')
const compiler = require('vue-template-compiler')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false

const raiz_src = path.resolve(__dirname, '..', 'src')
const cache_modulos = new Map()

/**
 * Carga un .js o .vue de src/ resolviendo sus imports y sus require() en tiempo de ejecución
 * (getOptions lee el modelo relacionado con require('@/models/...'), que en la app resuelve webpack).
 *
 * @param {string} ruta Ruta relativa a src/, con o sin extensión.
 * @returns {object} Exports del módulo.
 */
function cargar_real(ruta) {
	if (!/\.(js|vue)$/.test(ruta)) {
		ruta = fs.existsSync(path.join(raiz_src, ruta + '.js')) ? ruta + '.js' : ruta + '/index.js'
	}
	if (cache_modulos.has(ruta)) {
		return cache_modulos.get(ruta)
	}
	const archivo = path.join(raiz_src, ruta)
	let fuente = fs.readFileSync(archivo, 'utf8')
	let plantilla = null
	if (ruta.endsWith('.vue')) {
		const sfc = compiler.parseComponent(fuente)
		fuente = sfc.script.content
		plantilla = sfc.template.content
	}
	const codigo = babel.transformSync(fuente, {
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
	if (plantilla !== null) {
		const compilado = compiler.compile(plantilla, { whitespace: 'condense' })
		assert.deepEqual(compilado.errors, [])
		exports.default.render = new Function(compilado.render)
		exports.default.staticRenderFns = compilado.staticRenderFns.map(estatico => new Function(estatico))
	}
	return exports
}

/**
 * Carga un módulo con TODOS sus imports reemplazados por dobles vacíos, salvo los que se piden reales.
 * Sirve para mirar métodos sueltos de archivos con muchas dependencias (model_functions, Abm.vue).
 *
 * @param {string} ruta Ruta relativa a src/ con extensión.
 * @param {Array} reales Imports que se cargan de verdad.
 * @returns {object} Exports del módulo.
 */
function cargar_aislado(ruta, reales) {
	const fuente = fs.readFileSync(path.join(raiz_src, ruta), 'utf8')
	const dobles = {}
	const expresion = /^\s*import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm
	let coincidencia = expresion.exec(fuente)
	while (coincidencia) {
		if (reales.indexOf(coincidencia[1]) === -1) {
			dobles[coincidencia[1]] = { default: {} }
		}
		coincidencia = expresion.exec(fuente)
	}
	return cargar(ruta, dobles)
}

const generales = cargar_real('common-vue/mixins/generals.js').default

/** Filas como las manda la API nueva, a propósito desordenadas. */
const UNIDADES = [
	{ id: 1, name: 'Unidad', user_id: null, family: 'unit', base_factor: '1.000000' },
	{ id: 2, name: 'Gramo', user_id: null, family: 'mass', base_factor: '1.000000' },
	{ id: 3, name: 'Kilo', user_id: null, family: 'mass', base_factor: '1000.000000' },
	{ id: 4, name: 'Litro', user_id: null, family: 'volume', base_factor: '1000.000000' },
	{ id: 5, name: 'Centimetro', user_id: null, family: 'length', base_factor: '1.000000' },
	{ id: 6, name: 'Metro', user_id: null, family: 'length', base_factor: '100.000000' },
	{ id: 7, name: 'Rollo', user_id: null, family: 'other', base_factor: null },
	{ id: 9, name: 'Tonelada', user_id: null, family: 'mass', base_factor: '1000000.000000' },
	{ id: 10, name: 'Miligramo', user_id: null, family: 'mass', base_factor: '0.001000' },
]

/**
 * Arma un "this" con los métodos reales del mixin generals y un store mínimo.
 *
 * @param {object} stores state.<store>.models por nombre.
 * @returns {object}
 */
function armar_vista(stores) {
	const state = {}
	Object.keys(stores).forEach(nombre => { state[nombre] = { models: stores[nombre] } })
	const funciones = cargar_aislado('mixins/model_functions.js', ['@/utils/unidades_de_medida']).default
	return Object.assign({}, generales.methods, {
		idiom: 'en',
		$store: { state },
		agrupar_unidades_de_medida_por_familia: (funciones.methods || {}).agrupar_unidades_de_medida_por_familia,
	})
}

const nombres = grupo => grupo.options.map(opcion => opcion.text)

test('CA12: el select de unidad de medida sale agrupado por familia y ordenado por tamaño', () => {
	const vista = armar_vista({ unidad_medida: UNIDADES })
	const opciones = vista.getOptions({ key: 'unidad_medida_id', text: 'Unidad medida' })
	assert.equal(opciones[0].value, 0)
	assert.equal(opciones[0].options, undefined)
	const grupos = opciones.slice(1)
	assert.deepEqual(grupos.map(grupo => grupo.label), ['Unidades', 'Peso', 'Volumen', 'Longitud', 'Otras'])
	assert.deepEqual(nombres(grupos[1]), ['Miligramo', 'Gramo', 'Kilo', 'Tonelada'])
	assert.deepEqual(grupos[1].options[0], { value: 10, text: 'Miligramo' })
})

test('CA12: agrupa igual cuando el consumidor rearma la prop (masiva y filtros)', () => {
	const vista = armar_vista({ unidad_medida: UNIDADES })
	const opciones = vista.getOptions({ key: 'unidad_medida_id', text: 'Unidad medida', store: undefined, depends_on: undefined })
	assert.deepEqual(opciones.slice(1).map(grupo => grupo.label), ['Unidades', 'Peso', 'Volumen', 'Longitud', 'Otras'])
})

test('CA12: para otro modelo la salida es la de siempre', () => {
	const vista = armar_vista({ iva: [{ id: 2, percentage: '21', name: '21' }, { id: 3, percentage: '0', name: '0' }] })
	const opciones = vista.getOptions({ key: 'iva_id', text: 'Iva', select_prop_name: 'name' })
	assert.equal(opciones.length, 3)
	assert.deepEqual(opciones.slice(1), [{ value: 2, text: '21' }, { value: 3, text: '0' }])
})

test('CA13: con una API vieja (sólo name) agrupa igual por el nombre', () => {
	const vista = armar_vista({ unidad_medida: [{ id: 3, name: 'Kilo' }, { id: 7, name: 'Rollo' }] })
	const grupos = vista.getOptions({ key: 'unidad_medida_id', text: 'Unidad medida' }).slice(1)
	assert.deepEqual(grupos.map(grupo => grupo.label), ['Peso', 'Otras'])
	assert.deepEqual(nombres(grupos[0]), ['Kilo'])
	assert.deepEqual(nombres(grupos[1]), ['Rollo'])
})

/**
 * "this" del filtro fijo con los métodos reales del componente y del mixin generals.
 *
 * @param {object} stores state.<store>.models por nombre.
 * @returns {object} { vista, componente }
 */
function armar_filtro(stores) {
	const componente = cargar_real('common-vue/components/view/header/buscador-general/FiltrosFijos.vue').default
	const vista = Object.assign(armar_vista(stores), componente.methods)
	return { vista, componente }
}

test('CA14: el filtro fijo por unidad muestra los grupos y el de categoría sigue plano', () => {
	const { vista } = armar_filtro({ unidad_medida: UNIDADES, category: [{ id: 4, name: 'Bebidas' }] })
	const unidades = vista.opcionesRelacion({ key: 'unidad_medida_id', text: 'Unidad medida' })
	assert.equal(unidades[0].value, 0)
	assert.deepEqual(unidades.slice(1).map(grupo => grupo.label), ['Unidades', 'Peso', 'Volumen', 'Longitud', 'Otras'])
	const categorias = vista.opcionesRelacion({ key: 'category_id', text: 'Categoria' })
	assert.equal(categorias.length, 2)
	assert.deepEqual(categorias[1], { value: 4, text: 'Bebidas' })
})

test('CA14: el template del filtro fijo dibuja un optgroup por familia', () => {
	const { componente } = armar_filtro({ unidad_medida: UNIDADES })
	const almacen = { state: { unidad_medida: { models: UNIDADES } } }
	const vista = new Vue({
		mixins: [{ methods: generales.methods }, componente],
		computed: { idiom: () => 'en' },
		beforeCreate() {
			this.$store = almacen
			this.agrupar_unidades_de_medida_por_familia = armar_vista({}).agrupar_unidades_de_medida_por_familia
		},
		propsData: {
			filtros: [{ key: 'unidad_medida_id', text: 'Unidad medida', filter_kind: 'relation' }],
			values: { unidad_medida_id: 3 },
		},
	})
	const grupos = []
	const elegidas = []
	const recorrer = nodo => {
		if (!nodo) {
			return
		}
		if (nodo.tag === 'optgroup') {
			grupos.push(nodo.data.attrs.label)
		}
		if (nodo.tag === 'option' && nodo.data.domProps && nodo.data.domProps.selected) {
			elegidas.push(nodo.data.domProps.value)
		}
		;(nodo.children || []).forEach(recorrer)
	}
	recorrer(vista._render())
	assert.deepEqual(grupos, ['Unidades', 'Peso', 'Volumen', 'Longitud', 'Otras'])
	assert.deepEqual(elegidas, [3])
})

/** @returns {object} Propiedades del modelo declarativo, por key. */
function propiedades() {
	const por_clave = {}
	cargar_real('models/unidad_medida.js').default.properties.forEach(prop => { por_clave[prop.key] = prop })
	return por_clave
}

test('CA15: el modelo declara familia, equivalencia y el formulario que las gobierna', () => {
	const modelo = cargar_real('models/unidad_medida.js').default
	const prop = propiedades()
	assert.equal(prop.name.nota_function, 'unidad_medida_nota_sistema')
	assert.equal(prop.family.type, 'select')
	assert.equal(prop.family.value, 'unit')
	assert.equal(prop.family.required, true)
	assert.equal(prop.family.no_usar_en_filtros, true)
	assert.deepEqual(prop.family.options.map(opcion => [opcion.value, opcion.text]), [
		['unit', 'Unidades'], ['mass', 'Peso'], ['volume', 'Volumen'], ['length', 'Longitud'], ['other', 'Otras'],
	])
	assert.equal(prop.equivalence.type, 'number')
	assert.equal(prop.equivalence.required, true)
	assert.equal(prop.equivalence.v_if_function, 'unidad_medida_muestra_equivalencia')
	assert.equal(prop.equivalence.nota_function, 'unidad_medida_nota_equivalencia')
	assert.equal(prop.equivalence.not_show, true)
	assert.equal(prop.equivalence.no_usar_en_filtros, true)
	assert.equal(prop.equivalence_text.only_show, true)
	assert.equal(prop.equivalence_text.not_show_on_form, true)
	assert.equal(prop.equivalence_text.no_usar_en_filtros, true)
	assert.equal(modelo.select_grouping_function, 'agrupar_unidades_de_medida_por_familia')
	assert.equal(modelo.form_disabled_to_edit_function, 'unidad_medida_es_del_sistema')
	// Sin reactividad completa el formulario edita una copia y la nota no se redibuja al tipear.
	assert.equal(modelo.full_reactivity, true)
	;['kilo', 'litro', 'metro', 'familia', 'docena'].forEach(palabra => {
		assert.ok(modelo.abm_descripcion.palabras_clave.includes(palabra), palabra)
	})
})

test('CA15: las del sistema son de sólo lectura, sin equivalencia editable y con aviso', () => {
	const metodos = cargar_aislado('mixins/model_functions.js', ['@/utils/unidades_de_medida']).default.methods
	const del_sistema = { id: 3, name: 'Kilo', user_id: null, family: 'mass' }
	const propia = { id: 30, name: 'Bolsa', user_id: 7, family: 'mass' }
	const nueva = { id: null, family: 'mass' }
	assert.equal(metodos.unidad_medida_es_del_sistema(del_sistema), true)
	assert.equal(metodos.unidad_medida_es_del_sistema(propia), false)
	assert.equal(metodos.unidad_medida_es_del_sistema(nueva), false)
	assert.match(metodos.unidad_medida_nota_sistema(del_sistema), /viene con el sistema/)
	assert.equal(metodos.unidad_medida_nota_sistema(propia), '')

	const vista = Object.assign({}, metodos)
	assert.equal(vista.unidad_medida_muestra_equivalencia({}, propia), true)
	assert.equal(vista.unidad_medida_muestra_equivalencia({}, nueva), true)
	assert.equal(vista.unidad_medida_muestra_equivalencia({}, del_sistema), false)
	assert.equal(vista.unidad_medida_muestra_equivalencia({}, { id: null, family: 'other' }), false)
})

test('CA15: la nota de equivalencia hace la cuenta con lo que se va cargando', () => {
	const metodos = cargar_aislado('mixins/model_functions.js', ['@/utils/unidades_de_medida']).default.methods
	const nota = modelo => metodos.unidad_medida_nota_equivalencia(modelo)
	assert.equal(nota({ name: 'Bolsa 25 kg', family: 'mass', equivalence: '25' }), '1 Bolsa 25 kg = 25 kilos')
	assert.equal(nota({ name: 'Tonelada', family: 'mass', equivalence: 1000 }), '1 Tonelada = 1.000 kilos')
	assert.equal(nota({ name: 'Bidón', family: 'volume', equivalence: '0.001' }), '1 Bidón = 0,001 litros')
	assert.equal(nota({ name: 'Vara', family: 'length', equivalence: 1 }), '1 Vara = 1 metro')
	assert.equal(nota({ name: 'Caja', family: 'unit', equivalence: 24 }), '1 Caja = 24 unidades')
	assert.equal(
		nota({ name: 'Bolsa', family: 'mass', equivalence: '' }),
		'Cargá a cuántos kilos equivale. Ejemplo: 1 Tonelada = 1.000 kilos.'
	)
	assert.match(nota({ name: 'Caja', family: 'unit' }), /^Cargá a cuántas unidades equivale\./)
	assert.equal(nota({ name: 'Rollo', family: 'other', equivalence: 3 }), '')
})

test('CA15: la solapa está en ABM > Articulos, después de tipo_envase', () => {
	const abm = cargar_real('mixins/abm.js').default
	const vistas = abm.computed.abm_views.call({ owner: null })
	const articulos = vistas.find(vista => vista.view === 'articulos').models
	assert.equal(articulos.indexOf('unidad_medida'), articulos.indexOf('tipo_envase') + 1)
})

test('CA15: el ABM esconde Guardar y Eliminar en una unidad del sistema', () => {
	const metodos = cargar_aislado('mixins/model_functions.js', ['@/utils/unidades_de_medida']).default.methods
	const computado = cargar_aislado('common-vue/views/Abm.vue', []).default.computed.abm_ocultar_guardar_y_eliminar
	const evaluar = (selected_model, model) => computado.call(Object.assign({}, metodos, {
		selected_model,
		$store: { state: { unidad_medida: { model } } },
	}))
	assert.equal(evaluar('unidad_medida', { id: 3, user_id: null }), true)
	assert.equal(evaluar('unidad_medida', { id: 30, user_id: 7 }), false)
	assert.equal(evaluar('unidad_medida', { id: null }), false)
	assert.equal(evaluar('brand', { id: 3 }), false)
})
