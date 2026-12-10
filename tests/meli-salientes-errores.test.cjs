// Misión meli-salientes-errores: Mercado Libre → Publicaciones (salientes). Texto y color del estado,
// listado del día paginado y modo "errores de todas las fechas". Store y Vuex reales; se reemplaza
// solo el transporte HTTP.
// Ejecutar: node --test tests/meli-salientes-errores.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const Vuex = require('vuex')
const moment = require('moment')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')
Vue.use(Vuex)

/**
 * Arma el store real de publicaciones salientes con un axios falso que guarda cada pedido para
 * resolverlo a mano.
 *
 * @returns {{store: object, estado: object, pedidos: Array}}
 */
function preparar() {
	const pedidos = []
	const axios = { defaults: {} }
	for (const metodo of ['get', 'post']) {
		axios[metodo] = (url, cuerpo) => new Promise((resolve, reject) => {
			pedidos.push({ metodo, url, cuerpo, resolve, reject })
		})
	}
	const mocks = {
		axios: { __esModule: true, default: axios },
		'@/runtime_config': { env: () => 'http://api.test' },
		moment: { __esModule: true, default: moment },
		'@/common-vue/mixins/generals': { __esModule: true, default: { methods: {
			routeString: nombre => nombre.replace(/_/g, '-'), plural: nombre => nombre,
		} } },
	}
	const base = cargar('store/__base_store.js', mocks)
	const modulo = cargar('store/sync_to_meli_article.js', Object.assign({ '@/store/__base_store': base }, mocks)).default
	const store = new Vuex.Store({ modules: {
		sync_to_meli_article: modulo,
		auth: { namespaced: true, mutations: { setLoading() {}, setMessage() {} } },
	} })
	const estado = store.state.sync_to_meli_article
	estado.from_date = '2026-12-10'
	const despachar = (accion, payload) => store.dispatch('sync_to_meli_article/' + accion, payload)
	return { store, estado, pedidos, despachar }
}

/** Resuelve un pedido con un paginador de Laravel. */
function responder_pagina(pedido, filas, total, pagina = 1) {
	pedido.resolve({ data: { models: { data: filas, total, last_page: Math.max(1, Math.ceil(total / 50)), current_page: pagina } } })
}
const avanzar = () => new Promise(resolve => setImmediate(resolve))
const ultimo = pedidos => pedidos[pedidos.length - 1]
const URL_ERRORES = '/api/sync-to-meli-article/errores-vigentes?per_page=50&page='

test('texto y color del estado', () => {
	const { texto_estado_sync_meli, clase_color_sync_meli } = cargar('utils/estado_sync_meli.js')

	assert.equal(texto_estado_sync_meli({ status: 'error', error_corregido: true }), 'Error corregido')
	assert.equal(texto_estado_sync_meli({ status: 'error', error_corregido: false }), 'Con error')
	assert.equal(texto_estado_sync_meli({ status: 'error' }), 'Con error')
	assert.equal(texto_estado_sync_meli({ status: 'exitosa' }), 'Actualizada')
	assert.equal(texto_estado_sync_meli({ status: 'exitosa', error_message: 'Aviso: no se pudo el precio.' }), 'Con aviso')
	assert.equal(texto_estado_sync_meli({ status: 'pendiente' }), 'En cola')
	assert.equal(texto_estado_sync_meli({ status: 'en_progreso' }), 'Enviando')
	assert.equal(texto_estado_sync_meli(null), '')

	assert.equal(clase_color_sync_meli({ status: 'error', error_corregido: true }), 'sync-meli-primary')
	assert.equal(clase_color_sync_meli({ status: 'error' }), 'sync-meli-danger')
	assert.equal(clase_color_sync_meli({ status: 'exitosa' }), 'sync-meli-success')
	assert.equal(clase_color_sync_meli({ status: 'terminado' }), 'sync-meli-success')
	assert.equal(clase_color_sync_meli({ status: 'pendiente' }), 'sync-meli-warning')
	assert.equal(clase_color_sync_meli({ status: 'en_progreso' }), 'sync-meli-warning')
})

