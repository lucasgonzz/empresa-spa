/**
 * Opción del comercio «Contar en la caja del día lo cobrado de las ventas pendientes de entrega» (misión
 * soporte-t211-m85, ticket #211) y cálculo de «Cobrado / Saldo» de una venta.
 *
 * Son reglas puras (sin Vue, sin axios, sin store): las usan el store de vender, el panel «Cobrar una parte
 * ahora», la tarjeta de venta de la hoja de ruta, el listado de Ventas y la columna «Cobrado / saldo» de Por
 * entregar. La API es la que decide qué entra en la caja de cada día; la SPA sólo lee la opción y muestra lo
 * cobrado.
 */
import { condicion_de_venta, CONDICION_CUENTA_CORRIENTE, CONDICION_CONTADO } from '@/utils/condicion_de_venta'

// Nombre de la columna de `users` donde el dueño guarda la opción (0/1). Compatible hacia atrás: una API que no
// la manda se lee como apagada.
export const CAMPO_COBROS_POR_ENTREGAR = 'cobros_por_entregar_en_fecha_de_cobro'

/**
 * Pasa un importe (número o texto de la API) a centavos enteros, para no arrastrar errores de coma flotante.
 *
 * @param {Number|String|null|undefined} importe Importe en pesos.
 * @returns {Number} Centavos enteros; 0 si el valor no es un número.
 */
function a_centavos(importe) {
	const numero = Number(importe)
	return Number.isFinite(numero) ? Math.round(numero * 100 + 1e-8) : 0
}

/**
 * Indica si el comercio tiene prendida la opción de contar lo cobrado de las ventas pendientes de entrega.
 *
 * La opción es del comercio y vive en la fila del dueño: si recibe un empleado (tiene `owner_id` y su `owner`
 * cargado) lee la del dueño, nunca la propia columna del empleado, que nadie escribe. Sin dueño cargado
 * un empleado se toma como apagada.
 *
 * @param {Object|null|undefined} usuario El dueño o un empleado (con su `owner`), como viene de la API.
 * @returns {Boolean} true sólo si la opción vale 1, '1' o true; 0, null, ausente o sin usuario = apagada.
 */
export function opcion_activa(usuario) {
	if (!usuario) {
		return false
	}

	// Un empleado se resuelve por su dueño; si el dueño no vino cargado no se puede saber: apagada.
	const duenio = usuario.owner_id ? usuario.owner : usuario
	if (!duenio) {
		return false
	}

	// Number() cubre 1, '1' y true; 0, '', null, undefined y 'texto' dan 0 o NaN y quedan apagados.
	return Number(duenio[CAMPO_COBROS_POR_ENTREGAR]) === 1
}

/**
 * Cuánto de una venta ya se cobró y cuánto falta, según lo que muestra la cuenta corriente del cliente.
 *
 * - Venta de contado (sin cliente, omitida de la cuenta corriente o sin débito): se cobró en el acto, cobrado =
 *   total y saldo 0; `a_cuenta_corriente` es false.
 * - Venta a cuenta corriente: se parte del débito (`current_acount.debe`) y lo cobrado sale de su estado, igual
 *   que en cobrado_del_debito_de_la_venta: `pagado` = todo, `pagandose` = lo imputado (con tope en el débito),
 *   `sin_pagar` = nada. Una `current_acount` sin `debe` (por ejemplo una nota de crédito) no cuenta como cobro:
 *   cobrado 0 y saldo = total de la venta.
 * - Venta contenedora de una facturación o sin venta: todo en 0 y fuera de la cuenta corriente.
 *
 * @param {Object|null|undefined} sale Venta tal como la devuelve el listado (con `current_acount` si la tiene).
 * @returns {{cobrado: Number, saldo: Number, a_cuenta_corriente: Boolean}} Importes en pesos.
 */
export function cobrado_y_saldo(sale) {
	// Sin venta: no hay nada que mostrar.
	if (!sale) {
		return { cobrado: 0, saldo: 0, a_cuenta_corriente: false }
	}

	const condicion = condicion_de_venta(sale)
	const total_en_centavos = a_centavos(sale.total)

	// Venta contenedora de una facturación (la condición vuelve vacía): no se calcula nada.
	if (condicion === '') {
		return { cobrado: 0, saldo: 0, a_cuenta_corriente: false }
	}

	// Contado: entró el total en el momento de la venta.
	if (condicion === CONDICION_CONTADO) {
		return { cobrado: total_en_centavos / 100, saldo: 0, a_cuenta_corriente: false }
	}

	// A cuenta corriente: sin débito válido no se sabe de cobros, se muestra todo el total como saldo.
	const debito = sale.current_acount
	const debe_en_centavos = debito ? a_centavos(debito.debe) : 0
	if (condicion !== CONDICION_CUENTA_CORRIENTE || !(debe_en_centavos > 0)) {
		return { cobrado: 0, saldo: total_en_centavos / 100, a_cuenta_corriente: true }
	}

	// Lo cobrado depende del estado del débito; nunca supera lo que se debía.
	let cobrado_en_centavos = 0
	if (debito.status == 'pagado') {
		cobrado_en_centavos = debe_en_centavos
	} else if (debito.status == 'pagandose') {
		cobrado_en_centavos = Math.min(Math.max(a_centavos(debito.pagandose), 0), debe_en_centavos)
	}

	return {
		cobrado: cobrado_en_centavos / 100,
		saldo: (debe_en_centavos - cobrado_en_centavos) / 100,
		a_cuenta_corriente: true,
	}
}
