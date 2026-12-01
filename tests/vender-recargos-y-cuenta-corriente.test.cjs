// Pruebas de aceptación de Vender para las preferencias de Servian.
// Ejecutan el cálculo y los controles reales con un store aislado y sin red.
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
const payment_selector = cargar('components/vender/components/remito/header-2/payment-method-afip-information/PaymentMethod.vue', {
	'@/mixins/vender/payment_methods_recovery': {},
}).default
const omit_toggle = cargar('components/vender/components/stage-1/OmitirEnCuentaCorriente.vue', {
	'@/mixins/vender/default_payment_method': {},
}).default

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

const cliente = { id: 21, name: 'Servian' }
const catalog = [
	{ id: 3, name: 'Efectivo' },
	{ id: 5, name: 'Crédito', type: { slug: 'tarjeta_de_credito' } },
]

/** Instala Vuex con las mutaciones de Vender y módulos locales del escenario. */
function setup({ owner = {}, sale = {}, discounts = [], surcharges = [], payment_discounts = [], previous = null } = {}) {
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
					previus_sales: { ...vendedor.modules.previus_sales, state: () => ({ previus_sale: previous }) },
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

/** Ejecuta dos cálculos completos para detectar un factor aplicado más de una vez. */
function check_price({ enabled, expected, sale, previous = null, item = {}, ...catalogs }) {
	const owner = { recargos_en_precios_personalizados: enabled }
	const initial_item = { id: 11, name: 'Artículo', is_article: true, amount: 1, price_vender_personalizado: 1000, ...item }
	const initial_price = initial_item.price_vender_personalizado
	const { store, sale: state } = setup({
		owner, sale: { items: [initial_item], current_acount_payment_method_id: 5, ...sale },
		previous, ...catalogs,
	})
	const vm = price_context(store, owner)
	for (let pass = 0; pass < 2; pass++) {
		vm.setTotal()
		assert.equal(state.items[0].price_vender_personalizado, initial_price, 'el precio ingresado conserva la base')
		assert.equal(state.items[0].price_vender, expected, 'precio unitario')
		assert.equal(state.total, expected, 'total')
	}
	vm.$destroy()
}

const card_surcharge = [{
	current_acount_payment_method_id: 5, discount_percentage: -10,
	current_acount_payment_method: catalog[1],
}]

test('CA1: con la preferencia apagada, el método y las cuotas conservan el precio manual', () => {
	check_price({ enabled: false, expected: 1000, payment_discounts: card_surcharge })
	check_price({ enabled: false, expected: 1000, sale: { cuota_recargo: 10 } })
})

test('CA2: un recargo del medio de pago eleva el precio unitario manual y el total a 1.100', () => {
	check_price({ enabled: true, expected: 1100, payment_discounts: card_surcharge })
})

test('CA2: las cuotas con 10% de recargo elevan el precio unitario manual y el total a 1.100', () => {
	check_price({ enabled: true, expected: 1100, sale: { cuota_recargo: 10 } })
})

test('CA2: el descuento general afecta al renglón personal y se resta una sola vez', () => {
	check_price({ enabled: true, expected: 900, discounts: [{ id: 9, percentage: 10 }], sale: { discounts_id: [9] } })
})

test('CA2: el recargo general afecta al renglón personal y se suma una sola vez', () => {
	check_price({ enabled: true, expected: 1100, surcharges: [{ id: 8, percentage: 10 }], sale: { surchages_id: [8] } })
})

test('CA2: reabrir un renglón guardado de 1.100 no vuelve a cargarle el ajuste del medio', () => {
	check_price({
		enabled: true, expected: 1100, payment_discounts: card_surcharge, previous: { id: 44 },
		item: { price_vender_personalizado: null, pivot: { price: 1100, amount: 1 } },
	})
})

/** Renderiza el SFC real, con las propiedades que Vender aporta desde el store. */
function render_component(component, store, owner) {
	return new Vue({
		...component,
		components: {},
		store,
		computed: {
			...component.computed,
			owner: () => owner,
			client: () => store.state.vender.client,
			budget: () => store.state.vender.budget,
			payment_method_recovery_state: () => ({}),
		},
		methods: { ...component.methods, setTotal() {} },
	})
}

/** Encuentra un control por id en el árbol renderizado de Vue. */
function control(node, id) {
	if (node.data && node.data.attrs && node.data.attrs.id === id) return node
	for (const child of node.children || []) {
		const found = control(child, id)
		if (found) return found
	}
}

/** Aplica v-model, seguido del evento change del selector de BootstrapVue. */
function choose_option(vm, option) {
	const node = control(vm._render(), 'vender_payment_method_id')
	node.data.model.callback(option.value)
	node.data.on.change(option.value)
}

/** Identifica una opción por su texto visible, permitiendo un número para el atajo. */
function account_option(option) {
	return /cuenta corriente/i.test(option.text)
}

/** Consulta las opciones efectivas del selector renderizado. */
function select_node(vm) {
	return control(vm._render(), 'vender_payment_method_id')
}

test('CA3: con la preferencia activa y un cliente, Cuenta corriente es la primera elección y es seleccionable', () => {
	const owner = { cuenta_corriente_como_medio_de_pago: true, siempre_omitir_en_cuenta_corriente: false }
	const { store } = setup({ owner, sale: { client: cliente, current_acount_payment_method_id: 0 } })
	const payment = render_component(payment_selector, store, owner)
	const toggle = render_component(omit_toggle, store, owner)
	const node = select_node(payment)
	assert.ok(account_option(node.data.attrs.options[0]), 'Cuenta corriente aparece primero')
	assert.equal(node.data.model.value, node.data.attrs.options[0].value, 'usa la preferencia normal de cuenta corriente')
	assert.equal(node.data.attrs.disabled, false, 'el selector permite elegir otro medio')
	assert.equal(control(toggle._render(), 'toggle-omitir-cc'), undefined)
})

test('CA4: elegir Cuenta corriente limpia el cobro y Efectivo vuelve a marcar la venta de contado', () => {
	const owner = { cuenta_corriente_como_medio_de_pago: true }
	const pagos = [{ current_acount_payment_method_id: 5, amount: 1000 }]
	const { store, sale } = setup({
		owner, sale: {
			client: cliente, omitir_en_cuenta_corriente: 1, current_acount_payment_method_id: 5,
			selected_payment_methods: pagos, modal_payment_methods: pagos,
			cuota_id: 2, cantidad_cuotas: 3, cuota_recargo: 10, caja_id: 9,
		},
	})
	const payment = render_component(payment_selector, store, owner)
	const account = select_node(payment).data.attrs.options.find(account_option)
	assert.ok(account, 'el medio virtual está disponible después de un cobro')
	choose_option(payment, account)
	assert.equal(Number(sale.omitir_en_cuenta_corriente), 0)
	assert.equal(Number(sale.current_acount_payment_method_id), 0, 'el medio virtual no se guarda como un ID de pago')
	assert.deepEqual(sale.selected_payment_methods, [])
	assert.deepEqual(sale.modal_payment_methods, [])
	assert.equal(Number(sale.cuota_id), 0)
	assert.equal(Number(sale.caja_id), 0)

	choose_option(payment, select_node(payment).data.attrs.options.find(option => /Efectivo/.test(option.text)))
	assert.equal(Number(sale.omitir_en_cuenta_corriente), 1)
	assert.equal(Number(sale.current_acount_payment_method_id), 3)
})

test('CA4: el atajo para Efectivo también convierte la venta a contado', () => {
	const owner = { cuenta_corriente_como_medio_de_pago: true }
	const { store, sale } = setup({ owner, sale: { client: cliente, current_acount_payment_method_id: 0 } })
	const payment = render_component(payment_selector, store, owner)
	const cash = select_node(payment).data.attrs.options.find(option => /Efectivo/.test(option.text))
	const shortcut = cash.text.match(/^([0-9]+)/)
	assert.ok(shortcut, 'el selector conserva el atajo numérico de los medios de cobro')
	payment.select_payment_method_by_index(Number(shortcut[1]) - 1)
	assert.equal(Number(sale.omitir_en_cuenta_corriente), 1)
	assert.equal(Number(sale.current_acount_payment_method_id), 3)
})

test('CA5: sin cliente no aparece la opción virtual ni se añade al catálogo', () => {
	const owner = { cuenta_corriente_como_medio_de_pago: true }
	const { store } = setup({ owner, sale: { client: null } })
	const payment = render_component(payment_selector, store, owner)
	assert.equal(select_node(payment).data.attrs.options.some(account_option), false)
	assert.deepEqual(store.state.current_acount_payment_method.models.map(method => method.name), ['Efectivo', 'Crédito'])
})

test('CA6: al reabrir una venta, el selector restaura Cuenta corriente o el medio de contado guardado', () => {
	const owner = { cuenta_corriente_como_medio_de_pago: true, siempre_omitir_en_cuenta_corriente: true }
	for (const omit of [0, 1]) {
		const { store } = setup({
			owner, previous: { id: 44, omitir_en_cuenta_corriente: omit },
			sale: { client: cliente, omitir_en_cuenta_corriente: omit, current_acount_payment_method_id: omit ? 3 : 0 },
		})
		const payment = render_component(payment_selector, store, owner)
		const node = select_node(payment)
		const selected = node.data.attrs.options.find(option => option.value === node.data.model.value)
		assert.match(selected.text, omit ? /Efectivo/ : /Cuenta corriente/i)
	}
})

test('CA7: con la preferencia apagada se conserva el interruptor y el selector legado', () => {
	const owner = { cuenta_corriente_como_medio_de_pago: false }
	const { store } = setup({ owner, sale: { client: cliente } })
	const payment = render_component(payment_selector, store, owner)
	const toggle = render_component(omit_toggle, store, owner)
	assert.ok(control(toggle._render(), 'toggle-omitir-cc'))
	assert.equal(select_node(payment).data.attrs.options.some(account_option), false)
	assert.equal(select_node(payment).data.attrs.disabled, true)
})
