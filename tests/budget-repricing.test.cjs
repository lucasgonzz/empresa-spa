// Aceptación de la misión soporte-t205-m62 (ticket #205, Doblep Herrajes), lado SPA: acción explícita
// «Recalcular precios» al editar un presupuesto sin confirmar (VENDER, «Actualizar en VENDER»).
//
// Criterios cubiertos acá: CA1 (util), CA2, CA3, CA4, CA5, CA6, CA7, CA8 y CA13 del PLAN. Los .vue
// (CA1, CA2 y CA12) están en tests/budget-repricing-componentes.test.cjs; CA9 a CA11 son de la API.
//
// Ejecutan el cálculo REAL de Vender (setTotal, getPriceVender, aplicar_tipos_de_precio, check_moneda)
// con el store real de vender/vender.js, sin red ni navegador. Mismo harness que
// tests/vender-descuento-pago-en-personalizado.test.cjs. Ejecutar con:
//   node --test tests/budget-repricing.test.cjs tests/budget-repricing-componentes.test.cjs
//
// Estado esperado ANTES de implementar: CA2 pasa (guardia del comportamiento actual); el resto falla
// porque src/utils/budget_repricing.js y src/mixins/vender/budget_repricing.js todavía no existen.
//
// ---------------------------------------------------------------------------------------------------------------
// CONTRATO que fija este archivo (sale del PLAN §2; donde el PLAN no da la firma exacta se fija acá)
// ---------------------------------------------------------------------------------------------------------------
//  src/utils/budget_repricing.js (exports con nombre, JS puro, sin Vue):
//    - repricing_available({budget, editando_venta_previa}) -> boolean.
//    - classify_row(item) -> 'saved_article' | 'new_article' | 'custom_price' | 'multiple_prices' | 'combo' |
//      'service' | 'promotion'.
//    - repricing_request_rows(items) -> [{article_id, article_variant_id}] sólo de los 'saved_article'
//      (variante 0 si no tiene), en el orden de los renglones.
//    - build_repriced_row(old_item, fresh_row) -> renglón nuevo. `fresh_row` es la fila vigente del catálogo,
//      o sea el campo `articulo` de cada entrada de la respuesta de la API (lo que arma build_row de la API).
//    - apply_repricing(items, response_rows) -> {items, rows}. `response_rows` es el campo `renglones` de la
//      respuesta, en el MISMO orden que repricing_request_rows (una entrada por 'saved_article'): cada una
//      {article_id, article_variant_id, articulo, motivo}. `items` es un arreglo NUEVO; los renglones que no se
//      re-precian quedan como el MISMO objeto. `rows` tiene una entrada por renglón del remito:
//      {index, name, amount, kind, status ('repriced' | 'kept' | 'review'), reason}.
//  src/mixins/vender/budget_repricing.js (mixin Vue 2 que trae vender_set_total y article_price_range):
//    - reprice_budget(price_type): POST 'vender/articulos-para-recalcular-precios' con {renglones: [...]} por
//      this.$api; al volver aplica el util, commitea vender/setPriceType y vender/setItems y corre setTotal().
//      No se espera su valor de retorno (los tests dejan correr las promesas).
//    - undo_budget_repricing(): vuelve a los renglones (mismas referencias), la lista y el total de antes.
//
// Escenario numérico (PLAN §6): dueño con Lista 1 y Mayorista. A: 100 / 80. B (variante V): 200 / 150.
// Presupuesto sin confirmar en pesos: A x2 a 100; B/V x3 a 200 con 10 % de descuento de renglón; descuento de
// venta separado del 5 %; servicio S x1 a 50 (sin descuentos en servicios).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const Vuex = require('vuex')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.use(Vuex)

const moment = require('moment')
const runtime_config = { env: () => '' }
const axios = { defaults: {} }
const general = cargar('mixins/generals.js', { moment, '@/runtime_config': runtime_config }).default
const totals = cargar('mixins/vender_set_total.js').default
const payment_rules = cargar('mixins/vender/select_payment_methods.js').default
const model_functions = cargar('mixins/model_functions.js', {
	moment, '@/common-vue/mixins/dates': {}, '@/offline/db': {},
}).default
const reexpresar = cargar('mixins/vender/reexpresar_comprobante.js').default

const payment_module_mocks = { axios, '@/runtime_config': runtime_config }
const vendedor = cargar('store/vender/vender.js', {
	...payment_module_mocks,
	moment,
	'@/utils/fecha_automatica_de_venta': cargar('utils/fecha_automatica_de_venta.js', { moment }),
	'@/utils/guardia_cotizaciones_articulos': { instalar_guardia_cotizaciones() {} },
	'@/store/vender/previus_sales': {
		namespaced: true,
		state: () => ({ previus_sale: null }),
		getters: { editando_venta_previa: state => Boolean(state.previus_sale) },
	},
	'@/store/vender/current_acount_payment_methods': cargar('store/vender/current_acount_payment_methods.js', payment_module_mocks).default,
	'@/store/vender/current_acount_payment_methods_with_discounts': cargar('store/vender/current_acount_payment_methods_with_discounts.js', payment_module_mocks).default,
	'@/mixins/model_functions': model_functions,
}).default

// ---------------------------------------------------------------- escenario

