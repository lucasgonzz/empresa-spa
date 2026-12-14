// Misión soporte-t227-m69: «Ver todas» en el filtro de categoría del Listado de artículos.
//
// Tests de aceptación CA1–CA9 del PLAN (el CA10 es de interfaz y lo mira el Coordinador en el
// navegador). Se escribieron ANTES de la implementación: tienen que fallar porque falta la función,
// la prop, la clave o el comportamiento, nunca por un fixture roto.
//
// Patrón: tests/fixed-filter-shortcuts-loading.test.cjs (result_modal) monta los métodos y computeds
// REALES de search/Modal.vue sobre un `vm` falso; lo mismo para search/Index.vue y para el filtro de
// columna display/table/filter/Search.vue.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_PAGINADO = 'common-vue/components/search/paginado_del_modal.js'
const paginado = cargar(RUTA_PAGINADO)

/** Mocks que necesita Modal.vue para cargarse sin la SPA (los mismos del test de atajos). */
const MOCKS_MODAL = {
	'@/common-vue/components/display/TableComponent': {},
	'@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue': {},
}

/**
 * Arma `cantidad` categorías «Categoria 001»… con id = número, devueltas en un orden mezclado
 * pero determinista (paso 37 módulo n, que recorre todos los índices cuando n no es múltiplo de 37).
 *
 * @param {Number} cantidad Cuántas categorías.
 * @returns {Array<{id:Number,name:String}>}
 */
function categorias(cantidad) {
	const paso = cantidad % 37 === 0 ? 1 : 37
	const mezcladas = []
	for (let i = 0; i < cantidad; i++) {
		const numero = ((i * paso) % cantidad) + 1
		mezcladas.push({ id: numero, name: 'Categoria ' + String(numero).padStart(3, '0') })
	}
	return mezcladas
}

/**
 * Copia de `component.props` con el default de cada prop (lo que Vue le daría a un componente real).
 *
 * @param {Object} component Componente de un solo archivo ya cargado.
 * @returns {Object}
 */
function props_por_defecto(component) {
	const valores = {}
	Object.entries(component.props || {}).forEach(([nombre, definicion]) => {
		if (definicion && typeof definicion === 'object' && 'default' in definicion) {
			valores[nombre] = typeof definicion.default === 'function' && definicion.type !== Function
				? definicion.default()
				: definicion.default
		} else if (definicion && definicion.type === Boolean) {
			valores[nombre] = false
		}
	})
	return valores
}

/**
 * Modal real (search/Modal.vue) sobre un vm falso, para categorías del Listado.
 *
 * @param {Object} [opciones]
 * @param {Array} [opciones.modelos] Lo que hay en `models_to_search`.
 * @param {Boolean} [opciones.mostrar_ver_todas] Valor de la prop nueva (sólo se asigna si es true,
 *        así el fixture no depende de que la prop exista todavía).
 * @param {Boolean} [opciones.search_from_api] Si la búsqueda con texto va a la API.
 * @returns {{vm:Object, requests:Array, eventos:Array}}
 */
function modal_de_categorias(opciones = {}) {
	const component = cargar('common-vue/components/search/Modal.vue', MOCKS_MODAL).default
	const requests = []
	const eventos = []
	const vm = Object.assign(component.data(), props_por_defecto(component), {
		_id: 'filtro-search-category_id',
		modal_id: 'filtro-search-category_id-modal',
		model_name: 'category',
		contexto: null,
		query_value: '',
		prop_to_filter: { key: 'name' },
		props_to_filter: [],
		props_extras: [],
		models_to_search: opciones.modelos || [],
		search_from_api: !!opciones.search_from_api,
		auto_select: false,
		es_busqueda_de_compra: false,
		limpiar_resultados_de_busqueda: true,
		$store: { state: { auth: { online: true }, category: { loading: false, models: [] } } },
		$api: {
			post(ruta, cuerpo) {
				return new Promise(resolve => requests.push({ ruta, cuerpo, resolve }))
			},
		},
		$toast: { error(mensaje) { assert.fail(mensaje) }, info() {} },
		$bvModal: { hide() {} },
		$emit(...evento) { eventos.push(evento) },
		foco_en_input() {},
	})
	if (opciones.mostrar_ver_todas) {
		vm.mostrar_ver_todas = true
	}
	Object.entries(component.methods).forEach(([nombre, metodo]) => {
		if (!(nombre in vm)) {
			vm[nombre] = metodo.bind(vm)
		}
	})
	Object.entries(component.computed).forEach(([nombre, descriptor]) => {
		if (!(nombre in vm)) {
			Object.defineProperty(vm, nombre, typeof descriptor === 'function'
				? { get: descriptor.bind(vm) }
				: { get: descriptor.get.bind(vm), set: descriptor.set.bind(vm) })
		}
	})
	return { vm, requests, eventos, component }
}

