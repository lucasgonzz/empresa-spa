// Ticket de soporte #232 (misión soporte-t232-m71): el aviso de pago interrumpía cada minuto desde el día
// calendario anterior al vencimiento, porque los días se calculaban como diferencia de instantes truncada
// (a las 13:33 del 14/12, un vencimiento del 15/12 daba 0 días). Estos tests fijan la regla por días
// calendario locales y los textos visibles. La regla vive en una función pura (payment_expire_reglas.js).
// Las fechas son siempre fijas (nunca el reloj real). CA1 a CA8 del PLAN.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Cliente real: no trae `prueba`.
const cliente_real = { id: 1 }
// Dueño que vence el martes 15/12/2026.
const owner_15_12 = { payment_expired_at: '2026-12-15' }

// Carga las reglas puras (el helper cachea el módulo).
function reglas() {
	return cargar('components/nav/payment_expire_reglas.js')
}

test('CA1 el lunes 14/12 a las 13:33 con vencimiento 15/12 faltan 1 día, no abre el modal y sí muestra el cartel', () => {
	const { dias_para_vencer, debe_abrir_aviso_vencido, debe_mostrar_cartel_de_pago } = reglas()
	const hoy = new Date(2026, 11, 14, 13, 33)
	assert.equal(dias_para_vencer(owner_15_12, hoy), 1)
	assert.equal(debe_abrir_aviso_vencido(cliente_real, owner_15_12, hoy), false)
	assert.equal(debe_mostrar_cartel_de_pago(cliente_real, owner_15_12, hoy), true)
	// Mismo caso con hora en el vencimiento: se ignora la hora, vale el día.
	const owner_con_hora = { payment_expired_at: '2026-12-15 10:00:00' }
	assert.equal(dias_para_vencer(owner_con_hora, hoy), 1)
	assert.equal(debe_abrir_aviso_vencido(cliente_real, owner_con_hora, hoy), false)
	// Fin del día anterior: sigue faltando 1 día y no abre.
	const fin_del_dia = new Date(2026, 11, 14, 23, 59)
	assert.equal(dias_para_vencer(owner_15_12, fin_del_dia), 1)
	assert.equal(debe_abrir_aviso_vencido(cliente_real, owner_15_12, fin_del_dia), false)
})

test('CA2 el día anterior el texto dice que vence mañana con la fecha y no hay texto de modal', () => {
	const { payment_notice_texts } = reglas()
	const aviso = payment_notice_texts(owner_15_12, new Date(2026, 11, 14, 13, 33))
	assert.equal(aviso.status, 'due_tomorrow')
	assert.equal(aviso.days, 1)
	assert.equal(aviso.date, '15/12/2026')
	assert.equal(aviso.line, 'Tu suscripción vence mañana, el 15/12/2026. Podés pagar con una transferencia al alias comerciocity.')
	assert.equal(aviso.modal, '')
})

test('CA3 el día de vencimiento hábil abre el modal y el texto dice que es el último día', () => {
	const { dias_para_vencer, debe_abrir_aviso_vencido, payment_notice_texts } = reglas()
	const momentos = [new Date(2026, 11, 15, 0, 1), new Date(2026, 11, 15, 13, 0)]
	momentos.forEach(hoy => {
		assert.equal(dias_para_vencer(owner_15_12, hoy), 0)
		assert.equal(debe_abrir_aviso_vencido(cliente_real, owner_15_12, hoy), true)
		const aviso = payment_notice_texts(owner_15_12, hoy)
		assert.equal(aviso.status, 'due_today')
		assert.equal(aviso.line, 'Hoy, 15/12/2026, es el último día para pagar tu suscripción.')
		assert.ok(aviso.modal.includes('15/12/2026'), 'el modal dice la fecha')
		assert.ok(aviso.modal.includes('alias comerciocity'), 'el modal dice cómo pagar')
		assert.ok(aviso.modal.includes('«Ya pagué»'), 'el modal dice qué tocar si ya pagó')
	})
	assert.equal(
		payment_notice_texts(owner_15_12, momentos[1]).modal,
		'Hoy, 15/12/2026, es el último día para pagar el sistema. Transferí al alias comerciocity y, si ya pagaste, tocá «Ya pagué» para actualizar.'
	)
})

test('CA4 vencido en día hábil (miércoles 16/12) abre el modal con el texto de vencido', () => {
	const { dias_para_vencer, debe_abrir_aviso_vencido, payment_notice_texts } = reglas()
	const hoy = new Date(2026, 11, 16, 9, 0)
	assert.equal(dias_para_vencer(owner_15_12, hoy), -1)
	assert.equal(debe_abrir_aviso_vencido(cliente_real, owner_15_12, hoy), true)
	const aviso = payment_notice_texts(owner_15_12, hoy)
	assert.equal(aviso.status, 'expired')
	assert.equal(aviso.line, 'Tu suscripción venció el 15/12/2026. Hacé el pago para que podamos seguir respaldando la información de tu empresa.')
	assert.equal(aviso.modal, 'El pago del sistema venció el 15/12/2026. Transferí al alias comerciocity y, si ya pagaste, tocá «Ya pagué» para actualizar.')
})

