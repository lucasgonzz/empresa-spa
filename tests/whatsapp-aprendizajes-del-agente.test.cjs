// Aprendizajes del agente de WhatsApp (misión aprendizajes-agente-wpp, CA14 a-d).
//
// Qué fija este archivo (sin navegador ni webpack):
//   (a) el store `whatsapp_agent_learning` pega a los endpoints exactos del contrato:
//       createCorrection, fetch, setRuleStatus, updateRuleText, retryCorrection, resolveNotice;
//   (b) `MessageBubble.puede_corregir`: sólo respuestas YA ENVIADAS del agente (ai_status null o 'enviado');
//   (c) `CorrectionModal`: `puede_guardar` exige texto y alcance, y el alcance arranca en null (sin default);
//   (d) `config/Index.vue` tiene la sección «aprendizajes» y la plantilla monta `agent-learnings`.
//
// Contrato de nombres que este test fija para la implementación (PLAN §2.8 y §6 CA14):
//   - store: src/store/whatsapp_agent_learning.js, módulo Vuex plano con `actions` (importa sólo axios);
//   - CorrectionModal: datos `text` (string) y `scope` (null | 'siempre' | 'caso'), computed `puede_guardar`;
//   - MessageBubble: computed `puede_corregir`.
//
// Estado esperado en el commit de tests (antes de implementar): TODOS ROJOS salvo las guardas que se
// marcan como «guarda» (hoy pasan y protegen que la burbuja siga igual).
//
// Ejecutar con: node --test tests/whatsapp-aprendizajes-del-agente.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_STORE = 'store/whatsapp_agent_learning.js'
const RUTA_BURBUJA = 'components/whatsapp/conversation/MessageBubble.vue'
const RUTA_MODAL = 'components/whatsapp/conversation/CorrectionModal.vue'
const RUTA_CONFIG = 'components/whatsapp/config/Index.vue'

/**
 * Lee el código fuente de un archivo de src/ (para chequear la plantilla sin montarla).
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {string} Contenido del archivo.
 */
function leer_fuente(ruta) {
	return fs.readFileSync(path.join(__dirname, '..', 'src', ruta), 'utf8')
}

/**
 * Carga el store con un axios falso que registra cada llamada (método, url y cuerpo).
 *
 * @returns {{acciones: object, llamadas: Array}} Acciones del store y la lista de llamadas hechas.
 */
function cargar_store_con_axios_falso() {
	const llamadas = []
	// Fabrica el método HTTP falso: registra la llamada y responde con un cuerpo mínimo.
	const registrar = metodo => (url, cuerpo) => {
		llamadas.push({ metodo: metodo, url: url, cuerpo: cuerpo })
		return Promise.resolve({ data: { model: { id: 1 }, reglas_propuestas: [], avisos_de_datos: [] } })
	}
	const axios_falso = {
		defaults: {},
		get: registrar('GET'),
		post: registrar('POST'),
		put: registrar('PUT'),
		delete: registrar('DELETE'),
	}
	const modulo = cargar(RUTA_STORE, {
		axios: axios_falso,
		'@/runtime_config': { env: () => 'http://api.test' },
	}).default
	return { acciones: modulo.actions, llamadas: llamadas }
}

/**
 * Ejecuta una acción del store con un commit/state/dispatch mínimos.
 *
 * @param {Function} accion Acción del store.
 * @param {*} payload Payload de la acción.
 * @returns {Promise}
 */
function correr_accion(accion, payload) {
	return Promise.resolve(accion({ commit: () => {}, dispatch: () => Promise.resolve(), state: { data: null, loading: false } }, payload))
}

/**
 * Carga la burbuja de mensaje con los imports de afuera falsos (mismo mock que whatsapp-fotos-extra).
 *
 * @returns {object} Definición del componente.
 */
function cargar_burbuja() {
	return cargar(RUTA_BURBUJA, {
		moment: function () {},
		'@/components/whatsapp/conversation/AudioPlayer': {},
	}).default
}

/**
 * Evalúa `puede_corregir` de la burbuja para un mensaje, con `is_out` calculado por el componente real.
 *
 * @param {object} mensaje Mensaje de prueba.
 * @returns {boolean} Lo que devuelve el computed.
 */
