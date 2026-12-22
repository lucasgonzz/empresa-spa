// Misión soporte-t249-m81 (ticket 249 de Trama): las cajas que se ofrecen al cargar un GASTO, completar una
// tarea de la Agenda con gasto o hacer una TRANSFERENCIA entre cajas tienen que seguir la regla de TESORERÍA
// («Quiénes la ven en Tesorería», src/utils/visibilidad_de_caja.js::ve_en_tesoreria) y no la de Vender
// («Quiénes la usan en Vender»), que es la que usaba el selector de pagos. Vender y los cobros conservan la
// suya: sin la opción nueva el resultado es el de siempre.
//
// Cubre CA13 del PLAN.md (4 casos):
//   1. cajas_para_el_selector con { regla: 'tesoreria' } deja afuera las cajas que el empleado no ve en Tesorería.
//   2. sin `regla` (o con 'vender') el resultado no cambia: el banco compartido de Vender sigue apareciendo.
//   3. get_cajas_de_tesoreria_options() del mixin generals: empleada sin B ni banco compartido; dueño con todas las abiertas.
//   4. el modelo movimiento_entre_caja.js apunta a get_cajas_de_tesoreria_options en origen y destino.
//
// Ejecutar con: node --test tests/tesoreria-en-gastos-y-transferencias.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const { cajas_para_el_selector } = cargar('utils/sucursales_de_caja.js')
const generals = cargar('mixins/generals.js', { moment: () => ({}) }).default
const modelo_movimiento_entre_caja = cargar('models/movimiento_entre_caja.js').default

const SUC_A = 11
const SUC_B = 22

// Empleados sin administración (misma forma que usa tests/visibilidad-de-caja.test.cjs).
const brisa = { id: 1, name: 'Brisa', owner_id: 99, address_id: SUC_A, admin_access: 0, permissions: [{ slug: 'caja.index' }] }
const beto = { id: 2, name: 'Beto', owner_id: 99, address_id: SUC_B, admin_access: 0, permissions: [{ slug: 'caja.index' }] }
const admin = { id: 4, name: 'Admin', owner_id: 99, address_id: SUC_A, admin_access: 1, permissions: [] }
const duenio = { id: 99, name: 'Dueño', owner_id: null, address_id: null, admin_access: 0, permissions: [] }

// Escenario del plan §6: todas abiertas.
const caja_a = { id: 100, name: 'Caja A', abierta: 1, moneda_id: null, address_id: SUC_A, treasury_users: [{ id: brisa.id }], users: [] }
const caja_a2 = { id: 110, name: 'Caja A2', abierta: 1, moneda_id: null, address_id: SUC_A, treasury_users: [{ id: brisa.id }], users: [] }
const caja_b = { id: 200, name: 'Caja B', abierta: 1, moneda_id: null, address_id: SUC_B, treasury_users: [{ id: beto.id }], users: [] }
// Brisa lo USA en Vender pero NO lo ve en Tesorería (sólo el administrador).
const banco_compartido = { id: 300, name: 'Banco compartido', abierta: 1, moneda_id: null, address_id: null, treasury_users: [{ id: admin.id }], users: [{ id: brisa.id }, { id: beto.id }] }
const banco_visible = { id: 310, name: 'Banco visible', abierta: 1, moneda_id: null, address_id: null, treasury_users: [{ id: brisa.id }, { id: beto.id }], users: [] }
const caja_libre = { id: 400, name: 'Caja libre', abierta: 1, moneda_id: null, address_id: null, treasury_users: [], users: [] }
// Una caja cerrada nunca se ofrece, ni con la regla nueva ni con la de siempre.
const caja_cerrada = { id: 500, name: 'Caja cerrada', abierta: 0, moneda_id: null, address_id: null, treasury_users: [], users: [] }

const todas = [caja_a, caja_a2, caja_b, banco_compartido, banco_visible, caja_libre, caja_cerrada]

/**
 * Ids de un listado de cajas, ordenados (la comparación no depende del orden del store).
 *
 * @param {Array<Object>} cajas Cajas.
 * @returns {Array<Number>}
 */
function ids_de(cajas) {
	return cajas.map(caja => caja.id).sort((a, b) => a - b)
}

/**
 * Opciones del selector de cajas sin sucursal ni moneda: sólo importa la regla de visibilidad.
 *
 * @param {Object} user Usuario logueado.
 * @param {String|undefined} regla Regla pedida (undefined = no se manda la opción).
 * @returns {Array<Object>}
 */
