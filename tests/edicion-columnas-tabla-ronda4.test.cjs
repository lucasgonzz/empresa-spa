// Tests de la ronda 4 de la misión edicion-columnas-tabla (hallazgos F1, F2 y F3 de .mision/INTERFAZ-1.md).
//
// Son tests nuevos y aparte de los de aceptación, ronda 2 y ronda 3 (que no se tocan). Corren en node sin
// navegador: los métodos de los .vue se extraen del fuente y se ejecutan sobre un contexto simulado; lo que
// es sólo estilo se fija leyendo el bloque de SASS del fuente.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_TABLA = 'src/common-vue/components/display/table/Index.vue'
const RUTA_CONTROLES = 'src/common-vue/components/display/column-editor/HeaderEditControls.vue'
const RUTA_MODAL = 'src/common-vue/components/view/header/props-to-show/Modal.vue'

/**
 * Lee un archivo del proyecto.
 *
 * @param {string} ruta ruta relativa a la raíz
 * @returns {string}
 */
function leer(ruta) {
	return fs.readFileSync(path.join(RAIZ, ruta), 'utf8')
}

/**
 * Extrae del fuente de un .vue un método (a dos tabulaciones), con o sin parámetros.
 *
 * @param {string} fuente texto del .vue
 * @param {string} nombre nombre del método
 * @returns {string}
 */
