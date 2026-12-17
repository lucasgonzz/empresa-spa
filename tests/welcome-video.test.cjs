const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const video = {
	video_id: 'comerciocity-primer-recorrido-v1', url: 'https://videos.comerciocity.store/inicio.mp4',
	presentado: false, quitado: false, completo: false, tour_visto: false, posicion_ms: 0,
}
const owner = { id: 4, primer_recorrido: video }
const trial = { id: 3, prueba: { vence_at: '2027-01-01', vencida: false, primer_recorrido: video } }
const helpers = cargar('components/prueba/primer-recorrido.js')
const modal = cargar('components/prueba/PrimerIngresoModal.vue', { '@/mixins/prueba': {} }).default
const robot = cargar('components/robotito-soporte/Anfitrion.vue', {
	'./CabeceraTarjeta': {}, './Pregunta': {}, './Valoracion': {},
}).default

/** Invoca el almacenamiento de sesión real sin navegador ni tráfico de red. */
function session(user) {
	const auth = cargar('store/auth.js', {
		axios: { defaults: {} }, vue: { set(obj, key, value) { obj[key] = value } },
		'@/runtime_config': { env: () => '' }, '@/utils/canales_en_vivo': { set_canales_en_vivo() {} },
		'@/offline/sesion_sin_conexion': {},
	}).default
	const state = { auth: { authenticated: true, user: JSON.parse(JSON.stringify(user)) } }
	return { state, commit(name, value) { auth.mutations[name.split('/')[1]](state.auth, value) } }
}

test('CA3 solo la instalación inscripta por servidor y la prueba vigente ofrecen el video al dueño real', () => {
	assert.equal(helpers.recorrido_del_dueno(owner), video)
	assert.equal(helpers.recorrido_del_dueno(trial), video)
	for (const user of [null, { id: 4 }, { ...owner, owner_id: 2 }, { ...owner, es_sesion_soporte: true },
		{ ...owner, es_acceso_maestro: true }, { ...owner, es_sesion_demo: true },
		{ ...trial, prueba: { ...trial.prueba, vencida: true } }]) {
		assert.equal(helpers.recorrido_del_dueno(user), null)
	}
})

