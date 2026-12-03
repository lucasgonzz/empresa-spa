// Misión aviso-precio-compras (f1 de gestion-industrial-y-contabilidad), SPA: criterios CA16, CA17 y CA18 del PLAN.
//
// Al cargar una compra (a mano o desde la revisión del escaneo de una factura) cada renglón muestra el costo
// anterior del artículo contra el nuevo, con la variación en % y un aviso si pasa el umbral; y se puede decidir,
// renglón por renglón, si el costo nuevo actualiza el artículo ("Actualizar costo"). Todo detrás de la extensión
// `aviso_precio_compras`. Sin red ni navegador: node --test.
//
// Ejecutar con: node --test tests/aviso-precio-compras.test.cjs
//
// ---------------------------------------------------------------------------------------------------------------
// CONTRATO que fija este archivo (el PLAN nombra los archivos pero no sus firmas; se fijan acá)
// ---------------------------------------------------------------------------------------------------------------
//  src/components/provider/components/orders/aviso-precios/pedido_de_avisos.js (exports con nombre, sin map()):
//    - filas_de_compra(articulos): de [{id, pivot:{cost, cost_in_dollars}}] arma [{article_id, cost, cost_in_dollars}],
//      sólo con los renglones que tienen artículo y costo cargado (null y '' no cuentan); cost_in_dollars sale 0 o 1.
//    - filas_de_escaneo(articulos): de las filas de la revisión [{incluir, article_id, costo_unitario}] arma las mismas
//      filas, sólo con las incluidas (incluir !== false) que tienen artículo y costo; cost_in_dollars siempre 0.
//    - armar_pedido(compra, filas, tiene_extension): arma el cuerpo de POST api/provider-order/price-warnings
//      {provider_order_id, provider_id, precios_incluyen_iva (0/1), moneda_id, rows}. Devuelve null (= no se pide nada)
//      si no hay extensión, no hay filas o la compra no tiene proveedor.
//  src/store/aviso_precios_compra.js (módulo Vuex con namespace, registrado en src/store/index.js):
//    - state: por_articulo ({article_id: fila}), umbral, update_prices, can_see_cost.
//    - acción pedir(ctx, payload): espera 600 ms sin nuevos pedidos (debounce) y hace UN solo
//      POST /api/provider-order/price-warnings con el último payload; devuelve una promesa que SIEMPRE se resuelve
//      (también la de un pedido reemplazado); una respuesta vieja nunca pisa a una nueva; un error no se propaga:
//      console.warn y listo. No usa el indicador global de carga (auth/setLoading).
//  aviso-precios/RenglonAviso.vue — prop `aviso` (una fila de la respuesta, o null): muestra el costo anterior
//    (costo_actual), la variación con signo y color, "Sin costo anterior", el tooltip con el último costo del
//    proveedor y su fecha, y "Usado en: …" con las fórmulas. Clases: aviso-precio--sube (supera y sube),
//    aviso-precio--baja (supera y baja), aviso-precio--tenue (dentro del umbral).
//  aviso-precios/Index.vue — props avisos (filas), articulos ([{id, name}]), umbral, update_prices: el resumen debajo de
//    la tabla; no dibuja nada si ningún renglón supera el umbral.
//  models/provider_order.js: columna del pivote 'update_cost' (ver CA18). ScanInvoiceReview.vue: cada fila puede traer
//    `update_cost` (booleano, sólo si la persona tocó el interruptor) y el payload de confirmación lo lleva sólo ahí.
const { test, mock } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
const CARPETA = 'components/provider/components/orders/aviso-precios/'

// ---------------------------------------------------------------- entorno falso para renderizar sin DOM

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.ignoredElements = [/^b-/]
Vue.config.warnHandler = function() {}

const errores_de_vue = []
Vue.config.errorHandler = function(error) { errores_de_vue.push(error) }