function puede_corregir_de(mensaje) {
	const Burbuja = cargar_burbuja()
	assert.equal(typeof Burbuja.computed.puede_corregir, 'function', 'Falta el computed puede_corregir en MessageBubble.vue.')
	const contexto = { message: mensaje }
	// `is_out` es otro computed: se resuelve con la implementación real, no se copia acá.
	Object.defineProperty(contexto, 'is_out', { get: function () { return Burbuja.computed.is_out.call(contexto) } })
	return Burbuja.computed.puede_corregir.call(contexto)
}

// ---------------------------------------------------------------------------------------------
// (a) Store: endpoints del contrato
// ---------------------------------------------------------------------------------------------

test('CA14a: createCorrection hace POST /api/whatsapp-chats/messages/7/correction con {text, scope}', () => {
	const { acciones, llamadas } = cargar_store_con_axios_falso()
	return correr_accion(acciones.createCorrection, { message_id: 7, text: 'x', scope: 'caso' }).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'POST')
		assert.equal(llamadas[0].url, '/api/whatsapp-chats/messages/7/correction')
		assert.deepEqual(llamadas[0].cuerpo, { text: 'x', scope: 'caso' })
	})
})

test('CA14a: fetch hace GET /api/whatsapp-agent-learnings', () => {
	const { acciones, llamadas } = cargar_store_con_axios_falso()
	return correr_accion(acciones.fetch).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'GET')
		assert.equal(llamadas[0].url, '/api/whatsapp-agent-learnings')
	})
})

test('CA14a: setRuleStatus hace PUT /api/whatsapp-agent-learnings/rules/3/status con {status}', () => {
	const { acciones, llamadas } = cargar_store_con_axios_falso()
	return correr_accion(acciones.setRuleStatus, { id: 3, status: 'activa' }).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'PUT')
		assert.equal(llamadas[0].url, '/api/whatsapp-agent-learnings/rules/3/status')
		assert.deepEqual(llamadas[0].cuerpo, { status: 'activa' })
	})
})

test('CA14a: updateRuleText hace PUT /api/whatsapp-agent-learnings/rules/3 con {text}', () => {
	const { acciones, llamadas } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateRuleText, { id: 3, text: 'Ofrecé separar el producto.' }).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'PUT')
		assert.equal(llamadas[0].url, '/api/whatsapp-agent-learnings/rules/3')
		assert.deepEqual(llamadas[0].cuerpo, { text: 'Ofrecé separar el producto.' })
	})
})

test('CA14a: retryCorrection(5) hace POST /api/whatsapp-agent-learnings/corrections/5/retry', () => {
	const { acciones, llamadas } = cargar_store_con_axios_falso()
	return correr_accion(acciones.retryCorrection, 5).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'POST')
		assert.equal(llamadas[0].url, '/api/whatsapp-agent-learnings/corrections/5/retry')
	})
})

test('CA14a: resolveNotice(5) hace PUT /api/whatsapp-agent-learnings/corrections/5/resolve-notice', () => {
	const { acciones, llamadas } = cargar_store_con_axios_falso()
	return correr_accion(acciones.resolveNotice, 5).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'PUT')
		assert.equal(llamadas[0].url, '/api/whatsapp-agent-learnings/corrections/5/resolve-notice')
	})
})

test('CA14a: el store está registrado en src/store/index.js como whatsapp_agent_learning', () => {
	const fuente = leer_fuente('store/index.js')
	assert.match(fuente, /whatsapp_agent_learning/, 'Falta registrar el módulo whatsapp_agent_learning en src/store/index.js.')
})

// ---------------------------------------------------------------------------------------------
// (b) MessageBubble.puede_corregir
// ---------------------------------------------------------------------------------------------

test('CA14b: puede_corregir es true para una respuesta del agente ya enviada o sin estado', () => {
	assert.equal(puede_corregir_de({ direction: 'out', source: 'ia', ai_status: 'enviado' }), true)
	assert.equal(puede_corregir_de({ direction: 'out', source: 'ia', ai_status: null }), true)
})

test('CA14b: puede_corregir es false para borrador, envío en vuelo, mensaje manual y entrante', () => {
	assert.equal(puede_corregir_de({ direction: 'out', source: 'ia', ai_status: 'a_confirmar' }), false)
	assert.equal(puede_corregir_de({ direction: 'out', source: 'ia', ai_status: 'enviando' }), false)
	assert.equal(puede_corregir_de({ direction: 'out', source: 'manual', ai_status: null }), false)
	assert.equal(puede_corregir_de({ direction: 'in', source: 'cliente', ai_status: null }), false)
})