test('CA4 la diapositiva se muestra una vez y cerrar no quita el acceso de la barra', () => {
	assert.equal(helpers.invitar_al_recorrido(video, false), true)
	const presented = { ...video, presentado: true, posicion_ms: 40000 }
	assert.equal(helpers.invitar_al_recorrido(presented, false), false)
	assert.equal(helpers.show_welcome_video(presented), true)
	assert.equal(helpers.show_welcome_video({ ...video, quitado: true }), false)
	assert.equal(helpers.show_welcome_video({ ...video, completo: true }), false)
	const source = fs.readFileSync('src/components/prueba/PrimerIngresoModal.vue', 'utf8')
	for (const term of ['Lucas', 'barra de navegación', 'Robotito', 'Quitar de la barra']) assert.ok(source.includes(term))
	assert.match(source, /@shown="[^"]+"/)
	assert.match(fs.readFileSync('src/components/nav/Index.vue', 'utf8'), /<template #nav_bottom>\s*<welcome-video/)
})

test('CA4 presentar se guarda sin inventar tramos y la API vieja sigue con su invitación por sesión', async () => {
	const requests = []
	const vm = { $store: session(trial), $api: { post(url, data) {
		requests.push({ url, data })
		return Promise.resolve({ data: { primer_recorrido: { ...video, presentado: true } } })
	} } }
	await helpers.save_welcome_action(vm, 'presentar')
	assert.deepEqual(requests, [{ url: 'prueba/primer-recorrido/progreso', data: { video_id: video.video_id, accion: 'presentar' } }])
	assert.equal(vm.$store.state.auth.user.prueba.primer_recorrido.presentado, true)
	const old = { video_id: video.video_id, url: video.url, completo: false }
	vm.$store.state.auth.user.prueba.primer_recorrido = old
	await helpers.save_welcome_action(vm, 'presentar')
	assert.equal(requests.length, 1)
	assert.equal(helpers.invitar_al_recorrido(old, false), true)
	assert.equal(helpers.show_welcome_video(old), false)
})

test('CA4 el acceso reabre el reproductor original y quitar espera la respuesta antes de retirarlo', async () => {
	const nav = cargar('components/prueba/WelcomeVideo.vue').default
	const opened = []
	const vm = Object.assign(nav.data(), nav.methods, {
		$store: session(owner), $bvModal: { show(id) { opened.push(id) } },
		$api: { post(url, body) {
			assert.deepEqual(body, { video_id: video.video_id, accion: 'quitar' })
			return Promise.resolve({ data: { primer_recorrido: { ...video, quitado: true } } })
		} },
	})
	vm.open_video()
	assert.deepEqual(opened, ['prueba-primer-recorrido'])
	const pending = vm.remove_video()
	assert.equal(vm.$store.state.auth.user.primer_recorrido.quitado, false)
	await pending
	assert.equal(vm.$store.state.auth.user.primer_recorrido.quitado, true)
	assert.equal(vm.$store.state.auth.user.prueba, undefined)
})

test('CA4 una confirmación de reproducción completa cierra el video, un salto incompleto lo deja abierto', () => {
	const hidden = []
	const vm = { $store: session(owner), recorrido: video, clave_recorrido: helpers.clave_del_recorrido(owner),
		$bvModal: { hide(id) { hidden.push(id) } } }
	modal.methods.actualizar_recorrido.call(vm, { ...video, posicion_ms: helpers.DURACION_MS })
	assert.deepEqual(hidden, [])
	modal.methods.actualizar_recorrido.call(vm, { ...video, completo: true })
	assert.deepEqual(hidden, ['prueba-primer-recorrido'])
	assert.equal(vm.$store.state.auth.user.primer_recorrido.completo, true)
})

test('CA5 quitar y completar habilitan la bienvenida una sola vez sin afectar el recorrido anterior', () => {
	assert.equal(helpers.welcome_tour_pending(video), false)
	assert.equal(helpers.welcome_tour_pending({ ...video, quitado: true }), true)
	assert.equal(helpers.welcome_tour_pending({ ...video, completo: true }), true)
	assert.equal(helpers.welcome_tour_pending({ ...video, quitado: true, tour_visto: true }), false)
	assert.equal(helpers.welcome_tour_pending({ completo: true }), false)
})

test('CA5 una respuesta anterior no resucita el acceso ni pisa el avance y otra cuenta ignora el guardado', async () => {
	const vm = { $store: session(owner), $api: { post() {
		return Promise.resolve({ data: { primer_recorrido: { ...video, presentado: true } } })
	} } }
	const late = helpers.save_welcome_action(vm, 'presentar')
	const current = { ...video, quitado: true, tour_visto: true, posicion_ms: 15000, observado_en_ms: 150 }
	vm.$store.state.auth.user.primer_recorrido = current
	await late
	assert.deepEqual(vm.$store.state.auth.user.primer_recorrido, { ...current, presentado: true })
	const previous = helpers.save_welcome_action(vm, 'presentar')
	vm.$store.state.auth.user = { ...owner, id: 99 }
	await previous
	assert.equal(vm.$store.state.auth.user.primer_recorrido.presentado, false)
})

test('CA5 el guion usa los anclajes reales e incluye ejemplos para Soporte y ambos modos de aprender', () => {
	const steps = cargar('tours/welcome.js').welcome_steps()
	assert.ok(steps.some(step => step.ancla === 'soporte.abrir'))
	assert.ok(steps.some(step => step.selector === '[data-nav-tutoriales]'))
	const text = steps.map(step => step.texto).join(' ')
	for (const term of ['Agentes', 'Soporte', 'texto', 'video', 'Robotito', 'Tutoriales', 'Bitácora', 'Cursos', '¿']) assert.ok(text.includes(term), term)
})

test('CA5 el primer paso real confirma tour_visto una vez y no reporta pasos de tickets', async () => {
	const sent = []
	const user = { ...owner, primer_recorrido: { ...video, quitado: true } }
	const vm = { $store: session(user), $api: { post(url, body) {
		sent.push(body.accion)
		return Promise.resolve({ data: { primer_recorrido: { ...user.primer_recorrido, tour_visto: true } } })
	} }, evento() { assert.fail('no es un ticket') } }
	const run = { welcome: true, mostrados: new Set(), guia: {} }
	await robot.methods.mostrar_paso.call(vm, run, 1)
	await robot.methods.mostrar_paso.call(vm, run, 2)
	assert.deepEqual(sent, ['tour_visto'])
	assert.equal(vm.$store.state.auth.user.primer_recorrido.tour_visto, true)
})
