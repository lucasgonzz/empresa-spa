// Marcar como no leído con clic derecho y badge de modo en la fila del chat
// (misión whatsapp-no-leido-y-badge-modo, parte SPA).
//
// Qué fija este archivo (sin navegador ni webpack):
//   CA1 - `ChatRow.vue` reemplaza el puntito `ai-off-dot` por un badge de texto Auto / Semi / Manual según
//         `chat.ai_mode`; si falta, `ai_enabled` decide (true -> Auto, false -> Manual); `title` con el nombre
//         completo del modo; sin hex sueltos (sólo tokens --wa-*).
//   CA2 - el clic derecho sobre la fila emite `contextmenu` con {chat, event} y evita el menú del navegador;
//         `chats-list/Index.vue` abre un menú flotante (position fixed, dentro de la pantalla) con
//         «Marcar como no leído» (unread_count == 0) o «Marcar como leído» (> 0); se cierra con clic afuera,
//         Esc, scroll de la lista y al elegir.
//   CA3 - el store tiene `markUnread` -> PUT /api/whatsapp-chats/{id}/unread + upsertChat; elegir la opción
//         despacha esa acción (o markRead si ya tiene no leídos).
//   CA4 - el clic izquierdo sigue emitiendo `select`.
//
// Estado esperado en el commit de tests: ROJO por funcionalidad ausente (CA1-CA3); CA4 pasa hoy (guarda).
//
// Ejecutar con: node --test tests/whatsapp-no-leido-y-badge-modo.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_FILA = 'components/whatsapp/chats-list/ChatRow.vue'
const RUTA_LISTA = 'components/whatsapp/chats-list/Index.vue'
const RUTA_STORE = 'store/whatsapp_chat.js'

const leer = ruta => fs.readFileSync(path.resolve(__dirname, '..', 'src', ruta), 'utf8')
const FUENTE_FILA = leer(RUTA_FILA)
const FUENTE_LISTA = leer(RUTA_LISTA)

const ChatRow = cargar(RUTA_FILA, { moment: () => ({ isSame: () => true, format: () => '10:00' }) }).default
const ChatsList = cargar(RUTA_LISTA, {
	'@/components/whatsapp/chats-list/ChatSearch': {},
	'@/components/whatsapp/chats-list/ChatRow': {},
	'@/components/whatsapp/chats-list/NewChatModal': {},
	'@/components/whatsapp/config/Index': {},
}).default

/**
 * Arma un `this` de componente donde los computed se evalúan como en Vue (pueden depender unos de otros).
 *
 * @param {object} definiciones Computed del componente.
 * @param {object} base Propiedades y datos ya presentes en el contexto.
 * @returns {object}
 */
function con_computeds(definiciones, base) {
	const contexto = Object.assign({}, base)
	Object.keys(definiciones).forEach(nombre => {
		Object.defineProperty(contexto, nombre, { get: () => definiciones[nombre].call(contexto), enumerable: true })
	})
	return contexto
}

/**
 * Parte de estilos (sass) del componente de fila.
 *
 * @returns {string}
 */
function estilos_de_la_fila() {
	return FUENTE_FILA.slice(FUENTE_FILA.indexOf('<style'))
}

/**
 * Evalúa un computed real de ChatRow contra un chat dado.
 *
 * @param {string} nombre Nombre del computed.
 * @param {object} chat Chat de prueba.
 * @returns {*}
 */
function computed_de_fila(nombre, chat) {
	assert.equal(typeof ChatRow.computed[nombre], 'function', 'ChatRow no tiene el computed ' + nombre + '.')
	return con_computeds(ChatRow.computed, { chat: chat })[nombre]
}

test('CA1: el puntito ai-off-dot ya no está en la fila', () => {
	assert.ok(!/ai-off-dot/.test(FUENTE_FILA), 'Sigue el puntito ai-off-dot: tiene que reemplazarlo el badge de texto.')
})

test('CA1: el badge muestra Auto / Semi / Manual según ai_mode', () => {
	assert.equal(computed_de_fila('modo_ia_etiqueta', { ai_mode: 'automatic' }), 'Auto')
	assert.equal(computed_de_fila('modo_ia_etiqueta', { ai_mode: 'semi_automatic' }), 'Semi')
	assert.equal(computed_de_fila('modo_ia_etiqueta', { ai_mode: 'manual' }), 'Manual')
})

