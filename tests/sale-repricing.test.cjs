// Aceptación de la misión soporte-t205-m68 (ticket #205, Doblep Herrajes), lado SPA, parte de CÁLCULO:
// «Recalcular precios» también al editar una VENTA de un pedido web («Actualizar venta»), reutilizando el
// mecanismo de la m62 (src/utils/budget_repricing.js, src/mixins/vender/budget_repricing.js).
//
// Criterios cubiertos acá: CA10 (dónde aparece), CA11 (Mayorista idéntico a Vender, ida y vuelta, nada se
// guarda), CA12 (el cambio parcial se bloquea en la vista previa) y CA13 (deshacer). El payload del PUT (CA14)
// está en tests/sale-repricing-payload.test.cjs y los .vue (CA15) en tests/sale-repricing-componentes.test.cjs.
//
// Ejecutan el cálculo REAL de Vender (setTotal, getPriceVender, aplicar_tipos_de_precio) con el store real de
// vender/vender.js, sin red ni navegador. Mismo harness y mismo escenario que tests/budget-repricing.test.cjs.
// Ejecutar con: node --test tests/sale-repricing.test.cjs
//
// Estado esperado ANTES de implementar: ROJO en todos los de este archivo (salvo el último punto de CA10, el
// invariante de la m62, que es una GUARDIA y pasa hoy): src/utils/sale_repricing.js no existe y el mixin no
// conoce `sale_mode`.
//
// ---------------------------------------------------------------------------------------------------------------
// CONTRATO que fija este archivo (sale del PLAN §2.5 y §2.7)
// ---------------------------------------------------------------------------------------------------------------
//  src/utils/sale_repricing.js (exports con nombre, JS puro):
//    - sale_repricing_available({budget, editando_venta_previa, previus_sale, sale_is_editable, list_locked}).
//    - sale_repricing_request_rows(items) -> [{article_id, article_variant_id}] de TODOS los renglones de
//      artículo (guardados, nuevos, a mano y con varios precios), en orden; la variante como número.
//    - apply_sale_repricing(items, response_rows) -> {items, rows, blocked_count}. `response_rows` va en el
//      mismo orden que sale_repricing_request_rows; cada una trae `precio_en_lista` (bool) y `motivo`. `rows`
//      suma el estado 'blocked' (falta la respuesta, trae motivo, `precio_en_lista !== true`, o es un combo).
//  src/mixins/vender/budget_repricing.js:
//    - reprice_budget(price_type, {sale_mode: true}): POST con {renglones, price_type_id, moneda_id}. Si algún
//      renglón queda bloqueado NO toca el store (ni renglones, ni lista, ni total, ni la bandera) y deja
//      `repricing_summary` con `blocked: true`, `price_type_name` y `counts.blocked`; `repricing_snapshot` en
//      null. Si no, aplica como el presupuesto, prende `vender/previus_sales/set_list_changed_in_bulk` y suma
//      al log de la venta la entrada `sale_list_change_applied` (source_component `vender/sale_repricing`).
//    - undo_budget_repricing() restaura también la bandera `list_changed_in_bulk` al valor de la foto.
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

// Store de ventas previas reducido a lo que Vender y la acción leen: la venta abierta y la bandera nueva.
const previus_sales_falso = {
	namespaced: true,
	state: () => ({ previus_sale: null, list_changed_in_bulk: false }),
	getters: { editando_venta_previa: state => Boolean(state.previus_sale) },
	mutations: {
		set_list_changed_in_bulk(state, valor) { state.list_changed_in_bulk = valor },
	},
}

const payment_module_mocks = { axios, '@/runtime_config': runtime_config }
const vendedor = cargar('store/vender/vender.js', {
	...payment_module_mocks,
	moment,
	'@/utils/fecha_automatica_de_venta': cargar('utils/fecha_automatica_de_venta.js', { moment }),
	'@/utils/guardia_cotizaciones_articulos': { instalar_guardia_cotizaciones() {} },
	'@/store/vender/previus_sales': previus_sales_falso,
	'@/store/vender/current_acount_payment_methods': cargar('store/vender/current_acount_payment_methods.js', payment_module_mocks).default,
	'@/store/vender/current_acount_payment_methods_with_discounts': cargar('store/vender/current_acount_payment_methods_with_discounts.js', payment_module_mocks).default,
	'@/mixins/model_functions': model_functions,
}).default

// ---------------------------------------------------------------- escenario (el mismo de la m62)

