// Misión servian-login-otro-dispositivo: autodiagnóstico del login cuando falla la conexión.
//
// Cubre los criterios de aceptación 1 a 11 del PLAN: el util puro `src/utils/diagnostico_de_login.js`
// (se carga con el helper ESM, sin red real: `fetch_fn` es siempre un falso) y la integración mínima en
// `LoginForm.vue`, que se verifica leyendo su fuente (el componente no se monta en node --test).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const {
	es_error_de_red,
	diagnosticar_conexion,
	UMBRAL_DESFASE_HORA_MS,
	TIEMPO_MAXIMO_PRUEBA_MS,
} = cargar('utils/diagnostico_de_login.js')

/** Dirección de la API que usan todos los escenarios. */
const API_URL = 'https://api.cliente.comerciocity.com'
/** Host de esa API: el diagnóstico tiene que nombrarlo. */
const API_HOST = 'api.cliente.comerciocity.com'
/** Dirección del SPA que usan todos los escenarios. */
const SPA_URL = 'https://cliente.comerciocity.com'
/** Momento "ahora" fijo (ms desde epoch) para que el desfase sea determinístico. */
const AHORA_MS = Date.parse('2026-12-15T15:00:00Z')

/**
 * Arma una respuesta falsa de fetch con cabecera `Date`.
 *
 * @param {number} status Código HTTP.
 * @param {number|null} fecha_ms Fecha del servidor en ms (null = sin cabecera Date).
 * @returns {object}
 */
function respuesta_falsa(status, fecha_ms) {
	return {
		status,
		ok: status >= 200 && status < 300,
		headers: {
			get(nombre) {
				if (String(nombre).toLowerCase() === 'date' && fecha_ms !== null) {
					return new Date(fecha_ms).toUTCString()
				}
				return null
			},
		},
	}
}

/**
 * Crea el error que lanza fetch cuando no llega al servidor.
 *
 * @returns {Error}
 */
function error_de_fetch() {
	const err = new TypeError('Failed to fetch')
	return err
}

/**
 * Arma un `fetch_fn` falso que enruta cada pedido según su tipo y registra las llamadas.
 *
 * @param {object} guion Qué hace cada prueba: `spa`, `cors` y `no_cors` son funciones que devuelven una
 *        promesa (o lanzan). Las que faltan fallan como una red caída.
 * @returns {{fetch_fn: Function, llamadas: Array}}
 */
function armar_fetch(guion) {
	const llamadas = []
	const falla = () => Promise.reject(error_de_fetch())
	function fetch_fn(url, opciones) {
		llamadas.push({ url: String(url), opciones: opciones || {} })
		const modo = opciones && opciones.mode
		if (String(url).indexOf('/config.js') !== -1) {
			return (guion.spa || falla)()
		}
		if (modo === 'no-cors') {
			return (guion.no_cors || falla)()
		}
		return (guion.cors || falla)()
	}
	return { fetch_fn, llamadas }
}

/**
 * Corre el diagnóstico con los valores comunes de los escenarios.
 *
 * @param {object} guion Guion para `armar_fetch`.
 * @param {object} [extra] Opciones que pisan las comunes.
 * @returns {Promise<{resultado: object, llamadas: Array}>}
 */
function correr(guion, extra) {
	const { fetch_fn, llamadas } = armar_fetch(guion)
	return diagnosticar_conexion(Object.assign({
		api_url: API_URL,
		spa_url: SPA_URL,
		fetch_fn,
		ahora_ms: () => AHORA_MS,
		en_linea: true,
		tiempo_maximo_ms: 200,
		user_agent: 'UA-de-prueba/1.0',
	}, extra || {})).then(resultado => ({ resultado, llamadas }))
}

test('CA1: es_error_de_red es true sólo para errores sin respuesta que no son cancelaciones', () => {
	assert.equal(es_error_de_red({ message: 'Network Error' }), true)
	assert.equal(es_error_de_red({ code: 'ECONNABORTED' }), true)
	assert.equal(es_error_de_red(undefined), false)
	assert.equal(es_error_de_red(null), false)
	assert.equal(es_error_de_red({ response: { status: 500 } }), false)
	assert.equal(es_error_de_red({ message: 'Request failed', response: { status: 419 } }), false)
	assert.equal(es_error_de_red({ code: 'ERR_CANCELED' }), false)
	assert.equal(es_error_de_red({ __CANCEL__: true }), false)
})

