// Misión stock-compras-y-reset-filtrados (parte compras), SPA: criterio CA1 del PLAN.
//
// En la tabla de artículos de la compra aparece la columna «Sobrescribir stock de los negativos»: una casilla por
// renglón, sólo en los artículos cuyo stock actual es negativo, y un control «Todos los negativos» en el encabezado
// de la columna que tilda de una vez todos esos renglones. Sin red ni navegador: node --test.
//
// Ejecutar con: node --test tests/compras-sobrescribir-stock-negativo.test.cjs
//
// ---------------------------------------------------------------------------------------------------------------
// CONTRATO que fija este archivo (el PLAN §2.B nombra los archivos y las funciones; las firmas se fijan acá)
// ---------------------------------------------------------------------------------------------------------------
//  src/utils/negative_stock_in_purchase.js (exports con nombre, funciones puras, sin map()):
//    - stock_in_receiving_scope(articulo, compra): stock que mira la casilla. Si el artículo reparte por depósitos
//      (`articulo.addresses` con filas) y la compra tiene `address_id`, es el `pivot.amount` del depósito de la
//      compra (0 si el artículo no está en ese depósito); si no, `articulo.stock`.
//    - shows_overwrite_checkbox(articulo, compra): true sólo si la compra actualiza stock (`update_stock` 1), el
//      artículo no usa lotes (`usa_lotes` distinto de 1) y (el stock del ámbito es < 0 o el renglón ya trae
//      `pivot.overwrite_negative_stock` en 1, para poder destildar una compra ya recibida).
//    - mark_all_negatives(articulos, compra, set): para cada artículo con stock del ámbito < 0 llama
//      set(articulo.pivot, 'overwrite_negative_stock', 1) (`set` es this.$set, para la reactividad) y devuelve
//      cuántos marcó. Los demás renglones no se tocan.
//  src/models/provider_order.js: en `belongs_to_many.properties_to_set` una prop con key 'overwrite_negative_stock',
//    type 'checkbox', value 0, text 'Sobrescribir stock de los negativos', visible_when = shows_overwrite_checkbox y
//    header_action = { text: 'Todos los negativos', visible_when(models, compra), run(models, compra, set) }.
//  src/common-vue/components/display/table/Index.vue: dibuja header_action SÓLO con `pivot` (tabla de pivote) y sólo
//    si la prop lo declara (opt-in, compatible hacia atrás).
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')

/**
 * Carga las funciones puras de la casilla (hoy el archivo no existe: los tests quedan en rojo).
 *
 * @returns {object}
 */
function utilidades() {
	return cargar('utils/negative_stock_in_purchase.js')
}

/**
 * Devuelve la definición de la columna del pivote de artículos de la compra.
 *
 * @param {string} clave Clave del pivote ('overwrite_negative_stock').
 * @returns {object}
 */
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
	assert.ok(encontradas.length >= 1, 'No se encontró ' + clave + ' en properties_to_set de provider_order.js')
	return encontradas[0]
}

/**
 * Artículo de la tabla de la compra, con la forma que trae `GET api/provider-order/{id}` o la búsqueda de artículos.
 *
 * @param {object} extra Claves que pisan al artículo base.
 * @returns {object}
 */
function articulo_de(extra) {
	return Object.assign({
		id: 1,
		name: 'Pinza',
		stock: 3,
		usa_lotes: 0,
		addresses: [],
		pivot: { amount: 4, received: 4 },
	}, extra)
}

/**
 * Compra con las banderas que mira la casilla.
 *
 * @param {object} extra Claves que pisan a la compra base.
 * @returns {object}
 */
function compra_de(extra) {
	return Object.assign({ update_stock: 1, address_id: 7 }, extra)
}

/**
 * Reemplazo de this.$set para las pruebas: asigna sin reactividad.
 *
 * @param {object} objeto
 * @param {string} clave
 * @param {*} valor
 * @returns {void}
 */
function set_simple(objeto, clave, valor) {
	objeto[clave] = valor
}