const LISTA_1 = { id: 1, name: 'Lista 1' }
const MAYORISTA = { id: 2, name: 'Mayorista' }
// Lista donde B/V no tiene precio: el servidor lo dice con `precio_en_lista: false`.
const PARCIAL = { id: 3, name: 'Parcial' }
const ID_A = 1
const ID_B = 2
const ID_VARIANTE = 21
const ID_SERVICIO = 10
const ID_COMBO = 30
const ID_PROMOCION = 40
const ID_VARIOS = 50
const ID_A_MANO = 60
const ID_NUEVO = 70
const DESCUENTO_DE_VENTA = { id: 1, percentage: 5 }
const DUENO = { cotizar_precios_en_dolares: 0 }
// La venta que se edita: guardada, de un pedido web (pedido 9).
const VENTA_DE_PEDIDO = { id: 190, order_id: 9, price_type_id: LISTA_1.id }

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

/** Fila vigente del artículo A sin variante. */
function fila_vigente_a(extra = {}) {
	return {
		id: ID_A, name: 'Artículo A', final_price: 100, cost: 60, costo_real: 60, cost_in_dollars: 0,
		provider: null, provider_id: null, price_types: listas_de_precios(100, 80), price_type_monedas: [],
		article_price_ranges: [], article_variants: [], is_variant: false, ...extra,
	}
}

/** Fila vigente de B en la variante V: objeto plano con el artículo adentro. */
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

/** Renglón de artículo guardado, con la forma de getItemsPreviusSale. */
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

/** Instala Vuex con el store real de Vender, la venta de pedido abierta y las listas del negocio. */
function setup({ sale = {}, registro_auth = [], previus_sale = VENTA_DE_PEDIDO } = {}) {
	const store = new Vuex.Store({
		state: {
			address: { models: [] },
			current_acount_payment_method: { models: [] },
			current_acount_payment_method_discount: { models: [] },
			discount: { models: [DESCUENTO_DE_VENTA] },
			surchage: { models: [] },
			price_type: { models: [LISTA_1, MAYORISTA, PARCIAL] },
		},
		modules: {
			auth: modulo_auth(registro_auth),
			vender: {
				...vendedor,
				state: { ...structuredClone(vendedor.state), ...sale },
				modules: {
					...vendedor.modules,
					previus_sales: { ...vendedor.modules.previus_sales, state: () => ({ previus_sale: previus_sale, list_changed_in_bulk: false }) },
				},
			},
		},
	})
	return { store, sale: store.state.vender }
}

/** Instancia con el cálculo real de Vender (más los mixins extra que pida el caso). */
function contexto(store, mixins_extra = []) {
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
		},
	})
}

/** setTotal() dos veces seguidas: el segundo no puede cambiar nada. */
function calcular(vm, state) {
	vm.setTotal()
	const primera = { total: state.total, precios: state.items.map(i => i.price_vender) }
	vm.setTotal()
	assert.equal(state.total, primera.total, 'el segundo setTotal() no cambia el total')
	assert.deepEqual(state.items.map(i => i.price_vender), primera.precios, 'el segundo setTotal() no cambia los precios')
}

/** La venta del pedido abierta en VENDER con «Actualizar venta»: Lista 1, descuento de venta del 5 %, sin presupuesto. */
function abrir_venta_de_pedido({ items = renglones_del_escenario(), sale = {}, registro_auth = [], mixins_extra = [] } = {}) {
	const { store, sale: state } = setup({
		registro_auth,
		sale: {
			items, budget: null, price_type: LISTA_1, discounts_id: [DESCUENTO_DE_VENTA.id],
			discounts_in_services: 0, moneda_id: 1, ...sale,
		},
	})
	const vm = contexto(store, mixins_extra)
	return { store, state, vm, items }
}

/** Los mismos artículos agregados NUEVOS en una venta de VENDER con la lista indicada (la referencia de CA11). */
function venta_nueva_con({ renglones, price_type }) {
	const { store, sale: state } = setup({
		previus_sale: null,
		sale: {
			items: [], budget: null, price_type, discounts_id: [DESCUENTO_DE_VENTA.id], discounts_in_services: 0, moneda_id: 1,
		},
	})
	const vm = contexto(store)
	renglones.forEach(renglon => store.commit('vender/addItem', renglon))
	calcular(vm, state)
	return { state, vm }
}

/** Deja correr las promesas pendientes. */
function dejar_correr() {
	return new Promise(resolver => setTimeout(resolver, 20))
}

/**
 * $api falso que contesta como el endpoint con `price_type_id`: la fila vigente de cada renglón pedido, en el
 * mismo orden, más `precio_en_lista` (false para los artículos de `sin_precio`). Registra los POST y también
 * cualquier intento de ESCRIBIR (PUT, PATCH, DELETE): la acción no puede guardar nada.
 */
