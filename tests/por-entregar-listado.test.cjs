// Misión soporte-t216-m86, tests de aceptación del SPA (PLAN §2.3, §6 CA5..CA11 y §7).
//
// Problema (ticket #216): al entrar a Por Entregar > Ventas, las ventas con fecha de entrega que vienen de un
// pedido web no aparecían hasta pulsar Buscar, porque dos pedidos distintos escribían el mismo
// `state.sale.models` sin orden. El plan deja UN solo camino (el store, `_getModels`), con el rango guardado
// en el store, validación visible y mensajes claros.
//
// Cubre:
//   CA5  URL por módulo de `_getModels` (por_entregar sin rango / con rango; ventas y por_estado sin cambios).
//   CA6  carrera: la última pedida gana y dos pedidos iguales en vuelo hacen un solo GET.
//   CA7  el filtro elegido se conserva y los inputs de RangoFechas leen/escriben el store.
//   CA8  carga inicial == Buscar: RangoFechas no pide por su cuenta.
//   CA9  validación del rango y texto visible.
//   CA10 error de carga visible en `error_por_entregar` sin perder los modelos previos.
//   CA11 texto de los toasts al marcar como terminada.
//
// Estado esperado HOY (rojo): src/utils/rango_por_entregar.js no existe, el store no tiene el rango ni el
// error, RangoFechas.vue pide por su cuenta y el mixin muestra un texto fijo. Cada test carga lo que usa
// dentro de su propio cuerpo para que cada CA aparezca roja por separado y con su motivo.
//
// Tests de NO REGRESIÓN (pueden pasar ya hoy): los marcados "(no-regresión)" en el nombre.
//
// Ejecutar con: node --test tests/por-entregar-listado.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Raíz de src/ del SPA. */
const RAIZ_SRC = path.join(__dirname, '..', 'src')

/** Ruta (relativa a src/) de las funciones puras de la misión (todavía no existe). */
const RUTA_UTIL = 'utils/rango_por_entregar.js'
/** Ruta del store de ventas. */
const RUTA_STORE = 'store/sale/index.js'
/** Ruta de la barra Desde / Hasta / Buscar de Por Entregar > Ventas. */
const RUTA_RANGO = 'components/por-entregar/components/ventas/RangoFechas.vue'
/** Ruta del mixin que marca una venta como terminada. */
const RUTA_MIXIN = 'mixins/sale/marcar_como_terminada.js'

/** Textos visibles que fija el plan (§2.4), idénticos a los de la API. */
const TEXTO_UNA_SOLA_FECHA = 'Completá las dos fechas (Desde y Hasta) o dejá las dos vacías para ver todas las ventas por entregar.'
const TEXTO_DESDE_POSTERIOR = 'La fecha «Desde» no puede ser posterior a «Hasta».'
const TEXTO_DESDE_INVALIDA = 'La fecha «Desde» no es válida.'
const TEXTO_CARGA_GENERICO = 'No se pudo cargar el listado de ventas por entregar. Lo que ves puede estar desactualizado: tocá Buscar para reintentar.'
const TEXTO_TERMINAR_GENERICO = 'No se pudo marcar la venta como terminada. Revisá la conexión y probá de nuevo.'

/**
 * Lee un archivo de src/ como texto.
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {string} Contenido.
 */
function fuente(ruta) {
	return fs.readFileSync(path.join(RAIZ_SRC, ruta), 'utf8')
}

/**
 * Carga el util de la misión y, si todavía no existe, falla con un mensaje que lo dice (rojo esperado:
 * módulo ausente, no error de sintaxis ni de fixture).
 *
 * @returns {object} Los exports de src/utils/rango_por_entregar.js.
 */
function util_o_falla() {
	try {
		return cargar(RUTA_UTIL)
	} catch (error) {
		assert.fail('falta implementar ' + RUTA_UTIL + ' (módulo ausente): ' + error.message)
	}
}

/**
 * Axios falso cuyos GET quedan colgados hasta que el test los resuelve a mano (para forzar el orden de
 * llegada de las respuestas). Cada pedido guarda url, config y sus funciones res / rej.
 *
 * @returns {{pedidos: Array, get: Function}}
 */
