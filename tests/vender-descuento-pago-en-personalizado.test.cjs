// Aceptación de la misión soporte-t221-m59 (ticket #221, La Martina): opción por negocio
// `custom_price_payment_discount_article_id` para que los importes escritos en Personalizado del
// artículo elegido (Varios) reciban el DESCUENTO del medio de pago (Efectivo / Transferencia).
//
// Ejecutan el cálculo real de Vender (setTotal, set_varios_precios_con_recargos, getPriceVender) con
// un store aislado y sin red; mismo harness que tests/vender-recargos-y-cuenta-corriente.test.cjs.
// Estado esperado ANTES de implementar: CA1, CA5 y CA6 pasan (guardias del comportamiento actual);
// CA4, CA7 (parte activa), CA8, CA9 y CA11 fallan porque la opción todavía no existe.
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
const { armar_opciones_del_segundo_paso } = cargar('mixins/metodos_de_pago_reglas.js')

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

// Ids del escenario: Efectivo, Transferencia, Crédito y una tarjeta con recargo.
const EFECTIVO = 3
const TRANSFERENCIA = 4
const CREDITO = 5
const TARJETA_RECARGO = 6
// Artículo "Varios" elegido por el negocio y un artículo común de lista de $100.
const VARIOS_ID = 77
const LISTA_ID = 12

// Catálogo de medios de pago del negocio.
const catalog = [
	{ id: EFECTIVO, name: 'Efectivo' },
	{ id: TRANSFERENCIA, name: 'Transferencia' },
	{ id: CREDITO, name: 'Crédito', type: { slug: 'tarjeta_de_credito' } },
	{ id: TARJETA_RECARGO, name: 'Tarjeta con recargo' },
]

/** Regla de descuento (porcentaje > 0) o recargo (porcentaje < 0) de un medio de pago. */
function regla(method_id, percentage) {
	const metodo = catalog.find(m => m.id === method_id)
	return { current_acount_payment_method_id: method_id, discount_percentage: percentage, current_acount_payment_method: metodo }
}

// Reglas del escenario base: 5% de descuento en Efectivo y en Transferencia.
const reglas_base = [regla(EFECTIVO, 5), regla(TRANSFERENCIA, 5)]

/** Dueño del negocio; `activa` enciende la opción nueva sobre el artículo Varios. */
function dueno({ activa = false, amplia = false } = {}) {
	return {
		recargos_en_precios_personalizados: amplia,
		custom_price_payment_discount_article_id: activa ? VARIOS_ID : null,
	}
}

/** Fila escrita con Enter en Personalizado (como la arma agregar_otro_precio con es_precio_personalizado). */
function fila_escrita(importe) {
	return { es_precio_personalizado: true, price_vender: importe, amount: '' }
}

/** Artículo Varios con sus filas de varios precios. */
function varios(filas, extra = {}) {
	return { id: VARIOS_ID, name: 'Varios', is_article: true, amount: 1, final_price: 0, varios_precios: filas, ...extra }
}

/** Artículo de lista de $100 (precio de catálogo). */
function articulo_de_lista() {
	return { id: LISTA_ID, name: 'Artículo de lista', is_article: true, amount: 1, final_price: 100 }
}