function api_falsa_de_venta({ sin_precio = [], falla = null } = {}) {
	const llamadas = []
	const escrituras = []
	const catalogo = [
		{ article_id: ID_A, article_variant_id: 0, articulo: fila_vigente_a(), motivo: null },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: fila_vigente_b(), motivo: null },
	]
	return {
		llamadas,
		escrituras,
		post(url, body) {
			llamadas.push({ url, body })
			if (falla) return Promise.reject(falla)
			const renglones = body.renglones.map(pedido => {
				const fila = catalogo.find(f => f.article_id === pedido.article_id && f.article_variant_id === pedido.article_variant_id)
				return { ...fila, precio_en_lista: !sin_precio.includes(pedido.article_id) }
			})
			return Promise.resolve({ data: { renglones } })
		},
		put(...argumentos) { escrituras.push(['put', ...argumentos]); return Promise.reject(new Error('la acción no puede guardar')) },
		patch(...argumentos) { escrituras.push(['patch', ...argumentos]); return Promise.reject(new Error('la acción no puede guardar')) },
		delete(...argumentos) { escrituras.push(['delete', ...argumentos]); return Promise.reject(new Error('la acción no puede guardar')) },
	}
}

/** Respuesta del endpoint para los renglones guardados A y B/V, ambos con precio en la lista. */
function respuesta_con_precio_en_lista(precio_b = true) {
	return [
		{ article_id: ID_A, article_variant_id: 0, articulo: fila_vigente_a(), motivo: null, precio_en_lista: true },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: fila_vigente_b(), motivo: null, precio_en_lista: precio_b },
	]
}

// ---------------------------------------------------------------- CA10 (dónde aparece)

test('CA10 sale_repricing_available: sólo editando una venta de pedido, editable y sin la lista bloqueada', () => {
	const { sale_repricing_available } = cargar('utils/sale_repricing.js')
	const base = {
		budget: null, editando_venta_previa: true, previus_sale: { id: 190, order_id: 9 }, sale_is_editable: true, list_locked: false,
	}
	assert.equal(sale_repricing_available(base), true, 'venta en edición + order_id 9 + editable + lista libre')
	// El order_id llega como texto desde la base: sigue siendo un pedido.
	assert.equal(sale_repricing_available({ ...base, previus_sale: { id: 190, order_id: '9' } }), true)

	// No es de un pedido web.
	assert.equal(sale_repricing_available({ ...base, previus_sale: { id: 190, order_id: null } }), false, 'sin order_id')
	assert.equal(sale_repricing_available({ ...base, previus_sale: { id: 190, order_id: 0 } }), false, 'order_id 0')
	assert.equal(sale_repricing_available({ ...base, previus_sale: { id: 190 } }), false, 'sin la clave order_id')
	// No hay venta guardada en edición.
	assert.equal(sale_repricing_available({ ...base, previus_sale: {} }), false, 'previus_sale vacío')
	assert.equal(sale_repricing_available({ ...base, previus_sale: null }), false, 'sin previus_sale')
	assert.equal(sale_repricing_available({ ...base, editando_venta_previa: false }), false, 'sin edición')
	// Presupuesto abierto: ése es el modo de la m62.
	assert.equal(sale_repricing_available({ ...base, budget: { id: 9, budget_status_id: 1 } }), false, 'con presupuesto')
	// La venta no se puede editar (facturada, cerrada, cobrada en caja, varios métodos de pago).
	assert.equal(sale_repricing_available({ ...base, sale_is_editable: false }), false, 'venta no editable')
	// El usuario tiene la prohibición de cambiar la lista.
	assert.equal(sale_repricing_available({ ...base, list_locked: true }), false, 'lista bloqueada por permiso')
})

test('CA10 el repricing_available de la m62 sigue dando lo mismo (guardia)', () => {
	const { repricing_available } = cargar('utils/budget_repricing.js')
	assert.equal(repricing_available({ budget: { budget_status_id: 1 }, editando_venta_previa: false }), true)
	assert.equal(repricing_available({ budget: { budget_status_id: 2 }, editando_venta_previa: false }), false)
	assert.equal(repricing_available({ budget: null, editando_venta_previa: false }), false)
	assert.equal(repricing_available({ budget: null, editando_venta_previa: true }), false, 'editar una venta no habilita el modo presupuesto')
	assert.equal(repricing_available({ budget: { budget_status_id: 1 }, editando_venta_previa: true }), false)
})

