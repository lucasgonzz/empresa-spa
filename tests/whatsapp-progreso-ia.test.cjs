// Viñeta de progreso del agente de WhatsApp (misión whatsapp-progreso-modo-inicial, CA11 y CA12).
//
// Qué fija este archivo (sin navegador ni webpack):
//   - util puro `utils/whatsapp_progreso_ia.js`: `aplicar_progreso_ia` (carreras por token y por fase) y
//     `progreso_visible` (cuenta regresiva, generando, vencimientos);
//   - el store `whatsapp_chat` pasa por el util en `setChats`, `upsertChat` y `patchChatFromBroadcast`, y el
//     estado vive en la bandeja (sobrevive a cambiar de chat);
//   - `AgentProgressBubble.vue` renderiza lo que dice el util: la cuenta regresiva termina en cero y pasa a
//     «Esperando que el agente empiece…»; el spinner y «Armando la respuesta…» salen SÓLO con la fase real
//     `generando` que confirma el servidor;
//   - CSS de la viñeta: sólo `transform`/`opacity` animados, alternativa de movimiento reducido, sin texto
//     transparente (contraste), indentación con tabs;
//   - `Messages.vue` monta la viñeta entre las burbujas y el compositor simulado.
//
// Fuente de verdad: .mision/PLAN.md (CA11-CA12) afinado por .mision/DECISIONES.md, que prevalece:
//   - la cuenta llega a cero y, si el servidor todavía no confirmó `generando`, se queda en «Esperando que el
//     agente empiece…» (NO pasa sola a generando, como decía el plan);
//   - en el MISMO token una espera tardía no reabre una generación, y una espera o generación vieja no revive
//     un turno ya limpiado.
//
// Estado esperado en el commit de tests (antes de implementar): todo ROJO por funcionalidad ausente (falta el
// util, la viñeta, el montaje en Messages.vue y el paso del store por el util); sólo las GUARDAS pasan.
//
// Ejecutar con: node --test tests/whatsapp-progreso-ia.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_UTIL = 'utils/whatsapp_progreso_ia.js'
const RUTA_BURBUJA = 'components/whatsapp/conversation/AgentProgressBubble.vue'
const RUTA_MENSAJES = 'components/whatsapp/conversation/Messages.vue'
const RUTA_STORE = 'store/whatsapp_chat.js'

// Reloj de los tests (ms). Todo es relativo a este instante: nada depende de la hora real.
const T0 = 1000000

// Claves que el util tiene que sacar del parche cuando el evento es viejo.
const CLAVES_DE_PROGRESO = [
	'ai_progress',
	'ai_progress_remaining',
	'ai_schedule_token',
	'ai_progress_deadline_ms',
	'ai_progress_recibido_ms',
]

/**
 * Falla con un mensaje claro si falta un archivo de la funcionalidad, en vez de una caída del cargador.
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {void}
 */
function exigir_archivo(ruta) {
	assert.ok(
		fs.existsSync(path.resolve(__dirname, '..', 'src', ruta)),
		'Falta src/' + ruta + ' (funcionalidad de la misión todavía no implementada).'
	)
}

/**
 * Carga el util puro de la misión.
 *
 * @returns {{aplicar_progreso_ia: Function, progreso_visible: Function}}
 */
function cargar_util() {
	exigir_archivo(RUTA_UTIL)
	return cargar(RUTA_UTIL)
}

/**
 * Lee un archivo de src/ como texto.
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {string}
 */
function leer_fuente(ruta) {
	exigir_archivo(ruta)
	return fs.readFileSync(path.resolve(__dirname, '..', 'src', ruta), 'utf8')
}

/**
 * Ejecuta una función con `Date.now()` fijo y lo restaura al terminar.
 *
 * @param {number} ahora_ms Instante a devolver.
 * @param {Function} funcion Código a correr con ese reloj.
 * @returns {*} Lo que devuelva `funcion`.
 */
function con_reloj(ahora_ms, funcion) {
	const real = Date.now
	Date.now = () => ahora_ms
	try {
		return funcion()
	} finally {
		Date.now = real
	}
}

/**
 * Chat de prueba con el modo semiautomático y el turno 5 sin progreso.
 *
 * @param {object} [extra] Campos a pisar.
 * @returns {object}
 */
function chat_base(extra) {
	return Object.assign({
		id: 1,
		ai_mode: 'semi_automatic',
		ai_schedule_token: 5,
		ai_progress: null,
		ai_progress_remaining: null,
		last_message_at: '2026-12-01T10:00:00Z',
		unread_count: 0,
	}, extra)
}

/**
 * Chat como lo deja el store con una espera marcada: el deadline y el momento de recepción ya calculados.
 *
 * @param {number} segundos_restantes Segundos que faltan (negativo = ya venció hace ese tiempo).
 * @param {object} [extra] Campos a pisar.
 * @returns {object}
 */
function chat_esperando(segundos_restantes, extra) {
	return chat_base(Object.assign({
		ai_progress: 'esperando',
		ai_progress_remaining: Math.max(0, segundos_restantes),
		ai_progress_deadline_ms: T0 + segundos_restantes * 1000,
		ai_progress_recibido_ms: T0,
	}, extra))
}

