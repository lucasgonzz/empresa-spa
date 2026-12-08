// Reglas puras de "Unidades de negocio / multiempresa" (mision unidades-de-negocio, bloque c1, CA14):
// src/utils/unidades_de_negocio.js — que sucursales, cajas y puntos de venta ofrece Vender segun la unidad, la validacion del
// formulario de unidad con los MISMOS textos que la API y el armado de las filas del tablero.
//
// Contrato con empresa-api: tests/Feature/UnidadesDeNegocio/UnidadesDeNegocioTestCase.php (en el worktree
// empresa-api-unidades-de-negocio). Textos exactos: PLAN.md §6 (CA3 y CA14).
//
// Contrato de las funciones que fijan estos tests (el plan solo nombra las funciones y sus argumentos):
//  - Los registros traen `business_unit_id` (null = sin unidad). Las funciones de lista devuelven un SUBCONJUNTO de los
//    mismos objetos recibidos (nunca copias modificadas) y, con `activa = false` (el cliente no tiene la extension
//    `multiempresa`), devuelven la lista recibida tal cual.
//  - sucursales_permitidas(addresses, user, activa, address_id_actual) -> sucursales que puede elegir el usuario.
//    user: { owner_id, address_id }. Dueño (owner_id null) -> todas. Empleado cuya sucursal tiene unidad -> las de esa
//    unidad + las sin unidad + la actual (la elegida nunca desaparece). Empleado sin sucursal o con una sucursal sin
//    unidad -> todas.
//  - cajas_de_la_unidad(cajas, addresses, address_id, activa) -> si la sucursal elegida tiene unidad: las cajas de esa
//    unidad + las sin unidad; si no (sin sucursal, sucursal sin unidad o desconocida) -> todas.
//  - puntos_de_venta_de_la_unidad(afip_informations, addresses, address_id, activa) -> igual que las cajas.
//  - validar_unidad(form, unidades) -> el texto del error o null si es valido. form: { id?, name }; unidades: [{ id, name }].
//    Al editar (form.id) la propia unidad no cuenta como repetida.
//  - armar_payload_unidad(form) -> cuerpo del POST/PUT: { name (sin espacios sobrantes), color, address_ids, caja_ids,
//    afip_information_ids } con ids numericos y [] si falta la lista.
//  - filas_del_tablero(respuesta) -> [{ nombre, ventas, cajas_pesos, cajas_dolares }, ...]: una fila por unidad, la fila
//    "Sin unidad" SOLO si alguno de sus tres importes es distinto de 0, y al final "Total del negocio" (el consolidado).
//
// Ejecutar con: node --test tests/unidades-de-negocio.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/unidades_de_negocio.js')
}

/** Ids de una lista de registros. */
function ids(lista) {
	return lista.map(registro => registro.id)
}

/** Datos del plan (CA14): la sucursal 1 es de la unidad 10, la 2 de la 20 y la 3 no tiene unidad. */
const addresses = [
	{ id: 1, business_unit_id: 10 },
	{ id: 2, business_unit_id: 20 },
	{ id: 3, business_unit_id: null },
]
const cajas = [
	{ id: 11, business_unit_id: 10 },
	{ id: 12, business_unit_id: 20 },
	{ id: 13, business_unit_id: null },
]
const afip_informations = [
	{ id: 21, business_unit_id: 10 },
	{ id: 22, business_unit_id: 20 },
]

test('cajas_de_la_unidad: con la sucursal de la unidad 10 muestra las de esa unidad y las sin unidad', () => {
	const { cajas_de_la_unidad } = util()
	assert.deepEqual(ids(cajas_de_la_unidad(cajas, addresses, 1, true)), [11, 13])
	assert.deepEqual(ids(cajas_de_la_unidad(cajas, addresses, 2, true)), [12, 13])
})

test('cajas_de_la_unidad: con la extension apagada devuelve todas, igual que hoy', () => {
	const { cajas_de_la_unidad } = util()
	assert.deepEqual(ids(cajas_de_la_unidad(cajas, addresses, 1, false)), [11, 12, 13])
})

test('cajas_de_la_unidad: sin sucursal o con una sucursal sin unidad muestra todas', () => {
	const { cajas_de_la_unidad } = util()
	assert.deepEqual(ids(cajas_de_la_unidad(cajas, addresses, 3, true)), [11, 12, 13])
	assert.deepEqual(ids(cajas_de_la_unidad(cajas, addresses, null, true)), [11, 12, 13])
})

test('puntos_de_venta_de_la_unidad: sólo los de la unidad de la sucursal elegida', () => {
	const { puntos_de_venta_de_la_unidad } = util()
	assert.deepEqual(ids(puntos_de_venta_de_la_unidad(afip_informations, addresses, 2, true)), [22])
	assert.deepEqual(ids(puntos_de_venta_de_la_unidad(afip_informations, addresses, 1, true)), [21])
})

test('puntos_de_venta_de_la_unidad: con una sucursal sin unidad o sin la extension muestra todos', () => {
	const { puntos_de_venta_de_la_unidad } = util()
	assert.deepEqual(ids(puntos_de_venta_de_la_unidad(afip_informations, addresses, 3, true)), [21, 22])
	assert.deepEqual(ids(puntos_de_venta_de_la_unidad(afip_informations, addresses, 2, false)), [21, 22])
})

test('sucursales_permitidas: el empleado de la unidad 20 ve las de su unidad y las sin unidad', () => {
	const { sucursales_permitidas } = util()
	const empleado = { owner_id: 500, address_id: 2 }
	assert.deepEqual(ids(sucursales_permitidas(addresses, empleado, true, 2)), [2, 3])
})

