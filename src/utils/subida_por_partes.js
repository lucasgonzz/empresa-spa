/**
 * Subida por partes y retomable de un video crudo desde el Asistente (misión meta-campanas-agente, etapa E4).
 *
 * El video del dueño puede pesar cientos de MB y el hosting del comercio no admite un POST así de grande: se parte
 * en trozos de `parte_bytes` (5 MB por defecto; lo fija el servidor al dar de alta) y cada trozo viaja a
 * empresa-api (`/api/meta-videos`, sólo el dueño), que lo reenvía en el acto al admin sin guardarlo.
 *
 * Contrato con empresa-api:
 *   POST /api/meta-videos                 {uuid, nombre_archivo, bytes, mime, etapa?, guion?, meta_guion_id?}
 *                                         -> {video, parte_bytes, partes_totales, partes_recibidas}
 *   POST /api/meta-videos/{uuid}/partes   multipart: indice (0-based), sha256 y parte
 *   POST /api/meta-videos/{uuid}/completar
 *   GET  /api/meta-videos/{uuid}          -> {estado, partes_recibidas, ...}
 *   Errores: 502 {error, retomable:true} (se reintenta y, si sigue, se retoma), 503 {error} (todavía no disponible).
 *
 * Es el mismo molde que `subida_de_video_editado.js` del admin (adaptado a Vue 2, con promesas encadenadas y sin generalizarlo).
 * Diferencias con ese molde:
 *  - la API (`api`, una instancia de axios) y el `almacen` (localStorage) llegan por parámetro: así el módulo no importa
 *    nada y se prueba sin red ni navegador;
 *  - es retomable entre sesiones: en el almacén queda `{uuid, nombre, tamano, lastModified}`. El navegador no deja
 *    conservar el archivo, así que para retomar la persona vuelve a elegir EL MISMO archivo; si coincide, se consulta
 *    `GET {uuid}` y sólo se mandan las partes que faltan.
 *
 * Los errores que rechaza `subir_video` son `Error` con `codigo` (`retomable`, `no_disponible`, `abandonado`, `otro`),
 * `retomable` (booleano), `uuid` (el de la subida, para retomarla) y `message` listo para mostrar.
 */

/** Tamaño de parte que se usa si el servidor no informa `parte_bytes` (5 MB). */
export const PARTE_BYTES_POR_DEFECTO = 5 * 1024 * 1024

/** Cuántas veces se intenta mandar cada parte antes de rendirse (una mala señal no tira la subida entera). */
export const INTENTOS_POR_PARTE = 3

/** Clave del almacén donde queda la subida en curso. */
export const CLAVE_PENDIENTE = 'meta_video_subida_pendiente'

/** Prefijo de las rutas de empresa-api (el `$axios` del sistema no agrega ninguno). */
export const RUTA_BASE = '/api/meta-videos'

/** Estados del video que ya no necesitan más partes: el crudo llegó completo (o se resolvió). */
const ESTADOS_YA_SUBIDOS = ['en_cola', 'editando', 'editado', 'rechazado']

/** Estados HTTP que no se reintentan: repetir el pedido no los arregla. */
const ESTADOS_SIN_REINTENTO = [401, 403, 404, 409, 413, 422, 503]

/** Mensaje para el dueño cuando el admin rechazó la clave del servicio de videos (502 con retomable:false). */
const MENSAJE_CONFIGURACION = 'No pudimos conectar con el servicio de videos. Escribinos a soporte.'

/** Tipos de video que acepta el admin, según la extensión del archivo cuando el navegador no informa el tipo. */
const MIMES_POR_EXTENSION = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }

/**
 * Genera un uuid v4. Usa `crypto.randomUUID` si existe; si no (navegador viejo o página sin https) lo arma a mano con
 * `crypto.getRandomValues`, y como último recurso con `Math.random`.
 *
 * @param {Object} [cripto] Objeto tipo `crypto` (por defecto el global). Se recibe para poder probar el respaldo.
 * @returns {string} uuid v4 en minúscula.
 */
