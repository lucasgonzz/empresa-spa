// Misión autopartes-versiones-y-equivalencias — lado SPA del ABM «Autopartes» y de Configuración (empresa-spa).
//
// Fija contra el contrato de PLAN.md §2.7 (la API se simula con un `$api` falso):
//  - CA1: la view `autopartes` del ABM y la opción de Configuración dependen de la extensión.
//  - CA10: «Vehículos» renombra, unifica y borra llamando a la API; borrar queda deshabilitado con usos.
//  - CA11: «Vehículos de tus compradores» muestra las filas del reporte y «Sin repuestos cargados».
//
// Contrato de componentes que estos tests le piden a la implementación:
//  abm/autopartes/vehicle-catalog/Index.vue  data {loading, brands, error_message}; métodos load_catalog(),
//    rename_item(level, id, name), merge_items(level, id, target_id), delete_item(level, id),
//    can_delete(level, id), merge_targets(level, id) -> [{id, name}]. Es el único que llama a la API.
//  abm/autopartes/BuyerVehicleReport.vue  data {rows, total_buyers}; métodos load_report(), parts_label(row),
//    catalog_label(row).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz_src = path.join(__dirname, '..', 'src')
const catalog = 'components/abm/autopartes/vehicle-catalog/Index.vue'
const report = 'components/abm/autopartes/BuyerVehicleReport.vue'
const flush = () => new Promise(resolve => setImmediate(resolve))

function source(relative) {
	return fs.readFileSync(path.join(raiz_src, relative), 'utf8')
}

function component(relative, api, props = {}, commits = []) {
	const definition = cargar(relative).default
	return new Vue(Object.assign({}, definition, {
		propsData: props,
		beforeCreate() {
			this.$api = api
			this.can = () => true
			this.$store = { commit: (name, value) => commits.push([name, value]) }
		},
	}))
}

// Árbol del contrato `GET vehicle-catalog`: VW (usado) y Volkswagen, con modelos y versiones.
function tree() {
	return {
		brands: [
			{
				id: 1, name: 'VW', buyer_vehicles_count: 1, models: [
					{ id: 10, name: 'Gol', compatibilities_count: 2, buyer_vehicles_count: 1, versions: [
						{ id: 100, name: '1.6 8V', compatibilities_count: 1, buyer_vehicles_count: 0 },
						{ id: 101, name: '1.4', compatibilities_count: 0, buyer_vehicles_count: 0 },
					] },
					{ id: 11, name: 'Amarok', compatibilities_count: 0, buyer_vehicles_count: 0, versions: [] },
				],
			},
			{
				id: 2, name: 'Volkswagen', buyer_vehicles_count: 0, models: [
					{ id: 12, name: 'Vento', compatibilities_count: 0, buyer_vehicles_count: 0, versions: [
						{ id: 102, name: '2.0 TSI', compatibilities_count: 0, buyer_vehicles_count: 0 },
					] },
				],
			},
		],
	}
}

// ---------------------------------------------------------------------------------------------------------
// CA1 (SPA): la view del ABM y la opción de configuración dependen de la extensión
// ---------------------------------------------------------------------------------------------------------

test('la view autopartes y la opción de configuración dependen de la extensión', () => {
	const mixin = cargar('mixins/abm.js').default
	const context = new Proxy({ owner: {}, hasExtencion: () => true, can: () => true, user: {} }, {
		get: (target, key) => key in target ? target[key] : (typeof key === 'string' ? () => true : undefined),
	})
	const views = mixin.computed.abm_views.call(context)
	const view = views.find(item => item.view === 'autopartes')
	assert.ok(view, 'Falta la view «autopartes» en el ABM.')
	assert.equal(view.if_has_extencion, 'compatibilidad_vehiculos')
	assert.deepEqual(view.models, ['vehicle_catalog', 'buyer_vehicle_report'])
	// Cada solapa monta su componente propio (funciones declaradas afuera del computed, como el resto).
	assert.equal(typeof view.componentes.vehicle_catalog, 'function')
	assert.equal(typeof view.componentes.buyer_vehicle_report, 'function')
	assert.match(source('mixins/abm.js'), /import\('@\/components\/abm\/autopartes\/vehicle-catalog\/Index'\)/)
	assert.match(source('mixins/abm.js'), /import\('@\/components\/abm\/autopartes\/BuyerVehicleReport'\)/)

	// Opción de Configuración: grupo «Autopartes» sólo con la extensión y checkbox sólo para el dueño.
	const properties = cargar('models/user.js').default.properties
	const group_index = properties.findIndex(prop => prop.group_title === 'Autopartes')
	assert.ok(group_index >= 0, 'Falta el grupo «Autopartes» en Configuración.')
	assert.equal(properties[group_index].if_has_extencion, 'compatibilidad_vehiculos')
	const option = properties.find(prop => prop.key === 'equivalences_share_vehicles')
	assert.ok(option, 'Falta la opción equivalences_share_vehicles.')
	assert.ok(properties.indexOf(option) > group_index)
	assert.equal(option.type, 'checkbox')
	assert.equal(option.if_has_extencion, 'compatibilidad_vehiculos')
	assert.equal(option.v_if_function, 'is_owner_v_if_function')
	assert.match(option.text, /Las equivalencias comparten los vehículos compatibles/)
})

