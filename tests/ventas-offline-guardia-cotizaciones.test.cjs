// Misión ventas-offline-ante-errores, ronda 2: la guardia de cotizaciones por artículo
// (utils/guardia_cotizaciones_articulos.js) frena el POST /sale cuando su GET previo falla. Como el
// POST nunca salió, la venta no se guardó: si la falla fue de servidor/red/sesión tiene que caer al
// equipo (mismo offline_uuid). Y un POST cancelado por cambio de pantalla también cae al equipo.
//   node --test tests/ventas-offline-guardia-cotizaciones.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Error de axios con respuesta. */
function error_http(status, data) {
	return { isAxiosError: true, message: 'Request failed with status code ' + status, response: { status, data: data || {} } }
}

/**
 * Instancia de axios mínima: guarda el interceptor de request y contesta el GET de la guardia con lo
 * que diga `respuesta_del_get` (una función que devuelve una promesa).
 */
function instancia_falsa(respuesta_del_get) {
	const instancia = {
		interceptor: null,
		interceptors: { request: { use(fn) { instancia.interceptor = fn } } },
		get: (url, opciones) => { instancia.ultimo_get = { url, opciones }; return respuesta_del_get() },
	}
	return instancia
}

/** Corre la guardia sobre un POST /api/sale con cotización de origen y devuelve la promesa. */
function pasar_por_la_guardia(respuesta_del_get) {
	const { instalar_guardia_cotizaciones } = cargar('utils/guardia_cotizaciones_articulos.js')
	const instancia = instancia_falsa(respuesta_del_get)
	instalar_guardia_cotizaciones(instancia)
	return instancia.interceptor({ url: '/api/sale', method: 'post', data: { cotizacion_origen: 1 } })
}

/** Atrapa el rechazo de la guardia. */
function error_de_la_guardia(respuesta_del_get) {
	return pasar_por_la_guardia(respuesta_del_get).then(
		() => assert.fail('la guardia tenía que frenar'),
		err => err
	)
}

test('guardia: si su GET falla por servidor, red o sesión, la venta cae al equipo', async () => {
	const { reason_to_save_on_device, decide_after_save_error } = cargar('offline/sale_save_errors.js')

	const caso = async (falla, esperado) => {
		const err = await error_de_la_guardia(() => Promise.reject(falla))
		assert.equal(reason_to_save_on_device(err), esperado)
		assert.equal(decide_after_save_error(err).accion, 'guardar_en_equipo')
	}
	await caso(error_http(500), 'error_del_servidor')
	await caso(error_http(502), 'error_del_servidor')
	await caso(error_http(503, { error: 'sistema_actualizando' }), 'error_del_servidor')
	await caso(error_http(429), 'error_del_servidor')
	await caso(error_http(401), 'sesion')
	await caso({ isAxiosError: true, message: 'Network Error' }, 'sin_respuesta')
})

test('guardia: si el servidor responde pero no conserva cotizaciones, NO va al equipo', async () => {
	const { reason_to_save_on_device, decide_after_save_error } = cargar('offline/sale_save_errors.js')

	// El servidor contestó OK pero dice que no soporta las cotizaciones.
	const sin_soporte = await error_de_la_guardia(() => Promise.resolve({ data: { supported: false } }))
	assert.equal(reason_to_save_on_device(sin_soporte), null)
	assert.equal(decide_after_save_error(sin_soporte).accion, 'error_inesperado')

	// Un 404 (API vieja sin el endpoint) tampoco: es de esquema, no de servidor caído.
	const sin_endpoint = await error_de_la_guardia(() => Promise.reject(error_http(404)))
	assert.equal(reason_to_save_on_device(sin_endpoint), null)
})

test('guardia: la guardia deja pasar el POST cuando el servidor la soporta', async () => {
	const config = await pasar_por_la_guardia(() => Promise.resolve({ data: { supported: true } }))
	assert.equal(config.url, '/api/sale')
})

test('POST cancelado por cambio de pantalla: cae al equipo con aviso de que no se duplica', () => {
	const { reason_to_save_on_device, decide_after_save_error, save_on_device_toast } = cargar('offline/sale_save_errors.js')
	// Lo que rechaza axios al cancelar: un objeto Cancel, sin isAxiosError.
	const cancelado = { __CANCEL__: true, message: 'cancelado por navegación' }

	assert.equal(reason_to_save_on_device(cancelado), 'cancelada')
	assert.deepEqual(decide_after_save_error(cancelado), { accion: 'guardar_en_equipo', motivo: 'cancelada' })
	const texto = save_on_device_toast('cancelada')
	assert.ok(texto.includes('quedó guardada en este equipo'), texto)
	assert.ok(texto.includes('no se duplica'), texto)
})

