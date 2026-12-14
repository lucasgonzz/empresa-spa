// Misión mcp-chatgpt-oauth (CA32–CA34): la tarjeta de ChatGPT de «Conexiones» deja de ser «Disponible próximamente» cuando la
// API tiene los endpoints de administración (`api/mcp/conexion/chatgpt`) y pasa a conectarse por OAuth desde ChatGPT.
//
//   CA32  Store ai_chat: fetchMcpChatgpt / cambiarPermisoImportarExcelChatgpt / desconectarMcpChatgpt (axios de mentira).
//   CA33  ChatgptConnection.vue: cinco estados según el store (no disponible, cargando, sin conectar, conectada y confirmando
//         la desconexión) con sus data-testid, pasos, fechas sin «Invalid date» y el evento `copiar`.
//   CA34  Connections.vue registra y monta <chatgpt-connection> (sin la tarjeta inline); Index.vue describe la sección como
//         «Conectá tu asistente a Claude o ChatGPT.».
//
// 🔴 CONTRATO QUE FIJAN ESTOS TESTS (lo que el plan §2.6 nombra):
//   - Estado del store: `ai_chat.mcp_chatgpt` (null o la ficha del API) y `ai_chat.mcp_chatgpt_no_disponible` (boolean);
//     mutations `setMcpChatgpt` y `setMcpChatgptNoDisponible`.
//   - ChatgptConnection lee esos dos del store, tiene el dato local `confirmando` y emite `copiar` con la URL.
//   - El estado «próximamente» (API vieja: 404/405) conserva `data-testid="config-asistente-chatgpt-proximamente"`.
//
// Mismo patrón que tests/mcp-permiso-importar-excel.test.cjs (store real con axios de mentira) y
// tests/asistente-config-consumo-plan.test.cjs (componentes aislados con vue-template-compiler; `cargar_aislado` copiada acá).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const babel = require('@babel/core')
const compiler = require('vue-template-compiler')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.silent = true

// Raíz de src/ del worktree.
const SRC = path.resolve(__dirname, '..', 'src')
// Carpeta del modal de configuración del asistente, relativa a src/.
const CARPETA = 'components/asistente-ia/config/'

// ── Ayudas (las mismas de tests/asistente-config-consumo-plan.test.cjs; no se exportan de ahí) ───────────────────────────

/**
 * Lee el texto de un archivo de src/.
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {string}
 */
function leer_fuente(ruta) {
	return fs.readFileSync(path.join(SRC, ruta), 'utf8')
}

/**
 * Carga un .vue AISLADO de sus hijos: se compila (script + template) pero cada import que no sea `vue`, `vuex` o `moment`
 * se reemplaza por un componente de mentira. Así cada test prueba SOLO el archivo que nombra.
 *
 * @param {string} ruta Ruta relativa a src/ con la extensión.
 * @returns {object} El export default del componente (con render compilado).
 */
function cargar_aislado(ruta) {
	const archivo = path.join(SRC, ruta)
	const sfc = compiler.parseComponent(fs.readFileSync(archivo, 'utf8'))
	const codigo = babel.transformSync(sfc.script ? sfc.script.content : 'export default {}', {
		babelrc: false,
		configFile: false,
		plugins: ['@babel/plugin-transform-modules-commonjs'],
	}).code
	const exports = {}
	const envoltura = vm.runInThisContext('(function (exports, require) {' + codigo + '\n})', { filename: archivo })
	envoltura(exports, function (nombre) {
		if (nombre === 'vue' || nombre === 'vuex' || nombre === 'moment') {
			return require(nombre)
		}
		// Cualquier otro import (sub-componentes, common-vue, runtime_config…): de mentira.
		return { __esModule: true, default: { name: 'componente-simulado' } }
	})
	const registrados = exports.default.components || {}
	Object.keys(registrados).forEach(function (nombre) {
		if (typeof registrados[nombre] === 'function' && !registrados[nombre].options) {
			registrados[nombre] = { name: 'componente-simulado' }
		}
	})
	if (sfc.template) {
		const compilado = compiler.compile(sfc.template.content, { whitespace: 'condense' })
		if (compilado.errors.length) {
			throw new Error('El template de ' + ruta + ' no compila: ' + compilado.errors.join(' | '))
		}
		exports.default.render = new Function(compilado.render)
		exports.default.staticRenderFns = compilado.staticRenderFns.map(function (estatico) {
			return new Function(estatico)
		})
	}
	return exports.default
}

