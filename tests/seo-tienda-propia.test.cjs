const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const configuracion = cargar('models/online_configuration.js').default.properties
const articulo = cargar('models/article.js').default.properties
const model_functions = cargar('mixins/model_functions.js', {
	'moment': function () {},
	'@/common-vue/mixins/dates': {},
	'@/mixins/vender/select_payment_methods': {},
	'@/offline/db': {},
}).default.methods

/**
 * Busca los datos del campo y el título de su solapa, igual que el formulario.
 *
 * @param {Array} properties Campos del formulario.
 * @param {string} key Nombre de clave.
 * @returns {Object} Solapa y declaración del campo.
 */
function campo(properties, key) {
	const index = properties.findIndex(function (property) {
		return property.key === key
	})
	assert.ok(index >= 0, 'Falta el campo ' + key)

	const grupos = properties.slice(0, index).filter(function (property) {
		return property.group_title
	})
	return { prop: properties[index], grupo: grupos[grupos.length - 1].group_title }
}

test('la presentación permite editar el título y la descripción de la portada', function () {
	const titulo = campo(configuracion, 'home_seo_title')
	const descripcion = campo(configuracion, 'meta_description')
	assert.equal(titulo.grupo, 'Presentacion')
	assert.equal(descripcion.grupo, titulo.grupo)
	assert.equal(titulo.prop.type, 'text')
	assert.equal(descripcion.prop.type, 'textarea')
	const mostrar = model_functions[titulo.prop.v_if_function]
	assert.equal(mostrar(titulo.prop, {}), false)
	assert.equal(mostrar(titulo.prop, { home_seo_title: null }), false, 'API vieja con columnas nuevas')
	assert.equal(mostrar(titulo.prop, { online_store_seo_editable: true }), false, 'columna sin cargar')
	assert.equal(mostrar(titulo.prop, { home_seo_title: null, online_store_seo_editable: true }), true)
})

test('la ficha permite editar el SEO de la tienda propia sin mostrar campos que la API vieja ignora', function () {
	for (const [key, type] of [['online_store_seo_title', 'text'], ['online_store_seo_description', 'textarea']]) {
		const { prop, grupo } = campo(articulo, key)
		assert.equal(grupo, 'Tienda online')
		assert.equal(prop.type, type)
		assert.equal(prop.if_has_extencion, 'online')
		assert.equal(prop.no_usar_en_filtros, true)
		assert.equal(prop.not_show_on_table, true)
		const mostrar = model_functions[prop.v_if_function]
		const contexto = Object.assign({}, model_functions, {
			hasExtencion: function (extension) { return extension === 'online' },
			owner: { online_configuration: { home_seo_title: null, online_store_seo_editable: true } },
		})
		assert.equal(mostrar.call(contexto, prop, { id: 42 }), false)
		assert.equal(mostrar.call(contexto, prop, { id: 42, [key]: null }), false, 'API vieja con columnas nuevas')
		assert.equal(mostrar.call(contexto, prop, { id: 42, online_store_seo_editable: true }), false, 'columna sin cargar')
		assert.equal(mostrar.call(contexto, prop, { id: 42, [key]: null, online_store_seo_editable: true }), true)
		assert.equal(mostrar.call(contexto, prop, { id: null }), true)
		contexto.owner.online_configuration = { home_seo_title: null }
		assert.equal(mostrar.call(contexto, prop, { id: null }), false, 'API vieja con columnas nuevas al crear')
		contexto.hasExtencion = function () { return false }
		assert.equal(mostrar.call(contexto, prop, { id: 42, [key]: null, online_store_seo_editable: true }), false)
	}

	assert.equal(campo(articulo, 'seo_title').grupo, 'Tienda Nube')
	assert.equal(campo(articulo, 'seo_description').grupo, 'Tienda Nube')
})

test('sólo los campos SEO editados expresan intención de guardado', function () {
	const form_source = readFileSync(path.resolve(__dirname, '../src/common-vue/components/model/ModelForm.vue'), 'utf8')
	assert.match(form_source, /<field-text-input[\s\S]*?@input="set_text_field_value\(prop, \$event\)"/)
	assert.match(form_source, /<b-form-textarea[\s\S]*?@input="run_field_input_hook\(prop, \$event\)"/)
	const contacto = campo(configuracion, 'home_seo_title').prop
	const titulo = campo(articulo, 'online_store_seo_title').prop
	const descripcion = campo(articulo, 'online_store_seo_description').prop
	assert.equal(campo(configuracion, 'meta_description').prop.on_input, undefined)
	const portada = { home_seo_title: null, online_store_seo_editable: true }
	const ficha = { online_store_seo_title: 'Título', online_store_seo_description: 'Vino', online_store_seo_editable: true }
	const contexto = { $set: (object, key, value) => { object[key] = value } }
	assert.equal(Object.hasOwn(portada, 'online_store_seo_changes'), false)
	assert.equal(Object.hasOwn(ficha, 'online_store_seo_changes'), false)
	model_functions[contacto.on_input].call(contexto, contacto, portada, 'Vinos en Córdoba')
	model_functions[titulo.on_input].call(contexto, titulo, ficha, 'Vino Malbec')
	assert.deepEqual({ ...portada }.online_store_seo_changes, { home_seo_title: 'Vinos en Córdoba' })
	assert.deepEqual({ ...ficha }.online_store_seo_changes, { online_store_seo_title: 'Vino Malbec' })
	model_functions[descripcion.on_input].call(contexto, descripcion, ficha, '')
	assert.deepEqual({ ...ficha }.online_store_seo_changes, { online_store_seo_title: 'Vino Malbec', online_store_seo_description: '' })
})
