/**
 * Condición de una venta para la columna opcional «Condición de venta» del listado de Ventas (misión
 * soporte-t205-m67, ticket #205).
 *
 * Es la regla pura (sin Vue, sin axios, sin store) y la usa el método de celda
 * `get_sale_condicion_de_venta` de mixins/model_functions.js. Replica el criterio de cuenta corriente de la
 * API (client_id + omitir_en_cuenta_corriente + save_current_acount). NO mira la cuenta corriente creada, su
 * estado, el saldo ni los medios de pago: la condición describe cómo se hizo la venta y no cambia cuando la
 * deuda se paga después.
 */

// Texto de la celda para una venta que se cobró en el acto (mostrador, contado con cliente, omisión explícita).
export const CONDICION_CONTADO = 'Contado'

// Texto de la celda para una venta que quedó en la cuenta corriente del cliente.
export const CONDICION_CUENTA_CORRIENTE = 'Cuenta corriente'

/**
 * Clasifica la venta como contado o cuenta corriente.
 *
 * Orden de la regla:
 * 1. Venta contenedora de una facturación (is_consolidacion_facturacion): celda vacía.
 * 2. Sin cliente: Contado.
 * 3. omitir_en_cuenta_corriente verdadero: Contado.
 * 4. save_current_acount definido y falso: Contado (no hay débito que atribuir).
 * 5. Resto: Cuenta corriente (incluye omitir NULL de registros viejos y save_current_acount ausente/NULL,
 *    que equivale al default 1 de la columna).
 *
 * @param {Object|null|undefined} sale Venta tal como la devuelve el listado.
 * @returns {String} 'Contado', 'Cuenta corriente' o '' (sin venta o venta contenedora).
 */
export function condicion_de_venta(sale) {
	if (!sale) {
		return ''
	}

	// Se usa Number() porque un "0" serializado como texto sería truthy.
	if (Number(sale.is_consolidacion_facturacion)) {
		return ''
	}

	// Sin cliente (null, 0, '', undefined): venta de mostrador.
	if (!(Number(sale.client_id) > 0)) {
		return CONDICION_CONTADO
	}

	// Omisión explícita de la cuenta corriente: contado con cliente.
	if (Number(sale.omitir_en_cuenta_corriente)) {
		return CONDICION_CONTADO
	}

	// Sólo si el dato viene definido y no nulo se aplica; ausente/NULL = default 1 (va a cuenta corriente).
	if (typeof sale.save_current_acount !== 'undefined' && sale.save_current_acount !== null
		&& !Number(sale.save_current_acount)) {
		return CONDICION_CONTADO
	}

	return CONDICION_CUENTA_CORRIENTE
}