test('subida desde el equipo con la guardia fallando: queda como fallo reintentable, no rechazada', async () => {
	const ventas = [{ id: 1, offline_uuid: 'u-1', total: 100, created_at: '2026-11-01T20:00:00Z' }]
	const filas = ventas.map(v => Object.assign({}, v))
	const db = {
		sales: {
			toArray: () => Promise.resolve(filas.map(f => Object.assign({}, f))),
			update(id, campos) { Object.assign(filas.find(f => f.id === id), campos); return Promise.resolve(1) },
			delete() { return Promise.resolve() },
		},
	}
	const modulo = cargar('offline/sync_sales.js', {
		'./db': { __esModule: true, default: db },
		'moment': { __esModule: true, default: () => ({ format: () => '01/11/2026 21:00' }) },
	}).default
	const guardia_fallando = await error_de_la_guardia(() => Promise.reject(error_http(503)))
	const contexto = Object.assign({}, modulo.methods, {
		$toast: { error() {}, warning() {}, success() {} },
		$store: { commit() {} },
		$api: { post: () => Promise.reject(guardia_fallando) },
		owner_id: null,
		price: v => String(v),
	})
	await contexto.subir_ventas_del_equipo()
	assert.equal(filas.length, 1, 'la venta sigue en el equipo')
	assert.equal(filas[0].rechazada_at, undefined, 'no es un rechazo')
	assert.equal(filas[0].fallos_de_servidor, 1)
	assert.ok(filas[0].reintentar_despues_de, 'queda con su pausa de reintento')
})

test('guardia: su GET calla los toasts globales y hereda skip_navigation_cancel del pedido original', async () => {
	const { instalar_guardia_cotizaciones } = cargar('utils/guardia_cotizaciones_articulos.js')
	const instancia = instancia_falsa(() => Promise.resolve({ data: { supported: true } }))
	instalar_guardia_cotizaciones(instancia)

	await instancia.interceptor({ url: '/api/sale', method: 'post', data: { cotizacion_origen: 1 } })
	assert.equal(instancia.ultimo_get.opciones.skip_global_error_event, true)
	assert.equal(instancia.ultimo_get.opciones.skip_global_validation_toast, true)
	assert.equal(instancia.ultimo_get.opciones.skip_navigation_cancel, false)

	await instancia.interceptor({ url: '/api/sale', method: 'post', data: { cotizacion_origen: 1 }, skip_navigation_cancel: true })
	assert.equal(instancia.ultimo_get.opciones.skip_navigation_cancel, true, 'la subida en segundo plano no se corta')
})

test('guardar en el equipo con motivo cancelada limpia Vender sin redirigir', () => {
	const fs = require('node:fs')
	const fuente = fs.readFileSync(require('node:path').join(__dirname, '..', 'src/mixins/vender/guardar_venta/index.js'), 'utf8')
	assert.match(fuente, /resetear_vender\(online = true, redirigir = true\)/)
	assert.match(fuente, /if \(redirigir\) \{\s*this\.redirect_a_remito\(\)/)
	assert.match(fuente, /resetear_vender\(false, !\(datos_del_historial && datos_del_historial\.motivo === 'cancelada'\)\)/)
})

test('guardia: el error lleva el config del pedido original (para que main.js respete skip_global_error_event) y no parece de axios', async () => {
	const { instalar_guardia_cotizaciones } = cargar('utils/guardia_cotizaciones_articulos.js')
	const config = { url: '/api/sale', method: 'post', data: { cotizacion_origen: 1 }, skip_global_error_event: true }

	for (const get of [() => Promise.reject(error_http(500)), () => Promise.resolve({ data: { supported: false } })]) {
		const instancia = instancia_falsa(get)
		instalar_guardia_cotizaciones(instancia)
		const err = await instancia.interceptor(config).then(() => assert.fail('tenía que frenar'), e => e)
		assert.equal(err.config, config)
		assert.equal(err.config.skip_global_error_event, true)
		assert.equal(err.response, undefined)
		assert.equal(err.isAxiosError, undefined)
	}
})
