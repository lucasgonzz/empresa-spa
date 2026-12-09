// Misión iva-posicion-fiscal-pv, ronda 2: la barra de punto de venta se muestra con un solo punto de
// venta, y si la clave elegida ya no está en la lista recargada (o la lista queda vacía) el store vuelve
// a "Todos" y pide de nuevo la posición fiscal. Archivo aparte del de aceptación.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Los submódulos del store (importan axios y la config de runtime) se reemplazan por vacíos: acá solo
// se prueba el store de reportes.
const SUBMODULOS = {
	'@/runtime_config': { env: () => '' },
	'@/store/reportes/article_performance': { __esModule: true, default: {} },
	'@/store/reportes/font': { __esModule: true, default: {} },
	'@/store/reportes/article_purchase': { __esModule: true, default: {} },
}

const CLAVE = '20111111112-7'
const CUIT = '20111111112'

/**
 * Carga el store de reportes con un axios falso cuyo get() responde lo que diga `responder`.
 *
 * @param {Function} responder (url, config) => Promise
 * @returns {{modulo: object, pedidos: Array}}
 */
function cargar_store(responder) {
	const pedidos = []
	const axios = {
		defaults: {},
		get: (url, config) => {
			pedidos.push({ url: url, config: config })
			return responder(url, config)
		},
	}
	const modulo = cargar('store/reportes/index.js', Object.assign({
		axios: { __esModule: true, default: axios },
		moment: require('moment'),
	}, SUBMODULOS))
	return { modulo: modulo, pedidos: pedidos }
}

/**
 * Contexto de Vuex de mentira: las mutaciones del módulo se aplican de verdad sobre el state; los
 * commits con namespace de otro módulo (`auth/...`, con `{root: true}`) se anotan en `registro`.
 */
function contexto(store) {
	const registro = []
	const ctx = {
		state: JSON.parse(JSON.stringify(store.default.state)),
		registro: registro,
		commit: (nombre, valor, opciones) => {
			if (nombre.indexOf('/') >= 0) {
				registro.push({ nombre: nombre, valor: valor, root: !!(opciones && opciones.root) })
				return
			}
			assert.ok(store.default.mutations[nombre], 'Falta la mutación ' + nombre)
			store.default.mutations[nombre](ctx.state, valor)
		},
		dispatch: (nombre, valor) => store.default.actions[nombre](ctx, valor),
		rootState: {},
	}
	return ctx
}


const fs = require('node:fs')
const path = require('node:path')

const UNO = { clave: CLAVE, cuit: CUIT, punto_venta: 7, nombre: 'Emisor 7', etiqueta: 'Punto de venta 0007', configurado: true }
const OTRO = { clave: '20111111112-3', cuit: CUIT, punto_venta: 3, nombre: 'Emisor 3', etiqueta: 'Punto de venta 0003', configurado: true }

/** Responde la lista de puntos de venta y, a la posición fiscal, un objeto cualquiera. */
function responder_con(lista) {
	return (url) => url.indexOf('puntos-de-venta') >= 0
		? Promise.resolve({ data: { puntos_de_venta: lista } })
		: Promise.resolve({ data: { posicion_fiscal: {} } })
}

test('la barra de punto de venta se muestra desde un solo punto de venta (visible: >= 1)', () => {
	const fuente = fs.readFileSync(path.join(__dirname, '..', 'src/components/reportes/components/posicion-fiscal/SelectorPuntoVenta.vue'), 'utf8')
	assert.ok(/return this\.puntos\.length >= 1/.test(fuente), 'visible tiene que ser puntos.length >= 1')
	assert.ok(!/puntos\.length >= 2/.test(fuente), 'No puede quedar el umbral de dos puntos')
})

test('getPuntosDeVenta con la clave elegida vigente no la toca ni recarga la posición', () => {
	const { modulo, pedidos } = cargar_store(responder_con([OTRO, UNO]))
	const ctx = contexto(modulo)
	ctx.state.punto_venta_clave = CLAVE
	return modulo.default.actions.getPuntosDeVenta(ctx).then(() => {
		assert.equal(ctx.state.punto_venta_clave, CLAVE)
		assert.equal(pedidos.length, 1, 'Sólo el pedido de la lista')
	})
})

test('getPuntosDeVenta con la clave elegida fuera de la lista vuelve a Todos y recarga la posición', () => {
	const { modulo, pedidos } = cargar_store(responder_con([OTRO]))
	const ctx = contexto(modulo)
	ctx.state.punto_venta_clave = CLAVE
	return modulo.default.actions.getPuntosDeVenta(ctx).then(() => {
		assert.equal(ctx.state.punto_venta_clave, '')
		assert.ok(pedidos.some(p => p.url === 'api/reportes/posicion-fiscal'), 'Vuelve a pedir la posición fiscal sin filtro')
	})
})

test('getPuntosDeVenta con lista vacía resetea la clave aunque la barra se oculte', () => {
	const { modulo } = cargar_store(responder_con([]))
	const ctx = contexto(modulo)
	ctx.state.punto_venta_clave = CLAVE
	return modulo.default.actions.getPuntosDeVenta(ctx).then(() => {
		assert.deepEqual(ctx.state.puntos_de_venta, [])
		assert.equal(ctx.state.punto_venta_clave, '')
	})
})

test('getPuntosDeVenta sin clave elegida no pide la posición de más', () => {
	const { modulo, pedidos } = cargar_store(responder_con([]))
	const ctx = contexto(modulo)
	return modulo.default.actions.getPuntosDeVenta(ctx).then(() => {
		assert.equal(pedidos.length, 1)
	})
})
