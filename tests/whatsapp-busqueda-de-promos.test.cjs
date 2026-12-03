// Búsqueda estricta de mixes y promos en la configuración del agente de WhatsApp (misión soporte-t190-m51, CA14).
//
// Qué fija este archivo (sin navegador ni webpack):
//   - el formulario arranca con `ai_promos_search_enabled` apagado y sin marca de «tocado»; el watcher de `config`
//     carga la opción (API vieja sin el campo -> false) y baja la marca;
//   - guardar: la opción viaja SÓLO si el dueño movió el switch (@change -> `ai_promos_search_enabled_tocado`), como
//     booleano, y la marca interna nunca llega a la API (un guardado ajeno no pisa lo que activó soporte);
//   - `updateAgentConfig` manda la opción como booleano sólo si viene en el payload (sin la clave no viaja);
//   - GUARDA: `updateConnectionConfig` no manda nunca la opción (sólo `is_active`);
//   - la plantilla tiene el switch ligado a `form.ai_promos_search_enabled`, con `v-if` que depende de
//     `hasExtencion('vinoteca')` y con la ayuda del plan.
//
// Fuente de verdad: .mision/PLAN.md (§2 puntos 6 y 7, CA14, contrato §11).
//
// Estado esperado en el commit de tests (antes de implementar): ROJOS el formulario, el watcher, el guardado, el store
// y la plantilla (funcionalidad ausente). Pasa hoy la GUARDA de `updateConnectionConfig` (hay que seguir cumpliéndola).
//
// Ejecutar con: node --test tests/whatsapp-busqueda-de-promos.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_COMPONENTE = 'components/whatsapp/config/AgentConfig.vue'
const RUTA_STORE = 'store/whatsapp_bot_config.js'

// Nombre de la opción en el contrato API <-> SPA (campo opcional del GET/PUT de la config del bot).
const CAMPO = 'ai_promos_search_enabled'
const MARCA = 'ai_promos_search_enabled_tocado'

// Ayuda exacta del switch (plan §2 punto 6).
const AYUDA = 'Prendido: cuando el cliente pide un mix o combo, el agente usa sólo promos vigentes con todos sus productos activos, prioriza el nombre exacto, pregunta cuántos mixes quiere sin decir cuántos hay y revela el disponible sólo si le piden más. Apagado: funciona como hasta ahora.'

const AgentConfig = cargar(RUTA_COMPONENTE, {
	'@/constants/whatsapp_agent_templates': { WHATSAPP_PERSONALITY_TEMPLATES: [], WHATSAPP_SKILL_TEMPLATES: [] },
	'@/constants/whatsapp_agent_objectives': { WHATSAPP_AGENT_OBJECTIVES: [] },
	'@/components/whatsapp/config/AgentTemplatePicker': {},
}).default

const FUENTE = fs.readFileSync(path.resolve(__dirname, '..', 'src', RUTA_COMPONENTE), 'utf8')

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
 * Contexto del componente con los métodos reales y el formulario de arranque real.
 *
 * @returns {object}
 */
function contexto_del_componente() {
	const arranque = AgentConfig.data.call({})
	return Object.assign({
		form: arranque.form,
		objective_context: null,
		auto_send_disabled: false,
		loading: false,
		$toast: { success: () => {}, error: () => {} },
		$store: { commit: () => {}, dispatch: () => Promise.resolve() },
	}, AgentConfig.methods)
}

/**
 * Carga la configuración en el formulario con el watcher real.
 *
 * @param {object} contexto Contexto del componente.
 * @param {object} config Modelo de configuración como lo devuelve la API.
 * @returns {void}
 */
function cargar_config(contexto, config) {
	AgentConfig.watch.config.handler.call(contexto, config)
}

/**
 * Devuelve el trozo de plantilla que abre el switch ligado a `form.ai_promos_search_enabled`: desde el último `<div`
 * anterior hasta el cierre de la etiqueta del control (ahí viven el `v-if` del contenedor y el `@change` del switch).
 *
 * @returns {string|null} El trozo, o null si la plantilla no tiene el switch.
 */
function trozo_del_switch() {
	const posicion = FUENTE.indexOf('v-model="form.' + CAMPO + '"')
	if (posicion === -1) {
		return null
	}
	const inicio = FUENTE.lastIndexOf('<div', posicion)
	const fin = FUENTE.indexOf('>', posicion)
	return FUENTE.slice(inicio, fin + 1)
}

