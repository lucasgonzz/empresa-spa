const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const directory = 'common-vue/components/view/header/buscador-general/'
const search = cargar(directory + 'Index.vue').default
const settings = cargar(directory + 'FiltroFijoModal.vue').default
const properties = [
	{ key: 'provider_id', text: 'Proveedor', type: 'search' },
	{ key: 'category_id', text: 'Categoría', type: 'select' },
	{ key: 'stock', text: 'Stock', type: 'number' },
]

/** Ejecuta los métodos y las propiedades computadas reales, sin montar el DOM ni usar la red. */
function instance_of(component, state) {
	const instance = Object.assign(component.data.call(state), state)
	Object.entries(component.methods).forEach(([name, method]) => {
		if (!(name in instance)) {
			instance[name] = method.bind(instance)
		}
	})
	Object.entries(component.computed).forEach(([name, getter]) => {
		if (!(name in instance)) {
			Object.defineProperty(instance, name, { get: getter.bind(instance) })
		}
	})
	return instance
}

/** Captura el PUT de preferencias, las búsquedas del listado y los eventos locales del modal. */
function search_instance(mode = 'modal') {
	const requests = []
	const actions = []
	const events = []
	const instance = instance_of(search, {
		modo: mode,
		model_name: 'article',
		props_filtrables: properties,
		relation_props: [],
		selected_props: ['name'],
		extra_filters: [{ key: 'provider_id', operator: '=', value: 42 }],
		persistSelection() {},
		$set(target, key, value) { target[key] = value },
		$delete(target, key) { delete target[key] },
		$emit(event, payload) { events.push([event, payload]) },
		$store: { dispatch(...parameters) { actions.push(parameters) } },
		$api: { put(...parameters) { requests.push(parameters); return Promise.resolve() } },
	})
	return { instance, requests, actions, events }
}

/** Arma preferencias que la API ya devuelve, con una configuración por propiedad. */
function fixed_column(key, filter_kind, shortcut, order = 0) {
	return { key, filter_kind, shortcut, visible: true, order, operator: null, default_value: null }
}

/** Captura los cambios emitidos por el formulario de configuración del filtro. */
function settings_instance(configuration, shortcuts_in_use = []) {
	const events = []
	const instance = instance_of(settings, {
		model_name: 'article',
		property: properties[0],
		config_actual: configuration,
		shortcuts_in_use,
		$emit(event, payload) { events.push([event, payload]) },
		$bvModal: { hide() {} },
	})
	instance.inicializarEstado()
	return { instance, events }
}

test('Listado envía el texto normal y combina los dos atajos con el filtro previo', () => {
	const { instance, actions } = search_instance('header')
	instance.applyFiltrosFijosFromColumns([
		fixed_column('provider_id', 'relation', '*'),
		fixed_column('category_id', 'relation', '!', 1),
	])
	instance.query_value = 'taladro *fertotal !herra'
	instance.buscar('enter')

	assert.equal(actions[0][0], 'article/aplicar_busqueda_general_exclusiva')
	const payload = actions[0][1]
	assert.equal(payload.query_value, 'taladro')
	assert.equal(payload.page, 1)
	assert.deepEqual(payload.extra_filters.map(({ key, operator, value }) => ({ key, operator, value })), [
		{ key: 'provider_id', operator: '=', value: 42 },
		{ key: 'provider_id', operator: 'relation_contains', value: 'fertotal' },
		{ key: 'category_id', operator: 'relation_contains', value: 'herra' },
	])
	assert.equal(instance.query_value, 'taladro *fertotal !herra')
})

test('el modal busca con atajos solos y reconoce un cero y un símbolo Unicode', () => {
	const { instance, events } = search_instance()
	instance.applyFiltrosFijosFromColumns([
		fixed_column('provider_id', 'relation', '🛠'),
		fixed_column('stock', 'numeric_presence', '!', 1),
	])
	instance.query_value = '🛠fertotal !0 🛠industrial'
	instance.buscar('enter')

	assert.equal(events[0][0], 'buscar')
	const payload = events[0][1]
	assert.equal(payload.query_value, '')
	assert.deepEqual(payload.extra_filters.slice(1).map(({ key, operator, value }) => ({ key, operator, value })), [
		{ key: 'provider_id', operator: 'relation_contains', value: 'fertotal' },
		{ key: 'stock', operator: 'contains', value: '0' },
		{ key: 'provider_id', operator: 'relation_contains', value: 'industrial' },
	])
})

test('los símbolos desconocidos, sin valor o sin configurar conservan el texto y sus espacios', () => {
	const { instance, events } = search_instance()
	instance.applyFiltrosFijosFromColumns([fixed_column('provider_id', 'relation', '*')])
	instance.query_value = '  taladro  *  ?fertotal  '
	instance.buscar('lupa')

	assert.equal(events[0][1].query_value, '  taladro  *  ?fertotal  ')
	assert.deepEqual(events[0][1].extra_filters, instance.extra_filters)
	instance.applyFiltrosFijosFromColumns([])
	instance.query_value = '*fertotal'
	instance.buscar('enter')
	assert.equal(events[1][1].query_value, '*fertotal')
})

test('se persiste el atajo elegido y la configuración se puede recargar y cambiar', () => {
	const first = search_instance()
	first.instance.onAgregarFiltroFijo(fixed_column('provider_id', 'relation', '*'))
	assert.equal(first.requests[0][0], 'table-column-preference/article/global_search_filters')
	const { columns } = first.requests[0][1]
	assert.equal(columns[0].shortcut, '*')

	const reopened = search_instance()
	reopened.instance.applyFiltrosFijosFromColumns(columns)
	assert.equal(reopened.instance.filtros_fijos[0].shortcut, '*')
	const { instance, events } = settings_instance(reopened.instance.filtros_fijos[0])
	assert.equal(instance.shortcut, '*')
	instance.shortcut = ''
	instance.agregar()
	assert.equal(events[0][0], 'agregar')
	assert.ok(!events[0][1].shortcut)
})

test('la configuración impide caracteres inválidos y símbolos usados por otro filtro', () => {
	const { instance, events } = settings_instance(null, ['*'])
	for (const invalid of ['*', 'a', '5', 'é', '  ', '!!']) {
		instance.shortcut = invalid
		instance.agregar()
		assert.equal(events.length, 0, 'se aceptó ' + JSON.stringify(invalid))
	}

	instance.shortcut = '🛠'
	instance.agregar()
	assert.equal(events[0][0], 'agregar')
	assert.equal(events[0][1].shortcut, '🛠')
})
