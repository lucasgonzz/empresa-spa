// Tests de aceptación de la misión edicion-columnas-tabla (CA1 a CA12, lógica pura).
//
// Los módulos nuevos (src/common-vue/helpers/column_editing.js y column_editing_session.js) todavía no
// existen cuando se escribe este archivo: se cargan de forma perezosa DENTRO de cada caso, así cada CA
// aparece en rojo con su propio motivo ("Falta el módulo nuevo ...") en lugar de caer el archivo entero.
// Los criterios y valores salen de .mision/PLAN.md §6 y §7. Los CA13 a CA27 son de navegador/build y los
// corre el Coordinador.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_SESION = 'common-vue/helpers/column_editing_session.js'
const RUTA_IZQUIERDA = 'common-vue/helpers/table_left_options.js'
const RUTA_DEFAULTS = 'common-vue/config/column_preference_defaults.js'

/**
 * Carga un módulo de la misión. Si el archivo no existe falla con una aserción que lo dice (en lugar de
 * un ENOENT críptico); cualquier otro error del módulo se propaga tal cual.
 *
 * @param {string} ruta ruta relativa a src/
 * @param {object} [mocks] módulos de reemplazo por nombre de import
 * @returns {object} exports del módulo
 */
function cargar_nuevo(ruta, mocks) {
	try {
		return cargar(ruta, mocks)
	} catch (error) {
		if (error && error.code === 'ENOENT') {
			assert.fail('Falta el módulo nuevo src/' + ruta + ' (todavía no existe)')
		}
		throw error
	}
}

/**
 * Obtiene una función exportada por el módulo; si el módulo existe pero no la exporta, falla diciéndolo.
 *
 * @param {object} modulo exports del módulo
 * @param {string} nombre nombre de la función
 * @param {string} ruta ruta del módulo (para el mensaje)
 * @returns {Function}
 */
function funcion_de(modulo, nombre, ruta) {
	if (typeof modulo[nombre] !== 'function') {
		assert.fail('Falta la función ' + nombre + ' en src/' + ruta)
	}
	return modulo[nombre]
}

/**
 * Fixture común del plan §6: [left(locked, width null), id(100), name(200), cost(oculta, 200), price(150),
 * rel:client{client.name 200 visible, client.phone 150 visible, client.email 200 oculta}, stock(100)],
 * order 0..6. Devuelve un objeto nuevo en cada llamada.
 *
 * @returns {object[]}
 */
function filas() {
	return [
		{ key: 'table_left_options', label: 'Acciones', visible: true, order: 0, width: null, wrap_content: false, locked: true },
		{ key: 'id', label: 'ID', visible: true, order: 1, width: 100, wrap_content: false },
		{ key: 'name', label: 'Nombre', visible: true, order: 2, width: 200, wrap_content: false },
		{ key: 'cost', label: 'Costo', visible: false, order: 3, width: 200, wrap_content: false },
		{ key: 'price', label: 'Precio', visible: true, order: 4, width: 150, wrap_content: false },
		{
			key: 'rel:client', is_relation_group: true, relation: 'client', label: 'Cliente', order: 5,
			children: [
				{ key: 'client.name', label: 'Nombre', visible: true, width: 200, wrap_content: false, relation_prop_key: 'name' },
				{ key: 'client.phone', label: 'Teléfono', visible: true, width: 150, wrap_content: false, relation_prop_key: 'phone' },
				{ key: 'client.email', label: 'Email', visible: false, width: 200, wrap_content: false, relation_prop_key: 'email' },
			],
		},
		{ key: 'stock', label: 'Stock', visible: true, order: 6, width: 100, wrap_content: false },
	]
}

/**
 * Busca una fila (propia o hija de un bloque) por key.
 *
 * @param {object[]} rows filas
 * @param {string} key clave
 * @returns {object|null}
 */
function buscar(rows, key) {
	let encontrada = null
	rows.forEach(function (row) {
		if (row.key === key) {
			encontrada = row
		}
		if (row.children) {
			row.children.forEach(function (hija) {
				if (hija.key === key) {
					encontrada = hija
				}
			})
		}
	})
	return encontrada
}

/**
 * Ancho de cada fila (propia e hija) indexado por key; sirve para comparar "el resto queda igual".
 *
 * @param {object[]} rows filas
 * @returns {object}
 */
