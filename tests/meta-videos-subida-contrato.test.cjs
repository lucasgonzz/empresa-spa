// Misión meta-campanas-agente, etapa E4 (empresa-spa) — detalles del contrato real de empresa-api (CONTRATO-SPA-E4.md)
// que el test principal (meta-videos-subida.test.cjs, E4-CA9) no cubre:
//   - GET /{uuid} y POST / devuelven la fila dentro de `video` ({video:{estado}, parte_bytes, partes_recibidas}).
//   - Un alta que vuelve con `video.estado === 'abandonado'` obliga a empezar con un uuid nuevo.
//   - `completar` con 409 {faltan:[2], code:'faltan_partes'}: se vuelven a mandar esas partes y se completa de nuevo.
//   - Una parte con 404 (el admin no conoce el uuid) no se reintenta: hay que empezar de nuevo con otro uuid.
// La API se simula con un objeto `api` falso; ningún test sale a la red.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const MB = 1024 * 1024
const BASE = '/api/meta-videos'

/** Archivo de prueba con bytes deterministas. */
function crear_archivo(bytes) {
	const contenido = Buffer.alloc(bytes)
	for (let i = 0; i < bytes; i++) {
		contenido[i] = (i * 7 + (i >> 10)) % 251
	}
	return new File([contenido], 'crudo.mp4', { type: 'video/mp4', lastModified: 1700000000000 })
}

/** Un localStorage en memoria. */
function almacen_falso(inicial) {
	const datos = Object.assign({}, inicial || {})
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
	error.response = { status, data: data || {} }
	return error
}

/** Pendiente guardado para el archivo de prueba. */
function pendiente(uuid) {
	return { meta_video_subida_pendiente: JSON.stringify({ uuid, nombre: 'crudo.mp4', tamano: 12 * MB, lastModified: 1700000000000 }) }
}

/**
 * API falsa con las respuestas del contrato.
 *
 * @param {object} config get (respuesta de GET /{uuid}), alta (respuesta de POST /), completar (función por llamada), parte (función por intento)
 */
function api_falsa(config) {
	const llamadas = []
	const indices_subidos = []
	let completares = 0
	return {
		llamadas,
		indices_subidos,
		get completares() { return completares },
		get(url) {
			llamadas.push({ metodo: 'get', url })
			return config.get ? Promise.resolve({ data: config.get }) : Promise.reject(error_http(404))
		},
		post(url, cuerpo) {
			llamadas.push({ metodo: 'post', url, cuerpo })
			if (url === BASE) {
				return Promise.resolve({ data: config.alta || { video: { uuid: cuerpo.uuid, estado: 'subiendo' }, parte_bytes: 5 * MB, partes_totales: 3, partes_recibidas: [] } })
			}
			if (/\/partes$/.test(url)) {
				const indice = Number(cuerpo.get('indice'))
				if (config.parte) {
					const falla = config.parte(indice)
					if (falla) return Promise.reject(falla)
				}
				indices_subidos.push(indice)
				return Promise.resolve({ data: { indice, recibidas: indices_subidos.length } })
			}
			completares += 1
			return config.completar ? config.completar(completares) : Promise.resolve({ data: { video: { estado: 'en_cola' }, estado: 'en_cola', sha256: 'a'.repeat(64) } })
		},
	}
}

test('contrato: GET /{uuid} trae el estado dentro de `video` y sólo se suben los índices que faltan', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	const uuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
	const api = api_falsa({ get: { video: { uuid, estado: 'subiendo' }, parte_bytes: 5 * MB, partes_totales: 3, partes_recibidas: [0, 1], editado: null, nota: null } })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(pendiente(uuid)), espera_ms: 0 }).then(() => {
		assert.deepEqual(api.indices_subidos, [2])
	})
})

test('contrato: un video que el GET informa en_cola dentro de `video` no sube nada', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	const uuid = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
	const api = api_falsa({ get: { video: { uuid, estado: 'en_cola' }, parte_bytes: 5 * MB, partes_totales: 3, partes_recibidas: [0, 1, 2] } })
	const almacen = almacen_falso(pendiente(uuid))
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen, espera_ms: 0 }).then(() => {
		assert.deepEqual(api.indices_subidos, [])
		assert.deepEqual(almacen.datos, {})
	})
})

test('contrato: un GET con video.estado abandonado se rechaza como abandonado', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	const uuid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
	const api = api_falsa({ get: { video: { uuid, estado: 'abandonado' }, parte_bytes: 5 * MB, partes_totales: 3, partes_recibidas: [0] } })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(pendiente(uuid)), espera_ms: 0 }).then(
		() => assert.fail('tenía que rechazar'),
		error => {
			assert.equal(error.codigo, 'abandonado')
			assert.deepEqual(api.indices_subidos, [])
		}
	)
})

test('contrato: un alta que vuelve con video.estado abandonado se rechaza y no sube partes', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	const api = api_falsa({ alta: { video: { uuid: 'x', estado: 'abandonado' }, parte_bytes: 5 * MB, partes_totales: 3, partes_recibidas: [] } })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(), espera_ms: 0 }).then(
		() => assert.fail('tenía que rechazar'),
		error => {
			assert.equal(error.codigo, 'abandonado')
			assert.deepEqual(api.indices_subidos, [])
		}
	)
})

test('contrato: completar con 409 faltan:[2] vuelve a mandar esas partes y completa de nuevo', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	const api = api_falsa({
		completar: intento => (intento === 1
			? Promise.reject(error_http(409, { error: 'Faltan partes', faltan: [2], code: 'faltan_partes' }))
			: Promise.resolve({ data: { video: { estado: 'en_cola' }, estado: 'en_cola', sha256: 'a'.repeat(64) } })),
	})
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(), espera_ms: 0 }).then(() => {
		// Las tres partes, y después la que el admin dijo que faltaba, otra vez.
		assert.deepEqual(api.indices_subidos, [0, 1, 2, 2])
		assert.equal(api.completares, 2)
	})
})

test('contrato: una parte con 404 no se reintenta y pide empezar de nuevo con otro uuid', () => {
	const { subir_video } = cargar('utils/subida_por_partes.js')
	let intentos = 0
	const api = api_falsa({ parte: () => { intentos += 1; return error_http(404, { error: 'No existe' }) } })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen: almacen_falso(), espera_ms: 0 }).then(
		() => assert.fail('tenía que cortarse'),
		error => {
			assert.equal(intentos, 1)
			assert.equal(error.codigo, 'abandonado')
		}
	)
})