/**
 * Instancia un componente SIN montarlo en el DOM: corre data/computed y deja `$store`, `$toast` y `$bvModal` inyectados.
 *
 * @param {object} definicion Export default del componente.
 * @param {object} estado_ai_chat Lo que hay en state.ai_chat.
 * @param {function} [despachar] Se llama con (accion, datos) cuando el componente hace dispatch.
 * @returns {object} La instancia de Vue.
 */
function instanciar(definicion, estado_ai_chat, despachar) {
	const store = {
		state: { ai_chat: estado_ai_chat, auth: { user: { es_sesion_soporte: false } } },
		dispatch(accion, datos) {
			if (despachar) {
				despachar(accion, datos)
			}
			return Promise.resolve()
		},
		commit() {},
	}
	const inyeccion = {
		beforeCreate() {
			this.$store = store
			this.$toast = { success() {}, error() {} }
			this.$bvModal = { show() {}, hide() {} }
		},
	}
	const Constructor = Vue.extend(Object.assign({}, definicion, { mixins: [inyeccion].concat(definicion.mixins || []) }))
	return new Constructor()
}

/**
 * Recorre un árbol de vnodes (incluye el contenido de slots de componentes sin resolver).
 *
 * @param {object} vnode Raíz.
 * @param {function} visita Se llama con (vnode, ancestros) por cada nodo.
 * @param {Array} [ancestros] Uso interno.
 */
function recorrer(vnode, visita, ancestros) {
	ancestros = ancestros || []
	if (!vnode) {
		return
	}
	visita(vnode, ancestros)
	const hijos = vnode.children || (vnode.componentOptions && vnode.componentOptions.children) || []
	hijos.forEach(function (hijo) {
		recorrer(hijo, visita, ancestros.concat([vnode]))
	})
}

/**
 * El texto visible de un vnode, con los espacios colapsados.
 *
 * @param {object} vnode
 * @returns {string}
 */
function texto_de(vnode) {
	let texto = ''
	recorrer(vnode, function (nodo) {
		if (typeof nodo.text === 'string') {
			texto += nodo.text
		}
	})
	return texto.replace(/[\s ]+/g, ' ').trim()
}

/**
 * Los data-testid presentes en un árbol de vnodes.
 *
 * @param {object} raiz
 * @returns {Array<string>}
 */
function testids_de(raiz) {
	const ids = []
	recorrer(raiz, function (nodo) {
		const atributos = nodo.data && nodo.data.attrs ? nodo.data.attrs : null
		if (atributos && atributos['data-testid']) {
			ids.push(atributos['data-testid'])
		}
	})
	return ids
}

/**
 * El primer vnode con ese data-testid (o null).
 *
 * @param {object} raiz
 * @param {string} testid
 * @returns {object|null}
 */
function nodo_con_testid(raiz, testid) {
	let encontrado = null
	recorrer(raiz, function (nodo) {
		if (!encontrado && nodo.data && nodo.data.attrs && nodo.data.attrs['data-testid'] === testid) {
			encontrado = nodo
		}
	})
	return encontrado
}

// ── CA32: el store ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Arma el store de ai_chat con el axios de mentira que recibe y un contexto mínimo de Vuex.
 *
 * @param {object} axios Implementación falsa (get/put/delete) de lo que usa el store.
 * @returns {object} { contexto, store }
 */