/** Espera a que se resuelvan las promesas pendientes. */
function esperar() {
	return new Promise(setImmediate)
}

// ---------------------------------------------------------------------------------------------
// CA1 — opt-in aislado
// ---------------------------------------------------------------------------------------------

test('CA1: sólo category_id del artículo pide ver todas en el filtro', () => {
	const modelo = cargar('models/article.js').default
	const con_clave = modelo.properties
		.filter(prop => prop.ver_todas_en_filtro === true)
		.map(prop => prop.key)
	assert.deepEqual(con_clave, ['category_id'])
	const otras = modelo.properties.filter(prop => prop.key !== 'category_id' && 'ver_todas_en_filtro' in prop)
	assert.deepEqual(otras.map(prop => prop.key), [])
})

test('CA1: Index y Modal traen mostrar_ver_todas apagado por defecto', () => {
	const modal = cargar('common-vue/components/search/Modal.vue', MOCKS_MODAL).default
	const index = cargar('common-vue/components/search/Index.vue', {
		'@/common-vue/components/search/Modal': {},
	}).default
	assert.ok(modal.props.mostrar_ver_todas, 'Modal.vue no declara la prop mostrar_ver_todas')
	assert.ok(index.props.mostrar_ver_todas, 'Index.vue no declara la prop mostrar_ver_todas')
	assert.equal(modal.props.mostrar_ver_todas.default, false)
	assert.equal(index.props.mostrar_ver_todas.default, false)
})

test('CA1: el filtro de columna liga mostrar_ver_todas a field.ver_todas_en_filtro', () => {
	const ruta = path.join(__dirname, '..', 'src', 'common-vue', 'components', 'display', 'table', 'filter', 'Search.vue')
	const fuente = fs.readFileSync(ruta, 'utf8')
	assert.match(fuente, /:mostrar_ver_todas\s*=\s*"[^"]*field\.ver_todas_en_filtro[^"]*"/)
})

test('CA1: apagado no se ofrece aunque haya 112', () => {
	const { vm } = modal_de_categorias({ modelos: categorias(112), mostrar_ver_todas: false })
	assert.equal(vm.ofrecer_ver_todas, false)
	const prendido = modal_de_categorias({ modelos: categorias(112), mostrar_ver_todas: true })
	assert.equal(prendido.vm.ofrecer_ver_todas, true)
})

// ---------------------------------------------------------------------------------------------
// CA2 — catálogo vacío
// ---------------------------------------------------------------------------------------------

test('CA2: sin categorías no se ofrece ver todas y la lista es vacía', () => {
	assert.equal(paginado.debe_ofrecer_ver_todas({ habilitado: true, cantidad_modelos: 0 }), false)
	const { vm } = modal_de_categorias({ modelos: [], mostrar_ver_todas: true })
	assert.equal(vm.ofrecer_ver_todas, false)
	assert.deepEqual(paginado.lista_para_ver_todas([], 'name'), [])
	assert.deepEqual(paginado.lista_para_ver_todas(null, 'name'), [])
})

// ---------------------------------------------------------------------------------------------
// CA3 — hasta diez
// ---------------------------------------------------------------------------------------------

