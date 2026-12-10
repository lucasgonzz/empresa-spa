// Misión ventas-offline-ante-errores (10/12/2026): cuando una venta no se puede guardar por CUALQUIER
// problema del servidor o de la sesión (no sólo sin internet), se guarda en el equipo y se sube sola;
// queda un historial local con marca de "guardada offline", y el menú Offline muestra el estado.
//
// Criterios CA1 a CA11 del plan (.mision/PLAN.md §6). Funciones puras: se cargan sin navegador con
// tests/helpers/cargar_modulo_esm.cjs; el cableado se verifica leyendo el fuente. Ejecutar con:
//   node --test tests/ventas-offline-ante-errores.test.cjs
// Cada módulo se carga DENTRO del test que lo usa, así un archivo que todavía no existe hace fallar sólo
// a sus tests (con el ENOENT del módulo faltante) y no a todo el archivo.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')

/** Lee un fuente de src/ como texto. */
function fuente(ruta) {
	return fs.readFileSync(path.join(raiz, 'src', ruta), 'utf8')
}

/** Error de axios con respuesta del servidor (lo que tira el interceptor para un 4xx/5xx). */
function error_http(status, data) {
	return { isAxiosError: true, message: 'Request failed with status code ' + status, response: { status, data: data || {} } }
}

/** Error de axios sin respuesta (timeout, red caída). */
function error_sin_respuesta() {
	return { isAxiosError: true, message: 'Network Error' }
}

const MINUTO = 60 * 1000
const DIA = 24 * 60 * MINUTO
const AHORA_ISO = '2026-12-10T15:00:00.000Z'
const AHORA = Date.parse(AHORA_ISO)

// ---------------------------------------------------------------------------------------------------
// CA1 y CA2: la regla de qué error cae al equipo
// ---------------------------------------------------------------------------------------------------

test('regla de errores: reason_to_save_on_device decide el motivo (CA1)', () => {
	const { reason_to_save_on_device } = cargar('offline/sale_save_errors.js')

	assert.equal(reason_to_save_on_device(error_sin_respuesta()), 'sin_respuesta')

	// El servidor falló o no pudo atender: se guarda en el equipo.
	assert.equal(reason_to_save_on_device(error_http(500, { message: 'SQLSTATE[HY000]' })), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(502)), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(503)), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(503, { error: 'sistema_actualizando' })), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(504)), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(408)), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(425)), 'error_del_servidor')
	assert.equal(reason_to_save_on_device(error_http(429)), 'error_del_servidor')

	// Problemas de la sesión: también se guarda.
	assert.equal(reason_to_save_on_device(error_http(401)), 'sesion')
	assert.equal(reason_to_save_on_device(error_http(419)), 'sesion')
	assert.equal(reason_to_save_on_device(error_http(403, { misma_sesion_otra_pestana: true })), 'sesion')

	// Decisiones del negocio o datos inválidos: NO se guardan (se rechazarían después y el bloqueo por
	// cobranza no se puede saltear vendiendo "offline").
	assert.equal(reason_to_save_on_device(error_http(400)), null)
	assert.equal(reason_to_save_on_device(error_http(403, { error: 'sistema_bloqueado' })), null)
	assert.equal(reason_to_save_on_device(error_http(403, { error: 'prueba_vencida' })), null)
	assert.equal(reason_to_save_on_device(error_http(403)), null)
	assert.equal(reason_to_save_on_device(error_http(404)), null)
	assert.equal(reason_to_save_on_device(error_http(409)), null)
	assert.equal(reason_to_save_on_device(error_http(422, { message: 'lista de precios' })), null)
	assert.equal(reason_to_save_on_device(error_http(422, { error_limite_credito: true })), null)
	assert.equal(reason_to_save_on_device(error_http(422, { cobro_qr_invalido: true })), null)

	// Lo que no es un error de axios: la venta pudo haberse guardado y no hay forma de saberlo.
	assert.equal(reason_to_save_on_device(new TypeError('x is undefined')), null)
	assert.equal(reason_to_save_on_device({ response: { status: 422, data: {} } }), null, 'el 422 de fecha armado en el cliente no es de axios')
	assert.equal(reason_to_save_on_device(null), null)
	assert.equal(reason_to_save_on_device(undefined), null)
})