// ---------------------------------------------------------------- CA11 (util)

test('CA11 sale_repricing_request_rows pide todos los renglones de artículo y ningún otro', () => {
	const { sale_repricing_request_rows } = cargar('utils/sale_repricing.js')
	const [a, b, servicio] = renglones_del_escenario()
	const items = [
		a, b, servicio,
		{ id: ID_COMBO, name: 'Combo', is_combo: true, amount: 1, pivot: { price: 300, amount: 1 } },
		{ id: ID_PROMOCION, name: 'Promoción', is_promocion_vinoteca: true, amount: 1, pivot: { amount: 1 } },
		// Precio a mano y varios precios: sí se piden, para saber si el artículo tiene precio en la lista elegida.
		renglon_guardado({ id: ID_A_MANO, name: 'A mano', amount: 1, price: 77, cost: 10, extra: { price_vender_personalizado: 77 } }),
		renglon_guardado({
			id: ID_VARIOS, name: 'Varios', amount: 1, price: 0, cost: 10,
			extra: { varios_precios: [{ price_vender: 10, amount: 1 }, { price_vender: 20, amount: 1 }] },
		}),
		// Agregado durante la edición (sin pivot): también se pide.
		{ id: ID_NUEVO, name: 'Nuevo', is_article: true, amount: 1, final_price: 90, price_types: listas_de_precios(90, 70), price_type_personalizado_id: 0, article_variant_id: 0 },
	]
	assert.deepEqual(sale_repricing_request_rows(items), [
		{ article_id: ID_A, article_variant_id: 0 },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE },
		{ article_id: ID_A_MANO, article_variant_id: 0 },
		{ article_id: ID_VARIOS, article_variant_id: 0 },
		{ article_id: ID_NUEVO, article_variant_id: 0 },
	])
	// La variante viaja como número aunque el renglón la tenga como texto, o sólo como is_variant + variant_id.
	const con_variante_en_texto = renglon_guardado({ id: ID_B, name: 'B', amount: 1, price: 200, cost: 1, variant: ID_VARIANTE })
	con_variante_en_texto.article_variant_id = String(ID_VARIANTE)
	const solo_variant_id = { ...con_variante_en_texto, id: ID_A }
	delete solo_variant_id.article_variant_id
	assert.deepEqual(sale_repricing_request_rows([con_variante_en_texto, solo_variant_id]), [
		{ article_id: ID_B, article_variant_id: ID_VARIANTE },
		{ article_id: ID_A, article_variant_id: ID_VARIANTE },
	])
	// Sin renglones de artículo no se pide nada.
	assert.deepEqual(sale_repricing_request_rows([servicio]), [])
})

