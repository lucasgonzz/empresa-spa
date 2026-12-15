// Misión config-asistente-consumo-plan (CA12–CA17): el modal «Configurá tu asistente» pasa a tener el diseño
// del modal de configuración del agente de WhatsApp (nav vertical a la izquierda, contenido a la derecha) y
// suma las secciones de consumo del plan en dólares. Vive en src/components/asistente-ia/config/.
//
//   CA12  Index.vue: mismo id desde los dos accesos, 7 secciones en orden (6 en sesión de soporte), marca
//         «Tu asistente / Personal», header con label y descripción, al abrir vuelve a «Cómo trabaja».
//   CA13  WorkSettings.vue: guardar conserva el comportamiento (confianza + pensamiento, nunca `proveedor`).
//   CA14  Connections.vue: el bloque MCP mantiene sus testids y estados; ChatGPT es el componente ChatgptConnection
//         (mision mcp-chatgpt-oauth: ya no es una tarjeta «sin botón» dentro de Connections).
//   CA15  usage_format.js: formateo puro (dólares, tokens, período, barra).
//   CA16  Store ai_chat: acción fetchConsumoDetalle (GET /api/mi-consumo-ia/detalle).
//   CA17  PlanUsage.vue: el texto «Gastaste US$ X de US$ Y de tu plan …» según el detalle.
//
// Mismo patrón que tests/mcp-permiso-importar-excel.test.cjs (store real con axios de mentira) y
// tests/guardia-sin-anthropic.test.cjs (componentes cargados con tests/helpers/cargar_modulo_esm.cjs).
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
// Carpeta del modal nuevo, relativa a src/.
const CARPETA = 'components/asistente-ia/config/'

/**
 * Lee el texto de un archivo de src/ (para afirmar cosas del template o de los estilos).
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {string}
 */
function leer_fuente(ruta) {
	return fs.readFileSync(path.join(SRC, ruta), 'utf8')
}

/**
 * Carga un .vue AISLADO de sus hijos: el helper cargar() resuelve los imports reales de forma transitiva y
 * explotaría con los de los sub-componentes (moment, BtnLoader, etc.). Acá el componente se compila igual
 * (script + template) pero cada import que no sea `vue`, `vuex`, `moment` o el formateo puro
 * (usage_format) se reemplaza por un componente de mentira. Así cada test prueba SOLO el archivo que nombra.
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
		if (/usage_format(\.js)?$/.test(nombre)) {
			return cargar(CARPETA + 'usage_format.js')
		}
		// Cualquier otro import (sub-componentes, common-vue, runtime_config…): de mentira.
		return { __esModule: true, default: { name: 'componente-simulado' } }
	})
	// Los componentes registrados como asíncronos (`() => import(...)`) se cambian por uno de mentira:
	// sin DOM ni webpack no se resuelven, y Vue los dibujaría vacíos (perdiendo sus atributos).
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
 * Instancia un componente SIN montarlo en el DOM (no hay DOM en node): corre data/computed/watch y deja
 * `$store`, `$toast` y `$bvModal` inyectados, como lo haría la app. Sirve para leer computed y para
 * pedirle el árbol de vnodes con render().
 *
 * @param {object} definicion Export default del componente.
 * @param {object} estado_ai_chat Lo que hay en state.ai_chat.
 * @param {object} [usuario] state.auth.user.
 * @returns {object} La instancia de Vue.
 */
