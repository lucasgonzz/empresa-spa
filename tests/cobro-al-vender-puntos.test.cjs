// Misión masquito-puntos-por-metodo-de-pago (CA9): ejecutar con
// node --test tests/cobro-al-vender-puntos.test.cjs
// Prueba la función pura src/utils/cobro_al_vender.js, que arma las filas de `cobro_al_vender` que
// viajan en el POST api/sale (contrato: [{current_acount_payment_method_id, amount, caja_id}]).
// No levanta servidores ni usa Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga la util recién en cada test: si el archivo no existe, el test falla con el motivo real. */
function util() {
	return cargar('utils/cobro_al_vender.js')
}

test('un importe mayor al total de la venta es un error y no genera filas', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: 4, amount: 3000, caja_id: 2 },
		total: 2420,
		hay_cajas: true,
	})
	assert.deepStrictEqual(resultado.filas, [])
	assert.equal(typeof resultado.error, 'string')
	assert.ok(resultado.error.length > 0)
})

test('un importe 0 (o negativo) es un error y no genera filas', () => {
	const { armar_cobro_al_vender } = util()
	;[0, '0', -10].forEach(importe => {
		const resultado = armar_cobro_al_vender({
			renglon: { current_acount_payment_method_id: 4, amount: importe, caja_id: 2 },
			total: 2420,
			hay_cajas: true,
		})
		assert.deepStrictEqual(resultado.filas, [], 'importe ' + importe)
		assert.ok(resultado.error, 'importe ' + importe)
	})
})

test('con importe pero sin medio de pago es un error', () => {
	const { armar_cobro_al_vender } = util()
	;[0, null, '', undefined].forEach(medio => {
		const resultado = armar_cobro_al_vender({
			renglon: { current_acount_payment_method_id: medio, amount: 1210, caja_id: 2 },
			total: 2420,
			hay_cajas: true,
		})
		assert.deepStrictEqual(resultado.filas, [])
		assert.ok(resultado.error)
	})
})

test('sin caja es un error cuando el comercio tiene cajas', () => {
	const { armar_cobro_al_vender } = util()
	;[0, null, '', undefined].forEach(caja => {
		const resultado = armar_cobro_al_vender({
			renglon: { current_acount_payment_method_id: 4, amount: 1210, caja_id: caja },
			total: 2420,
			hay_cajas: true,
		})
		assert.deepStrictEqual(resultado.filas, [])
		assert.ok(resultado.error)
	})
})

test('sin cajas en el comercio la caja no se exige y viaja null', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: 4, amount: 1210, caja_id: 0 },
		total: 2420,
		hay_cajas: false,
	})
	assert.equal(resultado.error, null)
	assert.deepStrictEqual(resultado.filas, [
		{ current_acount_payment_method_id: 4, amount: 1210, caja_id: null },
	])
})

test('un renglón válido da una fila con la forma exacta del contrato', () => {
	const { armar_cobro_al_vender } = util()
	// Los valores llegan como texto desde los selects/inputs: la fila los entrega numéricos.
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: '4', amount: '1210', caja_id: '7' },
		total: 2420,
		hay_cajas: true,
	})
	assert.equal(resultado.error, null)
	assert.deepStrictEqual(resultado.filas, [
		{ current_acount_payment_method_id: 4, amount: 1210, caja_id: 7 },
	])
	assert.equal(typeof resultado.filas[0].current_acount_payment_method_id, 'number')
	assert.equal(typeof resultado.filas[0].amount, 'number')
	assert.deepStrictEqual(Object.keys(resultado.filas[0]).sort(), ['amount', 'caja_id', 'current_acount_payment_method_id'])
})

test('cobrar justo el total es válido (el resto queda en 0)', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: 3, amount: 2420, caja_id: 1 },
		total: 2420,
		hay_cajas: true,
	})
	assert.equal(resultado.error, null)
	assert.equal(resultado.filas.length, 1)
})

test('un renglón vacío (sin importe ni medio) no genera filas ni error: flujo de hoy', () => {
	const { armar_cobro_al_vender } = util()
	;[
		{ current_acount_payment_method_id: 0, amount: '', caja_id: 0 },
		{ current_acount_payment_method_id: null, amount: null, caja_id: null },
		{},
		null,
		undefined,
	].forEach(renglon => {
		const resultado = armar_cobro_al_vender({ renglon: renglon, total: 2420, hay_cajas: true })
		assert.deepStrictEqual(resultado.filas, [])
		assert.equal(resultado.error, null)
	})
})
