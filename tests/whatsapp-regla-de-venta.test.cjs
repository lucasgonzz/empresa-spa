// Regla de venta del comercio para el agente de WhatsApp (misión agente-regla-de-venta, CA11-CA13).
//
// Qué fija este archivo (sin navegador ni webpack):
//   - el watcher de `config` carga `sales_rule` en el formulario (API vieja sin el campo -> '');
//   - `updateAgentConfig` manda `sales_rule` recortado y `null` si queda vacío, sin pisar `shipping_rule`;
//   - `updateConnectionConfig` (pantalla de Conexión) NO la manda;
//   - la plantilla muestra «Regla de venta» ligada a `form.sales_rule`, después de «Regla de envío», con su ayuda.
//
// Estado esperado en el commit de tests (antes de implementar):
//   ROJOS: carga del watcher, updateAgentConfig, plantilla, form de arranque.
//   GUARDA que ya pasa hoy: updateConnectionConfig no manda sales_rule.
//
// Ejecutar con: node --test tests/whatsapp-regla-de-venta.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_COMPONENTE = 'components/whatsapp/config/AgentConfig.vue'
const RUTA_STORE = 'store/whatsapp_bot_config.js'

// Regla de prueba con saltos de línea, para fijar que viajan intactos.
const REGLA_RENGLONES = 'Vinos y espumantes: por caja cerrada únicamente.\nEl resto de los productos, por unidad.'
const REGLA_ENVIO = 'Envío sin cargo en Córdoba capital con compras desde $80.000.'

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
 * Contexto mínimo del watcher: el formulario y los métodos reales del componente.
 *
 * @returns {object}
 */
function contexto_del_watcher() {
	return Object.assign({ form: {}, objective_context: null }, AgentConfig.methods)
}

test('CA11: el watcher carga sales_rule en el formulario y una API vieja la deja vacía', () => {
	const con_regla = contexto_del_watcher()
	AgentConfig.watch.config.handler.call(con_regla, { sales_rule: REGLA_RENGLONES })
	assert.equal(con_regla.form.sales_rule, REGLA_RENGLONES)

	// API vieja: el campo no viene (objeto vacío) y null equivale a sin regla.
	const api_vieja = contexto_del_watcher()
	AgentConfig.watch.config.handler.call(api_vieja, {})
	assert.equal(api_vieja.form.sales_rule, '')
	const nula = contexto_del_watcher()
	AgentConfig.watch.config.handler.call(nula, { sales_rule: null })
	assert.equal(nula.form.sales_rule, '')
})

test('CA11: el form declara sales_rule vacío de arranque', () => {
	const form = AgentConfig.data.call({}).form
	assert.equal(form.sales_rule, '')
})

test('CA12: updateAgentConfig manda sales_rule recortado y null si queda vacío o falta', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateAgentConfig, { sales_rule: '  ' + REGLA_RENGLONES + '  ' })
		.then(() => {
			assert.equal(puts.length, 1)
			assert.equal(puts[0].url, '/api/whatsapp-bot/config')
			assert.equal(puts[0].cuerpo.sales_rule, REGLA_RENGLONES)
			return correr_accion(acciones.updateAgentConfig, { sales_rule: '   ' })
		})
		.then(() => {
			assert.equal(puts[1].cuerpo.sales_rule, null)
			return correr_accion(acciones.updateAgentConfig, {})
		})
		.then(() => {
			// Sin el campo en el payload (form viejo) también viaja null.
			assert.equal(puts[2].cuerpo.sales_rule, null)
		})
})

test('CA12: en el mismo PUT shipping_rule sigue viajando como hoy', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateAgentConfig, { shipping_rule: '  ' + REGLA_ENVIO + '  ', sales_rule: REGLA_RENGLONES })
		.then(() => {
			assert.equal(puts[0].cuerpo.shipping_rule, REGLA_ENVIO)
			assert.equal(puts[0].cuerpo.sales_rule, REGLA_RENGLONES)
			return correr_accion(acciones.updateAgentConfig, { sales_rule: REGLA_RENGLONES })
		})
		.then(() => {
			assert.equal(puts[1].cuerpo.shipping_rule, null)
		})
})

test('GUARDA CA12: updateConnectionConfig manda sólo is_active y nunca sales_rule', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateConnectionConfig, { is_active: true, sales_rule: REGLA_RENGLONES })
		.then(() => {
			assert.deepEqual(Object.keys(puts[0].cuerpo), ['is_active'])
			assert.equal(Object.prototype.hasOwnProperty.call(puts[0].cuerpo, 'sales_rule'), false)
		})
})

test('CA13: la plantilla tiene «Regla de venta» ligada a form.sales_rule, después de la de envío, con ayuda', () => {
	const fuente = fs.readFileSync(path.resolve(__dirname, '..', 'src', RUTA_COMPONENTE), 'utf8')
	assert.match(fuente, /label="Regla de venta"/)
	assert.match(fuente, /id="whatsapp-agent-sales-rule"/)
	assert.match(fuente, /v-model="form\.sales_rule"/)
	assert.match(fuente, /maxlength="2000"/)
	// Va DESPUÉS del grupo de «Regla de envío».
	assert.ok(fuente.indexOf('Regla de envío') < fuente.indexOf('Regla de venta'), 'La regla de venta va después de la de envío.')
	// El grupo de la regla de venta se muestra sólo en la sección Conocimiento.
	assert.match(fuente, /<b-form-group[^>]*v-show="section === 'conocimiento'"[^>]*label="Regla de venta"/)
	// Ayuda exacta fijada en el PLAN §2.
	assert.ok(
		fuente.includes('Cuando un cliente pregunte cómo vendés (por unidad, por caja o bulto, mínimos de compra), el sistema copia este texto tal cual al final de la respuesta. Si lo dejás vacío, el agente lo sigue consultando con vos.'),
		'Falta la ayuda exacta de la regla de venta.'
	)
})
