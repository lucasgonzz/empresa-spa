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