// Ids de las listas y de los artículos del escenario.
const LISTA_1 = { id: 1, name: 'Lista 1' }
const MAYORISTA = { id: 2, name: 'Mayorista' }
const ID_A = 1
const ID_B = 2
const ID_VARIANTE = 21
const ID_SERVICIO = 10
const ID_COMBO = 30
const ID_PROMOCION = 40
const ID_VARIOS = 50
const ID_A_MANO = 60
const ID_NUEVO = 70
// Descuento de venta separado del 5 %.
const DESCUENTO_DE_VENTA = { id: 1, percentage: 5 }
// Dueño del negocio (pesos, sin precios en dólares por artículo).
const DUENO = { cotizar_precios_en_dolares: 0 }

/** Compara números con decimales sin depender del último bit del punto flotante. */
function cerca(actual, esperado, mensaje) {
	assert.ok(Math.abs(Number(actual) - Number(esperado)) < 1e-9, (mensaje || '') + ' esperado ' + esperado + ', dio ' + actual)
}

/** Listas de un artículo como las trae el catálogo: [{id, name, pivot: {final_price}}]. */
function listas_de_precios(precio_lista_1, precio_mayorista) {
	return [
		{ id: LISTA_1.id, name: LISTA_1.name, pivot: { final_price: precio_lista_1 } },
		{ id: MAYORISTA.id, name: MAYORISTA.name, pivot: { final_price: precio_mayorista } },
	]
}

/** Fila vigente del artículo A sin variante: build_row() devuelve el artículo tal cual. */
function fila_vigente_a(extra = {}) {
	return {
		id: ID_A, name: 'Artículo A', final_price: 100, cost: 60, costo_real: 60, cost_in_dollars: 0,
		provider: null, provider_id: null, price_types: listas_de_precios(100, 80), price_type_monedas: [],
		article_price_ranges: [], article_variants: [], is_variant: false, ...extra,
	}
}

/** Fila vigente de B en la variante V: objeto plano de build_row() con el artículo adentro. */
function fila_vigente_b(extra = {}) {
	const price_types = listas_de_precios(200, 150)
	return {
		is_variant: true, id: ID_B, variant_id: ID_VARIANTE, variant_description: 'Rojo', final_price: 200,
		price_types, cost: 120, costo_real: 120, cost_in_dollars: 0, provider: null, provider_id: null,
		name: 'Artículo B Rojo',
		article: {
			id: ID_B, name: 'Artículo B', final_price: 200, price_types, price_type_monedas: [],
			article_price_ranges: [], article_variants: [{ id: ID_VARIANTE, variant_description: 'Rojo' }],
		},
		...extra,
	}
}

/** Renglón de artículo guardado, con la forma de getItemsPreviusSale (pivot con price/amount/bonus/cost). */
function renglon_guardado({ id, name, amount, price, cost, discount = 0, variant = 0, extra = {} }) {
	const item = {
		id, name, is_article: true, amount, discount, cost, final_price: price, price_type_personalizado_id: 0,
		article_variant_id: variant, cost_in_dollars: 0, provider: null,
		pivot: {
			price, amount, bonus: discount, cost, article_variant_id: variant,
			price_sin_recargos_de_venta: null, price_sin_descuentos_de_venta: null,
		},
		...extra,
	}
	if (variant) {
		item.is_variant = true
		item.variant_id = variant
		item.variant_description = 'Rojo'
	}
	return item
}

/** Los renglones del escenario: A x2 a 100, B/V x3 a 200 con 10 %, servicio S x1 a 50. */
function renglones_del_escenario() {
	return [
		renglon_guardado({ id: ID_A, name: 'Artículo A', amount: 2, price: 100, cost: 60 }),
		renglon_guardado({ id: ID_B, name: 'Artículo B', amount: 3, price: 200, cost: 120, discount: 10, variant: ID_VARIANTE }),
		{
			id: ID_SERVICIO, name: 'Servicio S', is_service: true, amount: 1, discount: 0,
			pivot: { price: 50, amount: 1, discount: 0 },
		},
	]
}

/** Presupuesto sin confirmar con los renglones guardados: su pivot es el MISMO objeto del renglón (como en pantalla). */
function presupuesto_de(items, extra = {}) {
	return {
		id: 9, budget_status_id: 1, moneda_id: 1, valor_dolar: null, price_type_id: LISTA_1.id,
		articles: items.filter(item => item.is_article).map(item => ({ id: item.id, pivot: item.pivot })),
		...extra,
	}
}

/** Registro de lo que se commitea en el módulo auth (indicador global de carga). */
function modulo_auth(registro) {
	return {
		namespaced: true,
		state: () => ({ owner: DUENO, user: DUENO, loading: false, message: '' }),
		mutations: {
			setLoading(state, valor) { state.loading = valor; registro.push(['loading', valor]) },
			setMessage(state, valor) { state.message = valor; registro.push(['message', valor]) },
		},
	}
}