function instanciar(definicion, estado_ai_chat, usuario) {
	const store = {
		state: { ai_chat: estado_ai_chat, auth: { user: usuario || { es_sesion_soporte: false } } },
		dispatch() { return Promise.resolve() },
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
	return texto.replace(/[\s ]+/g, ' ').trim()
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

// El detalle del mes de referencia del plan (CA1): US$ 3,66 de US$ 10,00 del plan Inicial, diciembre 2026.
const DETALLE_DICIEMBRE = {
	periodo: '2026-12',
	es_mes_actual: true,
	periodos_disponibles: ['2026-12', '2026-11', '2026-10', '2026-09', '2026-08', '2026-07'],
	costos_disponibles: true,
	plan: { nombre: 'Inicial', saldo_usd: 10, gastado_usd: 3.66, restante_usd: 6.34, porcentaje: 36, supero: false },
	rubros: [
		{ clave: 'asistente_personal', nombre: 'Asistente personal', costo_usd: 2.2 },
		{ clave: 'agente_whatsapp', nombre: 'Agente de WhatsApp', costo_usd: 1.1 },
		{ clave: 'embeddings', nombre: 'Embeddings', costo_usd: 0.11 },
		{ clave: 'busquedas', nombre: 'Búsquedas', costo_usd: 0.15 },
		{ clave: 'imagenes', nombre: 'Imágenes', costo_usd: 0.1 },
	],
}

// ── CA12 ─────────────────────────────────────────────────────────────────────────────────────────

test('CA12: el modal nuevo abre por el mismo id, con 7 secciones en orden (6 en soporte) y vuelve a «Cómo trabaja»', function () {
	// El archivo de la carpeta nueva tiene que existir y el modal viejo tiene que haberse ido.
	assert.ok(fs.existsSync(path.join(SRC, CARPETA + 'Index.vue')), 'falta ' + CARPETA + 'Index.vue')
	assert.equal(fs.existsSync(path.join(SRC, 'components/asistente-ia/ConfiguracionAgente.vue')), false, 'ConfiguracionAgente.vue se borra')

	const fuente = leer_fuente(CARPETA + 'Index.vue')
	// Mismo id, mismo shell que el de WhatsApp (sin header propio de BootstrapVue, tamaño xl).
	assert.match(fuente, /id="configuracion-agente"/)
	assert.match(fuente, /hide-header/)
	assert.match(fuente, /hide-footer/)
	assert.match(fuente, /size="xl"/)
	// Marca arriba y header con la etiqueta de la configuración.
	assert.match(fuente, /Tu asistente/)
	assert.match(fuente, /Personal/)
	assert.match(fuente, /CONFIGURACIÓN DEL ASISTENTE/)
	// El z-index que gana contra el panel del chat se conserva.
	assert.match(fuente, /#configuracion-agente___BV_modal_outer_/)
	assert.match(fuente, /1066/)

	// Los dos accesos abren por el mismo id y el anfitrión monta el modal nuevo.
	assert.match(leer_fuente('components/asistente-ia/ConversationList.vue'), /\$bvModal\.show\('configuracion-agente'\)/)
	assert.match(leer_fuente('components/ia/Index.vue'), /\$bvModal\.show\('configuracion-agente'\)/)
	const anfitrion = leer_fuente('components/asistente-ia/Anfitrion.vue')
	assert.match(anfitrion, /asistente-ia\/config\/Index/)
	assert.doesNotMatch(anfitrion, /ConfiguracionAgente/)

	const Index = cargar_aislado(CARPETA + 'Index.vue')
	const ORDEN = ['Cómo trabaja', 'Conexiones', 'Uso del plan', 'Tokens de agentes', 'Búsquedas (Serper)', 'Imágenes generadas', 'Embeddings']
	const secciones_de = function (es_sesion_soporte) {
		const usuario = { es_sesion_soporte: es_sesion_soporte }
		const contexto = { $store: { state: { auth: { user: usuario } } } }
		contexto.puede_configurar_mcp = Index.computed.puede_configurar_mcp.call(contexto)
		return Index.computed.secciones.call(contexto)
	}
	const normal = secciones_de(false)
	assert.deepEqual(normal.map(function (s) { return s.label }), ORDEN)
	assert.equal(normal[0].key, 'como_trabaja')
	normal.forEach(function (seccion) {
		assert.ok(seccion.icon, 'la sección ' + seccion.label + ' necesita ícono')
		assert.ok(seccion.descripcion, 'la sección ' + seccion.label + ' necesita descripción para el header')
	})
	// Sesión de soporte: sin Conexiones (la clave MCP no se maneja desde ahí).
	assert.deepEqual(secciones_de(true).map(function (s) { return s.label }), ORDEN.filter(function (l) { return l !== 'Conexiones' }))

	// Al abrir: vuelve a «Cómo trabaja» y limpia el detalle del período anterior.
	const comitidos = []
	const contexto_abrir = { tab: 'embeddings', $store: { commit(nombre, valor) { comitidos.push([nombre, valor]) }, dispatch() { return Promise.resolve() } } }
	Index.methods.al_abrir.call(contexto_abrir)
	assert.equal(contexto_abrir.tab, 'como_trabaja')
	assert.deepEqual(comitidos.filter(function (c) { return c[0] === 'ai_chat/setConsumoDetalle' }), [['ai_chat/setConsumoDetalle', null]])
})

// ── CA13 ─────────────────────────────────────────────────────────────────────────────────────────

test('CA13: «Cómo trabaja» guarda confianza y pensamiento (nunca `proveedor`), avisa y refresca el consumo', async function () {
	const WorkSettings = cargar_aislado(CARPETA + 'WorkSettings.vue')
	const armar_contexto = function (config_store, alta_bebidas) {
		const despachos = []
		const avisos = []
		const cierres = []
		return {
			despachos: despachos,
			avisos: avisos,
			cierres: cierres,
			confianza: 'resuelto',
			pensamiento: 'profundo',
			alta_bebidas: alta_bebidas,
			config_store: config_store,
			guardando: false,
			cerrar() { cierres.push('cerrar') },
			$bvModal: { hide(id) { cierres.push(id) } },
			$toast: { success(texto) { avisos.push(texto) }, error(texto) { avisos.push('ERROR ' + texto) } },
			$store: { dispatch(accion, datos) { despachos.push({ accion: accion, datos: datos }); return Promise.resolve() } },
		}
	}

	// Sin la función de alta de bebidas: sólo confianza y pensamiento.
	const sin_alta = armar_contexto(null, false)
	WorkSettings.methods.guardar.call(sin_alta)
	await new Promise(function (resolver) { setTimeout(resolver, 0) })
	const guardados = sin_alta.despachos.filter(function (d) { return d.accion === 'ai_chat/guardarAsistenteConfig' })
	assert.equal(guardados.length, 1)
	assert.deepEqual(guardados[0].datos, { confianza: 'resuelto', pensamiento: 'profundo' })
	assert.equal(Object.prototype.hasOwnProperty.call(guardados[0].datos, 'proveedor'), false)
	assert.deepEqual(sin_alta.avisos, ['Listo, tu asistente quedó configurado'])
	assert.equal(sin_alta.despachos.filter(function (d) { return d.accion === 'ai_chat/fetchMiConsumo' }).length, 1)
	assert.ok(sin_alta.cierres.length >= 1, 'después de guardar se cierra el modal')

	// Con la función disponible, alta_bebidas viaja.
	const con_alta = armar_contexto({ alta_bebidas_disponible: true }, true)
	WorkSettings.methods.guardar.call(con_alta)
	const con_alta_guardado = con_alta.despachos.filter(function (d) { return d.accion === 'ai_chat/guardarAsistenteConfig' })
	assert.deepEqual(con_alta_guardado[0].datos, { confianza: 'resuelto', pensamiento: 'profundo', alta_bebidas: true })
})

// ── CA14 ─────────────────────────────────────────────────────────────────────────────────────────

test('CA14: «Conexiones» conserva el bloque MCP (testids y estados) y monta la tarjeta de ChatGPT como componente propio', function () {
	const Connections = cargar_aislado(CARPETA + 'Connections.vue')
	const ficha = { activa: true, nombre: 'mcp', creada_at: '2026-12-10T10:00:00-03:00', ultimo_uso_at: null, url: 'https://api.test/api/mcp', puede_importar_excel: false }
	const inactiva = Object.assign({}, ficha, { activa: false })

	// Renderiza el árbol de vnodes de la sección en un estado y devuelve su raíz.
	const dibujar = function (estado_ai_chat, preparar) {
		const instancia = instanciar(Connections, Object.assign({ mcp_conexion: null, mcp_conexion_no_disponible: false }, estado_ai_chat))
		if (preparar) {
			preparar(instancia)
		}
		return instancia._render()
	}
	const exigir = function (raiz, ids, estado) {
		const presentes = testids_de(raiz)
		ids.forEach(function (id) {
			assert.ok(presentes.indexOf(id) !== -1, 'estado «' + estado + '»: falta data-testid ' + id + ' (hay: ' + presentes.join(', ') + ')')
		})
	}

	exigir(dibujar({ mcp_conexion_no_disponible: true }), ['config-agente-mcp-no-disponible'], 'no disponible')
	exigir(dibujar({ mcp_conexion: inactiva }), ['config-agente-mcp-generar'], 'sin conexión')
	const conectada = dibujar({ mcp_conexion: ficha })
	exigir(conectada, ['config-agente-conexion-mcp', 'config-agente-mcp-conectada', 'config-agente-mcp-url', 'config-agente-mcp-copiar-url', 'config-agente-mcp-permiso-importar', 'config-agente-mcp-revocar'], 'conectada')
	exigir(dibujar({ mcp_conexion: ficha }, function (i) { i.mcp_confirmando_revocacion = true }), ['config-agente-mcp-confirmar-revocar'], 'confirmando revocación')
	exigir(
		dibujar({ mcp_conexion: ficha }, function (i) { i.mcp_token = 'clave-de-prueba'; i.mcp_ejemplos = { claude_code: 'claude mcp add x' } }),
		['config-agente-mcp-clave', 'config-agente-mcp-copiar-clave', 'config-agente-mcp-ocultar-clave', 'config-agente-mcp-ejemplo-claude_code'],
		'clave nueva'
	)

	// La tarjeta de ChatGPT ya no es informativa (misión mcp-chatgpt-oauth, 14/12/2026): vive en su propio componente,
	// ChatgptConnection, que Connections registra y monta. El estado «Disponible próximamente» (API viejo, 404) se exige
	// ahora en tests/mcp-chatgpt-oauth.test.cjs sobre ChatgptConnection con `mcp_chatgpt_no_disponible = true`.
	const registrados = Object.keys(Connections.components || {})
	assert.ok(
		registrados.indexOf('ChatgptConnection') !== -1 || registrados.indexOf('chatgpt-connection') !== -1,
		'Connections tiene que registrar ChatgptConnection en components (hay: ' + registrados.join(', ') + ')'
	)
	assert.match(leer_fuente(CARPETA + 'Connections.vue'), /<chatgpt-connection/, 'Connections monta <chatgpt-connection>')

	// El lazy del modal destruye la sección al cerrar: la clave se olvida al destruirse.
	assert.equal(typeof Connections.beforeDestroy, 'function', 'Connections necesita beforeDestroy')
	const contexto = { mcp_token: 'clave', mcp_ejemplos: { claude_code: 'x' }, ejemplo_abierto: 'claude_code', mcp_confirmando_revocacion: true }
	contexto.olvidar_clave = Connections.methods.olvidar_clave
	Connections.beforeDestroy.call(contexto)
	assert.equal(contexto.mcp_token, null)
	assert.equal(contexto.mcp_ejemplos, null)
})

// ── CA15 ─────────────────────────────────────────────────────────────────────────────────────────

test('CA15: el formateo de dólares, tokens, período y barra', function () {
	const formato = cargar(CARPETA + 'usage_format.js')
	assert.equal(formato.formato_usd(3.66), 'US$ 3,66')
	assert.equal(formato.formato_usd(1234.5), 'US$ 1.234,50')
	assert.equal(formato.formato_usd(0.004), 'menos de US$ 0,01')
	assert.equal(formato.formato_usd(0), 'US$ 0,00')
	assert.equal(formato.formato_usd(null), '—')
	assert.equal(formato.formato_tokens(1300000), '1.300.000')
	assert.equal(formato.nombre_del_periodo('2026-11'), 'noviembre de 2026')
	assert.equal(formato.nombre_del_periodo('2026-12'), 'diciembre de 2026')
	assert.equal(formato.ancho_de_barra(36), '36%')
	assert.equal(formato.ancho_de_barra(null), '0%')
	assert.equal(typeof formato.estado_de_imagen, 'function')
})

// ── CA16 ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Arma el store de ai_chat con un axios de mentira y un contexto mínimo de Vuex (como en
 * tests/mcp-permiso-importar-excel.test.cjs).
 *
 * @param {object} axios Implementación falsa de lo que usa el store.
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

test('CA16: fetchConsumoDetalle pide el detalle, lo deja en el store, y distingue 404 (no disponible) de otro error', async function () {
	const pedidos = []
	const { contexto: ctx, store } = contexto_con({
		get(url, opciones) {
			pedidos.push({ url: url, opciones: opciones })
			return Promise.resolve({ data: DETALLE_DICIEMBRE })
		},
	})
	assert.equal(typeof store.actions.fetchConsumoDetalle, 'function', 'el store necesita la acción fetchConsumoDetalle')
	assert.equal(store.state.consumo_detalle, null)

	await ctx.dispatch('fetchConsumoDetalle', { periodo: '2026-11', pagina: 2 })
	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].url, '/api/mi-consumo-ia/detalle')
	assert.deepEqual(pedidos[0].opciones.params, { periodo: '2026-11', pagina: 2 })
	// Sin el toast genérico y sin la cancelación por navegación: el modal vive en el anfitrión global.
	assert.equal(pedidos[0].opciones.skip_global_error_event, true)
	assert.equal(pedidos[0].opciones.skip_navigation_cancel, true)
	assert.deepEqual(ctx.state.consumo_detalle, DETALLE_DICIEMBRE)

	// 404: un API viejo sin la ruta. No es un error para mostrar: se marca y se resuelve.
	const viejo = contexto_con({ get() { return Promise.reject({ response: { status: 404 } }) } })
	await viejo.contexto.dispatch('fetchConsumoDetalle', {})
	assert.equal(viejo.contexto.state.consumo_detalle_no_disponible, true)

	// 500: se marca el error y se rechaza, para que la sección muestre Reintentar.
	const roto = contexto_con({ get() { return Promise.reject({ response: { status: 500, data: {} } }) } })
	await assert.rejects(roto.contexto.dispatch('fetchConsumoDetalle', {}))
	assert.ok(roto.contexto.state.consumo_detalle_error, 'consumo_detalle_error queda marcado')
})

