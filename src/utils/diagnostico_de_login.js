/**
 * Autodiagnóstico del login cuando falla la conexión (misión servian-login-otro-dispositivo, 15/12/2026).
 *
 * Contexto: un cliente no podía ingresar desde otra computadora y el login sólo decía «Error al ingresar.
 * Recargá la página e intentá de nuevo», que no ayuda cuando el pedido ni siquiera llegó al servidor. Este
 * util hace tres pruebas chicas y públicas y devuelve la causa probable en castellano llano, más un
 * detalle técnico que el cliente puede copiar y mandar a soporte.
 *
 * Es un módulo puro: sin Vue, sin axios, sin store y con promesas encadenadas (.then/.catch). Se prueba con `node --test`
 * inyectando un `fetch_fn` falso. Nada de lo que envía lleva cookies ni credenciales (`credentials: 'omit'`)
 * y el detalle para soporte nunca incluye contraseñas ni cookies.
 */

/**
 * Diferencia máxima tolerada entre la hora de la PC y la del servidor antes de acusar a la hora (ms).
 * Es de 1 hora a propósito (enmienda v2): un reloj corrido unos minutos no rompe la conexión segura, así
 * que con un umbral chico se le diría «corregí la hora» a una PC cuyo problema real es otro.
 */
export const UMBRAL_DESFASE_HORA_MS = 60 * 60 * 1000

/** Tiempo máximo de cada prueba de red (ms). Superado el tope, la prueba cuenta como fallo. */
export const TIEMPO_MAXIMO_PRUEBA_MS = 8000

/** Ruta pública y simple (sin preflight) de la API que se usa para probar el acceso. */
const RUTA_PRUEBA_API = '/api/version-activa'

/**
 * ¿Este error es una falla de red (el pedido no obtuvo ninguna respuesta del servidor)?
 *
 * Es verdadero sólo si hay un error, NO trae `response` (un 500, 419 o 422 sí llegó al servidor) y no es
 * una cancelación hecha a propósito.
 *
 * @param {*} err Error de axios o cualquier otro valor.
 * @returns {Boolean}
 */
export function es_error_de_red(err) {
	// Sin error no hay nada que diagnosticar.
	if (!err) {
		return false
	}
	// Con respuesta HTTP el servidor contestó: no es un problema de conexión.
	if (err.response) {
		return false
	}
	// Cancelación voluntaria (axios moderno y viejo): tampoco es una falla de red.
	if (err.code === 'ERR_CANCELED' || err.__CANCEL__) {
		return false
	}
	return true
}

/**
 * Devuelve el host (sin protocolo ni ruta) de una URL; si no se reconoce, la devuelve tal cual.
 *
 * @param {String} url Dirección completa, por ejemplo https://api.cliente.com.
 * @returns {String}
 */
function obtener_host(url) {
	// Texto a analizar (nunca null para no romper la expresión regular).
	const texto = String(url || '')
	// Captura lo que va entre «://» y la primera barra, signo de pregunta o numeral.
	const coincidencia = texto.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]+)/)
	return coincidencia ? coincidencia[1] : texto
}

/**
 * Rellena un número con ceros a la izquierda hasta dos dígitos.
 *
 * @param {Number} numero Entero no negativo.
 * @returns {String}
 */
function dos_digitos(numero) {
	return numero < 10 ? '0' + numero : String(numero)
}

/**
 * Hora local de la PC en formato HH:MM.
 *
 * @param {Number} ahora_ms Instante en milisegundos desde epoch.
 * @returns {String}
 */
function formatear_hora_local(ahora_ms) {
	// Fecha construida con el instante dado, interpretada en la zona horaria de la PC.
	const fecha = new Date(ahora_ms)
	return dos_digitos(fecha.getHours()) + ':' + dos_digitos(fecha.getMinutes())
}

/**
 * Fecha y hora local en ISO 8601 con el corrimiento de la zona (por ejemplo 2026-12-15T12:00:00-03:00).
 *
 * @param {Number} ahora_ms Instante en milisegundos desde epoch.
 * @returns {String}
 */