function anchos_de(rows) {
	let resultado = {}
	rows.forEach(function (row) {
		if (row.children) {
			row.children.forEach(function (hija) {
				resultado[hija.key] = hija.width
			})
		} else {
			resultado[row.key] = row.width
		}
	})
	return resultado
}

const CLAVES_INICIALES = ['table_left_options', 'id', 'name', 'price', 'client.name', 'client.phone', 'stock']

test('CA1 ancho de a 10 px acotado 40..1200', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const snap_width = funcion_de(edicion, 'snap_width', RUTA_EDICION)
	const width_while_dragging = funcion_de(edicion, 'width_while_dragging', RUTA_EDICION)
	assert.equal(snap_width(137), 140)
	assert.equal(snap_width(134), 130)
	assert.equal(snap_width(135), 140)
	assert.equal(snap_width(12), 40)
	assert.equal(snap_width(5000), 1200)
	assert.equal(snap_width(null), 40)
	assert.equal(width_while_dragging(200, 37, 0), 240)
	assert.equal(width_while_dragging(200, -500, 0), 40)
	assert.equal(width_while_dragging(200, 15, 60), 280)
	assert.equal(width_while_dragging(1190, 50, 0), 1200)
})

test('CA2 mover sólo cambia el orden y no muta la entrada', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const move_column = funcion_de(edicion, 'move_column', RUTA_EDICION)
	const visible_column_keys = funcion_de(edicion, 'visible_column_keys', RUTA_EDICION)
	let entrada = filas()
	let copia = JSON.parse(JSON.stringify(entrada))
	let movida = move_column(entrada, 'stock', 'name')
	assert.deepEqual(visible_column_keys(movida), ['table_left_options', 'id', 'stock', 'name', 'price', 'client.name', 'client.phone'])
	// order 0..n-1 sin huecos, en el orden del arreglo resultante.
	assert.deepEqual(movida.map(function (row) { return row.order }), movida.map(function (row, i) { return i }))
	assert.deepEqual(movida.map(function (row) { return row.order }), [0, 1, 2, 3, 4, 5, 6])
	// Los anchos de todas las filas no cambian.
	assert.deepEqual(anchos_de(movida), anchos_de(copia))
	// La entrada no se mutó.
	assert.deepEqual(entrada, copia)
	let al_final = move_column(filas(), 'name', null)
	let claves = visible_column_keys(al_final)
	assert.equal(claves[claves.length - 1], 'name')
})

test('CA3 una hija mueve el bloque y la línea no cae adentro de un bloque ajeno', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const move_column = funcion_de(edicion, 'move_column', RUTA_EDICION)
	const visible_column_keys = funcion_de(edicion, 'visible_column_keys', RUTA_EDICION)
	const snap_insertion_index = funcion_de(edicion, 'snap_insertion_index', RUTA_EDICION)
	const column_block_key = funcion_de(edicion, 'column_block_key', RUTA_EDICION)
	let f = filas()
	let movida = move_column(f, 'client.phone', 'id')
	assert.deepEqual(visible_column_keys(movida), ['table_left_options', 'client.name', 'client.phone', 'id', 'name', 'price', 'stock'])
	let keys = visible_column_keys(f)
	// Entre client.name y client.phone arrastrando una columna ajena: se corrige al inicio del bloque.
	assert.equal(snap_insertion_index(keys, 5, f, 'stock'), 4)
	// Dentro del propio bloque no se corrige.
	assert.equal(snap_insertion_index(keys, 5, f, 'client.name'), 5)
	assert.equal(column_block_key(f, 'client.phone'), 'rel:client')
})

