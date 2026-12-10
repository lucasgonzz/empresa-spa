// Tests de la ronda 5 de la misión edicion-columnas-tabla (hallazgos R4-1, R4-2 y notas a/b de .mision/REVISION-4.md).
//
// Son tests nuevos y aparte de los de aceptación, ronda 2, 3 y 4 (que no se tocan). Corren en node sin
// navegador: los métodos de los .vue se extraen del fuente y se ejecutan sobre un contexto simulado; lo que
// es sólo estilo se fija leyendo el bloque de SASS del fuente.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_SESION = 'common-vue/helpers/column_editing_session.js'
const RUTA_TABLA = 'src/common-vue/components/display/table/Index.vue'
const RUTA_TABLA_BOOTSTRAP = 'src/common-vue/components/display/TableComponent.vue'
const RUTA_BOTON = 'src/common-vue/components/view/header/props-to-show/Index.vue'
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
 * Devuelve las líneas (sin la cabecera) del bloque SASS que cuelga de la línea que cumple `patron`.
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
// R4-1: lo que se ve al salir del modo edición es lo guardado
// ---------------------------------------------------------------------------------------------------

test('R4-1 el snapshot del store del módulo se arma sin y con ámbito, y restaurarlo devuelve la mutación inversa', function () {
	const edicion = cargar(RUTA_EDICION)
	const props_previas = [{ key: 'id' }, { key: 'name' }]
	// Sin ámbito: props_to_show del módulo.
	const snapshot = edicion.snapshot_props_to_show({ props_to_show: props_previas, props_to_show_por_ambito: {} }, null)
	assert.deepEqual(edicion.props_to_show_restore_commit(snapshot, null), { mutation: 'set_props_to_show', payload: props_previas })
	// Con ámbito: props_to_show_por_ambito[ambito].
	const snapshot_ambito = edicion.snapshot_props_to_show({ props_to_show: [], props_to_show_por_ambito: { por_entregar: props_previas } }, 'por_entregar')
	assert.deepEqual(edicion.props_to_show_restore_commit(snapshot_ambito, 'por_entregar'), {
		mutation: 'set_props_to_show_por_ambito',
		payload: { ambito: 'por_entregar', props: props_previas },
	})
	// Un props_to_show vacío (usuario sin preferencia) también se restaura vacío.
	const snapshot_vacio = edicion.snapshot_props_to_show({ props_to_show: [] }, null)
	assert.deepEqual(edicion.props_to_show_restore_commit(snapshot_vacio, null), { mutation: 'set_props_to_show', payload: [] })
	// Sin snapshot (módulo que no soporta props_to_show) no hay nada que restaurar.
	assert.equal(edicion.snapshot_props_to_show(undefined, null), null)
	assert.equal(edicion.props_to_show_restore_commit(null, null), null)
})

test('R4-1 la sesión guarda el snapshot con el que se abrió', function () {
	const vue_falso = {
		__esModule: true,
		default: {
			observable: function (objeto) { return objeto },
			set: function (objeto, clave, valor) { objeto[clave] = valor },
			delete: function (objeto, clave) { delete objeto[clave] },
		},
	}
	const sesion = cargar(RUTA_SESION, { vue: vue_falso })
	const snapshot = { props: [{ key: 'id' }] }
	sesion.open_session('article', [{ key: 'id', width: 100 }], snapshot)
	assert.deepEqual(sesion.get_session('article').store_snapshot, snapshot)
	// Sin snapshot la sesión sigue abriéndose como antes.
	sesion.open_session('client', [{ key: 'id' }])
	assert.equal(sesion.get_session('client').store_snapshot, null)
})

/**
 * Contexto de props-to-show/Index.vue para probar start_editing / finish_editing / restore_preview_snapshot.
 *
 * @param {object} sesion sesión que devuelve get_session (o null)
 * @param {boolean} cambiaron si rows_changed dice que hubo cambios
 * @returns {{contexto: object, commits: Array, guardados: Array, cierres: Array}}
 */
function contexto_boton(sesion, cambiaron) {
	const fuente = leer(RUTA_BOTON)
	const edicion = cargar(RUTA_EDICION)
	const commits = []
	const guardados = []
	const cierres = []
	const metodos = new Function(
		'get_session', 'close_session', 'rows_changed', 'should_clear_filters', 'props_to_show_restore_commit',
		'return ({' + extraer_metodo(fuente, 'finish_editing') + ',' + extraer_metodo(fuente, 'restore_preview_snapshot') + '})'
	)(
		function () { return sesion },
		function (clave) { cierres.push(clave) },
		function () { return cambiaron },
		function () { return false },
		edicion.props_to_show_restore_commit
	)
	const contexto = Object.assign({
		session_key: 'article',
		model_name: 'article',
		preference_scope: null,
		$store: { commit: function (nombre, valor) { commits.push([nombre, valor]) } },
		$refs: { preferences_modal: { save_rows: function (rows) { guardados.push(rows) } } },
	}, metodos)
	return { contexto, commits, guardados, cierres }
}