// ── CA17 ─────────────────────────────────────────────────────────────────────────────────────────

test('CA17: «Uso del plan» dice cuánto se gastó del plan, cuánto queda, y los casos sin saldo / superado / mes anterior', function () {
	const PlanUsage = cargar_aislado(CARPETA + 'PlanUsage.vue')
	const texto_con = function (detalle) {
		const instancia = instanciar(PlanUsage, { consumo_detalle: detalle, consumo_detalle_cargando: false, consumo_detalle_error: null, consumo_detalle_no_disponible: false })
		return texto_de(instancia._render())
	}

	const normal = texto_con(DETALLE_DICIEMBRE)
	assert.ok(normal.indexOf('Gastaste US$ 3,66 de US$ 10,00 de tu plan Inicial este mes') !== -1, 'texto actual: ' + normal)
	assert.ok(normal.indexOf('Te quedan US$ 6,34') !== -1, 'texto actual: ' + normal)

	const sin_saldo = texto_con(Object.assign({}, DETALLE_DICIEMBRE, {
		costos_disponibles: false,
		plan: { nombre: 'Inicial', saldo_usd: null, gastado_usd: null, restante_usd: null, porcentaje: null, supero: false },
	}))
	assert.ok(sin_saldo.indexOf('Tu plan no tiene un saldo mensual en dólares. Te mostramos lo que se usó.') !== -1, 'texto actual: ' + sin_saldo)

	const superado = texto_con(Object.assign({}, DETALLE_DICIEMBRE, {
		plan: { nombre: 'Inicial', saldo_usd: 10, gastado_usd: 10.5, restante_usd: 0, porcentaje: 100, supero: true },
	}))
	assert.ok(superado.indexOf('Usaste todo el saldo de este mes. Escribinos si necesitás ampliarlo.') !== -1, 'texto actual: ' + superado)

	const mes_anterior = texto_con(Object.assign({}, DETALLE_DICIEMBRE, {
		periodo: '2026-11',
		es_mes_actual: false,
		plan: { nombre: 'Inicial', saldo_usd: null, gastado_usd: 0.8, restante_usd: null, porcentaje: null, supero: false },
	}))
	assert.ok(mes_anterior.indexOf('En noviembre de 2026 se gastaron US$ 0,80') !== -1, 'texto actual: ' + mes_anterior)
})
