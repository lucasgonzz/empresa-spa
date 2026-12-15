// Misión columnas-por-grupo, ronda 2: el buscador (common-vue/components/search/Modal.vue; p. ej. Vender -> Agregar
// artículo -> buscar -> botón de columnas) arma sus filas por su cuenta (getAllModelProperties, getBaseSearchProperties,
// buildSearchConfigRows, normalizeSearchPreferenceRows) y tenía los mismos defectos que el listado:
//
//   B1  La lista de propiedades disponibles sale en tarjetas con los MISMOS grupos que el listado (filas con
//       property_group y property_group_order); las props extra que el modelo no tiene caen en 'Datos generales'.
//   B2  No se ofrecen los editores de formulario sin dato (not_show_on_table y sin `type`: Equivalencias, Vehículos
//       compatibles), pero sí las que se dibujan con dato (not_show_on_table con type: descripciones con formato, etc.).
//       Una preferencia guardada con las keys sacadas no rompe nada.
//   B3  property_group no viaja en el PUT de la preferencia de búsqueda ni cuenta como cambio (rows_changed).
//   B4  No cambian orden, visibilidad ni ancho de las columnas que hoy se ven en el buscador (valores fijados desde
//       develop@f647826a, antes de esta ronda).
//
// Ejecutar con: node --test tests/edicion-columnas-buscador-grupos.test.cjs
// Ejercita los métodos REALES de search/Modal.vue sobre un vm falso (patrón de tests/search-modal-ver-todas.test.cjs).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_MODAL = 'common-vue/components/search/Modal.vue'
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_PREFERENCIAS = 'common-vue/helpers/column_preferences_helper.js'

// Columnas visibles ([key, ancho]) medidas con el código de develop@f647826a, antes de esta ronda.
const GOLDEN_ARTICULO = [['id', 100], ['images', 200], ['bar_code', 200], ['sku', 200], ['provider_code', 200], ['name', 300], ['provider_id', 200], ['final_price', 200], ['final_price_blanco', 200], ['stock', 200]]
// Con una preferencia guardada. La única diferencia con develop es la columna sin dato que se saca a propósito
// (article_equivalences_editor, que hoy se dibujaba vacía entre 'name' y 'stock_min').
const GOLDEN_CON_PREFERENCIA = [['price', 130], ['name', 300], ['stock_min', 90], ['id', 100], ['images', 200], ['bar_code', 200], ['sku', 200], ['provider_code', 200], ['provider_id', 200], ['final_price', 200], ['final_price_blanco', 200], ['stock', 200]]
// Props declaradas por el consumidor más una extra que el modelo no tiene.
const GOLDEN_DECLARADAS = [['name', 200], ['price', 200], ['columna_inventada', 200]]

/** `generals` falso: etiquetas y extensiones siempre habilitadas (como "TODAS" en los tests de la ronda 1). */
const generals_falso = {
	__esModule: true,
	default: {
		methods: {
			getLabel: function (prop) { return prop.text || prop.key },
			check_extencions: function (props) { return props },
			check_has_not_extencions: function () { return true },
			capitalize: function (texto) { return texto },
			propText: function (prop) { return prop.text },
			ownerUsesListasDePrecio: function () { return false },
			hasExtencion: function () { return true },
		},
	},
}

/**
 * Helper real de preferencias (con el generals falso): el Modal lo importa para reutilizar la lógica de grupos.
 *
 * @returns {object}
 */
function preferencias_reales() {
	return cargar(RUTA_PREFERENCIAS, {
		'@/mixins/generals': generals_falso,
		'@/common-vue/mixins/generals': generals_falso,
	})
}

/**
 * Modal real sobre un vm falso, para el modelo y las props del consumidor indicados.
 *
 * @param {object} opciones
 * @param {string} opciones.model_name Modelo buscado.
 * @param {Array|null} [opciones.props_to_show] Props declaradas por el consumidor (null: las del modelo).
 * @param {Array} [opciones.extras] search_modal_extra_properties.
 * @param {Array} [opciones.preferencia] Preferencia guardada (search_preference_columns).
 * @returns {{vm: object, puts: Array}}
 */