function axios_controlable() {
	const pedidos = []
	return {
		pedidos: pedidos,
		get: (url, config) => new Promise((res, rej) => {
			pedidos.push({ url: url, config: config, res: res, rej: rej })
		}),
	}
}

/**
 * Carga el store de ventas con falsos de sus dependencias (mismo molde que
 * tests/ventas-eliminadas-y-devoluciones.test.cjs): fábrica común, axios y submódulos. La fábrica falsa
 * agrega mutations base mínimas (setModels, setLoading...) que el store real hereda del factory.
 *
 * @param {object} axios_falso Axios de mentira ({get}).
 * @returns {object} El store (state, mutations, actions).
 */
function cargar_store(axios_falso) {
	/** Fábrica falsa: devuelve lo que se le pasa más mutations base de mentira. */
	const fabrica_falsa = (opciones) => ({
		state: opciones.state || {},
		mutations: Object.assign({
			delete() {},
			setModels(state, valor) { state.models = valor },
			setLoading(state, valor) { state.loading = valor },
			setFilterPage(state, valor) { state.filter_page = valor },
			setTotalFilterPages(state, valor) { state.total_filter_pages = valor },
			setTotalFilterResults(state, valor) { state.total_filter_results = valor },
		}, opciones.mutations || {}),
		actions: opciones.actions || {},
	})
	return cargar(RUTA_STORE, {
		'axios': { __esModule: true, default: axios_falso },
		'@/store/__base_store': { __esModule: true, default: fabrica_falsa },
		'@/common-vue/mixins/generals': { __esModule: true, default: { methods: { routeString: (nombre) => nombre } } },
		'@/store/sale/ventas_sin_cobrar': { __esModule: true, default: {} },
		'@/store/sale/recordatorio_cobro': { __esModule: true, default: {} },
		'@/store/sale/consolidar_facturacion': { __esModule: true, default: {} },
	}).default
}

/**
 * Estado de prueba para un módulo: el inicial del store más lo que se pida.
 *
 * @param {object} store Store cargado.
 * @param {object} cambios Valores que pisan el estado inicial.
 * @returns {object} Estado nuevo (copia).
 */
function estado_de(store, cambios) {
	const inicial = typeof store.state === 'function' ? store.state() : store.state
	return Object.assign({}, inicial, { model_name: 'sale', models: [], loading: false }, cambios || {})
}

/**
 * Contexto de Vuex de mentira: commit aplica la mutation del mismo store (las de otros namespaces, como
 * `auth/...`, sólo se registran) y deja un registro para que el test lo mire.
 *
 * @param {object} store Store cargado.
 * @param {object} estado Estado sobre el que se commitea.
 * @returns {{state: object, commit: Function, dispatch: Function, registro: Array}}
 */
function armar_contexto(store, estado) {
	const ctx = {
		state: estado,
		registro: [],
		commit: (nombre, valor, opciones) => {
			ctx.registro.push([nombre, valor])
			if (opciones && opciones.root) {
				return
			}
			if (store.mutations[nombre]) {
				store.mutations[nombre](ctx.state, valor)
			}
		},
		dispatch: (nombre, valor) => ctx.registro.push(['dispatch:' + nombre, valor]),
	}
	return ctx
}

/**
 * Guarda el rango de Por Entregar usando la mutation del plan; si no existe falla explicando qué falta.
 *
 * @param {object} store Store cargado.
 * @param {object} estado Estado donde se escribe.
 * @param {string} desde Fecha Desde ('' = vacía).
 * @param {string} hasta Fecha Hasta ('' = vacía).
 */
function fijar_rango(store, estado, desde, hasta) {
	assert.equal(typeof store.mutations.set_rango_por_entregar, 'function', 'falta la mutation set_rango_por_entregar en store/sale/index.js')
	store.mutations.set_rango_por_entregar(estado, { desde: desde, hasta: hasta })
}

// ---------------------------------------------------------------------------------------------
// CA5 — URL por módulo
// ---------------------------------------------------------------------------------------------