test('CA1: la casilla sólo se ve en el negativo', () => {
	const { shows_overwrite_checkbox } = utilidades()
	const compra = compra_de()
	assert.equal(shows_overwrite_checkbox(articulo_de({ stock: -2 }), compra), true, 'el artículo con stock -2 muestra la casilla')
	assert.equal(shows_overwrite_checkbox(articulo_de({ stock: '-2.00' }), compra), true, 'el stock llega como texto de la API: "-2.00" también es negativo')
	assert.equal(shows_overwrite_checkbox(articulo_de({ stock: 3 }), compra), false, 'el artículo con stock 3 no la muestra')
	assert.equal(shows_overwrite_checkbox(articulo_de({ stock: 0 }), compra), false, 'el stock 0 no es negativo')

	// La columna del modelo usa esa misma regla y es una casilla que nace apagada.
	const prop = propiedad_del_pivote('overwrite_negative_stock')
	assert.equal(prop.text, 'Sobrescribir stock de los negativos')
	assert.equal(prop.type, 'checkbox')
	assert.equal(prop.value, 0, 'la casilla nace apagada')
	assert.equal(prop.visible_when(articulo_de({ stock: -2 }), compra), true)
	assert.equal(prop.visible_when(articulo_de({ stock: 3 }), compra), false)
})

test('CA1: todos los negativos marca sólo los negativos', () => {
	const { mark_all_negatives } = utilidades()
	const negativo = articulo_de({ id: 1, stock: -2 })
	const positivo = articulo_de({ id: 2, stock: 3 })
	const compra = compra_de()

	const marcados = mark_all_negatives([negativo, positivo], compra, set_simple)
	assert.equal(marcados, 1, 'devuelve cuántos marcó')
	assert.equal(negativo.pivot.overwrite_negative_stock, 1, 'el negativo queda en 1')
	assert.ok(!positivo.pivot.overwrite_negative_stock, 'el de stock 3 no se toca')

	// El mismo comportamiento por el control del encabezado que declara el modelo.
	const prop = propiedad_del_pivote('overwrite_negative_stock')
	assert.ok(prop.header_action, 'la columna declara un header_action')
	assert.equal(prop.header_action.text, 'Todos los negativos')
	const otro_negativo = articulo_de({ id: 3, stock: -5 })
	const otro_positivo = articulo_de({ id: 4, stock: 8 })
	assert.equal(prop.header_action.visible_when([otro_negativo, otro_positivo], compra), true, 'se ve si hay algún negativo')
	assert.equal(prop.header_action.visible_when([otro_positivo], compra), false, 'no se ve si no hay ningún negativo')
	prop.header_action.run([otro_negativo, otro_positivo], compra, set_simple)
	assert.equal(otro_negativo.pivot.overwrite_negative_stock, 1)
	assert.ok(!otro_positivo.pivot.overwrite_negative_stock)
})

test('CA1: sin actualizar stock o con lotes no se ve', () => {
	const { shows_overwrite_checkbox, mark_all_negatives } = utilidades()
	const negativo = articulo_de({ stock: -2 })

	assert.equal(shows_overwrite_checkbox(negativo, compra_de({ update_stock: 0 })), false, 'con update_stock 0 no se muestra')
	assert.equal(shows_overwrite_checkbox(negativo, compra_de({ update_stock: '0' })), false, 'update_stock llega como "0" de la API')
	assert.equal(shows_overwrite_checkbox(articulo_de({ stock: -2, usa_lotes: 1 }), compra_de()), false, 'un artículo con lotes no la muestra')

	// El encabezado tampoco se ofrece si ningún renglón la muestra.
	const prop = propiedad_del_pivote('overwrite_negative_stock')
	assert.equal(prop.header_action.visible_when([negativo], compra_de({ update_stock: 0 })), false)
	assert.equal(prop.header_action.visible_when([articulo_de({ stock: -2, usa_lotes: 1 })], compra_de()), false)

	// Y «Todos los negativos» nunca tilda un artículo con lotes.
	const con_lotes = articulo_de({ id: 9, stock: -2, usa_lotes: 1 })
	assert.equal(mark_all_negatives([con_lotes], compra_de(), set_simple), 0)
	assert.ok(!con_lotes.pivot.overwrite_negative_stock)
})

