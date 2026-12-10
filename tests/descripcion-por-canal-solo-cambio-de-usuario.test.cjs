// Misión descripcion-articulo-por-canal, correcciones de revisión (empresa-spa).
//
//  - Sólo el cambio de la persona modifica el modelo: abrir el artículo, mostrar el texto legado o la
//    normalización de Quill al cargar el HTML no emiten `input` ni escriben en el artículo (así un cambio
//    de precio no vuelve «manual» a un artículo sin migrar, y la API conserva el plano viejo si el campo
//    llega en null).
//  - El alta con catálogo vacío usa la señal `description_channels_available` del índice de artículos.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const text_editor = cargar('common-vue/components/model/form/TextEditor.vue', { 'vue2-editor': { VueEditor: {} } }).default
const wrapper = cargar('components/listado/components/DescripcionPorCanalEditor.vue').default
const app_model_functions = cargar('mixins/model_functions.js', {
	'moment': function () {},
	'@/common-vue/mixins/dates': {},
	'@/mixins/vender/select_payment_methods': {},
	'@/offline/db': {},
}).default

/** Instancia mínima de TextEditor: sólo lo que usan sus métodos y watchers. */
function editor_falso(solo_cambio_de_usuario, html, con_foco) {
	const emitidos = []
	return {
		emitidos,
		ctx: {
			solo_cambio_de_usuario,
			$emit: (nombre, valor) => emitidos.push([nombre, valor]),
			$refs: { editor: { quill: { hasFocus: () => con_foco, root: { innerHTML: html } } } },
		},
	}
}

test('TextEditor en modo normal: cada cambio del contenido emite input (comportamiento de siempre)', () => {
	const { ctx, emitidos } = editor_falso(false, '<p>a</p>', false)
	text_editor.watch.local_value.call(ctx, '<p>a</p>')
	text_editor.methods.on_text_change.call(ctx, {}, {}, 'user')
	assert.deepEqual(emitidos, [['input', '<p>a</p>']])
})

test('TextEditor solo_cambio_de_usuario: el contenido cargado por value / la normalización no emiten', () => {
	const { ctx, emitidos } = editor_falso(true, '<p class="x">legado</p>', false)
	text_editor.watch.local_value.call(ctx, '<p class="x">legado</p>')
	// Quill reescribe el HTML recién cargado: source 'user' pero sin foco; o 'api' con foco.
	text_editor.methods.on_text_change.call(ctx, {}, {}, 'user')
	const con_foco = editor_falso(true, '<p>x</p>', true)
	text_editor.methods.on_text_change.call(con_foco.ctx, {}, {}, 'api')
	assert.deepEqual(emitidos, [])
	assert.deepEqual(con_foco.emitidos, [])
})

test('TextEditor solo_cambio_de_usuario: tipear, pegar o usar la barra (source user, con foco) emite el HTML', () => {
	const { ctx, emitidos } = editor_falso(true, '<p><strong>nuevo</strong></p>', true)
	text_editor.methods.on_text_change.call(ctx, {}, {}, 'user')
	assert.deepEqual(emitidos, [['input', '<p><strong>nuevo</strong></p>']])
})

test('TextEditor solo_cambio_de_usuario: vaciar a propósito emite "" (no null)', () => {
	const { ctx, emitidos } = editor_falso(true, '<p><br></p>', true)
	text_editor.methods.on_text_change.call(ctx, {}, {}, 'user')
	assert.deepEqual(emitidos, [['input', '']])
})

/** `this` del wrapper con un artículo en el store y el set de Vue. */
function wrapper_con(field, model) {
	const ctx = {
		field,
		$store: { state: { article: { model } } },
		$set: (obj, key, valor) => { obj[key] = valor },
	}
	for (const nombre of Object.keys(wrapper.methods)) {
		ctx[nombre] = wrapper.methods[nombre].bind(ctx)
	}
	for (const nombre of Object.keys(wrapper.computed)) {
		Object.defineProperty(ctx, nombre, { get: () => wrapper.computed[nombre].call(ctx) })
	}
	ctx.hasExtencion = () => false
	return ctx
}

test('Wrapper: el texto legado se MUESTRA pero el modelo queda en null (la API conserva el plano viejo)', () => {
	const articulo = { id: 7, general_description: null, meli_description_html: null, descripcion: 'Tornillo', meli_descripcion: 'Para ML', descriptions: [] }
	const general = wrapper_con('general_description', articulo)
	const meli = wrapper_con('meli_description_html', articulo)
	assert.equal(general.current_value, '<p>Tornillo</p>')
	assert.equal(meli.current_value, '<p>Para ML</p>')
	assert.equal(articulo.general_description, null)
	assert.equal(articulo.meli_description_html, null)
})

test('Wrapper: la tienda online no tiene legado; un campo vaciado a propósito no se vuelve a llenar', () => {
	const articulo = { id: 7, general_description: '', online_store_description: null, descripcion: 'Tornillo', descriptions: [] }
	assert.equal(wrapper_con('online_store_description', articulo).current_value, '')
	assert.equal(wrapper_con('general_description', articulo).current_value, '')
})

test('Wrapper: el HTML migrado se muestra tal cual (clases incluidas) y sólo set_value, que llama el editor ante un cambio de usuario, escribe', () => {
	const html = '<p class="ql-align-center">Hola</p>'
	const articulo = { id: 7, general_description: html }
	const general = wrapper_con('general_description', articulo)
	assert.equal(general.current_value, html)
	assert.equal(articulo.general_description, html)
	general.set_value('<p>editado</p>')
	assert.equal(articulo.general_description, '<p>editado</p>')
})

