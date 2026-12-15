// Búsqueda avanzada en el historial de movimientos de stock (misión filtros-movimientos-stock, 15/12/2026).
// CA10: store (params de la URL, mutations, contador). CA11: panel AdvancedSearchComponent (opciones y
// data-testid). CA12: Buttons.vue::stockMovements() limpia la búsqueda antes de pedir los movimientos.
// Sin red: `axios` es un falso que registra lo que se le pide.
//
// Ejecutar con: node --test tests/movimientos-stock-busqueda-avanzada.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const SRC = path.resolve(__dirname, '..', 'src')
const CARPETA_MODAL = 'components/listado/modals/stock-movement-modal-info/'

/** Los filtros avanzados vacíos (estado inicial esperado del store). */
const INICIAL = {
	address_id: null,
	fecha_desde: '',
	fecha_hasta: '',
	cantidad_min: '',
	cantidad_max: '',
	stock_resultante_min: '',
	stock_resultante_max: '',
	stock_resultante_en: 'global',
}

/**
 * Carga el store con un axios falso que registra los pedidos.
 *
 * @returns {{modulo: object, store: object, pedidos: Array}}
 */
function cargar_store() {
	const pedidos = []
	const axios = {
		defaults: {},
		get: (url, config) => {
			pedidos.push({ url: url, config: config })
			return Promise.resolve({ data: { models: [] } })
		},
	}
	const modulo = cargar('store/article/stock_movement.js', {
		'axios': { __esModule: true, default: axios },
		'@/runtime_config': { env: () => '' },
	})
	return { modulo: modulo, store: modulo.default, pedidos: pedidos }
}

/** Contexto de Vuex de mentira: commit aplica la mutación sobre el state. */
function contexto(store, state) {
	const ctx = {
		state: state,
		commit: (nombre, valor) => {
			if (store.mutations[nombre]) {
				store.mutations[nombre](state, valor)
			}
		},
	}
	return ctx
}

/** Copia profunda simple del estado inicial del store (el state es un objeto, no una función). */
function estado_nuevo(store) {
	return JSON.parse(JSON.stringify(store.state))
}

// ---------------------------------------------------------------------------------------------
// CA10: store
// ---------------------------------------------------------------------------------------------

test('CA10: sin filtros pide exactamente la URL de siempre con params vacíos', () => {
	const { store, pedidos } = cargar_store()
	const state = estado_nuevo(store)
	assert.deepEqual(state.busqueda_avanzada, INICIAL)
	assert.equal(state.busqueda_avanzada_visible, false)
	return store.actions.getModels(contexto(store, state), { id: 77 }).then(() => {
		assert.equal(pedidos.length, 1)
		assert.equal(pedidos[0].url, 'api/stock-movement/77/10/0')
		assert.deepEqual(pedidos[0].config.params, {})
	})
})

test('CA10: con sucursal, cantidad 0 y resultante en depósito manda sólo los campos con valor', () => {
	const { store, pedidos } = cargar_store()
	const state = estado_nuevo(store)
	const ctx = contexto(store, state)
	store.mutations.set_filtro_avanzado(state, { campo: 'address_id', valor: 3 })
	store.mutations.set_filtro_avanzado(state, { campo: 'cantidad_min', valor: '0' })
	store.mutations.set_filtro_avanzado(state, { campo: 'stock_resultante_max', valor: '13' })
	store.mutations.set_filtro_avanzado(state, { campo: 'stock_resultante_en', valor: 'deposito' })
	return store.actions.getModels(ctx, { id: 5 }).then(() => {
		assert.equal(pedidos[0].url, 'api/stock-movement/5/10/0')
		assert.deepEqual(pedidos[0].config.params, {
			address_id: 3,
			cantidad_min: '0',
			stock_resultante_max: '13',
			stock_resultante_en: 'deposito',
		})
	})
})

test('CA10: la URL conserva últimos N y concepto', () => {
	const { store, pedidos } = cargar_store()
	const state = estado_nuevo(store)
	store.mutations.set_ultimos_movimientos(state, 25)
	store.mutations.set_concepto_id(state, 4)
	return store.actions.getModels(contexto(store, state), { id: 9 }).then(() => {
		assert.equal(pedidos[0].url, 'api/stock-movement/9/25/4')
	})
})

