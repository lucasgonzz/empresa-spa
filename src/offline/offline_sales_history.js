// offline_sales_history.js
//
// Historial local de las ventas guardadas en el equipo (misión ventas-offline-ante-errores, 10/12/2026).
// Módulo de funciones PURAS (sin imports externos, reloj por parámetro): lo usan el guardado, la subida
// (sync_sales.js) y el modal "Offline", y se prueba con node (tests/ventas-offline-ante-errores.test.cjs).
// La escritura en IndexedDB está aparte, en offline_sales_history_db.js.
//
// 🔴 La fuente de verdad de "esta venta sólo existe en esta máquina" es `db.sales`; la tabla
// `offline_sales_history` sólo guarda metadatos (nunca items, adjuntos ni log) y rastro de lo ya subido.

import { esta_en_espera } from './reintentos_de_ventas'

/** Estados posibles de una fila del historial. */
export const HISTORY_STATES = [
	'pendiente',
	'fallo',
	'rechazada',
	'esperando_caja',
	'sincronizada',
	'sin_confirmar',
	'sincronizada_sin_detalle',
]

/** Estados "ya resueltos" (no están en el equipo): son los que se purgan con el tiempo. */
const RESOLVED_STATES = ['sincronizada', 'sin_confirmar', 'sincronizada_sin_detalle']

/** Días que se conserva lo ya sincronizado en cada equipo. */
const RETENTION_DAYS = 90

/** Máximo de filas ya sincronizadas que se conservan por equipo. */
const RETENTION_MAX_ROWS = 1000

/** Filas por página del modal. */
const PAGE_SIZE = 20

/** Milisegundos de un día. */
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Fila nueva del historial para una venta que acaba de guardarse en el equipo.
 *
 * NUNCA copia `items`, `adjuntos_pendientes` (Files), `log` ni el resto del payload de la venta.
 *
 * @param {Object} sale_data La venta tal como se guarda en `db.sales`.
 * @param {Object} [datos] `{motivo, detalle, cliente_nombre, owner_id}` (ver guardar_venta_online()).
 * @param {string} ahora_iso Momento actual en ISO.
 * @returns {Object}
 */
export function history_row_on_save(sale_data, datos, ahora_iso) {
	/** Datos del intento (pueden no venir). */
	let extra = datos || {}
	return {
		offline_uuid: sale_data.offline_uuid,
		owner_id_local: extra.owner_id || sale_data.owner_id_local || null,
		capturada_at: sale_data.capturada_at || ahora_iso,
		created_at_elegido: sale_data.created_at_elegido || null,
		total: sale_data.total,
		moneda_id: sale_data.moneda_id || null,
		cliente_nombre: extra.cliente_nombre || null,
		motivo: extra.motivo || 'sin_conexion',
		motivo_detalle: extra.detalle || null,
		estado: 'pendiente',
		intentos: 0,
		ultimo_intento_at: null,
		ultimo_error: null,
		sincronizada_at: null,
		sale_id: null,
		sale_num: null,
		venta_ya_existia: false,
	}
}

/**
 * La fila del historial después de un intento de subida.
 *
 * Si no hay fila previa (venta guardada antes de esta versión) se arma desde la venta del equipo, con
 * motivo `desconocido`. Siempre suma un intento y anota cuándo fue.
 *
 * @param {Object|undefined} fila_previa Fila anterior del historial, si existe.
 * @param {Object} venta_del_equipo Registro de `db.sales`.
 * @param {Object} resultado `{tipo: 'sincronizada'|'rechazada'|'esperando_caja'|'fallo'|'sin_confirmar', mensaje, sale_id, sale_num, venta_ya_existia}`.
 * @param {string} ahora_iso Momento actual en ISO.
 * @returns {Object} La fila nueva (no modifica la previa).
 */