// Mismos formatos que common-vue/mixins: price() con decimales, date() DD/MM/AAAA.
Vue.mixin({
	methods: {
		can() { return true },
		price(valor, con_decimales) {
			if (!valor) return '-'
			const con = con_decimales === undefined ? true : con_decimales
			const partes = Number(valor).toFixed(2).split('.')
			const miles = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
			return '$' + miles + (con ? ',' + partes[1] : '')
		},
		date(valor) {
			if (!valor) return '-'
			const dia = String(valor).slice(0, 10).split('-')
			return dia[2] + '/' + dia[1] + '/' + dia[0]
		},
	},
})

/** Texto de un vnode y de todo lo que tiene adentro, con espacios (incluidos los NBSP) colapsados. */
function texto(vnode) {
	function recorrer(actual) {
		if (!actual) return ''
		if (typeof actual === 'string') return actual
		if (actual.text !== undefined) return actual.text
		let acumulado = ''
		;(actual.children || []).forEach(hijo => { acumulado += ' ' + recorrer(hijo) })
		return acumulado
	}
	return recorrer(vnode).replace(/\s+/g, ' ').trim()
}

/** Todos los vnodes del árbol, incluida la raíz. */
function vnodes(raiz_del_arbol, acumulado) {
	acumulado = acumulado || []
	if (raiz_del_arbol && typeof raiz_del_arbol === 'object') {
		acumulado.push(raiz_del_arbol)
		;(raiz_del_arbol.children || []).forEach(hijo => vnodes(hijo, acumulado))
	}
	return acumulado
}

/** Todas las clases CSS que aparecen en el árbol (estáticas y dinámicas, en string, arreglo u objeto). */
function clases(raiz_del_arbol) {
	const encontradas = []
	function sumar(valor) {
		if (!valor) return
		if (typeof valor === 'string') valor.split(/\s+/).forEach(clase => clase && encontradas.push(clase))
		else if (Array.isArray(valor)) valor.forEach(sumar)
		else if (typeof valor === 'object') Object.keys(valor).forEach(clase => { if (valor[clase]) encontradas.push(clase) })
	}
	vnodes(raiz_del_arbol).forEach(v => {
		sumar(v.data && v.data.staticClass)
		sumar(v.data && v.data.class)
	})
	return encontradas
}

/** Texto visible MÁS lo que dicen los tooltips (atributo title o valor de la directiva v-b-tooltip). */
function texto_con_tooltips(raiz_del_arbol) {
	let acumulado = texto(raiz_del_arbol)
	vnodes(raiz_del_arbol).forEach(v => {
		const datos = v.data || {}
		if (datos.attrs && datos.attrs.title) acumulado += ' ' + datos.attrs.title
		;(datos.directives || []).forEach(directiva => {
			if (typeof directiva.value === 'string') acumulado += ' ' + directiva.value
			else if (directiva.value && typeof directiva.value.title === 'string') acumulado += ' ' + directiva.value.title
		})
	})
	return acumulado.replace(/\s+/g, ' ').trim()
}

/** Monta un componente con sus props y devuelve su render (el árbol de vnodes). */
function renderizar(ruta, props) {
	const componente = cargar(ruta).default
	const Constructor = Vue.extend(componente)
	const vm = new Constructor({ propsData: props || {} })
	vm.$mount()
	return vm._render()
}

// ---------------------------------------------------------------- fixtures (el escenario del PLAN: azúcar y harina)

/** Fila de la vista previa del azúcar de CA1: 1.350 -> 1.500, último costo del proveedor 1.300. */
function aviso_azucar(cambios) {
	return Object.assign({
		article_id: 1,
		costo_nuevo: 1500,
		costo_actual: 1350,
		ultimo_costo_proveedor: 1300,
		ultima_compra_fecha: '2026-11-20',
		variacion_porcentaje: 11.11,
		variacion_proveedor_porcentaje: 15.38,
		sentido: 'sube',
		supera_umbral: true,
		motivo_sin_variacion: null,
		formulas: [],
		formulas_total: 0,
	}, cambios || {})
}

/** Fila de la harina que baja: 1.000 -> 888,89 (-11,11 %). */
function aviso_harina(cambios) {
	return Object.assign(aviso_azucar({
		article_id: 2,
		costo_nuevo: 888.89,
		costo_actual: 1000,
		ultimo_costo_proveedor: null,
		ultima_compra_fecha: null,
		variacion_porcentaje: -11.11,
		variacion_proveedor_porcentaje: null,
		sentido: 'baja',
		supera_umbral: true,
	}), cambios || {})
}