test('getModels pide el día paginado', async () => {
	const { estado, pedidos, despachar } = preparar()

	despachar('getModels')
	await avanzar()
	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].url, '/api/sync-to-meli-article/from-date/2026-12-10?per_page=50&page=1')

	responder_pagina(pedidos[0], [{ id: 1 }], 120)
	await avanzar()
	assert.equal(estado.paginado_por_fecha, true)
	assert.equal(estado.total_filter_results, 120)
	assert.equal(estado.models.length, 1)
})

test('modo errores: entrar y paginar', async () => {
	const { estado, pedidos, despachar } = preparar()
	estado.is_filtered = true
	estado.filtered = [{ id: 99 }]

	despachar('ver_errores_vigentes')
	await avanzar()
	assert.equal(ultimo(pedidos).url, URL_ERRORES + 1)
	responder_pagina(ultimo(pedidos), [{ id: 5 }, { id: 4 }], 60)
	await avanzar()

	assert.equal(estado.modo_errores, true)
	assert.deepEqual(estado.models.map(model => model.id), [5, 4])
	assert.equal(estado.is_filtered, false)
	assert.deepEqual(estado.filtered, [])
	assert.equal(estado.total_filter_results, 60)
	assert.equal(estado.paginado_por_fecha, true)
	assert.equal(estado.loading, false)

	// La tabla común escribe la página y despacha cambiar_pagina_por_fecha.
	estado.filter_page = 2
	despachar('cambiar_pagina_por_fecha')
	await avanzar()
	assert.equal(ultimo(pedidos).url, URL_ERRORES + 2)
	responder_pagina(ultimo(pedidos), [{ id: 3 }], 60, 2)
	await avanzar()
	assert.equal(estado.modo_errores, true)
	assert.deepEqual(estado.models.map(model => model.id), [3])
	assert.equal(estado.filter_page, 2)
})

test('modo errores: salir cambiando de día o buscando', async () => {
	const { estado, pedidos, despachar } = preparar()

	despachar('ver_errores_vigentes')
	await avanzar()
	responder_pagina(ultimo(pedidos), [{ id: 5 }], 1)
	await avanzar()
	assert.equal(estado.modo_errores, true)

	despachar('getModels')
	await avanzar()
	assert.equal(estado.modo_errores, false)
	assert.match(ultimo(pedidos).url, /from-date\/2026-12-10/)

	despachar('ver_errores_vigentes')
	await avanzar()
	assert.equal(estado.modo_errores, true)
	despachar('runGlobalSearch', { query_value: 'taladro', props: ['error_message'], page: 1 })
	await avanzar()
	assert.equal(estado.modo_errores, false)

	// Fuera del modo, cambiar de página vuelve a pedir el día.
	estado.filter_page = 2
	despachar('cambiar_pagina_por_fecha')
	await avanzar()
	assert.equal(ultimo(pedidos).url, '/api/sync-to-meli-article/from-date/2026-12-10?per_page=50&page=2')
})

test('modo errores: la respuesta que llega tarde se descarta', async () => {
	const { estado, pedidos, despachar } = preparar()

	despachar('ver_errores_vigentes')
	await avanzar()
	const de_errores = ultimo(pedidos)
	despachar('getModels')
	await avanzar()
	responder_pagina(ultimo(pedidos), [{ id: 1 }], 1)
	await avanzar()

	responder_pagina(de_errores, [{ id: 5 }], 1)
	await avanzar()
	assert.deepEqual(estado.models.map(model => model.id), [1])
	assert.equal(estado.modo_errores, false)
})

test('get_resumen guarda los dos números de las tarjetas', async () => {
	const { estado, pedidos, despachar } = preparar()

	despachar('get_resumen')
	await avanzar()
	assert.equal(ultimo(pedidos).url, '/api/sync-to-meli-article/resumen')
	ultimo(pedidos).resolve({ data: { resumen: { errores_vigentes: 4, publicaciones_sincronizadas: 7 } } })
	await avanzar()
	assert.deepEqual(estado.resumen_salientes, { errores_vigentes: 4, publicaciones_sincronizadas: 7 })
})
