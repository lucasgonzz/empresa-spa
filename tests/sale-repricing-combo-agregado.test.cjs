// Misión soporte-t205-m68, ronda 2 (hallazgo MAYOR de la revisión B): después de aplicar «Recalcular precios» en
// una venta de pedido web, el combo que el vendedor vuelve a agregar (el flujo que indica la vista previa) queda
// MARCADO con `added_after_list_change: true` y el PUT lo lleva marcado, para que la API no lo bloquee.
//
// Reglas que fija este archivo:
//  - con la bandera `list_changed_in_bulk` prendida, agregar un combo (vender/addItem) lo marca;
//  - la marca viaja en los renglones del PUT de «Actualizar venta» (junto con `cambio_de_lista_de_precios`);
//  - sin la bandera (edición habitual, venta nueva) NO se marca nada, y los renglones que no son combo
//    tampoco se marcan nunca (la edición habitual queda idéntica).
// Ejecutar con: node --test tests/sale-repricing-combo-agregado.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const Vuex = require('vuex')
const moment = require('moment')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.use(Vuex)

const MARCA = 'added_after_list_change'
const runtime_config = { env: () => '' }

/** Registro de los PUT que hace el store de ventas previas. */
const llamadas = []
const axios_falso = {
	defaults: {},
	put(url, body, config) {
		llamadas.push({ url, body, config })
		return Promise.resolve({ data: { model: { id: 190, num: 7 } } })
	},
	get() {
		return Promise.reject(new Error('estos tests no leen la venta'))
	},
}

const previus_sales = cargar('store/vender/previus_sales.js', {
	axios: axios_falso,
	'@/runtime_config': runtime_config,
	'@/store/vender/previus_sales': {},
	'@/mixins/vender': {},
}).default

const model_functions = cargar('mixins/model_functions.js', {
	moment, '@/common-vue/mixins/dates': {}, '@/offline/db': {},
}).default
const payment_module_mocks = { axios: axios_falso, '@/runtime_config': runtime_config }
const vendedor = cargar('store/vender/vender.js', {
	...payment_module_mocks,
	moment,
	'@/utils/fecha_automatica_de_venta': cargar('utils/fecha_automatica_de_venta.js', { moment }),
	'@/utils/guardia_cotizaciones_articulos': { instalar_guardia_cotizaciones() {} },
	'@/store/vender/previus_sales': previus_sales,
	'@/store/vender/current_acount_payment_methods': cargar('store/vender/current_acount_payment_methods.js', payment_module_mocks).default,
	'@/store/vender/current_acount_payment_methods_with_discounts': cargar('store/vender/current_acount_payment_methods_with_discounts.js', payment_module_mocks).default,
	'@/mixins/model_functions': model_functions,
}).default

/** Store real de Vender con el módulo real de ventas previas, y la bandera en el valor dado. */
function armar_store(bandera) {
	const store = new Vuex.Store({
		modules: {
			vender: {
				...vendedor,
				state: structuredClone(vendedor.state),
			},
		},
	})
	store.commit('vender/previus_sales/set_list_changed_in_bulk', bandera)
	return store
}

/** Un combo como lo arma Vender para agregarlo al remito. */
function combo() {
	return { id: 30, name: 'Combo', is_combo: true, article_variant_id: 0, final_price: 100, amount: 1 }
}

test('con la bandera de cambio de lista prendida, agregar un combo lo marca', () => {
	const store = armar_store(true)
	store.commit('vender/addItem', combo())
	assert.equal(store.state.vender.items.length, 1)
	assert.equal(store.state.vender.items[0][MARCA], true)
})

test('con la bandera prendida un renglón que no es combo NO se marca', () => {
	const store = armar_store(true)
	store.commit('vender/addItem', { id: 1, name: 'Artículo', is_article: true, amount: 1, final_price: 10 })
	assert.equal(Object.prototype.hasOwnProperty.call(store.state.vender.items[0], MARCA), false)
})

test('sin la bandera el combo no se marca (edición habitual y venta nueva idénticas)', () => {
	const store = armar_store(false)
	store.commit('vender/addItem', combo())
	assert.equal(Object.prototype.hasOwnProperty.call(store.state.vender.items[0], MARCA), false)
})

test('el PUT de Actualizar venta lleva el combo marcado junto con la clave del cambio de lista', () => {
	llamadas.length = 0
	const store = armar_store(true)
	store.commit('vender/addItem', combo())
	const state = { ...previus_sales.state, previus_sale: { id: 190, order_id: 9 }, list_changed_in_bulk: true }
	const rootState = { vender: { items: store.state.vender.items, client: null, total: 100, price_type: null, sale_log: [], ultima_venta_sesion: null } }
	const info = { items: store.state.vender.items, total: 100, sub_total: 100, client_id: 5, moneda_id: 1 }
	return previus_sales.actions.updateSale({ commit() {}, state, rootState }, info).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].body.cambio_de_lista_de_precios, true)
		assert.equal(llamadas[0].body.items[0][MARCA], true, 'el combo viaja marcado')
	})
})
