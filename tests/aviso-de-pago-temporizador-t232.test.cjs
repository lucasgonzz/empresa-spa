// Ticket de soporte #232 (misión soporte-t232-m71): el aviso de pago programaba un setInterval nuevo en cada
// login, sin guardar el id ni limpiarlo nunca (temporizadores acumulados, modal que se abría con la sesión
// cerrada). Estos tests fijan el temporizador con dueño (payment_expire_timer.js) y su cableado en
// PaymentExpire.vue. CA9 a CA12 del PLAN. Las fechas son fijas: nunca se usa el reloj real.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/**
 * Arma una fábrica de temporizadores falsos: guarda cada programación y permite disparar el tick a mano.
 *
 * @returns {Object} { schedule, cancel, programados, vivos, disparar }
 */
function crear_reloj_falso() {
	// Todas las programaciones hechas: { id, fn, ms, vivo }.
	const programados = []
	return {
		programados,
		schedule(fn, ms) {
			const id = programados.length + 1
			programados.push({ id, fn, ms, vivo: true })
			return id
		},
		cancel(id) {
			const encontrado = programados.filter(p => p.id === id)
			encontrado.forEach(p => { p.vivo = false })
			this.cancelados.push(id)
		},
		cancelados: [],
		vivos() {
			return programados.filter(p => p.vivo)
		},
		// Dispara el tick de todos los temporizadores vivos.
		disparar() {
			programados.filter(p => p.vivo).forEach(p => p.fn())
		},
	}
}

/**
 * Crea el temporizador con dependencias falsas y espías de open/close.
 *
 * @param {Object} estado Objeto mutable { abrir: Boolean } que decide should_open.
 * @returns {Object} { timer, reloj, llamadas }
 */
function armar(estado) {
	const { create_payment_notice_timer } = cargar('components/nav/payment_expire_timer.js')
	const reloj = crear_reloj_falso()
	// Cuenta de aperturas y cierres.
	const llamadas = { open: 0, close: 0 }
	const timer = create_payment_notice_timer({
		should_open: () => estado.abrir,
		open: () => { llamadas.open++ },
		close: () => { llamadas.close++ },
		schedule: (fn, ms) => reloj.schedule(fn, ms),
		cancel: id => reloj.cancel(id),
		interval_ms: 60000,
	})
	return { timer, reloj, llamadas }
}

test('CA9 un solo temporizador: sync(true) repetido no suma y el re-login deja uno vivo', () => {
	const { timer, reloj } = armar({ abrir: false })
	timer.sync(true)
	timer.sync(true)
	timer.sync(true)
	assert.equal(reloj.programados.length, 1)
	assert.equal(reloj.programados[0].ms, 60000)
	assert.equal(timer.is_running(), true)
	// Cierra sesión y vuelve a entrar: queda un solo temporizador vivo.
	timer.sync(false)
	timer.sync(true)
	assert.equal(reloj.vivos().length, 1)
	assert.equal(timer.is_running(), true)
})

test('CA10 al cerrar sesión se cancela el temporizador y un tick pendiente no abre el modal', () => {
	const estado = { abrir: true }
	const { timer, reloj, llamadas } = armar(estado)
	timer.sync(true)
	const id = reloj.programados[0].id
	const tick_pendiente = reloj.programados[0].fn
	timer.sync(false)
	assert.deepEqual(reloj.cancelados, [id])
	assert.equal(llamadas.close, 1)
	assert.equal(timer.is_running(), false)
	// Sin sesión should_open pasa a false: un tick que quedara pendiente no abre.
	estado.abrir = false
	tick_pendiente()
	assert.equal(llamadas.open, 0)
	// stop() dos veces no rompe y no cancela de más.
	timer.stop()
	timer.stop()
	assert.deepEqual(reloj.cancelados, [id])
})