test('CA11 apply_sale_repricing: cada tipo de renglón según la tabla del plan', () => {
	const { apply_sale_repricing } = cargar('utils/sale_repricing.js')
	const [a, b, servicio] = renglones_del_escenario()
	const combo = { id: ID_COMBO, name: 'Combo', is_combo: true, amount: 1, pivot: { price: 300, amount: 1 } }
	const promocion = { id: ID_PROMOCION, name: 'Promoción', is_promocion_vinoteca: true, amount: 1, pivot: { amount: 1 } }
	const a_mano = renglon_guardado({ id: ID_A_MANO, name: 'A mano', amount: 1, price: 77, cost: 10, extra: { price_vender_personalizado: 77 } })
	const nuevo = { id: ID_NUEVO, name: 'Nuevo', is_article: true, amount: 1, final_price: 90, price_types: listas_de_precios(90, 70), price_type_personalizado_id: 0, article_variant_id: 0 }
	const items = [a, b, servicio, combo, promocion, a_mano, nuevo]
	const originales = items.slice()

	// Todo con precio en la lista, salvo B/V.
	const respuesta = [
		{ article_id: ID_A, article_variant_id: 0, articulo: fila_vigente_a(), motivo: null, precio_en_lista: true },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: fila_vigente_b(), motivo: null, precio_en_lista: false },
		{ article_id: ID_A_MANO, article_variant_id: 0, articulo: fila_vigente_a({ id: ID_A_MANO }), motivo: null, precio_en_lista: true },
		{ article_id: ID_NUEVO, article_variant_id: 0, articulo: fila_vigente_a({ id: ID_NUEVO }), motivo: null, precio_en_lista: true },
	]
	const resultado = apply_sale_repricing(items, respuesta)

	assert.deepEqual(items, originales, 'el arreglo de entrada no se toca')
	assert.notEqual(resultado.items, items, 'el arreglo resultante es nuevo')
	assert.equal(resultado.items.length, items.length)
	const fila = indice => resultado.rows.find(r => r.index === indice)

	// A: guardado con precio en la lista -> re-armado desde el catálogo.
	assert.equal(fila(0).status, 'repriced')
	assert.notEqual(resultado.items[0], a, 'A se re-arma')
	assert.equal(resultado.items[0].pivot, undefined, 'el renglón re-armado no arrastra el pivot')
	// B/V: sin precio en la lista -> bloquea.
	assert.equal(fila(1).status, 'blocked')
	assert.equal(fila(1).reason, 'No tiene precio en esta lista: cargáselo o sacalo de la venta.')
	assert.equal(resultado.items[1], b, 'el renglón bloqueado queda como el mismo objeto')
	// Servicio y promoción: se conservan, no tienen precio de lista.
	assert.equal(fila(2).status, 'kept')
	assert.equal(resultado.items[2], servicio)
	assert.equal(fila(4).status, 'kept')
	assert.equal(resultado.items[4], promocion)
	// Combo: bloquea siempre (en Vender el combo se precia por lista y acá no se puede re-preciar).
	assert.equal(fila(3).status, 'blocked')
	assert.equal(fila(3).reason, 'Los combos no se pasan de lista: sacalo de la venta, aplicá la lista y volvé a agregarlo.')
	assert.equal(resultado.items[3], combo)
	// Precio a mano con precio en la lista: se conserva y se marca para revisar, sin bloquear.
	assert.equal(fila(5).status, 'review')
	assert.equal(resultado.items[5], a_mano, 'el precio a mano se conserva (mismo objeto)')
	// Agregado durante la edición, con precio en la lista: ya se precia con la lista, queda el mismo objeto.
	assert.equal(fila(6).status, 'repriced')
	assert.equal(resultado.items[6], nuevo)

	assert.equal(resultado.blocked_count, 2, 'B/V y el combo bloquean')
	assert.equal(fila(1).kind, 'saved_article')
	assert.equal(fila(1).amount, 3)
})

test('CA11 apply_sale_repricing: motivos del servidor, respuesta faltante y precio a mano sin precio en la lista', () => {
	const { apply_sale_repricing } = cargar('utils/sale_repricing.js')
	const [a, b] = renglones_del_escenario()
	const a_mano = renglon_guardado({ id: ID_A_MANO, name: 'A mano', amount: 1, price: 77, cost: 10, extra: { price_vender_personalizado: 77 } })

	// Artículo que ya no está en el catálogo, y variante que ya no existe: el servidor dice false y trae motivo.
	let resultado = apply_sale_repricing([a, b], [
		{ article_id: ID_A, article_variant_id: 0, articulo: null, motivo: 'articulo_no_encontrado', precio_en_lista: false },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE, articulo: null, motivo: 'variante_no_encontrada', precio_en_lista: false },
	])
	assert.equal(resultado.rows[0].status, 'blocked')
	assert.equal(resultado.rows[0].reason, 'El artículo ya no está en el catálogo: sacalo de la venta.')
	assert.equal(resultado.rows[1].status, 'blocked')
	assert.equal(resultado.rows[1].reason, 'La variante ya no existe: sacala de la venta.')
	assert.equal(resultado.blocked_count, 2)

	// Respuesta que falta: no se puede comprobar, bloquea.
	resultado = apply_sale_repricing([a, b], [respuesta_con_precio_en_lista()[0]])
	assert.equal(resultado.rows[0].status, 'repriced')
	assert.equal(resultado.rows[1].status, 'blocked')
	assert.equal(resultado.blocked_count, 1)

	// `precio_en_lista` ausente (API vieja) tampoco es un precio comprobable: bloquea.
	const sin_la_clave = respuesta_con_precio_en_lista()
	delete sin_la_clave[0].precio_en_lista
	resultado = apply_sale_repricing([a, b], sin_la_clave)
	assert.equal(resultado.rows[0].status, 'blocked')

	// Precio a mano SIN precio en la lista elegida: bloquea (el servidor exige precio en la lista en cada renglón).
	resultado = apply_sale_repricing([a_mano], [
		{ article_id: ID_A_MANO, article_variant_id: 0, articulo: fila_vigente_a({ id: ID_A_MANO }), motivo: null, precio_en_lista: false },
	])
	assert.equal(resultado.rows[0].status, 'blocked')
	assert.equal(resultado.blocked_count, 1)
})

// ---------------------------------------------------------------- CA11 (mixin)

