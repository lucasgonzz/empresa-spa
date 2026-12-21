// Misión vender-offline-cajas, ronda 2 (revisión 1): una caja que ya no existe NO es "caja cerrada".
//
// MovimientoCajaHelper::validar_cajas_para_operacion contesta, para una caja inexistente, el mismo texto que
// para una cerrada pero nombrándola "N° <id>". Esa venta no se arregla abriendo nada: tiene que quedar RECHAZADA
// y visible, no esperando para siempre. Como una caja puede llamarse literalmente "N° 5", el texto solo no alcanza:
// se cruza con las cajas de la venta y con el catálogo del equipo.
// Además: la caja que se abre mientras el POST está en vuelo, el punto doble del aviso y la copia del arranque.
// Ejecutar con: node --test tests/vender-offline-cajas-ronda-2.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const MINUTO = 60 * 1000
const AHORA = Date.UTC(2026, 11, 21, 21, 0, 0)

/** Texto de la API para una caja de nombre `nombre` cerrada (o inexistente, si el nombre es "N° <id>"). */
const texto_cerrada = nombre => 'La caja ' + nombre + ' está cerrada o no tiene una apertura vigente. Abrila antes de registrar la operación.'
/** Un 422 de la API con ese texto en errors.caja_id. */
const cuerpo = texto => ({ message: texto, errors: { caja_id: [texto] } })
const error_422 = texto => ({ error: { response: { status: 422, data: cuerpo(texto) } } })

test('R2-1: is_closed_cash_box_rejection distingue una caja inexistente (N° id fuera del catálogo) de una cerrada', () => {
	const { is_closed_cash_box_rejection } = cargar('offline/sale_save_errors.js')
	const data = cuerpo(texto_cerrada('N° 5'))
	const catalogo = [{ id: 1, name: 'Efectivo' }]

	assert.equal(is_closed_cash_box_rejection(422, data, { caja_ids: [5], cajas: catalogo }), false, 'id de la venta que no está en el catálogo cargado: rechazo')
	assert.equal(is_closed_cash_box_rejection(422, data, { caja_ids: [5], cajas: [{ id: 5, name: 'Efectivo' }] }), false, 'el catálogo la tiene con otro nombre: no puede ser "N° 5", la caja se borró')
	assert.equal(is_closed_cash_box_rejection(422, data, { caja_ids: [5], cajas: [{ id: 5, name: 'N° 5' }] }), true, 'una caja que se llama literalmente "N° 5" sí está cerrada')
	assert.equal(is_closed_cash_box_rejection(422, data, { caja_ids: [5], cajas: [] }), true, 'sin catálogo cargado no se puede saber: espera, con el motivo a la vista')
	assert.equal(is_closed_cash_box_rejection(422, data, { caja_ids: [9], cajas: catalogo }), true, 'un id que no es de la venta no se toca')
	assert.equal(is_closed_cash_box_rejection(422, cuerpo(texto_cerrada('Efectivo')), { caja_ids: [1], cajas: catalogo }), true, 'una caja cerrada con nombre propio sigue esperando')
	assert.equal(is_closed_cash_box_rejection(422, cuerpo(texto_cerrada('Efectivo'))), true, 'sin contexto (llamada vieja) se comporta como antes')
})

/**
 * La subida real con un store con el catálogo de cajas. `hook_post` corre dentro del POST (para simular lo que
 * pasa mientras está en vuelo).
 */
function escenario(venta, respuestas, cajas, hook_post) {
	const filas = [Object.assign({}, venta)]
	const db = {
		filas,
		sales: {
			toArray: () => Promise.resolve(filas.map(f => Object.assign({}, f))),
			update(id, campos) { Object.assign(filas.find(f => f.id === id), campos); return Promise.resolve(1) },
			delete(id) { filas.splice(filas.findIndex(f => f.id === id), 1); return Promise.resolve() },
		},
	}
	const avisos = []
	const modulo = cargar('offline/sync_sales.js', {
		'./db': { __esModule: true, default: db },
		'moment': { __esModule: true, default: () => ({ format: () => '21/12/2026 21:00' }) },
	}).default
	const contexto = Object.assign({}, modulo.methods, {
		$toast: { error: t => avisos.push(['error', t]), warning: t => avisos.push(['warning', t]), success: t => avisos.push(['success', t]) },
		$store: { commit() {}, state: { caja: { models: cajas } } },
		$api: {
			post() {
				if (hook_post) { hook_post() }
				const r = respuestas.shift()
				return r.error ? Promise.reject(r.error) : Promise.resolve(r)
			},
		},
		owner_id: 5,
		price: v => String(v),
	})
	return {
		db, avisos,
		async subir(opciones) {
			const l = console.log, e = console.error
			console.log = () => {}; console.error = () => {}
			try { return await contexto.subir_ventas_del_equipo(opciones) } finally { console.log = l; console.error = e }
		},
	}
}

const una_venta = extra => Object.assign({ id: 1, offline_uuid: 'uuid-1', total: 100, created_at: '2026-12-21T20:00:00Z', owner_id_local: 5, caja_id: 5 }, extra || {})

