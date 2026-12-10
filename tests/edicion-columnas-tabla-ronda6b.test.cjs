// Tests de la ronda 6b de la misión edicion-columnas-tabla: regresión de R4-1 hallada en navegador tras a6386684.
//
// Sin preferencia guardada, al salir de la edición sin cambios la tabla tiene que volver EXACTAMENTE a lo de antes de
// entrar (props_to_show vacío = fallback 127/111), y no a los defaults del modelo que aplica el arranque de preferencias.
// Con preferencia guardada sigue valiendo R5-1 (queda la guardada). Corren en node sin navegador.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_SESION = 'common-vue/helpers/column_editing_session.js'
const RUTA_MIXIN = 'common-vue/mixins/column_editing_table.js'
const RUTA_HELPER = 'common-vue/helpers/column_preferences_helper.js'
const RUTA_TABLA = 'src/common-vue/components/display/table/Index.vue'
const RUTA_BOTON = 'src/common-vue/components/view/header/props-to-show/Index.vue'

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
 * Extrae del fuente de un .vue un método (a dos tabulaciones).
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

/** Módulo de sesión real con Vue de mentira. */
function cargar_sesion() {
	return cargar(RUTA_SESION, {
		vue: {
			__esModule: true,
			default: {
				observable: function (objeto) { return objeto },
				set: function (objeto, clave, valor) { objeto[clave] = valor },
				delete: function (objeto, clave) { delete objeto[clave] },
			},
		},
	})
}

/**
 * Store de mentira (article + caché de preferencias) con las mutaciones de __base_store.js.
 *
 * @param {Array} props_to_show columnas aplicadas al empezar
 * @param {Array} preferencias filas de table_column_preference guardadas ([] = el usuario no tiene ninguna)
 * @returns {object}
 */
function crear_store(props_to_show, preferencias) {
	const store = {
		state: {
			article: { props_to_show: props_to_show, props_to_show_por_ambito: {} },
			table_column_preference: { loaded: true, models: preferencias },
		},
		commit: function (nombre, valor) {
			if (nombre === 'article/set_props_to_show') {
				store.state.article.props_to_show = valor
			}
		},
	}
	return store
}

/**
 * Arranque de preferencias de mentira FIEL al real: respeta las mismas guardas y, si se le pasa
 * `{ only_when_saved: true }`, no hace nada cuando el caché no trae una preferencia para el módulo; sin esa opción y sin
 * preferencia aplica los defaults del modelo (lo que hace el real en el arranque normal).
 *
 * @param {object} store store de crear_store
 * @param {string} model_name módulo
 * @param {string} preference_type 'table'
 * @param {object} [opciones] opciones del arranque
 * @returns {boolean}
 */
function arranque_fiel(store, model_name, preference_type, opciones) {
	if (store.state[model_name].props_to_show.length > 0 || !store.state.table_column_preference.loaded) {
		return false
	}
	const guardada = store.state.table_column_preference.models.filter(function (fila) {
		return fila.model_name === model_name && fila.preference_type === preference_type
	})[0]
	if (!guardada && opciones && opciones.only_when_saved) {
		return false
	}
	store.commit(model_name + '/set_props_to_show', guardada ? guardada.props : [{ key: 'default', table_width: 100 }, { key: 'name', table_width: 300 }])
	return true
}

/**
 * Contexto del botón (props-to-show/Index.vue).
 *
 * @param {object} store store de crear_store
 * @returns {object}
 */
function contexto_boton(store) {
	const fuente = leer(RUTA_BOTON)
	const edicion = cargar(RUTA_EDICION)
	const sesion = cargar_sesion()
	const metodos = new Function(
		'get_session', 'close_session', 'rows_changed', 'should_clear_filters', 'props_to_show_restore_commit',
		'bootstrap_module_column_preferences_if_needed',
		'return ({' + ['finish_editing', 'restore_preview_snapshot', 'reapply_saved_preferences'].map(function (n) { return extraer_metodo(fuente, n) }).join(',') + '})'
	)(
		sesion.get_session, sesion.close_session, edicion.rows_changed, function () { return false }, edicion.props_to_show_restore_commit,
		arranque_fiel
	)
	return { sesion, contexto: Object.assign({ session_key: 'article', model_name: 'article', preference_scope: null, $store: store, $refs: { preferences_modal: {} } }, metodos) }
}

/**
 * Contexto de la tabla con el hook de destrucción del mixin.
 *
 * @param {object} store store de crear_store
 * @returns {object}
 */