/**
 * Chat como lo deja el store con la generación en curso.
 *
 * @param {number} recibido_hace_segundos Hace cuánto llegó el estado `generando`.
 * @param {object} [extra] Campos a pisar.
 * @returns {object}
 */
function chat_generando(recibido_hace_segundos, extra) {
	return chat_base(Object.assign({
		ai_progress: 'generando',
		ai_progress_remaining: null,
		ai_progress_deadline_ms: null,
		ai_progress_recibido_ms: T0 - recibido_hace_segundos * 1000,
	}, extra))
}

/**
 * Carga el store de chats con axios y config falsos (sin red).
 *
 * @returns {object} Definición del store (state, mutations, actions).
 */
function cargar_store_de_chats() {
	return cargar(RUTA_STORE, {
		axios: { defaults: {} },
		moment: require('moment'),
		'@/runtime_config': { env: () => 'http://api.test' },
	}).default
}

/**
 * Estado mínimo del store de chats para probar las mutaciones.
 *
 * @param {Array} chats Chats iniciales.
 * @returns {object}
 */
function estado_con(chats) {
	return { chats: chats, selected_chat_id: null, chats_cargados: true }
}

// ---------------------------------------------------------------------------------------------------------
// CA11 — util puro: aplicar_progreso_ia
// ---------------------------------------------------------------------------------------------------------

test('CA11: con el token vigente y remaining=18 el deadline queda a 18 s de ahora y se registra la recepción', () => {
	const util = cargar_util()
	const anterior = chat_base({ ai_schedule_token: 5 })
	const nuevo = { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 18, unread_count: 2 }
	const copia = JSON.parse(JSON.stringify(nuevo))
	const parche = util.aplicar_progreso_ia(anterior, nuevo, T0)
	assert.equal(parche.ai_progress, 'esperando')
	assert.equal(parche.ai_progress_remaining, 18)
	assert.equal(parche.ai_schedule_token, 5)
	assert.equal(parche.ai_progress_deadline_ms, 1018000)
	assert.equal(parche.ai_progress_recibido_ms, T0)
	// Lo que no es de progreso viaja intacto y el objeto recibido no se muta.
	assert.equal(parche.unread_count, 2)
	assert.equal(parche.id, 1)
	assert.deepEqual(nuevo, copia)
})

test('CA11: generando trae remaining null y el deadline queda en null', () => {
	const util = cargar_util()
	const anterior = chat_esperando(10)
	const parche = util.aplicar_progreso_ia(anterior, { id: 1, ai_schedule_token: 5, ai_progress: 'generando', ai_progress_remaining: null }, T0 + 12000)
	assert.equal(parche.ai_progress, 'generando')
	assert.equal(parche.ai_progress_deadline_ms, null)
	assert.equal(parche.ai_progress_recibido_ms, T0 + 12000)
})

test('CA11: un parche con token 4 contra un chat en el turno 5 no trae nada de progreso', () => {
	const util = cargar_util()
	const anterior = chat_esperando(18, { ai_schedule_token: 5 })
	const casos = [
		{ id: 1, ai_schedule_token: 4, ai_progress: 'generando', ai_progress_remaining: null, unread_count: 7 },
		{ id: 1, ai_schedule_token: 4, ai_progress: 'esperando', ai_progress_remaining: 3, unread_count: 7 },
		// Un "limpio" viejo tampoco puede apagar la espera del turno nuevo.
		{ id: 1, ai_schedule_token: 4, ai_progress: null, ai_progress_remaining: null, unread_count: 7 },
	]
	casos.forEach(nuevo => {
		const parche = util.aplicar_progreso_ia(anterior, nuevo, T0)
		CLAVES_DE_PROGRESO.forEach(clave => {
			assert.equal(Object.prototype.hasOwnProperty.call(parche, clave), false, 'No tendría que traer ' + clave)
		})
		// Lo demás del broadcast viejo sí se aplica (el contador de no leídos no depende del turno).
		assert.equal(parche.unread_count, 7)
	})
})

test('CA11: un token más nuevo reemplaza al turno anterior aunque estuviera generando', () => {
	const util = cargar_util()
	const anterior = chat_generando(5, { ai_schedule_token: 5 })
	const parche = util.aplicar_progreso_ia(anterior, { id: 1, ai_schedule_token: 6, ai_progress: 'esperando', ai_progress_remaining: 30 }, T0)
	assert.equal(parche.ai_progress, 'esperando')
	assert.equal(parche.ai_schedule_token, 6)
	assert.equal(parche.ai_progress_deadline_ms, T0 + 30000)
})

test('CA11: sin chat anterior, o sin token en el anterior, el estado nuevo se acepta', () => {
	const util = cargar_util()
	const nuevo = { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 18 }
	assert.equal(util.aplicar_progreso_ia(undefined, nuevo, T0).ai_progress_deadline_ms, T0 + 18000)
	assert.equal(util.aplicar_progreso_ia(null, nuevo, T0).ai_progress, 'esperando')
	const anterior_sin_token = { id: 1, ai_mode: 'automatic' }
	assert.equal(util.aplicar_progreso_ia(anterior_sin_token, nuevo, T0).ai_progress, 'esperando')
})