/** Instala Vuex con el store real de Vender y las listas/descuentos del negocio. */
function setup({ sale = {}, registro_auth = [] } = {}) {
	const store = new Vuex.Store({
		state: {
			address: { models: [] },
			current_acount_payment_method: { models: [] },
			current_acount_payment_method_discount: { models: [] },
			discount: { models: [DESCUENTO_DE_VENTA] },
			surchage: { models: [] },
			price_type: { models: [LISTA_1, MAYORISTA] },
		},
		modules: {
			auth: modulo_auth(registro_auth),
			vender: {
				...vendedor,
				state: { ...structuredClone(vendedor.state), ...sale },
				modules: {
					...vendedor.modules,
					previus_sales: { ...vendedor.modules.previus_sales, state: () => ({ previus_sale: null }) },
				},
			},
		},
	})
	return { store, sale: store.state.vender }
}

/** Instancia con el cálculo real de Vender (más los mixins extra que pida el caso). */
function contexto(store, mixins_extra = [], metodos_extra = {}) {
	return new Vue({
		store,
		mixins: [general, totals, ...mixins_extra],
		computed: {
			owner: () => DUENO,
			current_acount_payment_method_id: () => store.state.vender.current_acount_payment_method_id,
		},
		methods: {
			price: String,
			porcentaje_es: String,
			hasExtencion: () => false,
			getTotalItem: model_functions.methods.getTotalItem,
			aplicar_monto_descuento: payment_rules.methods.aplicar_monto_descuento,
			get_payment_method_discount: payment_rules.methods.get_payment_method_discount,
			aplicar_cuotas: payment_rules.methods.aplicar_cuotas,
			...metodos_extra,
		},
	})
}

/** setTotal() dos veces seguidas: el segundo no puede cambiar nada (detecta factores aplicados dos veces). */
function calcular(vm, state) {
	vm.setTotal()
	const primera = { total: state.total, precios: state.items.map(i => i.price_vender) }
	vm.setTotal()
	assert.equal(state.total, primera.total, 'el segundo setTotal() no cambia el total')
	assert.deepEqual(state.items.map(i => i.price_vender), primera.precios, 'el segundo setTotal() no cambia los precios')
}

/** Escenario de edición: el presupuesto abierto en VENDER con Lista 1 y el descuento de venta del 5 %. */
function abrir_presupuesto({ items = renglones_del_escenario(), sale = {}, registro_auth = [], mixins_extra = [], metodos_extra = {} } = {}) {
	const { store, sale: state } = setup({
		registro_auth,
		sale: {
			items, budget: presupuesto_de(items), price_type: LISTA_1, discounts_id: [DESCUENTO_DE_VENTA.id],
			discounts_in_services: 0, moneda_id: 1, ...sale,
		},
	})
	const vm = contexto(store, mixins_extra, metodos_extra)
	return { store, state, vm, items }
}

/**
 * El mismo artículo agregado NUEVO en VENDER (como add_item_to_sale: sin pivot) con la lista indicada. Los
 * renglones nuevos llevan `is_article: true`, que es lo que les pone el buscador al elegirlos.
 */
function venta_nueva_con({ renglones, price_type, sale = {}, mixins_extra = [] }) {
	const { store, sale: state } = setup({
		sale: {
			items: [], budget: null, price_type, discounts_id: [DESCUENTO_DE_VENTA.id], discounts_in_services: 0,
			moneda_id: 1, ...sale,
		},
	})
	const vm = contexto(store, mixins_extra)
	renglones.forEach(renglon => store.commit('vender/addItem', renglon))
	calcular(vm, state)
	return { state, vm }
}

/** Entradas de la API (lo que devolvería el endpoint) para los renglones guardados A y B/V. */
function respuesta_de_catalogo() {
	return [
		{ article_id: ID_A, article_variant_id: 0, articulo: fila_vigente_a(), motivo: null },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: fila_vigente_b(), motivo: null },
	]
}

/** Deja correr las promesas pendientes (el mixin no promete devolver su promesa). */
function dejar_correr() {
	return new Promise(resolver => setTimeout(resolver, 20))
}

/** $api falso que contesta como el endpoint: la fila vigente de cada renglón pedido, en el mismo orden. */
function api_falsa({ falla = null, catalogo = null } = {}) {
	const llamadas = []
	return {
		llamadas,
		post(url, body) {
			llamadas.push({ url, body })
			if (falla) return Promise.reject(falla)
			const fuente = catalogo || respuesta_de_catalogo()
			const renglones = body.renglones.map(pedido => fuente.find(fila => (
				fila.article_id === pedido.article_id && fila.article_variant_id === pedido.article_variant_id
			)))
			return Promise.resolve({ data: { renglones } })
		},
	}
}

// ---------------------------------------------------------------- CA1 (util)

test('CA1 disponible solo en presupuesto editable', () => {
	const { repricing_available } = cargar('utils/budget_repricing.js')
	// Presupuesto sin confirmar (id 1, también como texto que llega de la base): disponible.
	assert.equal(repricing_available({ budget: { budget_status_id: 1 }, editando_venta_previa: false }), true)
	assert.equal(repricing_available({ budget: { budget_status_id: '1' }, editando_venta_previa: false }), true)
	// Presupuesto confirmado (2): no disponible, número o texto.
	assert.equal(repricing_available({ budget: { budget_status_id: 2 }, editando_venta_previa: false }), false)
	assert.equal(repricing_available({ budget: { budget_status_id: '2' }, editando_venta_previa: false }), false)
	// Venta nueva (sin presupuesto): no disponible.
	assert.equal(repricing_available({ budget: null, editando_venta_previa: false }), false)
	assert.equal(repricing_available({ budget: undefined, editando_venta_previa: false }), false)
	// Venta guardada que se edita: no disponible aunque haya un presupuesto en el store.
	assert.equal(repricing_available({ budget: { budget_status_id: 1 }, editando_venta_previa: true }), false)
	assert.equal(repricing_available({ budget: null, editando_venta_previa: true }), false)
})

