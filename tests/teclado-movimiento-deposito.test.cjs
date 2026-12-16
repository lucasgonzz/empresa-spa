const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const ruta = 'common-vue/components/model/ModelForm.vue'
const form = cargar(ruta, {
	'@/common-vue/components/model/HasMany': {},
	'@/common-vue/components/model/BelongsToManyCheckbox': {},
	'@/common-vue/components/display/cards/Index': {},
	'@/common-vue/components/model/images/Index': {},
	'@/common-vue/components/BtnLoader': {},
	'@/common-vue/components/model/GroupPorps': {},
	'@/common-vue/components/model/form/FieldCheckboxToggle': {},
	'@/components/expenses/components/PaymentMethodsTable': {},
	'@/common-vue/mixins/model_functions': {},
	'@/common-vue/helpers/column_preferences_helper': {},
}).default
const modal = cargar('common-vue/components/search/Modal.vue', {
	'@/common-vue/components/display/TableComponent': {},
	'@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue': {},
	'@/common-vue/helpers/column_preferences_helper': {},
}).default
const search = cargar('common-vue/components/search/Index.vue', {
	'@/common-vue/components/search/Modal': modal,
}).default
const movimiento = cargar('models/deposit_movement.js').default
const prop = movimiento.properties.find(prop => prop.key === 'articles')

const compra = cargar('models/provider_order.js').default.properties.find(prop => prop.key === 'articles')

/* Conecta los métodos de los tres componentes. El test controla por separado el evento hidden y el render. */
function armar_formulario(t, { model_name = 'provider_order', extension = false, prop_relacion = compra, editable = true } = {}) {
	t.mock.method(console, 'log', () => {})
	const doc = { activeElement: null }
	const control = (visible = true) => ({
		isConnected: true,
		focus() { doc.activeElement = this },
		getClientRects: () => visible ? [{}] : [],
	})
	const buscador = control()
	const cantidad = control()
	const costo = control()
	const modal_input = control()
	const grupo = { querySelector: () => buscador }
	const tabla = {
		querySelector: () => ({
			querySelectorAll: () => editable ? [control(false), cantidad, costo] : [],
			querySelector: () => cantidad,
		}),
	}
	const ticks = []
	const commits = []
	const vm = {
		...form.methods,
		[prop_relacion.toast_function]() {},
		setTableFocus() {},
		relacion_pendiente_de_foco: null,
		model_name,
		model: { [prop_relacion.key]: [] },
		hasExtencion: () => extension,
		useSearch: () => true,
		$el: { isConnected: true, querySelector: () => grupo },
		$refs: {
			['relation-search-' + prop_relacion.key]: [{ $el: grupo }],
			['relation-table-' + prop_relacion.key]: [{ $el: tabla }],
		},
		$nextTick: fn => ticks.push(fn),
		$store: {
			state: { [model_name]: {} },
			commit(nombre, payload) {
				commits.push(nombre)
				vm.model = payload.model
			},
		},
		$toast: { error() {} },
		setModel(model) { vm.model = model },
	}
	global.document = doc
	global.CSS = { escape: value => value }
	global.getComputedStyle = () => ({ visibility: 'visible' })
	t.after(() => {
		delete global.document
		delete global.CSS
		delete global.getComputedStyle
	})
	const flush = () => {
		while (ticks.length) ticks.shift()()
	}
	return { vm, doc, buscador, cantidad, costo, tabla, modal_input, commits, flush, prop_relacion }
}

/* Selecciona el resultado con el modal real. El cierre termina cuando el test llama a hidden(). */
function seleccionar(formulario, articulo, con_enter = true) {
	const { vm, prop_relacion, buscador, modal_input, flush } = formulario
	modal_input.focus()
	const busqueda = {
		$emit(nombre, payload) {
			assert.equal(nombre, 'setSelected')
			vm.setSelected(payload)
		},
		prop: prop_relacion,
		setInputValue() {},
	}
	const modal_vm = {
		...modal.methods,
		modal_visible: true,
		selected_index: 0,
		results: [articulo],
		finish_columns_editing() {},
		$bvModal: { hide() {} },
		$emit(nombre, item, results, por_enter) {
			if (nombre === 'setSelected') search.methods.setSelected.call(busqueda, item, results, por_enter)
			if (nombre === 'search-hidden') vm.enfocar_fila_agregada(prop_relacion)
		},
	}
	busqueda.$refs = { search_modal: modal_vm }
	if (con_enter) {
		modal_vm.ya_se_busco = true
		modal_vm.pulso_enter()
	} else {
		modal_vm.emitSetSelected(articulo)
	}
	return {
		hidden() {
			modal_vm.onModalHidden()
			buscador.focus()
			flush()
		},
	}
}

function enter_en_fila({ vm, prop_relacion, tabla }, type) {
	const llamada = []
	vm.enter_en_relacion(prop_relacion, {
		target: { matches: () => true, closest: () => tabla },
		currentTarget: tabla,
		type,
		preventDefault() { llamada.push('preventDefault') },
		stopPropagation() { llamada.push('stopPropagation') },
	})
	return llamada
}