export function history_row_after_result(fila_previa, venta_del_equipo, resultado, ahora_iso) {
	/** Punto de partida: la fila previa o una armada desde la venta. */
	let base = fila_previa
	if (!base) {
		let venta = venta_del_equipo || {}
		base = {
			offline_uuid: venta.offline_uuid,
			owner_id_local: venta.owner_id_local || null,
			capturada_at: venta.capturada_at || venta.created_at || ahora_iso,
			created_at_elegido: venta.created_at_elegido || null,
			total: venta.total,
			moneda_id: venta.moneda_id || null,
			cliente_nombre: null,
			motivo: 'desconocido',
			motivo_detalle: null,
			estado: 'pendiente',
			intentos: 0,
			ultimo_intento_at: null,
			ultimo_error: null,
			sincronizada_at: null,
			sale_id: null,
			sale_num: null,
			venta_ya_existia: false,
		}
	}

	/** Copia con el intento contado. */
	let fila = Object.assign({}, base, {
		intentos: (Number(base.intentos) || 0) + 1,
		ultimo_intento_at: ahora_iso,
	})

	if (resultado.tipo === 'sincronizada') {
		fila.estado = 'sincronizada'
		fila.sincronizada_at = ahora_iso
		fila.sale_id = resultado.sale_id || null
		fila.sale_num = resultado.sale_num || null
		fila.venta_ya_existia = resultado.venta_ya_existia === true
		fila.ultimo_error = null
	} else if (resultado.tipo === 'rechazada') {
		fila.estado = 'rechazada'
		fila.ultimo_error = resultado.mensaje || null
	} else if (resultado.tipo === 'esperando_caja') {
		fila.estado = 'esperando_caja'
		fila.ultimo_error = resultado.mensaje || null
	} else if (resultado.tipo === 'sin_confirmar') {
		fila.estado = 'sin_confirmar'
		fila.ultimo_error = resultado.mensaje || null
	} else {
		fila.estado = 'fallo'
		fila.ultimo_error = resultado.mensaje || null
	}
	return fila
}

/**
 * ¿La venta/fila pertenece al comercio de la sesión? Mismo criterio que la subida: sin marca de dueño
 * en la venta, o sin dueño de sesión, no se filtra.
 *
 * @param {Object} registro Venta de `db.sales` o fila del historial.
 * @param {number|null} owner_id Dueño de la sesión.
 * @returns {boolean}
 */
function is_from_owner(registro, owner_id) {
	return !registro.owner_id_local || !owner_id || registro.owner_id_local == owner_id
}

/**
 * Tiempo de un ISO en ms (0 si no se puede leer): para ordenar.
 *
 * @param {string|null|undefined} iso
 * @returns {number}
 */
function time_of(iso) {
	let ms = iso ? new Date(iso).getTime() : 0
	return isNaN(ms) ? 0 : ms
}

/**
 * Las filas que muestra el modal, a partir de lo que HAY en el equipo y del historial.
 *
 * - Una venta presente en `db.sales` es `rechazada` (si tiene `rechazada_at`), `fallo` (si falló el
 *   servidor al menos una vez) o `pendiente`; metadatos (cliente, motivo) de su fila de historial si existe.
 * - Una fila del historial pendiente/fallo/rechazada SIN venta en `db.sales` pasó a `sincronizada_sin_detalle`:
 *   la subió una pestaña con el bundle anterior, que borra sin anotar.
 * - Orden: primero las que están en el equipo (captura desc), después el resto (subida o captura desc).
 *
 * @param {Array} ventas_del_equipo Registros de `db.sales`.
 * @param {Array} historial Filas de `offline_sales_history`.
 * @param {number|null} owner_id Dueño de la sesión (para no mostrar ventas de otro comercio).
 * @returns {Array} Filas con `en_equipo` y `puede_sincronizar`.
 */
export function build_modal_rows(ventas_del_equipo, historial, owner_id) {
	/** Filas del historial por uuid, sólo las de este dueño. */
	let historial_por_uuid = {}
	;(historial || []).forEach(fila => {
		if (is_from_owner(fila, owner_id)) {
			historial_por_uuid[fila.offline_uuid] = fila
		}
	})

	/** Clave de cada venta del equipo (las viejas no tienen uuid: se les arma una con su id local). */
	let uuids_en_equipo = {}
	/** Filas de lo que sigue en el equipo. */
	let en_equipo = []

	;(ventas_del_equipo || []).forEach(venta => {
		if (!is_from_owner(venta, owner_id)) {
			return
		}
		let clave = venta.offline_uuid || ('local-' + venta.id)
		uuids_en_equipo[clave] = true
		let previa = historial_por_uuid[clave] || {}
		let estado = 'pendiente'
		if (venta.rechazada_at) {
			estado = 'rechazada'
		} else if (venta.espera_caja_at) {
			// Esperando que se abra la caja (misión vender-offline-cajas): no es un rechazo ni un fallo.
			estado = 'esperando_caja'
		} else if (Number(venta.fallos_de_servidor) > 0) {
			estado = 'fallo'
		}
		en_equipo.push({
			offline_uuid: clave,
			capturada_at: venta.capturada_at || venta.created_at || previa.capturada_at || null,
			total: venta.total !== undefined ? venta.total : previa.total,
			cliente_nombre: previa.cliente_nombre || null,
			motivo: previa.motivo || 'desconocido',
			estado: estado,
			intentos: Number(venta.fallos_de_servidor) || Number(venta.espera_caja_intentos) || Number(previa.intentos) || 0,
			ultimo_intento_at: venta.ultimo_fallo_at || previa.ultimo_intento_at || null,
			ultimo_error: venta.rechazo_mensaje || venta.espera_caja_mensaje || venta.ultimo_fallo_de_servidor || previa.ultimo_error || null,
			sincronizada_at: null,
			sale_id: null,
			sale_num: null,
			venta_ya_existia: false,
			en_equipo: true,
			puede_sincronizar: true,
		})
	})

	/** Filas ya resueltas (o que dejaron de estar en el equipo). */
	let resueltas = []
	Object.keys(historial_por_uuid).forEach(uuid => {
		if (uuids_en_equipo[uuid]) {
			return
		}
		let fila = Object.assign({}, historial_por_uuid[uuid])
		if (fila.estado === 'pendiente' || fila.estado === 'fallo' || fila.estado === 'rechazada' || fila.estado === 'esperando_caja') {
			fila.estado = 'sincronizada_sin_detalle'
		}
		fila.en_equipo = false
		fila.puede_sincronizar = false
		resueltas.push(fila)
	})

	en_equipo.sort((a, b) => time_of(b.capturada_at) - time_of(a.capturada_at))
	resueltas.sort((a, b) => time_of(b.sincronizada_at || b.capturada_at) - time_of(a.sincronizada_at || a.capturada_at))

	return en_equipo.concat(resueltas)
}