// ---------------------------------------------------------------- CA2 (guardia: pasa hoy)

test('CA2 sin el botón el selector deja los precios guardados (753)', () => {
	const { state, vm, items } = abrir_presupuesto()
	calcular(vm, state)
	// Línea de partida: precios guardados con Lista 1.
	assert.deepEqual(items.map(i => i.price_vender), [100, 200, 50])
	cerca(state.total, 753, 'total de partida')

	// Se cambia la lista como lo haría el selector (setPriceType + setTotal), sin ejecutar la acción nueva.
	vm.$store.commit('vender/setPriceType', MAYORISTA)
	calcular(vm, state)

	assert.equal(state.price_type.id, MAYORISTA.id)
	assert.equal(items[0].price_vender, 100, 'A conserva el precio guardado')
	assert.equal(items[1].price_vender, 200, 'B/V conserva el precio guardado')
	assert.equal(items[2].price_vender, 50, 'el servicio conserva su precio')
	// (100x2 + 200x3x0,9) x 0,95 + 50 = 703 + 50.
	cerca(state.total, 753, 'total con Mayorista elegida y sin acción')
	vm.$destroy()
})

// ---------------------------------------------------------------- CA3

test('CA3 solo se piden los artículos guardados', () => {
	const { repricing_request_rows } = cargar('utils/budget_repricing.js')
	const [a, b, servicio] = renglones_del_escenario()
	const items = [
		a, b, servicio,
		// Combo y promoción guardados.
		{ id: ID_COMBO, name: 'Combo', is_combo: true, amount: 1, pivot: { price: 300, amount: 1 } },
		{ id: ID_PROMOCION, name: 'Promoción', is_promocion_vinoteca: true, amount: 1, pivot: { amount: 1 } },
		// Artículo guardado con varios precios escritos a mano.
		renglon_guardado({
			id: ID_VARIOS, name: 'Varios', amount: 1, price: 0, cost: 10,
			extra: { varios_precios: [{ price_vender: 10, amount: 1 }, { price_vender: 20, amount: 1 }] },
		}),
		// Artículo guardado con precio escrito a mano.
		renglon_guardado({ id: ID_A_MANO, name: 'A mano', amount: 1, price: 77, cost: 10, extra: { price_vender_personalizado: 77 } }),
		// Artículo agregado durante la edición (sin pivot): ya se precia con la lista.
		{ id: ID_NUEVO, name: 'Nuevo', is_article: true, amount: 1, final_price: 90, price_types: listas_de_precios(90, 70), price_type_personalizado_id: 0, article_variant_id: 0 },
	]
	assert.deepEqual(repricing_request_rows(items), [
		{ article_id: ID_A, article_variant_id: 0 },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE },
	])
	// La variante viaja como número aunque el renglón la tenga como texto (como llega del pivot).
	const con_variante_en_texto = renglon_guardado({ id: ID_B, name: 'B', amount: 1, price: 200, cost: 1, variant: ID_VARIANTE })
	con_variante_en_texto.article_variant_id = String(ID_VARIANTE)
	assert.deepEqual(repricing_request_rows([con_variante_en_texto]), [{ article_id: ID_B, article_variant_id: ID_VARIANTE }])
	// Sin renglones que pedir, no se pide nada.
	assert.deepEqual(repricing_request_rows([servicio]), [])
})

test('CA3 classify_row distingue cada tipo de renglón', () => {
	const { classify_row } = cargar('utils/budget_repricing.js')
	const [a, , servicio] = renglones_del_escenario()
	assert.equal(classify_row(a), 'saved_article')
	assert.equal(classify_row(servicio), 'service')
	assert.equal(classify_row({ id: 1, is_combo: true, pivot: {} }), 'combo')
	assert.equal(classify_row({ id: 1, is_promocion_vinoteca: true, pivot: {} }), 'promotion')
	assert.equal(classify_row({ ...a, price_vender_personalizado: 77 }), 'custom_price')
	assert.equal(classify_row({ ...a, varios_precios: [{ price_vender: 1 }] }), 'multiple_prices')
	// Un arreglo de varios precios vacío no cuenta como varios precios.
	assert.equal(classify_row({ ...a, varios_precios: [] }), 'saved_article')
	const nuevo = { ...a }
	delete nuevo.pivot
	assert.equal(classify_row(nuevo), 'new_article')
})

// ---------------------------------------------------------------- CA4

