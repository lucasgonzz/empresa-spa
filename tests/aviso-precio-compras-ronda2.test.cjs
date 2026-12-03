// Misión aviso-precio-compras, ronda 2 (SPA): el estado del aviso no se mezcla ni se arrastra.
//
// Casos que rechazó la revisión:
//  - la compra y la revisión del escaneo escriben en el MISMO estado: cancelar el escaneo dejaba sus números en la
//    compra. Ahora cada una tiene el suyo (`por_articulo` para la compra, `escaneo.por_articulo` para el escaneo,
//    con las acciones `pedir` / `pedir_escaneo` y `limpiar_compra` / `limpiar_escaneo`);
//  - el estado nunca se vaciaba: una compra nueva (sin proveedor o sin renglones) mostraba los avisos de la anterior;
//  - un temporizador de 600 ms pendiente salía después de cambiar de compra y aplicaba avisos viejos;
//  - el resumen listaba todo lo que había en el store, no sólo los artículos presentes en la compra.
// Y el IVA: cada fila del pedido lleva el `iva_id` del renglón si lo tiene.
//
// Ejecutar con: node --test tests/aviso-precio-compras-ronda2.test.cjs
const { test, mock } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
const CARPETA = 'components/provider/components/orders/aviso-precios/'

/** Un pedido pendiente de axios, que se resuelve a mano. */
function respuesta_pendiente() {
	let resolver
	const promesa = new Promise(res => { resolver = res })
	return { promesa, resolver }
}

/** Carga el store con un axios falso que entrega, una por una, las respuestas pendientes. */
function store_con(pendientes) {
	const pedidos = []
	const axios = {
		defaults: {},
		post: (url, cuerpo) => {
			pedidos.push({ url: url, cuerpo: cuerpo })
			return pendientes[pedidos.length - 1].promesa
		},
	}
	const modulo = cargar('store/aviso_precios_compra.js', { 'axios': { __esModule: true, default: axios } })
	return { store: modulo.default, pedidos: pedidos }
}

/** Contexto de Vuex de mentira. */
function contexto(store) {
	const estado = JSON.parse(JSON.stringify(typeof store.state === 'function' ? store.state() : store.state))
	const ctx = {
		state: estado,
		commit: (nombre, valor) => {
			if (store.mutations && store.mutations[nombre]) {
				store.mutations[nombre](ctx.state, valor)
			}
		},
		dispatch: (nombre, valor) => store.actions[nombre](ctx, valor),
		rootState: {},
	}
	return ctx
}

function datos_de(article_id, variacion) {
	return {
		data: {
			umbral: 10,
			update_prices: 1,
			can_see_cost: true,
			rows: [{ article_id: article_id, variacion_porcentaje: variacion, supera_umbral: true, sentido: 'sube' }],
		},
	}
}

const PAYLOAD = { provider_id: 4, rows: [{ article_id: 1, cost: 1500, cost_in_dollars: 0 }] }

// ---------------------------------------------------------------- estados separados

test('R2: la compra y el escaneo tienen estado propio: lo del escaneo no aparece en la compra', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const del_escaneo = respuesta_pendiente()
	const { store, pedidos } = store_con([del_escaneo])
	const ctx = contexto(store)

	const p = store.actions.pedir_escaneo(ctx, PAYLOAD)
	mock.timers.tick(600)
	assert.equal(pedidos.length, 1)
	assert.match(pedidos[0].url, /provider-order\/price-warnings$/)

	del_escaneo.resolver(datos_de(1, 11.11))
	await p

	assert.equal(ctx.state.escaneo.por_articulo[1].variacion_porcentaje, 11.11, 'queda en el estado del escaneo')
	assert.deepEqual(ctx.state.por_articulo, {}, 'la compra no ve los avisos del escaneo')
})

test('R2: lo de la compra tampoco pisa al escaneo', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const de_la_compra = respuesta_pendiente()
	const { store } = store_con([de_la_compra])
	const ctx = contexto(store)

	const p = store.actions.pedir(ctx, PAYLOAD)
	mock.timers.tick(600)
	de_la_compra.resolver(datos_de(1, 11.11))
	await p

	assert.equal(ctx.state.por_articulo[1].variacion_porcentaje, 11.11)
	assert.deepEqual(ctx.state.escaneo.por_articulo, {})
})