test('CA11 si el vencimiento cambió el tick cierra y no abre; revalidate sólo cierra', () => {
	const estado = { abrir: true }
	const { timer, reloj, llamadas } = armar(estado)
	timer.sync(true)
	reloj.disparar()
	assert.equal(llamadas.open, 1)
	// El vencimiento se movió a futuro (o cambió el usuario): ya no corresponde abrir.
	estado.abrir = false
	reloj.disparar()
	assert.equal(llamadas.open, 1)
	assert.ok(llamadas.close >= 1, 'el tick cierra el modal')
	// revalidate: con false cierra; con true no llama nada.
	const cierres_antes = llamadas.close
	timer.revalidate()
	assert.equal(llamadas.close, cierres_antes + 1)
	estado.abrir = true
	const aperturas = llamadas.open
	const cierres = llamadas.close
	timer.revalidate()
	assert.equal(llamadas.open, aperturas)
	assert.equal(llamadas.close, cierres)
})

test('CA12 el componente PaymentExpire carga sin moment, usa un solo setInterval y lo limpia', () => {
	const componente = cargar('components/nav/PaymentExpire.vue').default
	// Reloj del componente fijo: martes 15/12/2026 13:00 (día de vencimiento hábil). Se reemplaza global.Date.
	const DateReal = global.Date
	const setInterval_real = global.setInterval
	const clearInterval_real = global.clearInterval
	class DateFija extends DateReal {
		constructor(...args) {
			if (args.length === 0) {
				super(2026, 11, 15, 13, 0, 0)
			} else {
				super(...args)
			}
		}
	}
	// Espías de los temporizadores globales.
	const intervalos = []
	const limpiados = []
	// Llamadas al modal.
	const modal = { show: [], hide: [] }
	// Instancia falsa: sesión iniciada, cliente real con pago al día de hoy.
	const instancia = {
		authenticated: true,
		user: { id: 1 },
		owner: { payment_expired_at: '2026-12-15' },
		$bvModal: { show: id => modal.show.push(id), hide: id => modal.hide.push(id) },
	}
	try {
		global.Date = DateFija
		global.setInterval = (fn, ms) => { intervalos.push({ fn, ms }); return intervalos.length }
		global.clearInterval = id => { limpiados.push(id) }
		componente.created.call(instancia)
		componente.mounted.call(instancia)
		assert.equal(intervalos.length, 1, 'created + mounted autenticado programa un solo intervalo')
		componente.watch.authenticated.call(instancia, true)
		assert.equal(intervalos.length, 1, 'watch.authenticated(true) no suma otro')
		// Con sesión y día de vencimiento el tick abre el modal.
		intervalos[0].fn()
		assert.deepEqual(modal.show, ['aviso-vencido'])
		// Sesión cerrada: el tick no abre nada.
		instancia.authenticated = false
		intervalos[0].fn()
		assert.equal(modal.show.length, 1)
		instancia.authenticated = true
		instancia.user = null
		intervalos[0].fn()
		assert.equal(modal.show.length, 1)
		instancia.user = { id: 1 }
		// Cierre de sesión: se limpia y se cierra el modal.
		componente.watch.authenticated.call(instancia, false)
		assert.equal(limpiados.length, 1)
		assert.ok(modal.hide.includes('aviso-vencido'))
		// Destrucción del componente: limpia (idempotente, no rompe).
		componente.watch.authenticated.call(instancia, true)
		componente.beforeDestroy.call(instancia)
		assert.equal(limpiados.length, 2)
		// Textos computados el día anterior (14/12 13:33), con otro "ahora" fijo.
		global.Date = class extends DateReal {
			constructor(...args) {
				if (args.length === 0) {
					super(2026, 11, 14, 13, 33, 0)
				} else {
					super(...args)
				}
			}
		}
		const aviso = componente.computed.payment_notice.call(instancia)
		assert.equal(aviso.status, 'due_tomorrow')
	} finally {
		global.Date = DateReal
		global.setInterval = setInterval_real
		global.clearInterval = clearInterval_real
	}
	// El template ya no tiene los textos viejos y sí el botón con tilde.
	const fs = require('node:fs')
	const path = require('node:path')
	const fuente = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'nav', 'PaymentExpire.vue'), 'utf8')
	assert.ok(!fuente.includes('Quedan'))
	assert.ok(!fuente.includes('HA EXPIRADO'))
	assert.ok(!fuente.includes('HOY ES EL ULTIMO DIA'))
	assert.ok(fuente.includes('Ya pagué'))
})
