// sale_save_errors.js
//
// Regla de "qué error del guardado manda la venta al equipo" (misión ventas-offline-ante-errores,
// 10/12/2026). Funciones PURAS, sin imports: se prueban con node (tests/ventas-offline-ante-errores.test.cjs).
//
// Hasta esta misión la venta sólo caía al equipo si el servidor NO contestaba. Si contestaba con un error
// (un 500, un 502 del proxy, una sesión vencida), la venta no quedaba en ningún lado (caso Hypermax).
// Ahora cae al equipo todo lo que NO sea una decisión del negocio: es la misma frontera que ya usa la
// subida (sync_sales.js: un 4xx que no es de sesión = rechazo; lo demás se reintenta), así que una venta
// que cae al equipo por esta regla nunca queda "rechazada" por el mismo motivo que la mandó ahí.

/**
 * ¿El estado/cuerpo de una respuesta es un problema de la SESIÓN (y no de la venta)?
 *
 * 401/419 (sesión vencida o token vencido) y el 403 del candado de "misma sesión en otra pestaña".
 * Es la ÚNICA definición: la usan el guardado online y la subida de ventas del equipo.
 *
 * @param {number} status Código HTTP.
 * @param {Object} [data] Cuerpo de la respuesta.
 * @returns {boolean}
 */
export function is_session_problem(status, data) {
	if (status === 401 || status === 419) {
		return true
	}
	return status === 403 && Boolean(data && data.misma_sesion_otra_pestana)
}

/**
 * ¿El texto de "caja cerrada" nombra una caja que ya no existe? Ver is_closed_cash_box_rejection().
 *
 * @param {string} texto Mensaje de la API.
 * @param {Object} [contexto] `{caja_ids, cajas}`.
 * @returns {boolean}
 */
function is_missing_cash_box_text(texto, contexto) {
	/** Id que el texto nombra como "N° <id>" (null si nombra una caja por su nombre). */
	let coincidencia = /^La caja N° (\d+) /.exec(texto)
	if (!coincidencia || !contexto || !Array.isArray(contexto.cajas) || !contexto.cajas.length) {
		return false
	}
	let id = coincidencia[1]
	let ids_de_la_venta = (contexto.caja_ids || []).map(String)
	if (ids_de_la_venta.indexOf(id) === -1) {
		return false
	}
	/** La caja en el catálogo del equipo, si está. */
	let caja = contexto.cajas.find(c => String(c.id) === id)
	return !caja || caja.name !== 'N° ' + id
}

/**
 * ¿El rechazo del servidor es "la caja está cerrada" (misión vender-offline-cajas)?
 *
 * Una venta hecha sin conexión con la caja cerrada sube con un 422 cuando la caja sigue cerrada: el
 * servidor revierte TODA la venta y dice por qué. Eso no es un rechazo definitivo: la venta tiene que
 * esperar a que se abra la caja. Se reconoce por los tres mensajes de la API:
 * - `errors.caja_id` "La caja X está cerrada o no tiene una apertura vigente…" (MovimientoCajaHelper);
 * - `errors.caja_id` "La caja X no tiene ninguna apertura registrada…" (MovimientoCajaHelper);
 * - `cobro_al_vender_invalido` con "Abrí la caja X antes de registrar el cobro al vender." (CobroAlVenderHelper).
 * Cualquier otro caso (incluido "la caja no se usa en la sucursal", que también viene en `errors.caja_id`)
 * NO lo es y sigue siendo un rechazo: si no se reconoce, la venta cae al camino de hoy y nunca se pierde.
 *
 * 🔴 Una caja que YA NO EXISTE contesta el mismo texto que una cerrada pero nombrada "N° <id>"
 * (`$nombre = $caja ? $caja->name : 'N° '.$id`): abrir nada la arregla, así que tiene que ser un rechazo
 * visible y no una espera eterna. Como una caja puede llamarse literalmente "N° 5", el texto solo no
 * alcanza: es inexistente si el texto nombra "N° <id>", ese id es una caja de la venta y el catálogo cargado
 * del equipo no tiene esa caja o la tiene con otro nombre (si existiera, el servidor habría dicho su nombre).
 * Con el catálogo sin cargar no se puede saber y se espera, con el motivo a la vista. El cobro al vender
 * con una caja inexistente contesta "Elegí una caja de este comercio…", que no se reconoce: ya es un rechazo.
 *
 * @param {number} status Código HTTP.
 * @param {Object} [data] Cuerpo de la respuesta.
 * @param {Object} [contexto] `{caja_ids: ids de las cajas de la venta, cajas: catálogo del equipo}`. Sin él,
 *        no se distingue la caja inexistente (comportamiento anterior).
 * @returns {boolean}
 */
export function is_closed_cash_box_rejection(status, data, contexto) {
	if (status !== 422 || !data || typeof data !== 'object') {
		return false
	}
	/** Textos del error de caja y el mensaje general. */
	let textos = []
	if (data.errors && data.errors.caja_id) {
		textos = textos.concat(data.errors.caja_id)
	}
	if (typeof data.message === 'string') {
		textos.push(data.message)
	}
	return textos.some(texto => {
		if (typeof texto !== 'string') {
			return false
		}
		if (/está cerrada o no tiene una apertura vigente/.test(texto)) {
			return !is_missing_cash_box_text(texto, contexto)
		}
		if (/no tiene ninguna apertura registrada/.test(texto)) {
			return true
		}
		return data.cobro_al_vender_invalido === true && /Abrí la caja .+ antes de registrar el cobro al vender/.test(texto)
	})
}

