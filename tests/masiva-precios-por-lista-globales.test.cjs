// Actualización masiva de artículos: con listas de precios, las tarjetas GLOBALES de margen y precio
// manual (`percentage_gain` y `price`) no deben aparecer junto a las tarjetas por lista
// (misión precios-masivos-listas, corrección hallada en la verificación de interfaz).
//
// A diferencia de tests/masiva-precios-por-lista.test.cjs, acá NO se stubbea showProperty: se usa el real
// de src/common-vue/mixins/generals.js, que devuelve `this.can(property.can)` antes de mirar extensiones
// y por eso dejaba pasar `percentage_gain` aun con listas. Sólo son dobles can / hasExtencion / store.
//
// Ejecutar con: node --test tests/masiva-precios-por-lista-globales.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const Update = cargar('common-vue/components/view/header/opciones-filtrados-seleccion/Update.vue').default
// El mixin real. El helper `cargar` no deja pasar imports de paquetes en módulos anidados, así que acá se
// transforma con babel cada .js de src/ que el mixin arrastra y se le da un require propio: paquetes reales
// de node_modules (moment, numeral...) y los imports internos (`@/...`, relativos) de forma recursiva.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const babel = require('@babel/core')
const raiz_src = path.resolve(__dirname, '..', 'src')
const cache_modulos = new Map()

/**
 * Carga un .js de src/ (ruta relativa a src/, con o sin extensión) resolviendo sus imports.
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {object} Exports del módulo.
 */
function cargar_real(ruta) {
	if (!/\.js$/.test(ruta)) {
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
const generales = cargar_real('common-vue/mixins/generals.js').default

/** Propiedades del artículo (copia fiel de src/models/article.js: mismo `can` e if_has_not_extencions). */
const SIN_MARGEN_NI_PRECIO = ['articulo_margen_de_ganancia_segun_lista_de_precios', 'lista_de_precios_por_categoria']
const PROPS = [
	{ text: 'costo', key: 'cost', type: 'number', type_to_update: 'number', use_to_update: true },
	{
		text: 'margen de ganancia', key: 'percentage_gain', can: 'article.percentage_gain', type: 'number',
		type_to_update: 'number', use_to_update: true, if_has_not_extencions: SIN_MARGEN_NI_PRECIO,
	},
	{
		text: 'Precio manual', key: 'price', type: 'number', use_to_update: true,
		if_has_not_extencions: SIN_MARGEN_NI_PRECIO,
	},
]

const LISTAS_NORMALES = [
	{ id: 1, name: 'Minorista', es_precio_final: 0 },
	{ id: 2, name: 'Mayorista', es_precio_final: 0 },
]

/**
 * Arma el modal con los métodos reales de Update.vue y el showProperty / check_has_not_extencions reales.
 *
 * @param {object} opciones { listas, muestra_listas, extensiones }
 * @returns {object} El "this" del componente.
 */
function montar(opciones) {
	const config = Object.assign({ listas: LISTAS_NORMALES, muestra_listas: true, extensiones: [] }, opciones || {})
	const vista = Object.assign({}, Update.methods, {
		model_name: 'article',
		muestra_listas: config.muestra_listas,
		listas_visibles: config.listas,
		form_field_cards: [],
		selected_group_title: null,
		$store: { state: { price_type: { models: config.listas } } },
		hasExtencion: nombre => {
			if (nombre == 'articulo_margen_de_ganancia_segun_lista_de_precios') {
				return config.muestra_listas
			}
			return config.extensiones.includes(nombre)
		},
		can: permiso => permiso == 'article.percentage_gain',
		propText: prop => prop.text,
		showProperty: generales.methods.showProperty,
		check_has_not_extencions: generales.methods.check_has_not_extencions,
		debe_mostrar_selector_neto_bruto: () => false,
	})
	Object.defineProperty(vista, 'properties_to_update', { get: () => PROPS, enumerable: true })
	Object.defineProperty(vista, 'model_properties', { get: () => [{ group_title: 'Precio' }].concat(PROPS), enumerable: true })
	Object.keys(Update.computed).forEach(nombre => {
		if (['properties_to_update', 'model_properties'].includes(nombre)) {
			return
		}
		Object.defineProperty(vista, nombre, { get: () => Update.computed[nombre].call(vista), enumerable: true })
	})
	return vista
}

const claves = vista => vista.form_field_cards.map(tarjeta => tarjeta.prop_key)

test('con listas sin «Precio final», el grupo Precio no tiene percentage_gain ni price y sí las 2xN por lista', () => {
	const vista = montar()
	vista.set_form()
	assert.deepEqual(claves(vista), [
		'cost', 'percentage_gain_lista_1', 'price_lista_1', 'percentage_gain_lista_2', 'price_lista_2',
	])
})

test('con «Precio final» y otras listas, percentage_gain y price salen una sola vez con la etiqueta de esa lista', () => {
	const vista = montar({
		listas: [
			{ id: 1, name: 'Precio final', es_precio_final: 1 },
			{ id: 2, name: 'Mayorista', es_precio_final: 0 },
		],
	})
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost', 'percentage_gain', 'price', 'percentage_gain_lista_2', 'price_lista_2'])
	const por_clave = {}
	vista.form_field_cards.forEach(t => { por_clave[t.prop_key] = t })
	assert.equal(por_clave.percentage_gain.label, 'Margen de ganancia — lista Precio final')
	assert.equal(por_clave.price.label, 'Precio manual — lista Precio final')
})

test('sin listas, percentage_gain y price quedan como siempre (con su etiqueta original)', () => {
	const vista = montar({ muestra_listas: false, listas: [] })
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost', 'percentage_gain', 'price'])
	assert.equal(vista.form_field_cards[1].label, 'margen de ganancia')
	assert.equal(vista.form_field_cards[2].label, 'Precio manual')
})

test('con ventas en dólares el formulario queda idéntico al de hoy (las globales no se tocan)', () => {
	const vista = montar({ extensiones: ['ventas_en_dolares'] })
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost', 'percentage_gain', 'price'])
})