function extraer_metodo(fuente, nombre) {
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

/**
 * Devuelve las líneas (sin la cabecera) del bloque SASS que cuelga de la línea que cumple `patron`:
 * todas las siguientes con más sangría (en tabulaciones) que la de la cabecera.
 *
 * @param {string} fuente texto del archivo
 * @param {RegExp} patron cabecera del bloque (se aplica a la línea sin sangría)
 * @returns {string[]}
 */
function bloque_sass(fuente, patron) {
	const lineas = fuente.split('\n')
	const idx = lineas.findIndex(function (linea) { return patron.test(linea.trim()) })
	assert.ok(idx !== -1, 'No se encontró el bloque ' + patron)
	const sangria = lineas[idx].match(/^\t*/)[0].length
	const resultado = []
	for (let i = idx + 1; i < lineas.length; i++) {
		if (lineas[i].trim() === '') {
			continue
		}
		if (lineas[i].match(/^\t*/)[0].length <= sangria) {
			break
		}
		resultado.push(lineas[i].trim())
	}
	return resultado
}

// ---------------------------------------------------------------------------------------------------
// F1 (a): sin ancho configurado la columna se ve como en develop
// ---------------------------------------------------------------------------------------------------

/**
 * Contexto de display/table/Index.vue con header_column_classes y sus dependencias.
 *
 * @returns {object}
 */
function contexto_clases() {
	const fuente = leer(RUTA_TABLA)
	const edicion = cargar(RUTA_EDICION)
	const metodos = new Function('is_options_column_key', 'return ({' +
		extraer_metodo(fuente, 'header_column_classes') + ',' +
		extraer_metodo(fuente, 'is_options_column') + '})')(edicion.is_options_column_key)
	return Object.assign({ header_filter_fits_by_key: {} }, metodos)
}

test('F1a una columna SIN ancho configurado no lleva la clase de título recortado', function () {
	const contexto = contexto_clases()
	assert.ok(contexto.header_column_classes({ key: 'name', width: null }).indexOf('th-fixed-width') === -1)
	assert.ok(contexto.header_column_classes({ key: 'name' }).indexOf('th-fixed-width') === -1)
	assert.ok(contexto.header_column_classes({ key: 'name', width: 0 }).indexOf('th-fixed-width') === -1)
})

test('F1a una columna CON ancho explícito lleva la clase de título recortado (las de acciones no)', function () {
	const contexto = contexto_clases()
	assert.ok(contexto.header_column_classes({ key: 'name', width: 200 }).indexOf('th-fixed-width') !== -1)
	assert.ok(contexto.header_column_classes({ key: 'name', width: '60' }).indexOf('th-fixed-width') !== -1)
	assert.ok(contexto.header_column_classes({ key: 'table_left_options', width: 150 }).indexOf('th-fixed-width') === -1)
})

test('F1a el ellipsis del título y el ancho exacto del .cont-th viven sólo bajo .th-fixed-width', function () {
	const fuente = leer(RUTA_TABLA)
	const estilo = fuente.slice(fuente.indexOf('<style'))
	const bajo_fijo = bloque_sass(estilo, /^&\.th-fixed-width$/)
	assert.ok(bajo_fijo.indexOf('text-overflow: ellipsis') !== -1, 'el ellipsis va dentro de th-fixed-width')
	assert.ok(bajo_fijo.indexOf('width: 0') !== -1, 'el width 0 del cont-th va dentro de th-fixed-width')
	// Fuera de ese bloque no puede quedar ningún ellipsis ni width: 0 sobre el título o el cont-th.
	const sin_fijo = estilo.split('\n').filter(function (linea) { return linea.trim() === 'width: 0' || linea.trim() === 'text-overflow: ellipsis' })
	assert.equal(sin_fijo.length, 2, 'cada regla aparece una sola vez (la de th-fixed-width)')
})

// ---------------------------------------------------------------------------------------------------
// F1 (b): al entrar en edición la vista previa aplica las filas de la sesión de inmediato
// ---------------------------------------------------------------------------------------------------

test('F1b entrar en edición dispara la aplicación de las filas de la sesión al store', function () {
	const fuente = leer(RUTA_TABLA)
	const watcher = fuente.match(/\n\tcolumn_editing_active\(is_active\) \{[\s\S]*?\n\t\},/)
	assert.ok(watcher, 'no se encontró el watcher column_editing_active')
	assert.ok(/if \(is_active\) \{[\s\S]*preview_column_editing_session\(\)/.test(watcher[0]), 'el watcher llama a preview_column_editing_session al activarse')
})

test('F1b preview_column_editing_session aplica las filas de la sesión aunque props_to_show esté vacío', function () {
	const fuente = leer(RUTA_TABLA)
	const metodos = new Function('return ({' + extraer_metodo(fuente, 'preview_column_editing_session') + '})')()
	const aplicadas = []
	const filas = [{ key: 'name', width: 300 }, { key: 'id', width: 100 }]
	const contexto = Object.assign({
		column_editing_active: true,
		column_editing_rows: filas,
		apply_column_editing_rows: function (rows) { aplicadas.push(rows) },
	}, metodos)
	contexto.preview_column_editing_session()
	assert.equal(aplicadas.length, 1)
	assert.deepEqual(aplicadas[0], filas)
	// Sin edición activa o sin filas no hace nada.
	contexto.column_editing_active = false
	contexto.preview_column_editing_session()
	assert.equal(aplicadas.length, 1)
})

// ---------------------------------------------------------------------------------------------------
// F2: en una columna angosta el título se reconoce; los controles se superponen
// ---------------------------------------------------------------------------------------------------

test('F2 el interruptor de salto de línea no ocupa lugar en el título (va superpuesto)', function () {
	const fuente = leer(RUTA_CONTROLES)
	const estilo = fuente.slice(fuente.indexOf('<style'))
	const bloque = bloque_sass(estilo, /^\.header-edit-controls__wrap$/)
	assert.ok(bloque.indexOf('position: absolute') !== -1, 'el interruptor se posiciona absoluto sobre el th')
	assert.ok(bloque.every(function (linea) { return !/^margin-left/.test(linea) }), 'sin margen que le robe lugar al título')
})

test('F2 el título lleva title con el nombre completo y el th fijo lo corta con ellipsis', function () {
	const fuente = leer(RUTA_TABLA)
	assert.ok(/class="cont-th-label"\s+:title="header_plain_label\(field\)"/.test(fuente))
})

// ---------------------------------------------------------------------------------------------------
// F3: props-to-show/Modal.vue se re-sincroniza al abrirse y después de guardar filas
// ---------------------------------------------------------------------------------------------------

test('F3 el b-modal se re-sincroniza al abrirse (@show)', function () {
	const fuente = leer(RUTA_MODAL)
	assert.ok(/@show="on_modal_show"/.test(fuente), 'el b-modal escucha @show')
	const metodos = new Function('return ({' + extraer_metodo(fuente, 'on_modal_show') + '})')()
	let llamadas = 0
	const contexto = Object.assign({ sync_config_rows_only: function () { llamadas++ } }, metodos)
	contexto.on_modal_show()
	assert.equal(llamadas, 1)
})

test('F3 save_rows re-sincroniza config_rows desde el store después de aplicarlas', function () {
	const fuente = leer(RUTA_MODAL)
	const orden = []
	const metodos = new Function(
		'flatten_column_preference_rows_for_save',
		'clear_module_filters_after_column_change',
		'apply_column_preference_rows_to_module_store',
		'return ({' + extraer_metodo(fuente, 'save_rows') + '})'
	)(
		function (rows) { return rows },
		function () { orden.push('clear') },
		function () { orden.push('apply') }
	)
	const contexto = Object.assign({
		$store: { state: { article: { is_filtered: false, global_search_payload: null } } },
		model_name: 'article',
		ambito: null,
		config_rows: [{ key: 'viejo', width: 300 }],
		recargar_listado_despues_de_limpiar: function () { orden.push('recargar') },
		sync_config_rows_only: function () { orden.push('sync') },
		save_preference_in_api: function () { orden.push('api'); return Promise.resolve() },
	}, metodos)
	return contexto.save_rows([{ key: 'name', width: 60 }], { clear_filters: false }).then(function () {
		assert.deepEqual(orden, ['apply', 'sync', 'api'], 'primero el store, después el sync, después la API')
	})
})
