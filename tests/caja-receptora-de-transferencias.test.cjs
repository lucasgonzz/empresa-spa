// Misión soporte-t249-m84 (ticket 249 de Trama): una caja puede marcarse «Puede recibir transferencias de
// empleados aunque no tengan acceso a verla» (columna `recibe_transferencias_de_empleados`). Esa caja aparece
// SÓLO como DESTINO en «Movimientos entre cajas» (con su nombre, sin saldo); el ORIGEN sigue la regla de
// Tesorería y no la ofrece nunca a quien no la ve.
//
// Cubre CA15 (selector de destino separado) y CA16 (configuración y doble clic) del PLAN.md.
// Ejecutar con: node --test tests/caja-receptora-de-transferencias.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const visibilidad = cargar('utils/visibilidad_de_caja.js')
const generals = cargar('mixins/generals.js', { moment: () => ({}) }).default
const modelo_movimiento_entre_caja = cargar('models/movimiento_entre_caja.js').default
const modelo_caja = cargar('models/caja.js').default

const SUC_A = 11
const SUC_B = 22

// Empleados sin administración (misma forma que usa tests/visibilidad-de-caja.test.cjs).
const brisa = { id: 1, name: 'Brisa', owner_id: 99, address_id: SUC_A, admin_access: 0, permissions: [{ slug: 'caja.index' }] }
const admin = { id: 4, name: 'Admin', owner_id: 99, address_id: SUC_A, admin_access: 1, permissions: [] }
const duenio = { id: 99, name: 'Dueño', owner_id: null, address_id: null, admin_access: 0, permissions: [] }

// Cajas de la sucursal de Brisa.
const caja_a = { id: 100, name: 'Caja A', abierta: 1, moneda_id: null, address_id: SUC_A, treasury_users: [{ id: brisa.id }], users: [] }
// Caja de otra sucursal que Brisa no ve (flag apagado).
const caja_b = { id: 200, name: 'Caja B', abierta: 1, moneda_id: null, address_id: SUC_B, treasury_users: [{ id: 2 }], users: [] }
// «Caja Principal»: sólo la ve el administrador, pero recibe transferencias de empleados.
const principal = { id: 600, name: 'Caja Principal', abierta: 1, moneda_id: null, address_id: null, treasury_users: [{ id: admin.id }], users: [], recibe_transferencias_de_empleados: 1 }
// Receptora cerrada: nunca se ofrece.
const principal_cerrada = { id: 610, name: 'Caja receptora cerrada', abierta: 0, moneda_id: null, address_id: null, treasury_users: [{ id: admin.id }], users: [], recibe_transferencias_de_empleados: 1 }

const con_flag = [caja_a, caja_b, principal, principal_cerrada]
// Mismas cajas pero con el flag apagado en todas.
const sin_flag = [caja_a, caja_b, Object.assign({}, principal, { recibe_transferencias_de_empleados: 0 }), principal_cerrada]

/**
 * Ids de un listado de cajas u opciones, ordenados (no depende del orden del store).
 *
 * @param {Array<Object>} items Cajas (`id`) u opciones (`value`).
 * @returns {Array<Number>}
 */
function ids_de(items) {
	return items.map(item => (typeof item.value !== 'undefined' ? item.value : item.id)).sort((a, b) => a - b)
}

/**
 * Opciones de un método del mixin generals con un `this` falso (sólo store con cajas y usuario).
 *
 * @param {String} metodo Nombre del método del mixin.
 * @param {Array<Object>} cajas Cajas del store.
 * @param {Object} user Usuario logueado.
 * @returns {Array<Object>} Opciones `{ value, text }`.
 */
function opciones_de(metodo, cajas, user) {
	assert.equal(typeof generals.methods[metodo], 'function', 'tiene que existir ' + metodo + ' en mixins/generals.js')
	const vm = Object.assign({}, generals.methods, { $store: { state: { caja: { models: cajas } } }, user: user })
	return vm[metodo]()
}

test('CA15-1 cajas_destino_de_transferencia con el flag apagado es igual al conjunto de Tesorería', () => {
	assert.equal(typeof visibilidad.cajas_destino_de_transferencia, 'function', 'tiene que existir cajas_destino_de_transferencia en utils/visibilidad_de_caja.js')
	const abiertas_visibles = sin_flag.filter(caja => caja.abierta && visibilidad.ve_en_tesoreria(caja, brisa))
	assert.deepEqual(ids_de(visibilidad.cajas_destino_de_transferencia(sin_flag, brisa)), ids_de(abiertas_visibles))
	assert.deepEqual(ids_de(visibilidad.cajas_destino_de_transferencia(sin_flag, brisa)), [caja_a.id])
})