test('CA10: resultante sin sucursal va como global y sin límites no se manda stock_resultante_en', () => {
	const { modulo } = cargar_store()
	const armar = modulo.armar_parametros_busqueda
	assert.deepEqual(armar(Object.assign({}, INICIAL, { stock_resultante_min: '5', stock_resultante_en: 'deposito' })),
		{ stock_resultante_min: '5', stock_resultante_en: 'global' })
	assert.deepEqual(armar(Object.assign({}, INICIAL, { address_id: 2, stock_resultante_en: 'deposito' })), { address_id: 2 })
	assert.deepEqual(armar(Object.assign({}, INICIAL, { fecha_desde: '2026-11-01', fecha_hasta: '2026-11-30' })),
		{ fecha_desde: '2026-11-01', fecha_hasta: '2026-11-30' })
	// El 0 numérico cuenta como valor; vacío, null y undefined no.
	assert.deepEqual(armar(Object.assign({}, INICIAL, { cantidad_max: 0, cantidad_min: null, fecha_desde: undefined })), { cantidad_max: 0 })
})

test('CA10: vaciar la sucursal vuelve stock_resultante_en a global', () => {
	const { store } = cargar_store()
	const state = estado_nuevo(store)
	store.mutations.set_filtro_avanzado(state, { campo: 'address_id', valor: 3 })
	store.mutations.set_filtro_avanzado(state, { campo: 'stock_resultante_en', valor: 'deposito' })
	assert.equal(state.busqueda_avanzada.stock_resultante_en, 'deposito')
	store.mutations.set_filtro_avanzado(state, { campo: 'address_id', valor: null })
	assert.equal(state.busqueda_avanzada.stock_resultante_en, 'global')
	store.mutations.set_filtro_avanzado(state, { campo: 'address_id', valor: 3 })
	store.mutations.set_filtro_avanzado(state, { campo: 'stock_resultante_en', valor: 'deposito' })
	store.mutations.set_filtro_avanzado(state, { campo: 'address_id', valor: '' })
	assert.equal(state.busqueda_avanzada.stock_resultante_en, 'global')
})

test('CA10: limpiar deja el estado inicial y conserva últimos N y concepto', () => {
	const { store } = cargar_store()
	const state = estado_nuevo(store)
	store.mutations.set_ultimos_movimientos(state, 40)
	store.mutations.set_concepto_id(state, 2)
	store.mutations.set_filtro_avanzado(state, { campo: 'address_id', valor: 3 })
	store.mutations.set_filtro_avanzado(state, { campo: 'cantidad_min', valor: '1' })
	store.mutations.set_filtro_avanzado(state, { campo: 'stock_resultante_en', valor: 'deposito' })
	store.mutations.limpiar_busqueda_avanzada(state)
	assert.deepEqual(state.busqueda_avanzada, INICIAL)
	assert.equal(state.ultimos_movimientos, 40)
	assert.equal(state.concepto_id, 2)
	store.mutations.set_busqueda_avanzada_visible(state, true)
	assert.equal(state.busqueda_avanzada_visible, true)
})

test('CA10: contador de filtros activos (0 y 3)', () => {
	const { modulo } = cargar_store()
	const contar = modulo.cantidad_de_filtros_activos
	assert.equal(contar(INICIAL), 0)
	// stock_resultante_en por sí solo no es un filtro.
	assert.equal(contar(Object.assign({}, INICIAL, { stock_resultante_en: 'deposito' })), 0)
	assert.equal(contar(Object.assign({}, INICIAL, { address_id: 3, cantidad_min: '0', fecha_desde: '2026-11-01' })), 3)
})

// ---------------------------------------------------------------------------------------------
// CA11: panel AdvancedSearchComponent
// ---------------------------------------------------------------------------------------------

/** Carga el panel recién al usarlo, así cada test falla por su cuenta si el archivo no existe. */
function cargar_panel() {
	return cargar(CARPETA_MODAL + 'AdvancedSearchComponent.vue', {}).default
}

/**
 * Instancia mínima del panel: computed reales sobre un store falso.
 *
 * @param {boolean} muestra_sucursales
 * @param {*} address_id Sucursal elegida (o null).
 * @returns {object}
 */
function panel_con(muestra_sucursales, address_id) {
	const Panel = cargar_panel()
	const busqueda = Object.assign({}, INICIAL, { address_id: address_id })
	const vm = {
		$store: {
			state: { article: { stock_movement: { busqueda_avanzada: busqueda, busqueda_avanzada_visible: true } } },
			getters: {
				'address/muestra_sucursales': muestra_sucursales,
				'address/sucursales': [{ id: 1, street: 'Centro' }, { id: 2, street: 'Norte' }],
			},
			commit: () => {},
			dispatch: () => Promise.resolve(),
		},
	}
	Object.assign(vm, Panel.methods)
	Object.keys(Panel.computed).forEach(nombre => {
		Object.defineProperty(vm, nombre, { get: () => Panel.computed[nombre].call(vm), enumerable: true })
	})
	return vm
}

