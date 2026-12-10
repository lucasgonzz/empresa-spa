/**
 * Funciones puras de la misión ventas-eliminadas-y-devoluciones.
 *
 * Viven acá (y no dentro de los componentes) para poder probarlas con node sin webpack ni navegador.
 * No dependen de Vue, del store ni de la red.
 */

/**
 * Valor de la selección del modal de eliminar cuando el usuario elige "Otro motivo" y escribe el
 * motivo a mano. Cualquier otro valor de la selección es el id de un motivo de la lista.
 */
export const OPCION_OTRO_MOTIVO = 'otro'

/**
 * Texto que se muestra cuando una venta eliminada no tiene motivo cargado (ventas viejas, o bajas
 * hechas por el asistente, el borrado masivo o un presupuesto, que no piden motivo).
 */
const TEXTO_SIN_MOTIVO = 'Sin motivo cargado'

/**
 * Indica si lo que eligió el usuario alcanza para confirmar la eliminación.
 *
 * @param {number|string|null|undefined} seleccion Id del motivo elegido, OPCION_OTRO_MOTIVO o vacío.
 * @param {string|null|undefined} texto Texto libre escrito para "Otro motivo".
 * @returns {boolean} true si hay un motivo de la lista, o "otro" con texto no vacío.
 */
export function motivo_valido(seleccion, texto) {
	if (seleccion === null || typeof seleccion === 'undefined' || seleccion === '') {
		return false
	}
	if (seleccion === OPCION_OTRO_MOTIVO) {
		return typeof texto === 'string' && texto.trim().length > 0
	}
	return true
}

/**
 * Arma el cuerpo JSON del DELETE api/sale/{id} con el motivo elegido.
 *
 * Con un motivo de la lista manda su id y NO el texto; con "Otro motivo" manda el texto sin espacios
 * en los bordes y el id en null. `exigir_motivo` le avisa a la API que esta baja viene de la
 * pantalla y que debe rechazarla si no hay motivo.
 *
 * @param {number|string} seleccion Id del motivo o OPCION_OTRO_MOTIVO.
 * @param {string|null} texto Texto libre (sólo se usa con "otro").
 * @returns {{exigir_motivo: number, sale_deletion_reason_id: (number|string|null), deletion_reason_text: (string|null)}}
 */
export function cuerpo_de_eliminacion(seleccion, texto) {
	if (seleccion === OPCION_OTRO_MOTIVO) {
		return {
			exigir_motivo: 1,
			sale_deletion_reason_id: null,
			deletion_reason_text: String(texto || '').trim(),
		}
	}
	return {
		exigir_motivo: 1,
		sale_deletion_reason_id: seleccion,
		deletion_reason_text: null,
	}
}

/**
 * Devuelve el motivo listo para mostrar en pantalla.
 *
 * @param {string|null|undefined} motivo Motivo ya resuelto por la API (nombre o texto libre).
 * @returns {string} El motivo, o "Sin motivo cargado" si viene vacío.
 */
export function motivo_para_mostrar(motivo) {
	if (typeof motivo === 'string' && motivo.trim().length > 0) {
		return motivo
	}
	return TEXTO_SIN_MOTIVO
}

/**
 * Texto del badge amarillo de devoluciones del listado de ventas.
 *
 * @param {number|string|null|undefined} cantidad `devoluciones_count` de la venta (puede venir como texto).
 * @returns {string} '' si no hay devoluciones, '1 devolución' o 'N devoluciones'.
 */
export function texto_badge_devoluciones(cantidad) {
	const numero = Number(cantidad)
	if (!numero || numero < 1) {
		return ''
	}
	if (numero === 1) {
		return '1 devolución'
	}
	return numero + ' devoluciones'
}

/**
 * Ruta (relativa a VUE_APP_API_URL) para imprimir una devolución.
 *
 * La misma ruta sirve para la nota de crédito sin facturar y para la facturada en ARCA: la API decide
 * qué PDF devuelve según el movimiento.
 *
 * @param {{id: number}} devolucion Devolución del endpoint sale/{id}/devoluciones.
 * @returns {string} '/current-acount/pdf/{id}'.
 */
export function url_impresion_devolucion(devolucion) {
	return '/current-acount/pdf/' + devolucion.id
}