test('CA3: con 10 no se ofrece y con 11 sí', () => {
	assert.equal(paginado.debe_ofrecer_ver_todas({ habilitado: true, cantidad_modelos: 10 }), false)
	assert.equal(paginado.debe_ofrecer_ver_todas({ habilitado: true, cantidad_modelos: 11 }), true)
	assert.equal(paginado.debe_ofrecer_ver_todas({ habilitado: false, cantidad_modelos: 11 }), false)
	const diez = modal_de_categorias({ modelos: categorias(10), mostrar_ver_todas: true })
	assert.equal(diez.vm.ofrecer_ver_todas, false)
	const once = modal_de_categorias({ modelos: categorias(11), mostrar_ver_todas: true })
	assert.equal(once.vm.ofrecer_ver_todas, true)
})

test('CA3: la precarga sigue siendo de 10 (una sola fuente: CANTIDAD_DE_SUGERENCIAS)', () => {
	assert.equal(paginado.CANTIDAD_DE_SUGERENCIAS, 10)
	const index = cargar('common-vue/components/search/Index.vue', {
		'@/common-vue/components/search/Modal': {},
	}).default
	;[112, 10].forEach(cantidad => {
		const vm = {
			limpiar_resultados_de_busqueda: true,
			show_preview_results: true,
			models_to_search: categorias(cantidad),
			preview_results: [],
		}
		index.methods.setPreviewResults.call(vm)
		assert.equal(vm.preview_results.length, 10, 'con ' + cantidad + ' modelos')
	})
	// El 10 literal tiene que dejar de estar duplicado en Index.vue.
	const ruta = path.join(__dirname, '..', 'src', 'common-vue', 'components', 'search', 'Index.vue')
	assert.doesNotMatch(fs.readFileSync(ruta, 'utf8'), /\.slice\(\s*0\s*,\s*10\s*\)/)
})

// ---------------------------------------------------------------------------------------------
// CA4 — más de diez: «Ver todas»
// ---------------------------------------------------------------------------------------------

test('CA4: ver todas muestra la página 1 de 112 ordenada, con total y 3 páginas', () => {
	const modelos = categorias(112)
	const ids_de_entrada = modelos.map(modelo => modelo.id)
	const { vm } = modal_de_categorias({ modelos, mostrar_ver_todas: true })

	vm.ver_todas()

	assert.equal(vm.viendo_todas, true)
	assert.equal(vm.results.length, 50)
	assert.equal(vm.results[0].name, 'Categoria 001')
	assert.equal(vm.results[49].name, 'Categoria 050')
	assert.equal(vm.total_results, 112)
	assert.equal(vm.total_pages, 3)
	assert.equal(vm.current_page, 1)
	assert.equal(vm.resultados_titulo, 'Todas')
	assert.equal('' + vm.resultados_cantidad, '112')
	assert.deepEqual(vm.models_to_search.map(modelo => modelo.id), ids_de_entrada, 'models_to_search se mutó')
})

// ---------------------------------------------------------------------------------------------
// CA5 — página posterior sin escribir, elegir y filtrar
// ---------------------------------------------------------------------------------------------

test('CA5: la página 3 trae de la 101 a la 112 sin ir a la API y se puede elegir', () => {
	const { vm, requests, eventos } = modal_de_categorias({ modelos: categorias(112), mostrar_ver_todas: true })
	vm.ver_todas()

	vm.setCurrentPage(3)

	assert.equal(requests.length, 0, 'paginar en memoria no debe llamar a la API')
	assert.equal(vm.results.length, 12)
	assert.equal(vm.results[0].name, 'Categoria 101')
	assert.equal(vm.results[11].name, 'Categoria 112')

	vm.emitSetSelected(vm.results[11])
	const elegidos = eventos.filter(evento => evento[0] === 'setSelected')
	assert.equal(elegidos.length, 1)
	assert.equal(elegidos[0][1].name, 'Categoria 112')
})