test('CA4 agregar desde la lista (propia, hija de bloque visible, bloque oculto, filtro sin tildes)', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const add_column = funcion_de(edicion, 'add_column', RUTA_EDICION)
	const available_columns = funcion_de(edicion, 'available_columns', RUTA_EDICION)
	const visible_column_keys = funcion_de(edicion, 'visible_column_keys', RUTA_EDICION)
	let f = filas()
	let con_costo = add_column(f, 'cost', 'name')
	assert.deepEqual(visible_column_keys(con_costo), ['table_left_options', 'id', 'cost', 'name', 'price', 'client.name', 'client.phone', 'stock'])
	let disponibles = available_columns(con_costo, '').map(function (c) { return c.key })
	assert.equal(disponibles.indexOf('cost'), -1)
	// Hija de un bloque que ya tiene hijas visibles: el bloque no se mueve.
	let con_email = add_column(f, 'client.email', 'id')
	assert.deepEqual(visible_column_keys(con_email), ['table_left_options', 'id', 'name', 'price', 'client.name', 'client.phone', 'client.email', 'stock'])
	// Bloque entero oculto: al agregar una hija el bloque pasa antes de la columna indicada.
	let f2 = filas()
	f2[5].children.forEach(function (hija) { hija.visible = false })
	let con_bloque = add_column(f2, 'client.name', 'id')
	assert.deepEqual(visible_column_keys(con_bloque), ['table_left_options', 'client.name', 'id', 'name', 'price', 'stock'])
	assert.deepEqual(available_columns(f, ''), [
		{ key: 'cost', label: 'Costo', group_label: null },
		{ key: 'client.email', label: 'Email', group_label: 'Cliente' },
	])
	// Filtro sin mayúsculas ni tildes: 'tel' encuentra 'Teléfono' cuando el teléfono no está visible.
	let sin_tel = filas()
	buscar(sin_tel, 'client.phone').visible = false
	let encontradas = available_columns(sin_tel, 'tel').map(function (c) { return c.label })
	assert.deepEqual(encontradas, ['Teléfono'])
})

test('CA5 quitar, y acciones/bloqueadas no se quitan', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const remove_column = funcion_de(edicion, 'remove_column', RUTA_EDICION)
	const can_remove_column = funcion_de(edicion, 'can_remove_column', RUTA_EDICION)
	const ensure_right_options_row = funcion_de(edicion, 'ensure_right_options_row', RUTA_EDICION)
	let f = filas()
	let quitada = remove_column(f, 'price')
	assert.equal(quitada.ok, true)
	assert.equal(buscar(quitada.rows, 'price').visible, false)
	let izquierda = remove_column(f, 'table_left_options')
	assert.equal(izquierda.ok, false)
	assert.equal(izquierda.reason, 'fixed')
	assert.deepEqual(izquierda.rows, f)
	let con_derecha = ensure_right_options_row(filas())
	let derecha = remove_column(con_derecha, 'table_right_options')
	assert.equal(derecha.ok, false)
	assert.equal(derecha.reason, 'fixed')
	assert.deepEqual(derecha.rows, con_derecha)
	let con_bloqueada = filas()
	buscar(con_bloqueada, 'name').locked = true
	let bloqueada = remove_column(con_bloqueada, 'name')
	assert.equal(bloqueada.ok, false)
	assert.equal(bloqueada.reason, 'fixed')
	let hija = remove_column(f, 'client.phone')
	assert.equal(hija.ok, true)
	assert.equal(buscar(hija.rows, 'client.phone').visible, false)
	assert.equal(buscar(hija.rows, 'client.name').visible, true)
	assert.equal(can_remove_column(f, 'stock'), true)
	assert.equal(can_remove_column(f, 'table_left_options'), false)
	assert.equal(can_remove_column(con_derecha, 'table_right_options'), false)
})

test('CA6 salto y ancho por columna', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const set_column_wrap = funcion_de(edicion, 'set_column_wrap', RUTA_EDICION)
	const set_column_width = funcion_de(edicion, 'set_column_width', RUTA_EDICION)
	let f = filas()
	let con_salto = set_column_wrap(f, 'client.name', true)
	assert.equal(buscar(con_salto, 'client.name').wrap_content, true)
	assert.equal(buscar(con_salto, 'client.phone').wrap_content, false)
	assert.equal(buscar(con_salto, 'name').wrap_content, false)
	let con_ancho = set_column_width(f, 'price', 137)
	assert.equal(buscar(con_ancho, 'price').width, 140)
	let esperado = anchos_de(f)
	esperado.price = 140
	assert.deepEqual(anchos_de(con_ancho), esperado)
})