test('CA1: sin ai_mode, ai_enabled decide (true -> Auto, false -> Manual)', () => {
	assert.equal(computed_de_fila('modo_ia_etiqueta', { ai_enabled: true }), 'Auto')
	assert.equal(computed_de_fila('modo_ia_etiqueta', { ai_enabled: false }), 'Manual')
	// ai_mode manda aunque ai_enabled diga otra cosa.
	assert.equal(computed_de_fila('modo_ia_etiqueta', { ai_mode: 'semi_automatic', ai_enabled: false }), 'Semi')
})

test('CA1: el title lleva el nombre completo del modo', () => {
	assert.match(computed_de_fila('modo_ia_titulo', { ai_mode: 'automatic' }), /Autom[aá]tico/)
	assert.match(computed_de_fila('modo_ia_titulo', { ai_mode: 'semi_automatic' }), /Semiautom[aá]tico/)
	assert.match(computed_de_fila('modo_ia_titulo', { ai_mode: 'manual' }), /Manual/)
})

test('CA1: la plantilla pinta el badge con un modificador por modo y su title', () => {
	assert.match(FUENTE_FILA, /whatsapp-chat-row__modo/)
	assert.match(FUENTE_FILA, /modo_ia_etiqueta/)
	assert.match(FUENTE_FILA, /:title="modo_ia_titulo"/)
	for (const modo of ['automatic', 'semi_automatic', 'manual']) {
		assert.ok(estilos_de_la_fila().includes('whatsapp-chat-row__modo--' + modo)
			|| /whatsapp-chat-row__modo--['"]?\s*\+|'whatsapp-chat-row__modo--' \+/.test(FUENTE_FILA),
			'Falta el estilo del modo ' + modo + '.')
	}
})

test('CA1: los colores del badge salen de tokens --wa-*, sin hex sueltos', () => {
	const estilos = estilos_de_la_fila()
	const inicio = estilos.indexOf('&__modo')
	assert.ok(inicio >= 0, 'Falta el bloque de estilos &__modo.')
	const bloque = estilos.slice(inicio)
	assert.match(bloque, /var\(--wa-/)
	// El bloque del badge termina donde termina el estilo del archivo o en el siguiente &__ ajeno.
	const hasta = bloque.slice(0, bloque.indexOf('</style>') >= 0 ? bloque.indexOf('</style>') : undefined)
	const modo = hasta.split(/\n\t&__(?!modo)/)[0]
	assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(modo), 'El badge de modo declara un hex suelto.')
})

test('CA2: el clic derecho emite contextmenu con {chat, event} y evita el menú del navegador', () => {
	assert.match(FUENTE_FILA, /@contextmenu\.prevent="/)
	assert.match(FUENTE_FILA, /\$emit\('contextmenu',\s*\{\s*chat:\s*chat,\s*event:\s*\$event\s*\}\)/)
})

test('CA4: el clic izquierdo sigue emitiendo select', () => {
	assert.match(FUENTE_FILA, /@click="\$emit\('select',\s*chat\)"/)
})

test('CA2: la lista escucha contextmenu de la fila y dibuja un menú fijo con tokens --wa-*', () => {
	assert.match(FUENTE_LISTA, /@contextmenu="abrir_menu_contextual"/)
	assert.match(FUENTE_LISTA, /position:\s*fixed/)
	assert.match(FUENTE_LISTA, /Marcar como no le[ií]do/)
	assert.match(FUENTE_LISTA, /Marcar como le[ií]do/)
	assert.match(FUENTE_LISTA, /var\(--wa-panel\)/)
})

/**
 * Contexto de la lista con los métodos reales y un store falso que registra los dispatch.
 *
 * @param {number} ancho Ancho de ventana simulado.
 * @param {number} alto Alto de ventana simulado.
 * @returns {object}
 */
function contexto_de_lista(ancho, alto) {
	global.window = { innerWidth: ancho, innerHeight: alto, addEventListener: () => {}, removeEventListener: () => {} }
	const despachos = []
	const base = Object.assign({
		$store: { dispatch: (nombre, valor) => { despachos.push({ nombre: nombre, valor: valor }); return Promise.resolve() } },
		despachos: despachos,
	}, ChatsList.methods)
	Object.assign(base, ChatsList.data.call(base))
	// Sólo el computed que no depende del store real (los demás leen state).
	return con_computeds({ menu_marca_no_leido: ChatsList.computed.menu_marca_no_leido }, base)
}

test('CA2: abrir_menu_contextual guarda chat y posición, y no se sale de la pantalla', () => {
	const contexto = contexto_de_lista(1000, 700)
	contexto.abrir_menu_contextual({ chat: { id: 7, unread_count: 0 }, event: { clientX: 990, clientY: 690 } })
	const menu = contexto.menu_contextual
	assert.equal(menu.visible, true)
	assert.equal(menu.chat.id, 7)
	assert.ok(menu.x < 990 && menu.x >= 0, 'x tiene que corregirse hacia adentro (x=' + menu.x + ').')
	assert.ok(menu.y < 690 && menu.y >= 0, 'y tiene que corregirse hacia adentro (y=' + menu.y + ').')
	const cerca = contexto_de_lista(1000, 700)
	cerca.abrir_menu_contextual({ chat: { id: 8, unread_count: 0 }, event: { clientX: 100, clientY: 120 } })
	assert.equal(cerca.menu_contextual.x, 100)
	assert.equal(cerca.menu_contextual.y, 120)
})

test('CA2: la opción del menú depende de unread_count', () => {
	const contexto = contexto_de_lista(1000, 700)
	contexto.abrir_menu_contextual({ chat: { id: 1, unread_count: 0 }, event: { clientX: 10, clientY: 10 } })
	assert.equal(contexto.menu_marca_no_leido, true)
	contexto.abrir_menu_contextual({ chat: { id: 1, unread_count: 3 }, event: { clientX: 10, clientY: 10 } })
	assert.equal(contexto.menu_marca_no_leido, false)
})

test('CA3: elegir la opción despacha markUnread (o markRead) y cierra el menú', () => {
	const contexto = contexto_de_lista(1000, 700)
	contexto.abrir_menu_contextual({ chat: { id: 5, unread_count: 0 }, event: { clientX: 10, clientY: 10 } })
	contexto.elegir_opcion_del_menu()
	assert.deepEqual(contexto.despachos, [{ nombre: 'whatsapp_chat/markUnread', valor: 5 }])
	assert.equal(contexto.menu_contextual.visible, false)

	const otro = contexto_de_lista(1000, 700)
	otro.abrir_menu_contextual({ chat: { id: 6, unread_count: 2 }, event: { clientX: 10, clientY: 10 } })
	otro.elegir_opcion_del_menu()
	assert.deepEqual(otro.despachos, [{ nombre: 'whatsapp_chat/markRead', valor: 6 }])
	assert.equal(otro.menu_contextual.visible, false)
})

test('CA2: el menú se cierra con clic afuera, Esc y scroll de la lista', () => {
	assert.match(FUENTE_LISTA, /@scroll="cerrar_menu_contextual"/)
	assert.match(FUENTE_LISTA, /keydown/)
	assert.match(FUENTE_LISTA, /Escape/)
	assert.match(FUENTE_LISTA, /(mousedown|click)/)
	assert.match(FUENTE_LISTA, /beforeDestroy/)
	const contexto = contexto_de_lista(1000, 700)
	contexto.abrir_menu_contextual({ chat: { id: 1, unread_count: 0 }, event: { clientX: 10, clientY: 10 } })
	contexto.cerrar_menu_contextual()
	assert.equal(contexto.menu_contextual.visible, false)
	contexto.abrir_menu_contextual({ chat: { id: 1, unread_count: 0 }, event: { clientX: 10, clientY: 10 } })
	contexto.al_apretar_tecla({ key: 'Escape' })
	assert.equal(contexto.menu_contextual.visible, false)
})

test('CA3: el store tiene markUnread -> PUT /unread + upsertChat', () => {
	const puts = []
	const commits = []
	const modulo = cargar(RUTA_STORE, {
		moment: () => ({}),
		'@/utils/whatsapp_progreso_ia': { aplicar_progreso_ia: () => {}, claves_de_progreso_de: () => [] },
		axios: {
			defaults: {},
			put: url => { puts.push(url); return Promise.resolve({ data: { model: { id: 9, unread_count: 1 } } }) },
		},
		'@/runtime_config': { env: () => 'http://api.test' },
		'@/store/__base_store': definicion => definicion,
	}).default
	assert.equal(typeof modulo.actions.markUnread, 'function', 'El store no tiene la acción markUnread.')
	return modulo.actions.markUnread({ commit: (nombre, valor) => commits.push([nombre, valor]) }, 9).then(() => {
		assert.deepEqual(puts, ['/api/whatsapp-chats/9/unread'])
		assert.deepEqual(commits, [['upsertChat', { id: 9, unread_count: 1 }]])
	})
})