test('CA5: elegir la categoría deja el filtro igual_que de la tabla', () => {
	const { vm, eventos } = modal_de_categorias({ modelos: categorias(112), mostrar_ver_todas: true })
	vm.ver_todas()
	vm.setCurrentPage(3)
	vm.emitSetSelected(vm.results[11])
	const modelo_elegido = eventos.filter(evento => evento[0] === 'setSelected')[0][1]
	assert.equal(modelo_elegido.id, 112)

	// El filtro de columna (display/table/filter/Search.vue) recibe {model} y lo aplica a la tabla.
	const filtro = cargar('common-vue/components/display/table/filter/Search.vue').default
	const commits = []
	const vm_filtro = {
		field: { key: 'category_id', type: 'search' },
		model_name: 'article',
		$store: {
			state: { article: { filters: [{ key: 'category_id', igual_que: 0 }] } },
			commit(nombre, valor) { commits.push([nombre, valor]) },
		},
	}
	Object.defineProperty(vm_filtro, 'filter', { get: filtro.computed.filter.bind(vm_filtro) })
	filtro.methods.setFilters.call(vm_filtro, { model: modelo_elegido })

	assert.equal(commits.length, 1)
	assert.equal(commits[0][0], 'article/addFilter')
	assert.equal(commits[0][1].key, 'category_id')
	assert.equal(commits[0][1].igual_que, 112)
})

// ---------------------------------------------------------------------------------------------
// CA6 — orden estable
// ---------------------------------------------------------------------------------------------

test('CA6: orden por nombre con desempate por id, sin repetidos y sin mutar', () => {
	const entrada = [
		{ id: 5, name: 'Pintura' },
		{ id: 2, name: 'Pintura' },
		{ id: 9, name: 'Bulones' },
		{ id: 2, name: 'Pintura' },
		{ id: 7, name: null },
	]
	const copia = JSON.parse(JSON.stringify(entrada))
	const salida = paginado.lista_para_ver_todas(entrada, 'name')
	assert.deepEqual(salida.map(modelo => modelo.id), [7, 9, 2, 5])
	assert.deepEqual(entrada, copia, 'la entrada se mutó')
	assert.notEqual(salida, entrada, 'tiene que devolver un array nuevo')

	// Misma salida aunque la entrada llegue en otro orden.
	const otro_orden = [entrada[4], entrada[2], entrada[0], entrada[3], entrada[1]]
	assert.deepEqual(paginado.lista_para_ver_todas(otro_orden, 'name').map(modelo => modelo.id), [7, 9, 2, 5])
})

// ---------------------------------------------------------------------------------------------
// CA7 — la búsqueda por nombre sigue andando
// ---------------------------------------------------------------------------------------------

test('CA7: buscar por nombre después de ver todas va a la API como siempre', async () => {
	const { vm, requests } = modal_de_categorias({
		modelos: categorias(112),
		mostrar_ver_todas: true,
		search_from_api: true,
	})
	vm.ver_todas()
	assert.equal(vm.viendo_todas, true)

	vm.onBuscarDesdeBuscadorGeneral({ query_value: 'ferre', origen: 'enter' })

	assert.equal(vm.viendo_todas, false)
	assert.equal(requests.length, 1)
	assert.equal(requests[0].ruta, 'global-search/category?page=1')
	requests[0].resolve({ data: { models: { data: [{ id: 3, name: 'Ferretería' }], total: 1, last_page: 1 } } })
	await esperar()

	assert.deepEqual(vm.results, [{ id: 3, name: 'Ferretería' }])
	assert.equal(vm.resultados_sin_conexion_completos, null)
	assert.equal(vm.resultados_titulo, 'Resultados')
})

test('CA7: sin conexión filtra por nombre en memoria', () => {
	const { vm, requests } = modal_de_categorias({
		modelos: categorias(112),
		mostrar_ver_todas: true,
		search_from_api: false,
	})
	vm.ver_todas()
	assert.equal(vm.viendo_todas, true)

	vm.onBuscarDesdeBuscadorGeneral({ query_value: 'categoria 11', origen: 'enter' })

	assert.equal(vm.viendo_todas, false)
	assert.equal(requests.length, 0)
	assert.deepEqual(vm.results.map(modelo => modelo.name), [
		'Categoria 011', 'Categoria 110', 'Categoria 111', 'Categoria 112',
	])
	assert.equal(vm.resultados_titulo, 'Resultados')
})

// ---------------------------------------------------------------------------------------------
// CA8 — reabrir vuelve a sugerencias
// ---------------------------------------------------------------------------------------------