test('regla de errores: is_session_problem es la única definición del problema de sesión (CA1)', () => {
	const { is_session_problem } = cargar('offline/sale_save_errors.js')

	assert.equal(is_session_problem(401, {}), true)
	assert.equal(is_session_problem(419, {}), true)
	assert.equal(is_session_problem(403, { misma_sesion_otra_pestana: true }), true)
	assert.equal(is_session_problem(403, {}), false)
	assert.equal(is_session_problem(403, undefined), false)
	assert.equal(is_session_problem(500, {}), false)
})

test('regla de errores: decide_after_save_error respeta la precedencia (CA2)', () => {
	const { decide_after_save_error } = cargar('offline/sale_save_errors.js')

	assert.equal(decide_after_save_error(error_http(422, { error_limite_credito: true, message: 'm' })).accion, 'modal_limite_credito')
	assert.equal(decide_after_save_error(error_http(422, { cobro_qr_invalido: true, message: 'm' })).accion, 'cobro_qr_invalido')

	// Cambio de comportamiento: un 500 con message ya no muestra el mensaje del back, guarda en el equipo.
	assert.deepEqual(
		decide_after_save_error(error_http(500, { message: 'Server Error' })),
		{ accion: 'guardar_en_equipo', motivo: 'error_del_servidor' }
	)
	assert.deepEqual(decide_after_save_error(error_sin_respuesta()), { accion: 'guardar_en_equipo', motivo: 'sin_respuesta' })
	assert.deepEqual(decide_after_save_error(error_http(401)), { accion: 'guardar_en_equipo', motivo: 'sesion' })

	// El resto queda como hoy.
	assert.equal(decide_after_save_error(error_http(422, { message: 'Lista inválida' })).accion, 'mensaje_del_back')
	assert.equal(decide_after_save_error(error_http(409, { message: 'Ya existe' })).accion, 'mensaje_del_back')
	assert.equal(decide_after_save_error(new TypeError('boom')).accion, 'error_inesperado')
	assert.equal(decide_after_save_error(error_http(400)).accion, 'error_generico')
})

test('regla de errores: textos del aviso y detalle corto (CA2)', () => {
	const { save_on_device_toast, short_error_detail } = cargar('offline/sale_save_errors.js')

	const del_servidor = save_on_device_toast('error_del_servidor')
	assert.ok(del_servidor.includes('quedó guardada en este equipo'), del_servidor)
	assert.ok(del_servidor.includes('no se duplica'), del_servidor)

	assert.ok(save_on_device_toast('sesion').includes('iniciar sesión'))
	assert.ok(save_on_device_toast('sin_respuesta').includes('No hubo respuesta del servidor'), 'el texto de hoy no cambia')

	const largo = short_error_detail(error_http(500, { message: 'x'.repeat(400) }))
	assert.ok(largo.length <= 300, 'mide ' + largo.length)
	assert.ok(largo.startsWith('500: '), largo)
	assert.equal(short_error_detail(error_sin_respuesta()), 'sin respuesta')
})

// ---------------------------------------------------------------------------------------------------
// CA3, CA10 (fuente) y CA11: cableado leyendo el fuente
// ---------------------------------------------------------------------------------------------------