/**
 * Totales para el resumen del modal.
 *
 * @param {Array} filas Salida de build_modal_rows().
 * @returns {{pendientes: number, con_error: number, rechazadas: number, sincronizadas: number, en_equipo: number}}
 */
export function summarize_rows(filas) {
	let resumen = { pendientes: 0, con_error: 0, rechazadas: 0, sincronizadas: 0, en_equipo: 0 }
	;(filas || []).forEach(fila => {
		if (fila.estado === 'pendiente' || fila.estado === 'esperando_caja') {
			// Esperando que se abra la caja cuenta como "Esperando subir": no está rechazada.
			resumen.pendientes++
		} else if (fila.estado === 'fallo') {
			resumen.con_error++
		} else if (fila.estado === 'rechazada') {
			resumen.rechazadas++
		} else if (RESOLVED_STATES.indexOf(fila.estado) !== -1) {
			resumen.sincronizadas++
		}
		if (fila.en_equipo) {
			resumen.en_equipo++
		}
	})
	return resumen
}

/**
 * Una página de filas.
 *
 * @param {Array} filas Todas las filas.
 * @param {number} pagina Página pedida (se acota a [1, total_paginas]).
 * @param {number} [por_pagina=20]
 * @returns {{filas: Array, pagina: number, total_paginas: number, total: number}}
 */
export function paginate(filas, pagina, por_pagina) {
	let tamano = por_pagina || PAGE_SIZE
	let total = filas.length
	let total_paginas = Math.max(1, Math.ceil(total / tamano))
	let actual = Math.min(Math.max(1, Number(pagina) || 1), total_paginas)
	return {
		filas: filas.slice((actual - 1) * tamano, actual * tamano),
		pagina: actual,
		total_paginas: total_paginas,
		total: total,
	}
}

/**
 * Los uuid del historial que hay que borrar: lo ya resuelto de hace más de 90 días y todo lo que pase
 * de las 1000 más nuevas. Nunca una fila cuya venta siga en el equipo, ni las pendientes/fallo/rechazadas.
 *
 * @param {Array} historial Filas de `offline_sales_history`.
 * @param {Array} uuids_en_equipo uuid de lo que sigue en `db.sales`.
 * @param {number} ahora_ms Reloj (Date.now()).
 * @returns {Array} uuid a borrar.
 */
export function uuids_to_purge(historial, uuids_en_equipo, ahora_ms) {
	/** Filas candidatas: resueltas y que ya no están en el equipo, con su fecha de referencia. */
	let candidatas = []
	;(historial || []).forEach(fila => {
		if (RESOLVED_STATES.indexOf(fila.estado) === -1 || (uuids_en_equipo || []).indexOf(fila.offline_uuid) !== -1) {
			return
		}
		candidatas.push({
			offline_uuid: fila.offline_uuid,
			ms: time_of(fila.sincronizada_at || fila.ultimo_intento_at || fila.capturada_at),
		})
	})

	// Más nuevas primero: lo que pase de las 1000 es lo más viejo.
	candidatas.sort((a, b) => b.ms - a.ms)

	/** Antes de este momento una fila ya es demasiado vieja. */
	let limite_ms = ahora_ms - RETENTION_DAYS * DAY_MS
	let a_borrar = []
	candidatas.forEach((fila, indice) => {
		if (fila.ms < limite_ms || indice >= RETENTION_MAX_ROWS) {
			a_borrar.push(fila.offline_uuid)
		}
	})
	return a_borrar
}

