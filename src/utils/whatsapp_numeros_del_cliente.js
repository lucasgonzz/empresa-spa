/**
 * Reglas puras del envío de comprobantes por WhatsApp a "otros números" del cliente (misión
 * whatsapp-numeros-del-cliente, pedido de Servian): qué PDF y qué texto lleva cada tipo de movimiento de la
 * cuenta corriente, cómo se ordena la lista de números usados y dónde se dibuja el panel.
 *
 * Las usan WhatsappBtn.vue y List.vue (cuenta corriente) y las prueba tests/whatsapp-numeros-del-cliente.test.cjs.
 */

// Margen mínimo (px) entre el panel y el borde de la ventana, y separación (px) entre el panel y el botón.
const MARGEN = 8
const SEPARACION = 4

// Nota de débito cargada a mano (con o sin tilde, sin distinguir mayúsculas).
const NOTA_DE_DEBITO = /^nota de d[eé]bito/i

/**
 * Deja sólo los dígitos de un texto (api.whatsapp.com no acepta espacios, guiones ni el +).
 *
 * @param {string|number|null|undefined} texto
 * @returns {string} Los dígitos, o '' si no hay.
 */
export function solo_digitos(texto) {
	if (texto === null || typeof texto === 'undefined') {
		return ''
	}
	return String(texto).replace(/\D/g, '')
}

/**
 * Fecha dd/mm/aaaa de un valor ISO ('2026-11-20T10:00:00.000000Z'), tomando los primeros 10 caracteres para que
 * la zona horaria no corra el día.
 *
 * @param {string|null} fecha_iso
 * @returns {string} La fecha, o '' si no se puede leer.
 */
function fecha_corta(fecha_iso) {
	const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha_iso || '')
	return partes ? partes[3] + '/' + partes[2] + '/' + partes[1] : ''
}

/**
 * Indica si el detalle del movimiento es el de una nota de débito manual.
 *
 * @param {Object} movimiento
 * @returns {boolean}
 */
function es_nota_de_debito(movimiento) {
	return NOTA_DE_DEBITO.test(String(movimiento.detalle || '').trim())
}

/**
 * Decide qué comprobante se manda por WhatsApp desde un movimiento de la cuenta corriente. Mismo orden que
 * `showDetails` de List.vue.
 *
 * @param {Object|null} movimiento Movimiento de cuenta corriente (lo que devuelve CreditAccountController@index).
 * @param {string} api_url URL base de la API del comercio.
 * @returns {Object|null} null (proveedor o sin id: no hay botón), `{tipo: 'sale'}` (lo arma WhatsappBtn con la
 *          venta) o `{tipo: 'current_acount', id, url, etiqueta}` (PDF del propio movimiento y cómo nombrarlo).
 */
export function envio_del_movimiento(movimiento, api_url) {
	if (!movimiento || !movimiento.client_id || !movimiento.id) {
		return null
	}
	const base = api_url + '/current-acount/pdf/' + movimiento.id
	const con_numero = (nombre) => movimiento.num_receipt ? nombre + ' N° ' + movimiento.num_receipt : nombre
	let url = base + '/0'
	let etiqueta = 'el comprobante «' + (movimiento.detalle || '') + '»'

	if (movimiento.status === 'nota_credito') {
		url = base
		etiqueta = con_numero('la nota de crédito')
	} else if (movimiento.status === 'pago_from_client') {
		url = base
		etiqueta = con_numero('el comprobante de pago')
	} else if (movimiento.sale_id && movimiento.sale) {
		return { tipo: 'sale' }
	} else if (es_nota_de_debito(movimiento)) {
		etiqueta = 'la nota de débito del ' + fecha_corta(movimiento.created_at)
	}
	return { tipo: 'current_acount', id: movimiento.id, url, etiqueta }
}

/**
 * Como `envio_del_movimiento`, pero sólo para los comprobantes que la cuenta corriente ofrece por WhatsApp:
 * venta, nota de crédito, nota de débito y pago. Un saldo inicial u otro ajuste sin comprobante da null.
 *
 * @param {Object|null} movimiento
 * @param {string} api_url
 * @returns {Object|null}
 */
export function envio_pedido_del_movimiento(movimiento, api_url) {
	const envio = envio_del_movimiento(movimiento, api_url)
	if (!envio) {
		return null
	}
	const pedido = envio.tipo === 'sale'
		|| movimiento.status === 'nota_credito'
		|| movimiento.status === 'pago_from_client'
		|| es_nota_de_debito(movimiento)
	return pedido ? envio : null
}

/**
 * Texto del mensaje de un comprobante de cuenta corriente. El de venta y presupuesto no pasa por acá.
 *
 * @param {string|null} nombre Primer nombre del cliente en mayúsculas ('' o null: saludo genérico).
 * @param {string} etiqueta Cómo se nombra el comprobante ('la nota de crédito N° 12').
 * @param {string} url Link del PDF (con token).
 * @returns {string}
 */
export function mensaje_del_envio(nombre, etiqueta, url) {
	const saludo = nombre ? 'Hola ' + nombre + ', ' : 'Hola, '
	return saludo + 'te envío ' + etiqueta + ': ' + url
}

/**
 * Lista nueva con `numero` primero y sin repetir su teléfono (para refrescar la lista local al usar o agregar un
 * número). No modifica la lista que recibe.
 *
 * @param {Array} lista Números `{id, phone}` ordenados por último uso.
 * @param {Object} numero El número recién usado.
 * @returns {Array}
 */
export function subir_numero(lista, numero) {
	const resto = (lista || []).filter(item => item.phone !== numero.phone)
	return [numero].concat(resto)
}

/**
 * Dónde dibujar el panel (`position: fixed`) respecto del botón: a la derecha si entra con margen; si no, abajo
 * (con `left` recortado a la ventana); si abajo tampoco entra, arriba. `top` nunca baja de 8.
 *
 * @param {Object} rect Rectángulo del botón (`getBoundingClientRect`).
 * @param {number} ancho Ancho del panel.
 * @param {number} alto Alto del panel.
 * @param {number} ventana_ancho
 * @param {number} ventana_alto
 * @returns {{top: number, left: number, lado: string}} `lado`: 'derecha', 'abajo' o 'arriba'.
 */
export function posicion_del_panel(rect, ancho, alto, ventana_ancho, ventana_alto) {
	const left_maximo = ventana_ancho - ancho - MARGEN
	const entra_a_lo_alto = alto <= ventana_alto - MARGEN * 2

	if (entra_a_lo_alto && rect.right + SEPARACION + ancho <= ventana_ancho - MARGEN) {
		// A la derecha, alineado con el borde superior del botón (o subido lo justo para no salirse por abajo).
		const top = Math.max(MARGEN, Math.min(rect.top, ventana_alto - alto - MARGEN))
		return { top, left: rect.right + SEPARACION, lado: 'derecha' }
	}

	const left = Math.max(MARGEN, Math.min(rect.left, left_maximo))
	if (rect.bottom + SEPARACION + alto <= ventana_alto - MARGEN) {
		return { top: rect.bottom + SEPARACION, left, lado: 'abajo' }
	}
	return { top: Math.max(MARGEN, rect.top - alto - SEPARACION), left, lado: 'arriba' }
}