function modal_de(opciones) {
	const component = cargar(RUTA_MODAL, {
		'@/common-vue/components/display/TableComponent': {},
		'@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue': {},
		'@/common-vue/helpers/column_preferences_helper': preferencias_reales(),
	}).default
	const puts = []
	const vm = Object.assign(component.data(), {
		model_name: opciones.model_name,
		props_to_show: opciones.props_to_show || null,
		search_modal_extra_properties: opciones.extras || [],
		search_modal_omit_property_keys: [],
		search_preference_columns: opciones.preferencia || [],
		search_preference_type: 'search',
		modal_id: 'buscador-prueba',
		$store: { state: {}, commit() {}, dispatch() {} },
		$api: { put(ruta, cuerpo) { puts.push({ ruta, cuerpo }); return Promise.resolve({}) } },
		$toast: { success() {}, error() {} },
		check_extencions(props) { return props },
		propText(prop) { return prop.text || prop.key },
		modelPropertiesFromName(nombre) { return cargar('models/' + nombre + '.js').default.properties },
		propsToShowInSearchModal(nombre) {
			const props = this.modelPropertiesFromName(nombre)
			const a_mostrar = props.filter(function (prop) { return prop.use_to_show_in_search_modal })
			return a_mostrar.length ? a_mostrar : props
		},
	})
	Object.entries(component.methods).forEach(function ([nombre, metodo]) {
		if (!(nombre in vm)) {
			vm[nombre] = metodo.bind(vm)
		}
	})
	return { vm: vm, puts: puts }
}

/**
 * Fila por key.
 *
 * @param {object[]} filas Filas.
 * @param {string} key Key.
 * @returns {object|undefined}
 */
function fila(filas, key) {
	return filas.filter(function (f) { return f.key === key })[0]
}

test('B1 la lista del buscador sale en tarjetas con los mismos grupos que el listado', function () {
	const { vm } = modal_de({ model_name: 'article' })
	vm.buildSearchConfigRows()
	const filas = vm.search_config_rows
	assert.equal(fila(filas, 'stock_min').property_group, 'Stock')
	assert.equal(fila(filas, 'plu').property_group, 'Datos generales')
	assert.equal(typeof fila(filas, 'stock_min').property_group_order, 'number')
	// Mismo grupo y mismo orden que las filas del listado, para toda key que está en los dos.
	const listado = preferencias_reales().get_default_rows_for_model(
		{ state: { auth: { user: { id: 1, owner_id: null }, authenticated: true }, price_type: { models: [] }, address: { models: [] }, current_acount_payment_method_discount: { models: [] } } },
		'article', 'table'
	)
	let comparadas = 0
	filas.forEach(function (f) {
		const igual = fila(listado, f.key)
		if (igual && f.key !== 'contenido') {
			comparadas++
			assert.equal(f.property_group, igual.property_group, 'grupo distinto en ' + f.key)
			assert.equal(f.property_group_order, igual.property_group_order, 'orden de grupo distinto en ' + f.key)
		}
	})
	assert.ok(comparadas > 50, 'se compararon pocas filas: ' + comparadas)
	// Tarjetas: Datos generales, Precio y Stock en ese orden (el de las solapas de la ficha).
	const tarjetas = cargar(RUTA_EDICION).available_column_groups
	assert.equal(typeof tarjetas, 'function')
	const etiquetas = tarjetas(filas, '').map(function (t) { return t.label })
	assert.ok(etiquetas.length > 3 && etiquetas.indexOf('Stock') !== -1, 'tarjetas: ' + etiquetas.join(' | '))
	assert.ok(etiquetas.indexOf('Datos generales') < etiquetas.indexOf('Precio') && etiquetas.indexOf('Precio') < etiquetas.indexOf('Stock'))
})

test('B1 una prop declarada por el consumidor toma el grupo del modelo; las extra que el modelo no tiene, Datos generales', function () {
	const { vm } = modal_de({
		model_name: 'article',
		props_to_show: [{ key: 'name', text: 'Nombre' }, { key: 'stock_min', text: 'Stock mínimo' }],
		extras: [{ key: 'columna_inventada', text: 'Inventada' }],
	})
	vm.buildSearchConfigRows()
	assert.equal(fila(vm.search_config_rows, 'stock_min').property_group, 'Stock')
	const extra = fila(vm.search_config_rows, 'columna_inventada')
	assert.equal(extra.property_group, 'Datos generales')
	assert.equal(typeof extra.property_group_order, 'number')
})

