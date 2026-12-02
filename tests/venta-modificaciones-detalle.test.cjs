// Detalle de las modificaciones de una venta (misión venta-mod-detalle-diff):
//  - la tabla de modificaciones muestra la SUMA DE UNIDADES antes/después (3 artículos x 2 u = 6), no la
//    cantidad de renglones;
//  - el detalle es UNA tabla combinada (como «Dif» de compras): quitado = rojo, agregado = verde,
//    cantidad modificada = amarillo (con la diferencia con signo) y sin cambios sin color.
//
// Ejecutar con: node --test tests/venta-modificaciones-detalle.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const Index = cargar('components/ventas/modals/sale-modifications/Index.vue').default
const ArticlesInfo = cargar('components/ventas/modals/sale-modifications/ArticlesInfo.vue').default
// Igual que el método numero_es del mixin de common-vue/mixins/dates.js
const { separadores_es_desde_dato: numero_es } = cargar('common-vue/helpers/formato_numero.js')

/**
 * Arma un `this` mínimo para ejecutar computed/methods de un componente sin montarlo: los métodos
 * reales (enlazados al mismo contexto), numero_es/date del mixin global y los datos del caso.
 */
function contexto(componente, datos) {
	const ctx = Object.assign({ numero_es: valor => numero_es(valor), date: () => '01/12/2026' }, datos)
	Object.keys(componente.methods || {}).forEach(nombre => {
		ctx[nombre] = componente.methods[nombre].bind(ctx)
	})
	return ctx
}

/** Un artículo con su pivot, como lo manda la API. */
function articulo(id, nombre, amount) {
	return { id, name: nombre, pivot: { amount, checked_amount: 0 } }
}

test('Index: antes/después muestran la suma de unidades, no la cantidad de renglones', () => {
	const ctx = contexto(Index, {
		sale_modifications: [{
			user: { name: 'Lucas' },
			created_at: '2026-12-01',
			estado_antes_de_actualizar: 'a',
			estado_despues_de_actualizar: 'b',
			articulos_antes_de_actualizar: [articulo(1, 'A', 2), articulo(2, 'B', 2), articulo(3, 'C', 2)],
			articulos_despues_de_actualizar: [articulo(1, 'A', '1500'), articulo(2, 'B', 2.5)],
		}],
	})
	const items = Index.computed.items.call(ctx)
	assert.equal(items[0].articulos_antes_de_actualizar, '6')
	assert.equal(items[0].articulos_despues_de_actualizar, numero_es(1502.5))
})

test('ArticlesInfo: una sola tabla con quitado, agregado, modificado y sin cambios', () => {
	assert.ok(ArticlesInfo.computed.articulos_comparados, 'falta el computed articulos_comparados')
	const ctx = contexto(ArticlesInfo, {
		sale_modification: {
			articulos_antes_de_actualizar: [articulo(1, 'Quitado', 3), articulo(2, 'Modificado', 2), articulo(3, 'Igual', 4), articulo(5, 'Baja', 5)],
			articulos_despues_de_actualizar: [articulo(2, 'Modificado', 5), articulo(3, 'Igual', 4), articulo(4, 'Agregado', 2), articulo(5, 'Baja', 3)],
		},
	})
	const filas = ArticlesInfo.computed.articulos_comparados.call(ctx)
	const por_nombre = {}
	filas.forEach(fila => { por_nombre[fila.nombre] = fila })
	assert.equal(filas.length, 5)

	assert.deepEqual([por_nombre.Quitado.antes, por_nombre.Quitado.despues, por_nombre.Quitado.diferencia, por_nombre.Quitado.estado], [3, 0, -3, 'quitado'])
	assert.deepEqual([por_nombre.Agregado.antes, por_nombre.Agregado.despues, por_nombre.Agregado.diferencia, por_nombre.Agregado.estado], [0, 2, 2, 'agregado'])
	assert.deepEqual([por_nombre.Modificado.antes, por_nombre.Modificado.despues, por_nombre.Modificado.diferencia, por_nombre.Modificado.estado], [2, 5, 3, 'modificado'])
	assert.deepEqual([por_nombre.Baja.diferencia, por_nombre.Baja.estado], [-2, 'modificado'])
	assert.deepEqual([por_nombre.Igual.diferencia, por_nombre.Igual.estado], [0, 'sin_cambios'])

	// Orden: quitados, modificados, agregados, sin cambios.
	assert.deepEqual(filas.map(fila => fila.estado), ['quitado', 'modificado', 'modificado', 'agregado', 'sin_cambios'])

	// Colores de fila.
	assert.equal(ctx.clase_de_fila(por_nombre.Quitado), 'table-danger')
	assert.equal(ctx.clase_de_fila(por_nombre.Agregado), 'table-success')
	assert.equal(ctx.clase_de_fila(por_nombre.Modificado), 'table-warning')
	assert.equal(ctx.clase_de_fila(por_nombre.Igual), '')

	// Etiquetas y diferencia con signo.
	assert.equal(ctx.etiqueta_de_estado('quitado'), 'Quitado')
	assert.equal(ctx.etiqueta_de_estado('agregado'), 'Agregado')
	assert.equal(ctx.etiqueta_de_estado('modificado'), 'Cantidad modificada')
	assert.equal(ctx.etiqueta_de_estado('sin_cambios'), 'Sin cambios')
	assert.equal(ctx.diferencia_con_signo(3), '+3')
	assert.equal(ctx.diferencia_con_signo(-2), '-2')
	assert.equal(ctx.diferencia_con_signo(0), '0')
})