function contexto_con(axios) {
	axios.defaults = {}
	const store = cargar('store/ai_chat.js', {
		axios: { __esModule: true, default: axios },
		moment: { __esModule: true, default: () => ({}) },
		'@/runtime_config': { env: () => 'http://api.test' },
	}).default
	const state = JSON.parse(JSON.stringify(store.state))
	const contexto = {
		state: state,
		commit(nombre, valor) { store.mutations[nombre](state, valor) },
		dispatch(nombre, valor) { return store.actions[nombre](contexto, valor) },
	}
	return { contexto: contexto, store: store }
}

// La ficha de ChatGPT sin conectar y conectada, como las devuelve GET api/mcp/conexion/chatgpt.
const FICHA_SIN_CONECTAR = {
	disponible: true,
	conectada: false,
	conectada_at: null,
	ultimo_uso_at: null,
	url: 'https://api.test/api/mcp',
	puede_importar_excel: false,
}
const FICHA_CONECTADA = {
	disponible: true,
	conectada: true,
	conectada_at: '2026-12-14T12:00:00-03:00',
	ultimo_uso_at: '2026-12-14T12:42:00-03:00',
	url: 'https://api.test/api/mcp',
	puede_importar_excel: false,
}

test('CA32 store: estado inicial, mutations y las tres acciones existen', () => {
	const { store, contexto: ctx } = contexto_con({})
	assert.equal(store.state.mcp_chatgpt, null)
	assert.equal(store.state.mcp_chatgpt_no_disponible, false)
	assert.equal(typeof store.mutations.setMcpChatgpt, 'function')
	assert.equal(typeof store.mutations.setMcpChatgptNoDisponible, 'function')
	assert.equal(typeof store.actions.fetchMcpChatgpt, 'function')
	assert.equal(typeof store.actions.cambiarPermisoImportarExcelChatgpt, 'function')
	assert.equal(typeof store.actions.desconectarMcpChatgpt, 'function')
	ctx.commit('setMcpChatgpt', FICHA_CONECTADA)
	assert.deepEqual(ctx.state.mcp_chatgpt, FICHA_CONECTADA)
	ctx.commit('setMcpChatgptNoDisponible', 1)
	assert.equal(ctx.state.mcp_chatgpt_no_disponible, true, 'la mutation lo deja booleano')
})

test('CA32 store: fetchMcpChatgpt hace GET /api/mcp/conexion/chatgpt (sin toast ni cancelación) y deja la ficha', async () => {
	const pedidos = []
	const { contexto: ctx } = contexto_con({
		get(url, opciones) {
			pedidos.push({ url: url, opciones: opciones })
			return Promise.resolve({ data: FICHA_CONECTADA })
		},
	})

	const resultado = await ctx.dispatch('fetchMcpChatgpt')

	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].url, '/api/mcp/conexion/chatgpt')
	assert.equal(pedidos[0].opciones.skip_global_error_event, true)
	assert.equal(pedidos[0].opciones.skip_navigation_cancel, true)
	assert.deepEqual(ctx.state.mcp_chatgpt, FICHA_CONECTADA)
	assert.equal(ctx.state.mcp_chatgpt_no_disponible, false)
	assert.deepEqual(resultado, FICHA_CONECTADA)
})

test('CA32 store: un 404 o un 405 (API viejo) marca no disponible, deja la ficha en null y RESUELVE null', async () => {
	for (const status of [404, 405]) {
		const { contexto: ctx } = contexto_con({
			get() { return Promise.reject({ response: { status: status } }) },
		})
		// Una ficha de antes: el 404 la borra.
		ctx.commit('setMcpChatgpt', FICHA_CONECTADA)

		const resultado = await ctx.dispatch('fetchMcpChatgpt')

		assert.equal(resultado, null, 'status ' + status + ': resuelve null')
		assert.equal(ctx.state.mcp_chatgpt_no_disponible, true, 'status ' + status)
		assert.equal(ctx.state.mcp_chatgpt, null, 'status ' + status)
	}
})