test('constantes públicas: umbral de 1 hora y tope de 8 segundos', () => {
	assert.equal(UMBRAL_DESFASE_HORA_MS, 60 * 60 * 1000)
	assert.equal(TIEMPO_MAXIMO_PRUEBA_MS, 8000)
})

test('CA2: sin internet (en_linea false) devuelve sin_internet y no llama a fetch', () => {
	return correr({}, { en_linea: false }).then(({ resultado, llamadas }) => {
		assert.equal(resultado.codigo, 'sin_internet')
		assert.equal(llamadas.length, 0)
	})
})

test('CA3: si la API responde con CORS, aun con 500, es servidor_responde y no hace la prueba no-cors', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
		cors: () => Promise.resolve(respuesta_falsa(500, null)),
	}).then(({ resultado, llamadas }) => {
		assert.equal(resultado.codigo, 'servidor_responde')
		const sin_cors = llamadas.filter(llamada => llamada.opciones.mode === 'no-cors')
		assert.equal(sin_cors.length, 0)
	})
})

test('CA4: hora de la PC 3 horas corrida hacia adelante es hora_incorrecta', () => {
	const tres_horas = 3 * 60 * 60 * 1000
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS + tres_horas)),
	}).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'hora_incorrecta')
	})
})

test('CA4: hora de la PC 3 horas corrida hacia atrás también es hora_incorrecta', () => {
	const tres_horas = 3 * 60 * 60 * 1000
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS - tres_horas)),
	}).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'hora_incorrecta')
	})
})

test('CA4: 4 minutos de desfase NO es hora_incorrecta', () => {
	const cuatro_minutos = 4 * 60 * 1000
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS + cuatro_minutos)),
	}).then(({ resultado }) => {
		assert.notEqual(resultado.codigo, 'hora_incorrecta')
		assert.equal(resultado.codigo, 'api_inalcanzable')
	})
})

test('CA4: 30 y 59 minutos de desfase (adelante y atrás) NO son hora_incorrecta', () => {
	const minutos = [30, 59]
	const corridas = []
	minutos.forEach(cantidad => {
		const desfase = cantidad * 60 * 1000
		;[desfase, -desfase].forEach(signo_desfase => {
			corridas.push(correr({
				spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS + signo_desfase)),
			}).then(({ resultado }) => {
				assert.notEqual(resultado.codigo, 'hora_incorrecta', 'desfase de ' + signo_desfase + ' ms')
				assert.equal(resultado.codigo, 'api_inalcanzable', 'desfase de ' + signo_desfase + ' ms')
			}))
		})
	})
	return Promise.all(corridas)
})

test('CA5: la API falla con CORS pero anda sin CORS es api_bloqueada_por_navegador', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
		no_cors: () => Promise.resolve({ type: 'opaque', status: 0 }),
	}).then(({ resultado, llamadas }) => {
		assert.equal(resultado.codigo, 'api_bloqueada_por_navegador')
		const sin_cors = llamadas.filter(llamada => llamada.opciones.mode === 'no-cors')
		assert.equal(sin_cors.length, 1)
	})
})

test('enmienda v2: el mensaje de api_bloqueada_por_navegador no afirma que el servidor está funcionando', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
		no_cors: () => Promise.resolve({ type: 'opaque', status: 0 }),
	}).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'api_bloqueada_por_navegador')
		assert.equal(/funcionando/i.test(resultado.mensaje), false, 'mensaje: ' + resultado.mensaje)
	})
})

test('enmienda v3: con la API respondiendo 503 con CORS el mensaje nombra el 503 y no afirma que funciona ni que fue un corte momentáneo', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
		cors: () => Promise.resolve(respuesta_falsa(503, null)),
	}).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'servidor_responde')
		assert.ok(resultado.mensaje.indexOf('503') !== -1, 'el mensaje tiene que nombrar el 503: ' + resultado.mensaje)
		assert.equal(/funcionando|corte moment/i.test(resultado.mensaje), false, 'mensaje: ' + resultado.mensaje)
		assert.equal(/funcionando|corte moment/i.test(resultado.titulo), false, 'titulo: ' + resultado.titulo)
	})
})