/**
 * Simula el @change del switch: ejecuta el manejador que declara la plantilla (método o expresión).
 *
 * @param {object} contexto Contexto del componente.
 * @returns {void}
 */
function disparar_cambio_del_switch(contexto) {
	const trozo = trozo_del_switch()
	assert.ok(trozo, 'No hay un switch ligado a form.' + CAMPO + '.')
	const cambio = /@change="([^"]+)"/.exec(trozo)
	assert.ok(cambio, 'El switch tiene que marcar la opción como tocada con @change.')
	const manejador = cambio[1].trim()
	if (/^[A-Za-z_$][\w$]*$/.test(manejador)) {
		assert.equal(typeof AgentConfig.methods[manejador], 'function', 'No existe el método ' + manejador + '.')
		contexto[manejador]()
		return
	}
	new Function('form', manejador).call(contexto, contexto.form)
}

/**
 * Guarda con el `save()` real del componente y devuelve el cuerpo del PUT que armaría el store real.
 *
 * @param {object} contexto Contexto del componente.
 * @returns {Promise<object>} Cuerpo del PUT.
 */
function guardar_y_leer_el_put(contexto) {
	const { acciones, puts } = cargar_store_con_axios_falso()
	let payload = null
	contexto.$store.dispatch = (nombre, enviado) => {
		payload = enviado
		return correr_accion(acciones.updateAgentConfig, enviado)
	}
	contexto.save()
	return Promise.resolve().then(() => {
		assert.ok(payload, 'save() no despachó updateAgentConfig.')
		assert.equal(puts.length, 1)
		return puts[0].cuerpo
	})
}

/**
 * true si el objeto tiene la propiedad como propia (aunque valga undefined).
 *
 * @param {object} objeto Objeto a mirar.
 * @param {string} clave Propiedad.
 * @returns {boolean}
 */
function tiene(objeto, clave) {
	return Object.prototype.hasOwnProperty.call(objeto, clave)
}

test('CA14: el formulario arranca apagado y sin marca, y el watcher carga la opción (API vieja sin el campo -> false)', () => {
	const form = AgentConfig.data.call({}).form
	assert.equal(form[CAMPO], false)
	assert.equal(form[MARCA], false)

	// La API nueva manda true / false (o 1 / 0 si se le cae el cast): el formulario lo deja como booleano.
	;[[true, true], [false, false], [1, true], [0, false]].forEach(([recibido, esperado]) => {
		const contexto = contexto_del_componente()
		cargar_config(contexto, { [CAMPO]: recibido })
		assert.equal(contexto.form[CAMPO], esperado, 'Con ' + JSON.stringify(recibido))
		assert.equal(contexto.form[MARCA], false)
	})

	// API vieja: el campo no viene (objeto vacío) y null equivale a apagado; recargar baja la marca.
	const api_vieja = contexto_del_componente()
	cargar_config(api_vieja, {})
	assert.equal(api_vieja.form[CAMPO], false)
	const nula = contexto_del_componente()
	cargar_config(nula, { [CAMPO]: null })
	assert.equal(nula.form[CAMPO], false)
	const recargada = contexto_del_componente()
	cargar_config(recargada, { [CAMPO]: true })
	recargada.form[MARCA] = true
	cargar_config(recargada, { [CAMPO]: true })
	assert.equal(recargada.form[MARCA], false, 'Si no, el próximo guardado ajeno mandaría la opción sin que el dueño la toque.')
})