test('sucursales_permitidas: el dueño ve todas', () => {
	const { sucursales_permitidas } = util()
	const duenio = { owner_id: null, address_id: 2 }
	assert.deepEqual(ids(sucursales_permitidas(addresses, duenio, true, 2)), [1, 2, 3])
})

test('sucursales_permitidas: la sucursal actual no desaparece aunque sea de otra unidad', () => {
	const { sucursales_permitidas } = util()
	const empleado = { owner_id: 500, address_id: 2 }
	assert.deepEqual(ids(sucursales_permitidas(addresses, empleado, true, 1)), [1, 2, 3])
})

test('sucursales_permitidas: empleado sin sucursal o con una sin unidad ve todas; sin la extension, la lista tal cual', () => {
	const { sucursales_permitidas } = util()
	assert.deepEqual(ids(sucursales_permitidas(addresses, { owner_id: 500, address_id: null }, true, null)), [1, 2, 3])
	assert.deepEqual(ids(sucursales_permitidas(addresses, { owner_id: 500, address_id: 3 }, true, 3)), [1, 2, 3])
	const sin_extension = sucursales_permitidas(addresses, { owner_id: 500, address_id: 2 }, false, 2)
	assert.deepEqual(ids(sin_extension), [1, 2, 3])
})

test('validar_unidad: nombre vacío y nombre repetido devuelven los textos exactos de la API', () => {
	const { validar_unidad } = util()
	const unidades = [{ id: 1, name: 'Principal' }, { id: 2, name: 'Local' }]
	assert.equal(validar_unidad({ name: '  ' }, unidades), 'Poné un nombre a la unidad de negocio')
	assert.equal(validar_unidad({ name: '' }, unidades), 'Poné un nombre a la unidad de negocio')
	assert.equal(validar_unidad({ name: ' local ' }, unidades), 'Ya hay una unidad de negocio llamada «Local»')
})

test('validar_unidad: un nombre nuevo es válido y al editar la propia unidad no cuenta como repetida', () => {
	const { validar_unidad } = util()
	const unidades = [{ id: 1, name: 'Principal' }, { id: 2, name: 'Local' }]
	assert.equal(validar_unidad({ name: 'Fábrica' }, unidades), null)
	assert.equal(validar_unidad({ id: 2, name: 'local' }, unidades), null)
	assert.equal(validar_unidad({ id: 1, name: 'Local' }, unidades), 'Ya hay una unidad de negocio llamada «Local»')
})

test('armar_payload_unidad: nombre sin espacios sobrantes, ids numéricos y listas vacías si faltan', () => {
	const { armar_payload_unidad } = util()
	const completo = armar_payload_unidad({ name: '  Local ', color: '#0a84ff', address_ids: ['4', 5], caja_ids: [7], afip_information_ids: ['3'] })
	assert.deepEqual(completo, { name: 'Local', color: '#0a84ff', address_ids: [4, 5], caja_ids: [7], afip_information_ids: [3] })
	const vacio = armar_payload_unidad({ name: 'Fábrica', color: '#ff9f0a' })
	assert.deepEqual(vacio.address_ids, [])
	assert.deepEqual(vacio.caja_ids, [])
	assert.deepEqual(vacio.afip_information_ids, [])
})

/** Respuesta del tablero del escenario de CA6: Fábrica, Local, sin unidad 120.000 y total 2.640.000. */
function respuesta_de_ca6() {
	return {
		unidades: [
			{ id: 1, name: 'Fábrica', color: '#ff9f0a', ventas: 1990000, cajas_pesos: 350000, cajas_dolares: 1000 },
			{ id: 2, name: 'Local', color: '#0a84ff', ventas: 530000, cajas_pesos: 120000, cajas_dolares: 0 },
		],
		sin_unidad: { ventas: 120000, cajas_pesos: 5000, cajas_dolares: 0 },
		consolidado: { ventas: 2640000, cajas_pesos: 475000, cajas_dolares: 1000, deuda_clientes_pesos: 330000, deuda_clientes_dolares: 300 },
	}
}

test('filas_del_tablero: Fábrica, Local, "Sin unidad" (porque no es 0) y "Total del negocio" al final', () => {
	const { filas_del_tablero } = util()
	const filas = filas_del_tablero(respuesta_de_ca6())
	assert.deepEqual(filas.map(fila => fila.nombre), ['Fábrica', 'Local', 'Sin unidad', 'Total del negocio'])
	assert.equal(filas[0].ventas, 1990000)
	assert.equal(filas[2].ventas, 120000)
	assert.equal(filas[3].ventas, 2640000)
	assert.equal(filas[3].cajas_pesos, 475000)
	assert.equal(filas[3].cajas_dolares, 1000)
})

test('filas_del_tablero: con "sin unidad" todo en 0 no incluye esa fila, pero sí si sólo tiene caja', () => {
	const { filas_del_tablero } = util()
	const respuesta = respuesta_de_ca6()
	respuesta.sin_unidad = { ventas: 0, cajas_pesos: 0, cajas_dolares: 0 }
	assert.deepEqual(filas_del_tablero(respuesta).map(fila => fila.nombre), ['Fábrica', 'Local', 'Total del negocio'])
	respuesta.sin_unidad = { ventas: 0, cajas_pesos: 5000, cajas_dolares: 0 }
	assert.deepEqual(filas_del_tablero(respuesta).map(fila => fila.nombre), ['Fábrica', 'Local', 'Sin unidad', 'Total del negocio'])
})