test('CA11 Mayorista en la venta: 80, 150, servicio 50 y total 586,75, igual que una venta nueva, sin guardar nada', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const { store, state, vm } = abrir_venta_de_pedido({ mixins_extra: [mixin] })
	calcular(vm, state)
	cerca(state.total, 753, 'total de partida con Lista 1')
	vm.$api = api_falsa_de_venta()

	vm.reprice_budget(MAYORISTA, { sale_mode: true })
	await dejar_correr()

	// El POST: la ruta de la m62, los dos renglones de artículo, la lista elegida y la moneda (pesos).
	assert.equal(vm.$api.llamadas.length, 1)
	assert.equal(vm.$api.llamadas[0].url, 'vender/articulos-para-recalcular-precios')
	assert.deepEqual(vm.$api.llamadas[0].body, {
		renglones: [
			{ article_id: ID_A, article_variant_id: 0 },
			{ article_id: ID_B, article_variant_id: ID_VARIANTE },
		],
		price_type_id: MAYORISTA.id,
		moneda_id: 1,
	})

	// Los precios y el total de la lista elegida.
	assert.deepEqual(state.items.map(i => i.price_vender), [80, 150, 50])
	cerca(state.total, 586.75, 'vender.total')
	assert.equal(state.price_type.id, MAYORISTA.id)
	assert.deepEqual(state.items.map(i => i.amount), [2, 3, 1], 'las cantidades se conservan')
	assert.equal(state.items[1].discount, 10, 'el descuento del renglón se conserva')
	assert.equal(state.items[1].article_variant_id, ID_VARIANTE, 'la variante se conserva')
	assert.deepEqual(state.discounts_id, [DESCUENTO_DE_VENTA.id], 'el descuento de la venta no se toca')

	// Idéntico a cargar los mismos artículos como renglones nuevos de una venta de Vender con Mayorista.
	const nuevos = venta_nueva_con({
		price_type: MAYORISTA,
		renglones: [
			{ ...fila_vigente_a(), is_article: true, amount: 2, price_type_personalizado_id: 0, article_variant_id: 0 },
			{ ...Object.assign({}, fila_vigente_b().article, fila_vigente_b()), is_article: true, amount: 3, discount: 10, price_type_personalizado_id: 0, article_variant_id: ID_VARIANTE },
			{ id: ID_SERVICIO, name: 'Servicio S', is_service: true, amount: 1, discount: 0, final_price: 50 },
		],
	})
	// Se compara por id de renglón: Vender agrega los renglones nuevos al principio de la lista.
	const precio_por_id = lista => lista.reduce((acumulado, item) => ({ ...acumulado, [item.id]: item.price_vender }), {})
	assert.deepEqual(precio_por_id(state.items), precio_por_id(nuevos.state.items), 'mismos precios que renglones nuevos')
	assert.equal(state.total, nuevos.state.total, 'mismo total que renglones nuevos')
	nuevos.vm.$destroy()

	// La acción marca el cambio de lista en bloque para el PUT y deja rastro en el log de la venta.
	assert.equal(store.state.vender.previus_sales.list_changed_in_bulk, true, 'la bandera del PUT queda prendida')
	assert.ok(
		state.sale_log.some(entrada => entrada.source_component === 'vender/sale_repricing'),
		'el log de la venta registra el cambio de lista'
	)

	// Salir sin guardar: la acción no escribió nada (ni PUT, ni PATCH, ni DELETE).
	assert.deepEqual(vm.$api.escrituras, [], 'sólo hubo un POST de lectura: no se guardó nada')

	// El resultado para mostrar: aplicado (no bloqueado) y con el total de antes y de ahora.
	assert.ok(vm.repricing_summary, 'hay resultado para mostrar')
	assert.ok(!vm.repricing_summary.blocked, 'no está bloqueado')
	cerca(vm.repricing_summary.total_before, 753, 'total antes')
	cerca(vm.repricing_summary.total_after, 586.75, 'total ahora')
	assert.equal(vm.repricing_summary.counts.repriced, 2)
	assert.equal(vm.repricing_summary.counts.blocked, 0)
	assert.ok(vm.repricing_snapshot, 'hay foto para deshacer')
	vm.$destroy()
})