test('R2: los pedidos de la compra y del escaneo no se juntan ni se descartan entre sí', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const a = respuesta_pendiente()
	const b = respuesta_pendiente()
	const { store, pedidos } = store_con([a, b])
	const ctx = contexto(store)

	const p_compra = store.actions.pedir(ctx, PAYLOAD)
	const p_escaneo = store.actions.pedir_escaneo(ctx, PAYLOAD)
	mock.timers.tick(600)

	assert.equal(pedidos.length, 2, 'dos pedidos, uno por contexto')

	a.resolver(datos_de(1, 11.11))
	b.resolver(datos_de(2, 5))
	await Promise.all([p_compra, p_escaneo])

	assert.ok(ctx.state.por_articulo[1], 'la compra aplicó su respuesta')
	assert.ok(ctx.state.escaneo.por_articulo[2], 'el escaneo aplicó la suya')
})

// ---------------------------------------------------------------- limpiar

test('R2: limpiar_compra vacía el estado y cancela el temporizador pendiente', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const primera = respuesta_pendiente()
	const { store, pedidos } = store_con([primera])
	const ctx = contexto(store)

	const p1 = store.actions.pedir(ctx, PAYLOAD)
	mock.timers.tick(600)
	primera.resolver(datos_de(1, 11.11))
	await p1
	assert.ok(ctx.state.por_articulo[1])

	// Un pedido nuevo queda esperando y la persona cambia de compra: ese pedido no tiene que salir.
	const pendiente = store.actions.pedir(ctx, PAYLOAD)
	mock.timers.tick(300)
	await store.actions.limpiar_compra(ctx)
	mock.timers.tick(1000)
	await pendiente

	assert.equal(pedidos.length, 1, 'el temporizador cancelado no manda nada')
	assert.deepEqual(ctx.state.por_articulo, {}, 'el estado quedó vacío')
})

test('R2: una respuesta que llega después de limpiar_compra se descarta', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const en_vuelo = respuesta_pendiente()
	const { store } = store_con([en_vuelo])
	const ctx = contexto(store)

	const p = store.actions.pedir(ctx, PAYLOAD)
	mock.timers.tick(600)

	await store.actions.limpiar_compra(ctx)

	en_vuelo.resolver(datos_de(1, 11.11))
	await p

	assert.deepEqual(ctx.state.por_articulo, {}, 'la respuesta vieja no revive avisos de la compra anterior')
})

test('R2: limpiar_escaneo vacía sólo el escaneo, cancela su temporizador y descarta lo que viene en camino', { timeout: 5000 }, async (t) => {
	mock.timers.enable({ apis: ['setTimeout'] })
	t.after(() => mock.timers.reset())

	const de_la_compra = respuesta_pendiente()
	const del_escaneo = respuesta_pendiente()
	const { store, pedidos } = store_con([de_la_compra, del_escaneo])
	const ctx = contexto(store)

	const p_compra = store.actions.pedir(ctx, PAYLOAD)
	mock.timers.tick(600)
	de_la_compra.resolver(datos_de(1, 11.11))
	await p_compra

	const p_escaneo = store.actions.pedir_escaneo(ctx, PAYLOAD)
	mock.timers.tick(600)
	assert.equal(pedidos.length, 2)

	await store.actions.limpiar_escaneo(ctx)

	del_escaneo.resolver(datos_de(2, 9))
	await p_escaneo

	assert.deepEqual(ctx.state.escaneo.por_articulo, {}, 'cancelar el escaneo no deja sus números')
	assert.ok(ctx.state.por_articulo[1], 'la compra conserva lo suyo')
})

// ---------------------------------------------------------------- orquestador de la compra

/** El componente de la compra, con sus imports lazy y mixins reemplazados. */
function orquestador() {
	return cargar('components/provider/components/orders/Index.vue', {
		'@/mixins/provider_order/models_to_show': { default: {} },
		'moment': {},
	}).default
}

/** Un `this` mínimo que registra los dispatch. */
function esta_compra(extra) {
	const despachos = []
	const esta = Object.assign({
		despachos: despachos,
		$store: {
			dispatch: (nombre, valor) => { despachos.push([nombre, valor]) },
			state: {
				provider_order: { model: { id: null, articles: [{ id: 1, name: 'Azucar' }] } },
				aviso_precios_compra: {
					por_articulo: {
						1: { article_id: 1, supera_umbral: true },
						2: { article_id: 2, supera_umbral: true },
					},
					umbral: 10,
				},
			},
		},
	}, extra || {})
	return esta
}

test('R2: cuando el pedido de la compra queda en null (sin proveedor o sin renglones) se limpian los avisos', () => {
	const componente = orquestador()
	const esta = esta_compra()

	componente.watch.pedido_de_avisos.handler.call(esta, null)

	assert.deepEqual(esta.despachos, [['aviso_precios_compra/limpiar_compra', undefined]])
})

test('R2: con pedido se pide, y no se limpia', () => {
	const componente = orquestador()
	const esta = esta_compra()
	const pedido = { provider_id: 4, rows: [] }

	componente.watch.pedido_de_avisos.handler.call(esta, pedido)

	assert.deepEqual(esta.despachos, [['aviso_precios_compra/pedir', pedido]])
})