function formatear_iso_local(ahora_ms) {
	// Fecha interpretada en la zona horaria de la PC.
	const fecha = new Date(ahora_ms)
	// Minutos que la zona local está por detrás de UTC (positivo al oeste, como en Argentina).
	const corrimiento_min = -fecha.getTimezoneOffset()
	// Signo y magnitud del corrimiento para escribirlo como ±HH:MM.
	const signo = corrimiento_min >= 0 ? '+' : '-'
	const absoluto = Math.abs(corrimiento_min)
	return fecha.getFullYear() + '-' + dos_digitos(fecha.getMonth() + 1) + '-' + dos_digitos(fecha.getDate())
		+ 'T' + dos_digitos(fecha.getHours()) + ':' + dos_digitos(fecha.getMinutes()) + ':' + dos_digitos(fecha.getSeconds())
		+ signo + dos_digitos(Math.floor(absoluto / 60)) + ':' + dos_digitos(absoluto % 60)
}

/**
 * Resume en una línea cómo terminó una prueba, para el detalle de soporte.
 *
 * @param {Object|null} prueba Resultado de `ejecutar_prueba`, o null si no se hizo.
 * @returns {String} «ok», «HTTP <status>», «falló: <motivo>» o «no se hizo».
 */
function describir_prueba(prueba) {
	if (!prueba) {
		return 'no se hizo'
	}
	if (!prueba.llego) {
		return 'falló: ' + prueba.motivo
	}
	// Una respuesta opaca (no-cors) no expone el estado: cuenta como ok porque llegó.
	if (prueba.status && (prueba.status < 200 || prueba.status >= 300)) {
		return 'HTTP ' + prueba.status
	}
	return 'ok'
}

/**
 * Ejecuta UN pedido de prueba con tope de tiempo. La promesa que devuelve nunca rechaza.
 *
 * El tope se resuelve con un temporizador propio (y se avisa al fetch con AbortController si existe), de
 * modo que un fetch que nunca contesta igual cuenta como fallo a los `tope_ms`.
 *
 * @param {Function} fetch_fn Función con la firma de fetch(url, opciones).
 * @param {String} url Dirección a pedir.
 * @param {Object} opciones Opciones de fetch (`mode`, etc.); se les suma cache, credentials y signal.
 * @param {Number} tope_ms Tiempo máximo antes de darla por fallida.
 * @returns {Promise<{llego: Boolean, status: Number|null, res: Object|null, motivo: String}>}
 */
function ejecutar_prueba(fetch_fn, url, opciones, tope_ms) {
	return new Promise(function (resolve) {
		// Marca para resolver una sola vez (lo que ocurra primero: respuesta, error o tope).
		let terminada = false
		// Temporizador del tope; se limpia al terminar para no dejar el proceso colgado.
		let temporizador = null
		// Controlador para cortar el pedido en el navegador cuando se agota el tope.
		let controlador = null

		/**
		 * Cierra la prueba con su resultado, una sola vez.
		 *
		 * @param {Object} resultado Resultado final de la prueba.
		 * @returns {void}
		 */
		function terminar(resultado) {
			if (terminada) {
				return
			}
			terminada = true
			clearTimeout(temporizador)
			resolve(resultado)
		}

		try {
			// Opciones finales: sin caché y sin cookies ni credenciales, siempre.
			const opciones_finales = Object.assign({}, opciones, {
				cache: 'no-store',
				credentials: 'omit',
			})
			if (typeof AbortController !== 'undefined') {
				controlador = new AbortController()
				opciones_finales.signal = controlador.signal
			}
			temporizador = setTimeout(function () {
				// Se corta el pedido en curso (si se puede) y se la da por fallida.
				if (controlador) {
					try {
						controlador.abort()
					} catch (error_al_abortar) {
						// Abortar es un intento: si falla, igual contamos el tope como fallo.
					}
				}
				terminar({ llego: false, status: null, res: null, motivo: 'tiempo agotado (' + tope_ms + ' ms)' })
			}, tope_ms)

			Promise.resolve(fetch_fn(url, opciones_finales))
				.then(function (res) {
					terminar({
						llego: true,
						status: res && typeof res.status === 'number' ? res.status : null,
						res: res || null,
						motivo: '',
					})
				})
				.catch(function (err) {
					terminar({
						llego: false,
						status: null,
						res: null,
						motivo: (err && (err.name || err.message)) ? [err.name, err.message].filter(Boolean).join(': ') : 'error desconocido',
					})
				})
		} catch (err) {
			// fetch_fn pudo tirar una excepción síncrona: también es un fallo, nunca un rechazo.
			terminar({
				llego: false,
				status: null,
				res: null,
				motivo: (err && (err.name || err.message)) ? [err.name, err.message].filter(Boolean).join(': ') : 'error desconocido',
			})
		}
	})
}

