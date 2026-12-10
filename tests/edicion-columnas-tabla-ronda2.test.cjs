// Tests de la ronda 2 de la misión edicion-columnas-tabla (hallazgos H1 a H4 de .mision/REVISION-1.md).
//
// Son tests nuevos y aparte de tests/edicion-columnas-tabla.test.cjs (el de aceptación, que no se toca).
// Todo corre en node sin navegador: la lógica pura se carga con el loader común; los controladores DOM
// (arrastre/redimensionado y auto-scroll por hover) se prueban con un window/elemento simulados y una cola
// de requestAnimationFrame falsa; los métodos de los .vue (que no se pueden importar en node) se extraen
// del fuente y se ejecutan sobre un contexto simulado.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_CONTROLADOR = 'common-vue/helpers/column_drag_controller.js'
const RUTA_AUTO_SCROLL = 'common-vue/helpers/edge_auto_scroll.js'
const RUTA_TABLA = 'src/common-vue/components/display/table/Index.vue'
const RUTA_TABLA_BOOTSTRAP = 'src/common-vue/components/display/TableComponent.vue'

/**
 * Filas de un modelo SIN acciones a la izquierda: no existe la fila `table_left_options` (recetas, combos,
 * hojas de ruta, notas de crédito...), aunque el th de acciones igual se dibuja en la tabla.
 *
 * @returns {object[]}
 */