test('CA32 store: un 500 RECHAZA y no marca no disponible', async () => {
	const error = { response: { status: 500 } }
	const { contexto: ctx } = contexto_con({
		get() { return Promise.reject(error) },
	})

	await assert.rejects(ctx.dispatch('fetchMcpChatgpt'), (cae) => cae === error)

	assert.equal(ctx.state.mcp_chatgpt_no_disponible, false)
})

test('CA32 store: cambiarPermisoImportarExcelChatgpt hace PUT con el booleano real y guarda la respuesta', async () => {
	const pedidos = []
	const { contexto: ctx } = contexto_con({
		put(url, datos, opciones) {
			pedidos.push({ url: url, datos: datos, opciones: opciones })
			return Promise.resolve({ data: Object.assign({}, FICHA_CONECTADA, { puede_importar_excel: datos.puede_importar_excel }) })
		},
	})
	ctx.commit('setMcpChatgpt', Object.assign({}, FICHA_CONECTADA))

	await ctx.dispatch('cambiarPermisoImportarExcelChatgpt', true)
	await ctx.dispatch('cambiarPermisoImportarExcelChatgpt', 0)

	assert.equal(pedidos.length, 2)
	assert.equal(pedidos[0].url, '/api/mcp/conexion/chatgpt/permisos')
	assert.deepEqual(pedidos[0].datos, { puede_importar_excel: true })
	assert.strictEqual(pedidos[0].datos.puede_importar_excel, true, 'booleano, no texto')
	assert.strictEqual(pedidos[1].datos.puede_importar_excel, false, 'un 0 de la pantalla viaja como false')
	assert.equal(pedidos[0].opciones.skip_global_error_event, true)
	assert.equal(pedidos[0].opciones.skip_navigation_cancel, true)
	assert.equal(ctx.state.mcp_chatgpt.puede_importar_excel, false)
	assert.equal(ctx.state.mcp_chatgpt.conectada, true)
})

test('CA32 store: si el PUT falla rechaza y la ficha anterior queda como estaba', async () => {
	const error = new Error('Request failed with status code 409')
	const { contexto: ctx } = contexto_con({
		put() { return Promise.reject(error) },
	})
	ctx.commit('setMcpChatgpt', Object.assign({}, FICHA_CONECTADA))
	const antes = JSON.stringify(ctx.state.mcp_chatgpt)

	await assert.rejects(ctx.dispatch('cambiarPermisoImportarExcelChatgpt', true), error)

	assert.equal(JSON.stringify(ctx.state.mcp_chatgpt), antes, 'un error no puede tocar la ficha')
})

test('CA32 store: desconectarMcpChatgpt hace DELETE y la ficha queda conectada:false', async () => {
	const pedidos = []
	const { contexto: ctx } = contexto_con({
		delete(url, opciones) {
			pedidos.push({ url: url, opciones: opciones })
			return Promise.resolve({ data: Object.assign({}, FICHA_SIN_CONECTAR) })
		},
	})
	ctx.commit('setMcpChatgpt', Object.assign({}, FICHA_CONECTADA, { puede_importar_excel: true }))

	await ctx.dispatch('desconectarMcpChatgpt')

	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].url, '/api/mcp/conexion/chatgpt')
	assert.equal(pedidos[0].opciones.skip_global_error_event, true)
	assert.equal(pedidos[0].opciones.skip_navigation_cancel, true)
	assert.equal(ctx.state.mcp_chatgpt.conectada, false)
	assert.equal(ctx.state.mcp_chatgpt.puede_importar_excel, false)
})

// ── CA33: ChatgptConnection.vue ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Dibuja ChatgptConnection en un estado del store y devuelve { instancia, raiz }.
 *
 * @param {object} estado Lo que hay en state.ai_chat (mcp_chatgpt, mcp_chatgpt_no_disponible).
 * @param {function} [preparar] Se llama con la instancia antes de dibujar (para fijar `confirmando`).
 * @returns {object}
 */
