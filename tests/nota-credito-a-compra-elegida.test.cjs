// Mision soporte-t250-m82 (ticket #250): imputar una nota de credito de proveedor a la compra elegida.
//
// CA18: reglas puras de src/utils/nota_credito_a_compra.js (destino valido / invalido, previsión a
//       centavos, parametros del POST, cuando se puede registrar).
// CA19: el modal NotaCredito.vue las usa (lectura del texto del componente).
//
// Ejecutar con: node --test tests/nota-credito-a-compra-elegida.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const {
	destino_de_la_nota_credito,
	aplicacion_prevista,
	parametros_de_destino,
	puede_registrar,
} = cargar('utils/nota_credito_a_compra.js')

// Compra pendiente de proveedor (debito sin pagar).
function compra(extra) {
	return Object.assign({
		id: 3, detalle: 'Compra N°99', status: 'sin_pagar', debe: '800.00', haber: null,
		pagandose: '0.00', is_provisorio: 0, created_at: '2026-03-10T10:00:00.000000Z',
	}, extra)
}

// ---------------------------------------------------------------- CA18

test('CA18 no_aplica con la extension apagada o en la cuenta de un cliente', () => {
	assert.equal(destino_de_la_nota_credito([compra()], 'provider', false).estado, 'no_aplica')
	assert.equal(destino_de_la_nota_credito([compra()], 'client', true).estado, 'no_aplica')
	assert.equal(destino_de_la_nota_credito([], 'provider', false).estado, 'no_aplica')
})

test('CA18 sin_seleccion con la lista vacia (o nula)', () => {
	assert.equal(destino_de_la_nota_credito([], 'provider', true).estado, 'sin_seleccion')
	assert.equal(destino_de_la_nota_credito(null, 'provider', true).estado, 'sin_seleccion')
})

test('CA18 valido con una compra sin_pagar o pagandose con saldo', () => {
	const a = destino_de_la_nota_credito([compra()], 'provider', true)
	assert.equal(a.estado, 'valido')
	assert.equal(a.movimiento.id, 3)
	assert.equal(a.saldo, 800)

	const b = destino_de_la_nota_credito([compra({ status: 'pagandose', pagandose: '300.00' })], 'provider', true)
	assert.equal(b.estado, 'valido')
	assert.equal(b.saldo, 500)
})

test('CA18 invalido con dos seleccionados: explica que es una sola compra', () => {
	const r = destino_de_la_nota_credito([compra(), compra({ id: 4 })], 'provider', true)
	assert.equal(r.estado, 'invalido')
	assert.equal(r.motivo, 'Seleccionaste 2 movimientos. La nota de crédito se aplica a una sola compra: dejá seleccionada sólo esa.')
})

test('CA18 invalido con un pago, una nota de credito o algo pagado', () => {
	const casos = [
		compra({ id: 5, detalle: 'Pago', debe: null, haber: '500.00' }),
		compra({ id: 6, detalle: 'Nota de crédito', debe: null, haber: '300.00' }),
		compra({ id: 7, status: 'pagado', pagandose: '800.00' }),
		compra({ id: 8, is_provisorio: 1 }),
	]
	casos.forEach(mov => {
		const r = destino_de_la_nota_credito([mov], 'provider', true)
		assert.equal(r.estado, 'invalido', mov.detalle + ' ' + mov.status)
		assert.equal(
			r.motivo,
			'El movimiento seleccionado (' + mov.detalle + ') no es una deuda pendiente: no se le puede aplicar la nota de crédito.'
		)
	})
})

test('CA18 aplicacion_prevista a centavos', () => {
	assert.deepEqual(aplicacion_prevista(300, 800), { a_la_compra: 300, remanente: 0 })
	assert.deepEqual(aplicacion_prevista(1000, 800), { a_la_compra: 800, remanente: 200 })
	assert.deepEqual(aplicacion_prevista(50.1, 50.2), { a_la_compra: 50.1, remanente: 0 })
	assert.deepEqual(aplicacion_prevista(100.3, 50.1), { a_la_compra: 50.1, remanente: 50.2 })
	assert.deepEqual(aplicacion_prevista('', 800), { a_la_compra: 0, remanente: 0 })
})