export function generar_uuid(cripto) {
	const origen = cripto || (typeof crypto !== 'undefined' ? crypto : null)
	if (origen && typeof origen.randomUUID === 'function') {
		return origen.randomUUID()
	}
	const bytes = new Uint8Array(16)
	if (origen && typeof origen.getRandomValues === 'function') {
		origen.getRandomValues(bytes)
	} else {
		for (let i = 0; i < 16; i++) {
			bytes[i] = Math.floor(Math.random() * 256)
		}
	}
	// Versión 4 y variante RFC 4122.
	bytes[6] = (bytes[6] & 0x0f) | 0x40
	bytes[8] = (bytes[8] & 0x3f) | 0x80
	const hex = []
	bytes.forEach(function (byte) {
		hex.push((byte + 0x100).toString(16).substr(1))
	})
	return hex.slice(0, 4).join('') + '-' + hex.slice(4, 6).join('') + '-' + hex.slice(6, 8).join('') + '-' + hex.slice(8, 10).join('') + '-' + hex.slice(10, 16).join('')
}

/**
 * El mime del archivo elegido: el que informa el navegador si es de video admitido; si no, el de su extensión.
 *
 * @param {File} archivo
 * @returns {string} `video/mp4`, `video/quicktime` o `video/webm` (por defecto `video/mp4`).
 */
export function mime_del_archivo(archivo) {
	const informado = archivo && archivo.type ? String(archivo.type).toLowerCase() : ''
	if (Object.keys(MIMES_POR_EXTENSION).some(function (extension) { return MIMES_POR_EXTENSION[extension] === informado })) {
		return informado
	}
	const nombre = archivo && archivo.name ? String(archivo.name).toLowerCase() : ''
	const extension = nombre.indexOf('.') === -1 ? '' : nombre.split('.').pop()
	return MIMES_POR_EXTENSION[extension] || 'video/mp4'
}

/**
 * Parte un archivo de `bytes` bytes en partes de `parte_bytes` (la última, lo que sobre). Índice 0-based.
 *
 * @param {number} bytes Tamaño del archivo.
 * @param {number} parte_bytes Tamaño de parte.
 * @returns {Array<{ indice: number, desde: number, hasta: number, bytes: number }>} `hasta` es exclusivo (`Blob.slice(desde, hasta)`).
 */
export function partir_en_partes(bytes, parte_bytes) {
	const partes = []
	const total = Number(bytes) > 0 ? Number(bytes) : 0
	const tamano = Number(parte_bytes) > 0 ? Number(parte_bytes) : 0
	if (tamano === 0) {
		return partes
	}
	for (let desde = 0; desde < total; desde += tamano) {
		const hasta = Math.min(desde + tamano, total)
		partes.push({ indice: partes.length, desde: desde, hasta: hasta, bytes: hasta - desde })
	}
	return partes
}

/**
 * sha256 hexadecimal del contenido de una parte (`crypto.subtle`; el servidor lo vuelve a calcular y lo compara).
 *
 * @param {Blob} trozo Parte del archivo (`archivo.slice(desde, hasta)`).
 * @param {Object} [cripto] Objeto tipo `crypto` (por defecto el global).
 * @returns {Promise<string>} 64 caracteres hexadecimales en minúscula.
 */
export function sha256_de(trozo, cripto) {
	const origen = cripto || crypto
	return trozo
		.arrayBuffer()
		.then(function (contenido) {
			return origen.subtle.digest('SHA-256', contenido)
		})
		.then(function (resumen) {
			let hex = ''
			new Uint8Array(resumen).forEach(function (byte) {
				hex += (byte + 0x100).toString(16).substr(1)
			})
			return hex
		})
}

