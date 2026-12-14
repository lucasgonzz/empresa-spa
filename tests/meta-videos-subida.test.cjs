// Misión meta-campanas-agente, etapa E4 (empresa-spa) — criterio E4-CA9 del PLAN.
//
// Fija la subida por partes y retomable de un video crudo desde el Asistente (src/utils/subida_por_partes.js):
//   - un archivo de 12 MB se parte en 3 (5 + 5 + 2 MB), con índice 0-based (0, 1, 2);
//   - cada parte viaja con su sha256 (el servidor lo vuelve a calcular y compara);
//   - ante un error en la parte 2 (índice 1) la subida se corta con un error «retomable»
//     y queda guardado en localStorage {uuid, nombre, tamano, lastModified};
//   - al volver a elegir el mismo archivo se consulta GET meta-videos/{uuid} y sólo se suben las partes que faltan
//     (con `partes_recibidas: [0, 1]` sube únicamente el índice 2).
//
// Contrato con empresa-api (sanctum, sólo el dueño), prefijo `/api/meta-videos`:
//   POST /                 {uuid, nombre_archivo, bytes, mime, etapa?, guion?, meta_guion_id?}
//                          -> {video, parte_bytes, partes_totales, partes_recibidas}
//   POST /{uuid}/partes    multipart: indice, sha256, parte
//   POST /{uuid}/completar
//   GET  /{uuid}           -> {estado, partes_recibidas, ...}
//   Errores: 502 {error, retomable:true} (se reintenta / se retoma), 503 {error} (todavía no disponible).
//
// La API se simula con un objeto `api` falso con get/post (el módulo la recibe por parámetro): ningún test sale a la red.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const MB = 1024 * 1024
const BASE = '/api/meta-videos'

/** Carga el módulo bajo prueba (falla con ENOENT mientras no exista). */
function modulo() {
	return cargar('utils/subida_por_partes.js')
}

/**
 * Crea un archivo de prueba con bytes deterministas (así cada parte tiene un sha distinto).
 *
 * @param {number} bytes Tamaño en bytes.
 * @param {string} nombre Nombre del archivo.
 * @param {number} ultima_modificacion Valor de lastModified.
 * @returns {File}
 */
function crear_archivo(bytes, nombre = 'crudo.mp4', ultima_modificacion = 1700000000000) {
	const contenido = Buffer.alloc(bytes)
	for (let i = 0; i < bytes; i++) {
		contenido[i] = (i * 7 + (i >> 10)) % 251
	}
	return new File([contenido], nombre, { type: 'video/mp4', lastModified: ultima_modificacion })
}

/** sha256 hexadecimal de un trozo del archivo, calculado con node:crypto (la referencia del test). */
function sha_esperado(archivo, desde, hasta) {
	return archivo.slice(desde, hasta).arrayBuffer().then(contenido => crypto.createHash('sha256').update(Buffer.from(contenido)).digest('hex'))
}

/** Un localStorage en memoria (el módulo lo recibe como `almacen`). */
function almacen_falso() {
	const datos = {}
	return {
		datos,
		getItem: clave => (Object.prototype.hasOwnProperty.call(datos, clave) ? datos[clave] : null),
		setItem: (clave, valor) => { datos[clave] = String(valor) },
		removeItem: clave => { delete datos[clave] },
	}
}

/** El error que arma axios ante una respuesta con status fuera de 2xx. */
function error_http(status, data) {
	const error = new Error('Request failed with status code ' + status)
	error.response = { status, data: data || {} }
	return error
}

/**
 * API falsa: registra cada llamada y responde según la configuración.
 *
 * @param {object} config
 *   - estado: lo que devuelve GET /{uuid} ({estado, partes_recibidas}) o una función que lo arma; null = 404
 *   - fallar_parte: (indice, intento_de_esa_parte) => status|null; si devuelve un status, esa parte falla con él
 *   - crear: sobrescribe la respuesta de POST / (función que devuelve {status, data} o lanza)
 */