function filas_sin_acciones() {
	return [
		{ key: 'id', label: 'ID', visible: true, order: 0, width: 100, wrap_content: false },
		{ key: 'name', label: 'Nombre', visible: true, order: 1, width: 200, wrap_content: false },
		{ key: 'cost', label: 'Costo', visible: false, order: 2, width: 200, wrap_content: false },
		{ key: 'price', label: 'Precio', visible: true, order: 3, width: 150, wrap_content: false },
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
 * Cola falsa de requestAnimationFrame: guarda los callbacks y los corre a pedido.
 *
 * @returns {{pending: Function, flush: Function, request: Function, cancel: Function}}
 */
function crear_cola_raf() {
	let siguiente_id = 1
	let cola = new Map()
	return {
		request: function (callback) {
			let id = siguiente_id++
			cola.set(id, callback)
			return id
		},
		cancel: function (id) {
			cola.delete(id)
		},
		/** Cantidad de cuadros vivos (pedidos y no cancelados ni corridos). */
		pending: function () {
			return cola.size
		},
		/** Corre `rondas` cuadros: en cada uno ejecuta lo que había pedido al empezar. */
		flush: function (rondas) {
			for (let i = 0; i < rondas; i++) {
				let actuales = Array.from(cola.entries())
				cola.clear()
				actuales.forEach(function (par) { par[1]() })
			}
		},
	}
}

/**
 * Contenedor scrolleable falso: 1000 px de ancho visible desde x=0, sin barra vertical.
 *
 * @returns {object}
 */
function crear_contenedor() {
	let oyentes = {}
	return {
		scrollLeft: 0,
		offsetWidth: 1000,
		clientWidth: 1000,
		addEventListener: function (nombre, funcion) {
			oyentes[nombre] = (oyentes[nombre] || []).concat([funcion])
		},
		removeEventListener: function (nombre, funcion) {
			oyentes[nombre] = (oyentes[nombre] || []).filter(function (f) { return f !== funcion })
		},
		getBoundingClientRect: function () {
			return { left: 0, right: 1000, top: 0, bottom: 400, width: 1000, height: 400 }
		},
		emitir: function (nombre, evento) {
			(oyentes[nombre] || []).forEach(function (f) { f(evento) })
		},
		oyentes: oyentes,
	}
}

/**
 * Instala rAF falso y devuelve la cola; `restaurar()` deja el entorno como estaba.
 *
 * @returns {{cola: object, restaurar: Function}}
 */
function instalar_raf() {
	let cola = crear_cola_raf()
	let anterior_request = globalThis.requestAnimationFrame
	let anterior_cancel = globalThis.cancelAnimationFrame
	globalThis.requestAnimationFrame = cola.request
	globalThis.cancelAnimationFrame = cola.cancel
	return {
		cola: cola,
		restaurar: function () {
			globalThis.requestAnimationFrame = anterior_request
			globalThis.cancelAnimationFrame = anterior_cancel
		},
	}
}

// ---------------------------------------------------------------------------------------------------
// H3 — before_key ausente de las filas = antes de la primera fila
// ---------------------------------------------------------------------------------------------------

test('H3 mover antes de table_left_options en un modelo sin acciones a la izquierda lo deja primero', function () {
	const edicion = cargar(RUTA_EDICION)
	const rows = filas_sin_acciones()
	const resultado = edicion.move_column(rows, 'name', 'table_left_options')
	assert.deepEqual(claves(resultado), ['name', 'id', 'cost', 'price'])
	assert.deepEqual(resultado.map(function (row) { return row.order }), [0, 1, 2, 3])
	// No muta la entrada.
	assert.deepEqual(claves(rows), ['id', 'name', 'cost', 'price'])
})

test('H3 agregar desde la lista antes de table_left_options en un modelo sin acciones lo deja primero y visible', function () {
	const edicion = cargar(RUTA_EDICION)
	const resultado = edicion.add_column(filas_sin_acciones(), 'cost', 'table_left_options')
	assert.deepEqual(claves(resultado), ['cost', 'id', 'name', 'price'])
	assert.equal(resultado[0].visible, true)
})

test('H3 un before_key null sigue significando al final y uno que existe sigue funcionando', function () {
	const edicion = cargar(RUTA_EDICION)
	assert.deepEqual(claves(edicion.move_column(filas_sin_acciones(), 'id', null)), ['name', 'cost', 'price', 'id'])
	assert.deepEqual(claves(edicion.move_column(filas_sin_acciones(), 'price', 'name')), ['id', 'price', 'name', 'cost'])
})

// ---------------------------------------------------------------------------------------------------
// H2 — pausar/desenganchar el auto-scroll por hover frena el bucle rAF que ya corría
// ---------------------------------------------------------------------------------------------------

test('H2 edge_auto_scroll: tras desenganchar con el puntero en el margen no quedan cuadros vivos ni cambia scrollLeft', function () {
	const raf = instalar_raf()
	try {
		const auto_scroll = cargar(RUTA_AUTO_SCROLL)
		const contenedor = crear_contenedor()
		const handle = auto_scroll.bind_edge_auto_scroll(contenedor)
		// Puntero en el margen derecho: arranca el bucle y scrollea.
		contenedor.emitir('mousemove', { clientX: 990 })
		raf.cola.flush(3)
		assert.ok(contenedor.scrollLeft > 0, 'con el puntero en el margen tiene que scrollear')
		assert.ok(raf.cola.pending() > 0, 'el bucle sigue pidiendo cuadros mientras el puntero está en el margen')
		// Pausa (pointerdown de un gesto de edición): se desengancha.
		auto_scroll.unbind_edge_auto_scroll(handle)
		const posicion = contenedor.scrollLeft
		assert.equal(raf.cola.pending(), 0, 'no puede quedar ningún cuadro vivo tras desenganchar')
		raf.cola.flush(10)
		assert.equal(contenedor.scrollLeft, posicion, 'no puede seguir scrolleando tras desenganchar')
	} finally {
		raf.restaurar()
	}
})

/**
 * Extrae el texto de un método de un .vue (desde su firma hasta la llave que lo cierra).
 *
 * @param {string} fuente texto del .vue
 * @param {string} nombre nombre del método (por ejemplo `scroll_margenes`)
 * @returns {string}
 */
function extraer_metodo(fuente, nombre) {
	const inicio = fuente.search(new RegExp('\\n\\t\\t' + nombre + '\\(\\) \\{'))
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

/**
 * Extrae el hook beforeDestroy de un .vue (a un solo nivel de tabulación).
 *
 * @param {string} fuente texto del .vue
 * @returns {string}
 */
function extraer_before_destroy(fuente) {
	const inicio = fuente.search(/\n\tbeforeDestroy\(\) \{/)
	assert.ok(inicio !== -1, 'No se encontró beforeDestroy')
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

test('H2 display/table/Index.vue: pausar el auto-scroll por hover frena el bucle que ya corría', function () {
	const raf = instalar_raf()
	const documento_anterior = globalThis.document
	try {
		const fuente = fs.readFileSync(path.join(RAIZ, RUTA_TABLA), 'utf8')
		const metodos = new Function('return ({' +
			extraer_metodo(fuente, 'scroll_margenes') + ',' +
			extraer_metodo(fuente, 'unbind_scroll_margenes') + ',' +
			extraer_metodo(fuente, 'pause_hover_edge_scroll') + '})')()
		const contenedor = crear_contenedor()
		globalThis.document = { getElementById: function () { return contenedor } }
		const contexto = Object.assign({
			is_mobile: false,
			owner: { scroll_en_tablas: true },
			disable_scroll: false,
			hover_scroll_paused: false,
			id: 'tabla',
			scroll_bound_el: null,
			scroll_move_handler: null,
			scroll_leave_handler: null,
			scroll_stop_handler: null,
		}, metodos)
		contexto.scroll_margenes()
		contenedor.emitir('mousemove', { clientX: 990 })
		raf.cola.flush(3)
		assert.ok(contenedor.scrollLeft > 0, 'con el puntero en el margen tiene que scrollear')
		contexto.pause_hover_edge_scroll()
		const posicion = contenedor.scrollLeft
		assert.equal(raf.cola.pending(), 0, 'no puede quedar ningún cuadro vivo tras pausar')
		raf.cola.flush(10)
		assert.equal(contenedor.scrollLeft, posicion, 'no puede seguir scrolleando tras pausar')
	} finally {
		globalThis.document = documento_anterior
		raf.restaurar()
	}
})

test('H2 el beforeDestroy de las dos tablas baja el auto-scroll por hover (sin rAF vivo al destruir)', function () {
	const fuente_tabla = fs.readFileSync(path.join(RAIZ, RUTA_TABLA), 'utf8')
	assert.match(extraer_before_destroy(fuente_tabla), /unbind_scroll_margenes\(\)/)
	const fuente_bootstrap = fs.readFileSync(path.join(RAIZ, RUTA_TABLA_BOOTSTRAP), 'utf8')
	assert.match(extraer_before_destroy(fuente_bootstrap), /desenganchar_scroll_margenes\(\)/)
})

// ---------------------------------------------------------------------------------------------------
// H4 — el redimensionado no auto-scrollea ni cambia el ancho sin movimiento real
// ---------------------------------------------------------------------------------------------------

/**
 * Arma el entorno falso (window, document, rAF) y una celda para probar start_column_resize.
 *
 * @returns {object} entorno con `ejecutar`, `emitir`, `restaurar`
 */
function crear_entorno_resize() {
	const raf = instalar_raf()
	let oyentes = {}
	const ventana = {
		addEventListener: function (nombre, funcion) {
			oyentes[nombre] = (oyentes[nombre] || []).concat([funcion])
		},
		removeEventListener: function (nombre, funcion) {
			oyentes[nombre] = (oyentes[nombre] || []).filter(function (f) { return f !== funcion })
		},
		requestAnimationFrame: raf.cola.request,
		cancelAnimationFrame: raf.cola.cancel,
	}
	const clases = new Set()
	const documento = { body: { classList: { add: function (c) { clases.add(c) }, remove: function (c) { clases.delete(c) } } } }
	const anterior_window = globalThis.window
	const anterior_document = globalThis.document
	globalThis.window = ventana
	globalThis.document = documento
	const celda = {
		style: { width: '', minWidth: '', maxWidth: '' },
		getBoundingClientRect: function () { return { left: 880, right: 993, top: 0, width: 113 } },
	}
	const contenedor = crear_contenedor()
	contenedor.querySelectorAll = function () { return [celda] }
	return {
		cola: raf.cola,
		celda: celda,
		contenedor: contenedor,
		emitir: function (nombre, evento) {
			(oyentes[nombre] || []).forEach(function (f) { f(evento) })
		},
		restaurar: function () {
			globalThis.window = anterior_window
			globalThis.document = anterior_document
			raf.restaurar()
		},
	}
}

test('H4 un clic sin mover en la manija no cambia el ancho, no scrollea ni genera guardado (borde en el margen)', function () {
	const entorno = crear_entorno_resize()
	try {
		const controlador = cargar(RUTA_CONTROLADOR)
		let commits = []
		controlador.start_column_resize({
			event: { clientX: 985, clientY: 10 },
			key: 'table_left_options',
			start_width: 113,
			get_container: function () { return entorno.contenedor },
			on_state: function () {},
			on_commit: function (width) { commits.push(width) },
			on_end: function () {},
		})
		// Sin mover el mouse pasan varios cuadros: con el borde en los últimos 70 px no puede scrollear.
		entorno.cola.flush(5)
		assert.equal(entorno.contenedor.scrollLeft, 0, 'sin movimiento real no auto-scrollea')
		entorno.emitir('pointerup', { clientX: 985, clientY: 10 })
		assert.deepEqual(commits, [], 'un clic sin mover no confirma ningún ancho')
		assert.equal(entorno.celda.style.width, '', 'la celda vuelve a su estilo original (nada de 110px)')
		assert.equal(entorno.cola.pending(), 0, 'no queda ningún cuadro vivo al terminar')
	} finally {
		entorno.restaurar()
	}
})

test('H4 con movimiento real sí confirma el ancho y auto-scrollea en el margen', function () {
	const entorno = crear_entorno_resize()
	try {
		const controlador = cargar(RUTA_CONTROLADOR)
		let commits = []
		controlador.start_column_resize({
			event: { clientX: 985, clientY: 10 },
			key: 'name',
			start_width: 200,
			get_container: function () { return entorno.contenedor },
			on_state: function () {},
			on_commit: function (width) { commits.push(width) },
			on_end: function () {},
		})
		entorno.emitir('pointermove', { clientX: 990, clientY: 10, cancelable: false })
		entorno.cola.flush(3)
		assert.ok(entorno.contenedor.scrollLeft > 0, 'tras mover más que el umbral auto-scrollea en el margen')
		entorno.emitir('pointerup', { clientX: 990, clientY: 10 })
		assert.equal(commits.length, 1)
		assert.ok(commits[0] > 200)
		assert.equal(entorno.cola.pending(), 0)
	} finally {
		entorno.restaurar()
	}
})

// ---------------------------------------------------------------------------------------------------
// H1 — la baja del registro de tablas editables y del hover va al destruir la tabla
// ---------------------------------------------------------------------------------------------------

test('H1 el beforeDestroy de display/table/Index.vue da de baja el registro de tablas editables y el hover', function () {
	const fuente = fs.readFileSync(path.join(RAIZ, RUTA_TABLA), 'utf8')
	let bajas = []
	const gancho = new Function('unregister_editable_table', 'return ({' + extraer_before_destroy(fuente) + '})')(function (key) {
		bajas.push(key)
	})
	let llamados = []
	const contexto = {
		column_editing_registered_key: 'article',
		unbind_scroll_margenes: function () { llamados.push('unbind_scroll_margenes') },
		dejar_de_observar_ancho_visible: function () { llamados.push('dejar_de_observar_ancho_visible') },
		unbind_hover_expand: function () { llamados.push('unbind_hover_expand') },
	}
	gancho.beforeDestroy.call(contexto)
	assert.deepEqual(bajas, ['article'], 'tiene que sacar la tabla del registro al destruirse')
	assert.equal(contexto.column_editing_registered_key, null)
	assert.ok(llamados.indexOf('unbind_hover_expand') !== -1, 'tiene que desenganchar el hover que despliega la fila')
})

test('H1 observar_ancho_visible ya no da de baja el registro ni el hover (corre una vez, en mounted)', function () {
	const fuente = fs.readFileSync(path.join(RAIZ, RUTA_TABLA), 'utf8')
	let bajas = []
	const metodos = new Function('unregister_editable_table', 'return ({' + extraer_metodo(fuente, 'observar_ancho_visible') + '})')(function (key) {
		bajas.push(key)
	})
	const anterior = globalThis.ResizeObserver
	globalThis.ResizeObserver = function () { this.observe = function () {}; this.disconnect = function () {} }
	try {
		let desenganches = 0
		const contexto = {
			column_editing_registered_key: 'article',
			$refs: { cont_table: {} },
			medir_ancho_visible: function () {},
			dejar_de_observar_ancho_visible: function () {},
			unbind_hover_expand: function () { desenganches++ },
		}
		metodos.observar_ancho_visible.call(contexto)
		assert.deepEqual(bajas, [], 'observar el ancho no puede sacar la tabla del registro')
		assert.equal(contexto.column_editing_registered_key, 'article')
		assert.equal(desenganches, 0, 'observar el ancho no puede desenganchar el hover')
	} finally {
		globalThis.ResizeObserver = anterior
	}
})
