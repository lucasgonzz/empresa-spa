// Regla de envío del comercio para el agente de WhatsApp (misión asistente-diario-20261128-envio, CA10).
//
// Qué fija este archivo (sin navegador ni webpack):
//   - el watcher de `config` carga `shipping_rule` en el formulario (API vieja sin el campo -> '');
//   - `updateAgentConfig` manda `shipping_rule` recortado y `null` si queda vacío;
//   - `updateConnectionConfig` (pantalla de Conexión) NO lo manda;
//   - la plantilla muestra «Regla de envío» ligada a `form.shipping_rule` con su ayuda.
//
// Estado esperado en el commit de tests (antes de implementar):
//   ROJOS: carga del watcher, updateAgentConfig (recortado y null), plantilla.
//   GUARDA que ya pasa hoy: updateConnectionConfig no manda shipping_rule.
//
// Ejecutar con: node --test tests/whatsapp-regla-de-envio.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_COMPONENTE = 'components/whatsapp/config/AgentConfig.vue'
const RUTA_STORE = 'store/whatsapp_bot_config.js'

// Regla de Truvari (tres renglones), la misma de los tests de la API.
const REGLA_RENGLONES = 'Envío sin cargo en Córdoba capital con compras desde $80.000.\nEn Córdoba capital, para compras de menos de $80.000, el envío cuesta $7.000.\nA La Calera, Villa Allende y Carlos Paz se suma el peaje.'

const AgentConfig = cargar(RUTA_COMPONENTE, {
	'@/constants/whatsapp_agent_templates': { WHATSAPP_PERSONALITY_TEMPLATES: [], WHATSAPP_SKILL_TEMPLATES: [] },
	'@/constants/whatsapp_agent_objectives': { WHATSAPP_AGENT_OBJECTIVES: [] },
	'@/components/whatsapp/config/AgentTemplatePicker': {},
}).default

/**
 * Carga el store con un axios falso que registra cada PUT.
 *
 * @returns {{acciones: object, puts: Array}} Acciones del store y la lista de PUT hechos.
 */
function cargar_store_con_axios_falso() {
	const puts = []
	const axios_falso = {
		defaults: {},
		put: (url, cuerpo) => {
			puts.push({ url: url, cuerpo: cuerpo })
			return Promise.resolve({ data: { model: { id: 1 } } })
		},
	}
	const modulo = cargar(RUTA_STORE, {
		axios: axios_falso,
		'@/runtime_config': { env: () => 'http://api.test' },
		'@/store/__base_store': (definicion) => definicion,
	}).default
	return { acciones: modulo.actions, puts: puts }
}

/**
 * Ejecuta una acción del store con un commit/state mínimos.
 *
 * @param {Function} accion Acción del store.
 * @param {object} payload Payload de la acción.
 * @returns {Promise}
 */
function correr_accion(accion, payload) {
	return accion({ commit: () => {}, state: { route_string: 'whatsapp-bot/config' } }, payload)
}

/**
 * Contexto mínimo del watcher: el formulario y los métodos reales del componente (el watcher usa
 * `normalize_objective`).
 *
 * @returns {object}
 */
function contexto_del_watcher() {
	return Object.assign({ form: {}, objective_context: null }, AgentConfig.methods)
}

test('el watcher carga shipping_rule en el formulario y una API vieja la deja vacía', () => {
	const con_regla = contexto_del_watcher()
	AgentConfig.watch.config.handler.call(con_regla, { shipping_rule: REGLA_RENGLONES })
	assert.equal(con_regla.form.shipping_rule, REGLA_RENGLONES)

	// API vieja: el campo no viene (undefined) y null equivale a sin regla.
	const api_vieja = contexto_del_watcher()
	AgentConfig.watch.config.handler.call(api_vieja, { agent_personality: 'x' })
	assert.equal(api_vieja.form.shipping_rule, '')
	const nula = contexto_del_watcher()
	AgentConfig.watch.config.handler.call(nula, { shipping_rule: null })
	assert.equal(nula.form.shipping_rule, '')
})

test('updateAgentConfig manda shipping_rule recortado y null si queda vacío', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateAgentConfig, { shipping_rule: '  ' + REGLA_RENGLONES + '  ' })
		.then(() => {
			assert.equal(puts.length, 1)
			assert.equal(puts[0].url, '/api/whatsapp-bot/config')
			assert.equal(puts[0].cuerpo.shipping_rule, REGLA_RENGLONES)
			return correr_accion(acciones.updateAgentConfig, { shipping_rule: '   ' })
		})
		.then(() => {
			assert.equal(puts[1].cuerpo.shipping_rule, null)
			return correr_accion(acciones.updateAgentConfig, {})
		})
		.then(() => {
			// Sin el campo en el payload (form viejo) también viaja null: la API lo toma como vacío.
			assert.equal(puts[2].cuerpo.shipping_rule, null)
		})
})

test('GUARDA: updateConnectionConfig manda sólo is_active y nunca shipping_rule', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateConnectionConfig, { is_active: true, shipping_rule: REGLA_RENGLONES })
		.then(() => {
			assert.deepEqual(Object.keys(puts[0].cuerpo), ['is_active'])
			assert.equal(Object.prototype.hasOwnProperty.call(puts[0].cuerpo, 'shipping_rule'), false)
		})
})

test('la plantilla tiene «Regla de envío», el textarea ligado a form.shipping_rule y la ayuda', () => {
	const fuente = fs.readFileSync(path.resolve(__dirname, '..', 'src', RUTA_COMPONENTE), 'utf8')
	assert.match(fuente, /Regla de envío/)
	assert.match(fuente, /v-model="form\.shipping_rule"/)
	assert.match(fuente, /id="whatsapp-agent-shipping-rule"/)
	assert.match(fuente, /maxlength="2000"/)
	// Va debajo de «Habilidades del agente», dentro de la sección Conocimiento.
	assert.ok(fuente.indexOf('Habilidades del agente') < fuente.indexOf('Regla de envío'), 'La regla va debajo de las habilidades.')
	assert.match(fuente, /copia estos renglones tal cual/)
	assert.match(fuente, /el agente no informa costos de envío/)
})

test('el form declara shipping_rule vacío de arranque', () => {
	const form = AgentConfig.data.call({}).form
	assert.equal(form.shipping_rule, '')
})