/** Instala Vuex con las mutaciones de Vender y módulos locales del escenario. */
function setup({ owner, sale = {}, discounts = [], surcharges = [], payment_discounts = reglas_base } = {}) {
	const store = new Vuex.Store({
		state: {
			auth: { owner, user: owner },
			address: { models: [] },
			current_acount_payment_method: { models: catalog },
			current_acount_payment_method_discount: { models: payment_discounts },
			discount: { models: discounts },
			surchage: { models: surcharges },
		},
		modules: {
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

/** Construye el contexto de cálculo real con monedas e impuestos neutros para estos importes. */
function price_context(store, owner) {
	return new Vue({
		store,
		mixins: [general, totals],
		computed: {
			owner: () => owner,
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

/**
 * Arma una venta, corre DOS setTotal() seguidos (para detectar factores aplicados dos veces) y
 * devuelve el estado de Vender ya calculado.
 */
function calcular({ owner, items, metodo = EFECTIVO, sale = {}, ...catalogos }) {
	const { store, sale: state } = setup({
		owner, sale: { items, current_acount_payment_method_id: metodo, ...sale }, ...catalogos,
	})
	const vm = price_context(store, owner)
	vm.setTotal()
	const primera = { total: state.total, precios: items.map(i => i.price_vender) }
	vm.setTotal()
	assert.equal(state.total, primera.total, 'el segundo setTotal() no cambia el total')
	assert.deepEqual(items.map(i => i.price_vender), primera.precios, 'el segundo setTotal() no cambia los precios')
	vm.$destroy()
	return state
}

/** Importes finales de las filas de varios precios (lo que la API guarda como price del renglón). */
function finales(item) {
	return item.varios_precios.map(f => f.price_vender_con_recargos)
}

test('CA1: con la opción apagada, Varios sigue en 5000 y el de lista en 95 (total 5095)', () => {
	const items = [varios([fila_escrita(3000), fila_escrita(2000)]), articulo_de_lista()]
	const state = calcular({ owner: dueno({ activa: false }), items })
	assert.deepEqual(finales(items[0]), [3000, 2000])
	assert.equal(items[0].calculated_price_vender, 5000)
	assert.equal(items[1].price_vender, 95)
	assert.equal(state.total, 5095)
})

test('CA4: con la opción activa y Efectivo, las filas quedan 2850 y 1900 (Varios 4750, total 4845)', () => {
	const items = [varios([fila_escrita(3000), fila_escrita(2000)]), articulo_de_lista()]
	const state = calcular({ owner: dueno({ activa: true }), items })
	assert.deepEqual(finales(items[0]), [2850, 1900])
	assert.equal(items[0].calculated_price_vender, 4750)
	assert.equal(items[1].price_vender, 95)
	assert.equal(state.total, 4845)
	// Los inputs que escribió el cajero no se pisan.
	assert.deepEqual(items[0].varios_precios.map(f => f.price_vender), [3000, 2000])
})

test('CA4: sólo Varios con Efectivo da total 4750 y con Transferencia queda igual', () => {
	[EFECTIVO, TRANSFERENCIA].forEach(metodo => {
		const items = [varios([fila_escrita(3000), fila_escrita(2000)])]
		const state = calcular({ owner: dueno({ activa: true }), items, metodo })
		assert.deepEqual(finales(items[0]), [2850, 1900], 'medio ' + metodo)
		assert.equal(items[0].calculated_price_vender, 4750)
		assert.equal(state.total, 4750)
	})
})

test('CA5: con la opción activa, los medios sin descuento no tocan los importes escritos', () => {
	// Medio sin regla: 5000.
	let items = [varios([fila_escrita(3000), fila_escrita(2000)])]
	let state = calcular({ owner: dueno({ activa: true }), items, metodo: CREDITO })
	assert.deepEqual(finales(items[0]), [3000, 2000])
	assert.equal(state.total, 5000)

	// Tarjeta con recargo (-10): lo escrito sigue en 5000 y el de lista sigue su regla actual (110).
	items = [varios([fila_escrita(3000), fila_escrita(2000)]), articulo_de_lista()]
	state = calcular({
		owner: dueno({ activa: true }), items, metodo: TARJETA_RECARGO,
		payment_discounts: [...reglas_base, regla(TARJETA_RECARGO, -10)],
	})
	assert.deepEqual(finales(items[0]), [3000, 2000])
	assert.equal(items[0].calculated_price_vender, 5000)
	assert.equal(items[1].price_vender, 110)

	// Tarjeta de crédito con cuota de recargo 10: las cuotas no entran en lo escrito.
	items = [varios([fila_escrita(3000), fila_escrita(2000)])]
	state = calcular({ owner: dueno({ activa: true }), items, metodo: CREDITO, sale: { cuota_recargo: 10 } })
	assert.deepEqual(finales(items[0]), [3000, 2000])
})

test('CA6: pago mixto descuenta sólo la parte elegible (150) y no duplica en las filas (guardia)', () => {
	[false, true].forEach(activa => {
		const items = [varios([fila_escrita(3000), fila_escrita(2000)])]
		// Reparto Efectivo 3000 + Crédito (sin regla) 2000, como lo calcula el modal de medios de pago.
		const filas = [
			{ current_acount_payment_method_id: EFECTIVO, amount: 3000 },
			{ current_acount_payment_method_id: CREDITO, amount: 2000 },
		]
		const { opciones } = armar_opciones_del_segundo_paso(filas, catalog, reglas_base, [])
		const repartidos = [
			{ ...opciones[0], discount_amount: 150 },
			{ ...opciones[1] },
		]
		const state = calcular({
			owner: dueno({ activa }), items, metodo: 0,
			sale: { modal_payment_methods: repartidos },
		})
		const etiqueta = activa ? 'opción activa' : 'opción apagada'
		assert.equal(Number(opciones[0].discount_amount), 150, etiqueta + ': descuento de la fila elegible')
		assert.deepEqual(finales(items[0]), [3000, 2000], etiqueta + ': filas sin doble descuento')
		assert.equal(state.total, 4850, etiqueta + ': total')
	})
})

test('CA7: sólo las filas escritas en Personalizado de Varios reciben el descuento', () => {
	const owner = dueno({ activa: true })
	// Ticket de balanza (sin marca) y fila de comprobante guardado conservan su importe.
	let items = [varios([
		{ price_vender: 350, amount: 1 },
		{ desde_comprobante_guardado: true, price_vender: 1100, amount: 1 },
		fila_escrita(3000),
	])]
	calcular({ owner, items })
	assert.deepEqual(finales(items[0]), [350, 1100, 2850])
})

test('CA7: otro artículo, presupuesto, budget y nota de crédito no reciben el descuento (guardia)', () => {
	const owner = dueno({ activa: true })
	let items
	// Fila escrita con Enter en OTRO artículo: no cambia.
	items = [{ ...varios([fila_escrita(1000)]), id: 99 }]
	calcular({ owner, items })
	assert.deepEqual(finales(items[0]), [1000])

	// Presupuesto, budget y nota de crédito: filas sin descuento.
	;[{ guardar_como_presupuesto: true }, { budget: { id: 5 } }, { save_nota_credito: 1 }].forEach(sale => {
		items = [varios([fila_escrita(3000), fila_escrita(2000)])]
		calcular({ owner, items, sale })
		assert.deepEqual(finales(items[0]), [3000, 2000], JSON.stringify(sale))
	})
})

test('CA8: la configuración global queda intacta y con las dos opciones no se descuenta dos veces', () => {
	const discounts = [{ id: 9, percentage: 10 }]
	const sale_con_descuento = { discounts_id: [9] }

	// Opción nueva activa, amplia apagada, descuento general 10% al pie: 4750 menos 10% = 4275.
	let items = [varios([fila_escrita(3000), fila_escrita(2000)])]
	let state = calcular({ owner: dueno({ activa: true }), items, discounts, sale: sale_con_descuento })
	assert.deepEqual(finales(items[0]), [2850, 1900])
	assert.equal(state.total, 4275)
	assert.ok(!state.aplicar_descuentos_directo_a_items, 'el descuento general sigue al pie')
	assert.ok(!state.aplicar_recargos_directo_a_items)
	const { ajustes_directos_por_precio_personalizado } = cargar('utils/descuentos_en_precios.js')
	assert.equal(ajustes_directos_por_precio_personalizado(state, dueno({ activa: true })), false)
})

test('CA8: con las dos opciones activas gana la amplia y hay un solo descuento (guardia)', () => {
	let items
	// Las dos opciones activas con Efectivo 5%: un solo descuento (2850 / 1900, no 2707,50).
	items = [varios([fila_escrita(3000), fila_escrita(2000)])]
	calcular({ owner: dueno({ activa: true, amplia: true }), items })
	assert.deepEqual(finales(items[0]), [2850, 1900])
	assert.equal(items[0].calculated_price_vender, 4750, 'no es 2707,50 + 1805: un solo descuento')
})

test('CA9: Personalizado sin Enter descuenta sólo en el artículo elegido', () => {
	// Varios sin filas con 3000 escrito: 2850 activa, 3000 apagada.
	let items = [varios([], { price_vender_personalizado: 3000 })]
	calcular({ owner: dueno({ activa: true }), items })
	assert.equal(items[0].price_vender, 2850)

	items = [varios([], { price_vender_personalizado: 3000 })]
	calcular({ owner: dueno({ activa: false }), items })
	assert.equal(items[0].price_vender, 3000)

	// Otro artículo con 3000 escrito: no cambia.
	items = [{ ...articulo_de_lista(), price_vender_personalizado: 3000 }]
	calcular({ owner: dueno({ activa: true }), items })
	assert.equal(items[0].price_vender, 3000)
})

test('CA11: el dueño configura el artículo en models/user.js (buscador de artículos sólo para dueño)', () => {
	const modelo = cargar('models/user.js').default
	const campos = modelo.properties || []
	const campo = campos.find(c => c.key === 'custom_price_payment_discount_article_id')
	assert.ok(campo, 'el modelo trae el campo custom_price_payment_discount_article_id')
	assert.equal(campo.type, 'search')
	assert.equal(campo.store, 'article')
	assert.equal(campo.v_if_function, 'is_owner_v_if_function')
})
