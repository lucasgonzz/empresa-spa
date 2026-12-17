// Aceptación de la misión soporte-t205-m68 (ticket #205, Doblep Herrajes), lado SPA, parte del PAYLOAD (CA14):
// el PUT habitual de «Actualizar venta» (store/vender/previus_sales.js::updateSale) declara el cambio de lista
// en bloque con UNA clave nueva y opcional, `cambio_de_lista_de_precios: true`, y SÓLO cuando el vendedor
// aplicó «Recalcular precios» en esa edición. Sin la acción la clave NO existe, y el servidor se comporta
// exactamente como hoy (contrato API: PLAN §2.5 B).
//
// Carga el store REAL con un `axios` falso que registra el cuerpo del PUT, sin red ni navegador. Ejecutar con:
//   node --test tests/sale-repricing-payload.test.cjs
//
// Estado esperado ANTES de implementar:
//  - ROJO: la bandera `list_changed_in_bulk` (estado, mutación `set_list_changed_in_bulk` y reinicio en
//    setPreviusSale) y la clave del PUT con la bandera prendida.
//  - VERDE, GUARDIAS: con la bandera apagada la clave no existe, las claves de hoy siguen, y el PUT conserva su
//    configuración (`skip_global_error_event`) y los renglones tal cual.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Clave nueva del contrato.
const CLAVE_NUEVA = 'cambio_de_lista_de_precios'

// Claves del cuerpo del PUT que existen hoy en updateSale(): ninguna puede desaparecer ni cambiar de nombre.
const CLAVES_DE_HOY = [
	'selected_payment_methods', 'client_id', 'items', 'discounts', 'surchages', 'save_nota_credito',
	'returned_items', 'nota_credito_description', 'discounts_in_services', 'surchages_in_services',
	'current_acount_payment_method_id', 'afip_information_id', 'sale_type_id', 'address_id', 'employee_id',
	'to_check', 'checked', 'confirmed', 'observations', 'numero_orden_de_compra', 'omitir_en_cuenta_corriente',
	'sub_total', 'total', 'forzar_total_monto', 'price_type_id', 'seller_id', 'fecha_entrega', 'created_at',
	'moneda_id', 'valor_dolar', 'observations_ocultas', 'aplicar_recargos_directo_a_items',
	'aplicar_descuentos_directo_a_items', 'sale_status_id', 'discount_stock', 'iva_aplicado',
	'iva_en_articulos_sin_iva', 'price_description', 'send_mail', 'dias_alerta_venta_no_cobrada_personalizado',
	'puntos_canjeados', 'descuento_puntos', 'log',
]

/**
 * Carga el store real de ventas previas con un axios falso. `put` registra {url, body, config} y contesta la venta
 * guardada; `get` no se usa en estos tests.
 *
 * @returns {{modulo: Object, llamadas: Object[]}}
 */
function cargar_store() {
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
	const modulo = cargar('store/vender/previus_sales.js', {
		axios: axios_falso,
		'@/runtime_config': { env: () => '' },
		// El store se importa a sí mismo y al mixin de vender sólo por herencia vieja: no se usan en updateSale.
		'@/store/vender/previus_sales': {},
		'@/mixins/vender': {},
	}).default
	return { modulo, llamadas }
}

/**
 * Corre updateSale() con el estado dado y devuelve el cuerpo del PUT que mandó.
 *
 * @param {Object} modulo Store de ventas previas.
 * @param {Object} estado_extra Claves a pisar del estado (por ejemplo la bandera).
 * @param {Object[]} llamadas Registro de PUT del axios falso.
 * @returns {Promise<{body: Object, config: Object, commits: Array}>}
 */
function actualizar_venta(modulo, estado_extra, llamadas) {
	const commits = []
	const state = { ...modulo.state, previus_sale: { id: 190, order_id: 9 }, ...estado_extra }
	const rootState = {
		vender: {
			items: [{ id: 1 }], client: null, total: 3300, price_type: { id: 2, name: 'Mayorista' }, sale_log: [], ultima_venta_sesion: null,
		},
	}
	const info = { items: [{ id: 1, price_vender: 800, amount: 2 }], total: 2640, sub_total: 2640, client_id: 5, moneda_id: 1 }
	return modulo.actions.updateSale({ commit: (...argumentos) => commits.push(argumentos), state, rootState }, info)
		.then(() => {
			assert.equal(llamadas.length, 1, 'un solo PUT')
			assert.equal(llamadas[0].url, '/api/sale/190')
			return { body: llamadas[0].body, config: llamadas[0].config, commits, info }
		})
}