test('una compra inserta primero tanto con clic como con Enter y espera el cierre del modal para enfocar', t => {
	const formulario = armar_formulario(t)
	const { vm, doc, cantidad, costo, modal_input, buscador, flush } = formulario
	const fila_anterior = { id: 12, pivot: { amount: '3' } }
	vm.model.articles.push(fila_anterior)

	const cierre = seleccionar(formulario, { id: 24 })
	assert.deepEqual(vm.model.articles.map(fila => fila.id), [24, 12])
	flush()
	assert.equal(doc.activeElement, modal_input)
	cierre.hidden()
	assert.equal(doc.activeElement, cantidad)
	vm.model.articles[0].pivot.amount = '8'
	costo.focus()
	assert.deepEqual(enter_en_fila(formulario, 'keydown'), ['preventDefault', 'stopPropagation'])
	assert.equal(doc.activeElement, costo)
	assert.deepEqual(enter_en_fila(formulario, 'keyup'), ['preventDefault', 'stopPropagation'])
	assert.equal(doc.activeElement, buscador)

	seleccionar(formulario, { id: 32 }, false).hidden()
	assert.equal(doc.activeElement, cantidad)
	assert.deepEqual(vm.model.articles.map(fila => fila.pivot.amount), ['', '8', '3'])
	assert.equal(vm.model.articles[2], fila_anterior)
})

test('un movimiento de depósito conserva dos filas independientes del mismo artículo', t => {
	const formulario = armar_formulario(t, { model_name: 'deposit_movement', extension: true, prop_relacion: prop })
	const { vm, doc, cantidad } = formulario
	const articulo = { id: 24, article_variants: [{ id: 6 }, { id: 7 }] }
	for (const [variante, unidades] of [[6, '8'], [7, '2']]) {
		seleccionar(formulario, articulo).hidden()
		assert.equal(doc.activeElement, cantidad)
		vm.model.articles[0].pivot.article_variant_id = variante
		vm.model.articles[0].pivot.amount = unidades
	}
	assert.deepEqual(vm.model.articles.map(fila => fila.pivot.amount), ['2', '8'])
	assert.deepEqual(vm.model.articles.map(fila => fila.pivot.article_variant_id), [7, 6])
	assert.equal(articulo.pivot, undefined)

	vm.removeModel(prop, vm.model.articles[1])
	assert.deepEqual(vm.model.articles.map(fila => fila.pivot.article_variant_id), [7])
})

test('un has_many seleccionable pone la fila arriba y enfoca su primer editor visible', t => {
	const relacion = { key: 'filas', type: 'search', has_many: { model_name: 'article', models_from_parent_prop: {} } }
	const formulario = armar_formulario(t, { prop_relacion: relacion })
	const { vm, doc, cantidad } = formulario
	vm.model.filas.push({ id: 12 })
	seleccionar(formulario, { id: 24 }).hidden()
	assert.deepEqual(vm.model.filas.map(fila => fila.id), [24, 12])
	assert.equal(doc.activeElement, cantidad)
})

test('sin campos editables y al elegir un duplicado rechazado se puede seguir desde el buscador', t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })
	const formulario = armar_formulario(t, { editable: false })
	const { vm, doc, buscador } = formulario
	seleccionar(formulario, { id: 24 }).hidden()
	t.mock.timers.runAll()
	assert.equal(doc.activeElement, buscador)
	seleccionar(formulario, { id: 24 }).hidden()
	assert.equal(doc.activeElement, buscador)
	assert.equal(vm.model.articles.length, 1)
})

test('Enter mientras se resalta la primera coincidencia elige esa fila y nunca intenta crear otra', () => {
	const resultado = { id: 24 }
	let elegido
	let altas = 0
	let avisos = 0
	const modal_vm = {
		...modal.methods,
		auto_select: true,
		prop: compra,
		selected_index: -1,
		results: [resultado],
		save_if_not_exist: true,
		search_text: 'Pinza',
		emitSetSelected(modelo) { elegido = modelo },
		saveIfNotExist() { altas++ },
		$toast: { error() { avisos++ } },
	}
	modal_vm.seleccionar_resultado()
	assert.equal(elegido, resultado)
	assert.equal(altas, 0)

	modal_vm.auto_select = false
	elegido = undefined
	modal_vm.seleccionar_resultado()
	assert.equal(elegido, undefined)
	assert.equal(altas, 0)
	assert.equal(avisos, 1)

	/* Fuera de una relación, un buscador sin autoselección permite crear con coincidencias parciales. */
	modal_vm.prop = {}
	modal_vm.seleccionar_resultado()
	assert.equal(altas, 1)

	modal_vm.prop = compra
	modal_vm.results = []
	modal_vm.seleccionar_resultado()
	assert.equal(altas, 2)
})
