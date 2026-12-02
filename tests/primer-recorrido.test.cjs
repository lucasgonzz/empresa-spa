const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const recorrido = {
	video_id: 'comerciocity-primer-recorrido-v1',
	url: 'https://videos.comerciocity.store/landing-prueba/comerciocity-primer-recorrido-v1.mp4',
	posicion_ms: 0,
	porcentaje_visto: 0,
	completo: false,
}
const dueno = { id: 2, prueba: { vence_at: '2026-12-08', vencida: false, primer_recorrido: recorrido } }

test('solo el dueño de una prueba habilitada ve el recorrido; completar oculta la invitación de ingreso', () => {
	const { recorrido_del_dueno, invitar_al_recorrido } = cargar('components/prueba/primer-recorrido.js')
	assert.equal(recorrido_del_dueno(dueno), recorrido)
	assert.equal(invitar_al_recorrido(recorrido, false), true)
	assert.equal(invitar_al_recorrido({ ...recorrido, posicion_ms: 221000 }, false), true, 'se ofrece al volver a ingresar')
	assert.equal(invitar_al_recorrido(recorrido, true), false, 'se pospone durante la sesión actual')
	assert.equal(invitar_al_recorrido({ ...recorrido, completo: true }, false), false)
	assert.equal(recorrido_del_dueno({ ...dueno, owner_id: 3 }), null)
	assert.equal(recorrido_del_dueno({ ...dueno, es_acceso_maestro: true }), null)
	assert.equal(recorrido_del_dueno({ ...dueno, es_sesion_soporte: true }), null)
	assert.equal(recorrido_del_dueno({ ...dueno, prueba: { ...dueno.prueba, vencida: true } }), null)
	assert.equal(recorrido_del_dueno({ ...dueno, prueba: { ...dueno.prueba, primer_recorrido: null } }), null)
})

test('la tarjeta identifica el hilo de la prueba aunque esté cerrado y otro tenga mensajes sin leer', () => {
	const { ticket_del_recorrido } = cargar('components/prueba/primer-recorrido.js')
	const hilo = { id: 12, name: 'Prueba gratuita: Almacén', status: 'closed' }
	const otro = { id: 28, name: 'Consulta por stock', status: 'open', unread_messages_count: 4 }
	assert.equal(ticket_del_recorrido([otro, hilo]), hilo)
	assert.equal(ticket_del_recorrido([otro]), null)
	const reutilizado = { ...otro, primer_recorrido: true }
	assert.equal(ticket_del_recorrido([hilo, reutilizado]), reutilizado, 'preferir el hilo compartido que marcó Soporte')
})

test('Soporte conserva el acceso en el hilo marcado incluso si el video ya se vio completo', () => {
	const componente = cargar('components/asistente-ia/Soporte.vue', {
		'@/common-vue/components/support-chat/Conversation': {},
		'@/common-vue/components/support-chat/MessageInput': {},
		'@/components/asistente-ia/Icono': {},
		'@/components/asistente-ia/traspaso': {},
	}).default
	const ticket = { id: 12, name: 'Consultas del comercio', status: 'open', origen: 'whatsapp', primer_recorrido: true }
	const vm = {
		recorrido: { ...recorrido, completo: true },
		tickets: [ticket, { id: 28, status: 'open', origen: 'erp' }],
		seleccionado_id: 12,
	}
	assert.equal(componente.computed.mostrar_recorrido.call(vm), true)
	assert.equal(componente.computed.texto_recorrido.call(vm), 'Volver a ver el primer recorrido')
	assert.equal(componente.computed.ticket_abierto.call(vm), ticket)
	vm.seleccionado_id = 28
	assert.equal(componente.computed.mostrar_recorrido.call(vm), false)
})

test('los 12 capítulos tienen los tiempos originales y los saltos no cuentan como reproducción', () => {
	const { CAPITULOS, tramos_reproducidos, fusionar_tramos, restar_tramos } = cargar('components/prueba/primer-recorrido.js')
	assert.deepEqual(CAPITULOS.map(capitulo => capitulo.ms), [
		0, 152833, 210700, 620333, 844900, 1471933, 1761600, 1965100, 2540467, 2667933, 2880633, 3374767,
	])
	const rangos = [[0, 60], [1800, 1840]]
	const played = { length: rangos.length, start: i => rangos[i][0], end: i => rangos[i][1] }
	assert.deepEqual(tramos_reproducidos(played), [[0, 60000], [1800000, 1840000]])
	assert.deepEqual(fusionar_tramos([[0, 60000], [30000, 50000], [1800000, 1840000]]), [[0, 60000], [1800000, 1840000]])
	assert.deepEqual(restar_tramos([[0, 60000], [1800000, 1840000]], [[0, 40000], [1810000, 1820000]]), [
		[40000, 60000], [1800000, 1810000], [1820000, 1840000],
	])
})