test('enmienda v3: ningún código alcanzable afirma en su título o mensaje que el servidor está funcionando', () => {
	const escenarios = [
		correr({}, { en_linea: false }),
		correr({
			spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
			cors: () => Promise.resolve(respuesta_falsa(200, null)),
		}),
		correr({
			spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
			cors: () => Promise.resolve(respuesta_falsa(503, null)),
		}),
		correr({ spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS + 3 * 60 * 60 * 1000)) }),
		correr({
			spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
			no_cors: () => Promise.resolve({ type: 'opaque' }),
		}),
		correr({}),
		correr({ spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)) }),
	]
	return Promise.all(escenarios).then(salidas => {
		const codigos = new Set()
		salidas.forEach(({ resultado }) => {
			codigos.add(resultado.codigo)
			assert.equal(/funcionando/i.test(resultado.titulo), false, 'titulo de ' + resultado.codigo + ': ' + resultado.titulo)
			assert.equal(/funcionando/i.test(resultado.mensaje), false, 'mensaje de ' + resultado.codigo + ': ' + resultado.mensaje)
		})
		assert.equal(codigos.size, 6, 'se recorrieron los seis códigos alcanzables')
	})
})

test('CA6: si fallan las dos pruebas de la API y también el SPA es sin_conexion_general', () => {
	return correr({}).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'sin_conexion_general')
	})
})

test('CA7: API inalcanzable con el SPA andando y hora correcta nombra el host y sugiere otra red', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
	}).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'api_inalcanzable')
		assert.ok(Array.isArray(resultado.pasos))
		const texto = resultado.mensaje + '\n' + resultado.pasos.join('\n')
		assert.ok(texto.indexOf(API_HOST) !== -1, 'tiene que nombrar el host de la API: ' + texto)
		assert.ok(resultado.pasos.join('\n').indexOf('otra red') !== -1, 'los pasos tienen que sugerir otra red')
	})
})

test('estructura: cada resultado trae título, mensaje y entre 2 y 4 pasos, distintos por código', () => {
	const escenarios = [
		correr({}, { en_linea: false }),
		correr({
			spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
			cors: () => Promise.resolve(respuesta_falsa(200, null)),
		}),
		correr({ spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS + 3 * 60 * 60 * 1000)) }),
		correr({
			spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
			no_cors: () => Promise.resolve({ type: 'opaque' }),
		}),
		correr({}),
		correr({ spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)) }),
	]
	return Promise.all(escenarios).then(salidas => {
		const codigos = new Set()
		const titulos = new Set()
		const mensajes = new Set()
		salidas.forEach(({ resultado }) => {
			assert.equal(typeof resultado.titulo, 'string')
			assert.ok(resultado.titulo.length > 0)
			assert.equal(typeof resultado.mensaje, 'string')
			assert.ok(resultado.mensaje.length > 0)
			assert.ok(Array.isArray(resultado.pasos))
			assert.ok(resultado.pasos.length >= 2 && resultado.pasos.length <= 4, 'pasos de ' + resultado.codigo)
			assert.equal(typeof resultado.detalle, 'string')
			codigos.add(resultado.codigo)
			titulos.add(resultado.titulo)
			mensajes.add(resultado.mensaje)
		})
		assert.equal(codigos.size, 6)
		assert.equal(titulos.size, 6)
		assert.equal(mensajes.size, 6)
	})
})

test('CA8: una prueba que nunca resuelve se corta al tope y cuenta como fallo', () => {
	const nunca = () => new Promise(() => {})
	const inicio = Date.now()
	return correr({ spa: nunca, cors: nunca, no_cors: nunca }, { tiempo_maximo_ms: 30 }).then(({ resultado }) => {
		const transcurrido = Date.now() - inicio
		assert.equal(resultado.codigo, 'sin_conexion_general')
		assert.ok(transcurrido < 1500, 'tardó ' + transcurrido + ' ms: el tope no cortó')
	})
})

test('CA8: sólo la prueba CORS colgada cuenta como fallo y deja decidir con las otras', () => {
	const nunca = () => new Promise(() => {})
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
		cors: nunca,
		no_cors: () => Promise.resolve({ type: 'opaque' }),
	}, { tiempo_maximo_ms: 30 }).then(({ resultado }) => {
		assert.equal(resultado.codigo, 'api_bloqueada_por_navegador')
	})
})

test('CA8: la promesa nunca rechaza aunque fetch_fn tire una excepción síncrona', () => {
	const tira = () => {
		throw new Error('excepción síncrona de fetch')
	}
	return diagnosticar_conexion({
		api_url: API_URL,
		spa_url: SPA_URL,
		fetch_fn: tira,
		ahora_ms: () => AHORA_MS,
		en_linea: true,
		tiempo_maximo_ms: 50,
	}).then(resultado => {
		assert.equal(resultado.codigo, 'sin_conexion_general')
		assert.equal(typeof resultado.detalle, 'string')
	})
})

