// Misión servian-equivalentes-en-vender, ampliación al Listado: la búsqueda del Listado devuelve los equivalentes
// en un mapa paralelo (`equivalentes`, por id de original) que el store guarda APARTE de `filtered`. Ese mapa
// sólo se dibuja; nunca entra en `filtered`, `selected` ni en el total, de donde leen «Seleccionar todos», el
// contador, exportar y las acciones masivas.
//
// Se escribió ANTES de la implementación: tiene que fallar porque falta el getter `cuerpo_extra_de_busqueda` de
// article, el estado `equivalentes_de_busqueda` y los métodos de la tabla y de la vista, no por un fixture roto.
// Usa la fábrica de stores, Vuex y los componentes REALES; sólo se reemplaza el transporte HTTP
// (patrón de tests/payment-plan-solapas.test.cjs).
//
// Regla de Coordinación: el opt-in `con_equivalentes` viaja sólo con un criterio del buscador general con valor
// (texto o filtros fijos elegidos ahí, atajos incluidos); sin criterio (carga inicial, orden, paginado del
// catálogo, filtros de columna o de barra por sí solos) el cuerpo es el de siempre.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const Vuex = require('vuex')
const moment = require('moment')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')
Vue.use(Vuex)

const EXTENSION = 'compatibilidad_vehiculos'
const MAPA = {
	1: [{ id: 2, name: 'Amortiguador Corven', equivalente_de: { article_id: 1, name: 'Amortiguador Monroe' }, codigos_compartidos: ['5U0 413 031'] }],
}

/**
 * Store real de `article` sobre Vuex con axios simulado.
 *
 * @param {Array<String>} extensiones Slugs de extensiones del usuario.
 * @returns {{store: Object, estado: Object, pedidos: Array}} Pedidos HTTP pendientes de responder.
 */
function preparar(extensiones = [EXTENSION]) {
	const pedidos = []
	const axios = { defaults: {} }
	for (const metodo of ['get', 'post']) {
		axios[metodo] = (url, cuerpo) => new Promise((resolve, reject) => {
			pedidos.push({ metodo, url, cuerpo: JSON.parse(JSON.stringify(cuerpo || {})), resolve, reject })
		})
	}
	const mocks_base = {
		axios: { __esModule: true, default: axios },
		'@/runtime_config': { env: () => 'http://api.test' },
		moment: { __esModule: true, default: moment },
		'@/common-vue/mixins/generals': { __esModule: true, default: { methods: {
			routeString: nombre => nombre.replace(/_/g, '-'), plural: nombre => nombre,
		} } },
	}
	const base = cargar('store/__base_store.js', mocks_base)
	const modulo_vacio = { __esModule: true, default: { namespaced: true } }
	const articulo = cargar('store/article.js', Object.assign({}, mocks_base, {
		'@/store/__base_store': base,
		'@/store/article/stock_movement': modulo_vacio,
		'@/store/article/edit_addresses_stock': modulo_vacio,
		'@/store/article/edit_variants_stock': modulo_vacio,
	})).default
	const store = new Vuex.Store({ modules: {
		article: articulo,
		auth: {
			namespaced: true,
			state: { authenticated: true, user: { id: 1, owner_id: null, extencions: extensiones.map(slug => ({ slug })) } },
			mutations: { setLoading() {}, setMessage() {} },
		},
	} })
	return { store, estado: store.state.article, pedidos }
}

/** Responde un pedido con el formato del endpoint (`models` paginado + `equivalentes` si se pasa). */
function responder(pedido, filas, equivalentes, total = filas.length) {
	const data = { models: { data: filas, last_page: Math.max(1, Math.ceil(total / 50)), total }, matches: null, saldos: null }
	if (equivalentes !== undefined) {
		data.equivalentes = equivalentes
	}
	pedido.resolve({ data })
}

const avanzar = () => new Promise(resolve => setImmediate(resolve))
const busqueda = (extra = {}) => Object.assign({ props: [{ key: 'name' }], query_value: 'monroe', extra_filters: [] }, extra)