test('CA18 parametros_de_destino manda to_pay_id sólo con destino valido y aplicar', () => {
	const valido = destino_de_la_nota_credito([compra()], 'provider', true)
	assert.deepEqual(parametros_de_destino(valido, true, false), { to_pay_id: 3 })
	assert.deepEqual(parametros_de_destino(valido, false, false), {})

	const invalido = destino_de_la_nota_credito([compra(), compra({ id: 4 })], 'provider', true)
	assert.deepEqual(parametros_de_destino(invalido, true, true), {})

	const sin = destino_de_la_nota_credito([], 'provider', true)
	assert.deepEqual(parametros_de_destino(sin, true, false), {})

	const apagada = destino_de_la_nota_credito([compra()], 'provider', false)
	assert.deepEqual(parametros_de_destino(apagada, true, false), {})
})

test('CA18 puede_registrar es false sólo con invalido sin confirmar', () => {
	const invalido = destino_de_la_nota_credito([compra(), compra({ id: 4 })], 'provider', true)
	assert.equal(puede_registrar(invalido, false), false)
	assert.equal(puede_registrar(invalido, true), true)
	assert.equal(puede_registrar(destino_de_la_nota_credito([compra()], 'provider', true), false), true)
	assert.equal(puede_registrar(destino_de_la_nota_credito([], 'provider', true), false), true)
	assert.equal(puede_registrar(destino_de_la_nota_credito([compra()], 'provider', false), false), true)
})

// ---------------------------------------------------------------- CA19

const vue = fs.readFileSync(
	path.join(__dirname, '..', 'src', 'components', 'common', 'current-acounts', 'NotaCredito.vue'),
	'utf8'
)

test('CA19 el modal importa las cuatro funciones y arma el POST con parametros_de_destino', () => {
	;['destino_de_la_nota_credito', 'aplicacion_prevista', 'parametros_de_destino', 'puede_registrar'].forEach(nombre => {
		assert.ok(vue.includes(nombre), 'NotaCredito.vue no usa ' + nombre)
	})
	assert.ok(vue.includes('@/utils/nota_credito_a_compra'))
	assert.match(vue, /\.\.\.parametros_de_destino\(/)
	assert.ok(vue.includes("hasExtencion('nota_credito_proveedor_a_compra')"))
})

test('CA19 el boton se deshabilita con !puede_registrar y se muestra el destino y la prevision', () => {
	assert.match(vue, /:disabled="[^"]*!puede_registrar\(/)
	assert.ok(vue.includes('Se aplica primero a'))
	assert.ok(vue.includes('Saldo pendiente'))
	assert.ok(vue.includes('destino.movimiento.detalle'))
	assert.ok(vue.includes('prevision'))
})

test('CA19 sin async/await y con el indicador global de carga', () => {
	assert.equal(/\basync\b/.test(vue), false)
	assert.equal(/\bawait\b/.test(vue), false)
	assert.ok(vue.includes("'auth/setLoading'"))
	assert.ok(vue.includes("'auth/setMessage'"))
	assert.ok(vue.includes('error_destino_nota_credito'))
})

test('CA19 (ronda 2) guarda contra doble envio y precarga la descripcion al crear', () => {
	assert.match(vue, /notaCredito\(\) \{\s*(\/\/[^\n]*\n\s*)?if \(this\.loading\) \{\s*return/)
	assert.match(vue, /:disabled="loading \|\| !puede_registrar\(/)
	assert.match(vue, /destino_id: \{\s*(\/\/[^\n]*\n\s*)?immediate: true/)
})
