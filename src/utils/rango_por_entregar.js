/**
 * Rango de fechas de Por Entregar > Ventas (misión soporte-t216-m86, 23/12/2026).
 *
 * Funciones puras y sin dependencias a propósito: las usan el store `sale` (`_getModels`) y la barra
 * `RangoFechas.vue`, y los tests (`tests/por-entregar-listado.test.cjs`) las ejercitan sin navegador.
 * Los textos son los mismos que devuelve la API (PLAN §2.4) para que se vea lo mismo venga de donde venga.
 */

/**
 * Rango con el que arranca la pantalla: Desde y Hasta vacíos = TODAS las ventas pendientes de entrega
 * (atrasadas, de hoy y futuras). Para que arranque en otro rango, se cambian estos dos valores.
 */
export const RANGO_POR_DEFECTO = { desde: '', hasta: '' }

/** Texto cuando sólo hay una de las dos fechas cargadas. */
const TEXTO_UNA_SOLA_FECHA = 'Completá las dos fechas (Desde y Hasta) o dejá las dos vacías para ver todas las ventas por entregar.'

/** Texto cuando Desde es posterior a Hasta. */
const TEXTO_DESDE_POSTERIOR = 'La fecha «Desde» no puede ser posterior a «Hasta».'

/** Texto genérico cuando falla la carga y el servidor no dio un mensaje claro. */
const TEXTO_CARGA_GENERICO = 'No se pudo cargar el listado de ventas por entregar. Lo que ves puede estar desactualizado: tocá Buscar para reintentar.'

/**
 * Indica si un texto es una fecha real con formato AAAA-MM-DD (2026-02-30 no lo es).
 *
 * @param {string} valor Texto a revisar.
 * @returns {boolean}
 */
function es_fecha_valida(valor) {
	let partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor)
	if (!partes) {
		return false
	}
	let anio = parseInt(partes[1], 10)
	let mes = parseInt(partes[2], 10)
	let dia = parseInt(partes[3], 10)
	// Date en UTC: si el día se desborda (30 de febrero) el mes o el día resultante cambian.
	let fecha = new Date(Date.UTC(anio, mes - 1, dia))
	return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
}

/**
 * Valida el rango Desde / Hasta.
 *
 * @param {string} desde Fecha Desde (AAAA-MM-DD) o ''.
 * @param {string} hasta Fecha Hasta (AAAA-MM-DD) o ''.
 * @returns {string|null} Texto del error para mostrar, o null si el rango es válido (incluye las dos vacías).
 */
export function validar_rango(desde, hasta) {
	desde = desde || ''
	hasta = hasta || ''
	if (desde === '' && hasta === '') {
		return null
	}
	if (desde === '' || hasta === '') {
		return TEXTO_UNA_SOLA_FECHA
	}
	if (!es_fecha_valida(desde)) {
		return 'La fecha «Desde» no es válida.'
	}
	if (!es_fecha_valida(hasta)) {
		return 'La fecha «Hasta» no es válida.'
	}
	// El formato AAAA-MM-DD se ordena igual como texto que como fecha.
	if (desde > hasta) {
		return TEXTO_DESDE_POSTERIOR
	}
	return null
}

/**
 * URL del listado de Por Entregar > Ventas: la misma para la carga inicial y para Buscar.
 *
 * @param {string} desde Fecha Desde o ''.
 * @param {string} hasta Fecha Hasta o ''.
 * @returns {string} Sin fechas, el listado de todas las pendientes; con las dos, el del rango.
 */
export function url_del_listado(desde, hasta) {
	if (!desde && !hasta) {
		return '/api/sale/from-date/por_entregar'
	}
	return '/api/sale/por-entregar/' + desde + '/' + hasta
}

/**
 * Texto para mostrar cuando falla la carga del listado.
 *
 * @param {Object} err Error de axios.
 * @returns {string} El `message` del servidor si es un 4xx con mensaje (dato inválido, conflicto
 *   recuperable); si no (500, red caída), el texto genérico: nunca el «Server Error» de Laravel.
 */
export function mensaje_de_error_de_carga(err) {
	let respuesta = err && err.response
	if (respuesta && respuesta.status >= 400 && respuesta.status < 500
		&& respuesta.data && typeof respuesta.data.message === 'string' && respuesta.data.message !== '') {
		return respuesta.data.message
	}
	return TEXTO_CARGA_GENERICO
}