test('CA11 ida y vuelta: aplicar Lista 1 sobre Mayorista vuelve a 100 / 200 / 50 y 753', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const { state, vm } = abrir_venta_de_pedido({ mixins_extra: [mixin] })
	calcular(vm, state)
	vm.$api = api_falsa_de_venta()

	vm.reprice_budget(MAYORISTA, { sale_mode: true })
	await dejar_correr()
	assert.deepEqual(state.items.map(i => i.price_vender), [80, 150, 50])

	// Los renglones repreciados ya no traen pivot (son 'new_article'): igual se piden y se precian con la lista.
	vm.reprice_budget(LISTA_1, { sale_mode: true })
	await dejar_correr()

	assert.equal(vm.$api.llamadas.length, 2)
	assert.equal(vm.$api.llamadas[1].body.price_type_id, LISTA_1.id)
	assert.deepEqual(vm.$api.llamadas[1].body.renglones, [
		{ article_id: ID_A, article_variant_id: 0 },
		{ article_id: ID_B, article_variant_id: ID_VARIANTE },
	])
	assert.deepEqual(state.items.map(i => i.price_vender), [100, 200, 50])
	cerca(state.total, 753, 'vender.total de vuelta en Lista 1')
	assert.equal(state.price_type.id, LISTA_1.id)
	assert.equal(state.items[1].discount, 10)
	assert.equal(state.items[1].article_variant_id, ID_VARIANTE)
	assert.deepEqual(vm.$api.escrituras, [])
	vm.$destroy()
})

// ---------------------------------------------------------------- CA12 (bloqueo)

test('CA12 lista sin precio para B/V: no se aplica nada y la vista previa marca el renglón', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default
	const { store, state, vm } = abrir_venta_de_pedido({ mixins_extra: [mixin] })
	calcular(vm, state)
	const items_antes = state.items
	const copia_de_items = JSON.parse(JSON.stringify(state.items))
	const total_antes = state.total
	vm.$api = api_falsa_de_venta({ sin_precio: [ID_B] })

	vm.reprice_budget(PARCIAL, { sale_mode: true })
	await dejar_correr()

	// El POST pidió los precios de PARCIAL...
	assert.equal(vm.$api.llamadas.length, 1)
	assert.equal(vm.$api.llamadas[0].body.price_type_id, PARCIAL.id)
	// ...pero el store quedó EXACTAMENTE como estaba: renglones, lista, total y bandera.
	assert.equal(state.items, items_antes, 'el mismo arreglo de renglones')
	assert.deepEqual(JSON.parse(JSON.stringify(state.items)), copia_de_items, 'renglones deepEqual a antes')
	assert.equal(state.price_type.id, LISTA_1.id)
	assert.equal(state.total, total_antes)
	cerca(state.total, 753, 'vender.total sin cambios')
	assert.equal(store.state.vender.previus_sales.list_changed_in_bulk, false, 'la bandera del PUT sigue apagada')
	assert.ok(!state.sale_log.some(entrada => entrada.source_component === 'vender/sale_repricing'), 'no se registra un cambio que no se hizo')

	// Lo que ve el vendedor: resultado bloqueado, con el renglón marcado.
	const resumen = vm.repricing_summary
	assert.ok(resumen, 'hay vista previa')
	assert.equal(resumen.blocked, true)
	assert.equal(resumen.counts.blocked, 1)
	assert.equal(resumen.price_type_name, PARCIAL.name)
	cerca(resumen.total_before, 753, 'total actual')
	cerca(resumen.total_after, 753, 'sin cambios: el total de ahora es el actual')
	const fila_b = resumen.rows.find(fila => fila.index === 1)
	assert.equal(fila_b.status, 'blocked')
	assert.equal(fila_b.reason, 'No tiene precio en esta lista: cargáselo o sacalo de la venta.')
	assert.equal(resumen.rows.find(fila => fila.index === 0).status, 'repriced')
	assert.equal(resumen.rows.find(fila => fila.index === 2).status, 'kept', 'el servicio se conserva')
	// Nada que deshacer: no se aplicó nada.
	assert.equal(vm.repricing_snapshot, null)
	assert.deepEqual(vm.$api.escrituras, [])
	vm.$destroy()
})

