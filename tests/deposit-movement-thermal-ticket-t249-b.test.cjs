// Ticket #249 (misión soporte-t249-m80), ronda de ajustes: el botón «Imprimir ticket» no debe duplicar el
// aviso de error (el global del interceptor más el propio del botón).
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

/** Fuente del botón del ticket térmico del modal de movimientos de depósito. */
const fuente = fs.readFileSync(path.resolve(__dirname, '..', 'src/components/listado/components/horizontal-nav/deposit-movements/modal/ThermalTicketButton.vue'), 'utf8')

test('la llamada al thermal-ticket apaga el aviso global de error y el toast de validación', function () {
	const inicio = fuente.indexOf("'/thermal-ticket?ancho_mm='")
	assert.ok(inicio > -1, 'no se encontró la llamada al thermal-ticket')
	const llamada = fuente.slice(inicio, inicio + 250)
	assert.match(llamada, /skip_global_error_event:\s*true/)
	assert.match(llamada, /skip_global_validation_toast:\s*true/)
})
