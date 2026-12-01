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

function component(relative, api, props = {}, allowed = true) {
	const definition = cargar(relative).default
	return new Vue(Object.assign({}, definition, {
		propsData: props,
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
	resolve({ data: { vehicle_compatibilities: [row] } })
	await flush()
	assert.deepEqual(vm.rows, [row])
	assert.equal(Object.hasOwn(article, 'vehicle_compatibilities'), false)
	vm.remove_row(0)
	assert.deepEqual(article.vehicle_compatibilities, [])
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
	vm.$api.get = () => Promise.resolve({ data: { vehicle_compatibilities: [row] } })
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
	const article = { id: 24, vehicle_compatibilities: [] }
	const vm = component(editor, { get: () => assert.fail('No debe perder la edición') }, { model: article })
	assert.equal(vm.ready, true)
	assert.deepEqual(vm.rows, [])
	vm.add_row()
	vm.update_row(0, 'model', 'Focus')
	assert.equal(article.vehicle_compatibilities[0].model, 'Focus')
	vm.$destroy()
})