test('el getter de article pide equivalentes sólo con la extensión y un criterio del buscador', () => {
	const con = preparar()
	con.estado.global_search_payload = busqueda()
	con.estado.listado_por_defecto = false
	assert.deepEqual(con.store.getters['article/cuerpo_extra_de_busqueda'], { con_equivalentes: true })

	// Filtros fijos elegidos en el buscador (incluidos atajos), sin texto libre.
	con.estado.global_search_payload = busqueda({ query_value: '', extra_filters: [{ key: 'category_id', operator: 'category', value: 4 }] })
	assert.deepEqual(con.store.getters['article/cuerpo_extra_de_busqueda'], { con_equivalentes: true })

	// Sin criterio: carga inicial, sólo orden, filtros de columna o de barra por sí solos.
	con.estado.global_search_payload = busqueda({ query_value: '   ' })
	assert.equal(con.store.getters['article/cuerpo_extra_de_busqueda'], undefined)
	con.estado.global_search_payload = null
	con.estado.extra_filters_de_barra = [{ key: 'address_id', operator: 'address_stock_seteado', value: 3 }]
	assert.equal(con.store.getters['article/cuerpo_extra_de_busqueda'], undefined)
	con.estado.global_search_payload = busqueda()
	con.estado.listado_por_defecto = true
	assert.equal(con.store.getters['article/cuerpo_extra_de_busqueda'], undefined, 'La carga por defecto no pide equivalentes.')

	const sin = preparar([])
	sin.estado.global_search_payload = busqueda()
	sin.estado.listado_por_defecto = false
	assert.equal(sin.store.getters['article/cuerpo_extra_de_busqueda'], undefined, 'Sin la extensión el cuerpo es el de siempre.')
})

test('el pedido del buscador manda con_equivalentes y el de la carga inicial no', async () => {
	const { store, pedidos } = preparar()
	const buscar = store.dispatch('article/runGlobalSearch', Object.assign(busqueda(), { page: 1 }))
	assert.equal(pedidos[0].cuerpo.con_equivalentes, true)
	assert.equal(pedidos[0].url, '/api/global-search/article?page=1')
	responder(pedidos[0], [{ id: 1, name: 'Amortiguador Monroe' }], MAPA)
	await buscar

	const inicial = store.dispatch('article/runGlobalSearch', { props: [], query_value: '', extra_filters: [], order_by: 'id', page: 1 })
	assert.equal('con_equivalentes' in pedidos[1].cuerpo, false)
	responder(pedidos[1], [{ id: 1 }])
	await inicial
})

test('el mapa queda aparte: filtered, total, página y selección son los de los directos', async () => {
	const { store, estado, pedidos } = preparar()
	estado.is_selecteable = true
	estado.selected = [{ id: 1, name: 'Amortiguador Monroe' }]
	const buscar = store.dispatch('article/runGlobalSearch', Object.assign(busqueda(), { page: 1 }))
	responder(pedidos[0], [{ id: 1, name: 'Amortiguador Monroe' }], MAPA)
	await buscar

	assert.deepEqual(estado.filtered.map(fila => fila.id), [1])
	assert.equal(estado.total_filter_results, 1)
	assert.deepEqual(estado.equivalentes_de_busqueda, MAPA)
	assert.deepEqual(estado.selected.map(fila => fila.id), [1], 'Los equivalentes no entran en la selección.')
	assert.equal(estado.filtered.some(fila => fila.equivalente_de), false)
	assert.equal(JSON.stringify(estado.filtered).includes('Corven'), false)
})

test('una búsqueda sin la clave, otra página o volver al catálogo descartan el mapa', async () => {
	const { store, estado, pedidos } = preparar()
	const primera = store.dispatch('article/runGlobalSearch', Object.assign(busqueda(), { page: 1 }))
	responder(pedidos[0], [{ id: 1 }], MAPA)
	await primera
	assert.deepEqual(estado.equivalentes_de_busqueda, MAPA)

	// Cambio de página: la respuesta vigente trae su propio mapa (aquí, vacío) y reemplaza al anterior.
	const pagina = store.dispatch('article/runGlobalSearch', { page: 2 })
	responder(pedidos[1], [{ id: 5 }], {}, 80)
	await pagina
	assert.deepEqual(estado.equivalentes_de_busqueda, {})

	// Una respuesta de una API vieja (sin la clave) deja el estado en null.
	const sin_clave = store.dispatch('article/runGlobalSearch', Object.assign(busqueda({ query_value: 'otra' }), { page: 1 }))
	responder(pedidos[2], [{ id: 6 }])
	await sin_clave
	assert.equal(estado.equivalentes_de_busqueda, null)

	// Volver al catálogo (getModels vacía filtered): el mapa de la búsqueda anterior ya no describe nada.
	const otra = store.dispatch('article/runGlobalSearch', Object.assign(busqueda(), { page: 1 }))
	responder(pedidos[3], [{ id: 1 }], MAPA)
	await otra
	assert.deepEqual(estado.equivalentes_de_busqueda, MAPA)
	store.dispatch('article/getModels')
	assert.equal(estado.equivalentes_de_busqueda, null)
	assert.deepEqual(estado.filtered, [])
})