/**
 * Lee la cabecera `Date` de una respuesta y calcula cuánto se aparta de la hora de la PC.
 *
 * @param {Object|null} res Respuesta del SPA (la prueba 1), o null si falló.
 * @param {Number} ahora_ms Hora de la PC en milisegundos.
 * @returns {Number|null} Fecha del servidor menos la de la PC, en ms; null si no hay dato.
 */
function calcular_desfase(res, ahora_ms) {
	if (!res || !res.headers || typeof res.headers.get !== 'function') {
		return null
	}
	// Cabecera Date del servidor (texto) y su valor en milisegundos.
	const fecha_texto = res.headers.get('date')
	const fecha_servidor_ms = fecha_texto ? Date.parse(fecha_texto) : NaN
	if (isNaN(fecha_servidor_ms)) {
		return null
	}
	return fecha_servidor_ms - ahora_ms
}

/**
 * Arma el texto del resultado (título, mensaje y pasos) para un código de diagnóstico.
 *
 * @param {String} codigo Código decidido por `diagnosticar_conexion`.
 * @param {String} host Host de la API, para nombrarlo cuando corresponde.
 * @param {String} hora_local Hora de la PC (HH:MM), para nombrarla cuando corresponde.
 * @param {Number|null} estado_api Estado HTTP con que contestó la API en la prueba 2 (null si no contestó).
 * @returns {{titulo: String, mensaje: String, pasos: Array<String>}}
 */
function textos_del_codigo(codigo, host, hora_local, estado_api) {
	switch (codigo) {
		case 'sin_internet':
			return {
				titulo: 'Tu equipo no tiene internet',
				mensaje: 'Esta computadora parece estar sin conexión a internet, por eso no pudimos ingresar.',
				pasos: [
					'Revisá que el Wi-Fi o el cable de red estén conectados.',
					'Probá abrir cualquier otra página para confirmar que hay internet.',
					'Cuando vuelva la conexión, intentá ingresar de nuevo.',
				],
			}
		case 'servidor_responde':
			// Enmienda v3: un 5xx (por ejemplo el 503 de mantenimiento de una actualización) también
			// llega con CORS y cae acá; con ese estado NO se puede decir que el servidor anda ni que el
			// corte fue pasajero, así que el texto depende del estado HTTP de la prueba 2.
			if (typeof estado_api === 'number' && estado_api >= 500) {
				return {
					titulo: 'El servidor contestó con un error',
					mensaje: 'El servidor del sistema contestó ahora con un error (HTTP ' + estado_api + '). Puede estar en una actualización o con un problema momentáneo.',
					pasos: [
						'Esperá unos minutos e intentá ingresar de nuevo.',
						'Si sigue igual, copiá el detalle para soporte y avisanos.',
					],
				}
			}
			return {
				titulo: 'El servidor contestó ahora',
				mensaje: 'El servidor del sistema contestó ahora, así que probablemente el corte fue pasajero. Probá iniciar sesión de nuevo.',
				pasos: [
					'Tocá «Iniciar sesión» de nuevo.',
					'Si vuelve a pasar, copiá el detalle para soporte y mandanoslo.',
				],
			}
		case 'hora_incorrecta':
			return {
				titulo: 'La hora de tu computadora está corrida',
				mensaje: 'La hora de esta PC (' + hora_local + ') se aparta mucho de la del servidor, y eso puede impedir la conexión segura.',
				pasos: [
					'Corregí la fecha y la hora de la computadora (activá «Establecer la hora automáticamente»).',
					'Cerrá el navegador, volvelo a abrir e intentá ingresar de nuevo.',
					'Si la hora ya está bien, probá con otra red o sin el antivirus.',
				],
			}
		case 'api_bloqueada_por_navegador':
			return {
				titulo: 'El navegador no puede leer la respuesta del servidor',
				mensaje: 'Algo del servidor (' + host + ') contestó, pero el navegador no puede leer la respuesta. Puede ser un problema momentáneo del servidor (por ejemplo durante una actualización) o una extensión o el antivirus de esta PC.',
				pasos: [
					'Esperá un minuto e intentá ingresar de nuevo.',
					'Probá desde una ventana privada o con otro navegador.',
					'Si sigue igual, probá con otra red o sin el antivirus.',
					'Si no se arregla, copiá el detalle para soporte.',
				],
			}
		case 'sin_conexion_general':
			return {
				titulo: 'No hay conexión con el sistema',
				mensaje: 'No pudimos comunicarnos ni con la página del sistema. Puede ser internet inestable o algo que bloquea todo el acceso.',
				pasos: [
					'Revisá que haya internet abriendo otra página.',
					'Probá conectándote a otra red (por ejemplo, compartiendo los datos del celular).',
					'Si sigue igual, copiá el detalle para soporte y mandanoslo.',
				],
			}
		default:
			return {
				titulo: 'Esta computadora no llega al servidor del sistema',
				mensaje: 'La página del sistema carga, pero esta computadora no logra comunicarse con el servidor (' + host + '). Suele ser el antivirus, un filtro de red o la red del lugar.',
				pasos: [
					'Probá conectándote a otra red (por ejemplo, compartiendo los datos del celular).',
					'Desactivá un momento el antivirus o el filtro de internet y volvé a intentar.',
					'Si con otra red anda, pedile a quien administra la red que habilite ' + host + '.',
					'Si sigue igual, copiá el detalle para soporte y mandanoslo.',
				],
			}
	}
}