function selector(user, regla) {
	const opciones = { address_id: null, moneda_id: null, user: user, addresses: [], multiempresa: false }
	if (regla !== undefined) {
		opciones.regla = regla
	}
	return cajas_para_el_selector(todas, opciones)
}

test('CA13-1 regla tesorería: Brisa ve A, A2, banco visible y caja libre; no B ni el banco compartido', () => {
	const ofrecidas = ids_de(selector(brisa, 'tesoreria'))
	assert.deepEqual(ofrecidas, [caja_a.id, caja_a2.id, banco_visible.id, caja_libre.id])
	assert.equal(ofrecidas.includes(caja_b.id), false, 'la Caja B es de otra sucursal y Brisa no la ve en Tesorería')
	assert.equal(ofrecidas.includes(banco_compartido.id), false, 'el banco compartido Brisa lo usa en Vender, pero no lo ve en Tesorería')

	// El administrador y el dueño ven todas las abiertas también con la regla de Tesorería.
	const todas_las_abiertas = [caja_a.id, caja_a2.id, caja_b.id, banco_compartido.id, banco_visible.id, caja_libre.id].sort((a, b) => a - b)
	assert.deepEqual(ids_de(selector(admin, 'tesoreria')), todas_las_abiertas)
	assert.deepEqual(ids_de(selector(duenio, 'tesoreria')), todas_las_abiertas)
})

test('CA13-2 sin regla (o con vender) el selector no cambia: el banco compartido de Vender sigue apareciendo', () => {
	// Hoy, para Brisa: opera_en_vender es true en todas (A, A2, B y libre no tienen lista de Vender; los bancos la incluyen).
	const como_hoy = [caja_a.id, caja_a2.id, caja_b.id, banco_compartido.id, banco_visible.id, caja_libre.id].sort((a, b) => a - b)
	assert.deepEqual(ids_de(selector(brisa)), como_hoy)
	assert.deepEqual(ids_de(selector(brisa, 'vender')), como_hoy)
	assert.equal(ids_de(selector(brisa)).includes(banco_compartido.id), true, 'Vender y cobros siguen ofreciendo el banco compartido')
})

test('CA13-3 get_cajas_de_tesoreria_options: la empleada no ve B ni el banco compartido; el dueño ve todas las abiertas', () => {
	assert.equal(typeof generals.methods.get_cajas_de_tesoreria_options, 'function', 'tiene que existir get_cajas_de_tesoreria_options en mixins/generals.js')

	/**
	 * `this` falso del mixin: sólo el store con las cajas y el usuario logueado.
	 *
	 * @param {Object} user Usuario logueado.
	 * @returns {Array<Object>} Opciones {value, text}.
	 */
	function opciones_de(user) {
		const vm = Object.assign({}, generals.methods, { $store: { state: { caja: { models: todas } } }, user: user })
		return vm.get_cajas_de_tesoreria_options()
	}

	const de_brisa = opciones_de(brisa)
	assert.equal(de_brisa[0].value, 0, 'la primera opción es el «Seleccione Caja» de siempre')
	assert.deepEqual(
		de_brisa.slice(1).map(opcion => opcion.value).sort((a, b) => a - b),
		[caja_a.id, caja_a2.id, banco_visible.id, caja_libre.id]
	)

	const del_duenio = opciones_de(duenio)
	assert.deepEqual(
		del_duenio.slice(1).map(opcion => opcion.value).sort((a, b) => a - b),
		[caja_a.id, caja_a2.id, caja_b.id, banco_compartido.id, banco_visible.id, caja_libre.id]
	)
})

test('CA13-4 el modelo de movimiento entre cajas ofrece origen y destino con la regla de Tesorería', () => {
	const origen = modelo_movimiento_entre_caja.properties.find(propiedad => propiedad.key === 'from_caja_id')
	const destino = modelo_movimiento_entre_caja.properties.find(propiedad => propiedad.key === 'to_caja_id')
	assert.equal(origen.get_options_function, 'get_cajas_de_tesoreria_options')
	// Misión soporte-t249-m84: el DESTINO tiene su propio selector (suma las cajas que reciben transferencias
	// de empleados aunque no las vean); el origen sigue con la regla de Tesorería.
	assert.equal(destino.get_options_function, 'get_cajas_destino_de_transferencia_options')
})
