const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const editor = 'components/listado/components/VehicleCompatibility.vue'
const importer = 'components/listado/components/excel-dropdown-options/VehicleCompatibilityImport.vue'
const row = { brand: 'Ford', model: 'Focus', year_from: 2010, year_to: 2014, observation: null }
const flush = () => new Promise(resolve => setImmediate(resolve))

function source(relative) {
	return fs.readFileSync(path.join(__dirname, '..', 'src', relative), 'utf8')
}

function component(relative, api, props = {}, allowed = true, user = null) {
	const definition = cargar(relative).default
	return new Vue(Object.assign({}, definition, {
		propsData: props,
		data() {
			return { ...definition.data.call(this), user }
		},
		beforeCreate() {
			this.$api = api
			this.can = () => allowed
		},
	}))
}

test('Listado sólo integra el grupo y el importador de compatibilidades con la extensión', () => {
	const model = source('models/article.js')
	const listing = source('views/Listado.vue')
	const excel = source('components/listado/components/excel-dropdown-options/Index.vue')
	assert.match(model, /group_title: 'Compatibilidad de vehículos',\s+if_has_extencion: 'compatibilidad_vehiculos'/)
	assert.match(model, /key: 'vehicle_compatibility_editor'[\s\S]*?if_has_extencion: 'compatibilidad_vehiculos'/)
	assert.match(listing, /#vehicle_compatibility_editor="props"[\s\S]*?:model="props\.model"/)
	assert.match(excel, /hasExtencion\('compatibilidad_vehiculos'\)[\s\S]*?can\('article\.update'\)/)
})

test('una ficha existente no envía filas mientras carga y las elimina al quitar la última', async () => {
	const article = { id: 21 }
	let resolve
	const request = new Promise(done => { resolve = done })
	const vm = component(editor, {
		get(route) {
			assert.equal(route, 'article/21/vehicle-compatibilities')
			return request
		},
	}, { model: article })
	assert.equal(vm.loading, true)
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	resolve({ data: { vehicle_compatibilities: [row], revision: 'visible-revision' } })
	await flush()
	assert.deepEqual(vm.rows, [row])
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities_revision'), false)
	vm.remove_row(0)
	assert.deepEqual(article.vehicle_compatibilities, [])
	assert.equal(article.vehicle_compatibilities_revision, 'visible-revision')
	vm.$destroy()
})

test('un error o una API antigua conserva la ficha y habilita reintentar', async () => {
	const article = { id: 22 }
	const vm = component(editor, { get: () => Promise.reject(Error('API anterior')) }, { model: article })
	await flush()
	assert.equal(vm.loading, false)
	assert.equal(vm.load_failed, true)
	vm.add_row()
	assert.equal(vm.rows.length, 0)
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	vm.$api.get = () => Promise.resolve({ data: { vehicle_compatibilities: [row], revision: 'visible-revision' } })
	await vm.load_rows()
	assert.equal(vm.load_failed, false)
	assert.deepEqual(vm.rows, [row])
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	vm.$destroy()
})

test('el alta de artículo habilita editar sin pedir filas de un identificador inexistente', () => {
	const article = {}
	const vm = component(editor, { get: () => assert.fail('GET inesperado') }, { model: article })
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	vm.add_row()
	assert.equal(article.vehicle_compatibilities.length, 1)
	vm.update_row(0, 'brand', 'Ford')
	assert.equal(article.vehicle_compatibilities[0].brand, 'Ford')
	vm.$destroy()
})

test('el importador envía el Excel como file y presenta los errores del procesamiento', async () => {
	const file = new File(['example'], 'compatibilidades.xlsx')
	const vm = component(importer, {
		post(route, data) {
			assert.equal(route, 'vehicle-compatibility-imports')
			assert.equal(data.get('file'), file)
			return Promise.resolve({ data: { id: 16, status: 'queued' } })
		},
		get(route) {
			assert.equal(route, 'vehicle-compatibility-imports/16')
			return Promise.resolve({
				data: { id: 16, status: 'completed', processed: 2, imported: 1, errors: [{ row: 3, message: 'Código inexistente.' }] },
			})
		},
	})
	vm.file = file
	await vm.submit_import()
	await vm.refresh_status()
	assert.equal(vm.result.status, 'completed')
	assert.equal(vm.result.processed, 2)
	assert.equal(vm.result.imported, 1)
	assert.deepEqual(vm.result.errors, [{ row: 3, message: 'Código inexistente.' }])
	vm.$destroy()
})

test('cambiar de grupo y volver retoma el borrador en la misma ficha', () => {
	const article = { id: 24, vehicle_compatibilities: [], vehicle_compatibilities_revision: 'draft-revision' }
	const vm = component(editor, { get: () => assert.fail('No debe perder la edición') }, { model: article })
	assert.equal(vm.ready, true)
	assert.deepEqual(vm.rows, [])
	vm.add_row()
	vm.update_row(0, 'model', 'Focus')
	assert.equal(article.vehicle_compatibilities[0].model, 'Focus')
	assert.equal(article.vehicle_compatibilities_revision, 'draft-revision')
	vm.$destroy()
})

test('el detalle anterior sin revisión es de lectura y nunca modifica el payload', async () => {
	const article = { id: 25, vehicle_compatibilities_revision: 'token-sin-filas' }
	const vm = component(editor, {
		get: () => Promise.resolve({ data: { vehicle_compatibilities: [row] } }),
	}, { model: article })
	await flush()
	assert.equal(vm.ready, true)
	assert.equal(vm.can_edit, false)
	vm.remove_row(0)
	assert.deepEqual(vm.rows, [row])
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities_revision'), false)
	vm.$destroy()
})

test('guardar sin cerrar relee el nuevo modelo antes de enviar otra revisión', async () => {
	const article = { id: 26 }
	const pending = ['first-revision', 'fresh-revision']
	const vm = component(editor, {
		get: () => Promise.resolve({ data: { vehicle_compatibilities: [row], revision: pending.shift() } }),
	}, { model: article })
	await flush()
	vm.update_row(0, 'brand', 'Peugeot')
	assert.equal(article.vehicle_compatibilities_revision, 'first-revision')

	const saved_article = { id: 26 }
	vm.model = saved_article
	await flush()
	assert.equal(Object.hasOwn(saved_article, 'vehicle_compatibilities'), false)
	assert.equal(Object.hasOwn(saved_article, 'vehicle_compatibilities_revision'), false)
	vm.remove_row(0)
	assert.deepEqual(saved_article.vehicle_compatibilities, [])
	assert.equal(saved_article.vehicle_compatibilities_revision, 'fresh-revision')
	vm.$destroy()
})

function mock_storage(t) {
	const values = new Map()
	const previous = globalThis.window
	globalThis.window = {
		localStorage: {
			getItem: key => values.get(key) || null,
			setItem: (key, value) => values.set(key, value),
			removeItem: key => values.delete(key),
		},
	}
	t.after(() => { globalThis.window = previous })
	return values
}

test('la última importación vuelve al remontar, con el mismo comercio y usuario', async t => {
	const values = mock_storage(t)
	const user = { id: 15, owner_id: 10 }
	const key = 'cc:importacion-compatibilidad-vehiculos:10:15'
	const api = {
		post: () => Promise.resolve({ data: { id: 28, status: 'queued' } }),
		get: () => Promise.resolve({ data: { id: 28, status: 'processing', errors: [{ row: 2, message: 'Controlá el código.' }] } }),
	}
	const first = component(importer, api, {}, true, user)
	first.file = new File(['example'], 'compatibilidades.xlsx')
	await first.submit_import()
	first.$destroy()
	assert.deepEqual(Array.from(values), [[key, '28']])

	const urls = []
	const restored = component(importer, {
		get(route) {
			urls.push(route)
			return api.get()
		},
	}, {}, true, user)
	await flush()
	assert.deepEqual(urls, ['vehicle-compatibility-imports/28'])
	assert.equal(restored.result.status, 'processing')
	assert.equal(restored.active, true)
	assert.ok(restored.status_timer)
	assert.equal(restored.file, null)
	restored.$destroy()
})

test('cambiar usuario o comercio no usa el ID anterior ni muestra una respuesta tardía', async t => {
	const values = mock_storage(t)
	values.set('cc:importacion-compatibilidad-vehiculos:10:15', '28')
	const urls = []
	let resolve
	const vm = component(importer, {
		get(route) {
			urls.push(route)
			return new Promise(done => { resolve = done })
		},
	}, {}, true, { id: 15, owner_id: 10 })
	await flush()
	vm.user = { id: 16, owner_id: 10 }
	await flush()
	vm.user = { id: 15, owner_id: 11 }
	await flush()
	resolve({ data: { id: 28, status: 'completed', errors: [{ row: 2, message: 'Controlá el código.' }] } })
	await flush()
	assert.deepEqual(urls, ['vehicle-compatibility-imports/28'])
	assert.equal(vm.import_id, null)
	assert.equal(vm.result, null)
	vm.$destroy()
})

test('un POST que termina en failed recupera el motivo y lo recupera otra vez al volver', async t => {
	const values = mock_storage(t)
	const user = { id: 10 }
	const result = { id: 32, status: 'failed', errors: [{ row: null, message: 'No se pudo iniciar el trabajo.' }] }
	const urls = []
	const api = {
		post: () => Promise.resolve({ data: { id: 32, status: 'failed' } }),
		get(route) {
			urls.push(route)
			return Promise.resolve({ data: result })
		},
	}
	const vm = component(importer, api, {}, true, user)
	vm.file = new File(['example'], 'compatibilidades.xlsx')
	await vm.submit_import()
	assert.deepEqual(vm.result, result)
	assert.equal(vm.active, false)
	vm.$destroy()
	assert.deepEqual(Array.from(values), [['cc:importacion-compatibilidad-vehiculos:10:10', '32']])

	const restored = component(importer, api, {}, true, user)
	await flush()
	assert.deepEqual(restored.result, result)
	assert.equal(restored.active, false)
	assert.equal(restored.status_timer, null)
	assert.deepEqual(urls, ['vehicle-compatibility-imports/32', 'vehicle-compatibility-imports/32'])
	restored.$destroy()
})

test('al salir del Listado el POST sigue en curso y su respuesta conserva el ID para la misma cuenta', async t => {
	const values = mock_storage(t)
	const user = { id: 15, owner_id: 10 }
	const key = 'cc:importacion-compatibilidad-vehiculos:10:15'
	let resolve
	const vm = component(importer, {
		post(route, body, config) {
			assert.equal(route, 'vehicle-compatibility-imports')
			assert.equal(config.skip_global_error_event, true)
			assert.equal(config.skip_navigation_cancel, true)
			return new Promise(done => { resolve = done })
		},
	}, {}, true, user)
	vm.file = new File(['example'], 'compatibilidades.xlsx')
	const pending = vm.submit_import()
	vm.$destroy()
	resolve({ data: { id: 36, status: 'queued' } })
	await pending
	assert.deepEqual(Array.from(values), [[key, '36']])
	assert.equal(vm.result, null)
	assert.equal(vm.status_timer, null)

	const restored = component(importer, {
		get(route) {
			assert.equal(route, 'vehicle-compatibility-imports/36')
			return Promise.resolve({ data: { id: 36, status: 'completed' } })
		},
	}, {}, true, user)
	await flush()
	assert.equal(restored.result.status, 'completed')
	restored.$destroy()
})