function dibujar_chatgpt(estado, preparar) {
	const ChatgptConnection = cargar_aislado(CARPETA + 'ChatgptConnection.vue')
	const instancia = instanciar(ChatgptConnection, Object.assign({ mcp_chatgpt: null, mcp_chatgpt_no_disponible: false }, estado))
	if (preparar) {
		preparar(instancia)
	}
	return { instancia: instancia, raiz: instancia._render() }
}

/**
 * La cantidad de botones (b-button / button / btn-loader) de un árbol.
 *
 * @param {object} raiz
 * @returns {number}
 */
function botones_de(raiz) {
	let cantidad = 0
	recorrer(raiz, function (nodo) {
		if (nodo.tag && (/button$/i.test(nodo.tag) || /btn-loader/i.test(nodo.tag))) {
			cantidad++
		}
	})
	return cantidad
}

test('CA33: el componente ChatgptConnection existe en la carpeta de configuración', () => {
	assert.ok(fs.existsSync(path.join(SRC, CARPETA + 'ChatgptConnection.vue')), 'falta ' + CARPETA + 'ChatgptConnection.vue')
})

test('CA33: API vieja (no disponible) → «Disponible próximamente», sin botones', () => {
	const { raiz } = dibujar_chatgpt({ mcp_chatgpt_no_disponible: true })

	assert.ok(testids_de(raiz).indexOf('config-asistente-chatgpt-proximamente') !== -1, 'falta el testid de «próximamente»')
	assert.match(texto_de(raiz), /Disponible próximamente/)
	assert.equal(botones_de(raiz), 0, 'en «próximamente» no hay botones')
	assert.equal(testids_de(raiz).indexOf('config-asistente-chatgpt-desconectar'), -1)
	assert.equal(testids_de(raiz).indexOf('config-asistente-chatgpt-url'), -1)
})

test('CA33: el computed `estado` distingue los cuatro estados excluyentes', () => {
	const ChatgptConnection = cargar_aislado(CARPETA + 'ChatgptConnection.vue')
	const estado_de = function (estado_ai_chat) {
		return instanciar(ChatgptConnection, Object.assign({ mcp_chatgpt: null, mcp_chatgpt_no_disponible: false }, estado_ai_chat)).estado
	}

	assert.equal(estado_de({ mcp_chatgpt_no_disponible: true }), 'no_disponible')
	assert.equal(estado_de({ mcp_chatgpt: null }), 'cargando', 'sin ficha todavía y sin API viejo: cargando')
	assert.equal(estado_de({ mcp_chatgpt: FICHA_SIN_CONECTAR }), 'sin_conectar')
	assert.equal(estado_de({ mcp_chatgpt: FICHA_CONECTADA }), 'conectada')
	// «No disponible» gana sobre una ficha vieja que haya quedado en el store.
	assert.equal(estado_de({ mcp_chatgpt: FICHA_CONECTADA, mcp_chatgpt_no_disponible: true }), 'no_disponible')
})

