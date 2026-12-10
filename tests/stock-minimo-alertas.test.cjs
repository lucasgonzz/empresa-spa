// Alertas de stock mínimo a medida (misión stock-minimo-alertas-e-import, cliente 17), lado SPA:
//  - el filtro «Ver los que no avisan» (`solo_apagados`) es local a la solapa Alertas: el modal de inicio
//    es de sólo lectura y nunca lo hereda;
//  - alternar «Avisar» o editar un mínimo al salir del campo hace un guardado parcial persistente
//    (PUT al artículo), con `stock_min: null` si el mínimo quedó en blanco y con la dirección de origen
//    (`address_id`: null = mínimo general, número = mínimo de esa sucursal).
// Sin red: `axios` es un falso que registra lo que se le pide.
//
// Ejecutar con: node --test tests/stock-minimo-alertas.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const URL_LISTA = '/api/inventory-performance/articles-stock-minimo'
const CARPETA_ALERTAS = 'components/alertas/components/lista-de-alertas-table/stock-minimo/'

/** Carga el store real con un axios falso y el factory base reducido a las opciones propias del store. */
function store_con(responder) {
	const pedidos = []
	const registrar = (metodo, url, cuerpo, config) => {
		pedidos.push({ metodo: metodo, url: url, cuerpo: cuerpo, config: config })
		return responder(metodo, url, cuerpo, config)
	}
	const axios = {
		defaults: {},
		get: (url, config) => registrar('get', url, undefined, config),
		put: (url, cuerpo, config) => registrar('put', url, cuerpo, config),
		post: (url, cuerpo, config) => registrar('post', url, cuerpo, config),
	}
	const modulo = cargar('store/inventory_performance.js', {
		'axios': { __esModule: true, default: axios },
		'@/store/__base_store': { __esModule: true, default: opciones => opciones },
	})
	return { store: modulo.default, pedidos: pedidos }
}

/** Contexto de Vuex de mentira: commit aplica la mutación y dispatch ejecuta la acción del mismo store. */
function contexto(store) {
	const ctx = {
		state: JSON.parse(JSON.stringify(typeof store.state === 'function' ? store.state() : store.state)),
		commit: (nombre, valor) => {
			assert.ok(store.mutations[nombre], 'falta la mutación ' + nombre)
			store.mutations[nombre](ctx.state, valor)
		},
		dispatch: (nombre, valor) => {
			assert.ok(store.actions[nombre], 'falta la acción ' + nombre)
			return store.actions[nombre](ctx, valor)
		},
		rootState: {},
	}
	return ctx
}

const LISTA_VACIA = { data: { models: { data: [], total: 0 }, scope: null, summary: null } }
const GUARDADO_OK = { data: { model: { id: 7 }, en_alerta: true } }

function responder_siempre_ok(metodo) {
	return Promise.resolve(metodo === 'put' ? GUARDADO_OK : LISTA_VACIA)
}

test('el filtro «Ver los que no avisan» arranca apagado y, prendido, pide solo_apagados=1 desde la página 1', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)
	assert.equal(ctx.state.solo_apagados, false)

	ctx.commit('set_page', 3)
	ctx.commit('set_solo_apagados', true)
	assert.equal(ctx.state.solo_apagados, true)
	assert.equal(ctx.state.page, 1, 'al cambiar de filtro se vuelve a la primera página')

	await ctx.dispatch('get_articles_stock_minimo')
	assert.equal(pedidos[0].url, URL_LISTA)
	assert.equal(pedidos[0].config.params.solo_apagados, 1)
})

test('con el filtro apagado el pedido de la lista no manda solo_apagados', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)
	ctx.commit('set_solo_apagados', true)
	ctx.commit('set_solo_apagados', false)
	await ctx.dispatch('get_articles_stock_minimo')
	assert.ok(!pedidos[0].config.params.solo_apagados)
})

