/*
 * Misión soporte-t243-m79 (ticket de soporte #243, Ferretotal) — CA11.
 *
 * El modal de un has_many (la factura dentro de la compra, la alícuota dentro de la factura) mandaba en
 * cada PUT `model_id = store[model_name].selected_model.id`. Ese `selected_model` solo lo escribe
 * `create()` al tocar "Agregar" y nadie lo limpia: era la ÚLTIMA compra donde se agregó una factura, no
 * la compra del modal abierto. La API le hacía caso y la factura se reubicaba sola en esa otra compra.
 *
 * Lo correcto es mandar el padre real del modal (`has_many_parent_model`). Estos tests compilan el
 * <script> de `src/common-vue/components/model/Index.vue` (misma técnica que
 * `compra-guardado-pendiente.test.cjs`) y llaman a `getModelToSend()` y a `setSaveErrorFromApi()`.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const babel = require('@babel/core')
const compiler = require('vue-template-compiler')

const archivo = process.env.MODEL_INDEX_SOURCE || path.join(__dirname, '../src/common-vue/components/model/Index.vue')

/** Compila un módulo ES a CommonJS con Babel (sin leer .babelrc del proyecto). */
function compilar(codigo_fuente) {
	return babel.transformSync(codigo_fuente, {
		babelrc: false, configFile: false,
		plugins: ['@babel/plugin-transform-modules-commonjs'],
	}).code
}

/*
 * El helper real que arma el texto de los errores de validación de Laravel. Se compila el módulo de
 * verdad (sin su `import Vue`, que no hace falta) para que el test no dependa de una copia.
 */
const fuente_helper = fs.readFileSync(path.join(__dirname, '../src/utils/laravel_validation_toast.js'), 'utf8')
const exports_helper = {}
vm.runInNewContext(compilar(fuente_helper), { exports: exports_helper, require: () => ({}), console })

const codigo = compilar(compiler.parseComponent(fs.readFileSync(archivo, 'utf8')).script.content)

/**
 * Arma el componente `model/Index.vue` con lo mínimo para llamar a sus métodos.
 *
 * @param {object} opciones
 * @param {string} opciones.model_name Nombre del modelo del modal.
 * @param {object} opciones.model Modelo que se está editando.
 * @param {object|null} opciones.has_many_parent_model Padre real del modal (null si no es un has_many).
 * @param {object} opciones.state_del_modelo Módulo del store de ese modelo (lo que tenga, p. ej. selected_model).
 */
function escenario({ model_name, model, has_many_parent_model, state_del_modelo }) {
	const exports = {}
	vm.runInNewContext(codigo, {
		exports,
		require: (modulo) => (String(modulo).indexOf('laravel_validation_toast') !== -1 ? exports_helper : {}),
		console: { log() {} },
		setTimeout, clearTimeout,
	})
	const componente = exports.default
	const state = {}
	if (typeof state_del_modelo !== 'undefined') {
		state[model_name] = state_del_modelo
	}
	const contexto = Object.assign(componente.data(), componente.methods, {
		model_name,
		model,
		has_many_parent_model,
		properties: [],
		props_to_send_on_save: [],
		prop_to_send_on_save: null,
		props_to_send_on_save_function: null,
		$refs: {},
		$store: { state },
	})
	return { contexto, state }
}

test('el PUT de un has_many manda el padre real del modal, no la última compra donde se agregó una factura', () => {
	// Compra 1529 (id 1552) abierta; en la 1530 (id 1553) se había tocado "Agregar factura" antes.
	const e = escenario({
		model_name: 'provider_order_afip_ticket',
		model: { id: 1867, provider_order_id: 1552 },
		has_many_parent_model: { id: 1552 },
		state_del_modelo: { selected_model: { id: 1553 } },
	})
	const model_to_send = e.contexto.getModelToSend()
	assert.equal(model_to_send.model_id, 1552)
	assert.equal(model_to_send.id, 1867)
	assert.equal(model_to_send.provider_order_id, 1552)
})

test('un has_many cuyo padre todavía no tiene id (alta temporal) no manda el contexto obsoleto', () => {
	// Compra nueva sin guardar: la factura nace con temporal_id y se engancha por childrens al guardar la compra.
	const e = escenario({
		model_name: 'provider_order_afip_ticket',
		model: { code: '0001-00000001' },
		has_many_parent_model: { articles: [] },
		state_del_modelo: { selected_model: { id: 1553 } },
	})
	const model_to_send = e.contexto.getModelToSend()
	assert.equal(model_to_send.model_id, undefined)
	assert.equal(JSON.stringify(model_to_send).indexOf('model_id'), -1, 'el model_id no viaja en el JSON')
})

test('compatibilidad: sin has_many_parent_model se sigue mandando el selected_model del store', () => {
	const e = escenario({
		model_name: 'provider',
		model: { id: 3, name: 'Rosario' },
		has_many_parent_model: null,
		state_del_modelo: { selected_model: { id: 7 } },
	})
	assert.equal(e.contexto.getModelToSend().model_id, 7)
})

test('compatibilidad: sin has_many_parent_model ni selected_model no hay model_id', () => {
	const sin_selected = escenario({
		model_name: 'provider',
		model: { id: 3 },
		has_many_parent_model: null,
		state_del_modelo: {},
	})
	assert.equal('model_id' in sin_selected.contexto.getModelToSend(), false)

	const sin_modulo = escenario({
		model_name: 'provider',
		model: { id: 3 },
		has_many_parent_model: null,
	})
	assert.equal('model_id' in sin_modulo.contexto.getModelToSend(), false)
})

test('el 422 de la API se ve tal cual en el aviso del modal (texto visible)', () => {
	const mensaje = 'Esta factura ya está cargada en la compra N° 1529. No se puede pasar a otra compra desde acá: si la cargaste en la compra equivocada, borrala y volvé a cargarla en la compra correcta.'
	const e = escenario({
		model_name: 'provider_order_afip_ticket',
		model: { id: 1867 },
		has_many_parent_model: { id: 1552 },
		state_del_modelo: {},
	})
	e.contexto.$set = (objeto, clave, valor) => { objeto[clave] = valor }
	e.contexto.setSaveErrorFromApi({ response: { status: 422, data: { message: mensaje } } })
	assert.equal(e.contexto.save_check_alert_message, mensaje)
	assert.equal(e.contexto.save_check_alert_variant, 'danger')
})