test('la respuesta de una búsqueda anterior no pisa el mapa de la vigente', async () => {
	const { store, estado, pedidos } = preparar()
	const vieja = store.dispatch('article/runGlobalSearch', Object.assign(busqueda({ query_value: 'monroe' }), { page: 1 }))
	const nueva = store.dispatch('article/runGlobalSearch', Object.assign(busqueda({ query_value: 'bujia' }), { page: 1 }))
	await avanzar()
	responder(pedidos[1], [{ id: 9, name: 'Bujia' }], { 9: [{ id: 10, equivalente_de: { article_id: 9, name: 'Bujia' } }] })
	await nueva
	responder(pedidos[0], [{ id: 1 }], MAPA)
	await vieja
	assert.deepEqual(Object.keys(estado.equivalentes_de_busqueda), ['9'])
	assert.deepEqual(estado.filtered.map(fila => fila.id), [9])
})

test('la tabla común entrega los equivalentes de un original sólo con búsqueda vigente y mapa', () => {
	const tabla = cargar('common-vue/components/display/table/Index.vue', {
		'@/common-vue/helpers/table_left_options': { left_options_width: () => 0 },
		'@/common-vue/components/display/column-editor/Index': {},
		'@/common-vue/components/display/column-editor/HeaderEditControls': {},
		'@/common-vue/mixins/column_editing_table': { __esModule: true, default: {} },
		'@/common-vue/mixins/filters': { __esModule: true, default: {} },
		'@/common-vue/helpers/column_editing': {},
		'@/common-vue/helpers/column_editing_session': {},
		'@/common-vue/helpers/column_preferences_helper': {},
		'@/common-vue/helpers/row_hover_expand': { bind_row_hover_expand() {}, collapse_all() {}, unbind_row_hover_expand() {} },
		'vue-infinite-scroll': { __esModule: true, default: {} },
		'@/common-vue/tours/anclas-por-modelo': { ANCLA_TABLA: {}, ancla_de: () => null },
	}).default
	const store_state = { is_filtered: true, listado_por_defecto: false, equivalentes_de_busqueda: MAPA }
	const vm = { model_name: 'article', $route: { name: 'article' }, $store: { state: { article: store_state } } }
	const equivalentes_de = tabla.methods.equivalentes_de.bind(vm)

	assert.deepEqual(equivalentes_de({ id: 1 }).map(fila => fila.id), [2])
	assert.deepEqual(equivalentes_de({ id: 7 }), [])
	store_state.listado_por_defecto = true
	assert.deepEqual(equivalentes_de({ id: 1 }), [], 'En la carga por defecto no se dibujan.')
	store_state.listado_por_defecto = false
	store_state.equivalentes_de_busqueda = null
	assert.deepEqual(equivalentes_de({ id: 1 }), [], 'Sin mapa la tabla es la de siempre.')
	vm.model_name = 'client'
	vm.$store.state.client = { is_filtered: true, listado_por_defecto: false }
	assert.deepEqual(equivalentes_de({ id: 1 }), [], 'Otro módulo sin el estado nuevo no dibuja nada.')
})

