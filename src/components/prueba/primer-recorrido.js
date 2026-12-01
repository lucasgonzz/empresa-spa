import { prueba_vigente } from '@/components/asistente-ia/prueba_en_soporte'

/* Duración y arranques extraídos de los capítulos del MP4 de ComercioCity Store. */
export const DURACION_MS = 3457833
export const CAPITULOS = [
	{ ms: 0, titulo: 'Bienvenida a ComercioCity' },
	{ ms: 152833, titulo: 'Reportes del negocio' },
	{ ms: 210700, titulo: 'Artículos y precios' },
	{ ms: 620333, titulo: 'Stock e imágenes de productos' },
	{ ms: 844900, titulo: 'Presupuestos y ventas' },
	{ ms: 1471933, titulo: 'Facturación y cuentas corrientes' },
	{ ms: 1761600, titulo: 'Proveedores y compras por WhatsApp' },
	{ ms: 1965100, titulo: 'Revisar compras y pagar a proveedores' },
	{ ms: 2540467, titulo: 'Tesorería y cajas' },
	{ ms: 2667933, titulo: 'Tienda online' },
	{ ms: 2880633, titulo: 'El agente de ventas por WhatsApp' },
	{ ms: 3374767, titulo: 'Primeros pasos y soporte' },
]

/** Devuelve el recorrido publicado para el dueño en una sesión propia y vigente. */
export function recorrido_del_dueno(user) {
	if (!prueba_vigente(user) || user.owner_id || user.es_acceso_maestro || user.es_sesion_soporte) return null
	const recorrido = user.prueba.primer_recorrido
	return recorrido && recorrido.video_id && recorrido.url ? recorrido : null
}

/** Durante cada sesión se ofrece el video hasta que la persona lo posponga o lo termine. */
export function invitar_al_recorrido(recorrido, pospuesto) {
	return Boolean(recorrido && !recorrido.completo && !pospuesto)
}

/** Identifica la invitación de un dueño sin guardar credenciales de la sesión. */
export function clave_del_recorrido(user) {
	const recorrido = recorrido_del_dueno(user)
	return recorrido ? user.id + ':' + recorrido.video_id : null
}

/** Lee si esta pestaña ya mostró la invitación durante la sesión actual. */
export function invitacion_pospuesta(clave) {
	try {
		return window.sessionStorage.getItem('prueba:invitacion:' + clave) === '1'
	} catch (error) {
		return false
	}
}

/** Retiene el cierre tras una recarga y lo elimina cuando termina la sesión. */
export function registrar_invitacion_pospuesta(clave, pospuesta) {
	try {
		const llave = 'prueba:invitacion:' + clave
		if (pospuesta) window.sessionStorage.setItem(llave, '1')
		else window.sessionStorage.removeItem(llave)
	} catch (error) {
		/* El estado en memoria mantiene el comportamiento al navegar dentro de la SPA. */
	}
}

/** Identifica el hilo de bienvenida, incluso después de que Soporte lo haya cerrado. */
export function ticket_del_recorrido(tickets) {
	const disponibles = (tickets || []).filter(ticket => ticket && ticket.id != null)
	return disponibles.find(ticket => ticket.primer_recorrido === true)
		|| disponibles.find(ticket => /prueba\s+gratuita/i.test(String(ticket.name || '')))
		|| null
}

/** Lleva la posición del reproductor a milisegundos enteros dentro del video. */
export function posicion_en_ms(segundos) {
	return Math.max(0, Math.min(DURACION_MS, Math.round(segundos * 1000)))
}

/** El punto mostrado y el de apertura coinciden, incluso si el cabezal se dejó al final tras un salto. */
export function posicion_para_retomar(recorrido, pendiente = null) {
	if (!recorrido || recorrido.completo) return 0

	const local_es_mas_nuevo = pendiente && pendiente.observado_en_ms > (recorrido.observado_en_ms || 0)
	if (!local_es_mas_nuevo && Number.isInteger(recorrido.reanudar_ms)) return recorrido.reanudar_ms

	const posicion = local_es_mas_nuevo ? pendiente.posicion_ms : recorrido.posicion_ms
	return posicion < DURACION_MS - 1000 ? posicion : 0
}

/** Formatea una posición para la tarjeta o para el tiempo de un capítulo. */
export function tiempo_visible(ms) {
	const segundos = Math.floor(ms / 1000)
	const minutos = Math.floor(segundos / 60)
	return minutos + ':' + String(segundos % 60).padStart(2, '0')
}

/** Lee solo lo que el reproductor marcó como efectivamente reproducido, incluidos los tramos disjuntos. */
export function tramos_reproducidos(played) {
	const tramos = []
	for (let indice = 0; indice < played.length; indice++) {
		const inicio = posicion_en_ms(played.start(indice))
		const fin = posicion_en_ms(played.end(indice))
		if (fin > inicio) tramos.push([inicio, fin])
	}
	return tramos
}

/** Forma la unión ordenada de los intervalos y conserva cualquier espacio que se haya saltado. */
export function fusionar_tramos(tramos) {
	const ordenados = tramos.slice().sort((a, b) => a[0] - b[0])
	return ordenados.reduce((fusionados, tramo) => {
		const ultimo = fusionados[fusionados.length - 1]
		if (ultimo && tramo[0] <= ultimo[1]) {
			ultimo[1] = Math.max(ultimo[1], tramo[1])
		} else {
			fusionados.push(tramo.slice())
		}
		return fusionados
	}, [])
}

/** Quita de los rangos nuevos lo que ya confirmó la API, sin perder los extremos que todavía faltan. */
export function restar_tramos(tramos, confirmados) {
	return confirmados.reduce((pendientes, [inicio, fin]) => {
		const restantes = []
		pendientes.forEach(([desde, hasta]) => {
			if (hasta <= inicio || desde >= fin) {
				restantes.push([desde, hasta])
			} else {
				if (desde < inicio) restantes.push([desde, inicio])
				if (hasta > fin) restantes.push([fin, hasta])
			}
		})
		return restantes
	}, tramos)
}