test('CA4 Mayorista deja 80 y 150, total 586,75, igual que VENDER', () => {
	const { apply_repricing } = cargar('utils/budget_repricing.js')
	const { state, vm, items } = abrir_presupuesto()
	calcular(vm, state)
	cerca(state.total, 753, 'total de partida con Lista 1')

	// La acción: re-armar los renglones desde el catálogo, poner la lista y recalcular.
	const resultado = apply_repricing(items, respuesta_de_catalogo())
	vm.$store.commit('vender/setPriceType', MAYORISTA)
	vm.$store.commit('vender/setItems', resultado.items)
	calcular(vm, state)

	const [a, b, servicio] = state.items
	assert.equal(a.price_vender, 80, 'A pasa a Mayorista')
	assert.equal(b.price_vender, 150, 'B/V pasa a Mayorista')
	assert.equal(servicio.price_vender, 50, 'el servicio se conserva')
	// Se preservan cantidades, variante y descuento del renglón.
	assert.deepEqual([a.amount, b.amount, servicio.amount], [2, 3, 1])
	assert.equal(b.discount, 10)
	assert.equal(b.article_variant_id, ID_VARIANTE)
	assert.equal(b.variant_id, ID_VARIANTE)
	assert.equal(b.is_variant, true)
	// El descuento de venta no se toca.
	assert.deepEqual(state.discounts_id, [DESCUENTO_DE_VENTA.id])
	// (80x2 + 150x3x0,9) x 0,95 = 536,75 y + 50 del servicio.
	cerca(state.total, 586.75, 'vender.total')
	assert.equal(state.price_type.id, MAYORISTA.id)

	// Idéntico a cargar A, B/V y S como renglones nuevos de una venta en VENDER con Mayorista y el mismo 5 %.
	const nuevos = venta_nueva_con({
		price_type: MAYORISTA,
		renglones: [
			{ ...fila_vigente_a(), is_article: true, amount: 2, price_type_personalizado_id: 0, article_variant_id: 0 },
			{ ...Object.assign({}, fila_vigente_b().article, fila_vigente_b()), is_article: true, amount: 3, discount: 10, price_type_personalizado_id: 0, article_variant_id: ID_VARIANTE },
			{ id: ID_SERVICIO, name: 'Servicio S', is_service: true, amount: 1, discount: 0, final_price: 50 },
		],
	})
	const precio_por_id = lista => lista.reduce((acumulado, item) => ({ ...acumulado, [item.id]: item.price_vender }), {})
	assert.deepEqual(precio_por_id(state.items), precio_por_id(nuevos.state.items), 'mismos precios que renglones nuevos')
	assert.equal(state.total, nuevos.state.total, 'mismo vender.total que renglones nuevos')
	nuevos.vm.$destroy()
	vm.$destroy()
})

test('CA4 con el mixin: reprice_budget pide al catálogo y deja el mismo resultado', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const { state, vm } = abrir_presupuesto({ mixins_extra: [mixin] })
	calcular(vm, state)
	vm.$api = api_falsa()

	vm.reprice_budget(MAYORISTA)
	await dejar_correr()

	// Pide sólo los artículos guardados, en orden, a la ruta nueva de la API.
	assert.equal(vm.$api.llamadas.length, 1)
	assert.equal(vm.$api.llamadas[0].url, 'vender/articulos-para-recalcular-precios')
	assert.deepEqual(vm.$api.llamadas[0].body, { renglones: [
		{ article_id: ID_A, article_variant_id: 0 },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE },
	] })
	assert.deepEqual(state.items.map(i => i.price_vender), [80, 150, 50])
	cerca(state.total, 586.75, 'vender.total')
	assert.equal(state.price_type.id, MAYORISTA.id)
	assert.deepEqual(state.discounts_id, [DESCUENTO_DE_VENTA.id])
	// Dos setTotal() seguidos no cambian nada.
	calcular(vm, state)
	cerca(state.total, 586.75, 'vender.total tras otro setTotal')
	vm.$destroy()
})

// ---------------------------------------------------------------- CA5

test('CA5 el renglón parte del viejo y no lo muta', () => {
	const { build_repriced_row } = cargar('utils/budget_repricing.js')
	const viejo = renglon_guardado({
		id: ID_B, name: 'Artículo B', amount: 3, price: 200, cost: 90, discount: 10, variant: ID_VARIANTE,
		extra: {
			name_vender_personalizado: 'B especial', price_type_personalizado_id: LISTA_1.id, nota_del_renglon: 'x',
			price_vender: 540, price_vender_sin_recargos: 540, cotizacion_origen: 'historica', cotizacion_aplicada: 900,
			moneda_base_precio: 1, moneda_base_costo: 1, costo_real: 90, final_price_blanco: 205,
			price_types: [{ id: LISTA_1.id, name: 'vieja', pivot: { final_price: 1 } }],
		},
	})
	const copia_del_viejo = JSON.parse(JSON.stringify(viejo))
	const pivot_original = viejo.pivot
	const copia_del_pivot = JSON.parse(JSON.stringify(viejo.pivot))
	const fila = fila_vigente_b()

	const nuevo = build_repriced_row(viejo, fila)

	// Lo que es del renglón se conserva.
	assert.equal(nuevo.amount, 3)
	assert.equal(nuevo.discount, 10)
	assert.equal(nuevo.name_vender_personalizado, 'B especial')
	assert.equal(nuevo.price_type_personalizado_id, LISTA_1.id)
	assert.equal(nuevo.article_variant_id, ID_VARIANTE)
	assert.equal(nuevo.is_article, true)
	assert.equal(nuevo.is_variant, true)
	assert.equal(nuevo.variant_id, ID_VARIANTE)
	assert.equal(nuevo.variant_description, 'Rojo')
	// Lo que deriva del precio guardado no viaja.
	assert.equal(nuevo.pivot, undefined, 'sin pivot (así lo precia la rama de catálogo)')
	assert.equal(nuevo.cotizacion_origen, undefined, 'sin cotizacion_origen del viejo')
	assert.equal(nuevo.cotizacion_aplicada, undefined)
	assert.equal(nuevo.price_vender, undefined, 'sin price_vender del viejo')
	assert.equal(nuevo.price_vender_sin_recargos, undefined)
	// Toma lo vigente del catálogo.
	assert.deepEqual(nuevo.price_types, fila.price_types)
	assert.equal(nuevo.cost, 120, 'costo vigente (decisión P2)')
	assert.equal(nuevo.costo_real, 120)
	assert.equal(nuevo.final_price, 200)
	// Lista negra y no blanca: una clave desconocida del viejo sobrevive.
	assert.equal(nuevo.nota_del_renglon, 'x')
	// No muta el viejo ni su pivot.
	assert.notEqual(nuevo, viejo)
	assert.deepEqual(JSON.parse(JSON.stringify(viejo)), copia_del_viejo)
	assert.equal(viejo.pivot, pivot_original)
	assert.deepEqual(viejo.pivot, copia_del_pivot)
})