test('CA8: reabrir después de ver todas vuelve a sugerencias', () => {
	const { vm } = modal_de_categorias({ modelos: categorias(112), mostrar_ver_todas: true })
	vm.ver_todas()
	vm.setCurrentPage(3)
	assert.equal(vm.viendo_todas, true)

	vm.onModalShow()

	assert.equal(vm.viendo_todas, false)
	assert.equal(vm.total_results, 0)
	assert.equal(vm.current_page, null)
	assert.equal(vm.total_pages, null)
	assert.equal(vm.resultados_sin_conexion_completos, null)
	assert.equal(vm.busqueda_realizada, false)
	assert.equal(vm.resultados_titulo, 'Sugerencias')
})

test('CA8: limpiar también sale de ver todas', () => {
	const { vm } = modal_de_categorias({ modelos: categorias(112), mostrar_ver_todas: true })
	vm.ver_todas()
	assert.equal(vm.viendo_todas, true)

	vm.onLimpiarDesdeBuscadorGeneral()

	assert.equal(vm.viendo_todas, false)
	assert.equal(vm.resultados_sin_conexion_completos, null)
	assert.equal(vm.resultados_titulo, 'Sugerencias')
})

// ---------------------------------------------------------------------------------------------
// CA9 — el título de los demás buscadores no cambia
// ---------------------------------------------------------------------------------------------

test('CA9: el título de los demás buscadores no cambia', () => {
	const titulo = paginado.titulo_de_resultados
	assert.equal(typeof titulo, 'function', 'falta titulo_de_resultados en paginado_del_modal.js')
	const base = { loading: false, viendo_todas: false, busqueda_realizada: false, conserva_resultados: false }
	assert.equal(titulo({ ...base, loading: true }), 'Buscando')
	assert.equal(titulo({ ...base, busqueda_realizada: true }), 'Resultados')
	// Vender y Compras conservan la lista entre aperturas: siempre «Resultados».
	assert.equal(titulo({ ...base, conserva_resultados: true }), 'Resultados')
	assert.equal(titulo(base), 'Sugerencias')
	// Buscando le gana a todo; «Todas» sólo cuando se está viendo todas y no se cargan resultados.
	assert.equal(titulo({ ...base, loading: true, viendo_todas: true }), 'Buscando')
	assert.equal(titulo({ ...base, viendo_todas: true }), 'Todas')
})

// ---------------------------------------------------------------------------------------------
// Camino real: display/table/Index.vue arma `fields` con una lista cerrada de claves; si no copia
// ver_todas_en_filtro, el filtro de columna nunca la recibe y el botón no aparece en la app.
// ---------------------------------------------------------------------------------------------

test('CA1: set_fields de la tabla pasa ver_todas_en_filtro sólo en category_id', () => {
	const tabla = cargar('common-vue/components/display/table/Index.vue', {
		'@/common-vue/components/display/column-editor/Index': {},
		'@/common-vue/components/display/column-editor/HeaderEditControls': {},
		'@/common-vue/mixins/column_editing_table': {},
		'@/common-vue/mixins/filters': {},
		'@/common-vue/helpers/column_editing': {},
		'@/common-vue/helpers/column_editing_session': {},
		'@/common-vue/helpers/column_preferences_helper': {},
		'@/common-vue/helpers/row_hover_expand': {},
		'@/common-vue/tours/anclas-por-modelo': {},
		'vue-infinite-scroll': {},
	}).default
	const modelo = cargar('models/article.js').default
	const props = modelo.properties.filter(prop => ['category_id', 'sub_category_id'].includes(prop.key))
	assert.equal(props.length, 2)
	const vm = {
		props,
		fields: [],
		showProperty() { return true },
		propText(prop) { return prop.text },
		is_options_column() { return false },
		isImageProp() { return false },
		set_filters() {},
		update_all_header_filter_fit() {},
	}
	tabla.methods.set_fields.call(vm)
	const por_clave = {}
	vm.fields.forEach(field => { por_clave[field.key] = field })
	assert.equal(por_clave.category_id.ver_todas_en_filtro, true)
	assert.ok(!por_clave.sub_category_id.ver_todas_en_filtro)
})
