// Regresión de Guardar en Vender con la preferencia de Servian.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const moment = require('moment')
const runtime_config = { env: () => '' }
const general = cargar('mixins/generals.js', { moment, '@/runtime_config': runtime_config }).default
const payment_rules = cargar('mixins/vender/select_payment_methods.js').default
const totals = cargar('mixins/vender_set_total.js').default
const previous = cargar('mixins/vender/previus_sale/index.js', {
	moment,
	axios: { defaults: {} },
	'@/runtime_config': runtime_config,
	'@/mixins/vender/limpiar_vender': {},
	'@/mixins/vender/previus_sale/limpiar_actualizandose_por': {},
	'@/mixins/vender/price_types': {},
	'@/mixins/vender/price_ranges': {},
	'@/mixins/vender/guardar_venta/facturar': {},
}).default
const save_button = cargar('components/vender/components/remito/total-previus-sales/BtnGuardar.vue', {
	'@/common-vue/components/BtnLoader': {},
	'@/mixins/vender/previus_sale/index': previous,
	'@/mixins/vender/guardar_venta/index': {},
	'@/mixins/vender_presupuestos': {},
	'@/mixins/vender/articulo_pendiente_de_agregar': {},
	'@/mixins/vender/guardar_venta/chequeos/price_type': {},
}).default
const { getTotalItem } = cargar('mixins/model_functions.js', {
	moment,
	'@/common-vue/mixins/dates': {},
	'@/offline/db': {},
}).default.methods

/** Ejecuta el botón y el PUT reales, con el orden de mixins que oculta el método de cuotas por renglón. */
function setup({ original_omit, omit, payment_id, mode_enabled = true, price_enabled = true, multiple_prices = false }) {
	const owner = { recargos_en_precios_personalizados: price_enabled }
	const original_sale = { id: 91, client_id: 21, omitir_en_cuenta_corriente: original_omit, moneda_id: 1 }
	const item = { id: 15, is_article: true, amount: 1, price_vender_personalizado: 1000 }
	if (multiple_prices) {
		item.varios_precios = [{ price_vender: 1000, amount: 1, es_precio_personalizado: true }]
	}
	const state = {
		items: [item],
		client: { id: 21 },
		omitir_en_cuenta_corriente: omit,
		moneda_id: 1,
		discounts_id: [],
		surchages_id: [],
		cuota_recargo: 10,
		current_acount_payment_method_id: payment_id,
		selected_payment_methods: [],
		pending_attachments: [],
		previus_sales: { previus_sale: original_sale },
	}
	const errors = []
	const requests = []
	const property_by_mutation = {
		'vender/setItems': 'items',
		'vender/setTotal': 'total',
		'vender/setSubTotal': 'sub_total',
		'vender/set_total_description': 'total_description',
	}
	const store = {
		state: {
			vender: state,
			discount: { models: [] },
			surchage: { models: [] },
			current_acount_payment_method: { models: [{ id: 5, type: { slug: 'tarjeta_de_credito' } }] },
			current_acount_payment_method_discount: { models: [] },
		},
		getters: {
			'vender/cuenta_corriente_habilitada_como_medio': mode_enabled,
			'vender/previus_sales/editando_venta_previa': true,
		},
		commit(mutation, value) {
			const property = property_by_mutation[mutation]
			if (property) state[property] = value
		},
		dispatch(action, body) {
			requests.push({ action, body })
			return new Promise(() => {})
		},
	}
	const vm = new Vue({
		mixins: [general, payment_rules, totals],
		computed: {
			owner: () => owner,
			loader: () => false,
			guardar_como_presupuesto: () => false,
			editando_venta_previa: () => true,
			items: () => state.items,
			client: () => state.client,
			omitir_en_cuenta_corriente: () => state.omitir_en_cuenta_corriente,
			total: () => state.total,
			sub_total: () => state.sub_total,
		},
		methods: {
			...save_button.methods,
			checkear_metodos_de_pago_en_previus_sale: previous.methods.checkear_metodos_de_pago_en_previus_sale,
			updateSale: previous.methods.updateSale,
			check_articulo_pendiente_de_agregar: () => true,
			check_price_type: () => true,
			check_valor_dolar_de_la_venta: () => true,
			cambio_de_cuenta_confirmar_y_guardar: save => save(),
			getTotalItem,
			get_discounts: () => [],
			get_surchages: () => [],
			hasExtencion: () => false,
			price: String,
			porcentaje_es: String,
		},
	})
	vm.$store = store
	vm.$toast = { error: message => errors.push(message) }

	return { vm, requests, errors }
}

test('Guardar permite pasar a cuenta corriente una venta que estaba cobrada', () => {
	const { vm, requests, errors } = setup({ original_omit: 1, omit: 0, payment_id: 0 })
	vm.saveSale()
	assert.deepEqual(errors, [])
	assert.equal(requests.length, 1)
	assert.equal(requests[0].action, 'vender/previus_sales/updateSale')
	assert.equal(requests[0].body.omitir_en_cuenta_corriente, 0)
	assert.equal(requests[0].body.current_acount_payment_method_id, 0)
})

test('Guardar pide medio de pago si se pasa de cuenta corriente a contado', () => {
	const { vm, requests, errors } = setup({ original_omit: 0, omit: 1, payment_id: 0 })
	vm.saveSale()
	assert.deepEqual(errors, ['Seleccione un método de pago'])
	assert.deepEqual(requests, [])
})

test('sin la preferencia de cuenta corriente conserva la validación histórica de la edición', () => {
	const { vm, requests, errors } = setup({ original_omit: 1, omit: 0, payment_id: 0, mode_enabled: false })
	vm.saveSale()
	assert.deepEqual(errors, ['Seleccione un método de pago'])
	assert.deepEqual(requests, [])
})

test('Guardar aplica las cuotas al unitario personalizado y envía 1.100 con los mixins reales', () => {
	const { vm, requests, errors } = setup({ original_omit: 1, omit: 1, payment_id: 5 })
	vm.saveSale()
	assert.deepEqual(errors, [])
	assert.equal(requests.length, 1)
	assert.equal(requests[0].body.items[0].price_vender, 1100)
	assert.equal(requests[0].body.total, 1100)
})

test('Guardar conserva el precio personalizado sin cuotas con la preferencia apagada', () => {
	const { vm, requests } = setup({ original_omit: 1, omit: 1, payment_id: 5, price_enabled: false })
	vm.saveSale()
	assert.equal(requests[0].body.items[0].price_vender, 1000)
	assert.equal(requests[0].body.total, 1000)
})

test('Guardar aplica las cuotas también al precio escrito de una subfila', () => {
	const { vm, requests } = setup({ original_omit: 1, omit: 1, payment_id: 5, multiple_prices: true })
	vm.saveSale()
	assert.equal(requests[0].body.items[0].varios_precios[0].price_vender_con_recargos, 1100)
	assert.equal(requests[0].body.total, 1100)
})