function api_falsa(config = {}) {
	const llamadas = []
	const partes_subidas = []
	const intentos_por_parte = {}
	return {
		llamadas,
		partes_subidas,
		intentos_por_parte,
		get(url) {
			llamadas.push({ metodo: 'get', url })
			const estado = typeof config.estado === 'function' ? config.estado() : config.estado
			if (!estado) {
				return Promise.reject(error_http(404, { error: 'No existe' }))
			}
			return Promise.resolve({ data: estado })
		},
		post(url, cuerpo) {
			llamadas.push({ metodo: 'post', url, cuerpo })
			if (url === BASE) {
				if (config.crear) {
					return Promise.resolve(config.crear(cuerpo)).then(res => res)
				}
				const partes_totales = Math.ceil(cuerpo.bytes / (5 * MB))
				return Promise.resolve({ data: { video: { uuid: cuerpo.uuid, estado: 'subiendo' }, parte_bytes: 5 * MB, partes_totales, partes_recibidas: [] } })
			}
			if (/\/partes$/.test(url)) {
				const indice = Number(cuerpo.get('indice'))
				intentos_por_parte[indice] = (intentos_por_parte[indice] || 0) + 1
				const status = config.fallar_parte ? config.fallar_parte(indice, intentos_por_parte[indice]) : null
				if (status) {
					return Promise.reject(error_http(status, status === 502 ? { error: 'El admin no respondió', retomable: true } : { error: 'No disponible' }))
				}
				partes_subidas.push({ url, indice, sha256: cuerpo.get('sha256'), parte: cuerpo.get('parte') })
				return Promise.resolve({ data: { indice, recibidas: partes_subidas.length } })
			}
			if (/\/completar$/.test(url)) {
				return Promise.resolve({ data: { video: { estado: 'en_cola' } } })
			}
			return Promise.reject(error_http(404))
		},
	}
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

test('E4-CA9: 12 MB se parten en 3 partes (5 + 5 + 2 MB) con índice 0-based', () => {
	const { partir_en_partes } = modulo()
	const partes = partir_en_partes(12 * MB, 5 * MB)
	assert.equal(partes.length, 3)
	assert.deepEqual(partes.map(p => p.indice), [0, 1, 2])
	assert.deepEqual(partes.map(p => p.bytes), [5 * MB, 5 * MB, 2 * MB])
	assert.deepEqual(partes.map(p => [p.desde, p.hasta]), [[0, 5 * MB], [5 * MB, 10 * MB], [10 * MB, 12 * MB]])
})

test('E4-CA9: el uuid es v4, con crypto.randomUUID o con un respaldo cuando no existe', () => {
	const { generar_uuid } = modulo()
	assert.match(generar_uuid(), UUID_V4)
	// Sin randomUUID (navegador viejo o contexto sin https): se arma a mano con getRandomValues.
	const sin_random_uuid = { getRandomValues: crypto.webcrypto.getRandomValues.bind(crypto.webcrypto) }
	const a = generar_uuid(sin_random_uuid)
	const b = generar_uuid(sin_random_uuid)
	assert.match(a, UUID_V4)
	assert.match(b, UUID_V4)
	assert.notEqual(a, b)
})

test('E4-CA9: sube 12 MB en 3 partes, cada una con su sha256, y completa', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const api = api_falsa()
	const almacen = almacen_falso()
	const avances = []
	return subir_video({ api, archivo, almacen, espera_ms: 0, etapa: 'frio', guion: 'Hook de 3 segundos', al_avanzar: (hechas, total) => avances.push([hechas, total]) })
		.then(() => {
			const alta = api.llamadas.find(l => l.metodo === 'post' && l.url === BASE)
			assert.ok(alta, 'tiene que dar de alta el video')
			assert.match(alta.cuerpo.uuid, UUID_V4)
			assert.equal(alta.cuerpo.nombre_archivo, 'crudo.mp4')
			assert.equal(alta.cuerpo.bytes, 12 * MB)
			assert.equal(alta.cuerpo.mime, 'video/mp4')
			assert.equal(alta.cuerpo.etapa, 'frio')
			assert.equal(alta.cuerpo.guion, 'Hook de 3 segundos')
			assert.deepEqual(api.partes_subidas.map(p => p.indice), [0, 1, 2])
			api.partes_subidas.forEach(p => assert.equal(p.url, BASE + '/' + alta.cuerpo.uuid + '/partes'))
			return Promise.all([sha_esperado(archivo, 0, 5 * MB), sha_esperado(archivo, 5 * MB, 10 * MB), sha_esperado(archivo, 10 * MB, 12 * MB)]).then(esperados => {
				assert.deepEqual(api.partes_subidas.map(p => p.sha256), esperados)
				assert.equal(new Set(esperados).size, 3, 'las tres partes tienen contenido distinto')
			})
		})
		.then(() => {
			assert.deepEqual(api.partes_subidas.map(p => p.parte.size), [5 * MB, 5 * MB, 2 * MB])
			const ultima = api.llamadas[api.llamadas.length - 1]
			assert.match(ultima.url, /\/completar$/)
			assert.deepEqual(avances[avances.length - 1], [3, 3])
			// Terminada la subida ya no hay nada que retomar.
			assert.deepEqual(almacen.datos, {})
		})
})