test('R4-1 "Listo" sin cambios restaura el props_to_show previo a la vista previa (y no guarda)', function () {
	const previas = [{ key: 'id', width: 127 }]
	const sesion = {
		initial_rows: [{ key: 'id', width: 100 }],
		rows: [{ key: 'id', width: 100 }],
		store_snapshot: { props: previas },
	}
	const { contexto, commits, guardados, cierres } = contexto_boton(sesion, false)
	contexto.finish_editing()
	assert.deepEqual(cierres, ['article'])
	assert.equal(guardados.length, 0, 'sin cambios no hay PUT')
	assert.deepEqual(commits, [['article/set_props_to_show', previas]], 'la tabla vuelve a como estaba antes de entrar')
})

test('R4-1 "Listo" con cambios guarda y NO restaura (lo guardado es lo que se ve)', function () {
	const sesion = {
		initial_rows: [{ key: 'id', width: 100 }],
		rows: [{ key: 'id', width: 150 }],
		store_snapshot: { props: [{ key: 'id' }] },
	}
	const { contexto, commits, guardados } = contexto_boton(sesion, true)
	contexto.finish_editing()
	assert.equal(guardados.length, 1)
	assert.equal(commits.length, 0)
})

test('R4-1 start_editing toma el snapshot del store ANTES de abrir la sesión (que dispara la vista previa)', function () {
	const fuente = leer(RUTA_BOTON)
	const orden = []
	const metodos = new Function(
		'open_session', 'snapshot_props_to_show',
		'return ({' + extraer_metodo(fuente, 'start_editing') + '})'
	)(
		function (clave, filas, snapshot) { orden.push(['open', snapshot]) },
		function () { orden.push(['snapshot']); return { props: [] } }
	)
	const contexto = Object.assign({
		session_key: 'article',
		model_name: 'article',
		preference_scope: null,
		$store: { state: { article: { props_to_show: [] } } },
		$refs: { preferences_modal: { sync_config_rows_only: function () {}, config_rows: [] } },
	}, metodos)
	contexto.start_editing()
	assert.deepEqual(orden, [['snapshot'], ['open', { props: [] }]])
})