test('el modal de inicio no hereda el filtro de la solapa Alertas: al abrirse/cerrarse lo limpia y pide la lista normal', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)
	ctx.commit('set_solo_apagados', true)

	const modal = cargar('components/common/ArticlesStockMinimo.vue').default
	const contexto_del_modal = {
		$store: {
			commit: (nombre, valor) => ctx.commit(nombre.replace('inventory_performance/', ''), valor),
			dispatch: nombre => ctx.dispatch(nombre.replace('inventory_performance/', '')),
		},
	}
	modal.methods.resetear_filtro_stock_minimo.call(contexto_del_modal)
	await Promise.resolve()

	assert.equal(ctx.state.solo_apagados, false)
	assert.equal(pedidos.length, 1)
	assert.ok(!pedidos[0].config.params.solo_apagados, 'el modal de inicio es de sólo lectura de los que avisan')
})

test('apagar «Avisar» guarda de forma parcial y persistente: sólo alertar_stock_minimo, sin tocar el mínimo', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)

	await ctx.dispatch('guardar_stock_minimo_alerta', { article_id: 7, address_id: null, alertar_stock_minimo: false })

	const guardados = pedidos.filter(p => p.metodo === 'put')
	assert.equal(guardados.length, 1)
	assert.equal(guardados[0].url, URL_LISTA + '/7')
	assert.equal(guardados[0].cuerpo.alertar_stock_minimo, false)
	assert.ok(!('stock_min' in guardados[0].cuerpo), 'clave ausente = el mínimo no se toca')
})

test('reactivar «Avisar» desde el filtro de los que no avisan manda alertar_stock_minimo=true', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)
	ctx.commit('set_solo_apagados', true)

	await ctx.dispatch('guardar_stock_minimo_alerta', { article_id: 9, address_id: null, alertar_stock_minimo: true })

	const guardado = pedidos.find(p => p.metodo === 'put')
	assert.equal(guardado.url, URL_LISTA + '/9')
	assert.equal(guardado.cuerpo.alertar_stock_minimo, true)
})

test('editar el mínimo general guarda stock_min con address_id null (origen general)', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)

	await ctx.dispatch('guardar_stock_minimo_alerta', { article_id: 7, address_id: null, stock_min: 2 })

	const guardado = pedidos.find(p => p.metodo === 'put')
	assert.equal(guardado.cuerpo.stock_min, 2)
	assert.equal(guardado.cuerpo.address_id, null)
	assert.ok(!('alertar_stock_minimo' in guardado.cuerpo))
})

test('editar el mínimo de una sucursal guarda stock_min con el address_id de esa fila', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)

	await ctx.dispatch('guardar_stock_minimo_alerta', { article_id: 7, address_id: 12, stock_min: 4 })

	const guardado = pedidos.find(p => p.metodo === 'put')
	assert.equal(guardado.cuerpo.stock_min, 4)
	assert.equal(guardado.cuerpo.address_id, 12)
})

test('un mínimo en blanco se guarda como null (no como 0) y conserva la dirección de origen', async () => {
	const { store, pedidos } = store_con(responder_siempre_ok)
	const ctx = contexto(store)

	await ctx.dispatch('guardar_stock_minimo_alerta', { article_id: 7, address_id: 12, stock_min: '' })

	const guardado = pedidos.find(p => p.metodo === 'put')
	assert.strictEqual(guardado.cuerpo.stock_min, null)
	assert.strictEqual(guardado.cuerpo.address_id, 12)
})

test('el campo del mínimo guarda al salir del campo (blur/change), no en cada tecla', () => {
	const archivo = path.join(__dirname, '..', 'src', CARPETA_ALERTAS, 'StockMinimoEditable.vue')
	assert.ok(fs.existsSync(archivo), 'falta el componente StockMinimoEditable.vue')
	const fuente = fs.readFileSync(archivo, 'utf8')
	assert.match(fuente, /@(blur|change)\b|v-on:(blur|change)\b/)
	assert.doesNotMatch(fuente, /@input="[^"]*guardar/)
})