test('CA11: "En la sucursal elegida" está deshabilitada sin sucursal y habilitada con una', () => {
	const sin = panel_con(true, null).opciones_resultante_en
	const con = panel_con(true, 2).opciones_resultante_en
	assert.deepEqual(sin.map(o => o.value), ['global', 'deposito'])
	assert.equal(sin.find(o => o.value === 'deposito').disabled, true)
	assert.ok(!con.find(o => o.value === 'global').disabled)
	assert.ok(!con.find(o => o.value === 'deposito').disabled)
})

test('CA11: con una sola sucursal no se muestra el select de sucursal ni la opción por sucursal', () => {
	const un_solo = panel_con(false, null)
	assert.equal(un_solo.muestra_sucursales, false)
	assert.match(cargar_panel().render.toString(), /muestra_sucursales/)
	const con_varias = panel_con(true, null)
	assert.equal(con_varias.muestra_sucursales, true)
	// Las opciones del select de sucursal: "Todas" + las del negocio.
	const textos = con_varias.opciones_sucursal.map(o => o.text)
	assert.deepEqual(textos, ['Todas', 'Centro', 'Norte'])
})

test('CA11: existen todos los data-testid del panel y del botón de la nav', () => {
	const plantilla = fs.readFileSync(path.join(SRC, CARPETA_MODAL, 'AdvancedSearchComponent.vue'), 'utf8')
	;[
		'busqueda-avanzada',
		'filtro-movimientos-sucursal',
		'filtro-movimientos-fecha-desde',
		'filtro-movimientos-fecha-hasta',
		'filtro-movimientos-cantidad-min',
		'filtro-movimientos-cantidad-max',
		'filtro-movimientos-resultante-min',
		'filtro-movimientos-resultante-max',
		'filtro-movimientos-resultante-en',
		'btn-buscar-busqueda-avanzada',
		'btn-limpiar-busqueda-avanzada',
	].forEach(testid => {
		assert.ok(plantilla.includes('data-testid="' + testid + '"'), 'falta data-testid="' + testid + '"')
	})
	const nav = fs.readFileSync(path.join(SRC, CARPETA_MODAL, 'NavComponent.vue'), 'utf8')
	assert.ok(nav.includes('data-testid="btn-busqueda-avanzada"'))
	assert.ok(nav.includes('data-testid="btn-buscar-movimientos"'))
	// El panel vive en el Index, fuera de la nav (su SASS achica los inputs).
	const index = fs.readFileSync(path.join(SRC, CARPETA_MODAL, 'Index.vue'), 'utf8')
	assert.ok(index.includes('advanced-search-component'))
	assert.ok(!nav.includes('advanced-search-component'))
})

// ---------------------------------------------------------------------------------------------
// CA12: apertura del modal
// ---------------------------------------------------------------------------------------------

test('CA12: stockMovements() limpia la búsqueda y oculta el panel antes de pedir los movimientos', () => {
	const Buttons = cargar('components/listado/components/Buttons.vue', {}).default
	const llamadas = []
	const vm = {
		model: { id: 12, name: 'Tornillo' },
		$store: {
			commit: (nombre, valor) => llamadas.push(['commit', nombre, valor]),
			dispatch: (nombre, valor) => { llamadas.push(['dispatch', nombre, valor]); return Promise.resolve() },
		},
		$bvModal: { show: id => llamadas.push(['show', id]) },
	}
	Buttons.methods.stockMovements.call(vm)
	const i_limpiar = llamadas.findIndex(l => l[1] === 'article/stock_movement/limpiar_busqueda_avanzada')
	const i_ocultar = llamadas.findIndex(l => l[1] === 'article/stock_movement/set_busqueda_avanzada_visible')
	const i_pedir = llamadas.findIndex(l => l[1] === 'article/stock_movement/getModels')
	assert.ok(i_limpiar >= 0, 'no limpia la búsqueda avanzada')
	assert.ok(i_ocultar >= 0, 'no oculta el panel')
	assert.equal(llamadas[i_ocultar][2], false)
	assert.ok(i_pedir > i_limpiar && i_pedir > i_ocultar, 'pide los movimientos antes de limpiar')
	assert.equal(llamadas[i_pedir][0], 'dispatch')
})