test('Alta con catálogo vacío: la señal description_channels_available del índice muestra los campos nuevos', () => {
	const contexto = (article) => ({ $store: { state: { article } } })
	const alta = {}
	const f = app_model_functions.methods.api_manda_descripcion_por_canal
	assert.equal(f.call(contexto({ models: [], description_channels_available: true }), alta), true)
	// API anterior: no manda la señal, catálogo vacío -> formulario viejo.
	assert.equal(f.call(contexto({ models: [], description_channels_available: false }), alta), false)
	// Un artículo existente se decide por su propia clave, no por la señal.
	assert.equal(f.call(contexto({ models: [], description_channels_available: true }), { id: 3 }), false)
	assert.equal(f.call(contexto({ models: [], description_channels_available: false }), { id: 3, general_description: null }), true)
})

test('Store article: la mutación guarda la señal', () => {
	const store = cargar('store/article.js', {
		'@/store/__base_store': (opciones) => opciones,
		'axios': {},
		'@/common-vue/mixins/generals': { methods: {} },
		'@/store/article/stock_movement': {},
		'@/store/article/edit_addresses_stock': {},
		'@/store/article/edit_variants_stock': {},
	}).default
	const state = { description_channels_available: false }
	assert.equal(store.state.description_channels_available, false)
	store.mutations.setDescriptionChannelsAvailable(state, true)
	assert.equal(state.description_channels_available, true)
})

// ---- Envío sólo de las descripciones editadas (artículo cacheado offline antes de la unificación) ----
const envio = cargar('utils/descripcion_por_canal.js')

/** Artículo tal como lo deja el caché offline: claves nuevas en null, flags y copias planas. */
function articulo_cacheado() {
	return {
		id: 7, name: 'Tornillo', general_description: null, online_store_description: null, meli_description_html: null,
		general_description_manual: false, online_store_description_is_manual: true,
		descripcion: 'Tornillo', meli_descripcion: 'Para ML', descriptions: [{ id: 1 }],
	}
}
/** La función de props_to_send_on_save_function, con `this.model` y el store mínimo. */
function mixin_con(model) {
	const ctx = { model, $store: { state: { article: { models: [] } } } }
	ctx.api_manda_descripcion_por_canal = app_model_functions.methods.api_manda_descripcion_por_canal.bind(ctx)
	return (payload) => app_model_functions.methods.props_descripcion_por_canal_a_enviar.call(ctx, payload)
}

test('Envío API nueva: editar sólo Tienda online NO reenvía general_description null cacheado ni flags ni planos', () => {
	const model = articulo_cacheado()
	const enviar = mixin_con(model)
	wrapper_con('online_store_description', model).set_value('<p>Para la tienda</p>')
	const payload = enviar({ ...model })
	assert.equal(payload.online_store_description, '<p>Para la tienda</p>')
	for (const clave of ['general_description', 'meli_description_html', 'general_description_manual', 'online_store_description_is_manual', 'descripcion', 'meli_descripcion']) {
		assert.equal(clave in payload, false, clave + ' no debe viajar')
	}
	assert.equal(payload.name, 'Tornillo')
	assert.deepEqual(payload.descriptions, [{ id: 1 }])
	// El modelo no se toca: al reabrir y guardar de nuevo sigue funcionando.
	assert.equal(model.online_store_description, '<p>Para la tienda</p>')
	assert.equal(model.general_description, null)
})

test('Envío API nueva: sin ninguna edición no viaja ninguna descripción', () => {
	const model = articulo_cacheado()
	const payload = mixin_con(model)({ ...model })
	assert.deepEqual(Object.keys(payload).filter(k => /description|descripcion/.test(k) && k != 'descriptions'), [])
})

test('Envío API nueva: la marca no se envía y el vaciado editado viaja explícito', () => {
	const model = articulo_cacheado()
	wrapper_con('general_description', model).set_value('')
	const payload = mixin_con(model)({ ...model })
	assert.equal(payload.general_description, '<p><br></p>')
	assert.equal(Object.keys(payload).includes('__descripciones_editadas'), false)
	assert.equal(model.general_description, '')
})

test('Envío API nueva: el resultado de IA marca sólo Categoría', () => {
	const model = articulo_cacheado()
	envio.marcar_descripcion_editada(model, 'general_description')
	assert.deepEqual(envio.descripciones_editadas(model), ['general_description'])
	const payload = mixin_con(model)({ ...model, general_description: '<p>IA</p>' })
	assert.equal(payload.general_description, '<p>IA</p>')
	assert.equal('online_store_description' in payload, false)
})

test('Envío API anterior: el payload queda como estaba', () => {
	const model = { id: 3, descripcion: 'x', meli_descripcion: 'y', descriptions: [] }
	const payload = { ...model }
	assert.equal(mixin_con(model)(payload), payload)
})

test('Wrapper: recién guardado un vaciado intencional (source manual, general_description null) el editor de Categoría queda vacío', () => {
	const articulo = {
		id: 7, general_description: null, general_description_source: 'manual', descripcion: 'Tornillo',
		descriptions: [{ title: 'Medidas', content: 'M8' }],
	}
	const general = wrapper_con('general_description', articulo)
	assert.equal(general.legacy_html, '')
	assert.equal(general.current_value, '')
	// Sin la marca manual (artículo sin migrar) el legado se sigue mostrando.
	const sin_migrar = wrapper_con('general_description', { ...articulo, general_description_source: null })
	assert.equal(sin_migrar.current_value.includes('Medidas'), true)
})
