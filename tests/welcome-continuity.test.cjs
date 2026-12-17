const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')
const helpers = cargar('components/prueba/primer-recorrido.js')
const { prueba_vigente, abre_sola_la_conversacion } = cargar('components/asistente-ia/prueba_en_soporte.js')
const nav = cargar('components/nav/Index.vue', { '@/components/robotito-soporte/Anfitrion': {} }).default
const host = cargar('components/robotito-soporte/Anfitrion.vue', {
	'./CabeceraTarjeta': {}, './Pregunta': {}, './Valoracion': {},
}).default
const video = {
	video_id: 'comerciocity-primer-recorrido-v1', url: 'https://videos.comerciocity.store/inicio.mp4',
	presentado: true, quitado: false, tour_visto: false, completo: false, posicion_ms: 24000,
}

/** Sesión propia después de contratar. El servidor conserva la prueba pero quita el vencimiento. */
function session(changes = {}) {
	const user = {
		id: 6, robotito_soporte_habilitado: false,
		prueba: { activa: true, vencida: false, vence_at: null, primer_recorrido: { ...video, ...changes } },
	}
	return { $store: { state: { auth: { authenticated: true, user }, demo: { es_demo: false } } }, $route: { name: 'article' } }
}

test('CA7 al contratar se conserva el punto del video sin abrir la conversación de prueba', async () => {
	const vm = session()
	const user = vm.$store.state.auth.user
	assert.equal(prueba_vigente(user), false)
	assert.equal(abre_sola_la_conversacion(user), false)
	assert.equal(nav.computed.welcome_available.call(vm), true)
	assert.equal(helpers.posicion_para_retomar(helpers.recorrido_del_dueno(user)), 24000)
	const updates = []
	vm.$store.commit = (key, value) => updates.push([key, value.video.quitado])
	vm.$api = { post(url, body) {
		assert.equal(url, 'prueba/primer-recorrido/progreso')
		assert.equal(body.accion, 'quitar')
		return Promise.resolve({ data: { primer_recorrido: { ...video, quitado: true } } })
	} }
	assert.equal(await helpers.save_welcome_action(vm, 'quitar'), true)
	assert.deepEqual(updates, [['auth/setWelcomeProgress', true]])
})

test('CA7 al quitar o terminar solo se monta la bienvenida local y nunca se consultan guías remotas', () => {
	for (const change of [{ quitado: true }, { completo: true }]) {
		const vm = session(change)
		vm.usuario_id = nav.computed.usuario_robotito.call(vm)
		assert.equal(vm.usuario_id, null)
		vm.local_welcome_id = nav.computed.local_welcome_id.call(vm)
		assert.equal(vm.local_welcome_id, 6)
		assert.equal(host.computed.welcome_key.call(vm), '6:' + video.video_id)
		let starts = 0
		const listeners = []
		vm.start_welcome = () => starts++
		vm.$root = { $on(event) { listeners.push(event) } }
		vm.refrescar = vm.cargar = () => assert.fail('sin permiso de consultas remotas')
		const browser = { addEventListener() {}, hidden: false }
		global.window = global.document = browser
		try { host.mounted.call(vm) } finally { delete global.window; delete global.document }
		assert.equal(starts, 1)
		assert.ok(listeners.includes('bv::modal::hidden'))
		vm.$store.state.auth.user.prueba.primer_recorrido.tour_visto = true
		assert.equal(host.computed.welcome_key.call(vm), null)
	}
})

test('CA7 la continuidad exige la nueva API y una sesión propia sin vencimiento ni bloqueos', () => {
	const vm = session()
	const user = vm.$store.state.auth.user
	for (const patch of [{ activa: false }, { vence_at: undefined }, { vencida: true }, { primer_recorrido: { ...video, tour_visto: undefined } }]) {
		assert.equal(helpers.recorrido_del_dueno({ ...user, prueba: { ...user.prueba, ...patch } }), null)
	}
	for (const patch of [{ es_acceso_maestro: true }, { es_sesion_soporte: true }, { owner_id: 9 }, { es_sesion_demo: true }]) {
		assert.equal(helpers.recorrido_del_dueno({ ...user, ...patch }), null)
	}
	for (const patch of [{ authenticated: false }, { version_bloqueada: true }, { sesion_sin_conexion: true }]) {
		const blocked = session({ quitado: true })
		Object.assign(blocked.$store.state.auth, patch)
		assert.equal(nav.computed.local_welcome_id.call(blocked), null)
	}
})