function contexto_tabla(store) {
	const fuente = leer(RUTA_TABLA)
	const edicion = cargar(RUTA_EDICION)
	const sesion = cargar_sesion()
	const metodos = new Function(
		'get_session', 'close_session', 'rows_changed', 'props_to_show_restore_commit', 'bootstrap_module_column_preferences_if_needed',
		'return ({' + ['discard_unchanged_column_editing_session', 'reapply_saved_column_preferences'].map(function (n) { return extraer_metodo(fuente, n) }).join(',') + '})'
	)(sesion.get_session, sesion.close_session, edicion.rows_changed, edicion.props_to_show_restore_commit, arranque_fiel)
	const contexto = Object.assign({ column_editing_key: 'article', model_name: 'article', preference_scope: null, column_gesture: null, $store: store }, metodos)
	const mixin = cargar(RUTA_MIXIN).default
	return { sesion, contexto, destruir: function () { mixin.beforeDestroy.call(contexto) } }
}

/**
 * Abre la sesión como el botón y deja puesta la vista previa en el store.
 *
 * @param {object} store store de crear_store
 * @param {object} sesion módulo de sesión
 * @returns {void}
 */
function entrar_con_vista_previa(store, sesion) {
	const edicion = cargar(RUTA_EDICION)
	sesion.open_session('article', [{ key: 'id', width: 100 }], edicion.snapshot_props_to_show(store.state.article, null))
	const vista_previa = [{ key: 'id', table_width: 100 }, { key: 'name', table_width: 300 }]
	store.commit('article/set_props_to_show', vista_previa)
	sesion.get_session('article').preview_props = vista_previa
}

test('R4-1 con el botón: foto [], vista previa en el store, caché cargado SIN preferencia guardada -> queda [] (fallback 127/111)', function () {
	const store = crear_store([], [])
	const { contexto, sesion } = contexto_boton(store)
	entrar_con_vista_previa(store, sesion)
	contexto.finish_editing()
	assert.deepEqual(store.state.article.props_to_show, [], 'no se aplican los defaults del modelo')
})

test('R4-1 con la destrucción de la tabla: foto [], caché cargado SIN preferencia guardada -> queda []', function () {
	const store = crear_store([], [])
	const { destruir, sesion } = contexto_tabla(store)
	entrar_con_vista_previa(store, sesion)
	destruir()
	assert.deepEqual(store.state.article.props_to_show, [])
})

test('R5-1 sigue valiendo: con preferencia guardada (otra del mismo caché) queda la guardada, por botón y por destrucción', function () {
	const guardada = [{ key: 'orden_guardado', table_width: 70 }]
	const preferencias = [{ model_name: 'article', preference_type: 'table', props: guardada }]
	const con_boton = crear_store([], preferencias)
	const b = contexto_boton(con_boton)
	entrar_con_vista_previa(con_boton, b.sesion)
	b.contexto.finish_editing()
	assert.deepEqual(con_boton.state.article.props_to_show, guardada)
	const con_tabla = crear_store([], preferencias)
	const t = contexto_tabla(con_tabla)
	entrar_con_vista_previa(con_tabla, t.sesion)
	t.destruir()
	assert.deepEqual(con_tabla.state.article.props_to_show, guardada)
})

test('el arranque real, pedido con only_when_saved, no aplica defaults si el caché cargado no trae preferencia del módulo', function () {
	const commits = []
	const generals_falso = { __esModule: true, default: { methods: { tableColumnPreferenceColumnsFromStore: function () { return null } } } }
	const vacio = { __esModule: true }
	const helper = cargar(RUTA_HELPER, {
		'@/common-vue/config/column_preference_defaults': vacio,
		'@/mixins/generals': generals_falso,
		'@/common-vue/mixins/generals': generals_falso,
		'@/common-vue/helpers/article_dynamic_table_columns': vacio,
		'@/common-vue/helpers/dynamic_column_dependencies_status': { __esModule: true, article_dynamic_dependencies_ready: function () { return true } },
		'@/common-vue/helpers/table_left_options': vacio,
		'@/utils/lista_precio_final': vacio,
	})
	const store = {
		state: { article: { props_to_show: [], props_to_show_por_ambito: {} }, table_column_preference: { loaded: true, models: [] } },
		commit: function (nombre, valor) { commits.push([nombre, valor]) },
	}
	assert.equal(helper.bootstrap_module_column_preferences_if_needed(store, 'article', 'table', { only_when_saved: true }), false)
	assert.deepEqual(commits, [])
})