test('E4-CA9: mientras sube, deja en localStorage {uuid, nombre, tamano, lastModified}', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const almacen = almacen_falso()
	const api = api_falsa({ fallar_parte: indice => (indice === 1 ? 502 : null) })
	return subir_video({ api, archivo, almacen, espera_ms: 0, al_avanzar: () => {} }).then(
		() => assert.fail('tenía que cortarse'),
		() => {
			const claves = Object.keys(almacen.datos)
			assert.equal(claves.length, 1)
			const guardado = JSON.parse(almacen.datos[claves[0]])
			assert.match(guardado.uuid, UUID_V4)
			assert.equal(guardado.nombre, 'crudo.mp4')
			assert.equal(guardado.tamano, 12 * MB)
			assert.equal(guardado.lastModified, 1700000000000)
		}
	)
})

test('E4-CA9: con un error 502 en la parte 2 se corta como retomable y no completa', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const almacen = almacen_falso()
	const api = api_falsa({ fallar_parte: indice => (indice === 1 ? 502 : null) })
	return subir_video({ api, archivo, almacen, espera_ms: 0, al_avanzar: () => {} }).then(
		() => assert.fail('tenía que cortarse'),
		error => {
			assert.equal(error.codigo, 'retomable')
			assert.equal(error.retomable, true)
			// Subió la parte 0; la parte 1 se reintentó 3 veces y la 2 ni se intentó.
			assert.deepEqual(api.partes_subidas.map(p => p.indice), [0])
			assert.equal(api.intentos_por_parte[1], 3)
			assert.equal(api.intentos_por_parte[2], undefined)
			assert.equal(api.llamadas.some(l => /\/completar$/.test(l.url)), false)
			assert.equal(Object.keys(almacen.datos).length, 1, 'el pendiente queda guardado para retomar')
		}
	)
})

