// Ticket de soporte #232 (misión soporte-t232-m71, revisión ronda 1): los computed del aviso de pago usaban
// new Date() (no reactivo) y Vue 2 los cachea. Con la pestaña abierta del 14/12 al 15/12 el tick abría el modal
// con el texto viejo (vacío) y la línea seguía diciendo "vence mañana". Este test carga el componente con Vue 2
// real, mueve el reloj (fijo, nunca el real) y dispara el tick del temporizador.
const test = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false

/**
 * Arma el componente real con reloj, temporizador y modal falsos.
 *
 * @param {Array} reloj_inicial [año, mes0, día, hora, minuto] del "ahora" inicial.
 * @param {String} vencimiento Fecha payment_expired_at del dueño.
 * @returns {Object} { vm, avanzar, tick, modal, restaurar }
 */
function armar(reloj_inicial, vencimiento) {
	const componente = cargar('components/nav/PaymentExpire.vue').default
	const DateReal = global.Date
	const setInterval_real = global.setInterval
	const clearInterval_real = global.clearInterval
	// Reloj fijo mutable: lo que devuelve new Date() sin argumentos.
	const reloj = { actual: reloj_inicial }
	class DateFija extends DateReal {
		constructor(...args) {
			if (args.length === 0) {
				super(...reloj.actual)
			} else {
				super(...args)
			}
		}
	}
	const intervalos = []
	// Llamadas al modal con una foto del texto que tenía el componente en ese instante.
	const modal = { show: [], hide: [] }
	global.Date = DateFija
	global.setInterval = (fn, ms) => { intervalos.push({ fn, ms }); return intervalos.length }
	global.clearInterval = () => {}
	// Estado de sesión reactivo, que en la app viene del store/mixin global.
	const estado = Vue.observable({ authenticated: true, user: { id: 1 }, owner: { payment_expired_at: vencimiento } })
	let vm = null
	Vue.prototype.$bvModal = {
		show: id => modal.show.push({ id, texto: vm.payment_notice.modal }),
		hide: id => modal.hide.push(id),
	}
	vm = new Vue(Object.assign({}, componente, {
		computed: Object.assign({}, componente.computed, {
			authenticated() { return estado.authenticated },
			user() { return estado.user },
			owner() { return estado.owner },
		}),
		render(h) { return h('div') },
	}))
	// Monta sin DOM: sólo se necesita el hook mounted.
	componente.mounted.call(vm)
	return {
		vm,
		modal,
		avanzar(nuevo) { reloj.actual = nuevo },
		tick() { intervalos[0].fn() },
		restaurar() {
			global.Date = DateReal
			global.setInterval = setInterval_real
			global.clearInterval = clearInterval_real
			vm.$destroy()
		},
	}
}

test('la pestaña abierta el 14/12 recalcula al cruzar la medianoche: texto de hoy y modal con texto', () => {
	// Lunes 14/12/2026 13:33, vence el 15/12.
	const ctx = armar([2026, 11, 14, 13, 33], '2026-12-15')
	try {
		assert.equal(ctx.vm.payment_notice.status, 'due_tomorrow')
		assert.equal(ctx.vm.days_before_expire, 1)
		// El 14/12 el tick no abre nada y el computed queda cacheado.
		ctx.tick()
		assert.equal(ctx.modal.show.length, 0)
		// Martes 15/12 09:00 sin recargar la pestaña.
		ctx.avanzar([2026, 11, 15, 9, 0])
		ctx.tick()
		assert.equal(ctx.vm.now.getDate(), 15, 'now se refresca en cada vuelta')
		assert.equal(ctx.vm.payment_notice.status, 'due_today')
		assert.equal(ctx.vm.days_before_expire, 0)
		// El modal se abre en el siguiente ciclo de Vue, con el texto ya recalculado.
		return Vue.nextTick().then(() => {
			assert.equal(ctx.modal.show.length, 1, 'el tick abre el modal')
			assert.equal(ctx.modal.show[0].id, 'aviso-vencido')
			assert.ok(ctx.modal.show[0].texto.length > 0, 'nunca un modal en blanco')
			assert.ok(ctx.modal.show[0].texto.includes('15/12/2026'))
		}).then(() => ctx.restaurar(), error => { ctx.restaurar(); throw error })
	} catch (error) {
		ctx.restaurar()
		throw error
	}
})

test('el cartel que no estaba el 12/12 aparece tras el tick del 13/12', () => {
	// Sábado 12/12/2026, vence el 15/12: faltan 3 días, sin cartel.
	const ctx = armar([2026, 11, 12, 10, 0], '2026-12-15')
	try {
		assert.equal(ctx.vm.mostrar_cartel, false)
		ctx.avanzar([2026, 11, 13, 10, 0])
		ctx.tick()
		assert.equal(ctx.vm.mostrar_cartel, true, 'faltan 2 días: el cartel se dibuja')
		assert.equal(ctx.vm.payment_notice.status, 'upcoming')
	} finally {
		ctx.restaurar()
	}
})

test('should_open no abre si el texto del modal quedaría vacío', () => {
	// Vencimiento lejano: la regla de apertura no corresponde y el modal tendría texto vacío.
	const ctx = armar([2026, 11, 14, 13, 33], '2027-03-01')
	try {
		ctx.tick()
		return Vue.nextTick().then(() => {
			assert.equal(ctx.modal.show.length, 0)
		}).then(() => ctx.restaurar(), error => { ctx.restaurar(); throw error })
	} catch (error) {
		ctx.restaurar()
		throw error
	}
})
