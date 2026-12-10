// Tests de la ronda 3 de la misión edicion-columnas-tabla (.mision/REVISION-2.md).
//
// Son tests nuevos y aparte de los de aceptación y de ronda 2 (que no se tocan). Corren en node sin navegador:
// la lógica pura se carga con el loader común y los métodos de los .vue se extraen del fuente y se ejecutan
// sobre un contexto simulado.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_TABLA = 'src/common-vue/components/display/table/Index.vue'
const RUTA_TABLA_BOOTSTRAP = 'src/common-vue/components/display/TableComponent.vue'

/**
 * Filas de un modelo SIN acciones a ninguno de los dos lados (Artículos, Ventas...): no existen las filas
 * `table_left_options` ni `table_right_options`, aunque la tabla dibuje igual los dos th de acciones.
 *
 * @returns {object[]}
 */
function filas_sin_acciones() {
	return [
		{ key: 'id', label: 'ID', visible: true, order: 0, width: 100, wrap_content: false },
		{ key: 'name', label: 'Nombre', visible: true, order: 1, width: 200, wrap_content: false },
		{ key: 'cost', label: 'Costo', visible: false, order: 2, width: 100, wrap_content: false },
		{ key: 'price', label: 'Precio', visible: true, order: 3, width: 100, wrap_content: false },
	]
}

/**
 * Keys de las filas en el orden del arreglo.
 *
 * @param {object[]} rows filas
 * @returns {string[]}
 */
function claves(rows) {
	return rows.map(function (row) { return row.key })
}

/**
 * Extrae del fuente de un .vue un método con o sin parámetros (a dos tabulaciones).
 *
 * @param {string} fuente texto del .vue
 * @param {string} nombre nombre del método
 * @returns {string}
 */
function extraer_metodo_con_args(fuente, nombre) {
	const inicio = fuente.search(new RegExp('\\n\\t\\t' + nombre + '\\([^)]*\\) \\{'))
	assert.ok(inicio !== -1, 'No se encontró el método ' + nombre)
	const apertura = fuente.indexOf('{', inicio)
	let nivel = 0
	let fin = apertura
	for (let i = apertura; i < fuente.length; i++) {
		if (fuente[i] === '{') {
			nivel++
		} else if (fuente[i] === '}') {
			nivel--
			if (nivel === 0) {
				fin = i
				break
			}
		}
	}
	return fuente.slice(inicio + 1, fin + 1).trim()
}

// ---------------------------------------------------------------------------------------------------
// before_key ausente: según el lado del th de acciones
// ---------------------------------------------------------------------------------------------------

test('R3 mover antes de table_right_options ausente deja la columna ÚLTIMA', function () {
	const edicion = cargar(RUTA_EDICION)
	const rows = filas_sin_acciones()
	const resultado = edicion.move_column(rows, 'name', 'table_right_options')
	assert.deepEqual(claves(resultado), ['id', 'cost', 'price', 'name'])
	assert.deepEqual(resultado.map(function (row) { return row.order }), [0, 1, 2, 3])
	assert.deepEqual(claves(rows), ['id', 'name', 'cost', 'price'], 'no muta la entrada')
})

test('R3 agregar desde la lista antes de table_right_options ausente la deja ÚLTIMA y visible', function () {
	const edicion = cargar(RUTA_EDICION)
	const resultado = edicion.add_column(filas_sin_acciones(), 'cost', 'table_right_options')
	assert.deepEqual(claves(resultado), ['id', 'name', 'price', 'cost'])
	assert.equal(resultado[3].visible, true)
})

test('R3 antes de table_left_options ausente sigue dejando la columna PRIMERA (mover y agregar)', function () {
	const edicion = cargar(RUTA_EDICION)
	assert.deepEqual(claves(edicion.move_column(filas_sin_acciones(), 'price', 'table_left_options')), ['price', 'id', 'name', 'cost'])
	assert.deepEqual(claves(edicion.add_column(filas_sin_acciones(), 'cost', 'table_left_options')), ['cost', 'id', 'name', 'price'])
})

test('R3 con table_right_options presente en las filas se mueve como una columna cualquiera', function () {
	const edicion = cargar(RUTA_EDICION)
	const rows = filas_sin_acciones()
	rows.push({ key: 'table_right_options', label: 'Acciones (derecha)', visible: true, order: 4, width: 100, wrap_content: false })
	assert.deepEqual(claves(edicion.move_column(rows, 'id', 'table_right_options')), ['name', 'cost', 'price', 'id', 'table_right_options'])
})

// ---------------------------------------------------------------------------------------------------
// Resolución desde el puntero (misma cuenta que hace column_drag_controller) para los dos th de acciones
// ---------------------------------------------------------------------------------------------------

/**
 * Resuelve el before_key como lo hace el controlador de arrastre y aplica el movimiento.
 *
 * @param {object} edicion módulo cargado
 * @param {string[]} keys keys de los th en pantalla
 * @param {object[]} rects rectángulos de los th
 * @param {number} pointer_x coordenada del puntero
 * @param {string} dragged_key columna arrastrada
 * @param {string} accion 'move' o 'add'
 * @returns {string[]} keys de las filas resultantes
 */
function resolver_desde_puntero(edicion, keys, rects, pointer_x, dragged_key, accion) {
	const rows = filas_sin_acciones()
	const raw_index = edicion.insertion_index_from_pointer(rects, pointer_x)
	const index = edicion.snap_insertion_index(keys, raw_index, rows, dragged_key)
	const before_key = index < keys.length ? keys[index] : null
	const resultado = accion === 'move'
		? edicion.move_column(rows, dragged_key, before_key)
		: edicion.add_column(rows, dragged_key, before_key)
	return claves(resultado)
}