test('CA5 un artículo sin variante queda sin variante', () => {
	const { build_repriced_row } = cargar('utils/budget_repricing.js')
	const viejo = renglon_guardado({ id: ID_A, name: 'Artículo A', amount: 2, price: 100, cost: 60 })
	const nuevo = build_repriced_row(viejo, fila_vigente_a())
	assert.equal(nuevo.pivot, undefined)
	assert.equal(nuevo.amount, 2)
	assert.ok(!nuevo.is_variant, 'sin variante')
	assert.equal(Number(nuevo.article_variant_id || 0), 0)
	assert.equal(nuevo.cost, 60)
	assert.deepEqual(nuevo.price_types, listas_de_precios(100, 80))
})

// ---------------------------------------------------------------- CA6

test('CA6 no recalculables se conservan y se señalan', () => {
	const { apply_repricing } = cargar('utils/budget_repricing.js')
	const [a, b, servicio] = renglones_del_escenario()
	const combo = { id: ID_COMBO, name: 'Combo', is_combo: true, amount: 1, pivot: { price: 300, amount: 1 } }
	const promocion = { id: ID_PROMOCION, name: 'Promoción', is_promocion_vinoteca: true, amount: 1, pivot: { amount: 1 } }
	const a_mano = renglon_guardado({ id: ID_A_MANO, name: 'A mano', amount: 1, price: 77, cost: 10, extra: { price_vender_personalizado: 77 } })
	const varios = renglon_guardado({
		id: ID_VARIOS, name: 'Varios', amount: 1, price: 0, cost: 10,
		extra: { varios_precios: [{ price_vender: 10, amount: 1 }, { price_vender: 20, amount: 1 }] },
	})
	const items = [a, b, servicio, combo, promocion, a_mano, varios]
	const originales = items.slice()
	const pivot_de_a = a.pivot

	// La API no encuentra A (borrado) y sí B/V.
	const respuesta = [
		{ article_id: ID_A, article_variant_id: 0, articulo: null, motivo: 'articulo_no_encontrado' },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: fila_vigente_b(), motivo: null },
	]
	const resultado = apply_repricing(items, respuesta)

	// El arreglo es nuevo; los renglones que no se re-precian son el MISMO objeto.
	assert.notEqual(resultado.items, items)
	assert.equal(resultado.items.length, items.length)
	assert.deepEqual(items, originales, 'el arreglo de entrada no se toca')
	;[0, 2, 3, 4, 5, 6].forEach(indice => {
		assert.equal(resultado.items[indice], originales[indice], 'renglón ' + indice + ' queda el mismo objeto')
	})
	assert.equal(resultado.items[0].pivot, pivot_de_a, 'A conserva su pivot')
	assert.notEqual(resultado.items[1], b, 'B/V sí se re-arma')
	assert.equal(b.pivot.price, 200, 'el viejo B/V no se muta')

	const fila = indice => resultado.rows.find(r => r.index === indice)
	assert.equal(fila(0).status, 'review')
	assert.equal(fila(0).reason, 'El artículo ya no está en el catálogo: se conservó su precio.')
	assert.equal(fila(1).status, 'repriced')
	assert.equal(fila(1).amount, 3)
	assert.equal(fila(2).status, 'kept')
	assert.match(fila(2).reason, /Sin precio de lista: se conserva/)
	assert.equal(fila(3).status, 'review')
	assert.equal(fila(3).reason, 'Los combos no se recalculan: se conservó su precio.')
	assert.equal(fila(4).status, 'kept', 'la promoción no tiene precio de lista')
	assert.equal(fila(5).status, 'review')
	assert.equal(fila(5).reason, 'Tiene un precio escrito a mano: se conservó.')
	assert.equal(fila(6).status, 'review')
	assert.equal(fila(6).reason, 'Tiene varios precios escritos a mano: se conservaron.')
	assert.equal(fila(0).kind, 'saved_article')
	assert.equal(fila(2).kind, 'service')
	assert.equal(fila(0).name, 'Artículo A')
	assert.equal(fila(0).amount, 2)
})

