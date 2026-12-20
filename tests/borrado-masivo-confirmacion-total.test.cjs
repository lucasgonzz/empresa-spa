// Misión cali-borrar-articulos-filtrados: el borrado masivo (opciones-filtrados-seleccion/Index.vue)
// debe mostrar el motivo real del servidor y pedir confirmación cuando la API responde
// code 'delete_all_requires_confirmation', reintentando con confirm_delete_all: true.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

// Fuente del componente.
const fuente = fs.readFileSync(path.join(__dirname, '..', 'src/common-vue/components/view/header/opciones-filtrados-seleccion/Index.vue'), 'utf8')

// Cuerpo desde deleteModels hasta el cierre del script (alcanza para el chequeo por texto).
const desde = fuente.indexOf('deleteModels() {')
const cuerpo = desde >= 0 ? fuente.slice(desde) : ''

test('reconoce el código delete_all_requires_confirmation', () => {
	assert.ok(cuerpo.includes("delete_all_requires_confirmation"))
})

test('pide confirmación con msgBoxConfirm y botones Eliminar todo / Cancelar', () => {
	assert.ok(cuerpo.includes('msgBoxConfirm'))
	assert.ok(cuerpo.includes('Eliminar todo'))
	assert.ok(cuerpo.includes('Cancelar'))
})

test('reintenta el PUT con confirm_delete_all: true', () => {
	assert.match(cuerpo, /confirm_delete_all/)
	assert.match(cuerpo, /send_delete_request\(\s*true\s*\)/)
})

test('el armado del request está en un método aparte', () => {
	assert.match(fuente, /send_delete_request\s*\(/)
})

test('otros errores muestran el message del servidor en el toast', () => {
	assert.match(cuerpo, /err\.response\.data\.message/)
	assert.ok(cuerpo.includes("'Error al eliminar '"))
})

test('mantiene queued, not_deleted y refresh_filter_results', () => {
	assert.ok(cuerpo.includes('res.data.queued'))
	assert.ok(cuerpo.includes('not_deleted'))
	assert.ok(cuerpo.includes('refresh_filter_results'))
})

test('el PUT desactiva los avisos globales para no duplicar el toast', () => {
	assert.match(cuerpo, /skip_global_error_event:\s*true/)
	assert.match(cuerpo, /skip_global_validation_toast:\s*true/)
})