test('CA14: build_payload no incluye la opción si no se tocó, y sí (como booleano) si se tocó; la marca nunca viaja', () => {
	// Sin tocar: el PUT sale como hasta hoy, sin la clave ni la marca.
	const sin_tocar = contexto_del_componente()
	cargar_config(sin_tocar, { [CAMPO]: true })
	const payload_sin_tocar = sin_tocar.build_payload()
	assert.equal(tiene(payload_sin_tocar, CAMPO), false)
	assert.equal(tiene(payload_sin_tocar, MARCA), false)

	// Tocado: el switch dispara su @change y el payload lleva la opción y no la marca.
	const tocado = contexto_del_componente()
	cargar_config(tocado, { [CAMPO]: false })
	tocado.form[CAMPO] = true
	disparar_cambio_del_switch(tocado)
	assert.equal(tocado.form[MARCA], true)
	const payload_tocado = tocado.build_payload()
	assert.equal(payload_tocado[CAMPO], true)
	assert.equal(tiene(payload_tocado, MARCA), false)

	// El PUT real: sin tocar no viaja; tocado viaja como booleano; un guardado ajeno posterior ya no la manda.
	return guardar_y_leer_el_put(sin_tocar)
		.then(cuerpo => {
			assert.equal(tiene(cuerpo, CAMPO), false)
			assert.equal(tiene(cuerpo, MARCA), false)
			return guardar_y_leer_el_put(tocado)
		})
		.then(cuerpo => {
			assert.strictEqual(cuerpo[CAMPO], true)
			assert.equal(tiene(cuerpo, MARCA), false)
			// La API responde con lo guardado, el store recarga el formulario y baja la marca.
			cargar_config(tocado, { [CAMPO]: true })
			tocado.form.sales_rule = 'Por caja cerrada.'
			return guardar_y_leer_el_put(tocado)
		})
		.then(cuerpo => {
			assert.equal(tiene(cuerpo, CAMPO), false, 'Un guardado ajeno no vuelve a mandar la opción.')
			assert.equal(cuerpo.sales_rule, 'Por caja cerrada.')
		})
})

test('CA14 store: updateAgentConfig manda la opción como booleano sólo si el payload la trae', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateAgentConfig, { [CAMPO]: true })
		.then(() => {
			assert.equal(puts[0].url, '/api/whatsapp-bot/config')
			assert.strictEqual(puts[0].cuerpo[CAMPO], true)
			return correr_accion(acciones.updateAgentConfig, { [CAMPO]: false })
		})
		.then(() => {
			// false es un valor real (apagar la opción) y tiene que viajar.
			assert.strictEqual(puts[1].cuerpo[CAMPO], false)
			return correr_accion(acciones.updateAgentConfig, { [CAMPO]: 1 })
		})
		.then(() => {
			assert.strictEqual(puts[2].cuerpo[CAMPO], true, 'Viaja casteada a booleano.')
			return correr_accion(acciones.updateAgentConfig, { ai_enabled_default: true })
		})
		.then(() => {
			assert.equal(tiene(puts[3].cuerpo, CAMPO), false, 'Sin la clave en el payload, la API conserva lo guardado.')
			assert.equal(puts[3].cuerpo.ai_enabled_default, true)
		})
})

test('GUARDA CA14: updateConnectionConfig manda sólo is_active y nunca la opción', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateConnectionConfig, { is_active: true, [CAMPO]: true })
		.then(() => {
			assert.deepEqual(Object.keys(puts[0].cuerpo), ['is_active'])
			assert.equal(tiene(puts[0].cuerpo, CAMPO), false)
		})
})

test('CA14: la plantilla tiene el switch ligado a form.ai_promos_search_enabled, con v-if por la extensión vinoteca y su ayuda', () => {
	const trozo = trozo_del_switch()
	assert.ok(trozo, 'Falta el switch ligado a form.' + CAMPO + '.')

	// El v-if del contenedor depende de la extensión `vinoteca`: directo en la plantilla o por una computed.
	const condicion = /v-if="([^"]+)"/.exec(trozo)
	assert.ok(condicion, 'El switch tiene que mostrarse sólo con v-if.')
	const expresion = condicion[1].trim()
	if (/^[A-Za-z_$][\w$]*$/.test(expresion)) {
		const calculada = AgentConfig.computed[expresion]
		assert.equal(typeof calculada, 'function', 'No existe la computed ' + expresion + '.')
		// Con la extensión aparece; sin ella no.
		assert.equal(!!calculada.call({ hasExtencion: slug => slug === 'vinoteca' }), true, 'Con vinoteca el switch aparece.')
		assert.equal(!!calculada.call({ hasExtencion: () => false }), false, 'Sin vinoteca el switch no aparece.')
	} else {
		assert.match(expresion, /hasExtencion\(\s*['"]vinoteca['"]\s*\)/)
	}

	// Es un switch del grupo de toggles del agente, con su ayuda exacta del plan.
	assert.match(trozo, /whatsapp-agent-config__toggle-group/)
	assert.ok(FUENTE.includes('Búsqueda estricta de mixes y promos'), 'Falta el rótulo del switch.')
	assert.ok(FUENTE.includes(AYUDA), 'Falta la ayuda exacta del switch.')
})