test('la tabla sólo dibuja equivalentes en la tabla principal del Listado, no en otras tablas de artículos', () => {
	const tabla = cargar('common-vue/components/display/table/Index.vue', {
		'@/common-vue/helpers/table_left_options': { left_options_width: () => 0 },
		'@/common-vue/components/display/column-editor/Index': {},
		'@/common-vue/components/display/column-editor/HeaderEditControls': {},
		'@/common-vue/mixins/column_editing_table': { __esModule: true, default: {} },
		'@/common-vue/mixins/filters': { __esModule: true, default: {} },
		'@/common-vue/helpers/column_editing': {},
		'@/common-vue/helpers/column_editing_session': {},
		'@/common-vue/helpers/column_preferences_helper': {},
		'@/common-vue/helpers/row_hover_expand': { bind_row_hover_expand() {}, collapse_all() {}, unbind_row_hover_expand() {} },
		'vue-infinite-scroll': { __esModule: true, default: {} },
		'@/common-vue/tours/anclas-por-modelo': { ANCLA_TABLA: {}, ancla_de: () => null },
	}).default
	const store_state = { is_filtered: true, listado_por_defecto: false, equivalentes_de_busqueda: MAPA }
	const base = { model_name: 'article', $route: { name: 'article' }, $store: { state: { article: store_state } } }
	const dibuja = (cambios) => tabla.methods.equivalentes_de.call(Object.assign({}, base, cambios), { id: 1 }).length

	assert.equal(dibuja({}), 1, 'Control: la tabla principal del Listado sí los dibuja.')
	assert.equal(dibuja({ $route: { name: 'provider_order' } }), 0, 'Fuera de la ruta del Listado (con el mapa cargado) no.')
	assert.equal(dibuja({ $route: { name: 'vender' } }), 0)
	assert.equal(dibuja({ pivot: true }), 0, 'Tabla con datos de pivote (pedido, combo, presupuesto).')
	assert.equal(dibuja({ pivot_parent_model: { id: 5 } }), 0)
	assert.equal(dibuja({ is_from_has_many: true }), 0, 'Tabla de detalle.')
})

test('runFilter descarta el mapa tras el guard de la respuesta tardía y vuelve a dejarlo si la respuesta es vigente', async () => {
	const { store, estado, pedidos } = preparar()
	const buscar = store.dispatch('article/runGlobalSearch', Object.assign(busqueda(), { page: 1 }))
	responder(pedidos[0], [{ id: 1 }], MAPA)
	await buscar
	assert.deepEqual(estado.equivalentes_de_busqueda, MAPA)

	// Un filtro estructurado vigente reemplaza lo que hay en pantalla: el mapa de la búsqueda anterior ya no vale.
	const filtro = store.dispatch('article/runFilter', { page: 1 })
	await avanzar()
	const pedido_filtro = pedidos[pedidos.length - 1]
	pedido_filtro.resolve({ data: { models: { data: [{ id: 3 }], last_page: 1, total: 1 } } })
	await filtro
	assert.equal(estado.equivalentes_de_busqueda, null)

	// Una respuesta tardía de runFilter (perdió la carrera) no toca el mapa de la búsqueda vigente.
	const vieja = store.dispatch('article/runFilter', { page: 1 })
	await avanzar()
	const pedido_viejo = pedidos[pedidos.length - 1]
	const vigente = store.dispatch('article/runGlobalSearch', Object.assign(busqueda(), { page: 1 }))
	await avanzar()
	responder(pedidos[pedidos.length - 1], [{ id: 1 }], MAPA)
	await vigente
	pedido_viejo.resolve({ data: { models: { data: [{ id: 3 }], last_page: 1, total: 1 } } })
	await vieja
	assert.deepEqual(estado.equivalentes_de_busqueda, MAPA)
})

test('al salir del Listado se descarta el mapa de equivalentes', () => {
	const listado = cargar('views/Listado.vue', {
		'@/mixins/listado/payment_method_discounts_addresses_columns': { __esModule: true, default: {} },
		'@/mixins/listado/actualizar_lista_de_articulos': { __esModule: true, default: {} },
	}).default
	const commits = []
	const vm = { $store: { commit: (tipo, valor) => commits.push([tipo, valor]) } }
	let siguio = false
	listado.beforeRouteLeave.call(vm, null, null, () => { siguio = true })
	assert.equal(siguio, true)
	assert.deepEqual(commits.find(([tipo]) => tipo === 'article/set_equivalentes_de_busqueda'), ['article/set_equivalentes_de_busqueda', null])
})