/**
 * Lee la subida pendiente del almacén (si hay una y es legible).
 *
 * @param {Storage} almacen `localStorage` o uno equivalente.
 * @returns {{ uuid: string, nombre: string, tamano: number, lastModified: number }|null}
 */
export function leer_pendiente(almacen) {
	try {
		const texto = almacen ? almacen.getItem(CLAVE_PENDIENTE) : null
		const dato = texto ? JSON.parse(texto) : null
		return dato && dato.uuid ? dato : null
	} catch (error) {
		return null
	}
}

/**
 * Guarda la subida en curso para poder retomarla si se corta.
 *
 * @param {Storage} almacen
 * @param {string} uuid
 * @param {File} archivo
 */
export function guardar_pendiente(almacen, uuid, archivo) {
	try {
		if (almacen) {
			almacen.setItem(CLAVE_PENDIENTE, JSON.stringify({ uuid: uuid, nombre: archivo.name, tamano: archivo.size, lastModified: archivo.lastModified }))
		}
	} catch (error) {
		// Sin almacenamiento (modo privado, cuota llena) la subida igual funciona; sólo no se podrá retomar mañana.
	}
}

/**
 * Borra la subida pendiente del almacén.
 *
 * @param {Storage} almacen
 */
export function olvidar_pendiente(almacen) {
	try {
		if (almacen) {
			almacen.removeItem(CLAVE_PENDIENTE)
		}
	} catch (error) {
		// Nada que hacer: el próximo guardar_pendiente lo pisa.
	}
}

/**
 * ¿La subida pendiente es de ESTE archivo? Se compara nombre, tamaño y fecha de modificación (lo único que el
 * navegador deja conocer de un archivo que la persona vuelve a elegir).
 *
 * @param {Object|null} pendiente Lo que devolvió `leer_pendiente`.
 * @param {File} archivo
 * @returns {boolean}
 */
export function es_el_mismo_archivo(pendiente, archivo) {
	return !!pendiente && pendiente.nombre === archivo.name && Number(pendiente.tamano) === archivo.size && Number(pendiente.lastModified) === archivo.lastModified
}

/**
 * Arma el error que se le rechaza a quien llamó, con un mensaje listo para mostrar.
 *
 * @param {Error} error Error original (de axios o propio).
 * @param {string} uuid Subida a la que pertenece.
 * @returns {Error} Con `codigo`, `retomable`, `uuid` y `message`.
 */
export function clasificar_error(error, uuid) {
	if (error && error.codigo) {
		return error
	}
	const respuesta = error && error.response ? error.response : null
	const status = respuesta ? respuesta.status : 0
	const datos = respuesta && respuesta.data ? respuesta.data : {}
	let codigo = 'otro'
	let mensaje = datos.error || datos.message || (error && error.message) || 'No pudimos subir el video.'
	let retomable = false
	if (status === 503) {
		codigo = 'no_disponible'
		mensaje = 'La subida de videos todavía no está disponible'
	} else if (status === 404 && uuid) {
		// El admin no conoce el uuid (se borró o nunca llegó el alta): no hay nada que retomar, hay que empezar con otro uuid.
		codigo = 'abandonado'
		mensaje = 'El servidor ya no tiene esta subida. Empezala de nuevo.'
	} else if (status === 502 && datos.retomable === false) {
		// empresa-api devuelve 502 con retomable:false cuando el admin rechazó la clave (401 o 403): es un problema de
		// configuración, reintentar no lo arregla y retomar tampoco.
		codigo = 'configuracion'
		mensaje = MENSAJE_CONFIGURACION
	} else if (status === 502 || datos.retomable === true || (!respuesta && error)) {
		// 502 del relé, o corte de red (axios no trae respuesta): la parte se puede reintentar más tarde.
		codigo = 'retomable'
		retomable = true
		mensaje = 'Se cortó la subida. Elegí el mismo archivo para retomarla donde quedó.'
	}
	const clasificado = new Error(mensaje)
	clasificado.codigo = codigo
	clasificado.retomable = retomable
	clasificado.uuid = uuid
	clasificado.status = status
	clasificado.original = error
	return clasificado
}

