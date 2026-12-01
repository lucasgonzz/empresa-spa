// Ajustes en subfilas escritas con Enter desde el campo Personalizado de Vender.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const price_methods = cargar('mixins/generals.js', {
	moment: require('moment'), '@/runtime_config': { env: () => '' },
}).default.methods
const payment_methods = cargar('mixins/vender/select_payment_methods.js').default.methods
const { set_varios_precios_con_recargos } = cargar('mixins/vender/set_items_prices.js').default.methods
const { ajustes_directos_por_precio_personalizado } = cargar('utils/descuentos_en_precios.js')

/** Mantiene reales el cálculo de subfilas, los factores de venta, el medio de pago y las cuotas. */
function setup(rows, { enabled = true, payment_percent = 0, cuota_recargo = 0, discount = null, surcharge = null } = {}) {
	const owner = { recargos_en_precios_personalizados: enabled }
	const item = { is_article: true, varios_precios: rows }
	const vender = { items: [item], aplicar_recargos_directo_a_items: 0, aplicar_descuentos_directo_a_items: 0, discounts_id: discount ? [1] : [] }
	const vm = {
		...price_methods,
		...payment_methods,
		set_varios_precios_con_recargos,
		owner,
		current_acount_payment_method_id: 5,
		current_acount_payment_method_discounts: [{ current_acount_payment_method_id: 5, discount_percentage: payment_percent }],
		cuota_recargo,
		es_credito: () => true,
		surcahges_models_vender: surcharge ? [{ id: 2, percentage: surcharge }] : [],
		$store: { state: { vender, discount: { models: discount ? [{ id: 1, percentage: discount }] : [] } } },
		get ajustes_directos_por_precio_personalizado() {
			return ajustes_directos_por_precio_personalizado(vender, owner)
		},
	}
	vm.ajustar_precio_segun_iva_aplicado = (_item, price) => price
	return { item, calculate: () => vm.set_varios_precios_con_recargos(item) }
}

test('un precio ingresado con Enter recibe medio y cuotas una vez sin pisar la base ingresada', () => {
	const row = { es_precio_personalizado: true, price_vender: 1000, amount: '' }
	const { item, calculate } = setup([row], { payment_percent: -10, cuota_recargo: 10 })

	for (let pass = 0; pass < 2; pass++) {
		calculate()
		assert.equal(row.price_vender, 1000)
		assert.equal(row.price_vender_con_recargos, 1210)
		assert.equal(item.calculated_price_vender, 1210)
	}
})

test('el descuento y el recargo generales en subfilas personalizadas preparan las bases del comprobante', () => {
	const row = { es_precio_personalizado: true, price_vender: 1000, amount: 2 }
	const { item, calculate } = setup([row], { discount: 10, surcharge: 20 })

	calculate()
	assert.equal(row.price_vender_sin_descuentos, 1000)
	assert.equal(row.price_vender_sin_recargos, 900)
	assert.equal(row.price_vender_con_recargos, 1080)
	assert.equal(item.calculated_price_vender, 2160)
})

test('una subfila persistida y un importe de balanza conservan sus precios junto a una nueva subfila manual', () => {
	const saved = { desde_comprobante_guardado: true, price_vender: 1100, amount: 1 }
	const weighed = { price_vender: 350, amount: 1 }
	const manual = { es_precio_personalizado: true, price_vender: 500, amount: 1 }
	const { item, calculate } = setup([saved, weighed, manual], { payment_percent: -10 })

	calculate()
	assert.equal(saved.price_vender_con_recargos, 1100)
	assert.equal(weighed.price_vender_con_recargos, 350)
	assert.equal(manual.price_vender_con_recargos, 550)
	assert.equal(item.calculated_price_vender, 2000)
})

test('si la preferencia está apagada, el método y las cuotas dejan el precio escrito en 1.000', () => {
	const row = { es_precio_personalizado: true, price_vender: 1000, amount: 1 }
	const { item, calculate } = setup([row], { enabled: false, payment_percent: -10, cuota_recargo: 10 })

	calculate()
	assert.equal(row.price_vender_con_recargos, 1000)
	assert.equal(item.calculated_price_vender, 1000)
})
