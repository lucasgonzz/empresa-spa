/**
 * Nota de credito de proveedor aplicada a la compra elegida (mision soporte-t250-m82, ticket #250).
 *
 * Hasta esta mision la nota de credito de importe libre se registraba sin destino y la API la
 * imputaba a la deuda mas vieja (FIFO), aunque el usuario hubiera marcado una compra en la cuenta
 * corriente del proveedor. Con la extension `nota_credito_proveedor_a_compra` prendida y UNA compra
 * pendiente marcada, el modal le avisa a que compra se aplica y manda `to_pay_id`.
 *
 * Lo que vive aca son las reglas puras (sin store ni `this`) que usa NotaCredito.vue. El contrato
 * con la API (`to_pay_id` opcional) esta en .mision/PLAN.md §2.4: sin `to_pay_id` el envio es
 * identico al de siempre.
 */
import { redondear_a_centavos, saldo_pendiente } from '@/utils/pago_a_varios_movimientos'

// Estados de una deuda a la que se le puede aplicar una nota de credito.
const ESTADOS_CON_DEUDA = ['sin_pagar', 'pagandose']

/**
 * Pasa un importe a numero a centavos. Un valor vacio o no numerico cuenta como 0.
 *
 * @param {*} valor Lo que escribio la persona (string, number o '').
 * @returns {Number}
 */
function a_importe(valor) {
	let numero = Number(valor)

	if (isNaN(numero)) {
		return 0
	}

	return redondear_a_centavos(numero)
}

/**
 * Decide a que compra se aplicaria la nota de credito segun lo seleccionado en la cuenta corriente.
 *
 * Estados:
 * - `no_aplica`: la extension esta apagada o la cuenta no es de un proveedor. El modal es el de hoy.
 * - `sin_seleccion`: no hay nada marcado. El modal es el de hoy (FIFO).
 * - `valido`: exactamente una deuda pendiente (debe > 0, sin haber, no provisoria, sin_pagar o
 *   pagandose, con saldo). Lleva `movimiento` y `saldo`.
 * - `invalido`: hay seleccion pero no sirve; lleva `motivo` para explicarlo.
 *
 * @param {Array} seleccionados Movimientos seleccionados en la lista de la cuenta corriente.
 * @param {String} from_model_name 'provider' para la cuenta de un proveedor.
 * @param {Boolean} extension_prendida Si el comercio tiene `nota_credito_proveedor_a_compra`.
 * @returns {{estado: String, movimiento: (Object|null), saldo: Number, motivo: String}}
 */
export function destino_de_la_nota_credito(seleccionados, from_model_name, extension_prendida) {
	let resultado = { estado: 'no_aplica', movimiento: null, saldo: 0, motivo: '' }

	if (!extension_prendida || from_model_name != 'provider') {
		return resultado
	}

	if (!seleccionados || !seleccionados.length) {
		resultado.estado = 'sin_seleccion'
		return resultado
	}

	resultado.estado = 'invalido'

	if (seleccionados.length > 1) {
		resultado.motivo = 'Seleccionaste ' + seleccionados.length + ' movimientos. '
			+ 'La nota de crédito se aplica a una sola compra: dejá seleccionada sólo esa.'
		return resultado
	}

	let movimiento = seleccionados[0]
	let saldo = saldo_pendiente(movimiento)

	// Es deuda pendiente si es un debito (no pago ni nota de credito), no provisorio y con saldo.
	let es_deuda_pendiente = Number(movimiento.debe) > 0
		&& !(Number(movimiento.haber) > 0)
		&& !movimiento.is_provisorio
		&& ESTADOS_CON_DEUDA.indexOf(movimiento.status) != -1
		&& saldo > 0

	if (!es_deuda_pendiente) {
		resultado.motivo = 'El movimiento seleccionado (' + (movimiento.detalle || '#' + movimiento.id)
			+ ') no es una deuda pendiente: no se le puede aplicar la nota de crédito.'
		return resultado
	}

	resultado.estado = 'valido'
	resultado.movimiento = movimiento
	resultado.saldo = saldo

	return resultado
}

/**
 * Cuanto de la nota se aplica a la compra elegida y cuanto sobra para las demas deudas.
 *
 * @param {Number|String} monto Importe de la nota (puede venir vacio).
 * @param {Number} saldo Saldo pendiente de la compra.
 * @returns {{a_la_compra: Number, remanente: Number}} A centavos.
 */
export function aplicacion_prevista(monto, saldo) {
	let importe = a_importe(monto)

	if (importe <= 0) {
		return { a_la_compra: 0, remanente: 0 }
	}

	let a_la_compra = Math.min(importe, a_importe(saldo))

	return {
		a_la_compra: redondear_a_centavos(a_la_compra),
		remanente: redondear_a_centavos(importe - a_la_compra),
	}
}

/**
 * Parametros extra del POST de la nota de credito: `to_pay_id` sólo con destino valido y con la
 * persona queriendo aplicarla ahi. En cualquier otro caso `{}` y el envio es el de siempre.
 *
 * @param {Object} destino Resultado de destino_de_la_nota_credito().
 * @param {Boolean} aplicar Si dejo tildado "Aplicar primero a esta compra".
 * @returns {Object}
 */
export function parametros_de_destino(destino, aplicar) {
	if (destino && destino.estado == 'valido' && aplicar) {
		return { to_pay_id: destino.movimiento.id }
	}

	return {}
}

/**
 * Si el boton "Registrar" puede usarse. Con una seleccion invalida queda bloqueado hasta que la
 * persona confirme que la quiere registrar sin elegir compra.
 *
 * @param {Object} destino Resultado de destino_de_la_nota_credito().
 * @param {Boolean} sin_destino_confirmado Tildo "Registrarla sin elegir compra".
 * @returns {Boolean}
 */
export function puede_registrar(destino, sin_destino_confirmado) {
	if (destino && destino.estado == 'invalido') {
		return !!sin_destino_confirmado
	}

	return true
}

/**
 * Importe con formato de la pantalla ($ 1.234,50).
 *
 * @param {Number} valor
 * @returns {String}
 */
export function importe_con_formato(valor) {
	let texto = redondear_a_centavos(valor).toFixed(2)
	let partes = texto.split('.')

	return '$ ' + partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + partes[1]
}