test('CA33: sin conectar → URL, Copiar, seis pasos con chatgpt.com / servidor MCP personalizado / OAuth, estado «Sin conectar», sin Desconectar', () => {
	const { raiz } = dibujar_chatgpt({ mcp_chatgpt: FICHA_SIN_CONECTAR })
	const ids = testids_de(raiz)

	;['config-asistente-chatgpt-url', 'config-asistente-chatgpt-copiar-url', 'config-asistente-chatgpt-pasos', 'config-asistente-chatgpt-estado'].forEach(function (id) {
		assert.ok(ids.indexOf(id) !== -1, 'falta data-testid ' + id + ' (hay: ' + ids.join(', ') + ')')
	})
	assert.equal(ids.indexOf('config-asistente-chatgpt-desconectar'), -1, 'sin conexión no hay Desconectar')
	assert.equal(ids.indexOf('config-asistente-chatgpt-proximamente'), -1, 'con la función disponible ya no dice «próximamente»')

	// La URL del servidor viaja en un campo de sólo lectura con la dirección exacta del API.
	const url = nodo_con_testid(raiz, 'config-asistente-chatgpt-url')
	const valor = (url.data.domProps && url.data.domProps.value) || (url.data.attrs && url.data.attrs.value) || (url.componentOptions && url.componentOptions.propsData && url.componentOptions.propsData.value)
	assert.equal(valor, 'https://api.test/api/mcp')

	// Los pasos: lista ordenada con cinco ítems que nombran lo que el comerciante va a ver en ChatGPT.
	const pasos = nodo_con_testid(raiz, 'config-asistente-chatgpt-pasos')
	assert.equal(pasos.tag, 'ol', 'los pasos son una lista ordenada')
	const items = []
	recorrer(pasos, function (nodo) {
		if (nodo.tag === 'li') {
			items.push(nodo)
		}
	})
	assert.equal(items.length, 6, 'son seis pasos')
	const texto_pasos = texto_de(pasos)
	assert.match(texto_pasos, /chatgpt\.com/)
	assert.match(texto_pasos, /Agregar servidor MCP personalizado/)
	assert.match(texto_pasos, /OAuth/)
	assert.match(texto_pasos, /Create as a plugin/)
	assert.match(texto_pasos, /@/)

	assert.match(texto_de(nodo_con_testid(raiz, 'config-asistente-chatgpt-estado')), /Sin conectar/)
	assert.doesNotMatch(texto_de(raiz), /Invalid date/)
})

test('CA33: conectada → «Conectado desde 14/12/2026», switch de Excel y Desconectar; nunca «Invalid date»', () => {
	const { raiz } = dibujar_chatgpt({ mcp_chatgpt: FICHA_CONECTADA })
	const ids = testids_de(raiz)

	;['config-asistente-chatgpt-estado', 'config-asistente-chatgpt-permiso-importar', 'config-asistente-chatgpt-desconectar'].forEach(function (id) {
		assert.ok(ids.indexOf(id) !== -1, 'falta data-testid ' + id + ' (hay: ' + ids.join(', ') + ')')
	})
	assert.equal(ids.indexOf('config-asistente-chatgpt-confirmar-desconectar'), -1, 'la confirmación no está hasta que se toca Desconectar')

	const estado = texto_de(nodo_con_testid(raiz, 'config-asistente-chatgpt-estado'))
	assert.match(estado, /Conectado desde 14\/12\/2026/)
	assert.match(estado, /último uso 14\/12\/2026/)
	assert.doesNotMatch(texto_de(raiz), /Invalid date/)

	// Conectada pero sin ningún uso ni fecha: no revienta ni muestra «Invalid date».
	const sin_fechas = dibujar_chatgpt({ mcp_chatgpt: Object.assign({}, FICHA_CONECTADA, { conectada_at: null, ultimo_uso_at: null }) }).raiz
	assert.doesNotMatch(texto_de(sin_fechas), /Invalid date/)
	assert.match(texto_de(nodo_con_testid(sin_fechas, 'config-asistente-chatgpt-estado')), /todavía sin uso/)
})

test('CA33: con confirmando=true aparecen «Sí, desconectar» y «Cancelar» (segundo clic inline, no un modal)', () => {
	const { raiz } = dibujar_chatgpt({ mcp_chatgpt: FICHA_CONECTADA }, function (instancia) {
		instancia.confirmando = true
	})
	const ids = testids_de(raiz)

	assert.ok(ids.indexOf('config-asistente-chatgpt-confirmar-desconectar') !== -1, 'falta el botón de confirmar')
	assert.ok(ids.indexOf('config-asistente-chatgpt-cancelar-desconectar') !== -1, 'falta el botón de cancelar')
	assert.match(texto_de(raiz), /¿Desconectar ChatGPT\? Va a tener que autorizar de nuevo\./)
})