/**
 * Las ventas del equipo que hay que intentar subir. Es el filtro que estaba en línea en
 * `subir_ventas_del_equipo` (sin cambiar su comportamiento) más `solo_offline_uuids`.
 *
 * - Sin opciones: todas las del dueño (incluye rechazadas y en pausa, como el evento `online`).
 * - `omitir_rechazadas`: saca las rechazadas y las que están en pausa de reintento (el reintento periódico).
 * - `solo_offline_uuids`: sólo esas, aunque estén rechazadas o en pausa (pedido manual); no aplica
 *   `omitir_rechazadas`. Una venta de otro dueño nunca se sube.
 *
 * @param {Array} ventas Registros de `db.sales`.
 * @param {Object} [opciones] `{omitir_rechazadas, solo_offline_uuids}`.
 * @param {number|null} owner_id Dueño de la sesión.
 * @param {number} ahora_ms Reloj (Date.now()).
 * @returns {Array}
 */
export function filter_sales_to_upload(ventas, opciones, owner_id, ahora_ms) {
	/** Sólo las de este comercio; las de otro quedan en el equipo sin tocarlas. */
	let resultado = ventas.filter(venta => is_from_owner(venta, owner_id))

	if (opciones && opciones.solo_offline_uuids) {
		return resultado.filter(venta => opciones.solo_offline_uuids.indexOf(venta.offline_uuid || ('local-' + venta.id)) !== -1)
	}

	if (opciones && opciones.omitir_rechazadas) {
		resultado = resultado.filter(venta => !venta.rechazada_at)
		resultado = resultado.filter(venta => !esta_en_espera(venta, ahora_ms))
	}
	return resultado
}

/**
 * Texto de "cuándo se sincronizaron los artículos" para el modal.
 *
 * @param {Object} datos `{cantidad, sync_at, marca, modo_activo}`: cantidad en el equipo, momento real
 *        (ISO, hora de ESTA máquina), marca de la descarga incremental ('YYYY-MM-DD HH:mm:ss', hora de
 *        Buenos Aires: sólo se usa si no hay `sync_at`) y si el modo sin conexión de artículos está activo.
 * @returns {string}
 */
export function articles_sync_text(datos) {
	if (datos.sync_at) {
		let fecha = new Date(datos.sync_at)
		if (!isNaN(fecha.getTime())) {
			return 'Última sincronización: ' + pad(fecha.getDate()) + '/' + pad(fecha.getMonth() + 1) + '/' + fecha.getFullYear()
				+ ' a las ' + pad(fecha.getHours()) + ':' + pad(fecha.getMinutes())
		}
	}
	if (datos.marca) {
		let partes = String(datos.marca).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
		if (partes) {
			return 'Última sincronización: aprox. ' + partes[3] + '/' + partes[2] + '/' + partes[1] + ' a las ' + partes[4] + ':' + partes[5]
		}
		return 'Última sincronización: aprox. (fecha no disponible)'
	}
	if (datos.cantidad > 0) {
		return 'Hay artículos descargados, pero no se sabe cuándo se sincronizaron.'
	}
	return 'Nunca se sincronizaron en esta computadora'
}

/**
 * Agrega el cero a la izquierda de un número de dos dígitos.
 *
 * @param {number} numero
 * @returns {string}
 */
function pad(numero) {
	return (numero < 10 ? '0' : '') + numero
}

/** Textos del motivo por el que la venta quedó en el equipo. */
const MOTIVO_LABELS = {
	sin_conexion: 'Sin conexión',
	sin_respuesta: 'Sin respuesta del servidor',
	error_del_servidor: 'Error del servidor',
	sesion: 'Sesión vencida',
	cancelada: 'Interrumpida al cambiar de pantalla',
	desconocido: 'Desconocido',
}

/** Textos del estado de la venta. */
const ESTADO_LABELS = {
	pendiente: 'Pendiente',
	fallo: 'Falló, se reintenta sola',
	rechazada: 'Rechazada',
	esperando_caja: 'Esperando que se abra la caja',
	sincronizada: 'Sincronizada',
	sincronizada_sin_detalle: 'Sincronizada (sin detalle)',
	sin_confirmar: 'Sin confirmar',
}

/**
 * Texto visible del motivo.
 *
 * @param {string} motivo
 * @returns {string}
 */
export function motivo_label(motivo) {
	return MOTIVO_LABELS[motivo] || MOTIVO_LABELS.desconocido
}

/**
 * Texto visible del estado.
 *
 * @param {string} estado
 * @returns {string}
 */
export function estado_label(estado) {
	return ESTADO_LABELS[estado] || String(estado)
}