test('CA5 vencido en fin de semana (sábado 19 y domingo 20) no abre el modal pero sí muestra el cartel vencido', () => {
	const { debe_abrir_aviso_vencido, debe_mostrar_cartel_de_pago, payment_notice_texts } = reglas()
	const momentos = [new Date(2026, 11, 19, 12, 0), new Date(2026, 11, 20, 12, 0)]
	momentos.forEach(hoy => {
		assert.equal(debe_abrir_aviso_vencido(cliente_real, owner_15_12, hoy), false)
		assert.equal(debe_mostrar_cartel_de_pago(cliente_real, owner_15_12, hoy), true)
		assert.equal(payment_notice_texts(owner_15_12, hoy).status, 'expired')
	})
})

test('CA6 en prueba vigente no hay cartel ni modal aunque el pago esté vencido', () => {
	const { debe_abrir_aviso_vencido, debe_mostrar_cartel_de_pago } = reglas()
	const usuario_en_prueba = { prueba: { activa: true, vence_at: '2027-11-23', vencida: false } }
	const hoy = new Date(2026, 11, 16, 9, 0)
	assert.equal(debe_mostrar_cartel_de_pago(usuario_en_prueba, owner_15_12, hoy), false)
	assert.equal(debe_abrir_aviso_vencido(usuario_en_prueba, owner_15_12, hoy), false)
})

test('CA7 con fecha inválida o ausente no hay cartel ni modal ni textos rotos (nunca NaN)', () => {
	const { dias_para_vencer, debe_abrir_aviso_vencido, debe_mostrar_cartel_de_pago, payment_notice_texts, format_expiration_date } = reglas()
	const hoy = new Date(2026, 11, 14, 13, 33)
	const casos = [
		{ payment_expired_at: 'basura' },
		{ payment_expired_at: '0000-00-00 00:00:00' },
		{ payment_expired_at: '2026-13-45' },
		{ payment_expired_at: null },
		null,
	]
	casos.forEach(owner => {
		assert.equal(dias_para_vencer(owner, hoy), 999)
		assert.equal(debe_mostrar_cartel_de_pago(cliente_real, owner, hoy), false)
		assert.equal(debe_abrir_aviso_vencido(cliente_real, owner, hoy), false)
		const aviso = payment_notice_texts(owner, hoy)
		assert.equal(aviso.status, 'no_date')
		assert.equal(aviso.line, '')
		assert.equal(aviso.modal, '')
		assert.equal(format_expiration_date(owner), '')
	})
})

test('CA8 bordes de días calendario: medianoche, vencido, varios días, 3 días y cambio de horario (DST)', () => {
	const { dias_para_vencer, debe_mostrar_cartel_de_pago, payment_notice_texts } = reglas()
	// Vencimiento a las 23:59 y "hoy" un minuto después de la medianoche del mismo día: 0 días.
	const owner_tarde = { payment_expired_at: '2026-12-15 23:59:00' }
	assert.equal(dias_para_vencer(owner_tarde, new Date(2026, 11, 15, 0, 1)), 0)
	// Dos días después del vencimiento.
	assert.equal(dias_para_vencer(owner_15_12, new Date(2026, 11, 17, 9, 0)), -2)
	// Dos días antes: texto "vence en 2 días".
	const dos_dias_antes = new Date(2026, 11, 13, 12, 0)
	assert.equal(dias_para_vencer(owner_15_12, dos_dias_antes), 2)
	const aviso = payment_notice_texts(owner_15_12, dos_dias_antes)
	assert.equal(aviso.status, 'upcoming')
	assert.equal(aviso.line, 'Tu suscripción vence en 2 días, el 15/12/2026. Podés pagar con una transferencia al alias comerciocity.')
	// Tres días antes: todavía no se muestra el cartel.
	const tres_dias_antes = new Date(2026, 11, 12, 12, 0)
	assert.equal(dias_para_vencer(owner_15_12, tres_dias_antes), 3)
	assert.equal(debe_mostrar_cartel_de_pago(cliente_real, owner_15_12, tres_dias_antes), false)
	// Cambio de horario: en Santiago el 06/09/2026 se adelanta la hora (el día dura 23 h). Se restauran las TZ.
	const tz_original = process.env.TZ
	try {
		process.env.TZ = 'America/Santiago'
		const owner_dst = { payment_expired_at: '2026-09-07' }
		assert.equal(dias_para_vencer(owner_dst, new Date(2026, 8, 6, 12, 0)), 1)
	} finally {
		if (tz_original === undefined) {
			delete process.env.TZ
		} else {
			process.env.TZ = tz_original
		}
	}
})
