// Ronda 2 de "Bienes de uso" (revision contable): la baja no acepta una fecha posterior a hoy.
// `validar_baja(form, bien, hoy)` recibe hoy ('AAAA-MM-DD') como tercer argumento opcional; si no se pasa, no
// se controla la fecha futura (los usos anteriores no cambian). Mismo texto que la API.
//
// Ejecutar con: node --test tests/bienes-de-uso-ronda2.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const BIEN = { acquired_at: '2027-01-01', disposed_at: null }
const TEXTO = 'La fecha de la baja no puede ser posterior a hoy'

test('validar_baja: una fecha posterior a hoy da el texto exacto de la API', () => {
	const util = cargar('utils/bienes_de_uso.js')
	assert.deepEqual(util.validar_baja({ date: '2027-08-01', type: 'write_off' }, BIEN, '2027-07-01'), [TEXTO])
})

test('validar_baja: la fecha de hoy y las pasadas son validas', () => {
	const util = cargar('utils/bienes_de_uso.js')
	assert.deepEqual(util.validar_baja({ date: '2027-07-01', type: 'write_off' }, BIEN, '2027-07-01'), [])
	assert.deepEqual(util.validar_baja({ date: '2027-06-15', type: 'sale', price: 10 }, BIEN, '2027-07-01'), [])
})

test('validar_baja: fecha futura y venta sin precio devuelve los dos textos, la fecha primero', () => {
	const util = cargar('utils/bienes_de_uso.js')
	assert.deepEqual(util.validar_baja({ date: '2027-08-01', type: 'sale', price: '' }, BIEN, '2027-07-01'), [TEXTO, 'Poné el precio de venta.'])
})

test('validar_baja: sin el tercer argumento no se controla la fecha futura', () => {
	const util = cargar('utils/bienes_de_uso.js')
	assert.deepEqual(util.validar_baja({ date: '2099-01-01', type: 'write_off' }, BIEN), [])
})