test('cableado: el guardado y la subida usan la regla nueva (CA3)', () => {
	const guardar = fuente('mixins/vender/guardar_venta/index.js')
	assert.match(guardar, /import[^\n]*decide_after_save_error[^\n]*from/, 'guardar_venta importa decide_after_save_error')
	assert.match(guardar, /guardar_en_equipo/, 'el catch tiene la rama guardar_en_equipo')
	assert.match(guardar, /guardar_venta_offline\(offline_uuid, fecha_del_intento,/, 'pasa los datos del historial a guardar_venta_offline')
	// auth/set_online false sólo para 'sin_respuesta': todas sus apariciones están condicionadas.
	assert.match(guardar, /auth\/set_online', false/, 'sigue existiendo el set_online false de la rama sin respuesta')
	assert.match(guardar, /motivo\s*===\s*'sin_respuesta'/, 'set_online false sólo si el motivo es sin_respuesta')

	const sync = fuente('offline/sync_sales.js')
	assert.match(sync, /import[^\n]*is_session_problem[^\n]*from/, 'sync_sales importa is_session_problem')
	assert.doesNotMatch(sync, /status === 401 \|\| status === 419/, 'la expresión local de sesión ya no existe: una sola definición')
})

test('cableado: esquema de Dexie y hora de sincronización de artículos (CA10 fuente)', () => {
	const db = fuente('offline/db.js')
	assert.match(db, /version\(8\)/, 'db.js declara version(8)')
	assert.match(db, /offline_sales_history:\s*'&offline_uuid,/, 'tabla offline_sales_history con clave &offline_uuid')
	assert.match(db, /version\(7\)/, 'conserva la 7')

	assert.match(fuente('offline/sync_articles.js'), /last_articles_sync_at/, 'sync_articles guarda la hora real de sincronización')
	assert.match(fuente('offline/index.js'), /delete\('last_articles_sync_at'\)/, 'clear_offline_memory borra last_articles_sync_at')
})

test('cableado: menú, modal, badge y Vue 2 sin async/await (CA11)', () => {
	const user_info = fuente('common-vue/components/nav-vertical/UserInfo.vue')
	assert.match(user_info, /data-testid="menu-offline"/)
	assert.match(user_info, /v-b-modal="'modo-offline'"/)
	assert.ok(user_info.indexOf('menu-offline') > user_info.indexOf('menu-procesos'), 'el ítem Offline va DESPUÉS de Procesos')

	const app = fuente('App.vue')
	assert.match(app, /offline-mode\/Index/, 'App.vue registra offline-mode/Index')
	assert.match(app, /<modo-offline-modal[^>]*v-if="authenticated"/, 'se monta con v-if="authenticated"')

	assert.match(fuente('components/common/offline-mode/Index.vue'), /<b-modal[^>]*id="modo-offline"/)

	const filas = fuente('components/common/offline-mode/OfflineSales.vue')
	assert.match(filas, /paginate\(/)
	assert.match(filas, /solo_offline_uuids/)

	const ventas = fuente('views/Ventas.vue')
	assert.match(ventas, /data-testid="badge-offline"/)
	assert.match(ventas, /v-if="props\.model\.guardada_offline"/)

	// Vue 2: ningún archivo NUEVO usa async/await.
	const nuevos = [
		'offline/sale_save_errors.js',
		'offline/offline_sales_history.js',
		'offline/offline_sales_history_db.js',
		'components/common/offline-mode/Index.vue',
		'components/common/offline-mode/SyncedArticles.vue',
		'components/common/offline-mode/OfflineSales.vue',
		'components/common/offline-mode/OfflineSaleRow.vue',
	]
	nuevos.forEach(ruta => {
		const texto = fuente(ruta)
		assert.doesNotMatch(texto, /\basync\s/, ruta + ' no puede usar async')
		assert.doesNotMatch(texto, /\bawait\s/, ruta + ' no puede usar await')
	})
})

// ---------------------------------------------------------------------------------------------------
// CA4 a CA10: el historial local (funciones puras)
// ---------------------------------------------------------------------------------------------------

/** Venta tal como la arma VENDER antes de guardarla en el equipo. */
function venta_de_vender() {
	return {
		offline_uuid: 'U-1',
		total: 1500,
		capturada_at: '2026-12-09T13:05:00.000Z',
		items: [{ id: 1 }, { id: 2 }],
		adjuntos_pendientes: [{ file: { name: 'a.pdf' } }],
		log: ['paso 1'],
	}
}

test('historial: history_row_on_save no copia items, adjuntos ni log (CA4)', () => {
	const { history_row_on_save } = cargar('offline/offline_sales_history.js')

	const fila = history_row_on_save(venta_de_vender(), { motivo: 'error_del_servidor', detalle: '500: x', cliente_nombre: 'Juan' }, AHORA_ISO)

	assert.equal(fila.offline_uuid, 'U-1')
	assert.equal(fila.total, 1500)
	assert.equal(fila.capturada_at, '2026-12-09T13:05:00.000Z')
	assert.equal(fila.estado, 'pendiente')
	assert.equal(fila.intentos, 0)
	assert.equal(fila.motivo, 'error_del_servidor')
	assert.equal(fila.cliente_nombre, 'Juan')
	assert.equal(fila.sincronizada_at, null)
	assert.ok(!('items' in fila), 'sin items')
	assert.ok(!('adjuntos_pendientes' in fila), 'sin adjuntos (Files)')
	assert.ok(!('log' in fila), 'sin log')

	const sin_captura = venta_de_vender()
	delete sin_captura.capturada_at
	assert.equal(history_row_on_save(sin_captura, undefined, AHORA_ISO).capturada_at, AHORA_ISO, 'sin capturada_at usa la hora de ahora')
	assert.equal(history_row_on_save(venta_de_vender(), undefined, AHORA_ISO).motivo, 'sin_conexion', 'sin datos el motivo es sin_conexion')
})

test('historial: history_row_after_result recorre fallo, sincronizada y rechazada (CA5)', () => {
	const { history_row_on_save, history_row_after_result } = cargar('offline/offline_sales_history.js')

	const inicial = history_row_on_save(venta_de_vender(), { motivo: 'error_del_servidor', detalle: '500: x', cliente_nombre: 'Juan' }, AHORA_ISO)
	const venta_del_equipo = { offline_uuid: 'U-1', total: 1500, created_at: '2026-12-09T13:05:00.000Z' }

	const T1 = '2026-12-10T15:01:00.000Z'
	const fallo = history_row_after_result(inicial, venta_del_equipo, { tipo: 'fallo', mensaje: '500: x' }, T1)
	assert.equal(fallo.estado, 'fallo')
	assert.equal(fallo.intentos, 1)
	assert.equal(fallo.ultimo_error, '500: x')
	assert.equal(fallo.sincronizada_at, null)
	assert.equal(fallo.ultimo_intento_at, T1)

	const T2 = '2026-12-10T15:05:00.000Z'
	const ok = history_row_after_result(fallo, venta_del_equipo, { tipo: 'sincronizada', sale_id: 77, sale_num: 1203, venta_ya_existia: false }, T2)
	assert.equal(ok.estado, 'sincronizada')
	assert.equal(ok.intentos, 2)
	assert.equal(ok.sincronizada_at, T2)
	assert.equal(ok.sale_id, 77)
	assert.equal(ok.sale_num, 1203)
	assert.equal(ok.ultimo_error, null)
	assert.equal(ok.venta_ya_existia, false)

	const rechazada = history_row_after_result(inicial, venta_del_equipo, { tipo: 'rechazada', mensaje: 'lista' }, T1)
	assert.equal(rechazada.estado, 'rechazada')
	assert.equal(rechazada.ultimo_error, 'lista')

	// Una venta guardada antes de esta versión no tiene fila previa: se arma desde la venta del equipo.
	const sin_fila = history_row_after_result(undefined, { offline_uuid: 'V', created_at: '2026-12-08T10:00:00.000Z', total: 80 }, { tipo: 'fallo', mensaje: 'x' }, T1)
	assert.equal(sin_fila.offline_uuid, 'V')
	assert.equal(sin_fila.capturada_at, '2026-12-08T10:00:00.000Z')
	assert.equal(sin_fila.motivo, 'desconocido')
	assert.equal(sin_fila.total, 80)
})

/** Fixture de CA6: ventas en el equipo y su historial. */
function fixture_del_modal() {
	const venta = (uuid, capturada, extra) => Object.assign({ offline_uuid: uuid, capturada_at: capturada, created_at: capturada, total: 100, owner_id_local: 5 }, extra || {})
	const fila = (uuid, estado, capturada, extra) => Object.assign({
		offline_uuid: uuid, estado, capturada_at: capturada, owner_id_local: 5, total: 100,
		motivo: 'error_del_servidor', cliente_nombre: 'Cliente ' + uuid, sincronizada_at: null,
	}, extra || {})
	return {
		equipo: [
			venta('A', '2026-12-10T13:00:00.000Z'),
			venta('B', '2026-12-10T12:00:00.000Z', { fallos_de_servidor: 2 }),
			venta('C', '2026-12-10T11:00:00.000Z', { rechazada_at: '2026-12-10T11:30:00.000Z', rechazo_mensaje: 'lista' }),
			venta('D', '2026-12-10T10:00:00.000Z'),
			venta('E', '2026-12-10T09:00:00.000Z', { owner_id_local: 9 }),
		],
		historial: [
			fila('A', 'pendiente', '2026-12-10T13:00:00.000Z'),
			fila('B', 'fallo', '2026-12-10T12:00:00.000Z'),
			fila('C', 'rechazada', '2026-12-10T11:00:00.000Z'),
			fila('F', 'sincronizada', '2026-12-08T10:00:00.000Z', { sincronizada_at: '2026-12-09T20:00:00.000Z', sale_num: 900 }),
			fila('G', 'pendiente', '2026-12-07T10:00:00.000Z'),
		],
	}
}

test('historial: build_modal_rows y summarize_rows usan db.sales como verdad (CA6)', () => {
	const { build_modal_rows, summarize_rows } = cargar('offline/offline_sales_history.js')
	const { equipo, historial } = fixture_del_modal()

	const filas = build_modal_rows(equipo, historial, 5)
	const por_uuid = {}
	filas.forEach(f => { por_uuid[f.offline_uuid] = f })

	assert.equal(por_uuid.A.estado, 'pendiente')
	assert.equal(por_uuid.B.estado, 'fallo')
	assert.equal(por_uuid.C.estado, 'rechazada')
	assert.equal(por_uuid.D.estado, 'pendiente')
	assert.equal(por_uuid.D.motivo, 'desconocido', 'sin fila de historial el motivo es desconocido')
	assert.equal(por_uuid.F.estado, 'sincronizada')
	assert.equal(por_uuid.G.estado, 'sincronizada_sin_detalle', 'pendiente en el historial pero ya no está en el equipo')
	assert.ok(!('E' in por_uuid), 'la venta de otro dueño no se muestra')

	assert.deepEqual(filas.map(f => f.offline_uuid), ['A', 'B', 'C', 'D', 'F', 'G'], 'primero las del equipo (captura desc), después el resto')
	assert.deepEqual(['A', 'B', 'C', 'D', 'F', 'G'].map(u => por_uuid[u].puede_sincronizar), [true, true, true, true, false, false])
	assert.deepEqual(['A', 'B', 'C', 'D', 'F', 'G'].map(u => por_uuid[u].en_equipo), [true, true, true, true, false, false])

	assert.deepEqual(summarize_rows(filas), { pendientes: 2, con_error: 1, rechazadas: 1, sincronizadas: 2, en_equipo: 4 })
})

test('historial: paginate de a 20 y acota la página (CA7)', () => {
	const { paginate } = cargar('offline/offline_sales_history.js')
	const filas = Array.from({ length: 45 }, (_, i) => i + 1)

	const p1 = paginate(filas, 1)
	assert.equal(p1.filas.length, 20)
	assert.equal(p1.filas[0], 1)
	assert.equal(p1.filas[19], 20)
	assert.equal(p1.total_paginas, 3)
	assert.equal(p1.total, 45)

	const p3 = paginate(filas, 3)
	assert.deepEqual(p3.filas, [41, 42, 43, 44, 45])

	assert.equal(paginate(filas, 9).pagina, 3)
	assert.equal(paginate(filas, 0).pagina, 1)

	const vacia = paginate([], 1)
	assert.deepEqual(vacia.filas, [])
	assert.equal(vacia.total_paginas, 1)
	assert.equal(vacia.pagina, 1)
})

test('historial: uuids_to_purge conserva 90 días, 1000 filas y lo que sigue en el equipo (CA8)', () => {
	const { uuids_to_purge } = cargar('offline/offline_sales_history.js')
	const hace = dias => new Date(AHORA - dias * DIA).toISOString()
	const sync = (uuid, dias) => ({ offline_uuid: uuid, estado: 'sincronizada', capturada_at: hace(dias), sincronizada_at: hace(dias) })

	const historial = [
		sync('vieja-91', 91),
		sync('reciente-89', 89),
		sync('en-equipo-200', 200),
		{ offline_uuid: 'pend', estado: 'pendiente', capturada_at: hace(300), sincronizada_at: null },
		{ offline_uuid: 'fallo', estado: 'fallo', capturada_at: hace(300), sincronizada_at: null },
		{ offline_uuid: 'rech', estado: 'rechazada', capturada_at: hace(300), sincronizada_at: null },
	]
	const purga = uuids_to_purge(historial, ['en-equipo-200'], AHORA)
	assert.deepEqual(purga.slice().sort(), ['vieja-91'])

	// 1005 sincronizadas recientes (todas de menos de 90 días): se purgan las 5 más viejas.
	const muchas = Array.from({ length: 1005 }, (_, i) => sync('m-' + i, 1 + i / 100))
	const purga_muchas = uuids_to_purge(muchas, [], AHORA)
	assert.equal(purga_muchas.length, 5)
	const mas_viejas = muchas.slice().sort((a, b) => Date.parse(a.sincronizada_at) - Date.parse(b.sincronizada_at)).slice(0, 5).map(f => f.offline_uuid)
	assert.deepEqual(purga_muchas.slice().sort(), mas_viejas.sort())
})

test('historial: filter_sales_to_upload extrae el filtro de la subida y suma solo_offline_uuids (CA9)', () => {
	const { filter_sales_to_upload } = cargar('offline/offline_sales_history.js')

	const enfriando = new Date(AHORA + 2 * MINUTO).toISOString()
	const ventas = [
		{ offline_uuid: 'normal', owner_id_local: 5 },
		{ offline_uuid: 'rechazada', owner_id_local: 5, rechazada_at: '2026-12-10T10:00:00.000Z' },
		{ offline_uuid: 'rechazada-en-pausa', owner_id_local: 5, rechazada_at: '2026-12-10T10:00:00.000Z', reintentar_despues_de: enfriando },
		{ offline_uuid: 'en-pausa', owner_id_local: 5, reintentar_despues_de: enfriando },
		{ offline_uuid: 'otro-dueno', owner_id_local: 9 },
		{ offline_uuid: 'sin-dueno' },
	]
	const uuids = lista => lista.map(v => v.offline_uuid)

	// Sin opciones: todas las del dueño (rechazadas y en pausa incluidas), más las que no traen dueño.
	assert.deepEqual(uuids(filter_sales_to_upload(ventas, undefined, 5, AHORA)), ['normal', 'rechazada', 'rechazada-en-pausa', 'en-pausa', 'sin-dueno'])

	// Con omitir_rechazadas: saca la rechazada y las que están en pausa.
	assert.deepEqual(uuids(filter_sales_to_upload(ventas, { omitir_rechazadas: true }, 5, AHORA)), ['normal', 'sin-dueno'])

	// Pedido manual de una: sólo esa, aunque esté rechazada y en pausa.
	assert.deepEqual(uuids(filter_sales_to_upload(ventas, { solo_offline_uuids: ['rechazada-en-pausa'], omitir_rechazadas: true }, 5, AHORA)), ['rechazada-en-pausa'])

	// Una de otro dueño nunca, ni pidiéndola por uuid.
	assert.deepEqual(uuids(filter_sales_to_upload(ventas, { solo_offline_uuids: ['otro-dueno'] }, 5, AHORA)), [])

	// Sin dueño de sesión (owner_id vacío) no se filtra por dueño.
	assert.equal(filter_sales_to_upload(ventas, undefined, null, AHORA).length, 6)
})

test('historial: articles_sync_text, motivo_label y estado_label (CA10 texto)', () => {
	const { articles_sync_text, motivo_label, estado_label } = cargar('offline/offline_sales_history.js')

	// La hora sale en hora local de la máquina: se arma la fecha con componentes locales.
	const sync_at = new Date(2026, 11, 9, 14, 5, 0).toISOString()
	const con_hora = articles_sync_text({ cantidad: 1200, sync_at, marca: null, modo_activo: true })
	assert.ok(con_hora.includes('09/12/2026 a las 14:05'), con_hora)

	const aproximada = articles_sync_text({ cantidad: 1200, sync_at: null, marca: '2026-12-09 14:05:00', modo_activo: true })
	assert.ok(aproximada.includes('aprox.'), aproximada)

	const nunca = articles_sync_text({ cantidad: 0, sync_at: null, marca: null, modo_activo: true })
	assert.ok(nunca.includes('Nunca se sincronizaron en esta computadora'), nunca)

	assert.equal(motivo_label('sin_conexion'), 'Sin conexión')
	assert.equal(motivo_label('error_del_servidor'), 'Error del servidor')
	assert.equal(motivo_label('sesion'), 'Sesión vencida')
	assert.equal(motivo_label('desconocido'), 'Desconocido')
	assert.equal(estado_label('pendiente'), 'Pendiente')
	assert.equal(estado_label('rechazada'), 'Rechazada')
	assert.equal(estado_label('sincronizada'), 'Sincronizada')
})
