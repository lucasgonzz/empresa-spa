// offline_sales_history_db.js
//
// Lectura y escritura del historial local de ventas offline en IndexedDB (misión
// ventas-offline-ante-errores, 10/12/2026). La lógica está en offline_sales_history.js (pura).
//
// 🔴 NINGUNA función de acá rechaza: cada una atrapa y loguea el error. El historial es información;
// jamás puede frenar el guardado de una venta ni su subida.

import db from './db'
import {
	history_row_on_save,
	history_row_after_result,
	uuids_to_purge,
} from './offline_sales_history'

/**
 * Anota en el historial una venta que acaba de guardarse en el equipo.
 *
 * @param {Object} sale_data La venta tal como quedó en `db.sales` (con su `offline_uuid`).
 * @param {Object} [datos] `{motivo, detalle, cliente_nombre, owner_id}`.
 * @returns {Promise<void>} Nunca rechaza.
 */
export function save_history_row(sale_data, datos) {
	return db.offline_sales_history.put(history_row_on_save(sale_data, datos, new Date().toISOString()))
	.then(() => undefined)
	.catch(err => {
		console.log('No se pudo anotar la venta en el historial offline', err)
	})
}

/**
 * Anota el resultado de un intento de subida: lee la fila, le aplica el resultado y la guarda.
 *
 * @param {Object} venta_del_equipo Registro de `db.sales` que se intentó subir.
 * @param {Object} resultado Ver history_row_after_result().
 * @returns {Promise<void>} Nunca rechaza.
 */
export function record_upload_result(venta_del_equipo, resultado) {
	/** Clave de la fila (las ventas viejas sin uuid no se anotan: no hay con qué identificarlas). */
	let uuid = venta_del_equipo ? venta_del_equipo.offline_uuid : null
	if (!uuid) {
		return Promise.resolve()
	}
	return db.offline_sales_history.get(uuid)
	.then(fila_previa => {
		return db.offline_sales_history.put(history_row_after_result(fila_previa, venta_del_equipo, resultado, new Date().toISOString()))
	})
	.then(() => undefined)
	.catch(err => {
		console.log('No se pudo anotar el resultado en el historial offline', err)
	})
}

/**
 * Lo que necesita el modal: las ventas que siguen en el equipo y todo el historial. Se filtra por dueño
 * del lado JS (build_modal_rows).
 *
 * @returns {Promise<{ventas_del_equipo: Array, historial: Array}>} Nunca rechaza (devuelve vacíos).
 */
export function read_modal_data() {
	return Promise.all([db.sales.toArray(), db.offline_sales_history.toArray()])
	.then(resultados => {
		return { ventas_del_equipo: resultados[0], historial: resultados[1] }
	})
	.catch(err => {
		console.log('No se pudo leer el historial offline', err)
		return { ventas_del_equipo: [], historial: [] }
	})
}

/**
 * Borra del historial lo que ya no corresponde conservar (ver uuids_to_purge).
 *
 * @returns {Promise<void>} Nunca rechaza.
 */
export function purge_history() {
	return Promise.all([db.offline_sales_history.toArray(), db.sales.toArray()])
	.then(resultados => {
		/** uuid de lo que sigue en el equipo: esas filas nunca se purgan. */
		let uuids_en_equipo = []
		resultados[1].forEach(venta => {
			if (venta.offline_uuid) {
				uuids_en_equipo.push(venta.offline_uuid)
			}
		})
		let a_borrar = uuids_to_purge(resultados[0], uuids_en_equipo, Date.now())
		if (a_borrar.length) {
			return db.offline_sales_history.bulkDelete(a_borrar)
		}
	})
	.then(() => undefined)
	.catch(err => {
		console.log('No se pudo limpiar el historial offline', err)
	})
}