test('ArticlesInfo: sin modificación o sin artículos no hay filas', () => {
	assert.ok(ArticlesInfo.computed.articulos_comparados, 'falta el computed articulos_comparados')
	assert.deepEqual(ArticlesInfo.computed.articulos_comparados.call(contexto(ArticlesInfo, { sale_modification: null })), [])
})

// Ronda 2: decimales de decimal(8,2) y artículos repetidos (variantes) en varios renglones.

test('Index: la suma de unidades decimales no arrastra error de coma flotante (0.10 + 0.20 = 0,3)', () => {
	const ctx = contexto(Index, {
		sale_modifications: [{
			user: { name: 'Lucas' },
			created_at: '2026-12-01',
			estado_antes_de_actualizar: 'a',
			estado_despues_de_actualizar: 'b',
			articulos_antes_de_actualizar: [articulo(1, 'A', '0.10'), articulo(2, 'B', '0.20')],
			articulos_despues_de_actualizar: [],
		}],
	})
	const items = Index.computed.items.call(ctx)
	assert.equal(items[0].articulos_antes_de_actualizar, '0,3')
})

test('ArticlesInfo: decimales 1.10 -> 1.30 dan diferencia +0,2 exacta', () => {
	const ctx = contexto(ArticlesInfo, {
		sale_modification: {
			articulos_antes_de_actualizar: [articulo(1, 'Decimal', '1.10')],
			articulos_despues_de_actualizar: [articulo(1, 'Decimal', '1.30')],
		},
	})
	const filas = ArticlesInfo.computed.articulos_comparados.call(ctx)
	assert.equal(filas.length, 1)
	assert.equal(filas[0].antes, 1.1)
	assert.equal(filas[0].despues, 1.3)
	assert.equal(filas[0].diferencia, 0.2)
	assert.equal(filas[0].estado, 'modificado')
	assert.equal(ctx.diferencia_con_signo(filas[0].diferencia), '+0,2')
})

test('ArticlesInfo: el mismo id en dos renglones sin cambios sale «sin cambios» (suma por id)', () => {
	const ctx = contexto(ArticlesInfo, {
		sale_modification: {
			articulos_antes_de_actualizar: [articulo(1, 'Variante', 2), articulo(1, 'Variante', 3)],
			articulos_despues_de_actualizar: [articulo(1, 'Variante', 2), articulo(1, 'Variante', 3)],
		},
	})
	const filas = ArticlesInfo.computed.articulos_comparados.call(ctx)
	assert.equal(filas.length, 1)
	assert.deepEqual([filas[0].antes, filas[0].despues, filas[0].diferencia, filas[0].estado], [5, 5, 0, 'sin_cambios'])
})

test('ArticlesInfo: el mismo id repetido cuya suma cambia sale «modificado» con la diferencia de la suma', () => {
	const ctx = contexto(ArticlesInfo, {
		sale_modification: {
			articulos_antes_de_actualizar: [articulo(1, 'Variante', 2), articulo(1, 'Variante', 3)],
			articulos_despues_de_actualizar: [articulo(1, 'Variante', 2), articulo(1, 'Variante', 4)],
		},
	})
	const filas = ArticlesInfo.computed.articulos_comparados.call(ctx)
	assert.equal(filas.length, 1)
	assert.deepEqual([filas[0].antes, filas[0].despues, filas[0].diferencia, filas[0].estado], [5, 6, 1, 'modificado'])
})
