// Reglas puras del cartel de pago de la mensualidad (PaymentExpire.vue). Misión embudo-juan-pipeline, E4.
//
// Durante la prueba gratuita vigente no se tiene que dibujar ningún cartel ni modal de cobro: no le cobramos
// nada al que está probando. Las reglas viven acá, sin Vue ni store, para poder probarlas solas.
import { prueba_vigente } from '@/components/asistente-ia/prueba_en_soporte'

// Milisegundos de un día, para contar días enteros entre dos fechas.
const MS_POR_DIA = 24 * 60 * 60 * 1000

/**
 * Convierte el `payment_expired_at` del dueño a Date en hora local (igual que hacía moment): una fecha
 * sola ('2026-11-25') o con hora ('2026-11-25 10:00:00' / ISO sin zona) se interpreta como local.
 *
 * @param {String|Date} fecha_pago Fecha de vencimiento del pago.
 * @returns {Date}
 */
function parsear_fecha_local(fecha_pago) {
	if (fecha_pago instanceof Date) {
		return fecha_pago
	}
	let texto = String(fecha_pago).trim().replace(' ', 'T')
	// Sólo fecha: sin hora, Date la tomaría como UTC; se fuerza medianoche local.
	if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
		texto += 'T00:00:00'
	}
	return new Date(texto)
}

/**
 * Obtiene la fecha de vencimiento del dueño ya parseada, o null si no hay una fecha usable.
 *
 * @param {Object|null} owner Dueño de la cuenta (con `payment_expired_at`).
 * @returns {Date|null}
 */
function obtener_fecha_vencimiento(owner) {
	if (!owner || !owner.payment_expired_at) {
		return null
	}
	const fecha = parsear_fecha_local(owner.payment_expired_at)
	// Fecha inválida ('basura', '0000-00-00 00:00:00', '2026-13-45'): sin fecha usable no hay cobro.
	if (isNaN(fecha.getTime())) {
		return null
	}
	return fecha
}

/**
 * Días calendario que faltan para el vencimiento del pago. Negativo si ya venció; 999 si no hay fecha.
 * Ticket #232: se comparan días calendario locales (año/mes/día), NO instantes. Restar instantes y truncar
 * (Math.trunc o moment().diff(..., 'days')) daba 0 el día anterior al vencimiento y abría el modal de vencido
 * cada minuto. Se restan Date.UTC(a, m, d) de cada fecha: el resultado es entero exacto e inmune al cambio
 * de horario de verano. La hora del vencimiento se ignora.
 *
 * @param {Object|null} owner Dueño de la cuenta (con `payment_expired_at`).
 * @param {Date} hoy Momento actual.
 * @returns {Number}
 */
export function dias_para_vencer(owner, hoy) {
	const fecha = obtener_fecha_vencimiento(owner)
	if (!fecha) {
		return 999
	}
	// Día calendario local del vencimiento y de hoy, llevados a UTC para restar días enteros exactos.
	const dia_vencimiento = Date.UTC(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())
	const dia_hoy = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
	const dias = Math.round((dia_vencimiento - dia_hoy) / MS_POR_DIA)
	// Evita devolver -0.
	return dias || 0
}

/**
 * Fecha de vencimiento como dd/mm/aaaa (componentes locales, con ceros). Vacío si no hay fecha válida.
 *
 * @param {Object|null} owner Dueño de la cuenta.
 * @returns {String}
 */
export function format_expiration_date(owner) {
	const fecha = obtener_fecha_vencimiento(owner)
	if (!fecha) {
		return ''
	}
	// Día y mes con dos dígitos.
	const dia = String(fecha.getDate()).padStart(2, '0')
	const mes = String(fecha.getMonth() + 1).padStart(2, '0')
	return dia + '/' + mes + '/' + fecha.getFullYear()
}

/**
 * Textos del aviso de pago según los días calendario que faltan.
 * `status`: 'no_date' | 'upcoming' | 'due_tomorrow' | 'due_today' | 'expired'. `line` es la línea del cartel;
 * `modal` el texto del modal (vacío si no corresponde abrirlo).
 *
 * @param {Object|null} owner Dueño de la cuenta.
 * @param {Date} hoy Momento actual.
 * @returns {{status: String, days: Number, date: String, line: String, modal: String}}
 */
export function payment_notice_texts(owner, hoy) {
	const days = dias_para_vencer(owner, hoy)
	const date = format_expiration_date(owner)
	if (days === 999 || !date) {
		return { status: 'no_date', days: 999, date: '', line: '', modal: '' }
	}
	// Cómo pagar, repetido en los textos de recordatorio.
	const como_pagar = 'Podés pagar con una transferencia al alias comerciocity.'
	// Cómo proceder en el modal.
	const modal_final = 'Transferí al alias comerciocity y, si ya pagaste, tocá «Ya pagué» para actualizar.'
	if (days >= 2) {
		return { status: 'upcoming', days, date, line: 'Tu suscripción vence en ' + days + ' días, el ' + date + '. ' + como_pagar, modal: '' }
	}
	if (days === 1) {
		return { status: 'due_tomorrow', days, date, line: 'Tu suscripción vence mañana, el ' + date + '. ' + como_pagar, modal: '' }
	}
	if (days === 0) {
		return {
			status: 'due_today',
			days,
			date,
			line: 'Hoy, ' + date + ', es el último día para pagar tu suscripción.',
			modal: 'Hoy, ' + date + ', es el último día para pagar el sistema. ' + modal_final,
		}
	}
	return {
		status: 'expired',
		days,
		date,
		line: 'Tu suscripción venció el ' + date + '. Hacé el pago para que podamos seguir respaldando la información de tu empresa.',
		modal: 'El pago del sistema venció el ' + date + '. ' + modal_final,
	}
}

/**
 * ¿Se dibuja el cartel de pago? No en prueba vigente; si no, cuando faltan menos de 3 días (o ya venció).
 *
 * @param {Object|null} user Usuario de la sesión (trae `prueba` si es una instancia de prueba).
 * @param {Object|null} owner Dueño de la cuenta.
 * @param {Date} hoy Momento actual.
 * @returns {Boolean}
 */
export function debe_mostrar_cartel_de_pago(user, owner, hoy) {
	if (prueba_vigente(user)) {
		return false
	}
	return dias_para_vencer(owner, hoy) < 3
}

/**
 * ¿Hay que abrir el modal "aviso-vencido" cada tanto? No en prueba vigente; si no, cuando el pago ya
 * venció o vence hoy (menos de 1 día) y no es sábado ni domingo.
 *
 * @param {Object|null} user Usuario de la sesión.
 * @param {Object|null} owner Dueño de la cuenta.
 * @param {Date} hoy Momento actual.
 * @returns {Boolean}
 */
export function debe_abrir_aviso_vencido(user, owner, hoy) {
	if (prueba_vigente(user)) {
		return false
	}
	if (!owner || !owner.payment_expired_at) {
		return false
	}
	// getDay(): 0 = domingo, 6 = sábado.
	if (hoy.getDay() === 0 || hoy.getDay() === 6) {
		return false
	}
	return dias_para_vencer(owner, hoy) < 1
}