/**
 * Manda UNA parte con su sha256, con reintentos (los estados de `ESTADOS_SIN_REINTENTO` cortan en el acto).
 *
 * @param {Object} api Instancia de axios.
 * @param {string} uuid Video.
 * @param {File} archivo Archivo elegido.
 * @param {{ indice: number, desde: number, hasta: number }} parte La parte a mandar.
 * @param {number} intento Número de intento (desde 1).
 * @param {number} espera_ms Espera base entre intentos (se multiplica por el número de intento).
 * @returns {Promise<void>}
 */
function mandar_la_parte(api, uuid, archivo, parte, intento, espera_ms) {
	const trozo = archivo.slice(parte.desde, parte.hasta)
	return sha256_de(trozo).then(function (sha256) {
		const cuerpo = new FormData()
		cuerpo.append('indice', String(parte.indice))
		cuerpo.append('sha256', sha256)
		cuerpo.append('parte', trozo, 'parte.bin')
		return api
			.post(RUTA_BASE + '/' + uuid + '/partes', cuerpo, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000, skip_global_error_event: true, skip_navigation_cancel: true })
			.then(function () {
				return null
			})
			.catch(function (error) {
				const status = error && error.response ? error.response.status : 0
				const datos = error && error.response && error.response.data ? error.response.data : {}
				// Un 502 con retomable:false (clave rechazada) tampoco se reintenta.
				const sin_reintento = ESTADOS_SIN_REINTENTO.indexOf(status) !== -1 || (status === 502 && datos.retomable === false)
				if (intento >= INTENTOS_POR_PARTE || sin_reintento) {
					throw error
				}
				return new Promise(function (resolve) {
					setTimeout(resolve, espera_ms * intento)
				}).then(function () {
					return mandar_la_parte(api, uuid, archivo, parte, intento + 1, espera_ms)
				})
			})
	})
}

/**
 * Sube las partes que faltan, en orden y de a una.
 *
 * @param {Object} api
 * @param {string} uuid
 * @param {File} archivo
 * @param {Array<Object>} faltantes Partes (salida de `partir_en_partes`) que el servidor todavía no tiene.
 * @param {number} posicion Parte que toca dentro de `faltantes`.
 * @param {number} espera_ms
 * @param {function(): void} al_terminar_una Se llama después de cada parte subida.
 * @returns {Promise<void>}
 */
function subir_las_partes(api, uuid, archivo, faltantes, posicion, espera_ms, al_terminar_una) {
	if (posicion >= faltantes.length) {
		return Promise.resolve()
	}
	return mandar_la_parte(api, uuid, archivo, faltantes[posicion], 1, espera_ms).then(function () {
		al_terminar_una()
		return subir_las_partes(api, uuid, archivo, faltantes, posicion + 1, espera_ms, al_terminar_una)
	})
}

/**
 * Error de una subida que el admin descartó por inactividad (7 días sin completar): no se retoma, se empieza de nuevo.
 *
 * @param {string} uuid Subida descartada.
 * @returns {Error} Con `codigo` 'abandonado'.
 */
function error_abandonado(uuid) {
	const abandonado = new Error('El admin descartó esta subida por inactividad. Podés empezarla de nuevo.')
	abandonado.codigo = 'abandonado'
	abandonado.retomable = false
	abandonado.uuid = uuid
	return abandonado
}

/**
 * Averigua cómo seguir con una subida pendiente de este mismo archivo.
 *
 * @param {Object} api
 * @param {Object} pendiente Lo guardado en el almacén.
 * @returns {Promise<{ uuid: string, nueva: boolean, ya_subido: boolean, partes_recibidas: number[], parte_bytes: number }>}
 *          `nueva` = el admin no la conoce (404): se descarta y se empieza de cero.
 */
