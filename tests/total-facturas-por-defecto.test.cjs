// Misión total-facturas-por-defecto (empresa-spa): el negocio elige si una compra nueva arranca con
// «Total de las facturas» activado.
//
//   CA8  common-vue (mixins/display.js): un checkbox que declara `value_function` nace con su valor.
//   CA9  utils/provider_order_total_from_afip_tickets_default.js, el método del mixin
//        model_functions.js y la prop del modelo models/provider_order.js.
//   CA10 la opción en Configuración (models/user.js), grupo 'Modulo de COMPRAS', sólo para el dueño.
//
// Ejecutar con: node --test tests/total-facturas-por-defecto.test.cjs
// Sin servidores ni Playwright: funciones puras con el cargador de módulos ESM.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const display = cargar('common-vue/mixins/display.js').default
const modelo_compra = cargar('models/provider_order.js').default
const modelo_usuario = cargar('models/user.js').default

// El mixin importa moment, dexie y otros mixins que estas funciones no usan: se reemplazan por vacíos.
const mixin = cargar('mixins/model_functions.js', {
	'moment': function () {},
	'@/common-vue/mixins/dates': {},
	'@/mixins/vender/select_payment_methods': {},
	'@/offline/db': {},
}).default

const RUTA_UTIL = 'utils/provider_order_total_from_afip_tickets_default.js'
const COLUMNA = 'provider_order_total_from_afip_tickets_default'
const BANDERA = 'total_from_provider_order_afip_tickets'
const FUNCION = 'initial_total_from_afip_tickets_value'

/** Dueños posibles y el valor con el que tiene que arrancar la compra nueva. */
const casos_de_duenio = [
	['columna en 1', { [COLUMNA]: 1 }, 1],
	['columna en true', { [COLUMNA]: true }, 1],
	["columna en '1'", { [COLUMNA]: '1' }, 1],
	['columna en 0', { [COLUMNA]: 0 }, 0],
	['columna en false', { [COLUMNA]: false }, 0],
	['sin la clave (API vieja)', {}, 0],
	['sin dueño', null, 0],
]

/**
 * Corre getSelectAndCheckboxProps del mixin real para un formulario NUEVO.
 *
 * @param {Array} props Propiedades del modelo.
 * @param {object} contexto Funciones y datos del `this` del componente.
 * @returns {Array}
 */
function props_de_un_alta(props, contexto) {
	const componente = Object.assign({ modelPropertiesFromName: () => props }, contexto)
	const error_original = console.error
	console.error = function () {}
	try {
		return display.methods.getSelectAndCheckboxProps.call(componente, null, 'cualquiera')
	} finally {
		console.error = error_original
	}
}

/**
 * @param {Array} props
 * @param {string} key
 * @returns {*} El valor con el que nace la propiedad, o undefined si no se empujó.
 */
function valor_de(props, key) {
	const prop = props.find(p => p.key === key)
	return prop ? prop.value : undefined
}

// ---------------------------------------------------------------------------------------------- CA8

test('CA8: un checkbox con value_function nace con lo que devuelve la función (1 o 0)', function () {
	const props = props_de_un_alta([
		{ key: 'prendido', type: 'checkbox', value: 0, value_function: 'da_uno' },
		{ key: 'sin_value', type: 'checkbox', value_function: 'da_uno' },
		{ key: 'apagado', type: 'checkbox', value: 0, value_function: 'da_cero' },
	], { da_uno: () => 1, da_cero: () => 0 })

	assert.equal(valor_de(props, 'prendido'), 1)
	assert.equal(valor_de(props, 'sin_value'), 1)
	assert.equal(valor_de(props, 'apagado'), 0)
})

test('CA8: sin value_function el checkbox sigue en 0, y select y date no cambian', function () {
	const props = props_de_un_alta([
		{ key: 'checkbox_comun', type: 'checkbox' },
		{ key: 'select_comun', type: 'select' },
		{ key: 'select_con_funcion', type: 'select', value_function: 'inicial' },
		{ key: 'fecha_con_funcion', type: 'date', value_function: 'hoy' },
		{ key: 'fecha_comun', type: 'date' },
	], { inicial: () => 7, hoy: () => '2026-12-10' })

	assert.equal(valor_de(props, 'checkbox_comun'), 0)
	assert.equal(valor_de(props, 'select_comun'), 0)
	assert.equal(valor_de(props, 'select_con_funcion'), 7)
	assert.equal(valor_de(props, 'fecha_con_funcion'), '2026-12-10')
	assert.equal(props.length, 4, 'la fecha sin función no se empuja')
})

// ---------------------------------------------------------------------------------------------- CA9

test('CA9: initial_total_from_afip_tickets(owner) devuelve 1 sólo si el dueño la tiene prendida', function () {
	const { initial_total_from_afip_tickets } = cargar(RUTA_UTIL)

	casos_de_duenio.forEach(function ([nombre, owner, esperado]) {
		assert.strictEqual(initial_total_from_afip_tickets(owner), esperado, nombre)
	})
	assert.strictEqual(initial_total_from_afip_tickets(undefined), 0, 'dueño undefined')
})

test('CA9: el método del mixin lee this.owner', function () {
	assert.equal(typeof mixin.methods[FUNCION], 'function', 'falta ' + FUNCION + ' en model_functions.js')

	casos_de_duenio.forEach(function ([nombre, owner, esperado]) {
		assert.strictEqual(mixin.methods[FUNCION].call({ owner }), esperado, nombre)
	})
})

test('CA9: la prop del modelo de compra declara la value_function', function () {
	const prop = modelo_compra.properties.find(p => p.key === BANDERA)

	assert.ok(prop, 'falta la prop ' + BANDERA)
	assert.equal(prop.type, 'checkbox')
	assert.equal(prop.value_function, FUNCION)
})

test('CA9: una compra nueva arranca con el valor del dueño (modelo y mixin reales)', function () {
	const prop = modelo_compra.properties.find(p => p.key === BANDERA)

	;[[{ [COLUMNA]: true }, 1], [{ [COLUMNA]: false }, 0]].forEach(function ([owner, esperado]) {
		const contexto = { owner }
		if (mixin.methods[FUNCION]) {
			contexto[FUNCION] = mixin.methods[FUNCION]
		}
		assert.strictEqual(valor_de(props_de_un_alta([prop], contexto), BANDERA), esperado)
	})
})

// --------------------------------------------------------------------------------------------- CA10

test('CA10: Configuración tiene el grupo Modulo de COMPRAS con la opción, sólo para el dueño', function () {
	const props = modelo_usuario.properties
	const inicio = props.findIndex(p => p.group_title === 'Modulo de COMPRAS')

	assert.notEqual(inicio, -1, "falta el grupo 'Modulo de COMPRAS'")

	// Las propiedades del grupo son las que siguen hasta el próximo group_title.
	const siguiente = props.findIndex((p, i) => i > inicio && p.group_title)
	const del_grupo = props.slice(inicio + 1, siguiente === -1 ? props.length : siguiente)
	const prop = del_grupo.find(p => p.key === COLUMNA)

	assert.ok(prop, 'la opción tiene que estar dentro del grupo')
	assert.equal(prop.type, 'checkbox')
	assert.strictEqual(prop.value, 0)
	assert.equal(prop.v_if_function, 'is_owner_v_if_function')
})
