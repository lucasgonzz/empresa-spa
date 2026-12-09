// Misión soporte-t221-m59, ronda 2 (hallazgo de la revisión independiente): un importe escrito a mano
// en Personalizado del artículo Varios SIN Enter, y después un ticket de balanza del mismo artículo.
// ArticleBarCode::agregar_ticket_de_importe confirma ese importe como fila, y tiene que hacerlo igual
// que el Enter de ArticlesTable: con la marca `es_precio_personalizado`, para que reciba el descuento
// del medio de pago. El importe del ticket de balanza NO lleva la marca.
//
// Ejecuta el método REAL de ArticleBarCode.vue (cargado con imports pesados reemplazados) sobre el
// cálculo real de Vender; mismo harness que vender-descuento-pago-en-personalizado.test.cjs.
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
const varios_precios = cargar('mixins/vender/varios_precios.js').default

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

// Componente real de la barra de código: sólo se reemplazan los imports que arrastran red o DOM.
const barra = cargar('components/vender/components/remito/header-form/ArticleBarCode.vue', {
	'@/mixins/vender/index': {},
	'@/mixins/vender/guardar_venta/index': {},
	'@/mixins/sonido_error': {},
	'@/mixins/vender_set_total': totals,
	'@/mixins/vender/varios_precios': { default: varios_precios, tiene_varios_precios: cargar('mixins/vender/varios_precios.js').tiene_varios_precios },
	'@/components/vender/layout/foco': { enfocar_primera_entrada_de_articulos() {} },
	'@/utils/variantes_en_cache': {},
	'@/utils/balanzas': cargar('utils/balanzas.js', { '@/offline/db': {} }),
	'@/offline/db': {},
	'@/utils/codigo_de_barras': {},
	'@/utils/sku_en_cache': {},
}).default

const EFECTIVO = 3
const VARIOS_ID = 77
const catalog = [{ id: EFECTIVO, name: 'Efectivo' }]
const reglas = [{ current_acount_payment_method_id: EFECTIVO, discount_percentage: 5, current_acount_payment_method: catalog[0] }]

/** Arma la venta con Varios (3000 escrito en Personalizado sin Enter) y devuelve el contexto. */
function escenario({ activa }) {
	const owner = {
		recargos_en_precios_personalizados: false,
		custom_price_payment_discount_article_id: activa ? VARIOS_ID : null,
	}
	const linea = {
		id: VARIOS_ID, name: 'Varios', is_article: true, amount: 1, final_price: 0,
		varios_precios: [], price_vender_personalizado: 3000,
	}
	const store = new Vuex.Store({
		state: {
			auth: { owner, user: owner },
			address: { models: [] },
			current_acount_payment_method: { models: catalog },
			current_acount_payment_method_discount: { models: reglas },
			discount: { models: [] },
			surchage: { models: [] },
		},
		modules: {
			vender: {
				...vendedor,
				state: { ...structuredClone(vendedor.state), items: [linea], current_acount_payment_method_id: EFECTIVO },
				modules: {
					...vendedor.modules,
					previus_sales: { ...vendedor.modules.previus_sales, state: () => ({ previus_sale: null }) },
				},
			},
		},
	})
	const vm = new Vue({
		store,
		mixins: [general, totals, varios_precios],
		computed: {
			owner: () => owner,
			items: () => store.state.vender.items,
			current_acount_payment_method_id: () => store.state.vender.current_acount_payment_method_id,
		},
		methods: {
			price: String,
			porcentaje_es: String,
			hasExtencion: () => false,
			limpiar_item() {},
			getTotalItem: model_functions.methods.getTotalItem,
			aplicar_monto_descuento: payment_rules.methods.aplicar_monto_descuento,
			get_payment_method_discount: payment_rules.methods.get_payment_method_discount,
			aplicar_cuotas: payment_rules.methods.aplicar_cuotas,
			linea_para_otro_precio: barra.methods.linea_para_otro_precio,
			agregar_ticket_de_importe: barra.methods.agregar_ticket_de_importe,
		},
	})
	return { store, vm, linea }
}

test('opción activa: 3000 sin Enter + ticket de $350 = 2850 + 350 (total 3200)', () => {
	const { store, vm, linea } = escenario({ activa: true })
	vm.setTotal()
	assert.equal(linea.price_vender, 2850, 'CA9: lo escrito sin Enter ya muestra el descuento')

	vm.agregar_ticket_de_importe({ id: VARIOS_ID }, 350)
	vm.setTotal()

	assert.equal(store.state.vender.total, 3200, 'la fila escrita conserva el descuento (no 3350)')
	assert.equal(linea.varios_precios.length, 2)
	// La fila del ticket va adelante y NO lleva la marca; la escrita sí.
	assert.equal(linea.varios_precios[0].price_vender, 350)
	assert.ok(!linea.varios_precios[0].es_precio_personalizado)
	assert.equal(linea.varios_precios[1].price_vender, 3000)
	assert.equal(linea.varios_precios[1].es_precio_personalizado, true)
	vm.$destroy()
})

test('opción apagada: el mismo escenario suma 3000 + 350 = 3350 (sin cambios)', () => {
	const { store, vm } = escenario({ activa: false })
	vm.setTotal()
	vm.agregar_ticket_de_importe({ id: VARIOS_ID }, 350)
	vm.setTotal()
	assert.equal(store.state.vender.total, 3350)
	vm.$destroy()
})