test('B1 un modelo sin grupos deja property_group en null (una sola tarjeta sin título)', function () {
	const { vm } = modal_de({ model_name: 'cheque' })
	vm.buildSearchConfigRows()
	assert.ok(vm.search_config_rows.length > 3)
	vm.search_config_rows.forEach(function (f) {
		assert.equal(f.property_group, null, f.key + ' tiene grupo en un modelo sin grupos')
	})
})

test('B2 no se ofrecen los editores sin dato pero sí las props con dato; una preferencia vieja no rompe', function () {
	const { vm } = modal_de({
		model_name: 'article',
		preferencia: [
			{ key: 'article_equivalences_editor', visible: true, order: 0, width: 200 },
			{ key: 'name', visible: true, order: 1, width: 150, wrap_content: false },
			{ key: 'vehicle_compatibility_editor', visible: false, order: 2 },
		],
	})
	vm.buildSearchConfigRows()
	const keys = vm.search_config_rows.map(function (f) { return f.key })
	assert.equal(keys.indexOf('article_equivalences_editor'), -1, 'sigue ofreciendo Equivalencias')
	assert.equal(keys.indexOf('vehicle_compatibility_editor'), -1, 'sigue ofreciendo Vehículos compatibles')
	// not_show_on_table CON type: se dibuja con dato, no se saca.
	assert.notEqual(keys.indexOf('general_description'), -1)
	assert.notEqual(keys.indexOf('online_store_description'), -1)
	// Lo guardado y válido se conserva (orden y ancho).
	assert.equal(fila(vm.search_config_rows, 'name').width, 150)
	assert.equal(fila(vm.search_config_rows, 'name').visible, true)
})

test('B3 property_group no viaja en el PUT ni cuenta como cambio', function () {
	const { vm, puts } = modal_de({ model_name: 'article' })
	vm.buildSearchConfigRows()
	const inicial = JSON.parse(JSON.stringify(vm.search_config_rows))
	assert.ok(fila(inicial, 'stock_min').property_group, 'las filas no traen grupo')
	const rows_changed = cargar(RUTA_EDICION).rows_changed
	assert.equal(rows_changed(inicial, vm.search_config_rows), false)
	fila(vm.search_config_rows, 'stock_min').visible = true
	return vm.save_search_rows(vm.search_config_rows).then(function () {
		assert.equal(puts.length, 1)
		puts[0].cuerpo.columns.forEach(function (col) {
			assert.deepEqual(Object.keys(col).sort(), ['key', 'order', 'visible', 'width', 'wrap_content'])
		})
	})
})

/**
 * Columnas visibles de la tabla de resultados ([key, ancho]) para el modal indicado, en su orden.
 *
 * @param {object} opciones Opciones de modal_de.
 * @returns {Array<[string, number]>}
 */
function visibles_de(opciones) {
	const { vm } = modal_de(opciones)
	vm.buildSearchConfigRows()
	return vm.searchRowsToProperties(vm.search_config_rows, vm.getBaseSearchProperties())
		.map(function (prop) { return [prop.key, prop.table_width] })
}

test('B4 no cambian orden, visibilidad ni ancho de las columnas que se ven hoy', function () {
	assert.deepEqual(visibles_de({ model_name: 'article' }), GOLDEN_ARTICULO)
	assert.deepEqual(visibles_de({
		model_name: 'article',
		preferencia: [
			{ key: 'price', visible: true, order: 0, width: 130 },
			{ key: 'name', visible: true, order: 1, width: null },
			{ key: 'article_equivalences_editor', visible: true, order: 2 },
			{ key: 'stock_min', visible: true, order: 3, width: 90 },
		],
	}), GOLDEN_CON_PREFERENCIA)
	assert.deepEqual(visibles_de({
		model_name: 'article',
		props_to_show: [{ key: 'name', text: 'Nombre' }, { key: 'price', text: 'Precio' }],
		extras: [{ key: 'columna_inventada', text: 'Inventada' }],
	}), GOLDEN_DECLARADAS)
})