function consultar_pendiente(api, pendiente) {
	return api
		.get(RUTA_BASE + '/' + pendiente.uuid, { skip_global_error_event: true, skip_navigation_cancel: true })
		.then(function (res) {
			const datos = res.data && res.data.video ? Object.assign({}, res.data.video, res.data) : res.data || {}
			if (datos.estado === 'abandonado') {
				throw error_abandonado(pendiente.uuid)
			}
			return {
				uuid: pendiente.uuid,
				nueva: false,
				ya_subido: ESTADOS_YA_SUBIDOS.indexOf(datos.estado) !== -1,
				partes_recibidas: Array.isArray(datos.partes_recibidas) ? datos.partes_recibidas : [],
				parte_bytes: Number(datos.parte_bytes) > 0 ? Number(datos.parte_bytes) : PARTE_BYTES_POR_DEFECTO,
			}
		})
		.catch(function (error) {
			if (error && error.response && error.response.status === 404) {
				return { uuid: pendiente.uuid, nueva: true, ya_subido: false, partes_recibidas: [], parte_bytes: PARTE_BYTES_POR_DEFECTO }
			}
			throw error
		})
}

/**
 * Da de alta el video (uuid nuevo) y devuelve cómo seguir.
 *
 * @param {Object} api
 * @param {File} archivo
 * @param {Object} datos Los de `subir_video` (etapa, guion, meta_guion_id).
 * @returns {Promise<{ uuid: string, nueva: boolean, ya_subido: boolean, partes_recibidas: number[], parte_bytes: number }>}
 */
function dar_de_alta(api, archivo, datos) {
	const uuid = generar_uuid()
	const cuerpo = { uuid: uuid, nombre_archivo: archivo.name, bytes: archivo.size, mime: mime_del_archivo(archivo) }
	if (datos.etapa) {
		cuerpo.etapa = datos.etapa
	}
	if (datos.guion) {
		cuerpo.guion = datos.guion
	}
	if (datos.meta_guion_id) {
		cuerpo.meta_guion_id = datos.meta_guion_id
	}
	return api.post(RUTA_BASE, cuerpo, { skip_global_error_event: true, skip_navigation_cancel: true }).then(function (res) {
		const respuesta = res.data || {}
		// Mismo uuid ya conocido y vencido en el admin: la fila vuelve `abandonado` y hay que empezar con otro uuid.
		if (respuesta.video && respuesta.video.estado === 'abandonado') {
			throw error_abandonado(uuid)
		}
		return {
			uuid: uuid,
			nueva: true,
			ya_subido: false,
			partes_recibidas: Array.isArray(respuesta.partes_recibidas) ? respuesta.partes_recibidas : [],
			parte_bytes: Number(respuesta.parte_bytes) > 0 ? Number(respuesta.parte_bytes) : PARTE_BYTES_POR_DEFECTO,
		}
	})
}

/**
 * Pide al admin que una las partes. Si el admin avisa que faltan algunas (409 `faltan: [2]`), las vuelve a mandar y
 * completa de nuevo, una sola vez (si siguen faltando, es un problema real y se informa).
 *
 * @param {Object} api
 * @param {string} uuid
 * @param {File} archivo
 * @param {number} parte_bytes Tamaño de parte de la subida.
 * @param {number} espera_ms
 * @param {boolean} puede_reintentar true en la primera llamada.
 * @returns {Promise<Object>} Respuesta de axios del `completar`.
 */
