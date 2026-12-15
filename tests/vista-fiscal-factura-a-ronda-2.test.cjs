// Ronda 2 de la misión soporte-t205-m75 (ticket #205), lado SPA: correcciones de la REVISION-1.
//
//  R2-1  el borrador fiscal manda `descuento_puntos` con el mismo valor que el POST real de la venta
//        (store/vender/vender.js), porque la API valida el canje con PuntosCanjeHelper::validar_venta_nueva,
//        que compara contra `descuento_puntos` (ausente = 0 => error falso).
//  R2-2  cambiar el canje (puntos o descuento_puntos) cambia la firma y por lo tanto dispara un recálculo.
//  R2-3  la consulta a /api/sale-fiscal-preview va con `skip_global_error_event: true` en la config de axios,
//        para que un 403/422/corte de red no dispare el aviso global (el componente muestra su propio estado).
//
// No modifica los tests de aceptación (c6ee70c5): tiene su propio armado mínimo del componente.
// Ejecutar con: node --test tests/vista-fiscal-factura-a-ronda-2.test.cjs
const { test, mock } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_COMPONENTE = 'components/vender/components/stage-2/ResumenFiscalFacturaA.vue'
const RUTA_UTIL = 'utils/vista_fiscal_factura_a.js'
const DEBOUNCE_MS = 400

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.ignoredElements = [/^b-/]
Vue.config.warnHandler = function() {}

// Mixin global equivalente al de common-vue/mixins/generals.js (modelos elegidos).
Vue.mixin({
	methods: {
		can() { return true },
		get_models_by_id() { return [] },
	},
})

/** Espera microtasks pendientes y el nextTick de Vue. */
function liberar() {
	return new Promise(resolver => setImmediate(resolver)).then(() => Vue.nextTick())
}

/** Avanza el reloj falso (debounce) después de dejar correr los watchers. */
function avanzar(ms) {
	return liberar().then(() => {
		mock.timers.tick(ms)
		return liberar()
	})
}

/** State mínimo de Vender con canje de puntos. */
function state_con_canje(puntos, descuento_puntos) {
	return {
		items: [{ id: 10, name: 'Martillo', is_article: true, amount: 1, price_vender: 1210, iva: { percentage: '21' } }],
		client: { id: 45 },
		afip_information_id: 3, afip_tipo_comprobante_id: 1,
		discounts_in_services: 1, surchages_in_services: 1,
		descuento: 0, moneda_id: 1, valor_dolar: null, total: 1000,
		forzar_total_monto: null, to_check: 0,
		puntos_canjeados: puntos, descuento_puntos: descuento_puntos,
	}
}

const GETTERS = { recargos_en_precios_efectivos: 0, descuentos_en_precios_efectivos: false }

test('R2-1 el borrador fiscal manda descuento_puntos igual al del state (el del POST de la venta)', () => {
	const util = cargar(RUTA_UTIL)
	const borrador = util.armar_borrador_fiscal(state_con_canje(100, 250), GETTERS, [], [])
	assert.equal(borrador.puntos_canjeados, 100)
	assert.ok('descuento_puntos' in borrador, 'el borrador debe incluir descuento_puntos')
	assert.equal(borrador.descuento_puntos, 250)
})

test('R2-1 sin canje, descuento_puntos viaja con el valor del state (null), como el POST de la venta', () => {
	const util = cargar(RUTA_UTIL)
	const borrador = util.armar_borrador_fiscal(state_con_canje(null, null), GETTERS, [], [])
	assert.ok('descuento_puntos' in borrador)
	assert.equal(borrador.descuento_puntos, null)
})

test('R2-2 cambiar descuento_puntos o puntos_canjeados cambia la firma del borrador', () => {
	const util = cargar(RUTA_UTIL)
	const firma = function(puntos, descuento) {
		return util.firma_del_borrador(util.armar_borrador_fiscal(state_con_canje(puntos, descuento), GETTERS, [], []))
	}
	assert.equal(firma(100, 250), firma(100, 250))
	assert.notEqual(firma(100, 250), firma(100, 300), 'otro descuento_puntos debe cambiar la firma')
	assert.notEqual(firma(100, 250), firma(120, 250), 'otros puntos deben cambiar la firma')
})

/** Monta el componente real con axios falso que guarda url, payload y config de cada post. */
function montar() {
	const consultas = []
	const axios_modulo = {
		__esModule: true,
		default: {
			post(url, payload, config) {
				consultas.push({ url: url, payload: JSON.parse(JSON.stringify(payload)), config: config })
				return new Promise(function() {})
			},
		},
	}
	const estado = Vue.observable({
		vender: Object.assign(state_con_canje(100, 250), { discounts_id: [], surchages_id: [] }),
		discount: { models: [] }, surchage: { models: [] }, auth: { user: { id: 1 } },
	})
	const getters = {}
	Object.defineProperty(getters, 'vender/previus_sales/editando_venta_previa', { enumerable: true, get() { return false } })
	Object.defineProperty(getters, 'vender/recargos_en_precios_efectivos', { enumerable: true, get() { return 0 } })
	Object.defineProperty(getters, 'vender/descuentos_en_precios_efectivos', { enumerable: true, get() { return false } })
	const store_falso = { state: estado, getters: getters, commit() {}, dispatch() { return Promise.resolve() } }
	const componente = cargar(RUTA_COMPONENTE, { axios: axios_modulo }).default
	const vm = new (Vue.extend(componente))({
		beforeCreate() { this.$store = store_falso },
		computed: { owner() { return { vender_factura_a_iva_summary: 1 } } },
	})
	vm.$mount()
	return { vm: vm, consultas: consultas, estado: estado }
}

test('R2-3 la consulta lleva descuento_puntos y skip_global_error_event; cambiar el canje dispara otra consulta', () => {
	mock.timers.reset()
	mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 })
	const entorno = montar()
	return avanzar(DEBOUNCE_MS).then(() => {
		assert.equal(entorno.consultas.length, 1)
		const consulta = entorno.consultas[0]
		assert.equal(consulta.url, '/api/sale-fiscal-preview')
		assert.equal(consulta.payload.descuento_puntos, 250)
		assert.ok(consulta.config && consulta.config.skip_global_error_event === true,
			'el post debe llevar { skip_global_error_event: true } en la config')
		// Cambia sólo el descuento de puntos: debe recalcular.
		entorno.estado.vender.descuento_puntos = 300
		return avanzar(DEBOUNCE_MS)
	}).then(() => {
		assert.equal(entorno.consultas.length, 2, 'el cambio de descuento_puntos dispara un recálculo')
		assert.equal(entorno.consultas[1].payload.descuento_puntos, 300)
		entorno.vm.$destroy()
		mock.timers.reset()
	}, error => {
		entorno.vm.$destroy()
		mock.timers.reset()
		throw error
	})
})
