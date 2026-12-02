const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const { fecha_de_mensaje, etiqueta_del_dia } = cargar('components/asistente-ia/fechas_de_mensajes.js')

test('el día y la hora siguen el calendario argentino aunque la API envíe UTC', () => {
	const fecha = fecha_de_mensaje({ created_at: '2026-12-02T02:59:00.000000Z' })
	assert.equal(fecha.dia, '2026-12-01')
	assert.equal(fecha.hora, '23:59')
})

test('una respuesta muestra cuándo se publicó y un mensaje sin fecha se deja sin hora', () => {
	const fecha = fecha_de_mensaje({
		rol: 'assistant',
		created_at: '2026-12-02T02:59:00Z',
		respuesta_publicada_at: '2026-12-02T03:01:00Z',
	})
	assert.equal(fecha.dia, '2026-12-02')
	assert.equal(fecha.hora, '00:01')
	assert.equal(fecha_de_mensaje({ created_at: null }), null)
	assert.equal(fecha_de_mensaje({ created_at: 'inválida' }), null)
	assert.equal(fecha_de_mensaje({ created_at: '2026-12-02 13:30:00' }).hora, '13:30')
})

test('las etiquetas comparan días de calendario, incluso al cambiar de año', () => {
	const hoy = '2027-01-01'
	assert.equal(etiqueta_del_dia('2027-01-01', hoy), 'Hoy')
	assert.equal(etiqueta_del_dia('2026-12-31', hoy), 'Ayer')
	assert.equal(etiqueta_del_dia('2026-12-30', hoy), 'Antes de ayer')
	assert.equal(etiqueta_del_dia('2026-12-29', hoy), 'Martes 29 de diciembre de 2026')
	assert.equal(etiqueta_del_dia('2026-11-24', '2026-12-02'), 'Martes 24 de noviembre')
})