test('R4-1 una tabla que se destruye con la sesión sin cambios restaura el store y cierra la sesión', function () {
	const fuente = leer(RUTA_TABLA)
	const edicion = cargar(RUTA_EDICION)
	const commits = []
	const cierres = []
	let sesion = {
		initial_rows: [{ key: 'id', width: 100 }],
		rows: [{ key: 'id', width: 100 }],
		store_snapshot: { props: [{ key: 'id' }] },
	}
	const metodos = new Function(
		'get_session', 'close_session', 'rows_changed', 'props_to_show_restore_commit',
		'return ({' + extraer_metodo(fuente, 'discard_unchanged_column_editing_session') + '})'
	)(
		function () { return sesion },
		function (clave) { cierres.push(clave) },
		edicion.rows_changed,
		edicion.props_to_show_restore_commit
	)
	const contexto = Object.assign({
		column_editing_key: 'article',
		model_name: 'article',
		preference_scope: null,
		$store: { commit: function (nombre, valor) { commits.push([nombre, valor]) } },
	}, metodos)
	contexto.discard_unchanged_column_editing_session()
	assert.deepEqual(cierres, ['article'])
	assert.deepEqual(commits, [['article/set_props_to_show', [{ key: 'id' }]]])
	// Con cambios sin guardar no toca nada (el botón es el que guarda al destruirse).
	sesion = { initial_rows: [{ key: 'id', width: 100 }], rows: [{ key: 'id', width: 160 }], store_snapshot: { props: [] } }
	contexto.discard_unchanged_column_editing_session()
	assert.equal(cierres.length, 1)
	assert.equal(commits.length, 1)
	// El hook de destrucción (el del mixin de edición, que usa la tabla) lo invoca.
	assert.ok(/beforeDestroy\(\) \{[\s\S]*?this\.discard_unchanged_column_editing_session\(\)/.test(leer('src/common-vue/mixins/column_editing_table.js')))
})

// ---------------------------------------------------------------------------------------------------
// R4-2: el título de las columnas de acciones no ensancha la columna en edición
// ---------------------------------------------------------------------------------------------------

/**
 * Contexto de display/table/Index.vue con header_column_classes y sus dependencias.
 *
 * @param {boolean} editando valor de column_editing_active
 * @returns {object}
 */
function contexto_clases(editando) {
	const fuente = leer(RUTA_TABLA)
	const edicion = cargar(RUTA_EDICION)
	const metodos = new Function('is_options_column_key', 'return ({' +
		extraer_metodo(fuente, 'header_column_classes') + ',' +
		extraer_metodo(fuente, 'is_options_column') + '})')(edicion.is_options_column_key)
	return Object.assign({ header_filter_fits_by_key: {}, column_editing_active: editando }, metodos)
}

test('R4-2 en edición las columnas de acciones llevan la clase de título recortado, con o sin ancho', function () {
	const contexto = contexto_clases(true)
	;['table_left_options', 'table_right_options'].forEach(function (key) {
		assert.ok(contexto.header_column_classes({ key: key, width: 150 }).indexOf('th-fixed-width') !== -1, key + ' con ancho')
		assert.ok(contexto.header_column_classes({ key: key }).indexOf('th-fixed-width') !== -1, key + ' sin ancho')
	})
})

test('R4-2 fuera de edición las columnas de acciones siguen sin la clase (se ven como siempre)', function () {
	const contexto = contexto_clases(false)
	assert.ok(contexto.header_column_classes({ key: 'table_left_options', width: 150 }).indexOf('th-fixed-width') === -1)
	assert.ok(contexto.header_column_classes({ key: 'table_right_options' }).indexOf('th-fixed-width') === -1)
	// Una columna de datos sin ancho tampoco, esté o no en edición.
	assert.ok(contexto_clases(true).header_column_classes({ key: 'name', width: null }).indexOf('th-fixed-width') === -1)
})

// ---------------------------------------------------------------------------------------------------
// Nota (a): el modal queda con las filas recién guardadas, no con la caché vieja
// ---------------------------------------------------------------------------------------------------

test('Nota a: sync_config_rows_only con filas explícitas arma config_rows con ESAS filas y no con la caché', function () {
	const fuente = leer(RUTA_MODAL)
	const guardadas = [{ key: 'name', width: 60, wrap_content: true }]
	const metodos = new Function(
		'resolve_column_preference_rows', 'normalize_column_preference_rows', 'get_default_rows_for_model', 'fallback_column_width_px',
		'return ({' + extraer_metodo(fuente, 'sync_config_rows_only') + '})'
	)(
		function () { return [{ key: 'name', width: 300 }] },
		function (rows) { return rows },
		function () { return [{ key: 'name', width: 300 }] },
		function () { return 150 }
	)
	const contexto = Object.assign({ $store: {}, model_name: 'article', preference_type: 'table', config_rows: [] }, metodos)
	contexto.sync_config_rows_only(guardadas)
	assert.equal(contexto.config_rows[0].width, 60)
	assert.equal(contexto.config_rows[0].wrap_content, true)
	// Sin argumento sigue leyendo la caché (abrir el modal).
	contexto.sync_config_rows_only()
	assert.equal(contexto.config_rows[0].width, 300)
})

test('Nota a: save_rows sincroniza con las filas guardadas apenas se aplican', function () {
	const fuente = leer(RUTA_MODAL)
	const recibidas = []
	const metodos = new Function(
		'flatten_column_preference_rows_for_save',
		'clear_module_filters_after_column_change',
		'apply_column_preference_rows_to_module_store',
		'return ({' + extraer_metodo(fuente, 'save_rows') + '})'
	)(function (rows) { return rows }, function () {}, function () {})
	const contexto = Object.assign({
		$store: { state: { article: { is_filtered: false, global_search_payload: null } } },
		model_name: 'article',
		ambito: null,
		recargar_listado_despues_de_limpiar: function () {},
		sync_config_rows_only: function (rows) { recibidas.push(rows) },
		save_preference_in_api: function () { return Promise.resolve() },
	}, metodos)
	const filas = [{ key: 'name', width: 60 }]
	return contexto.save_rows(filas, { clear_filters: false }).then(function () {
		assert.deepEqual(recibidas, [filas])
	})
})

test('Nota a: después de refrescar la caché (getModels) el modal se vuelve a sincronizar', function () {
	const fuente = leer(RUTA_MODAL)
	const metodos = new Function('return ({' + extraer_metodo(fuente, 'save_preference_in_api') + '})')()
	const orden = []
	const contexto = Object.assign({
		model_name: 'article',
		preference_type: 'table',
		$api: { put: function () { orden.push('put'); return Promise.resolve() } },
		$store: {
			commit: function () {},
			dispatch: function () { orden.push('getModels'); return Promise.resolve() },
		},
		$toast: { error: function () { orden.push('toast') } },
		sync_config_rows_only: function () { orden.push('sync') },
	}, metodos)
	return contexto.save_preference_in_api([{ key: 'name' }]).then(function () {
		assert.deepEqual(orden, ['put', 'getModels', 'sync'])
	})
})

// ---------------------------------------------------------------------------------------------------
// Nota (b): la manija del ancho del buscador queda sobre el borde del th
// ---------------------------------------------------------------------------------------------------

test('Nota b: el contenedor del título del buscador no es el bloque de contención de la manija', function () {
	const fuente = leer(RUTA_TABLA_BOOTSTRAP)
	const estilo = fuente.slice(fuente.indexOf('<style'))
	const bloque = bloque_sass(estilo, /^\.table-component-th$/)
	assert.ok(bloque.indexOf('position: relative') === -1, 'sin position: relative: la manija y el interruptor se anclan al th (sticky)')
	// El th del encabezado sigue siendo sticky, o sea, bloque de contención de los controles absolutos.
	const thead = bloque_sass(estilo, /^thead th$/)
	assert.ok(thead.indexOf('position: sticky') !== -1)
})
