// Reglas puras de "Transferencias entre unidades" (mision transferencias-entre-unidades, bloque c2, CA14):
// src/utils/transferencias_entre_unidades.js — la etiqueta de cada estado, el numero de remito, la precarga y validacion de la
// recepcion y del envio con los MISMOS textos que la API, el armado de los cuerpos y las solapas segun permisos.
//
// Contrato con empresa-api: tests/Feature/TransferenciasEntreUnidades/TransferenciasTestCase.php (en el worktree
// empresa-api-transferencias-entre-unidades). Textos exactos: PLAN.md §6 (CA8 y CA14).
//
// Contrato de las funciones que fijan estos tests (el plan solo nombra las funciones y sus argumentos):
//  - Una transferencia (`transfer`) trae `transfer_status` ('pedido' | 'en_transito' | 'recibido' | 'recibido_con_diferencias' |
//    'rechazado') y `lines` (renglones del detalle de la API: id, article_id, article_name, article_variant_id, article_lot_id,
//    lot_code, expiration_date, sent_amount, received_amount, missing_amount, unit_cost).
//  - etiqueta_de_estado(transfer) -> 'Pedido' | 'En camino' | 'Recibida' | 'Recibida con diferencias' | 'Rechazada'; si algun
//    renglon tiene `missing_amount` > 0 (faltante pendiente de resolver) devuelve 'Con faltantes'.
//  - numero_de_remito(n) -> el numero con ocho cifras ('00000001'); sin numero (null, undefined, 0 o '') -> ''.
//  - lineas_para_recibir(detalle) -> uno por renglon del detalle: { line_id, article_name, lot_code, expiration_date, sent_amount,
//    received_amount (precargado = sent_amount), difference_destination ('' = sin elegir) }.
//  - diferencia(linea) -> sent_amount - received_amount (positivo = falto; negativo = sobro).
//  - validar_recepcion(lineas) -> el texto del primer error o null. Recibido negativo -> 'La cantidad recibida no puede ser
//    negativa.'; recibido menor que lo enviado sin destino valido ('faltante' | 'merma' | 'devolucion') -> 'Elegí qué pasa con la
//    diferencia de «<articulo>» (lote <codigo>): queda como faltante, es merma o vuelve al origen.'; recibido mayor (sobrante) o
//    igual no pide destino.
//  - validar_envio(renglones) -> el texto del primer error o null. renglon: { article_id, article_name, amount, lots: [{
//    article_lot_id, amount }] }. Con lotes elegidos que no suman lo que se envia -> 'En «<articulo>» los lotes suman <suma> y vas a
//    enviar <cantidad>.'. Sin lotes elegidos no hay error (sale por FEFO).
//  - armar_payload_envio(renglones, notes) -> { notes, articles: [{ article_id, article_variant_id (null si falta), amount
//    (numero), lots: [{ article_lot_id, amount }] }] }; notes '' si falta.
//  - armar_payload_recepcion(lineas) -> { lines: [{ line_id, received_amount (numero), difference_destination }] } SIN la clave
//    difference_destination cuando el renglon no tiene diferencia (llego lo enviado o mas).
//  - pestanias_visibles(can) -> ids de las solapas de Unidades de negocio que ve el usuario, en orden; `can` es la funcion
//    `can(slug)` del usuario: 'unidades_negocio.index' abre 'tablero' y 'unidades'; 'unidades_transferencias.index' abre
//    'transferencias'.
//
// Ejecutar con: node --test tests/transferencias-entre-unidades.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el util dentro de cada test: si falta, falla cada test por su cuenta (no el archivo entero). */
function util() {
	return cargar('utils/transferencias_entre_unidades.js')
}

/** Renglones del detalle de una transferencia enviada (CA2 del plan). */
const detalle = {
	transfer_status: 'en_transito',
	lines: [
		{ id: 11, article_name: 'Base helado chocolate', lot_code: 'L1', expiration_date: '2027-03-10', sent_amount: 100, received_amount: null, missing_amount: 0 },
		{ id: 12, article_name: 'Cucurucho', lot_code: null, expiration_date: null, sent_amount: 150, received_amount: null, missing_amount: 0 },
	],
}

