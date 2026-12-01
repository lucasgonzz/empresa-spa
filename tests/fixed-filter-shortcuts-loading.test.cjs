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