/** Fila dentro del umbral: el aceite sube 3,70 %. */
function aviso_aceite(cambios) {
	return Object.assign(aviso_azucar({
		article_id: 3,
		costo_nuevo: 1400,
		costo_actual: 1350,
		variacion_porcentaje: 3.70,
		variacion_proveedor_porcentaje: 7.69,
		supera_umbral: false,
	}), cambios || {})
}

// ================================================================ CA16 — armado del pedido

test('CA16: filas_de_compra arma las filas sólo con renglones que tienen artículo y costo', () => {
	const { filas_de_compra } = cargar(CARPETA + 'pedido_de_avisos.js')

	const filas = filas_de_compra([
		{ id: 1, name: 'Azucar', pivot: { cost: 1500, cost_in_dollars: 0 } },
		{ id: 2, name: 'Harina', pivot: { cost: 1100, cost_in_dollars: 1 } },
		{ id: 3, name: 'Sin costo', pivot: { cost: null } },
		{ id: 4, name: 'Costo vacío', pivot: { cost: '' } },
		{ id: null, name: 'Sin artículo', pivot: { cost: 900 } },
		{ id: 5, name: 'Sin la clave de dólares', pivot: { cost: 700 } },
	])

	assert.deepEqual(JSON.parse(JSON.stringify(filas)), [
		{ article_id: 1, cost: 1500, cost_in_dollars: 0 },
		{ article_id: 2, cost: 1100, cost_in_dollars: 1 },
		{ article_id: 5, cost: 700, cost_in_dollars: 0 },
	])
})

test('CA16: filas_de_escaneo toma las filas incluidas con artículo y costo', () => {
	const { filas_de_escaneo } = cargar(CARPETA + 'pedido_de_avisos.js')

	const filas = filas_de_escaneo([
		{ incluir: true, article_id: 1, costo_unitario: 1500 },
		{ incluir: false, article_id: 2, costo_unitario: 1100 },
		{ incluir: true, article_id: null, costo_unitario: 900 },
		{ incluir: true, article_id: 4, costo_unitario: null },
		{ incluir: true, article_id: 5, costo_unitario: 700 },
	])

	assert.deepEqual(JSON.parse(JSON.stringify(filas)), [
		{ article_id: 1, cost: 1500, cost_in_dollars: 0 },
		{ article_id: 5, cost: 700, cost_in_dollars: 0 },
	])
})

test('CA16: armar_pedido lleva la cabecera de la compra y no pide nada sin extensión, sin filas o sin proveedor', () => {
	const { armar_pedido } = cargar(CARPETA + 'pedido_de_avisos.js')

	const filas = [{ article_id: 1, cost: 1500, cost_in_dollars: 0 }]

	const guardada = armar_pedido({ id: 77, provider_id: 4, precios_incluyen_iva: 1, moneda_id: 2 }, filas, true)

	assert.equal(guardada.provider_order_id, 77)
	assert.equal(guardada.provider_id, 4)
	assert.equal(guardada.precios_incluyen_iva, 1)
	assert.equal(guardada.moneda_id, 2)
	assert.deepEqual(JSON.parse(JSON.stringify(guardada.rows)), filas)

	const nueva = armar_pedido({ provider_id: 4, precios_incluyen_iva: false, moneda_id: 1 }, filas, true)

	assert.ok(!nueva.provider_order_id, 'una compra sin guardar no manda provider_order_id')
	assert.equal(nueva.precios_incluyen_iva, 0)

	assert.equal(armar_pedido({ id: 77, provider_id: 4, moneda_id: 1 }, filas, false), null, 'sin la extensión no se pide nada')
	assert.equal(armar_pedido({ id: 77, provider_id: 4, moneda_id: 1 }, [], true), null, 'sin filas no se pide nada')
	assert.equal(armar_pedido({ id: 77, moneda_id: 1 }, filas, true), null, 'sin proveedor no se pide nada')
})

