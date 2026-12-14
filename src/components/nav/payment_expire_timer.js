// Temporizador con dueño del aviso de pago (PaymentExpire.vue). Ticket #232.
//
// Antes el componente programaba un setInterval nuevo en cada login, sin guardar el id ni limpiarlo: los
// temporizadores se acumulaban y el modal podía abrirse con la sesión cerrada. Esta fábrica pura (sin Vue)
// garantiza un solo temporizador, lo cancela al cerrar sesión y reevalúa la regla en cada vuelta.

/**
 * Crea el temporizador del aviso de pago.
 *
 * @param {Object} opciones
 * @param {Function} opciones.should_open Devuelve true si corresponde abrir el modal ahora.
 * @param {Function} opciones.open Abre el modal.
 * @param {Function} opciones.close Cierra el modal.
 * @param {Function} [opciones.schedule] Programa un intervalo (por defecto setInterval).
 * @param {Function} [opciones.cancel] Cancela un intervalo (por defecto clearInterval).
 * @param {Number} [opciones.interval_ms] Cadencia en milisegundos (por defecto 60000).
 * @returns {{sync: Function, revalidate: Function, stop: Function, is_running: Function}}
 */
export function create_payment_notice_timer(opciones) {
	// Dependencias, con los temporizadores globales por defecto (se resuelven al usarlos, no al definir).
	const should_open = opciones.should_open
	const open = opciones.open
	const close = opciones.close
	const schedule = opciones.schedule || function (fn, ms) { return setInterval(fn, ms) }
	const cancel = opciones.cancel || function (id) { return clearInterval(id) }
	const interval_ms = opciones.interval_ms || 60000
	// Id del temporizador vivo; null si no hay ninguno.
	let timer_id = null
	// Bandera: hay un temporizador programado (el id puede ser cualquier valor, incluso 0).
	let running = false

	/**
	 * Cada vuelta reevalúa la regla: abre si corresponde; si no (pagó, cambió el vencimiento, cerró
	 * sesión, pasó a prueba), cierra el modal si estaba abierto.
	 */
	function tick() {
		if (should_open()) {
			open()
		} else {
			close()
		}
	}

	/**
	 * Cancela el temporizador. Idempotente.
	 */
	function stop() {
		if (!running) {
			return
		}
		cancel(timer_id)
		timer_id = null
		running = false
	}

	/**
	 * Sincroniza con la sesión: autenticado programa UN temporizador (idempotente); si no, lo cancela y
	 * cierra el modal.
	 *
	 * @param {Boolean} is_authenticated Si hay sesión iniciada.
	 */
	function sync(is_authenticated) {
		if (is_authenticated) {
			if (!running) {
				timer_id = schedule(tick, interval_ms)
				running = true
			}
			return
		}
		stop()
		close()
	}

	/**
	 * Reevalúa sin abrir: si ya no corresponde el modal (vencimiento movido, usuario distinto), lo cierra.
	 */
	function revalidate() {
		if (!should_open()) {
			close()
		}
	}

	/**
	 * @returns {Boolean} Si hay un temporizador programado.
	 */
	function is_running() {
		return running
	}

	return { sync, revalidate, stop, is_running }
}
