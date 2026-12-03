// Misión iva-posicion-fiscal-pv, criterios CA10 y CA11 (store de reportes): la Posición Fiscal manda la
// moneda de la barra y, si se eligió un punto de venta de ARCA, `punto_venta` y `cuit`; la lista de
// puntos de venta se pide a su ruta; el detalle de IVA débito y de notas de crédito respeta el punto de
// venta; y la acción de exportar a Excel pide el blob con los mismos parámetros que la pantalla y
// maneja el indicador global de carga y el error 422.
//
// Contrato de nombres que este test fija (el store de hoy no los tiene):
//   state.punto_venta_clave   '' = Todos; si no, 'CUIT-PUNTO' (por ejemplo '20111111112-7')
//   state.puntos_de_venta     lista que devuelve GET api/reportes/posicion-fiscal/puntos-de-venta
//   mutations setPuntoVentaClave y setPuntosDeVenta
//   actions   getPuntosDeVenta y exportarPosicionFiscal
// Lo que se ve en pantalla (barra, leyendas, avisos, botón) lo mira el Coordinador (§9 del plan).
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

/** Pone el state como lo deja la pantalla: noviembre de 2031, moneda y punto de venta elegidos. */
function elegir(ctx, moneda, clave) {
	ctx.state.rango_temporal = 'rango-de-fechas'
	ctx.state.mes_inicio = '2031-11-01'
	ctx.state.mes_fin = '2031-11-30'
	ctx.state.moneda = moneda
	ctx.state.punto_venta_clave = clave
}

test('CA10 getPosicionFiscal manda la moneda de la barra (hoy no la manda)', () => {
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: { posicion_fiscal: { ok: 1 } } }))
	const ctx = contexto(modulo)
	elegir(ctx, 'dolares', '')
	return modulo.default.actions.getPosicionFiscal(ctx).then(() => {
		assert.equal(pedidos[0].url, 'api/reportes/posicion-fiscal')
		assert.equal(pedidos[0].config.params.moneda, 'dolares')
		assert.equal(pedidos[0].config.params.desde, '2031-11-01')
		assert.equal(pedidos[0].config.params.hasta, '2031-11-30')
	})
})

test('CA10 getPosicionFiscal con punto de venta elegido manda punto_venta y cuit', () => {
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: { posicion_fiscal: { ok: 1 } } }))
	const ctx = contexto(modulo)
	elegir(ctx, 'consolidado', CLAVE)
	return modulo.default.actions.getPosicionFiscal(ctx).then(() => {
		const params = pedidos[0].config.params
		assert.equal(String(params.punto_venta), '7')
		assert.equal(String(params.cuit), CUIT)
		assert.equal(params.moneda, 'consolidado')
	})
})

test('CA10 getPosicionFiscal sin punto de venta (Todos) no manda punto_venta ni cuit', () => {
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: { posicion_fiscal: { ok: 1 } } }))
	const ctx = contexto(modulo)
	elegir(ctx, 'pesos', '')
	return modulo.default.actions.getPosicionFiscal(ctx).then(() => {
		const params = pedidos[0].config.params
		assert.ok(!('punto_venta' in params), 'Con "Todos" no se manda punto_venta')
		assert.ok(!('cuit' in params), 'Con "Todos" no se manda cuit')
		assert.equal(params.moneda, 'pesos')
	})
})

test('CA10 getPuntosDeVenta pide la lista a su ruta y llena el state', () => {
	const lista = [
		{ clave: '20111111112-3', cuit: CUIT, punto_venta: 3, nombre: 'Emisor 3', etiqueta: 'Punto de venta 0003', configurado: true },
		{ clave: CLAVE, cuit: CUIT, punto_venta: 7, nombre: 'Emisor 7', etiqueta: 'Punto de venta 0007', configurado: true },
	]
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: { puntos_de_venta: lista } }))
	const ctx = contexto(modulo)
	assert.equal(typeof modulo.default.actions.getPuntosDeVenta, 'function', 'Falta la acción getPuntosDeVenta')
	return modulo.default.actions.getPuntosDeVenta(ctx).then(() => {
		assert.equal(pedidos[0].url, 'api/reportes/posicion-fiscal/puntos-de-venta')
		assert.deepEqual(ctx.state.puntos_de_venta, lista)
	})
})

test('CA10 getDetalle de iva_debito e iva_notas_credito manda el punto de venta; ventas_brutas e iva_credito no', () => {
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: { total: 0, registros: [], paginacion: {} } }))
	const ctx = contexto(modulo)
	elegir(ctx, 'consolidado', CLAVE)

	// El pedido se registra al llamar a la acción (axios.get corre de forma sincrónica).
	modulo.default.actions.getDetalle(ctx, { concepto: 'iva_debito' })
	modulo.default.actions.getDetalle(ctx, { concepto: 'iva_notas_credito' })
	modulo.default.actions.getDetalle(ctx, { concepto: 'ventas_brutas' })
	modulo.default.actions.getDetalle(ctx, { concepto: 'iva_credito' })

	const por_concepto = {}
	pedidos.forEach(pedido => {
		assert.equal(pedido.url, 'api/reportes/detalle')
		por_concepto[pedido.config.params.concepto] = pedido.config.params
	})

	assert.equal(String(por_concepto.iva_debito.punto_venta), '7')
	assert.equal(String(por_concepto.iva_debito.cuit), CUIT)
	assert.equal(String(por_concepto.iva_notas_credito.punto_venta), '7')
	assert.equal(String(por_concepto.iva_notas_credito.cuit), CUIT)
	assert.ok(!('punto_venta' in por_concepto.ventas_brutas), 'ventas_brutas no tiene punto de venta')
	assert.ok(!('punto_venta' in por_concepto.iva_credito), 'iva_credito es del negocio entero')
	assert.ok(!('cuit' in por_concepto.iva_credito))
})