test('CA6 variante inexistente: se conserva y se señala', () => {
	const { apply_repricing } = cargar('utils/budget_repricing.js')
	const [, b] = renglones_del_escenario()
	const resultado = apply_repricing([b], [
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: null, motivo: 'variante_no_encontrada' },
	])
	assert.equal(resultado.items[0], b)
	assert.equal(resultado.rows[0].status, 'review')
	assert.equal(resultado.rows[0].reason, 'La variante ya no existe: se conservó su precio.')
})

test('CA6 con el cálculo real: A queda en 100, B/V en 150 y el servicio en 50', () => {
	const { apply_repricing } = cargar('utils/budget_repricing.js')
	const { state, vm, items } = abrir_presupuesto()
	calcular(vm, state)
	const pivot_de_a = items[0].pivot

	const resultado = apply_repricing(items, [
		{ article_id: ID_A, article_variant_id: 0, articulo: null, motivo: 'articulo_no_encontrado' },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: fila_vigente_b(), motivo: null },
	])
	vm.$store.commit('vender/setPriceType', MAYORISTA)
	vm.$store.commit('vender/setItems', resultado.items)
	calcular(vm, state)

	assert.equal(state.items[0].price_vender, 100, 'A conserva su precio guardado')
	assert.equal(state.items[0].pivot, pivot_de_a)
	assert.equal(state.items[1].price_vender, 150)
	assert.equal(state.items[2].price_vender, 50)
	// (100x2 + 150x3x0,9) x 0,95 + 50.
	cerca(state.total, 624.75, 'vender.total')
	vm.$destroy()
})

// ---------------------------------------------------------------- CA7

test('CA7 deshacer y el presupuesto original intactos', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const { state, vm, items } = abrir_presupuesto({ mixins_extra: [mixin] })
	calcular(vm, state)
	const antes = state.items.slice()
	const presupuesto = state.budget
	vm.$api = api_falsa()

	vm.reprice_budget(MAYORISTA)
	await dejar_correr()

	// Después de aplicar: los precios nuevos están en pantalla...
	assert.deepEqual(state.items.map(i => i.price_vender), [80, 150, 50])
	// ...pero el presupuesto original (el del listado) no se mutó.
	assert.equal(presupuesto.articles[0].pivot.price, 100)
	assert.equal(presupuesto.articles[1].pivot.price, 200)
	assert.equal(items[0].pivot.price, 100, 'el pivot del renglón viejo tampoco')

	vm.undo_budget_repricing()

	// Deshacer: las mismas referencias de antes, la lista de antes y el total de antes.
	assert.equal(state.items.length, antes.length)
	antes.forEach((item, indice) => {
		assert.equal(state.items[indice], item, 'renglón ' + indice + ' vuelve como la misma referencia')
	})
	assert.equal(state.price_type.id, LISTA_1.id)
	cerca(state.total, 753, 'vender.total tras deshacer')
	assert.deepEqual(state.items.map(i => i.price_vender), [100, 200, 50])
	assert.equal(presupuesto.articles[0].pivot.price, 100)
	assert.equal(presupuesto.articles[1].pivot.price, 200)
	vm.$destroy()
})

// ---------------------------------------------------------------- CA8

test('CA8 error del catálogo no cambia nada', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const registro_auth = []
	const toasts = []
	const { store, state, vm } = abrir_presupuesto({ mixins_extra: [mixin], registro_auth })
	calcular(vm, state)
	const antes = state.items.slice()
	vm.$toast = { error: texto => toasts.push(texto), info() {}, warning() {}, success() {} }
	// Un error sin respuesta del back (la API vieja contesta 404 sin mensaje, o se corta algo).
	vm.$api = api_falsa({ falla: new Error('Request failed with status code 404') })
	registro_auth.length = 0

	vm.reprice_budget(MAYORISTA)
	await dejar_correr()

	// Todo queda idéntico.
	assert.equal(state.items.length, antes.length)
	antes.forEach((item, indice) => assert.equal(state.items[indice], item, 'renglón ' + indice + ' sin cambios'))
	assert.equal(state.price_type.id, LISTA_1.id)
	cerca(state.total, 753, 'vender.total sin cambios')
	assert.deepEqual(state.items.map(i => i.price_vender), [100, 200, 50])
	// Se avisa, con el texto del plan.
	assert.deepEqual(toasts, ['No se pudieron traer los precios vigentes. El presupuesto no cambió.'])
	// El indicador global de carga se prendió y se apagó (también en el .catch).
	const cargas = registro_auth.filter(([clave]) => clave === 'loading').map(([, valor]) => valor)
	assert.ok(cargas.length >= 2, 'se prende y se apaga el loading')
	assert.equal(cargas[0], true)
	assert.equal(cargas[cargas.length - 1], false)
	const mensajes = registro_auth.filter(([clave]) => clave === 'message').map(([, valor]) => valor)
	assert.equal(mensajes[mensajes.length - 1], '', 'el mensaje de carga se limpia')
	assert.equal(store.state.auth.loading, false)
	vm.$destroy()
})