test('R3 puntero sobre la mitad izquierda del th de acciones de la DERECHA (sin fila): queda última', function () {
	const edicion = cargar(RUTA_EDICION)
	// th en pantalla: acciones izquierda, id, name, price, acciones derecha.
	const keys = ['table_left_options', 'id', 'name', 'price', 'table_right_options']
	const rects = [
		{ left: 0, right: 50 }, { left: 50, right: 150 }, { left: 150, right: 350 },
		{ left: 350, right: 450 }, { left: 450, right: 550 },
	]
	// Mitad izquierda del th derecho (x=460) y fin de la tabla (x=540, 2ª mitad): ambos al final.
	assert.deepEqual(resolver_desde_puntero(edicion, keys, rects, 460, 'name', 'move'), ['id', 'cost', 'price', 'name'])
	assert.deepEqual(resolver_desde_puntero(edicion, keys, rects, 540, 'name', 'move'), ['id', 'cost', 'price', 'name'])
	assert.deepEqual(resolver_desde_puntero(edicion, keys, rects, 460, 'cost', 'add'), ['id', 'name', 'price', 'cost'])
})

test('R3 puntero sobre el th de acciones de la IZQUIERDA (sin fila): queda primera', function () {
	const edicion = cargar(RUTA_EDICION)
	const keys = ['table_left_options', 'id', 'name', 'price', 'table_right_options']
	const rects = [
		{ left: 0, right: 50 }, { left: 50, right: 150 }, { left: 150, right: 350 },
		{ left: 350, right: 450 }, { left: 450, right: 550 },
	]
	assert.deepEqual(resolver_desde_puntero(edicion, keys, rects, 10, 'price', 'move'), ['price', 'id', 'name', 'cost'])
	assert.deepEqual(resolver_desde_puntero(edicion, keys, rects, 10, 'cost', 'add'), ['cost', 'id', 'name', 'price'])
})

// ---------------------------------------------------------------------------------------------------
// CA24 — el th de acciones sin fila no muestra título de columna editable
// ---------------------------------------------------------------------------------------------------

/**
 * Arma el contexto de display/table/Index.vue con header_label y sus dependencias.
 *
 * @param {boolean} editando si la edición está activa
 * @param {string[]} keys_con_fila keys que tienen fila en la sesión
 * @returns {object}
 */
function contexto_header_label(editando, keys_con_fila) {
	const fuente = fs.readFileSync(path.join(RAIZ, RUTA_TABLA), 'utf8')
	const edicion = cargar(RUTA_EDICION)
	const metodos = new Function('is_options_column_key', 'return ({' +
		extraer_metodo_con_args(fuente, 'header_label') + ',' +
		extraer_metodo_con_args(fuente, 'is_options_column') + '})')(edicion.is_options_column_key)
	return Object.assign({
		column_editing_active: editando,
		column_editing_has_row: function (key) { return keys_con_fila.indexOf(key) !== -1 },
	}, metodos)
}

test('CA24 en edición el th de acciones SIN fila no muestra "Acciones" ni "Acciones (derecha)"', function () {
	const contexto = contexto_header_label(true, ['id', 'name'])
	const izquierda = contexto.header_label({ key: 'table_left_options', label: '' })
	const derecha = contexto.header_label({ key: 'table_right_options', label: '' })
	assert.ok(!/Acciones/.test(izquierda), 'izquierda sin fila: ' + izquierda)
	assert.ok(!/Acciones/.test(derecha), 'derecha sin fila: ' + derecha)
})

test('CA24 en edición el th de acciones CON fila sí muestra su nombre; fuera de edición no cambia', function () {
	const con_filas = contexto_header_label(true, ['table_left_options', 'table_right_options'])
	assert.equal(con_filas.header_label({ key: 'table_left_options', label: '' }), 'Acciones')
	assert.equal(con_filas.header_label({ key: 'table_right_options', label: '' }), 'Acciones (derecha)')
	const fuera = contexto_header_label(false, [])
	assert.equal(fuera.header_label({ key: 'table_left_options', label: '&nbsp' }), '&nbsp')
})

test('CA24 el th de acciones sin fila no ofrece los controles de edición', function () {
	// Los controles (interruptor de salto de línea y manija) ya cuelgan de column_editing_has_row: se fija.
	const fuente = fs.readFileSync(path.join(RAIZ, RUTA_TABLA), 'utf8')
	assert.ok(/v-if="column_editing_active && column_editing_has_row\(field\.key\)"/.test(fuente))
})

// ---------------------------------------------------------------------------------------------------
// TableComponent: pausar el auto-scroll por hover deja un indicador que el watcher de models respeta
// ---------------------------------------------------------------------------------------------------

test('R3 TableComponent: pausar/reanudar el hover usa hover_scroll_paused y enganchar lo respeta', function () {
	const fuente = fs.readFileSync(path.join(RAIZ, RUTA_TABLA_BOOTSTRAP), 'utf8')
	const pausa = extraer_metodo_con_args(fuente, 'pause_hover_edge_scroll')
	const reanuda = extraer_metodo_con_args(fuente, 'resume_hover_edge_scroll')
	const engancha = extraer_metodo_con_args(fuente, 'enganchar_scroll_margenes')
	assert.ok(/hover_scroll_paused\s*=\s*true/.test(pausa), 'pausar marca el indicador')
	assert.ok(/hover_scroll_paused\s*=\s*false/.test(reanuda), 'reanudar lo baja')
	assert.ok(/hover_scroll_paused/.test(engancha), 'enganchar no re-engancha durante la pausa')
	assert.ok(/hover_scroll_paused:\s*false/.test(fuente), 'el indicador está declarado en data')
})
