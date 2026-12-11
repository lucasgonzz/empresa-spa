// Misión nombres-agente-personal-whatsapp (11/12/2026): lo que antes se llamaba «Asistente personal» (el chat del
// dueño en Agentes) ahora se llama «Agente personal»; el que atiende a los clientes por WhatsApp es el «agente de
// WhatsApp». Estos tests leen los textos visibles de las pantallas afectadas (sólo texto, sin estilos).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

// Lee un archivo de src/ como texto.
function fuente(ruta) {
	return fs.readFileSync(path.join(__dirname, '..', 'src', ruta), 'utf8')
}

test('N1: la pestaña del chat del dueño dice «Agente personal»', () => {
	const panel = fuente('components/asistente-ia/Panel.vue')
	assert.match(panel, /Agente personal/)
	assert.doesNotMatch(panel, /Asistente personal/)
	assert.match(panel, /privada entre vos y tu agente personal/)
	assert.doesNotMatch(panel, /tu asistente personal/)
})

test('N2: la vinculación del navegador maestro manda a «Agentes → Agente personal»', () => {
	const vinculacion = fuente('common-vue/components/login/VinculacionNavegadorMaestro.vue')
	assert.match(vinculacion, /Agentes → Agente personal/)
	assert.match(vinculacion, /acceso al Agente personal/)
	assert.doesNotMatch(vinculacion, /Asistente personal/)
})

test('N3: la casilla del aviso de pedido por WhatsApp nombra al agente personal', () => {
	const modelo = fuente('models/online_configuration.js')
	assert.match(modelo, /aviso de pedido nuevo de tu agente personal/)
	assert.match(modelo, /te llega al WhatsApp de tu agente personal/)
	assert.doesNotMatch(modelo, /asistente personal/)
})

test('N4: App.vue ya no nombra «Asistente personal» al describir las pestañas', () => {
	assert.doesNotMatch(fuente('App.vue'), /Asistente personal/)
})