// ================================================================ CA16 — store con espera y secuencia

/** Un pedido pendiente de axios: se resuelve a mano, en el orden que quiera cada test. */
function respuesta_pendiente() {
	let resolver
	let rechazar
	const promesa = new Promise((res, rej) => { resolver = res; rechazar = rej })
	return { promesa, resolver, rechazar }
}

/** Carga el store con un axios falso que entrega, una por una, las respuestas pendientes dadas. */
function store_con(pendientes) {
	const pedidos = []
	const axios = {
		defaults: {},
		post: (url, cuerpo, config) => {
			pedidos.push({ url: url, cuerpo: cuerpo, config: config })
			return pendientes[pedidos.length - 1].promesa
		},
		get: () => Promise.reject(new Error('El store del aviso sólo hace POST')),
	}
	const modulo = cargar('store/aviso_precios_compra.js', { 'axios': { __esModule: true, default: axios } })
	return { store: modulo.default, pedidos: pedidos }
}

/** Contexto de Vuex de mentira: commit aplica la mutación del store; registra todos los commits. */
function contexto(store) {
	const estado = JSON.parse(JSON.stringify(typeof store.state === 'function' ? store.state() : store.state))
	const commits = []
	const ctx = {
		state: estado,
		commit: (nombre, valor) => {
			commits.push(nombre)
			if (store.mutations && store.mutations[nombre]) {
				store.mutations[nombre](ctx.state, valor)
			}
		},
		dispatch: (nombre, valor) => store.actions[nombre](ctx, valor),
		rootState: {},
	}
	return { ctx: ctx, commits: commits }
}

/** Cuerpo de respuesta de la vista previa con esas filas. */
function datos_de(filas, cambios) {
	return { data: Object.assign({ umbral: 10, update_prices: 1, can_see_cost: true, rows: filas }, cambios || {}) }
}

const PAYLOAD_1 = { provider_id: 4, rows: [{ article_id: 1, cost: 1500, cost_in_dollars: 0 }] }
const PAYLOAD_2 = { provider_id: 4, rows: [{ article_id: 1, cost: 1600, cost_in_dollars: 0 }] }
const PAYLOAD_3 = { provider_id: 4, rows: [{ article_id: 1, cost: 1700, cost_in_dollars: 0 }] }

test('CA16: el store espera 600 ms antes de pedir y junta los pedidos seguidos en uno solo', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const unico = respuesta_pendiente()
	const { store, pedidos } = store_con([unico])
	const { ctx } = contexto(store)

	const p1 = store.actions.pedir(ctx, PAYLOAD_1)
	mock.timers.tick(300)
	const p2 = store.actions.pedir(ctx, PAYLOAD_2)
	mock.timers.tick(300)
	const p3 = store.actions.pedir(ctx, PAYLOAD_3)

	mock.timers.tick(599)
	assert.equal(pedidos.length, 0, 'a los 599 ms del último pedido todavía no salió nada')

	mock.timers.tick(1)
	assert.equal(pedidos.length, 1, 'a los 600 ms sale UN solo pedido')
	assert.match(pedidos[0].url, /provider-order\/price-warnings$/)
	assert.deepEqual(pedidos[0].cuerpo, PAYLOAD_3, 'con el último payload')

	unico.resolver(datos_de([aviso_azucar({ article_id: 1 })]))
	await Promise.all([p1, p2, p3])

	assert.equal(ctx.state.por_articulo[1].variacion_porcentaje, 11.11, 'la respuesta queda indexada por article_id')
	assert.equal(ctx.state.umbral, 10)
})