test('CA11: un parche sin campos de progreso (id, no leídos) no los inventa: el merge conserva lo anterior', () => {
	const util = cargar_util()
	const anterior = chat_esperando(18)
	const parche = util.aplicar_progreso_ia(anterior, { id: 1, unread_count: 3, last_message_at: '2026-12-01T10:01:00Z' }, T0 + 1000)
	assert.deepEqual(Object.keys(parche).sort(), ['id', 'last_message_at', 'unread_count'])
})

test('CA11 (mismo token): una espera tardía NO reabre una generación en curso', () => {
	const util = cargar_util()
	const anterior = chat_generando(2, { ai_schedule_token: 5 })
	// Un snapshot o broadcast de "esperando" del turno 5 que llega después de que el servidor ya confirmó generando.
	const tardio = { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 4, unread_count: 1 }
	const parche = util.aplicar_progreso_ia(anterior, tardio, T0)
	CLAVES_DE_PROGRESO.forEach(clave => {
		assert.equal(Object.prototype.hasOwnProperty.call(parche, clave), false, 'No tendría que traer ' + clave)
	})
	assert.equal(parche.unread_count, 1)
})

test('CA11 (mismo token): las transiciones hacia adelante sí se aceptan (espera→espera, espera→generando, generando→generando, →limpio)', () => {
	const util = cargar_util()
	// Espera que se re-sincroniza con otro remaining.
	let parche = util.aplicar_progreso_ia(chat_esperando(18), { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 9 }, T0 + 9000)
	assert.equal(parche.ai_progress_deadline_ms, T0 + 18000)
	// Espera que pasa a generando.
	parche = util.aplicar_progreso_ia(chat_esperando(0), { id: 1, ai_schedule_token: 5, ai_progress: 'generando', ai_progress_remaining: null }, T0 + 1000)
	assert.equal(parche.ai_progress, 'generando')
	// Generando que se repite (un segundo evento de generando): refresca la recepción.
	parche = util.aplicar_progreso_ia(chat_generando(10), { id: 1, ai_schedule_token: 5, ai_progress: 'generando', ai_progress_remaining: null }, T0)
	assert.equal(parche.ai_progress_recibido_ms, T0)
	// El borrador publicado o el fallo limpian en el mismo token, desde cualquier fase.
	;[chat_esperando(10), chat_generando(3)].forEach(anterior => {
		const limpio = util.aplicar_progreso_ia(anterior, { id: 1, ai_schedule_token: 5, ai_progress: null, ai_progress_remaining: null }, T0)
		assert.equal(limpio.ai_progress, null)
		assert.equal(Object.prototype.hasOwnProperty.call(limpio, 'ai_progress'), true)
	})
})

test('CA11 (mismo token): una espera o una generación vieja NO revive un turno que ya se limpió', () => {
	const util = cargar_util()
	// El chat ya recibió el evento de cierre del turno, igual que en la bandeja.
	const generando = chat_generando(3)
	const cierre = { id: 1, ai_schedule_token: 5, ai_progress: null, ai_progress_remaining: null }
	const limpio = Object.assign({}, generando, util.aplicar_progreso_ia(generando, cierre, T0))
	const tardios = [
		{ id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 12 },
		{ id: 1, ai_schedule_token: 5, ai_progress: 'generando', ai_progress_remaining: null },
	]
	tardios.forEach(nuevo => {
		const parche = util.aplicar_progreso_ia(limpio, nuevo, T0)
		CLAVES_DE_PROGRESO.forEach(clave => {
			assert.equal(Object.prototype.hasOwnProperty.call(parche, clave), false, 'No tendría que traer ' + clave)
		})
	})
})

// ---------------------------------------------------------------------------------------------------------
// CA12 — util puro: progreso_visible
// ---------------------------------------------------------------------------------------------------------

test('CA12: esperando con el deadline a 18 s devuelve tipo esperando con 18 segundos', () => {
	const util = cargar_util()
	const visible = util.progreso_visible(chat_esperando(18), T0)
	assert.equal(visible.tipo, 'esperando')
	assert.equal(visible.segundos, 18)
})

test('CA12: los segundos se redondean hacia arriba y bajan con el reloj', () => {
	const util = cargar_util()
	assert.equal(util.progreso_visible(chat_esperando(18), T0 + 8000).segundos, 10)
	assert.equal(util.progreso_visible(chat_esperando(18), T0 + 17500).segundos, 1)
	assert.equal(util.progreso_visible(chat_esperando(18), T0 + 17001).segundos, 1)
})

test('CA12 (decisión del Coordinador): al llegar a cero sigue esperando — NO pasa a generando sin confirmación del servidor', () => {
	const util = cargar_util()
	// Justo en cero y vencido hace 1 s: la cola todavía no confirmó nada.
	const en_cero = util.progreso_visible(chat_esperando(18), T0 + 18000)
	assert.equal(en_cero.tipo, 'esperando')
	assert.equal(en_cero.segundos, 0)
	const vencido = util.progreso_visible(chat_esperando(18), T0 + 19000)
	assert.equal(vencido.tipo, 'esperando')
	assert.equal(vencido.segundos, 0)
})

