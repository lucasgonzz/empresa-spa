// Las fechas sin zona del API están guardadas en la hora del sistema argentino.
const ZONA = 'America/Argentina/Buenos_Aires'
const FORMATO_DIA = new Intl.DateTimeFormat('en-CA', {
	timeZone: ZONA,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
})
const FORMATO_HORA = new Intl.DateTimeFormat('es-AR', {
	timeZone: ZONA,
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23',
})

/**
 * Devuelve la clave de calendario YYYY-MM-DD en la zona del sistema.
 * @param {Date} instante
 * @returns {String}
 */
export function dia_del_instante(instante) {
	const partes = {}
	FORMATO_DIA.formatToParts(instante).forEach(parte => {
		partes[parte.type] = parte.value
	})
	return partes.year + '-' + partes.month + '-' + partes.day
}

/**
 * Usa el momento de publicación si está disponible, o el registro del mensaje.
 * @param {Object} mensaje
 * @returns {Object|null} Hora, día de calendario y fecha ISO para el elemento time.
 */
export function fecha_de_mensaje(mensaje) {
	const valor = mensaje.respuesta_publicada_at || mensaje.created_at
	if (!valor) {
		return null
	}

	// Las cadenas ISO ya incluyen su zona. Las fechas antiguas de SQL vienen en hora argentina.
	const fecha_sql = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(valor)
	const instante = new Date(fecha_sql ? valor.replace(' ', 'T') + '-03:00' : valor)
	if (!Number.isFinite(instante.getTime())) {
		return null
	}

	return {
		dia: dia_del_instante(instante),
		hora: FORMATO_HORA.format(instante),
		iso: instante.toISOString(),
	}
}

/**
 * Etiqueta un día relativo a hoy según el calendario argentino.
 * @param {String} dia Fecha del mensaje en YYYY-MM-DD.
 * @param {String} hoy Fecha actual en YYYY-MM-DD.
 * @returns {String}
 */
export function etiqueta_del_dia(dia, hoy) {
	// Se comparan fechas de calendario a medianoche UTC para contar días enteros.
	const fecha = new Date(dia + 'T00:00:00Z')
	const distancia = (Date.parse(hoy + 'T00:00:00Z') - fecha.getTime()) / 86400000
	const recientes = ['Hoy', 'Ayer', 'Antes de ayer']
	if (recientes[distancia]) {
		return recientes[distancia]
	}

	const etiqueta = fecha.toLocaleDateString('es-AR', {
		timeZone: 'UTC',
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: dia.slice(0, 4) === hoy.slice(0, 4) ? undefined : 'numeric',
	})
	return etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1).replace(',', '')
}