test('CA7 filas planas para guardar (bloque con su order, derecha con width null)', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const flatten_rows_for_save = funcion_de(edicion, 'flatten_rows_for_save', RUTA_EDICION)
	const ensure_right_options_row = funcion_de(edicion, 'ensure_right_options_row', RUTA_EDICION)
	let planas = flatten_rows_for_save(filas())
	assert.equal(planas.length, 9)
	planas.forEach(function (fila) {
		assert.deepEqual(Object.keys(fila).sort(), ['key', 'order', 'visible', 'width', 'wrap_content'])
	})
	assert.deepEqual(planas.map(function (fila) { return fila.key }), [
		'table_left_options', 'id', 'name', 'cost', 'price', 'client.name', 'client.phone', 'client.email', 'stock',
	])
	let por_key = {}
	planas.forEach(function (fila) { por_key[fila.key] = fila })
	assert.equal(por_key.table_left_options.order, 0)
	assert.equal(por_key.table_left_options.width, null)
	assert.equal(por_key.id.order, 1)
	assert.equal(por_key.name.order, 2)
	assert.equal(por_key.cost.order, 3)
	assert.equal(por_key.cost.visible, false)
	assert.equal(por_key.price.order, 4)
	assert.equal(por_key['client.name'].order, 5)
	assert.equal(por_key['client.phone'].order, 5)
	assert.equal(por_key['client.email'].order, 5)
	assert.equal(por_key.stock.order, 6)
	let con_derecha = flatten_rows_for_save(ensure_right_options_row(filas()))
	assert.deepEqual(con_derecha[con_derecha.length - 1], {
		key: 'table_right_options', visible: true, order: 7, width: null, wrap_content: false,
	})
})

test('CA8 limpiar filtros sólo si se sacó una columna; sin cambios no hay guardado', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const should_clear_filters = funcion_de(edicion, 'should_clear_filters', RUTA_EDICION)
	const rows_changed = funcion_de(edicion, 'rows_changed', RUTA_EDICION)
	const move_column = funcion_de(edicion, 'move_column', RUTA_EDICION)
	const set_column_width = funcion_de(edicion, 'set_column_width', RUTA_EDICION)
	const set_column_wrap = funcion_de(edicion, 'set_column_wrap', RUTA_EDICION)
	const add_column = funcion_de(edicion, 'add_column', RUTA_EDICION)
	const remove_column = funcion_de(edicion, 'remove_column', RUTA_EDICION)
	let f = filas()
	assert.equal(should_clear_filters(f, move_column(f, 'stock', 'name')), false)
	assert.equal(should_clear_filters(f, set_column_width(f, 'price', 170)), false)
	assert.equal(should_clear_filters(f, set_column_wrap(f, 'name', true)), false)
	assert.equal(should_clear_filters(f, add_column(f, 'cost', 'name')), false)
	assert.equal(should_clear_filters(f, remove_column(f, 'price').rows), true)
	assert.equal(should_clear_filters(f, remove_column(f, 'client.phone').rows), true)
	assert.equal(rows_changed(f, filas()), false)
	assert.equal(rows_changed(f, set_column_width(f, 'price', 170)), true)
})

test('CA9 velocidad de auto-scroll igual a scroll_margenes', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const edge_scroll_speed = funcion_de(edicion, 'edge_scroll_speed', RUTA_EDICION)
	assert.equal(edge_scroll_speed(0, 0, 1000, 0), -20)
	assert.equal(edge_scroll_speed(35, 0, 1000, 0), -10)
	assert.equal(edge_scroll_speed(70, 0, 1000, 0), 0)
	assert.equal(edge_scroll_speed(500, 0, 1000, 0), 0)
	assert.equal(edge_scroll_speed(965, 0, 1000, 0), 10)
	assert.equal(edge_scroll_speed(1000, 0, 1000, 0), 20)
	// Con barra vertical de 15 px: encima de la barra no scrollea; al lado de la barra casi el máximo.
	assert.equal(edge_scroll_speed(990, 0, 1000, 15), 0)
	assert.ok(Math.abs(edge_scroll_speed(980, 0, 1000, 15) - 18.18) < 0.01)
})

test('CA10 celda cortada con tolerancia de 1 px', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const is_cell_truncated = funcion_de(edicion, 'is_cell_truncated', RUTA_EDICION)
	assert.equal(is_cell_truncated(200, 200), false)
	assert.equal(is_cell_truncated(201, 200), false)
	assert.equal(is_cell_truncated(202, 200), true)
})