test('CA12: generando se muestra cuando el servidor lo confirmó, aunque el deadline de la espera ya esté vencido', () => {
	const util = cargar_util()
	assert.equal(util.progreso_visible(chat_generando(10), T0).tipo, 'generando')
	// Venía de una espera cuyo deadline venció hace 1 s y el servidor mandó generando.
	const con_deadline_vencido = chat_generando(1, { ai_progress_deadline_ms: T0 - 1000 })
	assert.equal(util.progreso_visible(con_deadline_vencido, T0).tipo, 'generando')
})

test('CA12: sin chat, en modo manual o sin progreso no se muestra nada', () => {
	const util = cargar_util()
	assert.equal(util.progreso_visible(null, T0), null)
	assert.equal(util.progreso_visible(undefined, T0), null)
	assert.equal(util.progreso_visible(chat_esperando(18, { ai_mode: 'manual' }), T0), null)
	assert.equal(util.progreso_visible(chat_generando(5, { ai_mode: 'manual' }), T0), null)
	assert.equal(util.progreso_visible(chat_base({ ai_progress: null }), T0), null)
})

test('CA12: la espera vencida hace 121 s ya no se muestra (TTL local), a los 119 s todavía sí', () => {
	const util = cargar_util()
	assert.equal(util.progreso_visible(chat_esperando(-121), T0), null)
	const todavia = util.progreso_visible(chat_esperando(-119), T0)
	assert.equal(todavia.tipo, 'esperando')
	assert.equal(todavia.segundos, 0)
})

test('CA12: generando recibido hace 181 s ya no se muestra (TTL local), a los 179 s todavía sí', () => {
	const util = cargar_util()
	assert.equal(util.progreso_visible(chat_generando(181), T0), null)
	assert.equal(util.progreso_visible(chat_generando(179), T0).tipo, 'generando')
})

// ---------------------------------------------------------------------------------------------------------
// CA11 — store: setChats / upsertChat / patchChatFromBroadcast pasan por el util y el estado persiste
// ---------------------------------------------------------------------------------------------------------

test('CA11 store: setChats calcula el deadline de cada chat con la hora de la carga', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([])
	con_reloj(T0, () => {
		store.mutations.setChats(estado, [
			chat_base({ id: 1, ai_progress: 'esperando', ai_progress_remaining: 18 }),
			chat_base({ id: 2, ai_progress: 'generando', ai_progress_remaining: null }),
			chat_base({ id: 3, ai_progress: null }),
		])
	})
	const por_id = {}
	estado.chats.forEach(chat => { por_id[chat.id] = chat })
	assert.equal(por_id[1].ai_progress_deadline_ms, 1018000)
	assert.equal(por_id[2].ai_progress, 'generando')
	assert.equal(por_id[2].ai_progress_deadline_ms, null)
	assert.equal(por_id[3].ai_progress, null)
})

test('CA11 store: setChats con un snapshot tardío del mismo token no reabre la generación que la bandeja ya tenía', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([chat_generando(2, { id: 1, ai_schedule_token: 5 })])
	con_reloj(T0, () => {
		store.mutations.setChats(estado, [chat_base({ id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 20 })])
	})
	assert.equal(estado.chats[0].ai_progress, 'generando')
	assert.equal(estado.chats[0].ai_progress_deadline_ms, null)
})

test('CA11 store: setChats con un token más nuevo reemplaza el turno anterior', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([chat_generando(2, { id: 1, ai_schedule_token: 5 })])
	con_reloj(T0, () => {
		store.mutations.setChats(estado, [chat_base({ id: 1, ai_schedule_token: 6, ai_progress: 'esperando', ai_progress_remaining: 20 })])
	})
	assert.equal(estado.chats[0].ai_progress, 'esperando')
	assert.equal(estado.chats[0].ai_schedule_token, 6)
	assert.equal(estado.chats[0].ai_progress_deadline_ms, T0 + 20000)
})

test('CA11 store: upsertChat de un chat nuevo calcula el deadline; sobre uno existente respeta el token', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([])
	con_reloj(T0, () => {
		store.mutations.upsertChat(estado, chat_base({ id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 18 }))
	})
	assert.equal(estado.chats[0].ai_progress_deadline_ms, 1018000)

	// Una respuesta vieja de un PUT (token 4) no pisa la espera del turno 5.
	con_reloj(T0 + 2000, () => {
		store.mutations.upsertChat(estado, chat_base({ id: 1, ai_schedule_token: 4, ai_progress: 'generando', ai_progress_remaining: null }))
	})
	assert.equal(estado.chats[0].ai_progress, 'esperando')
	assert.equal(estado.chats[0].ai_schedule_token, 5)
	assert.equal(estado.chats[0].ai_progress_deadline_ms, 1018000)

	// Una respuesta del turno vigente sí se aplica y re-sincroniza la cuenta.
	con_reloj(T0 + 5000, () => {
		store.mutations.upsertChat(estado, chat_base({ id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 8 }))
	})
	assert.equal(estado.chats[0].ai_progress_deadline_ms, T0 + 13000)
})

