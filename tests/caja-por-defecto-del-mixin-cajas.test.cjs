// Misión punto-venta-por-qr: set_caja_por_defecto() de mixins/vender/cajas.js tiene que commitear el ID de
// la caja. «Cobrar con QR» mezcla además mixins/caja_por_defecto, cuyo get_caja_por_defecto devuelve el
// OBJETO caja; el resto de los consumidores usa el global de mixins/generals.js, que devuelve el id.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const cajas_mixin = cargar('mixins/vender/cajas.js').default
const caja_por_defecto_mixin = cargar('mixins/caja_por_defecto.js').default

const SUCURSAL = 1
const METODO = 6

/**
 * `this` falso de «Cobrar con QR»: los dos mixins reales y un store con las cajas y la configuración.
 *
 * @param {object} datos {cajas, por_defecto: ids de caja configurados, moneda_id, multiempresa}.
 * @returns {{vm: object, commits: Array}}
 */
function armar(datos) {
	const commits = []
	const vm = Object.assign({}, caja_por_defecto_mixin.methods, cajas_mixin.methods, {
		$store: {
			state: {
				vender: { current_acount_payment_method_id: METODO, moneda_id: datos.moneda_id || 1, budget: null },
				caja: { models: datos.cajas },
				address: { models: [{ id: SUCURSAL, business_unit_id: 1 }] },
				default_payment_method_caja: {
					models: datos.por_defecto.map(caja_id => ({ current_acount_payment_method_id: METODO, address_id: SUCURSAL, caja_id: caja_id })),
				},
			},
			getters: {},
			commit(nombre, valor) {
				commits.push([nombre, valor])
			},
		},
		$cookies: { get: () => SUCURSAL },
		owner: {},
		user: { id: 500 },
		hasExtencion: () => !!datos.multiempresa,
	})
	return { vm, commits }
}

/** Una caja abierta. */
function caja(id, extra) {
	return Object.assign({ id: id, name: 'Caja ' + id, abierta: 1, moneda_id: 1, employee_id: null, address_id: SUCURSAL, business_unit_id: null }, extra || {})
}

test('con una caja por defecto se commitea su id numérico y no el objeto', () => {
	const { vm, commits } = armar({ cajas: [caja(1)], por_defecto: [1] })
	vm.set_caja_por_defecto()
	assert.deepEqual(commits, [['vender/set_caja_id', 1]])
})

test('con el get_caja_por_defecto global, que ya devuelve el id, se sigue commiteando el id', () => {
	const { vm, commits } = armar({ cajas: [caja(1)], por_defecto: [1] })
	vm.get_caja_por_defecto = () => 1
	vm.set_caja_por_defecto()
	assert.deepEqual(commits, [['vender/set_caja_id', 1]])
})

test('sin caja por defecto no se commitea nada', () => {
	const { vm, commits } = armar({ cajas: [caja(1)], por_defecto: [] })
	vm.set_caja_por_defecto()
	assert.deepEqual(commits, [])
})

test('multiempresa: la caja visible en la unidad se elige y la de otra unidad no', () => {
	const visible = armar({ cajas: [caja(1, { business_unit_id: 1 })], por_defecto: [1], multiempresa: true })
	visible.vm.set_caja_por_defecto()
	assert.deepEqual(visible.commits, [['vender/set_caja_id', 1]])

	const oculta = armar({ cajas: [caja(1, { business_unit_id: 2, address_id: null })], por_defecto: [1], multiempresa: true })
	oculta.vm.set_caja_por_defecto()
	assert.deepEqual(oculta.commits, [])
})

test('con dos cajas por defecto de distinta moneda se elige la de la moneda de la venta, como Caja.vue', () => {
	const { vm, commits } = armar({ cajas: [caja(2, { moneda_id: 2 }), caja(1)], por_defecto: [2, 1] })
	vm.set_caja_por_defecto()
	assert.deepEqual(commits, [['vender/set_caja_id', 1]])
})
