const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const search = cargar('common-vue/components/view/header/buscador-general/Index.vue').default
const columns = [
	{ key: 'provider_id', filter_kind: 'relation', shortcut: '*', visible: true },
	{ key: 'category_id', filter_kind: 'relation', shortcut: '!', visible: true },
]

/** Reproduce la apertura con caché vacía y deja controlar cuándo responde el GET. */
function searching_modal(text) {
	const events = []
	let resolve, reject
	const response = new Promise((success, failure) => {
		resolve = success
		reject = failure
	})
	const vm = Object.assign(search.data(), {
		modo: 'modal',
		model_name: 'article',
		query_value: text,
		shortcuts_enabled: true,
		extra_filters: [],
		relation_props: [],
		props_filtrables: [
			{ key: 'provider_id', text: 'Proveedor', type: 'search' },
			{ key: 'category_id', text: 'Categoría', type: 'search' },
		],
		tableColumnPreferenceColumnsFromStore() { return null },
		persistSelection() {},
		$api: { get() { return response } },
		$emit(...event) { events.push(event) },
	})
	for (const [name, method] of Object.entries(search.methods)) {
		if (!(name in vm)) {
			vm[name] = method.bind(vm)
		}
	}
	for (const [name, getter] of Object.entries(search.computed)) {
		if (!(name in vm)) {
			Object.defineProperty(vm, name, { get: getter.bind(vm) })
		}
	}
	vm.loadFiltrosFijos()
	return { vm, events, resolve, reject }
}

test('el primer Enter con atajos al abrir el modal espera las preferencias y ejecuta una búsqueda', async () => {
	const modal = searching_modal('taladro *fertotal !herra')
	modal.vm.buscar('enter')
	modal.vm.buscar('enter')
	assert.deepEqual(modal.events, [])

	modal.resolve({ data: { model: { columns } } })
	await new Promise(setImmediate)

	assert.equal(modal.events.length, 1)
	assert.equal(modal.events[0][0], 'buscar')
	assert.equal(modal.events[0][1].query_value, 'taladro')
	assert.deepEqual(modal.events[0][1].extra_filters, [
		{ key: 'provider_id', operator: 'relation_contains', value: 'fertotal' },
		{ key: 'category_id', operator: 'relation_contains', value: 'herra' },
	])
})

test('durante la carga un código normal busca inmediatamente como antes', () => {
	const modal = searching_modal('B_TH 7490')
	modal.vm.buscar('enter')

	assert.equal(modal.events[0][1].query_value, 'B_TH 7490')
})

test('si falla la carga, el texto se busca tal como se escribió', async () => {
	const modal = searching_modal('taladro *fertotal')
	modal.vm.buscar('enter')
	assert.deepEqual(modal.events, [])
	modal.reject(Error('preferencias no disponibles'))
	await new Promise(setImmediate)

	assert.equal(modal.events.length, 1)
	assert.equal(modal.events[0][1].query_value, 'taladro *fertotal')
	assert.deepEqual(modal.events[0][1].extra_filters, [])
})

/** Usa el modal real con respuestas que la prueba puede liberar a voluntad. */
function result_modal() {
	const component = cargar('common-vue/components/search/Modal.vue', {
		'@/common-vue/components/display/TableComponent': {},
		'@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue': {},
	}).default
	const requests = []
	const vm = Object.assign(component.data(), {
		model_name: 'article',
		contexto: 'vender',
		query_value: '',
		prop_to_filter: { key: 'name' },
		search_from_api: true,
		auto_select: true,
		es_busqueda_de_compra: false,
		$store: { state: { auth: { online: true } } },
		$api: { post() { return new Promise(resolve => requests.push(resolve)) } },
		$toast: { error(message) { assert.fail(message) } },
		$emit() {},
		foco_en_input() {},
	})
	for (const [name, method] of Object.entries(component.methods)) {
		if (!(name in vm)) {
			vm[name] = method.bind(vm)
		}
	}
	for (const [name, descriptor] of Object.entries(component.computed)) {
		if (!(name in vm)) {
			Object.defineProperty(vm, name, typeof descriptor === 'function'
				? { get: descriptor.bind(vm) }
				: { get: descriptor.get.bind(vm), set: descriptor.set.bind(vm) })
		}
	}
	return { vm, requests }
}

test('limpiar el modal descarta la respuesta pendiente y el próximo Enter vuelve a buscar', async () => {
	const { vm, requests } = result_modal()
	vm.onBuscarDesdeBuscadorGeneral({
		query_value: 'taladro',
		raw_query_value: 'taladro *fertotal',
		extra_filters: [{ key: 'provider_id', operator: 'relation_contains', value: 'fertotal' }],
		origen: 'lupa',
	})
	assert.equal(requests.length, 1)
	vm.onLimpiarDesdeBuscadorGeneral()

	requests[0]({ data: { models: { data: [{ id: 10 }], total: 1, last_page: 1 } } })
	await new Promise(setImmediate)

	assert.deepEqual(vm.results, [])
	assert.equal(vm.loading, false)
	assert.equal(vm.searching, false)
	assert.equal(vm.ya_se_busco, false)
	vm.onBuscarDesdeBuscadorGeneral({ query_value: 'martillo', origen: 'enter' })
	assert.equal(requests.length, 2)
})

test('la autoselección ya programada respeta la limpieza del modal', async () => {
	const { vm } = result_modal()
	vm.results = [{ id: 10 }]
	vm.setFirstSelectedRow()
	assert.equal(vm.no_hacer_seleccion, true)
	vm.onLimpiarDesdeBuscadorGeneral()
	await new Promise(resolve => setTimeout(resolve, 230))

	assert.equal(vm.selected_index, -1)
	assert.equal(vm.no_hacer_seleccion, false)
})