test('CA11 store: patchChatFromBroadcast aplica el estado del turno vigente y descarta el de un turno viejo', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([chat_base({ id: 1, ai_schedule_token: 5 })])

	con_reloj(T0, () => {
		store.mutations.patchChatFromBroadcast(estado, { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 18 })
	})
	assert.equal(estado.chats[0].ai_progress, 'esperando')
	assert.equal(estado.chats[0].ai_progress_deadline_ms, 1018000)

	// Broadcast del turno 4 que llega tarde (otro proceso): no pisa nada.
	con_reloj(T0 + 1000, () => {
		store.mutations.patchChatFromBroadcast(estado, { id: 1, ai_schedule_token: 4, ai_progress: null, ai_progress_remaining: null })
	})
	assert.equal(estado.chats[0].ai_progress, 'esperando')
	assert.equal(estado.chats[0].ai_schedule_token, 5)
	assert.equal(estado.chats[0].ai_progress_deadline_ms, 1018000)
})

test('CA11 store: eventos fuera de orden por fase dentro del mismo token (esperando → generando → tardío → limpio → tardío)', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([chat_base({ id: 1, ai_schedule_token: 5 })])
	const aplicar = (ahora, parche) => con_reloj(ahora, () => store.mutations.patchChatFromBroadcast(estado, parche))

	aplicar(T0, { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 10 })
	assert.equal(estado.chats[0].ai_progress, 'esperando')

	aplicar(T0 + 10000, { id: 1, ai_schedule_token: 5, ai_progress: 'generando', ai_progress_remaining: null })
	assert.equal(estado.chats[0].ai_progress, 'generando')
	assert.equal(estado.chats[0].ai_progress_recibido_ms, T0 + 10000)

	// Llega tarde otro "esperando" del mismo turno: no reabre la espera.
	aplicar(T0 + 11000, { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 3 })
	assert.equal(estado.chats[0].ai_progress, 'generando')
	assert.equal(estado.chats[0].ai_progress_deadline_ms, null)

	// El borrador publicado limpia el turno.
	aplicar(T0 + 14000, { id: 1, ai_schedule_token: 5, ai_progress: null, ai_progress_remaining: null })
	assert.equal(estado.chats[0].ai_progress, null)

	// Una generación o una espera viejas del mismo turno no lo revivían.
	aplicar(T0 + 15000, { id: 1, ai_schedule_token: 5, ai_progress: 'generando', ai_progress_remaining: null })
	assert.equal(estado.chats[0].ai_progress, null)
	aplicar(T0 + 15500, { id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 5 })
	assert.equal(estado.chats[0].ai_progress, null)

	// Y un turno nuevo (token 6) arranca normal.
	aplicar(T0 + 20000, { id: 1, ai_schedule_token: 6, ai_progress: 'esperando', ai_progress_remaining: 30 })
	assert.equal(estado.chats[0].ai_progress, 'esperando')
	assert.equal(estado.chats[0].ai_progress_deadline_ms, T0 + 50000)
})

test('CA11 store: el estado vive en la bandeja — cambiar de chat y un broadcast ajeno no pierden la cuenta', () => {
	const util = cargar_util()
	const store = cargar_store_de_chats()
	const estado = estado_con([])
	con_reloj(T0, () => {
		store.mutations.setChats(estado, [
			chat_base({ id: 1, ai_schedule_token: 5, ai_progress: 'esperando', ai_progress_remaining: 18, last_message_at: '2026-12-01T10:00:00Z' }),
			chat_base({ id: 2, ai_schedule_token: 3, last_message_at: '2026-12-01T09:00:00Z' }),
		])
	})
	// El usuario abre otro chat y vuelve.
	estado.selected_chat_id = 2
	con_reloj(T0 + 3000, () => {
		store.mutations.patchChatFromBroadcast(estado, { id: 1, unread_count: 4, last_message_at: '2026-12-01T10:00:05Z' })
	})
	estado.selected_chat_id = 1
	const chat = estado.chats.find(c => c.id === 1)
	assert.equal(chat.ai_progress, 'esperando')
	assert.equal(chat.ai_progress_deadline_ms, 1018000)
	assert.equal(chat.unread_count, 4)
	// La cuenta sigue contando desde el deadline original, no desde que se volvió a abrir el chat.
	assert.equal(util.progreso_visible(chat, T0 + 8000).segundos, 10)
})

test('GUARDA CA11 store: setChats con null deja la bandeja vacía y marca la bandeja como cargada', () => {
	const store = cargar_store_de_chats()
	const estado = estado_con([chat_base({ id: 1 })])
	store.mutations.setChats(estado, null)
	assert.deepEqual(estado.chats, [])
	assert.equal(estado.chats_cargados, true)
})

// ---------------------------------------------------------------------------------------------------------
// CA12 — AgentProgressBubble: render, accesibilidad, intervalo
// ---------------------------------------------------------------------------------------------------------