/**
 * Arma el detalle técnico multilínea para soporte. No incluye cookies ni credenciales.
 *
 * @param {Object} datos Datos de las pruebas: codigo, ahora_ms, desfase_ms, host, spa, cors, sin_cors, user_agent, en_linea.
 * @returns {String}
 */
function armar_detalle(datos) {
	// Líneas del detalle, en el orden en que las lee soporte.
	const lineas = [
		'Diagnóstico de conexión del login',
		'Fecha y hora local: ' + formatear_iso_local(datos.ahora_ms),
		'Desfase con el servidor: ' + (datos.desfase_ms === null ? 'sin dato' : Math.round(datos.desfase_ms / 1000) + ' s'),
		'Host de la API: ' + datos.host,
		'Navegador con internet: ' + (datos.en_linea === false ? 'no' : 'sí'),
		'Prueba 1 (página del sistema): ' + describir_prueba(datos.spa),
		'Prueba 2 (API con CORS): ' + describir_prueba(datos.cors),
		'Prueba 3 (API sin CORS): ' + (datos.sin_cors && datos.sin_cors.llego
			? 'respondió algo (respuesta opaca: no se puede leer su estado)'
			: describir_prueba(datos.sin_cors)),
	]
	if (datos.user_agent) {
		lineas.push('Navegador: ' + datos.user_agent)
	}
	lineas.push('Código: ' + datos.codigo)
	return lineas.join('\n')
}

/**
 * Diagnostica por qué el login no pudo conectarse y devuelve la causa probable.
 *
 * Hace hasta tres pruebas (página del sistema, API con CORS y, sólo si esa falló, API sin CORS) y decide el
 * código en este orden de prioridad: servidor_responde, hora_incorrecta, api_bloqueada_por_navegador,
 * sin_conexion_general y api_inalcanzable. Con `en_linea === false` devuelve sin_internet sin probar nada.
 * La promesa NUNCA rechaza.
 *
 * @param {Object} opciones Parámetros del diagnóstico.
 * @param {String} opciones.api_url Dirección de la API sin «/api» final (https://api.cliente.com).
 * @param {Function} [opciones.fetch_fn] Reemplazo de fetch (para tests); por defecto el fetch global.
 * @param {Function} [opciones.ahora_ms] Función que devuelve la hora de la PC en ms; por defecto Date.now.
 * @param {Boolean} [opciones.en_linea] Valor de navigator.onLine; con false no se prueba nada.
 * @param {String} [opciones.spa_url] Dirección del SPA; por defecto '' (mismo origen).
 * @param {Number} [opciones.tiempo_maximo_ms] Tope de cada prueba; por defecto TIEMPO_MAXIMO_PRUEBA_MS.
 * @param {String} [opciones.user_agent] Navegador, para el detalle de soporte.
 * @returns {Promise<{codigo: String, titulo: String, mensaje: String, pasos: Array<String>, detalle: String}>}
 */
