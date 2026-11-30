/**
 * Utilidades puras del bloqueo del sistema por cobranza (misión cobranza-sincronia-y-bloqueo,
 * 30/11/2026). Sin Vue, sin axios y sin store: se pueden probar con `node --test`.
 *
 * Contrato con empresa-api (plan §5.5): cuando administración bloquea el sistema de un cliente, la API
 * contesta HTTP 403 con `{error: 'sistema_bloqueado', message, whatsapp_soporte}` en cualquier ruta con
 * sesión y en el login. Es un estado NORMAL (no una falla de permisos): se reconoce con un helper propio
 * para que no caiga en los manejos de error genéricos ni en el modo sin conexión.
 */

/** Valor de `error` que manda la API en la marca de "sistema bloqueado". */
export const ERROR_SISTEMA_BLOQUEADO = 'sistema_bloqueado'

/** Texto por defecto cuando la API no manda `message` (el mismo que escribe la API). */
export const MENSAJE_SISTEMA_BLOQUEADO = 'Tu sistema fue bloqueado. Contactate con administración para restablecerlo.'

/**
 * ¿Este error de axios es la marca de "sistema bloqueado"?
 *
 * Verdadero sólo con HTTP 403 y `data.error === 'sistema_bloqueado'`. Cualquier otro 403 (sin permiso,
 * `prueba_vencida`) o el 503 de actualización NO lo son.
 *
 * @param {*} err Error de axios (con `response`) o cualquier otro valor.
 * @returns {Boolean}
 */
export function es_respuesta_de_bloqueo(err) {
	// Sin respuesta (red cortada) o algo que no es un error de axios: no es la marca.
	if (!err || !err.response) {
		return false
	}
	// La respuesta del servidor y su cuerpo (puede ser texto HTML de un proxy, o nada).
	const respuesta = err.response
	const datos = respuesta.data
	return respuesta.status === 403
		&& !!datos
		&& typeof datos === 'object'
		&& datos.error === ERROR_SISTEMA_BLOQUEADO
}

/**
 * Texto que se le muestra a la persona cuando llega la marca.
 *
 * @param {*} err Error de axios que ya pasó por `es_respuesta_de_bloqueo`.
 * @returns {String} El `message` de la API o, si no vino o está vacío, el texto por defecto.
 */
export function mensaje_de_bloqueo(err) {
	// Cuerpo de la respuesta, si lo hay.
	const datos = err && err.response ? err.response.data : null
	if (datos && typeof datos.message === 'string' && datos.message.trim() !== '') {
		return datos.message.trim()
	}
	return MENSAJE_SISTEMA_BLOQUEADO
}