test('etiqueta_de_estado: una etiqueta por estado', () => {
	const { etiqueta_de_estado } = util()
	assert.equal(etiqueta_de_estado({ transfer_status: 'pedido', lines: [] }), 'Pedido')
	assert.equal(etiqueta_de_estado({ transfer_status: 'en_transito', lines: [] }), 'En camino')
	assert.equal(etiqueta_de_estado({ transfer_status: 'recibido', lines: [] }), 'Recibida')
	assert.equal(etiqueta_de_estado({ transfer_status: 'recibido_con_diferencias', lines: [] }), 'Recibida con diferencias')
	assert.equal(etiqueta_de_estado({ transfer_status: 'rechazado', lines: [] }), 'Rechazada')
})

test('etiqueta_de_estado: con un faltante pendiente dice "Con faltantes"; resuelto vuelve a su estado', () => {
	const { etiqueta_de_estado } = util()
	const con_faltante = { transfer_status: 'recibido_con_diferencias', lines: [{ missing_amount: 0 }, { missing_amount: 5 }] }
	assert.equal(etiqueta_de_estado(con_faltante), 'Con faltantes')
	const resuelto = { transfer_status: 'recibido_con_diferencias', lines: [{ missing_amount: 0 }, { missing_amount: '0.00' }] }
	assert.equal(etiqueta_de_estado(resuelto), 'Recibida con diferencias')
})

test('numero_de_remito: ocho cifras con ceros a la izquierda', () => {
	const { numero_de_remito } = util()
	assert.equal(numero_de_remito(1), '00000001')
	assert.equal(numero_de_remito('12'), '00000012')
	assert.equal(numero_de_remito(null), '')
})

test('lineas_para_recibir: precarga recibido = enviado y deja el destino sin elegir', () => {
	const { lineas_para_recibir } = util()
	const lineas = lineas_para_recibir(detalle)
	assert.equal(lineas.length, 2)
	assert.equal(lineas[0].line_id, 11)
	assert.equal(lineas[0].article_name, 'Base helado chocolate')
	assert.equal(lineas[0].lot_code, 'L1')
	assert.equal(lineas[0].sent_amount, 100)
	assert.equal(lineas[0].received_amount, 100)
	assert.equal(lineas[0].difference_destination, '')
	assert.equal(lineas[1].line_id, 12)
	assert.equal(lineas[1].received_amount, 150)
})

test('diferencia: positiva si falto, negativa si sobro', () => {
	const { diferencia } = util()
	assert.equal(diferencia({ sent_amount: 100, received_amount: 95 }), 5)
	assert.equal(diferencia({ sent_amount: 150, received_amount: 152 }), -2)
	assert.equal(diferencia({ sent_amount: 150, received_amount: 150 }), 0)
})

test('validar_recepcion: 95 de 100 sin destino devuelve el texto exacto de la API', () => {
	const { validar_recepcion } = util()
	const lineas = [
		{ line_id: 11, article_name: 'Base helado chocolate', lot_code: 'L1', sent_amount: 100, received_amount: 95, difference_destination: '' },
		{ line_id: 12, article_name: 'Cucurucho', lot_code: null, sent_amount: 150, received_amount: 150, difference_destination: '' },
	]
	assert.equal(
		validar_recepcion(lineas),
		'Elegí qué pasa con la diferencia de «Base helado chocolate» (lote L1): queda como faltante, es merma o vuelve al origen.'
	)
})

test('validar_recepcion: con destino elegido no hay error', () => {
	const { validar_recepcion } = util()
	;['faltante', 'merma', 'devolucion'].forEach(function(destino) {
		const lineas = [{ line_id: 11, article_name: 'Base helado chocolate', lot_code: 'L1', sent_amount: 100, received_amount: 95, difference_destination: destino }]
		assert.equal(validar_recepcion(lineas), null, 'destino ' + destino)
	})
})