test('CA11 acciones a la derecha: prop, ancho por defecto null, estilo como la izquierda, fila idempotente', function () {
	const defaults = cargar_nuevo(RUTA_DEFAULTS)
	const izquierda = cargar_nuevo(RUTA_IZQUIERDA)
	// Hoy fallback_column_width_px('table_right_options') da 200 y debe dar null (ancho automático).
	assert.equal(defaults.fallback_column_width_px('table_right_options'), null)
	assert.equal(defaults.default_column_width_for_property({ key: 'table_right_options' }), null)
	const right_options_property = funcion_de(izquierda, 'right_options_property', RUTA_IZQUIERDA)
	assert.deepEqual(right_options_property(), {
		key: 'table_right_options', text: 'Acciones (derecha)', locked_visible: true, no_usar_en_filtros: true,
	})
	// Hoy devuelve null para la derecha.
	assert.deepEqual(
		izquierda.left_options_content_style({ key: 'table_right_options', table_width: 100, table_wrap_content: false }),
		{ width: 'max-content', minWidth: 'calc(100px - 30px)', maxWidth: 'none' }
	)
	const edicion = cargar_nuevo(RUTA_EDICION)
	const ensure_right_options_row = funcion_de(edicion, 'ensure_right_options_row', RUTA_EDICION)
	let una_vez = ensure_right_options_row(filas())
	let derechas = una_vez.filter(function (row) { return row.key === 'table_right_options' })
	assert.equal(derechas.length, 1)
	assert.equal(una_vez[una_vez.length - 1].key, 'table_right_options')
	let dos_veces = ensure_right_options_row(una_vez)
	assert.equal(dos_veces.filter(function (row) { return row.key === 'table_right_options' }).length, 1)
	assert.deepEqual(dos_veces, una_vez)
})

test('CA12 decisión del botón y registro/sesión por tabla', function () {
	const edicion = cargar_nuevo(RUTA_EDICION)
	const choose_button_action = funcion_de(edicion, 'choose_button_action', RUTA_EDICION)
	const table_key = funcion_de(edicion, 'table_key', RUTA_EDICION)
	assert.equal(choose_button_action({ editing: true, table_available: true, is_mobile: false }), 'finish')
	assert.equal(choose_button_action({ editing: false, table_available: true, is_mobile: false }), 'start')
	assert.equal(choose_button_action({ editing: false, table_available: true, is_mobile: true }), 'modal')
	assert.equal(choose_button_action({ editing: false, table_available: false, is_mobile: false }), 'modal')
	assert.equal(table_key('sale', 'por_entregar'), 'sale|por_entregar')
	assert.equal(table_key('sale', null), 'sale|')

	// Sesión con un `vue` simulado (Vue.observable / set / delete mínimos).
	const vue_simulado = {
		__esModule: true,
		default: {
			observable: function (o) { return o },
			set: function (o, k, v) { o[k] = v },
			delete: function (o, k) { delete o[k] },
		},
	}
	const sesion = cargar_nuevo(RUTA_SESION, { vue: vue_simulado })
	let clave = 'sale|'
	assert.equal(sesion.has_editable_table(clave), false)
	sesion.register_editable_table(clave)
	sesion.register_editable_table(clave)
	sesion.unregister_editable_table(clave)
	assert.equal(sesion.has_editable_table(clave), true)
	sesion.unregister_editable_table(clave)
	assert.equal(sesion.has_editable_table(clave), false)

	let entrada = filas()
	sesion.open_session(clave, entrada)
	let abierta = sesion.get_session(clave)
	let iniciales = JSON.stringify(abierta.initial_rows)
	abierta.rows[2].width = 999
	assert.equal(JSON.stringify(sesion.get_session(clave).initial_rows), iniciales)
	assert.notEqual(sesion.get_session(clave).rows[2].width, sesion.get_session(clave).initial_rows[2].width)
	// amend_session_rows aplica la transformación a las filas actuales y a las iniciales.
	sesion.amend_session_rows(clave, function (rows) {
		return rows.concat([{ key: 'extra', label: 'Extra', visible: true, order: 99, width: 100, wrap_content: false }])
	})
	let enmendada = sesion.get_session(clave)
	assert.equal(enmendada.rows.filter(function (r) { return r.key === 'extra' }).length, 1)
	assert.equal(enmendada.initial_rows.filter(function (r) { return r.key === 'extra' }).length, 1)
	sesion.close_session(clave)
	assert.equal(sesion.get_session(clave), null)
})