/** true si `valor` es `objetivo` o lo trae como propiedad directa (la forma exacta de la respuesta la elige quien implemente). */
function contiene(valor, objetivo) {
	if (valor === objetivo) {
		return true
	}
	if (valor && typeof valor === 'object') {
		return Object.keys(valor).some(clave => valor[clave] === objetivo)
	}
	return false
}

test('CA11 exportarPosicionFiscal pide el blob con los mismos params que la pantalla y maneja la carga', () => {
	const blob = new Blob(['xlsx'])
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: blob, headers: {} }))
	const ctx = contexto(modulo)
	elegir(ctx, 'dolares', CLAVE)
	assert.equal(typeof modulo.default.actions.exportarPosicionFiscal, 'function', 'Falta la acción exportarPosicionFiscal')

	const promesa = modulo.default.actions.exportarPosicionFiscal(ctx)

	// Antes de la respuesta: indicador global de carga encendido con su mensaje (commits root).
	assert.equal(pedidos[0].url, 'api/reportes/posicion-fiscal/exportar')
	assert.equal(pedidos[0].config.responseType, 'blob')
	const params = pedidos[0].config.params
	assert.equal(params.desde, '2031-11-01')
	assert.equal(params.hasta, '2031-11-30')
	assert.equal(params.moneda, 'dolares')
	assert.equal(String(params.punto_venta), '7')
	assert.equal(String(params.cuit), CUIT)
	assert.deepEqual(ctx.registro.slice(0, 2).map(c => [c.nombre, c.valor, c.root]), [
		['auth/setMessage', 'Generando el Excel de la posición fiscal', true],
		['auth/setLoading', true, true],
	])

	return promesa.then(resultado => {
		// En éxito: se apaga la carga y se limpia el mensaje, y quien llama recibe el blob para descargarlo.
		const fin = ctx.registro.slice(2).map(c => [c.nombre, c.valor, c.root])
		assert.ok(fin.some(c => c[0] === 'auth/setLoading' && c[1] === false && c[2] === true), 'Falta auth/setLoading(false) root')
		assert.ok(fin.some(c => c[0] === 'auth/setMessage' && c[1] === '' && c[2] === true), "Falta auth/setMessage('') root")
		assert.ok(contiene(resultado, blob), 'La acción tiene que devolver el blob (directo o como propiedad)')
	})
})

test('CA11 exportarPosicionFiscal sin punto de venta no manda punto_venta ni cuit', () => {
	const { modulo, pedidos } = cargar_store(() => Promise.resolve({ data: new Blob(['xlsx']), headers: {} }))
	const ctx = contexto(modulo)
	elegir(ctx, 'consolidado', '')
	assert.equal(typeof modulo.default.actions.exportarPosicionFiscal, 'function', 'Falta la acción exportarPosicionFiscal')
	return modulo.default.actions.exportarPosicionFiscal(ctx).then(() => {
		assert.ok(!('punto_venta' in pedidos[0].config.params))
		assert.ok(!('cuit' in pedidos[0].config.params))
		assert.equal(pedidos[0].config.params.moneda, 'consolidado')
	})
})

test('CA11 exportarPosicionFiscal con un 422 apaga la carga y devuelve el message leído del blob', () => {
	const mensaje = 'El Excel no puede abarcar más de 366 días. Elegí un rango más corto.'
	const cuerpo = new Blob([JSON.stringify({ message: mensaje, errors: { rango: [mensaje] } })], { type: 'application/json' })
	const { modulo } = cargar_store(() => Promise.reject({ response: { status: 422, data: cuerpo } }))
	const ctx = contexto(modulo)
	elegir(ctx, 'consolidado', '')
	assert.equal(typeof modulo.default.actions.exportarPosicionFiscal, 'function', 'Falta la acción exportarPosicionFiscal')

	return modulo.default.actions.exportarPosicionFiscal(ctx).then(resultado => {
		const fin = ctx.registro.slice(2).map(c => [c.nombre, c.valor, c.root])
		assert.ok(fin.some(c => c[0] === 'auth/setLoading' && c[1] === false && c[2] === true), 'En error también se apaga la carga (root)')
		assert.ok(fin.some(c => c[0] === 'auth/setMessage' && c[1] === '' && c[2] === true), "En error también se limpia el mensaje (root)")
		assert.ok(contiene(resultado, mensaje), 'La acción devuelve el message del 422 leído del blob, no «Error» ni el blob crudo')
	}, error => {
		// Si la acción rechaza, el rechazo tiene que traer el mensaje y la carga tiene que estar apagada.
		const fin = ctx.registro.slice(2).map(c => [c.nombre, c.valor, c.root])
		assert.ok(fin.some(c => c[0] === 'auth/setLoading' && c[1] === false && c[2] === true), 'En error también se apaga la carga (root)')
		assert.ok(contiene(error, mensaje) || String(error && error.message) === mensaje, 'El rechazo trae el message del 422')
	})
})