test('validar_recepcion: un sobrante (152 de 150) no pide destino y la diferencia es -2', () => {
	const { validar_recepcion, diferencia } = util()
	const linea = { line_id: 12, article_name: 'Cucurucho', lot_code: null, sent_amount: 150, received_amount: 152, difference_destination: '' }
	assert.equal(validar_recepcion([linea]), null)
	assert.equal(diferencia(linea), -2)
})

test('validar_recepcion: una cantidad negativa es un error', () => {
	const { validar_recepcion } = util()
	const lineas = [{ line_id: 11, article_name: 'Base helado chocolate', lot_code: 'L1', sent_amount: 100, received_amount: -1, difference_destination: 'merma' }]
	assert.equal(validar_recepcion(lineas), 'La cantidad recibida no puede ser negativa.')
})

test('validar_envio: lotes que suman 90 para 100 devuelven el texto exacto de la API', () => {
	const { validar_envio } = util()
	const renglones = [{ article_id: 1, article_name: 'Base helado chocolate', amount: 100, lots: [{ article_lot_id: 7, amount: 90 }] }]
	assert.equal(validar_envio(renglones), 'En «Base helado chocolate» los lotes suman 90 y vas a enviar 100.')
})

test('validar_envio: lotes que suman lo enviado, o sin lotes (FEFO), no tienen error', () => {
	const { validar_envio } = util()
	assert.equal(validar_envio([{ article_id: 1, article_name: 'Base helado chocolate', amount: 100, lots: [{ article_lot_id: 7, amount: 60 }, { article_lot_id: 8, amount: 40 }] }]), null)
	assert.equal(validar_envio([{ article_id: 2, article_name: 'Cucurucho', amount: 150, lots: [] }]), null)
})

test('armar_payload_envio: cuerpo del POST con numeros, variante null y lotes', () => {
	const { armar_payload_envio } = util()
	const payload = armar_payload_envio(
		[
			{ article_id: '1', article_name: 'Base helado chocolate', amount: '100', lots: [{ article_lot_id: '7', amount: '100' }] },
			{ article_id: 2, article_name: 'Cucurucho', amount: 150 },
		],
		'Se enviaron 150'
	)
	assert.deepEqual(payload, {
		notes: 'Se enviaron 150',
		articles: [
			{ article_id: 1, article_variant_id: null, amount: 100, lots: [{ article_lot_id: 7, amount: 100 }] },
			{ article_id: 2, article_variant_id: null, amount: 150, lots: [] },
		],
	})
})

test('armar_payload_recepcion: arma las lineas y omite el destino cuando no hay diferencia', () => {
	const { armar_payload_recepcion } = util()
	const payload = armar_payload_recepcion([
		{ line_id: 11, sent_amount: 100, received_amount: '95', difference_destination: 'merma' },
		{ line_id: 12, sent_amount: 150, received_amount: 150, difference_destination: '' },
		{ line_id: 13, sent_amount: 150, received_amount: 152, difference_destination: '' },
	])
	assert.deepEqual(payload, {
		lines: [
			{ line_id: 11, received_amount: 95, difference_destination: 'merma' },
			{ line_id: 12, received_amount: 150 },
			{ line_id: 13, received_amount: 152 },
		],
	})
	assert.equal('difference_destination' in payload.lines[1], false)
})

test('pestanias_visibles: cada solapa segun su permiso', () => {
	const { pestanias_visibles } = util()
	assert.deepEqual(pestanias_visibles(slug => slug === 'unidades_transferencias.index'), ['transferencias'])
	assert.deepEqual(pestanias_visibles(slug => slug === 'unidades_negocio.index'), ['tablero', 'unidades'])
	assert.deepEqual(pestanias_visibles(slug => ['unidades_negocio.index', 'unidades_transferencias.index'].indexOf(slug) !== -1), ['tablero', 'unidades', 'transferencias'])
	assert.deepEqual(pestanias_visibles(() => false), [])
})