test('CA5 por_entregar sin rango pide /api/sale/from-date/por_entregar aunque haya from_date y until_date cargados', async () => {
	const axios = axios_controlable()
	const store = cargar_store(axios)
	// Estado de Ventas "sucio": from_dates activo y until_date escrito por ControlFecha (la fuga medida en el PLAN §1).
	const estado = estado_de(store, { modulo: 'por_entregar', from_dates: true, from_date: '2026-12-01', until_date: '2026-12-10' })

	const promesa = store.actions._getModels(armar_contexto(store, estado))
	assert.equal(axios.pedidos.length, 1)
	assert.equal(axios.pedidos[0].url, '/api/sale/from-date/por_entregar', 'sin rango la URL no lleva fechas')
	assert.ok(!axios.pedidos[0].config || !axios.pedidos[0].config.params, 'sin rango no se manda query string')
	axios.pedidos[0].res({ data: { models: [] } })
	await promesa

	// El estado inicial del store trae el rango vacío y sin error (se mira después de la URL, que es la causa).
	assert.equal(estado.por_entregar_desde, '', 'el estado inicial del store debe traer por_entregar_desde vacío')
	assert.equal(estado.por_entregar_hasta, '', 'el estado inicial del store debe traer por_entregar_hasta vacío')
	assert.equal(estado.error_por_entregar, '', 'el estado inicial del store debe traer error_por_entregar vacío')
})

test('CA5 por_entregar con rango pide /api/sale/por-entregar/<desde>/<hasta>', async () => {
	const axios = axios_controlable()
	const store = cargar_store(axios)
	const estado = estado_de(store, { modulo: 'por_entregar', from_dates: true, from_date: '2026-12-01', until_date: '2026-12-10' })
	fijar_rango(store, estado, '2026-12-23', '2026-12-30')

	const promesa = store.actions._getModels(armar_contexto(store, estado))
	assert.equal(axios.pedidos.length, 1)
	assert.equal(axios.pedidos[0].url, '/api/sale/por-entregar/2026-12-23/2026-12-30')
	axios.pedidos[0].res({ data: { models: [] } })
	await promesa
})

test('CA5 (no-regresión) ventas y por_estado arman la URL de siempre', async () => {
	// Ventas: URL con la fecha y query string paginado.
	const axios_ventas = axios_controlable()
	const store_ventas = cargar_store(axios_ventas)
	const estado_ventas = estado_de(store_ventas, { modulo: 'ventas', from_dates: true, from_date: '2026-12-01', until_date: '', filter_per_page: 25 })
	const promesa_ventas = store_ventas.actions._getModels(armar_contexto(store_ventas, estado_ventas))
	assert.equal(axios_ventas.pedidos[0].url, '/api/sale/from-date/ventas/2026-12-01')
	assert.equal(axios_ventas.pedidos[0].config.params.per_page, 25)
	assert.equal(axios_ventas.pedidos[0].config.params.page, 1)
	axios_ventas.pedidos[0].res({ data: { models: [] } })
	await promesa_ventas

	// Por estado: URL con el rango de fechas y sin query string.
	const axios_estado = axios_controlable()
	const store_estado = cargar_store(axios_estado)
	const estado_estado = estado_de(store_estado, { modulo: 'por_estado', from_dates: true, from_date: '2026-12-01', until_date: '2026-12-10' })
	const promesa_estado = store_estado.actions._getModels(armar_contexto(store_estado, estado_estado))
	assert.equal(axios_estado.pedidos[0].url, '/api/sale/from-date/por_estado/2026-12-01/2026-12-10')
	assert.ok(!axios_estado.pedidos[0].config.params, 'por_estado no manda query string')
	axios_estado.pedidos[0].res({ data: { models: [] } })
	await promesa_estado
})

// ---------------------------------------------------------------------------------------------
// CA6 — carrera
// ---------------------------------------------------------------------------------------------

