import Vue from 'vue'

/**
 * Registro de tablas editables y sesión de edición de columnas, por tabla.
 *
 * El botón de columnas (en el encabezado del listado) y la tabla (varios niveles más abajo) están en ramas
 * distintas del árbol de componentes. Se comunican por este módulo reactivo (`Vue.observable`, el mismo
 * patrón de critical_catalog_recovery.js), sin pasar por Vuex ni por eventos globales.
 *
 * Clave de tabla: `table_key(model_name, preference_scope)` de column_editing.js.
 */

/**
 * Estado reactivo.
 *  - registered: clave -> cantidad de instancias de tabla montadas (puede haber dos un instante al cambiar de ruta).
 *  - sessions:   clave -> { initial_rows, rows, store_snapshot, preview_props } mientras la tabla está en edición.
 */
const state = Vue.observable({
	registered: {},
	sessions: {},
})

/**
 * Copia profunda de filas (sólo datos planos).
 *
 * @param {Array} rows Filas.
 * @returns {Array}
 */
function copy_rows(rows) {
	return JSON.parse(JSON.stringify(rows || []))
}

/**
 * Una tabla editable se montó: se anota para que el botón sepa que puede editar sobre ella.
 *
 * @param {string} key Clave de la tabla.
 * @returns {void}
 */
export function register_editable_table(key) {
	Vue.set(state.registered, key, (state.registered[key] || 0) + 1)
}

/**
 * Una tabla editable se desmontó.
 *
 * @param {string} key Clave de la tabla.
 * @returns {void}
 */
export function unregister_editable_table(key) {
	let count = (state.registered[key] || 0) - 1
	if (count > 0) {
		Vue.set(state.registered, key, count)
		return
	}
	Vue.delete(state.registered, key)
}

/**
 * Si hay una tabla editable montada para esa clave.
 *
 * @param {string} key Clave de la tabla.
 * @returns {boolean}
 */
export function has_editable_table(key) {
	return (state.registered[key] || 0) > 0
}

/**
 * Abre la sesión de edición: guarda una copia de las filas iniciales y otra de trabajo, y la foto de las
 * columnas que el store del módulo tenía antes de la vista previa (para restaurarlas si no se guarda).
 *
 * @param {string} key Clave de la tabla.
 * @param {Array} rows Filas actuales de la preferencia.
 * @param {Object|null} [store_snapshot] Foto de snapshot_props_to_show; null si no hay nada que restaurar.
 * @returns {void}
 */
export function open_session(key, rows, store_snapshot) {
	Vue.set(state.sessions, key, {
		initial_rows: copy_rows(rows),
		rows: copy_rows(rows),
		store_snapshot: store_snapshot || null,
		// Referencia del props_to_show que dejó la última vista previa en el store; null = todavía no hubo ninguna.
		preview_props: null,
	})
}

/**
 * Sesión abierta de la tabla.
 *
 * @param {string} key Clave de la tabla.
 * @returns {{initial_rows: Array, rows: Array, store_snapshot: (Object|null), preview_props: (Array|null)}|null} null si no se está editando.
 */
export function get_session(key) {
	return state.sessions[key] || null
}

/**
 * Reemplaza las filas de trabajo de la sesión (cada cambio discreto: soltar, alternar salto, soltar el borde).
 *
 * @param {string} key Clave de la tabla.
 * @param {Array} rows Filas nuevas.
 * @returns {void}
 */
export function set_session_rows(key, rows) {
	if (!state.sessions[key]) {
		return
	}
	state.sessions[key].rows = copy_rows(rows)
}

/**
 * Anota la referencia del props_to_show que la vista previa acaba de dejar en el store. Al salir sin cambios sólo se
 * devuelve la foto si el store sigue con esa referencia (ver props_to_show_restore_commit): si otro escribió después,
 * lo suyo es más nuevo que la foto.
 *
 * @param {string} key Clave de la tabla.
 * @param {Array|null} props El props_to_show que quedó en el store (null si el módulo no guarda columnas).
 * @returns {void}
 */
export function set_session_preview_props(key, props) {
	if (!state.sessions[key]) {
		return
	}
	state.sessions[key].preview_props = props || null
}

/**
 * Aplica una transformación a las filas de trabajo Y a las iniciales (por ejemplo, sumar la columna de acciones
 * de la derecha cuando se detecta): así "no tocar nada" no cuenta como cambio.
 *
 * @param {string} key Clave de la tabla.
 * @param {Function} transform Recibe las filas y devuelve las filas nuevas.
 * @returns {void}
 */
export function amend_session_rows(key, transform) {
	let session = state.sessions[key]
	if (!session) {
		return
	}
	session.initial_rows = copy_rows(transform(session.initial_rows))
	session.rows = copy_rows(transform(session.rows))
}

/**
 * Cierra la sesión de edición.
 *
 * @param {string} key Clave de la tabla.
 * @returns {void}
 */
export function close_session(key) {
	if (state.sessions[key]) {
		Vue.delete(state.sessions, key)
	}
}