test('CA16: la respuesta de un pedido viejo nunca pisa a la de uno nuevo', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const viejo = respuesta_pendiente()
	const nuevo = respuesta_pendiente()
	const { store, pedidos } = store_con([viejo, nuevo])
	const { ctx } = contexto(store)

	const p_viejo = store.actions.pedir(ctx, PAYLOAD_1)
	mock.timers.tick(600)
	assert.equal(pedidos.length, 1)

	const p_nuevo = store.actions.pedir(ctx, PAYLOAD_2)
	mock.timers.tick(600)
	assert.equal(pedidos.length, 2)

	// Llega primero la del pedido nuevo y después, tarde, la del viejo.
	nuevo.resolver(datos_de([aviso_azucar({ article_id: 1, variacion_porcentaje: 18.52 })]))
	await p_nuevo
	assert.equal(ctx.state.por_articulo[1].variacion_porcentaje, 18.52)

	viejo.resolver(datos_de([aviso_azucar({ article_id: 1, variacion_porcentaje: 11.11 })]))
	await p_viejo
	assert.equal(ctx.state.por_articulo[1].variacion_porcentaje, 18.52, 'la respuesta vieja se descarta')
})

test('CA16: cada respuesta reemplaza lo anterior (un artículo que ya no está en la compra desaparece)', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const primera = respuesta_pendiente()
	const segunda = respuesta_pendiente()
	const { store } = store_con([primera, segunda])
	const { ctx } = contexto(store)

	const p1 = store.actions.pedir(ctx, PAYLOAD_1)
	mock.timers.tick(600)
	primera.resolver(datos_de([aviso_azucar(), aviso_harina()]))
	await p1

	assert.deepEqual(Object.keys(ctx.state.por_articulo).sort(), ['1', '2'])

	const p2 = store.actions.pedir(ctx, PAYLOAD_2)
	mock.timers.tick(600)
	segunda.resolver(datos_de([aviso_harina()]))
	await p2

	assert.deepEqual(Object.keys(ctx.state.por_articulo), ['2'], 'el azúcar salió de la compra y ya no tiene aviso')
})

test('CA16: un error del servidor no se propaga ni usa el indicador global de carga: sólo console.warn', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const advertencias = mock.method(console, 'warn', () => {})
	t.after(() => advertencias.mock.restore())

	const fallida = respuesta_pendiente()
	const { store } = store_con([fallida])
	const { ctx, commits } = contexto(store)

	const p = store.actions.pedir(ctx, PAYLOAD_1)
	mock.timers.tick(600)
	fallida.rechazar(new Error('500'))

	await p // no tiene que rechazar

	assert.ok(advertencias.mock.callCount() >= 1, 'el error queda en console.warn')
	assert.deepEqual(ctx.state.por_articulo, {}, 'no inventa avisos')
	assert.equal(commits.filter(nombre => nombre.indexOf('setLoading') !== -1 || nombre.indexOf('setMessage') !== -1).length, 0,
		'el aviso es un pedido de fondo: no enciende el indicador global de carga')
})