/**
 * Motivo por el que la venta debe guardarse en el equipo, o null si NO debe.
 *
 * - `sin_respuesta`: error de axios sin respuesta (red caída, timeout).
 * - `error_del_servidor`: 5xx, y 408/425/429 (el servidor no la procesó por carga o tiempo).
 * - `sesion`: ver is_session_problem().
 * - `cancelada`: el POST se canceló por cambio de pantalla (no se sabe si llegó; no duplica).
 * - `cancelada`: ver más arriba (el POST se canceló por cambio de pantalla; también la guardia de
 *   cotizaciones puede traer esta causa).
 * - null: no es un error de axios (un TypeError posterior al guardado, el 422 de fecha armado en el
 *   cliente: la venta pudo haberse guardado y no hay forma de saberlo) o es un 4xx de
 *   negocio (400, 403 de bloqueo/prueba vencida, 404, 409, 422): guardarlo en el equipo sólo haría que
 *   se rechace después, y el bloqueo por cobranza no se puede saltear vendiendo "offline".
 *
 * @param {Object} err El error que llegó al catch de guardar_venta_online().
 * @returns {string|null}
 */
export function reason_to_save_on_device(err) {
	/*
		POST cancelado por el cambio de pantalla (el interceptor de main.js engancha un CancelToken):
		axios rechaza con un objeto Cancel, sin `isAxiosError`. No se sabe si el servidor llegó a recibir la
		venta; con el mismo `offline_uuid` guardarla en el equipo no duplica (la API devuelve la que ya existe).
	*/
	if (err && err.__CANCEL__) {
		return 'cancelada'
	}
	/*
		La guardia de cotizaciones (utils/guardia_cotizaciones_articulos.js) frena el POST cuando su GET
		previo falla y lo reporta con `causa_de_red` (el error de axios original). El POST no salió, así que
		la venta no se guardó: se decide por la causa. Si la guardia frenó porque el servidor respondió que no
		conserva cotizaciones (sin `causa_de_red`), NO cae al equipo: se rechazaría igual al subirla.
	*/
	if (err && err.causa_de_red) {
		return reason_to_save_on_device(err.causa_de_red)
	}
	if (!err || !err.isAxiosError) {
		return null
	}
	if (!err.response) {
		return 'sin_respuesta'
	}

	/** Código HTTP y cuerpo de la respuesta. */
	let status = err.response.status
	let data = err.response.data

	if (status >= 500) {
		return 'error_del_servidor'
	}
	if (status === 408 || status === 425 || status === 429) {
		return 'error_del_servidor'
	}
	if (is_session_problem(status, data)) {
		return 'sesion'
	}
	return null
}

/**
 * Qué hace el catch de guardar_venta_online() con un error. Precedencia: límite de crédito, cobro QR
 * inválido, guardar en el equipo, mensaje del back, error que no es de axios, genérico.
 *
 * @param {Object} err
 * @returns {{accion: string, motivo?: string}} `accion` ∈ modal_limite_credito | cobro_qr_invalido |
 *          guardar_en_equipo (con `motivo`) | mensaje_del_back | error_inesperado | error_generico.
 */
export function decide_after_save_error(err) {
	/** Respuesta y cuerpo, protegidos: el error puede no ser de axios. */
	let response = err && err.response ? err.response : null
	let data = response && response.data ? response.data : null

	if (response && response.status == 422 && data && data.error_limite_credito) {
		return { accion: 'modal_limite_credito' }
	}
	if (response && response.status == 422 && data && data.cobro_qr_invalido) {
		return { accion: 'cobro_qr_invalido' }
	}

	let motivo = reason_to_save_on_device(err)
	if (motivo) {
		return { accion: 'guardar_en_equipo', motivo: motivo }
	}

	if (data && data.message) {
		return { accion: 'mensaje_del_back' }
	}
	if (!err || !err.isAxiosError) {
		return { accion: 'error_inesperado' }
	}
	return { accion: 'error_generico' }
}

/**
 * Texto del aviso cuando la venta cae al equipo.
 *
 * @param {string} motivo `sin_respuesta` | `error_del_servidor` | `sesion`.
 * @returns {string}
 */
export function save_on_device_toast(motivo) {
	if (motivo === 'error_del_servidor') {
		return 'El servidor tuvo un problema y no pudo guardar la venta: quedó guardada en este equipo y se sube sola cuando el servidor responda. Si el servidor ya la había guardado, no se duplica.'
	}
	if (motivo === 'cancelada') {
		return 'Se interrumpió el guardado al cambiar de pantalla: la venta quedó guardada en este equipo y se sube sola. Si el servidor ya la había recibido, no se duplica.'
	}
	if (motivo === 'sesion') {
		return 'Tu sesión se cerró o venció: la venta quedó guardada en este equipo. Volvé a iniciar sesión y se sube sola.'
	}
	// sin_respuesta: el texto de siempre.
	return 'No hubo respuesta del servidor: la venta pasa a guardarse en este equipo y se sube sola cuando vuelva la conexión. Si el servidor ya la había recibido, no se duplica.'
}

/**
 * Detalle corto del error para el historial local: "<status>: <message>" o "sin respuesta", de hasta
 * 300 caracteres. NO se muestra en el aviso: el `message` de un 500 es el texto crudo de la excepción.
 *
 * @param {Object} err
 * @returns {string}
 */
export function short_error_detail(err) {
	if (err && err.__CANCEL__) {
		return 'cancelada por cambio de pantalla'
	}
	// La guardia de cotizaciones guarda el error de axios original en `causa_de_red`.
	if (err && err.causa_de_red) {
		err = err.causa_de_red
	}
	if (!err || !err.response) {
		return 'sin respuesta'
	}
	/** Mensaje del back, o el del error de axios si no trae. */
	let mensaje = err.response.data && err.response.data.message ? err.response.data.message : (err.message || '')
	return (err.response.status + ': ' + mensaje).slice(0, 300)
}