test('CA15-2 cajas_destino_de_transferencia suma la receptora abierta aunque Brisa no la vea; la cerrada no', () => {
	assert.equal(typeof visibilidad.cajas_destino_de_transferencia, 'function')
	assert.equal(visibilidad.ve_en_tesoreria(principal, brisa), false, 'precondición: Brisa no ve la Caja Principal en Tesorería')
	const destino = ids_de(visibilidad.cajas_destino_de_transferencia(con_flag, brisa))
	assert.deepEqual(destino, [caja_a.id, principal.id])
	assert.equal(destino.includes(caja_b.id), false, 'la Caja B no es receptora y Brisa no la ve')
	assert.equal(destino.includes(principal_cerrada.id), false, 'una caja cerrada nunca se ofrece')
})

test('CA15-3 get_cajas_destino_de_transferencia_options: Brisa ve la Principal con texto exactamente el name', () => {
	const opciones = opciones_de('get_cajas_destino_de_transferencia_options', con_flag, brisa)
	assert.equal(opciones[0].value, 0, 'la primera opción es el «Seleccione Caja» de siempre')
	assert.deepEqual(ids_de(opciones.slice(1)), [caja_a.id, principal.id])
	const de_principal = opciones.find(opcion => opcion.value === principal.id)
	assert.equal(de_principal.text, 'Caja Principal', 'sin saldo ni nombre de empleado: sólo el name')
	assert.equal(opciones.some(opcion => opcion.value === principal_cerrada.id), false, 'la cerrada no aparece')
})

test('CA15-4 con el flag apagado el destino ofrece las mismas opciones que el origen', () => {
	const destino = opciones_de('get_cajas_destino_de_transferencia_options', sin_flag, brisa)
	const origen = opciones_de('get_cajas_de_tesoreria_options', sin_flag, brisa)
	assert.deepEqual(destino, origen)
})

test('CA15-5 el origen (get_cajas_de_tesoreria_options) nunca incluye la receptora que Brisa no ve', () => {
	const origen = opciones_de('get_cajas_de_tesoreria_options', con_flag, brisa)
	assert.equal(origen.some(opcion => opcion.value === principal.id), false)
	assert.deepEqual(ids_de(origen.slice(1)), [caja_a.id])
})

test('CA15-6 el dueño y el administrador ven las mismas abiertas en origen y destino', () => {
	const abiertas = [caja_a.id, caja_b.id, principal.id]
	;[duenio, admin].forEach(user => {
		const destino = opciones_de('get_cajas_destino_de_transferencia_options', con_flag, user)
		const origen = opciones_de('get_cajas_de_tesoreria_options', con_flag, user)
		assert.deepEqual(ids_de(destino.slice(1)), abiertas)
		assert.deepEqual(ids_de(origen.slice(1)), abiertas)
	})
})

test('CA15-7 el modelo movimiento_entre_caja usa origen = tesorería y destino = destino de transferencia', () => {
	const origen = modelo_movimiento_entre_caja.properties.find(propiedad => propiedad.key === 'from_caja_id')
	const destino = modelo_movimiento_entre_caja.properties.find(propiedad => propiedad.key === 'to_caja_id')
	assert.equal(origen.get_options_function, 'get_cajas_de_tesoreria_options')
	assert.equal(destino.get_options_function, 'get_cajas_destino_de_transferencia_options')
})

test('CA16-1 models/caja.js tiene recibe_transferencias_de_empleados (checkbox, value 0, texto exacto) justo después de treasury_users', () => {
	const propiedades = modelo_caja.properties
	const posicion_treasury = propiedades.findIndex(propiedad => propiedad.key === 'treasury_users')
	const posicion = propiedades.findIndex(propiedad => propiedad.key === 'recibe_transferencias_de_empleados')
	assert.notEqual(posicion, -1, 'falta la propiedad recibe_transferencias_de_empleados en models/caja.js')
	assert.equal(posicion, posicion_treasury + 1, 'tiene que ir inmediatamente después de treasury_users')
	const propiedad = propiedades[posicion]
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.value, 0)
	assert.equal(propiedad.text, 'Puede recibir transferencias de empleados aunque no tengan acceso a verla')
})

test('CA16-2 el formulario genérico conserva el corte de doble clic en save (guardado_en_curso)', () => {
	const ruta = path.join(__dirname, '..', 'src', 'common-vue', 'components', 'model', 'Index.vue')
	const fuente = fs.readFileSync(ruta, 'utf8')
	assert.match(fuente, /if \(this\.guardado_en_curso \|\| this\.loading\) return/, 'save tiene que cortar si ya hay un guardado en curso')
})