test('CA16: el store está registrado en src/store/index.js', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src/store/index.js'), 'utf8')

	assert.match(fuente, /import\s+aviso_precios_compra\s+from\s+['"]@\/store\/aviso_precios_compra['"]/)
	assert.match(fuente, /^\s*aviso_precios_compra,?\s*$/m)
})

test('CA16: el orquestador de compras sólo pide avisos con la extensión y monta los dos componentes', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src/components/provider/components/orders/Index.vue'), 'utf8')

	assert.match(fuente, /aviso_precios_compra\/pedir/, 'despacha el pedido del aviso')
	assert.match(fuente, /hasExtencion\(\s*['"]aviso_precio_compras['"]\s*\)/, 'todo va detrás de la extensión')
	assert.match(fuente, /aviso-precios\//, 'importa los componentes de la carpeta aviso-precios')
	assert.match(fuente, /#belongs|v-slot:belongs/, 'el aviso de cada renglón va en el slot belongs')
	assert.match(fuente, /prop\.key\s*==\s*['"]articles['"]/, 'el resumen va debajo de la tabla de artículos (prop_extras)')
})

// ================================================================ CA17 — render

test('CA17: RenglonAviso — sube más del umbral: "+11,11 %" con la clase de aviso de suba y el costo anterior', () => {
	const vista = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: aviso_azucar() })
	const dicho = texto(vista)

	assert.match(dicho, /\+11,11 %/)
	assert.match(dicho, /1\.350/, 'muestra el costo anterior')
	assert.ok(clases(vista).indexOf('aviso-precio--sube') !== -1, 'clase de aviso de suba')
	assert.ok(clases(vista).indexOf('aviso-precio--baja') === -1)
	assert.deepEqual(errores_de_vue, [])
})

test('CA17: RenglonAviso — baja más del umbral: "−11,11 %" con la clase de baja', () => {
	const vista = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: aviso_harina() })

	assert.match(texto(vista), /[−-]11,11 %/)
	assert.ok(clases(vista).indexOf('aviso-precio--baja') !== -1, 'clase de aviso de baja')
	assert.ok(clases(vista).indexOf('aviso-precio--sube') === -1)
})

test('CA17: RenglonAviso — dentro del umbral: "3,70 %" sin clase de aviso (tenue)', () => {
	const vista = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: aviso_aceite() })

	assert.match(texto(vista), /3,70 %/)
	assert.ok(clases(vista).indexOf('aviso-precio--sube') === -1, 'no resalta como suba')
	assert.ok(clases(vista).indexOf('aviso-precio--baja') === -1, 'no resalta como baja')
	assert.ok(clases(vista).indexOf('aviso-precio--tenue') !== -1, 'va en gris tenue')
})

test('CA17: RenglonAviso — sin costo anterior dice "Sin costo anterior" y no inventa un porcentaje', () => {
	const sin_anterior = aviso_azucar({
		costo_actual: null,
		ultimo_costo_proveedor: null,
		ultima_compra_fecha: null,
		variacion_porcentaje: null,
		variacion_proveedor_porcentaje: null,
		sentido: 'igual',
		supera_umbral: false,
		motivo_sin_variacion: 'sin_costo_anterior',
	})
	const vista = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: sin_anterior })
	const dicho = texto(vista)

	assert.match(dicho, /Sin costo anterior/)
	assert.doesNotMatch(dicho, /%/)
	assert.ok(clases(vista).indexOf('aviso-precio--sube') === -1)
})

test('CA17: RenglonAviso — el tooltip trae el último costo de este proveedor y su fecha; "Usado en" lista las fórmulas', () => {
	const con_formulas = aviso_azucar({ formulas: ['Helado de crema', 'Alfajor'], formulas_total: 2 })
	const vista = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: con_formulas })
	const completo = texto_con_tooltips(vista)

	assert.match(completo, /1\.300/, 'último costo del proveedor')
	assert.match(completo, /20\/11\/2026/, 'y su fecha')
	assert.match(texto(vista), /Usado en: ?Helado de crema, Alfajor/)

	const sin_formulas = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: aviso_azucar() })

	assert.doesNotMatch(texto(sin_formulas), /Usado en/)
})

test('CA17: RenglonAviso — sin aviso (renglón todavía sin respuesta) no dibuja nada', () => {
	const vista = renderizar(CARPETA + 'RenglonAviso.vue', { aviso: null })

	assert.equal(texto(vista), '')
})

test('CA17: Index del aviso — lista sólo los renglones que superan el umbral', () => {
	const vista = renderizar(CARPETA + 'Index.vue', {
		avisos: [aviso_azucar(), aviso_harina(), aviso_aceite()],
		articulos: [{ id: 1, name: 'Azucar' }, { id: 2, name: 'Harina' }, { id: 3, name: 'Aceite' }],
		umbral: 10,
		update_prices: 1,
	})
	const dicho = texto(vista)

	assert.match(dicho, /2 artículos cambian de costo más de 10 ?%/)
	assert.match(dicho, /Azucar/)
	assert.match(dicho, /Harina/)
	assert.doesNotMatch(dicho, /Aceite/, 'el aceite sube 3,70 %: no supera el umbral')
	assert.match(dicho, /1\.350/)
	assert.match(dicho, /1\.500/)
	assert.match(dicho, /→/, 'anterior → nuevo')
	assert.match(dicho, /\+11,11 %/)
	assert.doesNotMatch(dicho, /no actualiza/i, 'la compra actualiza precios: no hay nada que aclarar')
})

test('CA17: Index del aviso — si la compra no actualiza precios lo dice', () => {
	const vista = renderizar(CARPETA + 'Index.vue', {
		avisos: [aviso_azucar(), aviso_harina()],
		articulos: [{ id: 1, name: 'Azucar' }, { id: 2, name: 'Harina' }],
		umbral: 10,
		update_prices: 0,
	})

	assert.match(texto(vista), /no actualiza/i)
})

