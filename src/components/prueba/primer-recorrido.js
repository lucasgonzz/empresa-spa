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

/** Al contratar se conserva la prueba sin vencimiento. Solo la API nueva autoriza continuar su video. */
export function contracted_welcome(user) {
	const trial = user && user.prueba
	return Boolean(trial && trial.activa === true && trial.vence_at === null && !trial.vencida
		&& !user.es_sesion_demo && supports_welcome(trial.primer_recorrido))
}

/** Devuelve el recorrido publicado para el dueño en una sesión propia y vigente. */
export function recorrido_del_dueno(user) {
	if (!user || user.owner_id || user.es_acceso_maestro || user.es_sesion_soporte) return null
	/* Las pruebas ingresan también por token. Una demo compartida no habilita un alta paga. */
	const recorrido = prueba_vigente(user) || contracted_welcome(user) ? user.prueba.primer_recorrido
		: !user.es_sesion_demo && !user.prueba ? user.primer_recorrido : null
	return recorrido && recorrido.video_id && recorrido.url ? recorrido : null
}

/** Una API anterior admite únicamente el guardado de reproducción. */
export function supports_welcome(video) {
	return Boolean(video && ['presentado', 'quitado', 'tour_visto'].every(field => typeof video[field] === 'boolean'))
}

/** La invitación inicial pasa a la barra al presentarse. En versiones anteriores sigue siendo por sesión. */
export function invitar_al_recorrido(recorrido, pospuesto) {
	return Boolean(recorrido && !recorrido.completo && !recorrido.quitado && !recorrido.presentado && !pospuesto)
}

/** La pausa y el cierre dejan disponible el enlace. Solo retirarlo o completar el video lo oculta. */
export function show_welcome_video(video) {
	return supports_welcome(video) && !video.completo && !video.quitado
}

/** El servidor confirma los tramos vistos, por eso saltar al final del video no inicia el tour. */
export function welcome_tour_pending(video) {
	return supports_welcome(video) && (video.completo || video.quitado) && !video.tour_visto
}

/** Guarda un hito sin modificar el tiempo de reproducción. La clave evita cruzar respuestas entre cuentas. */
export function save_welcome_action(vm, action) {
	const user = vm.$store.state.auth.user
	const video = recorrido_del_dueno(user)
	const key = clave_del_recorrido(user)
	if (!supports_welcome(video)) return Promise.resolve(false)

	return vm.$api.post('prueba/primer-recorrido/progreso', { video_id: video.video_id, accion: action }, {
		skip_navigation_cancel: true, skip_global_error_event: true, timeout: 10000,
	}).then(function (response) {
		const updated = response.data && response.data.primer_recorrido
		if (!supports_welcome(updated) || updated.video_id !== video.video_id || key !== clave_del_recorrido(vm.$store.state.auth.user)) return false
		vm.$store.commit('auth/setWelcomeProgress', { key, video: updated })
		return true
	}).catch(function () {
		/* La barra no se retira de forma optimista. El siguiente ingreso vuelve a intentar los hitos pendientes. */
		return false
	})
}

/** Combina confirmaciones fuera de orden sin perder hitos ni retroceder al inicio del video. */
export function merge_welcome_progress(current, updated) {
	const latest = (current.observado_en_ms || 0) > (updated.observado_en_ms || 0) ? current : updated
	const result = Object.assign({}, latest)
	;['presentado', 'quitado', 'tour_visto', 'completo'].forEach(function (flag) {
		if (current[flag] || updated[flag]) result[flag] = true
	})
	return result
}

/** Identifica la invitación de un dueño sin guardar credenciales de la sesión. */
export function clave_del_recorrido(user) {
	const recorrido = recorrido_del_dueno(user)
	return recorrido ? user.id + ':' + recorrido.video_id : null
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
