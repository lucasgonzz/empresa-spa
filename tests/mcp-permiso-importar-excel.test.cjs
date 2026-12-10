// Misión mcp-listas-excel (CA14): el permiso «Puede importar Excel» de la conexión MCP se guarda desde
// el store. La acción `cambiarPermisoImportarExcelMcp(puede)` hace PUT /api/mcp/conexion/permisos con
// { puede_importar_excel: <bool> }, deja en `state.mcp_conexion` la respuesta del API y, si el pedido
// falla, rechaza la promesa SIN tocar la ficha que ya estaba.
//
// Mismo patrón que tests/agentes-asistente.test.cjs: se carga el store real con un axios de mentira
// (sin red) y se ejecutan las acciones contra un contexto que reproduce commit/dispatch de Vuex.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/**
 * Arma el store de ai_chat con el axios de mentira que recibe y un contexto mínimo de Vuex.
 *
 * @param {object} axios Implementación falsa (put/get/post/delete) de lo que usa el store.
 * @returns {object} { contexto, store }: el contexto que reciben las acciones y el store cargado.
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

// La ficha de una conexión viva, como la devuelve GET api/mcp/conexion desde esta misión.
const FICHA_APAGADA = {
	activa: true,
	nombre: 'mcp',
	creada_at: '2026-12-10T10:00:00-03:00',
	ultimo_uso_at: null,
	url: 'https://api.test/api/mcp',
	puede_importar_excel: false,
}

test('el store tiene la acción cambiarPermisoImportarExcelMcp', () => {
	const { store } = contexto_con({})
	assert.equal(typeof store.actions.cambiarPermisoImportarExcelMcp, 'function')
})

test('prender el permiso hace PUT /api/mcp/conexion/permisos y deja la respuesta en la ficha', async () => {
	const pedidos = []
	const { contexto: ctx } = contexto_con({
		put(url, datos, opciones) {
			pedidos.push({ url: url, datos: datos, opciones: opciones })
			return Promise.resolve({ data: Object.assign({}, FICHA_APAGADA, { puede_importar_excel: true }) })
		},
	})
	ctx.commit('setMcpConexion', Object.assign({}, FICHA_APAGADA))

	await ctx.dispatch('cambiarPermisoImportarExcelMcp', true)

	assert.equal(pedidos.length, 1, 'tiene que hacer un solo pedido')
	assert.equal(pedidos[0].url, '/api/mcp/conexion/permisos')
	assert.deepEqual(pedidos[0].datos, { puede_importar_excel: true })
	// Como el resto de las acciones de la conexión: sin el toast genérico y sin la cancelación por navegación.
	assert.equal(pedidos[0].opciones.skip_global_error_event, true)
	assert.equal(pedidos[0].opciones.skip_navigation_cancel, true)
	assert.equal(ctx.state.mcp_conexion.puede_importar_excel, true)
	assert.equal(ctx.state.mcp_conexion.activa, true)
})

test('apagar el permiso manda false y la ficha queda apagada', async () => {
	const pedidos = []
	const { contexto: ctx } = contexto_con({
		put(url, datos) {
			pedidos.push({ url: url, datos: datos })
			return Promise.resolve({ data: Object.assign({}, FICHA_APAGADA, { puede_importar_excel: false }) })
		},
	})
	ctx.commit('setMcpConexion', Object.assign({}, FICHA_APAGADA, { puede_importar_excel: true }))

	await ctx.dispatch('cambiarPermisoImportarExcelMcp', false)

	assert.deepEqual(pedidos[0].datos, { puede_importar_excel: false })
	assert.equal(ctx.state.mcp_conexion.puede_importar_excel, false)
})

test('el valor viaja siempre como booleano, aunque la pantalla mande otra cosa', async () => {
	const enviados = []
	const { contexto: ctx } = contexto_con({
		put(url, datos) {
			enviados.push(datos.puede_importar_excel)
			return Promise.resolve({ data: Object.assign({}, FICHA_APAGADA) })
		},
	})
	ctx.commit('setMcpConexion', Object.assign({}, FICHA_APAGADA))

	await ctx.dispatch('cambiarPermisoImportarExcelMcp', 1)
	await ctx.dispatch('cambiarPermisoImportarExcelMcp', 0)

	assert.deepEqual(enviados, [true, false])
})

test('si el pedido falla, la promesa se rechaza y la ficha queda como estaba', async () => {
	const error = new Error('Request failed with status code 403')
	const { contexto: ctx } = contexto_con({
		put() { return Promise.reject(error) },
	})
	ctx.commit('setMcpConexion', Object.assign({}, FICHA_APAGADA))
	const antes = JSON.stringify(ctx.state.mcp_conexion)

	await assert.rejects(ctx.dispatch('cambiarPermisoImportarExcelMcp', true), error)

	assert.equal(JSON.stringify(ctx.state.mcp_conexion), antes, 'un error no puede tocar la ficha')
})