test('CA6 la última pedida gana aunque su respuesta llegue primero, y dos pedidos iguales hacen un solo GET', async () => {
	// 1) Dos rangos distintos, respuestas en orden inverso.
	const axios = axios_controlable()
	const store = cargar_store(axios)
	const estado = estado_de(store, { modulo: 'por_entregar' })
	const ctx = armar_contexto(store, estado)

	fijar_rango(store, estado, '2026-12-01', '2026-12-05')
	const primera = store.actions._getModels(ctx)
	fijar_rango(store, estado, '2026-12-10', '2026-12-15')
	const segunda = store.actions._getModels(ctx)
	assert.equal(axios.pedidos.length, 2, 'dos rangos distintos son dos pedidos distintos')
	assert.equal(axios.pedidos[1].url, '/api/sale/por-entregar/2026-12-10/2026-12-15')

	axios.pedidos[1].res({ data: { models: [{ id: 2 }] } })
	await segunda
	axios.pedidos[0].res({ data: { models: [{ id: 1 }] } })
	await primera
	assert.deepEqual(estado.models, [{ id: 2 }], 'queda lo de la segunda pedida, la primera llegó tarde y se descarta')
	assert.equal(estado.loading, false, 'loading termina en false')

	// 2) Misma clave en vuelo: un solo axios.get.
	const axios_igual = axios_controlable()
	const store_igual = cargar_store(axios_igual)
	const estado_igual = estado_de(store_igual, { modulo: 'por_entregar' })
	const ctx_igual = armar_contexto(store_igual, estado_igual)
	const a = store_igual.actions._getModels(ctx_igual)
	const b = store_igual.actions._getModels(ctx_igual)
	assert.equal(axios_igual.pedidos.length, 1, 'dos pedidos con la misma clave en vuelo hacen un solo GET')
	axios_igual.pedidos[0].res({ data: { models: [{ id: 9 }] } })
	await Promise.all([a, b])
	assert.deepEqual(estado_igual.models, [{ id: 9 }])
})

// ---------------------------------------------------------------------------------------------
// CA7 — filtro conservado y inputs sobre el store
// ---------------------------------------------------------------------------------------------

test('CA7 el rango se conserva al volver a por_entregar y los inputs de RangoFechas leen y escriben el store', async () => {
	// Parte store: set_rango, ir a otro módulo y volver, y pedir.
	const axios = axios_controlable()
	const store = cargar_store(axios)
	const estado = estado_de(store, { modulo: 'por_entregar' })
	fijar_rango(store, estado, '2026-12-23', '2026-12-30')
	store.mutations.set_modulo(estado, 'ventas')
	store.mutations.set_modulo(estado, 'por_entregar')
	assert.equal(estado.por_entregar_desde, '2026-12-23', 'set_modulo no resetea el rango (desde)')
	assert.equal(estado.por_entregar_hasta, '2026-12-30', 'set_modulo no resetea el rango (hasta)')
	const promesa = store.actions._getModels(armar_contexto(store, estado))
	assert.equal(axios.pedidos[0].url, '/api/sale/por-entregar/2026-12-23/2026-12-30', 'al volver pide el rango elegido')
	axios.pedidos[0].res({ data: { models: [] } })
	await promesa

	// Parte componente: los computed devuelven lo del store y su setter commitea set_rango_por_entregar.
	const comp = cargar(RUTA_RANGO, { 'moment': { __esModule: true, default: () => ({ format: () => '', add() { return this } }) } }).default
	const calculados = comp.computed || {}
	const comitidos = []
	const falso = {
		$store: {
			state: { sale: { por_entregar_desde: '2026-12-23', por_entregar_hasta: '2026-12-30', error_por_entregar: '' } },
			commit: (nombre, valor) => comitidos.push([nombre, valor]),
			dispatch: () => Promise.resolve(),
		},
	}
	const leer = (definicion) => (typeof definicion === 'function' ? definicion : (definicion && definicion.get)).call(falso)
	const nombres_desde = Object.keys(calculados).filter(n => calculados[n] && calculados[n].set && leer(calculados[n]) === '2026-12-23')
	const nombres_hasta = Object.keys(calculados).filter(n => calculados[n] && calculados[n].set && leer(calculados[n]) === '2026-12-30')
	assert.equal(nombres_desde.length, 1, 'RangoFechas debe tener un computed get/set que lea y escriba por_entregar_desde del store')
	assert.equal(nombres_hasta.length, 1, 'RangoFechas debe tener un computed get/set que lea y escriba por_entregar_hasta del store')

	calculados[nombres_desde[0]].set.call(falso, '2026-12-24')
	assert.deepEqual(comitidos[0], ['sale/set_rango_por_entregar', { desde: '2026-12-24', hasta: '2026-12-30' }], 'escribir Desde commitea el rango completo')
	calculados[nombres_hasta[0]].set.call(falso, '2026-12-31')
	assert.deepEqual(comitidos[1], ['sale/set_rango_por_entregar', { desde: '2026-12-23', hasta: '2026-12-31' }], 'escribir Hasta commitea el rango completo')
})