test('CA9: todas las pruebas usan cache no-store y credentials omit, con el modo y la URL de cada una', () => {
	return correr({}).then(({ llamadas }) => {
		assert.equal(llamadas.length, 3)
		llamadas.forEach(llamada => {
			assert.equal(llamada.opciones.cache, 'no-store', 'cache de ' + llamada.url)
			assert.equal(llamada.opciones.credentials, 'omit', 'credentials de ' + llamada.url)
		})
		const spa = llamadas.filter(llamada => llamada.url.indexOf('/config.js') !== -1)
		assert.equal(spa.length, 1)
		assert.ok(spa[0].url.indexOf(SPA_URL + '/config.js?diag=') === 0, 'URL del SPA: ' + spa[0].url)
		const cors = llamadas.filter(llamada => llamada.opciones.mode === 'cors')
		assert.equal(cors.length, 1)
		assert.equal(cors[0].url, API_URL + '/api/version-activa')
		const sin_cors = llamadas.filter(llamada => llamada.opciones.mode === 'no-cors')
		assert.equal(sin_cors.length, 1)
		assert.equal(sin_cors[0].url, API_URL + '/api/version-activa')
	})
})

test('CA10: el detalle trae host, código y resultado de cada prueba, y nada de cookies ni password', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
		cors: () => Promise.resolve(respuesta_falsa(500, null)),
	}).then(({ resultado }) => {
		const detalle = resultado.detalle
		assert.ok(detalle.indexOf(API_HOST) !== -1, 'host en el detalle')
		assert.ok(detalle.indexOf(resultado.codigo) !== -1, 'código en el detalle')
		assert.ok(detalle.indexOf('HTTP 500') !== -1, 'resultado de la prueba CORS (HTTP 500)')
		assert.ok(detalle.indexOf('UA-de-prueba/1.0') !== -1, 'user agent en el detalle')
		assert.ok(detalle.split('\n').length >= 4, 'el detalle es multilínea')
		assert.equal(/cookie/i.test(detalle), false)
		assert.equal(/password/i.test(detalle), false)
	})
})

test('CA10: el detalle de una falla de red muestra «falló» con el nombre o mensaje del error y «ok» del SPA', () => {
	return correr({
		spa: () => Promise.resolve(respuesta_falsa(200, AHORA_MS)),
	}).then(({ resultado }) => {
		const detalle = resultado.detalle
		assert.ok(/falló: (TypeError|Failed to fetch)/.test(detalle), 'falló: <name o mensaje> en ' + detalle)
		assert.ok(/ok/.test(detalle), 'una prueba ok (el SPA) en ' + detalle)
		assert.ok(detalle.indexOf('api_inalcanzable') !== -1)
		assert.equal(/cookie/i.test(detalle), false)
		assert.equal(/password/i.test(detalle), false)
	})
})

test('CA11: LoginForm importa el util, chequea la red entre el bloqueo y el toast genérico y trae los data-testid', () => {
	const fuente = fs.readFileSync(path.join(__dirname, '..', 'src', 'common-vue', 'components', 'login', 'LoginForm.vue'), 'utf8')

	assert.ok(fuente.indexOf("@/utils/diagnostico_de_login'") !== -1, 'import de @/utils/diagnostico_de_login')

	const pos_bloqueo = fuente.indexOf('if (es_respuesta_de_bloqueo(err))')
	const pos_red = fuente.indexOf('if (es_error_de_red(err))')
	const pos_toast = fuente.indexOf('Error al ingresar')
	assert.ok(pos_bloqueo !== -1, 'existe el retorno por bloqueo')
	assert.ok(pos_red !== -1, 'existe if (es_error_de_red(err))')
	assert.ok(pos_toast !== -1, 'existe el toast «Error al ingresar»')
	assert.ok(pos_bloqueo < pos_red, 'el chequeo de red va DESPUÉS del de bloqueo')
	assert.ok(pos_red < pos_toast, 'el chequeo de red va ANTES del toast genérico')

	const fin_template = fuente.indexOf('</template>')
	const template = fuente.slice(0, fin_template)
	assert.ok(template.indexOf('data-testid="login-diagnostico-conexion"') !== -1)
	assert.ok(template.indexOf('data-testid="login-diagnostico-copiar"') !== -1)
	assert.ok(template.indexOf('data-testid="login-diagnostico-detalle"') !== -1)
})