test('CA8 si el back mandó un mensaje no se duplica el toast', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const toasts = []
	const { state, vm } = abrir_presupuesto({ mixins_extra: [mixin] })
	calcular(vm, state)
	const antes = state.items.slice()
	vm.$toast = { error: texto => toasts.push(texto), info() {}, warning() {}, success() {} }
	// El handler global ya muestra este mensaje (422 del back): la acción no suma otro.
	vm.$api = api_falsa({ falla: { response: { data: { message: 'Son demasiados renglones para recalcular de una vez (máximo 500).' } } } })

	vm.reprice_budget(MAYORISTA)
	await dejar_correr()

	assert.deepEqual(toasts, [])
	antes.forEach((item, indice) => assert.equal(state.items[indice], item))
	assert.equal(state.price_type.id, LISTA_1.id)
	cerca(state.total, 753, 'vender.total sin cambios')
	vm.$destroy()
})

// ---------------------------------------------------------------- CA13

/**
 * Presupuesto en DÓLARES (moneda 2, dólar a 1000, cotización por artículo disponible) con el artículo A
 * guardado en Lista 1: 1000 pesos = USD 1,00; costo 600 pesos = USD 0,60. Los campos de cotización son los que
 * deja getItemsPreviusSale (inicializar_cotizacion con el presupuesto como documento).
 */
function presupuesto_en_dolares() {
	const guardado = renglon_guardado({
		id: ID_A, name: 'Artículo A', amount: 1, price: 1, cost: 0.6,
		extra: { cotizacion_aplicada: 1000, cotizacion_origen: 'historica', moneda_base_precio: 2, moneda_base_costo: 2 },
	})
	const items = [guardado]
	const abierto = abrir_presupuesto({
		items,
		mixins_extra: [reexpresar],
		sale: { moneda_id: 2, valor_dolar: 1000, cotizacion_por_articulo_disponible: true },
	})
	abierto.state.budget.moneda_id = 2
	abierto.state.budget.valor_dolar = 1000
	return abierto
}

/** Artículo en PESOS: Lista 1 = 1000, Mayorista = 800, costo 600. */
function fila_vigente_en_pesos() {
	return fila_vigente_a({ final_price: 1000, cost: 600, costo_real: 600, price_types: listas_de_precios(1000, 800) })
}

test('CA13 dólares igual que artículo nuevo y costo coherente tras cambio de moneda', () => {
	const { apply_repricing } = cargar('utils/budget_repricing.js')
	const { state, vm, items } = presupuesto_en_dolares()
	calcular(vm, state)
	cerca(state.total, 0.95, 'USD 1,00 con el 5 % de descuento de venta')

	const resultado = apply_repricing(items, [
		{ article_id: ID_A, article_variant_id: 0, articulo: fila_vigente_en_pesos(), motivo: null },
	])
	vm.$store.commit('vender/setPriceType', MAYORISTA)
	vm.$store.commit('vender/setItems', resultado.items)
	calcular(vm, state)

	// Mayorista 800 pesos = USD 0,80 (no USD 800).
	const repreciado = state.items[0]
	cerca(repreciado.price_vender, 0.8, 'precio en USD')

	// Idéntico a agregar ese artículo NUEVO en VENDER con Mayorista, en el mismo presupuesto en dólares.
	const nuevo = venta_nueva_con({
		price_type: MAYORISTA,
		sale: { moneda_id: 2, valor_dolar: 1000, cotizacion_por_articulo_disponible: true },
		mixins_extra: [reexpresar],
		renglones: [{ ...fila_vigente_en_pesos(), is_article: true, amount: 1, price_type_personalizado_id: 0, article_variant_id: 0 }],
	})
	const item_nuevo = nuevo.state.items[0]
	;['price_vender', 'cost', 'cotizacion_aplicada', 'cotizacion_origen', 'moneda_base_precio', 'moneda_base_costo'].forEach(campo => {
		assert.equal(repreciado[campo], item_nuevo[campo], campo + ' igual que el artículo nuevo')
	})
	assert.equal(repreciado.cost, 600, 'costo vigente en pesos (moneda_base_costo 1)')
	assert.equal(repreciado.cotizacion_origen, 'vender')
	assert.equal(repreciado.moneda_base_precio, 1)
	assert.equal(repreciado.moneda_base_costo, 1)
	assert.equal(state.total, nuevo.state.total, 'mismo total que el artículo nuevo')

	// Cambio de moneda posterior a pesos (lo que hace Moneda.vue): el precio y el costo quedan coherentes.
	vm.reexpresar_comprobante_en_otra_moneda(2, 1, 1000)
	vm.$store.commit('vender/set_moneda_id', 1)
	calcular(vm, state)
	cerca(state.items[0].price_vender, 800, 'precio en pesos tras el cambio de moneda')
	assert.equal(state.items[0].cost, 600, 'el costo no se duplica ni se vuelve a convertir')
	cerca(state.items[0].price_vender - state.items[0].cost, 200, 'ganancia +200')

	// Y lo mismo que el artículo nuevo sometido al mismo cambio.
	nuevo.vm.reexpresar_comprobante_en_otra_moneda(2, 1, 1000)
	nuevo.vm.$store.commit('vender/set_moneda_id', 1)
	calcular(nuevo.vm, nuevo.state)
	assert.equal(state.items[0].price_vender, nuevo.state.items[0].price_vender)
	assert.equal(state.items[0].cost, nuevo.state.items[0].cost)

	nuevo.vm.$destroy()
	vm.$destroy()
})