test('CA17: Index del aviso — sin renglones que superen el umbral no dibuja nada', () => {
	const vista = renderizar(CARPETA + 'Index.vue', {
		avisos: [aviso_aceite()],
		articulos: [{ id: 3, name: 'Aceite' }],
		umbral: 10,
		update_prices: 1,
	})

	assert.equal(texto(vista), '')

	const vacio = renderizar(CARPETA + 'Index.vue', { avisos: [], articulos: [], umbral: 10, update_prices: 1 })

	assert.equal(texto(vacio), '')
})

// ================================================================ CA18 — decisión "Actualizar costo"

/** Definición de una columna del pivote de artículos de la compra, por clave. */
function propiedad_del_pivote(clave) {
	const modelo = cargar('models/provider_order.js').default
	const encontradas = []
	function buscar(nodo) {
		if (!nodo || typeof nodo !== 'object') return
		if (Array.isArray(nodo.properties_to_set)) {
			nodo.properties_to_set.forEach(prop => { if (prop.key === clave) encontradas.push(prop) })
		}
		Object.keys(nodo).forEach(k => buscar(nodo[k]))
	}
	buscar(modelo)
	return encontradas[0]
}

/** Una celda del pivote (PivotProp) de mentira: las funciones reales de common-vue con un `this` mínimo. */
function celda(extensiones, compra, pivote) {
	const metodos = cargar('common-vue/components/display/table/PivotProp.vue').default.methods
	return {
		model: { id: 5, provider_id: 4, pivot: pivote },
		pivot_parent_model: compra,
		hasExtencion: slug => extensiones.indexOf(slug) !== -1,
		$set: (objeto, clave, valor) => { objeto[clave] = valor },
		showProp: metodos.showProp,
		checkbox_value: metodos.checkbox_value,
		set_checkbox_value: metodos.set_checkbox_value,
	}
}

test('CA18: la compra declara la columna "Actualizar costo" con el mismo mecanismo que "Cambiar proveedor principal"', () => {
	const prop = propiedad_del_pivote('update_cost')

	assert.ok(prop, 'falta la columna update_cost en el pivote de provider_order.js')
	assert.equal(prop.type, 'checkbox')
	assert.equal(prop.text, 'Actualizar costo')
	assert.equal(prop.if_has_extencion, 'aviso_precio_compras')
	assert.equal(prop.explicit_choice_key, 'update_cost_explicit')
	assert.equal(prop.implicit_parent_flag, 'update_prices')
	assert.equal(typeof prop.visible_when, 'function')
})

test('CA18: la columna sólo existe con la extensión y sólo en compras que actualizan precios', () => {
	const prop = propiedad_del_pivote('update_cost')
	assert.ok(prop, 'falta la columna update_cost en el pivote de provider_order.js')

	const actualiza = { update_prices: 1 }
	const no_actualiza = { update_prices: 0 }

	assert.equal(celda([], actualiza, {}).showProp(prop), false, 'sin la extensión no se ve')
	assert.equal(celda(['aviso_precio_compras'], actualiza, {}).showProp(prop), true, 'con la extensión y "Actualizar precios" sí')
	assert.equal(celda(['aviso_precio_compras'], no_actualiza, {}).showProp(prop), false, 'sin "Actualizar precios" no hay nada que decidir')
	assert.equal(celda(['aviso_precio_compras'], { update_prices: '1' }, {}).showProp(prop), true, 'la API manda 0/1 como texto a veces')
})