function completar(api, uuid, archivo, parte_bytes, espera_ms, puede_reintentar) {
	return api.post(RUTA_BASE + '/' + uuid + '/completar', {}, { skip_global_error_event: true, skip_navigation_cancel: true }).catch(function (error) {
		const respuesta = error && error.response ? error.response : null
		const faltan = respuesta && respuesta.status === 409 && respuesta.data && Array.isArray(respuesta.data.faltan) ? respuesta.data.faltan : []
		if (!puede_reintentar || faltan.length === 0) {
			throw error
		}
		const partes = partir_en_partes(archivo.size, parte_bytes).filter(function (parte) {
			return faltan.indexOf(parte.indice) !== -1
		})
		return subir_las_partes(api, uuid, archivo, partes, 0, espera_ms, function () {}).then(function () {
			return completar(api, uuid, archivo, parte_bytes, espera_ms, false)
		})
	})
}

/**
 * Sube un video crudo: lo da de alta (o retoma el pendiente del mismo archivo), manda las partes que faltan y completa.
 *
 * @param {{ api: Object, archivo: File, almacen?: Storage, al_avanzar?: function(number, number): void,
 *           etapa?: string, guion?: string, meta_guion_id?: (number|string), espera_ms?: number,
 *           empezar_de_nuevo?: boolean }} datos
 *        `api` es la instancia de axios (`this.$axios`). `al_avanzar(hechas, total)` cuenta también las partes que el
 *        servidor ya tenía. `espera_ms` (por defecto 1000) es la espera base entre reintentos de una parte.
 *        `empezar_de_nuevo` descarta el pendiente y arranca con un uuid nuevo (para un video «abandonado»).
 * @returns {Promise<{ uuid: string, respuesta: Object|null }>} El crudo queda completo en el servidor. Rechaza con un
 *          `Error` clasificado (ver `clasificar_error`); si es `retomable`, basta volver a llamar con el mismo archivo.
 */
export function subir_video(datos) {
	const api = datos.api
	const archivo = datos.archivo
	const almacen = datos.almacen === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : datos.almacen
	const espera_ms = datos.espera_ms === undefined ? 1000 : datos.espera_ms
	const al_avanzar = typeof datos.al_avanzar === 'function' ? datos.al_avanzar : function () {}
	let uuid = null

	if (datos.empezar_de_nuevo) {
		olvidar_pendiente(almacen)
	}
	const pendiente = es_el_mismo_archivo(leer_pendiente(almacen), archivo) ? leer_pendiente(almacen) : null

	return (pendiente ? consultar_pendiente(api, pendiente) : Promise.resolve({ nueva: true }))
		.then(function (estado) {
			if (estado.uuid && !estado.nueva) {
				return estado
			}
			if (estado.uuid && estado.nueva) {
				// El admin ya no conoce el uuid guardado: se descarta y se empieza de cero.
				olvidar_pendiente(almacen)
			}
			return dar_de_alta(api, archivo, datos)
		})
		.then(function (estado) {
			uuid = estado.uuid
			guardar_pendiente(almacen, uuid, archivo)
			if (estado.ya_subido) {
				return null
			}
			const partes = partir_en_partes(archivo.size, estado.parte_bytes)
			const faltantes = partes.filter(function (parte) {
				return estado.partes_recibidas.indexOf(parte.indice) === -1
			})
			let hechas = partes.length - faltantes.length
			al_avanzar(hechas, partes.length)
			return subir_las_partes(api, uuid, archivo, faltantes, 0, espera_ms, function () {
				hechas += 1
				al_avanzar(hechas, partes.length)
			}).then(function () {
				return completar(api, uuid, archivo, estado.parte_bytes, espera_ms, true)
			})
		})
		.then(function (res) {
			olvidar_pendiente(almacen)
			return { uuid: uuid, respuesta: res && res.data ? res.data : null }
		})
		.catch(function (error) {
			const clasificado = clasificar_error(error, uuid)
			// Un video descartado por el admin ya no se retoma: se limpia para que el próximo intento sea de cero.
			if (clasificado.codigo === 'abandonado' || clasificado.codigo === 'no_disponible') {
				olvidar_pendiente(almacen)
			}
			throw clasificado
		})
}