test('CA33: «Copiar» emite `copiar` con la URL del servidor', () => {
	const { instancia, raiz } = dibujar_chatgpt({ mcp_chatgpt: FICHA_SIN_CONECTAR })
	const emitidos = []
	instancia.$on('copiar', function (valor) { emitidos.push(valor) })

	const boton = nodo_con_testid(raiz, 'config-asistente-chatgpt-copiar-url')
	const escuchas = (boton.data && boton.data.on) || (boton.componentOptions && boton.componentOptions.listeners) || (boton.data && boton.data.nativeOn) || {}
	let manejador = escuchas.click || escuchas.clicked
	assert.ok(manejador, 'el botón Copiar tiene que tener un manejador de clic')
	if (Array.isArray(manejador)) {
		manejador = manejador[0]
	}
	manejador({})

	assert.deepEqual(emitidos, ['https://api.test/api/mcp'])
})

// ── CA34: Connections.vue e Index.vue ────────────────────────────────────────────────────────────────────────────────────

test('CA34: Connections registra y monta <chatgpt-connection> y ya no trae la tarjeta inline', () => {
	const Connections = cargar_aislado(CARPETA + 'Connections.vue')
	const registrados = Object.keys(Connections.components || {})
	assert.ok(
		registrados.indexOf('ChatgptConnection') !== -1 || registrados.indexOf('chatgpt-connection') !== -1,
		'Connections tiene que registrar ChatgptConnection (hay: ' + registrados.join(', ') + ')'
	)

	const fuente = leer_fuente(CARPETA + 'Connections.vue')
	assert.match(fuente, /<chatgpt-connection[^>]*@copiar="copiar"/, 'monta <chatgpt-connection @copiar="copiar"> y reusa el copiar() del padre')
	assert.doesNotMatch(fuente, /data-testid="config-asistente-chatgpt-proximamente"/, 'la tarjeta «próximamente» ya no está inline en Connections')
	assert.doesNotMatch(fuente, /ChatGPT pide otro tipo de conexión/, 'el texto viejo de la tarjeta informativa se fue')
})

test('CA34: Connections conserva la tarjeta de Claude con todos sus testids', () => {
	const fuente = leer_fuente(CARPETA + 'Connections.vue')
	;[
		'config-agente-conexion-mcp', 'config-agente-mcp-no-disponible', 'config-agente-mcp-generar', 'config-agente-mcp-conectada',
		'config-agente-mcp-url', 'config-agente-mcp-copiar-url', 'config-agente-mcp-permiso-importar', 'config-agente-mcp-revocar',
		'config-agente-mcp-confirmar-revocar', 'config-agente-mcp-clave', 'config-agente-mcp-copiar-clave', 'config-agente-mcp-ocultar-clave',
	].forEach(function (id) {
		assert.ok(fuente.indexOf(id) !== -1, 'la tarjeta de Claude perdió el testid ' + id)
	})
})

test('CA34: Index describe la sección Conexiones como «Conectá tu asistente a Claude o ChatGPT.»', () => {
	const Index = cargar_aislado(CARPETA + 'Index.vue')
	const contexto = { $store: { state: { auth: { user: { es_sesion_soporte: false } } } } }
	contexto.puede_configurar_mcp = Index.computed.puede_configurar_mcp.call(contexto)
	const conexiones = Index.computed.secciones.call(contexto).filter(function (s) { return s.key === 'conexiones' })[0]

	assert.ok(conexiones, 'la sección Conexiones existe')
	assert.equal(conexiones.descripcion, 'Conectá tu asistente a Claude o ChatGPT.')
	assert.doesNotMatch(leer_fuente(CARPETA + 'Index.vue'), /ChatGPT, próximamente/, 'el comentario de arriba del archivo también se actualiza')
})