test('los modelos-solapa Vehículos y Vehículos de tus compradores existen y se describen para el buscador del ABM', () => {
	const catalog_model = cargar('models/vehicle_catalog.js').default
	const report_model = cargar('models/buyer_vehicle_report.js').default
	assert.equal(catalog_model.plural_model_name_spanish, 'Vehículos')
	assert.equal(report_model.plural_model_name_spanish, 'Vehículos de tus compradores')
	;[catalog_model, report_model].forEach(model => {
		assert.deepEqual(model.properties, [], 'La solapa no es un modelo con tabla.')
		assert.ok(model.abm_descripcion.para_que_sirve)
		assert.ok(model.abm_descripcion.implicancias)
		assert.ok(model.abm_descripcion.como_se_utiliza)
		assert.ok(model.abm_descripcion.palabras_clave.length > 0)
	})
})

test('la carpeta del catálogo tiene su orquestador, el ítem y el modal de unificar', () => {
	const dir = path.join(raiz_src, 'components/abm/autopartes/vehicle-catalog')
	;['Index.vue', 'CatalogItem.vue', 'MergeModal.vue'].forEach(file => {
		assert.ok(fs.existsSync(path.join(dir, file)), 'Falta ' + file)
	})
	assert.ok(fs.existsSync(path.join(raiz_src, report)), 'Falta BuyerVehicleReport.vue')
	const index = source(catalog)
	assert.match(index, /CatalogItem/)
	assert.match(index, /MergeModal/)
})

// ---------------------------------------------------------------------------------------------------------
// CA10 (SPA): renombrar, unificar y borrar
// ---------------------------------------------------------------------------------------------------------

test('renombrar, unificar y borrar llaman a la API y refrescan; borrar deshabilitado con usos', async () => {
	const requests = []
	const commits = []
	const api = {
		get(route) {
			requests.push(['get', route])
			return Promise.resolve({ data: tree() })
		},
		put(route, body) {
			requests.push(['put', route, body])
			return Promise.resolve({ data: { item: { id: 1, name: body.name } } })
		},
		post(route, body) {
			requests.push(['post', route, body])
			return Promise.resolve({ data: { moved: { models: 2, versions: 0, compatibilities: 2, buyer_vehicles: 1 } } })
		},
		delete(route) {
			requests.push(['delete', route])
			return Promise.resolve({ data: {} })
		},
	}
	const vm = component(catalog, api, {}, commits)
	await flush()
	assert.deepEqual(requests[0], ['get', 'vehicle-catalog'])
	assert.equal(vm.brands.length, 2)

	// Borrar sólo se habilita sin usos (compatibilidades ni vehículos de compradores).
	assert.equal(vm.can_delete('model', 10), false, 'Gol tiene compatibilidades y un vehículo de comprador.')
	assert.equal(vm.can_delete('brand', 1), false, 'VW tiene modelos y un vehículo de comprador.')
	assert.equal(vm.can_delete('version', 100), false, 'La 1.6 8V tiene una compatibilidad.')
	assert.equal(vm.can_delete('version', 101), true)
	assert.equal(vm.can_delete('model', 11), true)

	// «Unificar en…» ofrece destinos del mismo nivel; las versiones, sólo del mismo modelo.
	assert.deepEqual(vm.merge_targets('brand', 1).map(item => item.id), [2])
	assert.deepEqual(vm.merge_targets('model', 10).map(item => item.id).sort(), [11, 12])
	assert.deepEqual(vm.merge_targets('version', 100).map(item => item.id), [101])

	await vm.rename_item('brand', 2, 'VW Argentina')
	assert.deepEqual(requests[1], ['put', 'vehicle-catalog/brand/2', { name: 'VW Argentina' }])
	assert.deepEqual(requests[2], ['get', 'vehicle-catalog'])

	await vm.merge_items('brand', 1, 2)
	assert.deepEqual(requests[3], ['post', 'vehicle-catalog/brand/1/merge', { target_id: 2 }])
	assert.deepEqual(requests[4], ['get', 'vehicle-catalog'])

	await vm.delete_item('version', 101)
	assert.deepEqual(requests[5], ['delete', 'vehicle-catalog/version/101'])
	assert.deepEqual(requests[6], ['get', 'vehicle-catalog'])

	// Indicador global de carga prendido y apagado en cada acción.
	const on = commits.filter(c => c[0] === 'auth/setLoading' && c[1] === true).length
	const off = commits.filter(c => c[0] === 'auth/setLoading' && c[1] === false).length
	assert.ok(on >= 4)
	assert.equal(on, off)
	assert.equal(commits.filter(c => c[0] === 'auth/setMessage').pop()[1], '')
	vm.$destroy()
})

