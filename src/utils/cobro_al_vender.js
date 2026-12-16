/**
 * Cobro al vender (misión masquito-puntos-por-metodo-de-pago).
 *
 * Una venta a cuenta corriente puede cobrar una parte en el momento ("Cobrar una parte ahora"). Esa
 * parte viaja en el POST api/sale como `cobro_al_vender`, con el contrato:
 *   [{ current_acount_payment_method_id: int, amount: number, caja_id: int|null }]
 * La clave es opcional: sin filas no se manda y la venta se guarda como siempre.
 *
 * Esta función es PURA (sin store, sin red): la usan el chequeo previo al guardado y el payload del
 * store, y se prueba con node --test (tests/cobro-al-vender-puntos.test.cjs). La API vuelve a validar
 * todo (CobroAlVenderHelper::validar): lo de acá sólo evita llegar al 422 con un aviso claro.
 */

/* Tolerancia de centavos al comparar contra el total (la misma que usa la API: total + 0,01). */
const TOLERANCIA_CENTAVOS = 0.01

/**
 * Indica si un valor de formulario está vacío (sin elegir o sin escribir).
 *
 * @param {*} valor Lo que haya en el campo (número, texto, null, undefined).
 * @returns {boolean} true si no hay nada cargado (null, undefined, '' o 0).
 */
function esta_vacio(valor) {
	return valor === null || typeof valor === 'undefined' || valor === '' || Number(valor) === 0
}

/**
 * Normaliza el renglón de "Cobrar una parte ahora" y devuelve las filas del contrato o el motivo
 * por el que no se puede guardar.
 *
 * - Renglón vacío (sin medio ni importe): sin filas y sin error (flujo de hoy, no se cobra nada).
 * - Con algo cargado: exige medio, importe mayor a 0 y no mayor al total, y caja si el comercio tiene cajas.
 *
 * @param {Object} parametros
 * @param {Object|null|undefined} parametros.renglon {current_acount_payment_method_id, amount, caja_id}; los
 *        valores pueden venir como texto desde los selects e inputs.
 * @param {number|string} parametros.total Total de la venta, tope del importe cobrado.
 * @param {boolean} parametros.hay_cajas true si el comercio tiene cajas (entonces la caja es obligatoria).
 * @returns {{filas: Array<{current_acount_payment_method_id: number, amount: number, caja_id: (number|null)}>, error: (string|null)}}
 */
export function armar_cobro_al_vender({ renglon, total, hay_cajas }) {

	// Sin renglón o con todos los campos vacíos: no se cobra nada ahora, es el flujo de siempre.
	if (!renglon || (esta_vacio(renglon.current_acount_payment_method_id) && esta_vacio(renglon.amount))) {
		return { filas: [], error: null }
	}

	// Importe numérico del renglón (los inputs entregan texto; se acepta la coma decimal).
	const importe = Number(String(renglon.amount).replace(',', '.'))

	if (esta_vacio(renglon.current_acount_payment_method_id)) {
		return { filas: [], error: 'Elegí con qué medio de pago se cobra la parte que se paga ahora.' }
	}

	if (!isFinite(importe) || importe <= 0) {
		return { filas: [], error: 'El importe que se cobra ahora tiene que ser mayor a 0.' }
	}

	if (importe > Number(total) + TOLERANCIA_CENTAVOS) {
		return { filas: [], error: 'El importe que se cobra ahora no puede ser mayor al total de la venta.' }
	}

	if (hay_cajas && esta_vacio(renglon.caja_id)) {
		return { filas: [], error: 'Elegí en qué caja entra lo que se cobra ahora.' }
	}

	return {
		filas: [{
			current_acount_payment_method_id: Number(renglon.current_acount_payment_method_id),
			amount: importe,
			caja_id: esta_vacio(renglon.caja_id) ? null : Number(renglon.caja_id),
		}],
		error: null,
	}
}