test('el punto de reanudación prioriza el avance observado más reciente y los capítulos omitidos al final', () => {
	const { DURACION_MS, posicion_para_retomar } = cargar('components/prueba/primer-recorrido.js')
	const sin_terminar = { ...recorrido, posicion_ms: DURACION_MS, observado_en_ms: 100, reanudar_ms: 60000 }
	assert.equal(posicion_para_retomar(sin_terminar), 60000)
	assert.equal(posicion_para_retomar(sin_terminar, { posicion_ms: 20000, observado_en_ms: 10 }), 60000)
	assert.equal(posicion_para_retomar(sin_terminar, { posicion_ms: 20000, observado_en_ms: 110 }), 20000)
	assert.equal(posicion_para_retomar({ ...sin_terminar, completo: true }), 0)
})

test('el reproductor reintenta los tramos de un envío fallido sin contar el salto como visto', () => {
	const modal = cargar('components/prueba/PrimerRecorridoModal.vue').default
	const rangos = [[0, 60]]
	const llamadas = []
	const vm = Object.assign(modal.data(), modal.methods, {
		recorrido,
		ultima_posicion: 0,
		$refs: { video: {
			currentTime: 1800,
			played: { get length() { return rangos.length }, start: i => rangos[i][0], end: i => rangos[i][1] },
		} },
		$emit() {},
		$api: { post(url, cuerpo) {
			llamadas.push({ url, cuerpo })
			return llamadas.length === 1
				? Promise.reject(new Error('Conexión interrumpida'))
				: Promise.resolve({ data: { primer_recorrido: { ...recorrido, posicion_ms: cuerpo.posicion_ms } } })
		} },
	})
	return vm.guardar().then(() => {
		assert.deepEqual(vm.pendiente.tramos, [[0, 60000]])
		assert.equal(llamadas[0].url, 'prueba/primer-recorrido/progreso')
		assert.equal(llamadas[0].cuerpo.posicion_ms, 1800000)
		rangos.push([1800, 1840])
		vm.$refs.video.currentTime = 1840
		return vm.guardar()
	}).then(() => {
		assert.deepEqual(llamadas[1].cuerpo.tramos, [[0, 60000], [1800000, 1840000]])
		assert.equal(vm.pendiente, null)
		assert.equal(vm.guardar(), undefined)
		assert.equal(llamadas.length, 2)
	})
})

test('la invitación abre el mismo reproductor que la tarjeta y deja de mostrar el video al posponer en esta sesión', () => {
	const modal = cargar('components/prueba/PrimerIngresoModal.vue', { '@/mixins/prueba': {} }).default
	const llamadas = []
	const vm = Object.assign(modal.data(), modal.methods, {
		recorrido,
		$bvModal: {
			hide: id => llamadas.push(['cerrar', id]),
			show: id => llamadas.push(['abrir', id]),
		},
	})
	assert.equal(modal.computed.debe_mostrarse.call(vm), true)
	vm.abrir_recorrido()
	vm.al_ocultar_invitacion()
	assert.deepEqual(llamadas, [['cerrar', 'prueba-primer-ingreso'], ['abrir', 'prueba-primer-recorrido']])
	assert.equal(modal.computed.debe_mostrarse.call(vm), false)
	assert.equal(modal.computed.debe_mostrarse.call(Object.assign({}, vm, modal.data())), true, 'nueva sesión')
})

test('un avance pendiente sobrevive al vaciado de localStorage al salir y se recupera para el mismo dueño', () => {
	const modal = cargar('components/prueba/PrimerRecorridoModal.vue').default
	const previo = global.window
	const almacenamiento = () => {
		const datos = new Map()
		return {
			getItem: clave => datos.get(clave),
			setItem: (clave, valor) => datos.set(clave, valor),
			removeItem: clave => datos.delete(clave),
			clear: () => datos.clear(),
		}
	}
	global.window = {
		localStorage: almacenamiento(),
		sessionStorage: almacenamiento(),
	}
	try {
		const pendiente = { posicion_ms: 60000, observado_en_ms: 100, tramos: [[0, 60000]] }
		const vm = Object.assign(modal.data(), modal.methods, { pendiente, clave_guardado: 'instancia:2:video' })
		vm.persistir_pendiente_local()
		window.localStorage.clear()
		vm.pendiente = null
		vm.leer_pendiente_local()
		assert.deepEqual(vm.pendiente, pendiente)
		vm.pendiente = null
		vm.clave_guardado = 'instancia:3:video'
		vm.leer_pendiente_local()
		assert.equal(vm.pendiente, null)
	} finally {
		if (previo === undefined) delete global.window
		else global.window = previo
	}
})