test('E4-CA9: retoma el mismo archivo con partes_recibidas [0] y sube sólo las partes 2 y 3 (índices 1 y 2)', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const almacen = almacen_falso()
	let uuid_original = null
	const primera = api_falsa({ fallar_parte: indice => (indice === 1 ? 502 : null) })
	return subir_video({ api: primera, archivo, almacen, espera_ms: 0, al_avanzar: () => {} })
		.catch(() => {
			uuid_original = JSON.parse(almacen.datos[Object.keys(almacen.datos)[0]]).uuid
			const segunda = api_falsa({ estado: { estado: 'subiendo', partes_recibidas: [0] } })
			return subir_video({ api: segunda, archivo, almacen, espera_ms: 0, al_avanzar: () => {} }).then(() => segunda)
		})
		.then(segunda => {
			assert.equal(segunda.llamadas[0].metodo, 'get')
			assert.equal(segunda.llamadas[0].url, BASE + '/' + uuid_original)
			assert.equal(segunda.llamadas.some(l => l.metodo === 'post' && l.url === BASE), false, 'no vuelve a dar de alta el video')
			assert.deepEqual(segunda.partes_subidas.map(p => p.indice), [1, 2])
			assert.match(segunda.llamadas[segunda.llamadas.length - 1].url, new RegExp(uuid_original + '/completar$'))
			assert.deepEqual(almacen.datos, {})
		})
})

test('E4-CA9: con partes_recibidas [0, 1] sube sólo la parte con índice 2', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const almacen = almacen_falso()
	const uuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
	almacen.setItem('meta_video_subida_pendiente', JSON.stringify({ uuid, nombre: 'crudo.mp4', tamano: 12 * MB, lastModified: 1700000000000 }))
	const api = api_falsa({ estado: { estado: 'subiendo', partes_recibidas: [0, 1] } })
	const avances = []
	return subir_video({ api, archivo, almacen, espera_ms: 0, al_avanzar: (hechas, total) => avances.push([hechas, total]) }).then(() => {
		assert.deepEqual(api.partes_subidas.map(p => p.indice), [2])
		assert.equal(api.partes_subidas[0].url, BASE + '/' + uuid + '/partes')
		return sha_esperado(archivo, 10 * MB, 12 * MB).then(sha => assert.equal(api.partes_subidas[0].sha256, sha))
	}).then(() => {
		// El avance cuenta también las partes que el servidor ya tenía.
		assert.deepEqual(avances[0], [2, 3])
		assert.deepEqual(avances[avances.length - 1], [3, 3])
	})
})

test('E4-CA9: un 502 aislado se reintenta en la misma parte y la subida termina', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const api = api_falsa({ fallar_parte: (indice, intento) => (indice === 1 && intento === 1 ? 502 : null) })
	return subir_video({ api, archivo, almacen: almacen_falso(), espera_ms: 0, al_avanzar: () => {} }).then(() => {
		assert.deepEqual(api.partes_subidas.map(p => p.indice), [0, 1, 2])
		assert.equal(api.intentos_por_parte[1], 2)
	})
})

test('E4-CA9: otro archivo (distinto lastModified) no retoma: da de alta un uuid nuevo', () => {
	const { subir_video } = modulo()
	const almacen = almacen_falso()
	const uuid_viejo = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
	almacen.setItem('meta_video_subida_pendiente', JSON.stringify({ uuid: uuid_viejo, nombre: 'crudo.mp4', tamano: 12 * MB, lastModified: 1 }))
	const api = api_falsa({ estado: { estado: 'subiendo', partes_recibidas: [0, 1] } })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen, espera_ms: 0, al_avanzar: () => {} }).then(() => {
		const alta = api.llamadas.find(l => l.metodo === 'post' && l.url === BASE)
		assert.ok(alta)
		assert.notEqual(alta.cuerpo.uuid, uuid_viejo)
		assert.deepEqual(api.partes_subidas.map(p => p.indice), [0, 1, 2])
	})
})

test('E4-CA9: un pendiente que el admin ya no conoce (404) se descarta y se empieza de cero', () => {
	const { subir_video } = modulo()
	const almacen = almacen_falso()
	almacen.setItem('meta_video_subida_pendiente', JSON.stringify({ uuid: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'crudo.mp4', tamano: 12 * MB, lastModified: 1700000000000 }))
	const api = api_falsa({ estado: null })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen, espera_ms: 0, al_avanzar: () => {} }).then(() => {
		assert.deepEqual(api.partes_subidas.map(p => p.indice), [0, 1, 2])
	})
})

