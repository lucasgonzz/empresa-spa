// Misión meta-campanas-agente — empresa-api devuelve 502 con {retomable:false} cuando el admin rechazó la clave
// (401 o 403). Eso no es un corte de red: reintentar no sirve y pedirle al dueño que "retome" tampoco.
//   - 502 {retomable:false}: sin reintentos, código `configuracion`, no retomable, mensaje para escribir a soporte.
//   - 502 sin cuerpo o con {retomable:true}: sigue siendo retomable y se reintenta como antes.
// La API se simula con un objeto `api` falso; ningún test sale a la red.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const MB = 1024 * 1024
const BASE = '/api/meta-videos'
const MENSAJE = 'No pudimos conectar con el servicio de videos. Escribinos a soporte.'

/** Archivo de prueba con bytes deterministas. */
function crear_archivo(bytes) {
	const contenido = Buffer.alloc(bytes)
	for (let i = 0; i < bytes; i++) {
		contenido[i] = (i * 7 + (i >> 10)) % 251
	}
	return new File([contenido], 'crudo.mp4', { type: 'video/mp4', lastModified: 1700000000000 })
}

/** Un localStorage en memoria. */
function almacen_falso() {
	const datos = {}
	return {
		datos,
		getItem: clave => (Object.prototype.hasOwnProperty.call(datos, clave) ? datos[clave] : null),
		setItem: (clave, valor) => { datos[clave] = String(valor) },
		removeItem: clave => { delete datos[clave] },
	}
}

/** Error con la forma del de axios. */
function error_http(status, data) {
	const error = new Error('Request failed with status code ' + status)
	error.response = data === undefined ? { status } : { status, data }
	return error
}

/** API falsa: alta normal y la parte falla con lo que devuelva `parte()`. */
function api_falsa(parte) {
	return {
		get() { return Promise.reject(error_http(404)) },
		post(url, cuerpo) {
			if (url === BASE) {
				return Promise.resolve({ data: { video: { uuid: cuerpo.uuid, estado: 'subiendo' }, parte_bytes: 5 * MB, partes_totales: 3, partes_recibidas: [] } })
			}
			if (/\/partes$/.test(url)) {
				return Promise.reject(parte())
			}
			return Promise.resolve({ data: { video: { estado: 'en_cola' }, estado: 'en_cola' } })
		},
	}
}

test('clave: un 502 con retomable:false no se reintenta y no es retomable', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	let intentos = 0
	const api = api_falsa(() => { intentos += 1; return error_http(502, { error: 'El admin rechazó la clave', retomable: false }) })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(), espera_ms: 0 }).then(
		() => assert.fail('tenía que cortarse'),
		error => {
			assert.equal(intentos, 1)
			assert.equal(error.codigo, 'configuracion')
			assert.equal(error.retomable, false)
			assert.equal(error.message, MENSAJE)
		}
	)
})

test('clave: clasificar_error de un 502 retomable:false da configuracion con el mensaje de soporte', () => {
	const { clasificar_error } = cargar('utils/subida_por_partes.js')
	const clasificado = clasificar_error(error_http(502, { error: 'x', retomable: false }), 'u-1')
	assert.equal(clasificado.codigo, 'configuracion')
	assert.equal(clasificado.retomable, false)
	assert.equal(clasificado.message, MENSAJE)
})

test('clave: un 502 sin cuerpo sigue siendo retomable y se reintenta', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	let intentos = 0
	const api = api_falsa(() => { intentos += 1; return error_http(502) })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(), espera_ms: 0 }).then(
		() => assert.fail('tenía que cortarse'),
		error => {
			assert.ok(intentos > 1)
			assert.equal(error.codigo, 'retomable')
			assert.equal(error.retomable, true)
		}
	)
})

test('clave: un 502 con retomable:true sigue siendo retomable', () => {
	const { clasificar_error } = cargar('utils/subida_por_partes.js')
	const clasificado = clasificar_error(error_http(502, { error: 'El admin no respondió', retomable: true }), 'u-2')
	assert.equal(clasificado.codigo, 'retomable')
	assert.equal(clasificado.retomable, true)
})