/**
 * Aplana un VNode de Vue 2 en texto, clases y atributos para poder afirmar sobre lo que se dibujaría.
 *
 * @param {object} vnode Raíz devuelta por `vm._render()`.
 * @param {object} [acumulado] Acumulador interno.
 * @returns {{texto: string, clases: string, atributos: Array}}
 */
function aplanar(vnode, acumulado) {
	const acum = acumulado || { partes: [], clases: [], atributos: [] }
	if (!vnode) {
		return { texto: '', clases: '', atributos: [] }
	}
	if (vnode.text && !vnode.isComment) {
		acum.partes.push(vnode.text)
	}
	if (vnode.data) {
		acum.clases.push([vnode.data.staticClass || '', JSON.stringify(vnode.data.class || '')].join(' '))
		acum.atributos.push(Object.assign({ tag: vnode.tag }, vnode.data.attrs || {}))
	}
	;(vnode.children || []).forEach(hijo => aplanar(hijo, acum))
	return {
		texto: acum.partes.join(' ').replace(/\s+/g, ' ').trim(),
		clases: acum.clases.join(' '),
		atributos: acum.atributos,
	}
}

/**
 * Renderiza la viñeta con un chat y un reloj fijos, registrando los intervalos que abre.
 *
 * @param {object} chat Chat tal como lo deja el store.
 * @param {number} ahora_ms Hora a la que se monta.
 * @returns {Promise<{dibujo: object, intervalos: object, destruir: Function}>}
 */
function renderizar_burbuja(chat, ahora_ms) {
	exigir_archivo(RUTA_BURBUJA)
	const intervalos = { abiertos: [], cerrados: [] }
	const set_real = global.setInterval
	const clear_real = global.clearInterval
	global.setInterval = (funcion, ms) => {
		const id = { funcion: funcion, ms: ms }
		intervalos.abiertos.push(id)
		return id
	}
	global.clearInterval = id => {
		intervalos.cerrados.push(id)
	}
	const restaurar = () => {
		global.setInterval = set_real
		global.clearInterval = clear_real
	}
	try {
		return con_reloj(ahora_ms, () => {
			const componente = cargar(RUTA_BURBUJA).default
			const vm = new Vue(Object.assign({}, componente, { propsData: { chat: chat } }))
			if (typeof componente.mounted === 'function') {
				componente.mounted.call(vm)
			}
			return Vue.nextTick().then(() => {
				const dibujo = aplanar(vm._render())
				return {
					dibujo: dibujo,
					intervalos: intervalos,
					destruir: () => {
						vm.$destroy()
						restaurar()
					},
				}
			})
		})
	} catch (error) {
		restaurar()
		throw error
	}
}

/**
 * Renderiza, ejecuta las afirmaciones y siempre destruye la instancia (limpia los intervalos).
 *
 * @param {object} chat Chat tal como lo deja el store.
 * @param {number} ahora_ms Hora de montaje.
 * @param {Function} afirmar Recibe {dibujo, intervalos}.
 * @returns {Promise}
 */
function con_burbuja(chat, ahora_ms, afirmar) {
	return renderizar_burbuja(chat, ahora_ms).then(contexto => {
		try {
			return afirmar(contexto)
		} finally {
			contexto.destruir()
		}
	})
}

test('CA12 burbuja: esperando 18 s muestra «Esperando 18 s antes de responder» como una burbuja saliente accesible', () => {
	return con_burbuja(chat_esperando(18), T0, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Esperando 18 s antes de responder'), 'Texto dibujado: «' + dibujo.texto + '»')
		const raiz = dibujo.atributos[0]
		assert.equal(raiz.role, 'status')
		assert.equal(raiz['aria-live'], 'polite')
		// Se ve como un mensaje que va a salir del negocio.
		assert.match(dibujo.clases, /whatsapp-bubble/)
		assert.match(dibujo.clases, /whatsapp-bubble--out/)
		assert.match(dibujo.clases, /whatsapp-progreso-ia/)
		// La espera no es generación: ni spinner ni «Armando».
		assert.equal(dibujo.texto.includes('Armando la respuesta'), false)
		assert.doesNotMatch(dibujo.clases, /spinner/)
	})
})

test('CA12 burbuja: la cuenta se deriva del chat y del reloj, no de cuándo se montó el componente', () => {
	const chat = chat_esperando(18)
	return con_burbuja(chat, T0 + 8000, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Esperando 10 s antes de responder'), 'Texto dibujado: «' + dibujo.texto + '»')
	}).then(() => con_burbuja(chat, T0 + 17100, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Esperando 1 s antes de responder'), 'Texto dibujado: «' + dibujo.texto + '»')
	}))
})

test('CA12 burbuja (decisión del Coordinador): con la cuenta en cero y sin generando dice «Esperando que el agente empiece…» sin spinner', () => {
	const chat = chat_esperando(18)
	return con_burbuja(chat, T0 + 18000, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Esperando que el agente empiece…'), 'Texto dibujado: «' + dibujo.texto + '»')
		assert.equal(dibujo.texto.includes('Armando la respuesta'), false)
		assert.equal(/Esperando 0 s/.test(dibujo.texto), false)
		assert.doesNotMatch(dibujo.clases, /spinner/)
	}).then(() => con_burbuja(chat, T0 + 60000, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Esperando que el agente empiece…'), 'Texto dibujado: «' + dibujo.texto + '»')
		assert.doesNotMatch(dibujo.clases, /spinner/)
	}))
})