test('R2: al cambiar de compra se limpia (y se cancela el temporizador que quedaba)', () => {
	const componente = orquestador()
	const esta = esta_compra()

	const observador = componente.watch['$store.state.provider_order.model']

	assert.equal(typeof observador, 'function', 'falta observar el cambio de compra')

	observador.call(esta)

	assert.deepEqual(esta.despachos, [['aviso_precios_compra/limpiar_compra', undefined]])
})

test('R2: el resumen sólo lista los artículos que están en la compra', () => {
	const componente = orquestador()
	const esta = esta_compra({ articulos_de_la_compra: [{ id: 1, name: 'Azucar' }] })

	const avisos = componente.computed.avisos_de_la_compra.call(esta)

	assert.deepEqual(avisos.map(aviso => aviso.article_id), [1], 'el aviso del artículo 2 (que no está en la compra) no aparece')
})

// ---------------------------------------------------------------- revisión del escaneo

/** La revisión del escaneo cargada como en el test de la ronda 1. */
function revision() {
	return cargar('components/provider/modals/orders/ScanInvoiceReview.vue', { '@/runtime_config': { env: {} } }).default
}

test('R2: la revisión del escaneo pide y limpia en SU contexto, nunca en el de la compra', () => {
	const componente = revision()
	const despachos = []
	const esta = { $store: { dispatch: (nombre, valor) => { despachos.push([nombre, valor]) } } }
	const pedido = { provider_id: 4, rows: [] }

	componente.watch.pedido_de_avisos.handler.call(esta, pedido)
	componente.watch.pedido_de_avisos.handler.call(esta, null)

	assert.deepEqual(despachos, [
		['aviso_precios_compra/pedir_escaneo', pedido],
		['aviso_precios_compra/limpiar_escaneo', undefined],
	])
})

test('R2: la fila de la revisión lee el aviso del estado del escaneo', () => {
	const componente = revision()
	const esta = {
		$store: { state: { aviso_precios_compra: {
			por_articulo: { 7: { article_id: 7, variacion_porcentaje: 99 } },
			escaneo: { por_articulo: { 7: { article_id: 7, variacion_porcentaje: 11.11 } } },
		} } },
	}

	assert.equal(componente.methods.aviso_de.call(esta, { article_id: 7 }).variacion_porcentaje, 11.11)
})

test('R2: cancelar o cerrar la revisión limpia los avisos del escaneo', () => {
	const componente = revision()
	const despachos = []
	const esta = { $store: { dispatch: (nombre, valor) => { despachos.push([nombre, valor]) } } }

	assert.equal(typeof componente.methods.limpiar_avisos_del_escaneo, 'function')

	componente.methods.limpiar_avisos_del_escaneo.call(esta)

	assert.deepEqual(despachos, [['aviso_precios_compra/limpiar_escaneo', undefined]])

	const fuente = fs.readFileSync(path.join(raiz, 'src/components/provider/modals/orders/ScanInvoiceReview.vue'), 'utf8')

	assert.match(fuente, /@hidden="limpiar_avisos_del_escaneo"/, 'el modal limpia al ocultarse')
})

// ---------------------------------------------------------------- IVA por renglón

test('R2: las filas del pedido llevan el iva_id del renglón cuando lo tiene', () => {
	const { filas_de_compra, filas_de_escaneo } = cargar(CARPETA + 'pedido_de_avisos.js')

	const de_compra = filas_de_compra([
		{ id: 1, pivot: { cost: 1105, cost_in_dollars: 0, iva_id: 3 } },
		{ id: 2, pivot: { cost: 900, cost_in_dollars: 0, iva_id: null } },
		{ id: 3, pivot: { cost: 800 } },
	])

	assert.deepEqual(JSON.parse(JSON.stringify(de_compra)), [
		{ article_id: 1, cost: 1105, cost_in_dollars: 0, iva_id: 3 },
		{ article_id: 2, cost: 900, cost_in_dollars: 0 },
		{ article_id: 3, cost: 800, cost_in_dollars: 0 },
	])

	const de_escaneo = filas_de_escaneo([
		{ incluir: true, article_id: 1, costo_unitario: 1105, iva_id: 3 },
		{ incluir: true, article_id: 2, costo_unitario: 900, iva_id: null },
	])

	assert.deepEqual(JSON.parse(JSON.stringify(de_escaneo)), [
		{ article_id: 1, cost: 1105, cost_in_dollars: 0, iva_id: 3 },
		{ article_id: 2, cost: 900, cost_in_dollars: 0 },
	])
})