test('CA14b: el pie de la burbuja emite `corregir` desde un botón «Corregir»', () => {
	const fuente = leer_fuente(RUTA_BURBUJA)
	assert.match(fuente, /puede_corregir/, 'La plantilla de MessageBubble no usa puede_corregir.')
	assert.match(fuente, /\$emit\(\s*['"]corregir['"]/, 'MessageBubble no emite el evento `corregir`.')
	assert.match(fuente, /Corregir/, 'Falta el texto del botón «Corregir».')
})

test('guarda: la burbuja sigue exponiendo is_out y espera_confirmacion como hoy', () => {
	// Hoy pasa: protege que la misión no reescriba los computed existentes.
	const Burbuja = cargar_burbuja()
	assert.equal(typeof Burbuja.computed.is_out, 'function')
	assert.equal(typeof Burbuja.computed.espera_confirmacion, 'function')
})

// ---------------------------------------------------------------------------------------------
// (c) CorrectionModal
// ---------------------------------------------------------------------------------------------

test('CA14c: CorrectionModal arranca con el alcance en null y el texto vacío (sin opción por defecto)', () => {
	const Modal = cargar(RUTA_MODAL).default
	const datos = Modal.data.call({})
	assert.equal(datos.scope, null)
	assert.equal(datos.text, '')
})

test('CA14c: puede_guardar es false sin texto o sin alcance elegido y true con ambos', () => {
	const Modal = cargar(RUTA_MODAL).default
	const evaluar = (text, scope) => Modal.computed.puede_guardar.call({ text: text, scope: scope })
	assert.equal(evaluar('', null), false)
	assert.equal(evaluar('   ', 'siempre'), false)
	assert.equal(evaluar('Siempre ofrecé separar el producto', null), false)
	assert.equal(evaluar('Siempre ofrecé separar el producto', 'siempre'), true)
	assert.equal(evaluar('Fue un caso raro', 'caso'), true)
})

test('CA14c: el modal pregunta «para siempre / sólo este caso» y aclara que al cliente no se le manda nada', () => {
	const fuente = leer_fuente(RUTA_MODAL)
	assert.match(fuente, /Para siempre/)
	assert.match(fuente, /Sólo este caso/)
	assert.match(fuente, /Al cliente no se le manda nada/)
})

// ---------------------------------------------------------------------------------------------
// (d) config/Index.vue
// ---------------------------------------------------------------------------------------------

test('CA14d: config/Index.vue tiene la sección aprendizajes antes de Plantillas', () => {
	const fuente = leer_fuente(RUTA_CONFIG)
	assert.match(fuente, /key:\s*'aprendizajes'/, 'Falta la sección `aprendizajes` en `secciones`.')
	assert.match(fuente, /label:\s*'Aprendizajes'/)
	assert.ok(
		fuente.indexOf("key: 'aprendizajes'") < fuente.indexOf("key: 'plantillas'"),
		'La sección aprendizajes tiene que ir antes de plantillas.'
	)
})

test('CA14d: la plantilla monta <agent-learnings> sólo con la pestaña aprendizajes y trae el badge de pendientes', () => {
	const fuente = leer_fuente(RUTA_CONFIG)
	assert.match(fuente, /<agent-learnings/, 'La plantilla no monta <agent-learnings>.')
	assert.match(fuente, /tab === 'aprendizajes'/, 'El componente tiene que mostrarse sólo con la pestaña aprendizajes.')
	assert.match(fuente, /pendientes_count/, 'Falta el badge con pendientes_count en la nav.')
	assert.match(fuente, /whatsapp_agent_learning\/fetch/, 'onShown tiene que cargar whatsapp_agent_learning/fetch.')
})

test('guarda: config/Index.vue conserva las secciones existentes', () => {
	// Hoy pasa: ninguna sección anterior se pierde al sumar «Aprendizajes».
	const fuente = leer_fuente(RUTA_CONFIG)
	;['personalidad', 'objetivo', 'conocimiento', 'respuestas', 'plantillas', 'conexion'].forEach(clave => {
		assert.match(fuente, new RegExp("key: '" + clave + "'"), 'Se perdió la sección ' + clave)
	})
})