test('CA12 burbuja: «Armando la respuesta…» y el spinner aparecen sólo con la fase generando confirmada', () => {
	return con_burbuja(chat_generando(3), T0, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Armando la respuesta…'), 'Texto dibujado: «' + dibujo.texto + '»')
		assert.match(dibujo.clases, /spinner/)
		assert.equal(dibujo.atributos[0].role, 'status')
		assert.equal(dibujo.texto.includes('Esperando'), false)
	})
})

test('CA12 burbuja: tras una espera vencida, un generando del servidor sí pone el spinner', () => {
	const chat = chat_generando(1, { ai_progress_deadline_ms: T0 - 1000 })
	return con_burbuja(chat, T0, ({ dibujo }) => {
		assert.ok(dibujo.texto.includes('Armando la respuesta…'))
		assert.match(dibujo.clases, /spinner/)
	})
})

test('CA12 burbuja: en manual, sin progreso o con el TTL vencido no se dibuja nada (sin texto ni role)', () => {
	const casos = [
		chat_esperando(18, { ai_mode: 'manual' }),
		chat_generando(3, { ai_mode: 'manual' }),
		chat_base({ ai_progress: null }),
		chat_esperando(-121),
		chat_generando(181),
	]
	return casos.reduce((cadena, chat) => cadena.then(() => con_burbuja(chat, T0, ({ dibujo }) => {
		assert.equal(dibujo.texto, '')
		assert.equal(dibujo.atributos.some(a => a.role === 'status'), false)
	})), Promise.resolve())
})

test('CA12 burbuja: el intervalo de 1 s corre sólo mientras hay algo visible y se limpia al destruir', () => {
	return renderizar_burbuja(chat_esperando(18), T0).then(visible => {
		try {
			assert.ok(visible.intervalos.abiertos.length >= 1, 'Una espera visible necesita un intervalo que baje la cuenta.')
			assert.ok(visible.intervalos.abiertos.every(i => i.ms === 1000), 'El intervalo es de 1 s.')
		} finally {
			visible.destruir()
		}
		assert.equal(
			visible.intervalos.cerrados.length >= visible.intervalos.abiertos.length,
			true,
			'Al destruir la viñeta hay que limpiar todos los intervalos (beforeDestroy).'
		)
	}).then(() => renderizar_burbuja(chat_base({ ai_progress: null }), T0)).then(oculto => {
		try {
			assert.equal(oculto.intervalos.abiertos.length, 0, 'Sin progreso no se abre ningún intervalo.')
		} finally {
			oculto.destruir()
		}
	}).then(() => renderizar_burbuja(chat_esperando(18, { ai_mode: 'manual' }), T0)).then(manual => {
		try {
			assert.equal(manual.intervalos.abiertos.length, 0, 'En manual no se abre ningún intervalo.')
		} finally {
			manual.destruir()
		}
	})
})

// ---------------------------------------------------------------------------------------------------------
// CA12 — AgentProgressBubble: plantilla y CSS
// ---------------------------------------------------------------------------------------------------------

/**
 * Devuelve el contenido de todos los <style> de un componente.
 *
 * @param {string} fuente Archivo .vue.
 * @returns {string}
 */
function leer_estilos(fuente) {
	return compiler.parseComponent(fuente).styles.map(estilo => estilo.content).join('\n')
}

/**
 * Extrae los bloques que abre una línea at-rule, por indentación (sass con tabs).
 *
 * @param {string} css Contenido de los estilos.
 * @param {RegExp} patron Detecta la línea que abre el bloque (con la indentación en el grupo 1).
 * @returns {Array<string>} Cuerpo de cada bloque.
 */
function bloques_por_indentacion(css, patron) {
	const lineas = css.split('\n')
	const bloques = []
	for (let i = 0; i < lineas.length; i++) {
		const apertura = patron.exec(lineas[i])
		if (!apertura) {
			continue
		}
		const sangria = apertura[1].length
		const cuerpo = []
		for (let j = i + 1; j < lineas.length; j++) {
			const vacia = lineas[j].trim() === ''
			const profundidad = /^\t*/.exec(lineas[j])[0].length
			if (!vacia && profundidad <= sangria) {
				break
			}
			cuerpo.push(lineas[j])
		}
		bloques.push(cuerpo.join('\n'))
	}
	return bloques
}

test('CA12 CSS: plantilla con role=status, aria-live=polite y las clases de burbuja saliente', () => {
	const fuente = leer_fuente(RUTA_BURBUJA)
	const plantilla = compiler.parseComponent(fuente).template.content
	assert.match(plantilla, /role="status"/)
	assert.match(plantilla, /aria-live="polite"/)
	assert.match(plantilla, /whatsapp-bubble--out/)
	assert.match(plantilla, /whatsapp-progreso-ia/)
	assert.match(plantilla, /Armando la respuesta…/)
	assert.match(plantilla, /Esperando que el agente empiece…/)
	assert.match(plantilla, /antes de responder/)
})