test('CA1: con depósitos manda el de la compra', () => {
	const { shows_overwrite_checkbox, stock_in_receiving_scope } = utilidades()
	const compra = compra_de({ address_id: 7 })

	// -2 en el depósito de la compra y 5 en otro: se muestra, aunque el stock global sea 3.
	const negativo_en_el_de_la_compra = articulo_de({
		stock: 3,
		addresses: [{ id: 7, pivot: { amount: '-2.00' } }, { id: 8, pivot: { amount: '5.00' } }],
	})
	assert.equal(stock_in_receiving_scope(negativo_en_el_de_la_compra, compra), -2)
	assert.equal(shows_overwrite_checkbox(negativo_en_el_de_la_compra, compra), true)

	// 0 en el depósito de la compra y -2 en otro: no se muestra, aunque el stock global sea negativo.
	const negativo_en_otro = articulo_de({
		stock: -2,
		addresses: [{ id: 7, pivot: { amount: 0 } }, { id: 8, pivot: { amount: -2 } }],
	})
	assert.equal(stock_in_receiving_scope(negativo_en_otro, compra), 0)
	assert.equal(shows_overwrite_checkbox(negativo_en_otro, compra), false)

	// El artículo reparte pero no está en el depósito de la compra: ahí tiene 0.
	const sin_el_deposito = articulo_de({ stock: -2, addresses: [{ id: 8, pivot: { amount: -2 } }] })
	assert.equal(stock_in_receiving_scope(sin_el_deposito, compra), 0)
	assert.equal(shows_overwrite_checkbox(sin_el_deposito, compra), false)

	// Sin depósitos manda el stock global.
	assert.equal(stock_in_receiving_scope(articulo_de({ stock: -4 }), compra), -4)
})

test('CA1: ya tildada se sigue viendo', () => {
	const { shows_overwrite_checkbox } = utilidades()
	const compra = compra_de()

	// Compra ya recibida: el stock dejó de ser negativo, pero la casilla guardada en 1 se tiene que poder destildar.
	const ya_tildada = articulo_de({ stock: 4, pivot: { amount: 4, received: 4, overwrite_negative_stock: 1 } })
	assert.equal(shows_overwrite_checkbox(ya_tildada, compra), true, 'tildada y con stock positivo: se sigue viendo')

	// Con la casilla en 0 y stock positivo no hay nada que mostrar.
	const apagada = articulo_de({ stock: 4, pivot: { amount: 4, received: 4, overwrite_negative_stock: 0 } })
	assert.equal(shows_overwrite_checkbox(apagada, compra), false)
})

test('CA1: la tabla común sólo dibuja header_action en tablas de pivote y lo copia a los campos', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src/common-vue/components/display/table/Index.vue'), 'utf8')

	// El control del encabezado se dibuja detrás de un v-if que exige `pivot`: ninguna de las otras tablas lo ve.
	const condiciones = []
	const patron = /v-if="([^"]*header_action[^"]*)"/g
	let encontrada = patron.exec(fuente)
	while (encontrada !== null) {
		condiciones.push(encontrada[1])
		encontrada = patron.exec(fuente)
	}
	assert.ok(condiciones.length >= 1, 'table/Index.vue tiene que dibujar header_action detrás de un v-if')
	condiciones.forEach(condicion => {
		assert.match(condicion, /(^|[^!\w])pivot\b/, 'el v-if de header_action tiene que exigir `pivot`: ' + condicion)
	})

	// set_fields() copia la clave opcional de la prop al campo, y el botón lleva su ancla de prueba.
	assert.match(fuente, /header_action\s*:\s*prop\.header_action/, 'set_fields tiene que copiar prop.header_action al campo')
	assert.match(fuente, /header-action-/, 'el botón lleva data-testid="header-action-<modelo>-<clave>"')
	assert.match(fuente, /header_action_visible\s*\(/, 'método header_action_visible')
	assert.match(fuente, /run_header_action\s*\(/, 'método run_header_action')
})