test('R2-1: la venta con una caja inexistente queda RECHAZADA y visible, no esperando; también si ya estaba en espera', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const e = escenario(una_venta(), [error_422(texto_cerrada('N° 5')), error_422(texto_cerrada('N° 5'))], [{ id: 1, name: 'Efectivo', abierta: 1 }])
	await e.subir()
	const fila = e.db.filas[0]
	assert.ok(fila.rechazada_at, 'es un rechazo')
	assert.match(fila.rechazo_mensaje, /N° 5/)
	assert.ok(!fila.espera_caja_at, 'sin marca de espera')

	// Una que ya estaba en espera (de una versión anterior de la copia) pasa a rechazada.
	const en_espera = escenario(una_venta({ espera_caja_at: '2026-12-21T20:30:00.000Z', espera_caja_mensaje: texto_cerrada('N° 5'), espera_caja_intentos: 2 }), [error_422(texto_cerrada('N° 5'))], [{ id: 1, name: 'Efectivo', abierta: 1 }])
	await en_espera.subir()
	assert.ok(en_espera.db.filas[0].rechazada_at, 'la que esperaba pasa a rechazada')
	assert.ok(!en_espera.db.filas[0].espera_caja_at)
})

test('R2-1: con el reparto, la caja inexistente de una fila también rechaza; una caja llamada "N° 5" que existe espera', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const reparto = escenario(una_venta({ caja_id: 0, selected_payment_methods: [{ caja_id: 1 }, { caja_id: 5 }] }), [error_422(texto_cerrada('N° 5'))], [{ id: 1, name: 'Efectivo', abierta: 1 }])
	await reparto.subir()
	assert.ok(reparto.db.filas[0].rechazada_at)

	const con_nombre = escenario(una_venta(), [error_422(texto_cerrada('N° 5'))], [{ id: 5, name: 'N° 5', abierta: 0 }])
	await con_nombre.subir()
	assert.ok(con_nombre.db.filas[0].espera_caja_at, 'una caja que de verdad se llama así está cerrada')
	assert.ok(!con_nombre.db.filas[0].rechazada_at)
})

test('R2-1: el cobro al vender con una caja inexistente ("Elegí una caja de este comercio…") es un rechazo', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const texto = 'Elegí una caja de este comercio habilitada para tu usuario.'
	const e = escenario(una_venta(), [{ error: { response: { status: 422, data: { message: texto, cobro_al_vender_invalido: true, errors: { cobro_al_vender: [texto] } } } } }], [])
	await e.subir()
	assert.ok(e.db.filas[0].rechazada_at)
	assert.ok(!e.db.filas[0].espera_caja_at)
})

test('R2-2: si la caja se abre mientras el POST está en vuelo, la venta se reintenta en la vuelta siguiente (sin pausa)', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const cajas = [{ id: 5, name: 'Efectivo', abierta: 0 }]
	const e = escenario(una_venta(), [error_422(texto_cerrada('Efectivo'))], cajas, () => { cajas[0].abierta = 1 })
	await e.subir()
	const fila = e.db.filas[0]
	assert.ok(fila.espera_caja_at, 'sigue esperando')
	assert.ok(!fila.reintentar_despues_de, 'sin pausa: la toma la próxima vuelta')

	// Sin bucle: si la caja ya figuraba abierta antes del POST y el servidor igual dice cerrada, la pausa es la de siempre.
	const abierta = [{ id: 5, name: 'Efectivo', abierta: 1 }]
	const sin_bucle = escenario(una_venta(), [error_422(texto_cerrada('Efectivo'))], abierta)
	await sin_bucle.subir()
	assert.equal(new Date(sin_bucle.db.filas[0].reintentar_despues_de).getTime() - Date.now(), 1 * MINUTO)
})

test('R2-3: el aviso de espera no duplica el punto final del mensaje de la API', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const e = escenario(una_venta(), [error_422(texto_cerrada('Efectivo'))], [{ id: 5, name: 'Efectivo', abierta: 0 }])
	await e.subir()
	assert.equal(e.avisos.length, 1)
	assert.ok(e.avisos[0][1].indexOf('..') === -1, 'sin ".." en: ' + e.avisos[0][1])
	assert.match(e.avisos[0][1], /Sube sola\.$/)
})

test('R2-4: el guardado del arranque (guardar_catalogos) pasa por filas_para_la_copia, igual que la copia en vivo', async () => {
	const registros = new Map()
	const db = { meta: { bulkPut(lista) { lista.forEach(r => registros.set(r.key, JSON.parse(JSON.stringify(r)))); return Promise.resolve() } } }
	const { guardar_catalogos } = cargar('offline/sesion_sin_conexion.js', { './db': { __esModule: true, default: db } })
	await guardar_catalogos([{
		model_name: 'discount',
		models: [
			{ id: 1, percentage: 20, deleted_at: '2026-11-01 10:00:00' },
			{ id: 2, percentage: 5, updated_percentage: 10 },
		],
	}])
	const copia = registros.get('catalogo:discount').value.models
	assert.deepEqual(copia.map(d => d.id), [2], 'sin el descuento borrado')
	assert.equal(copia[0].percentage, 10, 'con el porcentaje vigente')
})