export function diagnosticar_conexion(opciones) {
	// Opciones normalizadas, con sus valores por defecto.
	const config = opciones || {}
	const api_url = String(config.api_url || '').replace(/\/+$/, '')
	const spa_url = String(config.spa_url || '').replace(/\/+$/, '')
	const tope_ms = typeof config.tiempo_maximo_ms === 'number' ? config.tiempo_maximo_ms : TIEMPO_MAXIMO_PRUEBA_MS
	const leer_ahora = typeof config.ahora_ms === 'function' ? config.ahora_ms : Date.now
	const host = obtener_host(api_url)
	const user_agent = config.user_agent || ''
	// Función de red: la inyectada o el fetch global (si no existe, toda prueba falla).
	const fetch_fn = typeof config.fetch_fn === 'function'
		? config.fetch_fn
		: function (url, opciones_fetch) {
			if (typeof fetch !== 'function') {
				return Promise.reject(new Error('fetch no disponible'))
			}
			return fetch(url, opciones_fetch)
		}

	/**
	 * Resuelve el resultado completo a partir del código y de las pruebas hechas.
	 *
	 * @param {String} codigo Código del diagnóstico.
	 * @param {Object} pruebas Resultados de las pruebas (spa, cors, sin_cors, desfase_ms).
	 * @returns {Object}
	 */
	function armar_resultado(codigo, pruebas) {
		// Hora de la PC al momento de armar el resultado.
		const ahora_ms = leer_ahora()
		const textos = textos_del_codigo(codigo, host, formatear_hora_local(ahora_ms), pruebas.cors ? pruebas.cors.status : null)
		return {
			codigo,
			titulo: textos.titulo,
			mensaje: textos.mensaje,
			pasos: textos.pasos,
			detalle: armar_detalle({
				codigo,
				ahora_ms,
				desfase_ms: pruebas.desfase_ms,
				host,
				en_linea: config.en_linea,
				spa: pruebas.spa,
				cors: pruebas.cors,
				sin_cors: pruebas.sin_cors,
				user_agent,
			}),
		}
	}

	// Sin internet en el navegador no tiene sentido probar nada.
	if (config.en_linea === false) {
		return Promise.resolve(armar_resultado('sin_internet', { desfase_ms: null, spa: null, cors: null, sin_cors: null }))
	}

	// Instante de partida (también sirve para esquivar cachés en la URL del SPA).
	const inicio_ms = leer_ahora()
	// URL de la API que se prueba, con y sin CORS.
	const url_api = api_url + RUTA_PRUEBA_API

	return Promise.all([
		ejecutar_prueba(fetch_fn, spa_url + '/config.js?diag=' + inicio_ms, {}, tope_ms),
		ejecutar_prueba(fetch_fn, url_api, { mode: 'cors' }, tope_ms),
	])
		.then(function (primeras) {
			// Resultados de las dos primeras pruebas.
			const spa = primeras[0]
			const cors = primeras[1]
			// La tercera sólo se hace si la API no contestó con CORS.
			if (cors.llego) {
				return { spa, cors, sin_cors: null }
			}
			return ejecutar_prueba(fetch_fn, url_api, { mode: 'no-cors' }, tope_ms)
				.then(function (sin_cors) {
					return { spa, cors, sin_cors }
				})
		})
		.then(function (pruebas) {
			// Desfase de hora con el servidor, sólo si el SPA contestó.
			const desfase_ms = pruebas.spa.llego ? calcular_desfase(pruebas.spa.res, leer_ahora()) : null
			const completas = { spa: pruebas.spa, cors: pruebas.cors, sin_cors: pruebas.sin_cors, desfase_ms }
			// Código según el orden de prioridad del diseño.
			let codigo = 'api_inalcanzable'
			if (pruebas.cors.llego) {
				codigo = 'servidor_responde'
			} else if (desfase_ms !== null && Math.abs(desfase_ms) > UMBRAL_DESFASE_HORA_MS) {
				codigo = 'hora_incorrecta'
			} else if (pruebas.sin_cors && pruebas.sin_cors.llego) {
				codigo = 'api_bloqueada_por_navegador'
			} else if (!pruebas.spa.llego) {
				codigo = 'sin_conexion_general'
			}
			return armar_resultado(codigo, completas)
		})
		.catch(function () {
			// Red de seguridad: ante cualquier imprevisto interno, un resultado genérico (nunca rechaza).
			return armar_resultado('sin_conexion_general', { desfase_ms: null, spa: null, cors: null, sin_cors: null })
		})
}
