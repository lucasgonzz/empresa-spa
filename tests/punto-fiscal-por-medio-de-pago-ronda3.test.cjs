// Misión lamartina-punto-fiscal-por-medio-pago, pulido de interfaz ronda 3 (empresa-spa).
// Complementa los tests de aceptación y de ronda 2 (no se modifican). Cubre:
//   1) La propiedad afip_information_id del modelo no genera una columna vacía en la lista (not_show_on_table).
//   2) El aviso .punto-fiscal-aviso usa el token de color existente en el SPA (--color-warning-text).
// Corre con node puro: lee las fuentes como texto.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const raiz = path.resolve(__dirname, '..')

/** Lee un archivo de src/ como texto. */
function leer_fuente(ruta) {
	return fs.readFileSync(path.join(raiz, 'src', ruta), 'utf8')
}

test('el modelo oculta afip_information_id de la tabla pero lo deja en el formulario', () => {
	const fuente = leer_fuente('models/current_acount_payment_method.js')
	// Bloque de la propiedad: desde su key hasta el cierre de su objeto.
	const inicio = fuente.indexOf("key: 'afip_information_id'")
	assert.ok(inicio > -1, 'la propiedad afip_information_id existe')
	const fin = fuente.indexOf('\n\t\t},', inicio)
	const bloque = fuente.slice(inicio, fin)
	assert.match(bloque, /not_show_on_table:\s*true/, 'lleva not_show_on_table: true')
	assert.match(bloque, /type:\s*'select'/, 'sigue siendo un select del formulario')
})

test('el aviso del punto fiscal usa el token --color-warning-text', () => {
	const fuente = leer_fuente('components/vender/components/remito/header-2/payment-method-afip-information/afip-information/SelectAfipInformation.vue')
	const inicio = fuente.indexOf('.punto-fiscal-aviso')
	assert.ok(inicio > -1, 'existe la regla .punto-fiscal-aviso')
	const bloque = fuente.slice(inicio, inicio + 250)
	assert.match(bloque, /var\(--color-warning-text,\s*#b45309\)/)
	assert.doesNotMatch(bloque, /var\(--color-warning,/)
})