test('E4-CA9: si el video ya llegó completo (en_cola) no sube nada y limpia el pendiente', () => {
	const { subir_video } = modulo()
	const almacen = almacen_falso()
	almacen.setItem('meta_video_subida_pendiente', JSON.stringify({ uuid: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', nombre: 'crudo.mp4', tamano: 12 * MB, lastModified: 1700000000000 }))
	const api = api_falsa({ estado: { estado: 'en_cola', partes_recibidas: [0, 1, 2] } })
	return subir_video({ api, archivo: crear_archivo(12 * MB), almacen, espera_ms: 0, al_avanzar: () => {} }).then(() => {
		assert.deepEqual(api.partes_subidas, [])
		assert.deepEqual(almacen.datos, {})
	})
})

test('E4-CA9: un video abandonado se rechaza con codigo abandonado y se puede empezar de nuevo con un uuid nuevo', () => {
	const { subir_video } = modulo()
	const archivo = crear_archivo(12 * MB)
	const almacen = almacen_falso()
	const uuid_viejo = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
	almacen.setItem('meta_video_subida_pendiente', JSON.stringify({ uuid: uuid_viejo, nombre: 'crudo.mp4', tamano: 12 * MB, lastModified: 1700000000000 }))
	const api = api_falsa({ estado: { estado: 'abandonado', partes_recibidas: [0] } })
	return subir_video({ api, archivo, almacen, espera_ms: 0, al_avanzar: () => {} }).then(
		() => assert.fail('tenía que avisar que está abandonado'),
		error => {
			assert.equal(error.codigo, 'abandonado')
			assert.deepEqual(api.partes_subidas, [])
			return subir_video({ api, archivo, almacen, espera_ms: 0, empezar_de_nuevo: true, al_avanzar: () => {} })
		}
	).then(() => {
		const alta = api.llamadas.find(l => l.metodo === 'post' && l.url === BASE)
		assert.ok(alta, 'da de alta de nuevo')
		assert.notEqual(alta.cuerpo.uuid, uuid_viejo)
		assert.deepEqual(api.partes_subidas.map(p => p.indice), [0, 1, 2])
	})
})

test('E4-CA9: un 503 al dar de alta dice que la subida todavía no está disponible', () => {
	const { subir_video } = modulo()
	const api = api_falsa({ crear: () => Promise.reject(error_http(503, { error: 'Sin servicio' })) })
	return subir_video({ api, archivo: crear_archivo(1 * MB), almacen: almacen_falso(), espera_ms: 0, al_avanzar: () => {} }).then(
		() => assert.fail('tenía que fallar'),
		error => {
			assert.equal(error.codigo, 'no_disponible')
			assert.equal(error.message, 'La subida de videos todavía no está disponible')
			assert.equal(api.partes_subidas.length, 0)
		}
	)
})

test('E4-CA9: los componentes existen y el Panel ofrece «Videos para anuncios» sólo al dueño', () => {
	const raiz = path.join(__dirname, '..', 'src', 'components', 'asistente-ia')
	;['Index.vue', 'ListaDeVideos.vue', 'SubidaDeVideo.vue'].forEach(archivo => {
		assert.ok(fs.existsSync(path.join(raiz, 'videos', archivo)), 'falta videos/' + archivo)
	})
	const panel = fs.readFileSync(path.join(raiz, 'Panel.vue'), 'utf8')
	assert.match(panel, /Videos para anuncios/)
	// El dueño es quien tiene `puede_asistente` (Anfitrion: extensión agentes_ia + dueño); el empleado no ve la entrada.
	assert.match(panel, /puede_videos\(\)\s*\{[^}]*puede_asistente/)
	assert.match(panel, /v-if="puede_videos"/)
})