test('un nombre repetido (422) o un borrado en uso (409) muestran el mensaje de la API y no rompen el catálogo', async () => {
	const commits = []
	const rejected = (status, message) => Promise.reject({ response: { status, data: { message } } })
	const api = {
		get: () => Promise.resolve({ data: tree() }),
		put: () => rejected(422, 'Ya existe «Volkswagen». Usá Unificar.'),
		delete: () => rejected(409, 'Está en uso en 2 compatibilidades y 1 vehículo de compradores. Unificalo con otro en lugar de borrarlo.'),
	}
	const vm = component(catalog, api, {}, commits)
	await flush()

	await vm.rename_item('brand', 1, 'Volkswagen')
	assert.match(vm.error_message, /Ya existe «Volkswagen»/)
	assert.equal(vm.brands.length, 2)

	await vm.delete_item('model', 10)
	assert.match(vm.error_message, /Está en uso en 2 compatibilidades/)
	assert.equal(vm.brands.length, 2)

	// Aun con error el indicador global queda apagado.
	const on = commits.filter(c => c[0] === 'auth/setLoading' && c[1] === true).length
	const off = commits.filter(c => c[0] === 'auth/setLoading' && c[1] === false).length
	assert.equal(on, off)
	vm.$destroy()
})

// ---------------------------------------------------------------------------------------------------------
// CA11 (SPA): reporte de vehículos de los compradores
// ---------------------------------------------------------------------------------------------------------

test('el reporte muestra filas y «Sin repuestos cargados»', async () => {
	const rows = [
		{ brand: 'Volkswagen', model: 'Gol', year: 2010, buyers_count: 2, in_catalog: true, articles_count: 1 },
		{ brand: 'Toyota', model: 'Etios', year: 2018, buyers_count: 1, in_catalog: false, articles_count: 0 },
	]
	const requests = []
	const commits = []
	const vm = component(report, {
		get(route) {
			requests.push(route)
			return Promise.resolve({ data: { rows, total_buyers: 3 } })
		},
	}, {}, commits)
	await flush()
	assert.deepEqual(requests, ['buyer-vehicles/report'])
	assert.deepEqual(vm.rows, rows)
	assert.equal(vm.total_buyers, 3)
	assert.equal(vm.parts_label(rows[0]), '1')
	assert.equal(vm.parts_label(rows[1]), 'Sin repuestos cargados')
	assert.equal(vm.catalog_label(rows[0]), 'Sí')
	assert.equal(vm.catalog_label(rows[1]), 'No')
	assert.equal(commits.filter(c => c[0] === 'auth/setLoading').pop()[1], false)

	// Tabla apilada en teléfono, como pide la interfaz del plan.
	assert.match(source(report), /stacked="md"/)
	vm.$destroy()
})

test('un error del reporte deja la lista vacía y apaga el indicador de carga', async () => {
	const commits = []
	const vm = component(report, { get: () => Promise.reject(new Error('API anterior')) }, {}, commits)
	await flush()
	assert.deepEqual(vm.rows, [])
	assert.equal(commits.filter(c => c[0] === 'auth/setLoading').pop()[1], false)
	vm.$destroy()
})