test('CA18: viene tildada por defecto y destildarla deja update_cost = 0 y update_cost_explicit = 1', () => {
	const prop = propiedad_del_pivote('update_cost')
	assert.ok(prop, 'falta la columna update_cost en el pivote de provider_order.js')

	const pivote = {}
	const una_celda = celda(['aviso_precio_compras'], { update_prices: 1 }, pivote)

	assert.equal(una_celda.checkbox_value(prop), 1, 'sin decisión explícita sigue a "Actualizar precios": tildada')

	una_celda.set_checkbox_value(prop, 0)

	assert.equal(pivote.update_cost, 0)
	assert.equal(pivote.update_cost_explicit, 1)
	assert.equal(una_celda.checkbox_value(prop), 0, 'con la decisión explícita ya no sigue a la compra')

	una_celda.set_checkbox_value(prop, 1)

	assert.equal(pivote.update_cost, 1)
	assert.equal(pivote.update_cost_explicit, 1)
	assert.equal(una_celda.checkbox_value(prop), 1)
})

test('CA18: Configuración trae el campo del umbral sólo con la extensión', () => {
	const modelo = cargar('models/user.js').default
	const encontradas = []

	function buscar(nodo) {
		if (!nodo || typeof nodo !== 'object') return
		if (nodo.key === 'umbral_aviso_precio_porcentaje') encontradas.push(nodo)
		Object.keys(nodo).forEach(k => buscar(nodo[k]))
	}
	buscar(modelo)

	assert.ok(encontradas.length >= 1, 'falta umbral_aviso_precio_porcentaje en models/user.js')
	assert.equal(encontradas[0].if_has_extencion, 'aviso_precio_compras')
	assert.match(encontradas[0].text, /Aviso de cambio de costo en compras/)
	assert.ok(Array.isArray(encontradas[0].descriptions) && encontradas[0].descriptions.length >= 1, 'lleva descripción')
})

test('CA18: la confirmación del escaneo lleva update_cost sólo en las filas que la persona tocó', () => {
	const modulo = cargar('components/provider/modals/orders/ScanInvoiceReview.vue', {
		'@/runtime_config': { env: {} },
	}).default

	const pedidos = []
	const esta = {
		uuid: 'abc-123',
		provider_order_id: 9,
		confirmando: false,
		va_a_guardar_factura: false,
		pasar_a_manual: false,
		factura: {},
		ivas: [],
		es_de_otro_proveedor: () => false,
		$api: {
			post: (url, cuerpo) => { pedidos.push({ url: url, cuerpo: cuerpo }); return new Promise(() => {}) },
		},
		articulos: [
			{ incluir: true, article_id: 1, nombre: 'Azucar', cantidad: 4, costo_unitario: 1500, update_cost: false },
			{ incluir: true, article_id: 2, nombre: 'Harina', cantidad: 3, costo_unitario: 1100 },
			{ incluir: true, article_id: 3, nombre: 'Aceite', cantidad: 2, costo_unitario: 900, update_cost: true },
			{ incluir: false, article_id: 4, nombre: 'Excluido', cantidad: 1, costo_unitario: 100, update_cost: false },
		],
	}

	modulo.methods.enviar_confirmacion.call(esta)

	assert.equal(pedidos.length, 1)
	assert.match(pedidos[0].url, /provider-order-scan\/abc-123\/confirmar$/)

	// Lo que viaja por el cable: las claves `undefined` no existen.
	const enviados = JSON.parse(JSON.stringify(pedidos[0].cuerpo.articulos))

	assert.equal(enviados.length, 3, 'la fila excluida no se manda')
	assert.equal(enviados[0].update_cost, false, 'la fila destildada manda update_cost = false')
	assert.equal('update_cost' in enviados[1], false, 'la fila que no se tocó no manda la clave (la API se comporta como hoy)')
	assert.equal(enviados[2].update_cost, true, 'la fila tildada a mano manda update_cost = true')
})

test('CA18: la revisión del escaneo muestra el aviso por fila y el interruptor sólo con la extensión', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src/components/provider/modals/orders/ScanInvoiceReview.vue'), 'utf8')

	assert.match(fuente, /RenglonAviso/, 'usa el mismo RenglonAviso que la carga manual')
	assert.match(fuente, /hasExtencion\(\s*['"]aviso_precio_compras['"]\s*\)/, 'todo va detrás de la extensión')
	assert.match(fuente, /update_cost/, 'tiene el interruptor "Actualizar costo" por fila')
	assert.match(fuente, /aviso_precios_compra\/pedir/, 'pide los avisos con el store')
})