// ---------------------------------------------------------------- CA14

test('CA14 con la bandera prendida el PUT declara el cambio de lista y manda la lista del store', () => {
	const { modulo, llamadas } = cargar_store()
	return actualizar_venta(modulo, { list_changed_in_bulk: true }, llamadas).then(({ body }) => {
		assert.equal(body[CLAVE_NUEVA], true, 'cambio_de_lista_de_precios: true')
		assert.equal(body.price_type_id, 2, 'y el price_type_id del store (la lista elegida)')
	})
})

test('CA14 con la bandera apagada la clave no existe en el PUT (guardia)', () => {
	const { modulo, llamadas } = cargar_store()
	return actualizar_venta(modulo, { list_changed_in_bulk: false }, llamadas).then(({ body }) => {
		assert.equal(Object.prototype.hasOwnProperty.call(body, CLAVE_NUEVA), false, 'la clave no se manda ni como false ni como null')
		assert.equal(CLAVE_NUEVA in body, false)
		assert.equal(body.price_type_id, 2)
	})
})

test('CA14 sin la bandera en el estado (SPA sin la acción) tampoco hay clave (guardia)', () => {
	const { modulo, llamadas } = cargar_store()
	return actualizar_venta(modulo, {}, llamadas).then(({ body }) => {
		assert.equal(Object.prototype.hasOwnProperty.call(body, CLAVE_NUEVA), false)
	})
})

test('CA14 las demás claves del PUT son las mismas que hoy, con y sin la bandera', () => {
	const sin_bandera = cargar_store()
	const con_bandera = cargar_store()
	return Promise.all([
		actualizar_venta(sin_bandera.modulo, { list_changed_in_bulk: false }, sin_bandera.llamadas),
		actualizar_venta(con_bandera.modulo, { list_changed_in_bulk: true }, con_bandera.llamadas),
	]).then(([sin, con]) => {
		const claves_sin = Object.keys(sin.body)
		const claves_con = Object.keys(con.body)

		// Ninguna clave de hoy desaparece, con o sin la bandera.
		CLAVES_DE_HOY.forEach(clave => {
			assert.ok(claves_sin.includes(clave), 'sin la bandera sigue la clave ' + clave)
			assert.ok(claves_con.includes(clave), 'con la bandera sigue la clave ' + clave)
		})

		// La única diferencia entre las dos es la clave nueva.
		assert.deepEqual(claves_con.filter(clave => !claves_sin.includes(clave)), [CLAVE_NUEVA], 'con la bandera se suma sólo la clave nueva')
		assert.deepEqual(claves_sin.filter(clave => !claves_con.includes(clave)), [], 'ninguna clave se pierde con la bandera')

		// Los renglones viajan tal cual los armó Vender, y el PUT conserva su configuración.
		assert.equal(con.body.items, con.info.items, 'los items viajan sin transformar')
		assert.equal(sin.body.items, sin.info.items)
		assert.equal(con.body.total, 2640)
		assert.equal(con.config.skip_global_error_event, true, 'el rechazo lo sigue mostrando updateSale, no el aviso global')
	})
})

test('CA14 la bandera tiene su estado, su mutación y se reinicia al abrir otra venta', () => {
	const { modulo } = cargar_store()

	// Arranca apagada.
	assert.equal(modulo.state.list_changed_in_bulk, false, 'estado inicial: false')

	// La mutación la prende y la apaga.
	assert.equal(typeof modulo.mutations.set_list_changed_in_bulk, 'function', 'existe la mutación set_list_changed_in_bulk')
	const state = { ...modulo.state, previus_sale: { id: 190 } }
	modulo.mutations.set_list_changed_in_bulk(state, true)
	assert.equal(state.list_changed_in_bulk, true)

	// setPreviusSale(...) (abrir otra venta, o limpiar VENDER con {}) vuelve la bandera a false.
	modulo.mutations.setPreviusSale(state, { id: 191, order_id: 10 })
	assert.equal(state.list_changed_in_bulk, false, 'abrir otra venta apaga la bandera')

	modulo.mutations.set_list_changed_in_bulk(state, true)
	modulo.mutations.setPreviusSale(state, {})
	assert.equal(state.list_changed_in_bulk, false, 'limpiar VENDER apaga la bandera')
})