test('CA12 un combo en la venta también bloquea, y un precio a mano con precio en la lista no', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default

	// Combo guardado: bloquea aunque todos los artículos tengan precio.
	const con_combo = abrir_venta_de_pedido({
		mixins_extra: [mixin],
		items: [...renglones_del_escenario(), { id: ID_COMBO, name: 'Combo', is_combo: true, amount: 1, price_vender: 300, pivot: { price: 300, amount: 1 } }],
	})
	calcular(con_combo.vm, con_combo.state)
	const total_con_combo = con_combo.state.total
	const copia = JSON.parse(JSON.stringify(con_combo.state.items))
	con_combo.vm.$api = api_falsa_de_venta()
	con_combo.vm.reprice_budget(MAYORISTA, { sale_mode: true })
	await dejar_correr()

	assert.equal(con_combo.vm.repricing_summary.blocked, true)
	assert.equal(con_combo.vm.repricing_summary.counts.blocked, 1)
	assert.equal(con_combo.vm.repricing_summary.rows.find(fila => fila.kind === 'combo').status, 'blocked')
	assert.deepEqual(JSON.parse(JSON.stringify(con_combo.state.items)), copia, 'con un combo no se cambia ningún precio')
	assert.equal(con_combo.state.price_type.id, LISTA_1.id)
	assert.equal(con_combo.state.total, total_con_combo)
	assert.equal(con_combo.store.state.vender.previus_sales.list_changed_in_bulk, false)
	con_combo.vm.$destroy()

	// Precio a mano con precio en la lista: se conserva, queda para revisar y NO bloquea.
	const a_mano = renglon_guardado({ id: ID_A, name: 'Artículo A', amount: 2, price: 77, cost: 60, extra: { price_vender_personalizado: 77 } })
	const con_precio_a_mano = abrir_venta_de_pedido({ mixins_extra: [mixin], items: [a_mano, renglones_del_escenario()[2]] })
	calcular(con_precio_a_mano.vm, con_precio_a_mano.state)
	con_precio_a_mano.vm.$api = api_falsa_de_venta()
	con_precio_a_mano.vm.reprice_budget(MAYORISTA, { sale_mode: true })
	await dejar_correr()

	const resumen = con_precio_a_mano.vm.repricing_summary
	assert.ok(!resumen.blocked, 'el precio a mano con precio en la lista no bloquea')
	assert.equal(resumen.counts.blocked, 0)
	assert.equal(resumen.rows.find(fila => fila.index === 0).status, 'review')
	assert.equal(resumen.rows.find(fila => fila.index === 1).status, 'kept', 'el servicio queda conservado')
	assert.equal(con_precio_a_mano.state.price_type.id, MAYORISTA.id, 'la lista sí se aplicó')
	assert.equal(con_precio_a_mano.store.state.vender.previus_sales.list_changed_in_bulk, true)
	con_precio_a_mano.vm.$destroy()
})

// ---------------------------------------------------------------- CA13 (deshacer)

test('CA13 deshacer vuelve a los mismos renglones, la lista, el total y la bandera', async () => {
	const mixin = cargar('mixins/vender/budget_repricing.js').default

	// Primera aplicación: la bandera estaba apagada y vuelve a apagarse.
	const primera = abrir_venta_de_pedido({ mixins_extra: [mixin] })
	calcular(primera.vm, primera.state)
	const antes = primera.state.items.slice()
	primera.vm.$api = api_falsa_de_venta()
	primera.vm.reprice_budget(MAYORISTA, { sale_mode: true })
	await dejar_correr()
	assert.equal(primera.store.state.vender.previus_sales.list_changed_in_bulk, true)

	primera.vm.undo_budget_repricing()

	assert.equal(primera.state.items.length, antes.length)
	antes.forEach((item, indice) => assert.equal(primera.state.items[indice], item, 'renglón ' + indice + ' vuelve como la misma referencia'))
	assert.equal(primera.state.price_type.id, LISTA_1.id)
	cerca(primera.state.total, 753, 'vender.total tras deshacer')
	assert.deepEqual(primera.state.items.map(i => i.price_vender), [100, 200, 50])
	assert.equal(primera.store.state.vender.previus_sales.list_changed_in_bulk, false, 'la bandera vuelve a su valor previo (false)')
	assert.equal(primera.vm.repricing_snapshot, null)
	assert.equal(primera.vm.repricing_summary, null)
	primera.vm.$destroy()

	// Ya había una aplicación hecha: deshacer la segunda deja la bandera prendida (la primera sigue vigente).
	const segunda = abrir_venta_de_pedido({ mixins_extra: [mixin] })
	calcular(segunda.vm, segunda.state)
	segunda.store.commit('vender/previus_sales/set_list_changed_in_bulk', true)
	segunda.vm.$api = api_falsa_de_venta()
	segunda.vm.reprice_budget(MAYORISTA, { sale_mode: true })
	await dejar_correr()
	assert.equal(segunda.store.state.vender.previus_sales.list_changed_in_bulk, true)

	segunda.vm.undo_budget_repricing()

	assert.equal(segunda.store.state.vender.previus_sales.list_changed_in_bulk, true, 'la bandera vuelve a su valor previo (true)')
	assert.equal(segunda.state.price_type.id, LISTA_1.id)
	cerca(segunda.state.total, 753, 'vender.total tras deshacer')
	segunda.vm.$destroy()
})