test('CA12 CSS: las animaciones sólo mueven transform y opacity (apple-design §11)', () => {
	const css = leer_estilos(leer_fuente(RUTA_BURBUJA))
	const keyframes = bloques_por_indentacion(css, /^(\t*)@keyframes\s+[\w-]+/)
	assert.ok(keyframes.length >= 1, 'La viñeta necesita al menos un @keyframes (latido o brillo).')
	const propiedades = []
	keyframes.forEach(cuerpo => {
		cuerpo.split('\n').forEach(linea => {
			const propiedad = /^\s*([a-z-]+)\s*:/.exec(linea)
			if (propiedad) {
				propiedades.push(propiedad[1])
			}
		})
	})
	assert.ok(propiedades.length > 0, 'Los @keyframes no declaran propiedades.')
	propiedades.forEach(propiedad => {
		assert.ok(
			['transform', 'opacity', 'animation-timing-function'].includes(propiedad),
			'Una animación no puede mover "' + propiedad + '": sólo transform y opacity.'
		)
	})
	assert.ok(propiedades.includes('transform'), 'El brillo y el spinner se animan con transform.')
	assert.match(css, /animation\s*:/)
	// Nada de lo que PensandoIndicator animaba fuera de §11 ni sus tokens del asistente.
	assert.doesNotMatch(css, /background-position/)
	assert.doesNotMatch(css, /--ia-/)
})

test('CA12 CSS: hay una alternativa de movimiento reducido que apaga la animación', () => {
	const css = leer_estilos(leer_fuente(RUTA_BURBUJA))
	const reducido = bloques_por_indentacion(css, /^(\t*)@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/)
	assert.ok(reducido.length >= 1, 'Falta el bloque @media (prefers-reduced-motion: reduce).')
	assert.match(reducido.join('\n'), /animation(-name)?\s*:\s*none/)
})

test('CA12 CSS: el texto conserva contraste (sin texto transparente ni background-clip) y la sangría es sólo con tabs', () => {
	const css = leer_estilos(leer_fuente(RUTA_BURBUJA))
	assert.doesNotMatch(css, /color\s*:\s*transparent/)
	assert.doesNotMatch(css, /background-clip/)
	assert.doesNotMatch(css, /^ +\S/m, 'Mezclar espacios y tabs rompe la compilación de SASS.')
})

// ---------------------------------------------------------------------------------------------------------
// CA12 — Messages.vue monta la viñeta
// ---------------------------------------------------------------------------------------------------------

test('CA12 Messages: monta <agent-progress-bubble :chat="chat"> entre las burbujas y el compositor simulado', () => {
	const fuente = leer_fuente(RUTA_MENSAJES)
	const plantilla = compiler.parseComponent(fuente).template.content
	const inicio_burbujas = plantilla.indexOf('v-for="message in messages"')
	const inicio_vineta = plantilla.indexOf('<agent-progress-bubble')
	const inicio_compositor = plantilla.indexOf('<simulated-message-composer')
	assert.ok(inicio_vineta !== -1, 'Messages.vue no usa <agent-progress-bubble>.')
	assert.ok(inicio_burbujas < inicio_vineta, 'La viñeta va después del v-for de burbujas.')
	assert.ok(inicio_vineta < inicio_compositor, 'La viñeta va antes del compositor simulado.')
	const etiqueta = plantilla.slice(inicio_vineta, plantilla.indexOf('>', inicio_vineta) + 1)
	assert.match(etiqueta, /:chat="chat"/)
})

test('CA12 Messages: registra el componente y, al cambiar el progreso, baja el scroll sólo si se sigue el último mensaje', () => {
	const burbuja_falsa = { __esModule: true, default: { name: 'AgentProgressBubble' } }
	const Mensajes = cargar(RUTA_MENSAJES, {
		'@/components/whatsapp/conversation/MessageBubble': {},
		'@/components/whatsapp/conversation/SimulatedMessageComposer': {},
		'@/components/whatsapp/conversation/AgentProgressBubble': burbuja_falsa,
	}).default
	assert.equal(Mensajes.components.AgentProgressBubble, burbuja_falsa.default)

	const clave = Object.keys(Mensajes.watch).find(nombre => /ai_progress/.test(nombre))
	assert.ok(clave, 'Falta el watcher del progreso del agente en Messages.vue.')
	const observador = typeof Mensajes.watch[clave] === 'function' ? Mensajes.watch[clave] : Mensajes.watch[clave].handler

	let bajadas = 0
	const siguiendo = { seguir_ultimo_mensaje: true, $nextTick: funcion => funcion(), scrollToBottom: () => { bajadas++ } }
	observador.call(siguiendo, 'esperando', null)
	assert.equal(bajadas, 1)

	const leyendo_arriba = { seguir_ultimo_mensaje: false, $nextTick: funcion => funcion(), scrollToBottom: () => { bajadas++ } }
	observador.call(leyendo_arriba, 'generando', 'esperando')
	assert.equal(bajadas, 1, 'Si el usuario está leyendo mensajes viejos no se le mueve el scroll.')
})