// ---------------------------------------------------------------------------------------------
// CA8 — carga inicial == Buscar
// ---------------------------------------------------------------------------------------------

test('CA8 RangoFechas no pide por su cuenta y Buscar despacha sale/getModels con la misma URL que la carga inicial', async () => {
	const texto = fuente(RUTA_RANGO)
	assert.ok(!texto.includes('$api.get'), RUTA_RANGO + ' no debe contener $api.get (pide sólo el store)')
	assert.ok(!/\bcreated\s*\(/.test(texto), RUTA_RANGO + ' no debe tener created() que pida')
	assert.ok(!/\basync\b|\bawait\b/.test(texto), RUTA_RANGO + ' no debe usar async/await')

	// Buscar con rango vacío y con rango despachan sale/getModels.
	const comp = cargar(RUTA_RANGO, { 'moment': { __esModule: true, default: () => ({ format: () => '', add() { return this } }) } }).default
	assert.equal(typeof (comp.methods && comp.methods.buscar), 'function', 'falta methods.buscar en RangoFechas.vue')
	const despachos = []
	const falso_con = (desde, hasta) => ({
		$store: {
			state: { sale: { por_entregar_desde: desde, por_entregar_hasta: hasta, error_por_entregar: '' } },
			commit: () => {},
			dispatch: (nombre) => { despachos.push(nombre); return Promise.resolve() },
		},
	})
	comp.methods.buscar.call(falso_con('', ''))
	comp.methods.buscar.call(falso_con('2026-12-23', '2026-12-30'))
	assert.deepEqual(despachos, ['sale/getModels', 'sale/getModels'], 'Buscar despacha sale/getModels con rango vacío y con rango')

	// La URL de la carga inicial (store) y la del util coinciden, con rango vacío y con rango.
	const util = util_o_falla()
	assert.deepEqual(util.RANGO_POR_DEFECTO, { desde: '', hasta: '' }, 'RANGO_POR_DEFECTO arranca vacío')
	assert.equal(util.url_del_listado('', ''), '/api/sale/from-date/por_entregar')
	assert.equal(util.url_del_listado('2026-12-23', '2026-12-30'), '/api/sale/por-entregar/2026-12-23/2026-12-30')

	// Y el created() de la vista sigue siendo el único pedido inicial.
	const index = fuente('components/por-entregar/components/ventas/Index.vue')
	assert.ok(/created\s*\(/.test(index) && index.includes("sale/getModels"), 'ventas/Index.vue mantiene su created() que despacha sale/getModels')
})

// ---------------------------------------------------------------------------------------------
// CA9 — validación y texto visible
// ---------------------------------------------------------------------------------------------

test('CA9 validar_rango devuelve el texto o null', () => {
	const util = util_o_falla()
	assert.equal(util.validar_rango('', '2026-12-30'), TEXTO_UNA_SOLA_FECHA)
	assert.equal(util.validar_rango('2026-12-23', ''), TEXTO_UNA_SOLA_FECHA)
	assert.equal(util.validar_rango('2026-12-30', '2026-12-23'), TEXTO_DESDE_POSTERIOR)
	assert.equal(util.validar_rango('abc', '2026-12-30'), TEXTO_DESDE_INVALIDA)
	assert.equal(util.validar_rango('2026-12-23', '2026-02-30'), 'La fecha «Hasta» no es válida.')
	assert.equal(util.validar_rango('', ''), null)
	assert.equal(util.validar_rango('2026-12-23', '2026-12-30'), null)
	assert.equal(util.validar_rango('2026-12-23', '2026-12-23'), null, 'un solo día es un rango válido')
})

test('CA9 buscar() con rango inválido no despacha y deja el texto; _getModels con rango inválido no llama a axios', async () => {
	// Componente: no despacha y guarda el texto con set_error_por_entregar.
	const comp = cargar(RUTA_RANGO, { 'moment': { __esModule: true, default: () => ({ format: () => '', add() { return this } }) } }).default
	assert.equal(typeof (comp.methods && comp.methods.buscar), 'function', 'falta methods.buscar en RangoFechas.vue')
	const registro = []
	const falso = {
		$store: {
			state: { sale: { por_entregar_desde: '2026-12-30', por_entregar_hasta: '2026-12-23', error_por_entregar: '' } },
			commit: (nombre, valor) => registro.push(['commit', nombre, valor]),
			dispatch: (nombre) => { registro.push(['dispatch', nombre]); return Promise.resolve() },
		},
	}
	comp.methods.buscar.call(falso)
	assert.ok(!registro.some(r => r[0] == 'dispatch'), 'con rango inválido Buscar no despacha nada')
	assert.deepEqual(registro.filter(r => r[1] == 'sale/set_error_por_entregar').map(r => r[2]), [TEXTO_DESDE_POSTERIOR], 'deja el texto del error en el store')

	// El template renderiza el texto del store en un b-alert.
	assert.ok(comp.render.toString().includes('b-alert'), 'el template de RangoFechas debe tener un b-alert')
	assert.ok(comp.render.toString().includes('error_por_entregar'), 'el b-alert debe mostrar error_por_entregar del store')

	// Store: no llama a axios y deja el texto.
	const axios = axios_controlable()
	const store = cargar_store(axios)
	const estado = estado_de(store, { modulo: 'por_entregar', por_entregar_desde: '', por_entregar_hasta: '2026-12-30' })
	await store.actions._getModels(armar_contexto(store, estado))
	assert.equal(axios.pedidos.length, 0, '_getModels con una sola fecha no pide nada')
	assert.equal(estado.error_por_entregar, TEXTO_UNA_SOLA_FECHA)
})

// ---------------------------------------------------------------------------------------------
// CA10 — error de carga visible
// ---------------------------------------------------------------------------------------------

test('CA10 mensaje_de_error_de_carga elige el texto del servidor sólo en 4xx', () => {
	const util = util_o_falla()
	assert.equal(util.mensaje_de_error_de_carga({ response: { status: 422, data: { message: TEXTO_DESDE_INVALIDA } } }), TEXTO_DESDE_INVALIDA)
	assert.equal(util.mensaje_de_error_de_carga({ response: { status: 500, data: { message: 'Server Error' } } }), TEXTO_CARGA_GENERICO)
	assert.equal(util.mensaje_de_error_de_carga(new Error('Network Error')), TEXTO_CARGA_GENERICO)
})

test('CA10 un error de carga deja el texto visible, conserva los modelos previos y se limpia con la carga siguiente', async () => {
	const axios = axios_controlable()
	const store = cargar_store(axios)
	const previos = [{ id: 1 }, { id: 2 }]
	const estado = estado_de(store, { modulo: 'por_entregar', models: previos })
	const ctx = armar_contexto(store, estado)
	// El console.log del catch ensucia la salida del test.
	const log_original = console.log
	console.log = () => {}
	try {
		// 500 'Server Error': nunca se muestra ese texto, sale el genérico.
		let promesa = store.actions._getModels(ctx)
		axios.pedidos[0].rej({ response: { status: 500, data: { message: 'Server Error' } } })
		await promesa
		assert.equal(estado.error_por_entregar, TEXTO_CARGA_GENERICO, '500: texto genérico del plan')
		assert.deepEqual(estado.models, previos, 'los modelos previos quedan intactos')
		assert.equal(estado.loading, false, 'loading vuelve a false')

		// Sin response (red caída): genérico.
		promesa = store.actions._getModels(ctx)
		axios.pedidos[1].rej(new Error('Network Error'))
		await promesa
		assert.equal(estado.error_por_entregar, TEXTO_CARGA_GENERICO, 'sin response: texto genérico')

		// 422 con message: ese texto.
		promesa = store.actions._getModels(ctx)
		axios.pedidos[2].rej({ response: { status: 422, data: { message: TEXTO_DESDE_INVALIDA } } })
		await promesa
		assert.equal(estado.error_por_entregar, TEXTO_DESDE_INVALIDA, '422: el message del servidor')

		// Carga OK: limpia el error y reemplaza los modelos.
		promesa = store.actions._getModels(ctx)
		axios.pedidos[3].res({ data: { models: [{ id: 7 }] } })
		await promesa
		assert.equal(estado.error_por_entregar, '', 'la carga OK limpia el error')
		assert.deepEqual(estado.models, [{ id: 7 }])
	} finally {
		console.log = log_original
	}
})

// ---------------------------------------------------------------------------------------------
// CA11 — marcar como terminada: texto visible
// ---------------------------------------------------------------------------------------------

test('CA11 el mixin muestra info si ya estaba terminada, success normal, el mensaje del servidor o el genérico; cancelar no pide', async () => {
	const mixin = cargar(RUTA_MIXIN).default
	const terminada = mixin.methods.terminada
	const sale = { id: 15, num: 6820 }

	/** Arma el `this` falso del mixin con el resultado que devolverá el PUT. */
	const armar = (resultado_put) => {
		const falso = { puts: [], commits: [], toasts: [] }
		falso.$store = { commit: (nombre, valor) => falso.commits.push([nombre, valor]) }
		falso.$api = { put: (url) => { falso.puts.push(url); return resultado_put() } }
		falso.$toast = {
			success: (texto) => falso.toasts.push(['success', texto]),
			info: (texto) => falso.toasts.push(['info', texto]),
			error: (texto) => falso.toasts.push(['error', texto]),
		}
		return falso
	}
	/** Último valor commiteado a auth/setLoading. */
	const ultimo_loading = (falso) => falso.commits.filter(c => c[0] == 'auth/setLoading').pop()[1]

	const confirm_original = global.confirm
	const log_original = console.log
	console.log = () => {}
	try {
		// Cancelar el confirm: undefined y sin llamada a $api (no-regresión).
		global.confirm = () => false
		const cancelado = armar(() => Promise.resolve({ data: {} }))
		assert.equal(await terminada.call(cancelado, sale), undefined)
		assert.equal(cancelado.puts.length, 0, 'cancelar no llama a $api')

		global.confirm = () => true

		// Ya estaba terminada: toast info con el message del servidor y la venta al store.
		const repetida = armar(() => Promise.resolve({ data: { sale: { id: 15 }, ya_estaba_terminada: true, message: 'La venta N° 6820 ya estaba marcada como terminada.' } }))
		await terminada.call(repetida, sale)
		assert.deepEqual(repetida.puts, ['sale-set-terminada/15'])
		assert.deepEqual(repetida.toasts, [['info', 'La venta N° 6820 ya estaba marcada como terminada.']], 'ya terminada: toast info con el message')
		assert.deepEqual(repetida.commits.filter(c => c[0] == 'sale/add'), [['sale/add', { id: 15 }]])
		assert.equal(ultimo_loading(repetida), false)

		// Normal: success de siempre.
		const normal = armar(() => Promise.resolve({ data: { sale: { id: 15, terminada: 1 } } }))
		await terminada.call(normal, sale)
		assert.deepEqual(normal.toasts, [['success', 'Venta actualizada']])
		assert.deepEqual(normal.commits.filter(c => c[0] == 'sale/add'), [['sale/add', { id: 15, terminada: 1 }]])
		assert.equal(ultimo_loading(normal), false)

		// Rechazo con message del servidor: se muestra ese texto.
		const rechazada = armar(() => Promise.reject({ response: { status: 404, data: { message: 'La venta no existe o ya fue eliminada.' } } }))
		await terminada.call(rechazada, sale)
		assert.deepEqual(rechazada.toasts, [['error', 'La venta no existe o ya fue eliminada.']], 'rechazo con message: se muestra el del servidor')
		assert.equal(ultimo_loading(rechazada), false)

		// Rechazo sin response (red): genérico del plan.
		const sin_red = armar(() => Promise.reject(new Error('Network Error')))
		await terminada.call(sin_red, sale)
		assert.deepEqual(sin_red.toasts, [['error', TEXTO_TERMINAR_GENERICO]], 'rechazo sin response: texto genérico')
		assert.equal(ultimo_loading(sin_red), false)
	} finally {
		global.confirm = confirm_original
		console.log = log_original
	}
})
