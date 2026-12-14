// Misión producto-sin-anthropic, CA4 (a): guardia de regresión de la SPA de empresa.
//
// Ninguna ruta ejecutable de `src/` puede llamar a la API de Anthropic ni ofrecer a Claude como proveedor
// elegible. Se escanea el código SIN comentarios y se falla ante los patrones prohibidos que no estén en
// la lista blanca, que es explícita y mínima (ruta + patrón + motivo). Además se afirma el comportamiento
// de los dos componentes que tocan el tema: el footer (etiqueta del consumo) y el modal del agente (el
// PUT no manda proveedor).
//
// Ejecutar con: node --test tests/guardia-sin-anthropic.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const raiz = path.resolve(__dirname, '..')
const src = path.join(raiz, 'src')

// Patrones prohibidos en código ejecutable (nombre legible -> expresión).
const PATRONES_PROHIBIDOS = {
	'api.anthropic.com': /api\.anthropic\.com/,
	'anthropic-version': /anthropic-version/,
	'anthropic-beta': /anthropic-beta/,
	"'x-api-key' (header)": /['"]x-api-key['"]/,
	'services.anthropic': /services\.anthropic/,
	'ANTHROPIC_(API_KEY|MODEL|BASE_URL)': /ANTHROPIC_(API_KEY|MODEL|BASE_URL)/,
	'id claude-* (haiku|sonnet|opus|instant|N)': /claude-(haiku|sonnet|opus|instant|\d)/,
	'opción elegible claude_(haiku|sonnet|opus)': /claude_(haiku|sonnet|opus)/,
	"proveedor === 'anthropic' como elegible": /proveedor\s*===?\s*['"]anthropic['"]/,
	"valor 'anthropic' (proveedor elegible)": /['"]anthropic['"]/,
	'@anthropic-ai': /@anthropic-ai/,
	'web_search_20250305': /web_search_20250305/,
	'bloque MCP anthropic_api': /anthropic_api/,
	"etiqueta 'Claude' por proveedor": /\?\s*['"]DeepSeek['"]\s*:\s*['"]Claude['"]/,
}

// LISTA BLANCA explícita y mínima: cada entrada se prueba abajo y no puede quedar muerta.
const LISTA_BLANCA = [
	{
		ruta: 'src/components/asistente-ia/config/Connections.vue',
		patron: 'bloque MCP anthropic_api',
		motivo: 'Ejemplo de conexión MCP «API de Anthropic»: es ENTRADA (el Claude del cliente nos llama), no un egreso nuestro.',
	},
	{
		ruta: 'src/components/asistente-ia/PanelFooter.vue',
		patron: "etiqueta 'Claude' por proveedor",
		motivo: 'Etiqueta de LECTURA del consumo histórico: las filas viejas de ai_token_usages siguen diciendo proveedor anthropic.',
	},
]

/**
 * Saca los comentarios de un fuente JS/Vue/Sass respetando los strings (para no confundir `https://` con
 * un comentario de línea).
 *
 * @param {string} fuente Contenido del archivo.
 * @returns {string} Código sin comentarios de bloque, de línea ni de HTML.
 */
function sin_comentarios(fuente) {
	const re = /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?<![:\w])\/\/[^\n]*/g
	return fuente.replace(re, function (_todo, cadena) {
		return cadena || ''
	})
}

/**
 * Lista recursivamente los archivos ejecutables (.vue, .js) de una carpeta.
 *
 * @param {string} carpeta Carpeta absoluta.
 * @returns {string[]} Rutas absolutas.
 */
function archivos_de(carpeta) {
	let encontrados = []
	fs.readdirSync(carpeta).forEach(function (nombre) {
		const ruta = path.join(carpeta, nombre)
		if (fs.statSync(ruta).isDirectory()) {
			encontrados = encontrados.concat(archivos_de(ruta))
		} else if (/\.(vue|js)$/.test(nombre)) {
			encontrados.push(ruta)
		}
	})
	return encontrados
}

/**
 * Escanea `src/` y devuelve las coincidencias prohibidas (ruta + patrón), antes de la lista blanca.
 *
 * @returns {Array<{ruta: string, patron: string}>}
 */
function coincidencias() {
	const halladas = []
	archivos_de(src).forEach(function (archivo) {
		const codigo = sin_comentarios(fs.readFileSync(archivo, 'utf8'))
		const ruta = path.relative(raiz, archivo).split(path.sep).join('/')
		Object.keys(PATRONES_PROHIBIDOS).forEach(function (nombre) {
			if (PATRONES_PROHIBIDOS[nombre].test(codigo)) {
				halladas.push({ ruta: ruta, patron: nombre })
			}
		})
	})
	return halladas
}

/**
 * ¿La coincidencia está en la lista blanca?
 *
 * @param {{ruta: string, patron: string}} hallazgo
 * @returns {boolean}
 */
function permitida(hallazgo) {
	return LISTA_BLANCA.some(function (entrada) {
		return entrada.ruta === hallazgo.ruta && entrada.patron === hallazgo.patron
	})
}

test('CA4a: src/ no llama ni ofrece Anthropic en código ejecutable (fuera de la lista blanca)', () => {
	const prohibidas = coincidencias().filter(function (h) {
		return !permitida(h)
	})
	assert.deepEqual(prohibidas, [], 'Anthropic en código ejecutable: ' + JSON.stringify(prohibidas))
})

test('CA4a: la lista blanca es mínima: cada entrada sigue coincidiendo y tiene motivo', () => {
	const halladas = coincidencias()
	LISTA_BLANCA.forEach(function (entrada) {
		assert.ok(entrada.motivo.length > 20, 'motivo escrito para ' + entrada.ruta)
		const sigue = halladas.some(function (h) {
			return h.ruta === entrada.ruta && h.patron === entrada.patron
		})
		assert.ok(sigue, 'entrada muerta en la lista blanca: ' + entrada.ruta + ' / ' + entrada.patron)
	})
	assert.ok(LISTA_BLANCA.length <= 2, 'la lista blanca no crece sin discusión')
})

test('CA4a (autoprueba): el escáner ve el código, no los comentarios, y respeta las URL con //', () => {
	assert.equal(PATRONES_PROHIBIDOS['api.anthropic.com'].test(sin_comentarios("axios.post('https://api.anthropic.com/v1')")), true)
	assert.equal(PATRONES_PROHIBIDOS['api.anthropic.com'].test(sin_comentarios('// api.anthropic.com\nlet a = 1')), false)
	assert.equal(PATRONES_PROHIBIDOS['ANTHROPIC_(API_KEY|MODEL|BASE_URL)'].test(sin_comentarios('<!-- ANTHROPIC_API_KEY -->')), false)
	assert.equal(PATRONES_PROHIBIDOS["valor 'anthropic' (proveedor elegible)"].test(sin_comentarios("this.proveedor = 'anthropic'")), true)
	assert.equal(PATRONES_PROHIBIDOS["proveedor === 'anthropic' como elegible"].test("if (o.proveedor === 'anthropic') {}"), true)
	assert.equal(PATRONES_PROHIBIDOS['id claude-* (haiku|sonnet|opus|instant|N)'].test("modelo: 'claude-sonnet-4-5'"), true)
})

test('CA4a: el escáner recorre los archivos que importan (no pasa en vacío)', () => {
	const rutas = archivos_de(src).map(function (a) {
		return path.relative(raiz, a).split(path.sep).join('/')
	})
	assert.ok(rutas.includes('src/components/asistente-ia/PanelFooter.vue'))
	assert.ok(rutas.includes('src/components/asistente-ia/config/Connections.vue'))
	assert.ok(rutas.includes('src/components/asistente-ia/config/WorkSettings.vue'))
	assert.ok(rutas.includes('src/store/ai_chat.js'))
	assert.ok(rutas.length > 500)
})

// ── Comportamiento de los componentes ─────────────────────────────────────────────────────────────

const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.silent = true

test('CA4a: el footer nombra DeepSeek y deja «Claude» sólo como etiqueta del consumo histórico', () => {
	const PanelFooter = cargar('components/asistente-ia/PanelFooter.vue').default
	const con_consumo = function (consumo) {
		const computed = Object.assign({}, PanelFooter.computed, { consumo: () => consumo })
		return new Vue(Object.assign({}, PanelFooter, { computed }))
	}
	assert.equal(con_consumo({ proveedor: 'deepseek' }).nombre_proveedor, 'DeepSeek')
	// Fila vieja: el consumo histórico de Claude se sigue leyendo como tal.
	assert.equal(con_consumo({ proveedor: 'anthropic' }).nombre_proveedor, 'Claude')
	// Backend sin la clave: sin nombre.
	assert.equal(con_consumo({}).nombre_proveedor, '')
})

test('CA4a: el modal del agente guarda sólo confianza y pensamiento: nunca manda `proveedor`', () => {
	const ConfiguracionAgente = cargar('components/asistente-ia/config/WorkSettings.vue', { moment: () => ({}) }).default
	const enviados = []
	const contexto = {
		confianza: 'resuelto',
		pensamiento: 'profundo',
		alta_bebidas: false,
		config_store: null,
		guardando: false,
		cerrar() {},
		$toast: { success() {}, error() {} },
		$store: {
			dispatch(accion, datos) {
				enviados.push({ accion, datos })
				return Promise.resolve()
			},
		},
	}
	ConfiguracionAgente.methods.guardar.call(contexto)
	const guardado = enviados.filter(function (e) {
		return e.accion === 'ai_chat/guardarAsistenteConfig'
	})
	assert.equal(guardado.length, 1)
	assert.deepEqual(guardado[0].datos, { confianza: 'resuelto', pensamiento: 'profundo' })
	assert.equal(Object.prototype.hasOwnProperty.call(guardado[0].datos, 'proveedor'), false)
})
