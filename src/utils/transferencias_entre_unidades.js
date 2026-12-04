/*
	Reglas puras de "Transferencias entre unidades" (misión transferencias-entre-unidades, c2).

	Etiqueta de cada estado, número de remito, precarga y validación de la recepción y del envío con los MISMOS textos que la
	API, armado de los cuerpos de las peticiones y solapas visibles según permisos. Sin Vue ni red: se prueba con node
	(tests/transferencias-entre-unidades.test.cjs).

	Una transferencia trae `transfer_status` ('pedido' | 'en_transito' | 'recibido' | 'recibido_con_diferencias' |
	'rechazado') y `lines` (renglones enviados con `sent_amount`, `received_amount` y `missing_amount`).
*/

/** Etiqueta de cada estado. */
const ETIQUETAS_DE_ESTADO = {
	pedido: 'Pedido',
	en_transito: 'En camino',
	recibido: 'Recibida',
	recibido_con_diferencias: 'Recibida con diferencias',
	rechazado: 'Rechazada',
}

/** Destinos válidos de una diferencia al recibir. */
const DESTINOS_DE_DIFERENCIA = ['faltante', 'merma', 'devolucion']

/**
 * Cantidad como número (0 si viene vacía o inválida).
 *
 * @param {Number|String|null} valor
 * @returns {Number}
 */
function a_numero(valor) {
	let numero = Number(valor)
	return isFinite(numero) ? numero : 0
}

/**
 * Cantidad sin ceros de más para los mensajes ("90", "2.5").
 *
 * @param {Number} valor
 * @returns {String}
 */
function texto_de_cantidad(valor) {
	return String(Math.round(a_numero(valor) * 100) / 100)
}

/**
 * Etiqueta del estado de una transferencia. Con un faltante pendiente de resolver dice «Con faltantes».
 *
 * @param {Object} transfer Transferencia.
 * @returns {String}
 */
export function etiqueta_de_estado(transfer) {
	let lineas = transfer && transfer.lines ? transfer.lines : []
	let con_faltante = lineas.filter(function(linea) {
		return a_numero(linea.missing_amount) > 0
	})
	if (con_faltante.length) {
		return 'Con faltantes'
	}
	return ETIQUETAS_DE_ESTADO[transfer ? transfer.transfer_status : ''] || ''
}

/**
 * Número de remito con ocho cifras ("00000001"); vacío si todavía no tiene.
 *
 * @param {Number|String|null} numero
 * @returns {String}
 */
export function numero_de_remito(numero) {
	if (!numero) {
		return ''
	}
	return ('00000000' + numero).slice(-8)
}

/**
 * Renglones para el modal de recepción: lo recibido se precarga con lo enviado y el destino queda sin elegir.
 *
 * @param {Object} detalle Detalle de la transferencia (con `lines`).
 * @returns {Array}
 */
export function lineas_para_recibir(detalle) {
	let resultado = []
	let lineas = detalle && detalle.lines ? detalle.lines : []
	lineas.forEach(function(linea) {
		resultado.push({
			line_id: linea.id,
			article_name: linea.article_name,
			lot_code: linea.lot_code,
			expiration_date: linea.expiration_date,
			sent_amount: linea.sent_amount,
			received_amount: linea.sent_amount,
			difference_destination: '',
		})
	})
	return resultado
}

/**
 * Diferencia de un renglón: enviado menos recibido (positiva si faltó, negativa si sobró).
 *
 * @param {Object} linea Renglón con `sent_amount` y `received_amount`.
 * @returns {Number}
 */
export function diferencia(linea) {
	return Math.round((a_numero(linea.sent_amount) - a_numero(linea.received_amount)) * 100) / 100
}

/**
 * Nombre del renglón para los mensajes: «Artículo» y, si tiene, "(lote L1)".
 *
 * @param {Object} linea
 * @param {String} nombre Nombre del artículo.
 * @returns {String}
 */
function nombre_con_lote(linea, nombre) {
	return '«' + nombre + '»' + (linea.lot_code ? ' (lote ' + linea.lot_code + ')' : '')
}

/**
 * Valida la recepción antes de mandarla (mismos textos que la API).
 *
 * @param {Array} lineas Renglones del modal de recepción.
 * @returns {String|null} El texto del primer error, o null si está bien.
 */
export function validar_recepcion(lineas) {
	let error = null
	lineas.forEach(function(linea) {
		if (error) {
			return
		}
		if (a_numero(linea.received_amount) < 0) {
			error = 'La cantidad recibida no puede ser negativa.'
		} else if (diferencia(linea) > 0 && DESTINOS_DE_DIFERENCIA.indexOf(linea.difference_destination) == -1) {
			error = 'Elegí qué pasa con la diferencia de ' + nombre_con_lote(linea, linea.article_name) + ': queda como faltante, es merma o vuelve al origen.'
		}
	})
	return error
}

/**
 * Valida el envío antes de mandarlo: si se eligieron lotes tienen que sumar lo que se envía (mismo texto que la API).
 *
 * @param {Array} renglones { article_id, article_name, amount, lots: [{ article_lot_id, amount }] }
 * @returns {String|null} El texto del primer error, o null si está bien.
 */
export function validar_envio(renglones) {
	let error = null
	renglones.forEach(function(renglon) {
		if (error || !renglon.lots || !renglon.lots.length) {
			return
		}
		let suma = 0
		renglon.lots.forEach(function(lote) {
			suma += a_numero(lote.amount)
		})
		if (Math.abs(suma - a_numero(renglon.amount)) > 0.001) {
			error = 'En «' + renglon.article_name + '» los lotes suman ' + texto_de_cantidad(suma) + ' y vas a enviar ' + texto_de_cantidad(renglon.amount) + '.'
		}
	})
	return error
}

/**
 * Cuerpo del POST de envío.
 *
 * @param {Array} renglones { article_id, article_variant_id?, amount, lots? }
 * @param {String} notes Observaciones del envío.
 * @returns {Object} { notes, articles: [{ article_id, article_variant_id, amount, lots }] }
 */
export function armar_payload_envio(renglones, notes) {
	let articulos = []
	renglones.forEach(function(renglon) {
		let lotes = []
		;(renglon.lots || []).forEach(function(lote) {
			lotes.push({ article_lot_id: a_numero(lote.article_lot_id), amount: a_numero(lote.amount) })
		})
		articulos.push({
			article_id: a_numero(renglon.article_id),
			article_variant_id: renglon.article_variant_id ? a_numero(renglon.article_variant_id) : null,
			amount: a_numero(renglon.amount),
			lots: lotes,
		})
	})
	return { notes: notes || '', articles: articulos }
}

/**
 * Cuerpo del POST de recepción: sin `difference_destination` cuando el renglón no tiene diferencia.
 *
 * @param {Array} lineas Renglones del modal de recepción.
 * @returns {Object} { lines: [{ line_id, received_amount, difference_destination? }] }
 */
export function armar_payload_recepcion(lineas) {
	let resultado = []
	lineas.forEach(function(linea) {
		let renglon = { line_id: linea.line_id, received_amount: a_numero(linea.received_amount) }
		if (diferencia(linea) > 0) {
			renglon.difference_destination = linea.difference_destination
		}
		resultado.push(renglon)
	})
	return { lines: resultado }
}

/**
 * Solapas de Unidades de negocio que ve el usuario, en orden.
 *
 * @param {Function} can `can(slug)` del usuario.
 * @returns {Array} Ids de solapa: 'tablero', 'unidades' y 'transferencias'.
 */
export function pestanias_visibles(can) {
	let solapas = []
	if (can('unidades_negocio.index')) {
		solapas.push('tablero', 'unidades')
	}
	if (can('unidades_transferencias.index')) {
		solapas.push('transferencias')
	}
	return solapas
}

/**
 * Valida el pedido antes de mandarlo (mismos textos que la API). Un artículo con variantes se pide siempre por variante.
 *
 * @param {Object} form { from_address_id, to_address_id, articulos: [{ id, name, amount, variants?, article_variant_id? }] }
 * @returns {String|null} El texto del primer error, o null si está bien.
 */
export function validar_pedido(form) {
	if (!form.from_address_id || !form.to_address_id) {
		return 'Elegí la sucursal de origen y la de destino.'
	}
	if (form.from_address_id == form.to_address_id) {
		return 'El depósito de origen y el de destino tienen que ser distintos.'
	}
	let con_cantidad = (form.articulos || []).filter(function(articulo) {
		return a_numero(articulo.amount) > 0
	})
	if (!con_cantidad.length) {
		return 'Agregá al menos un artículo con cantidad mayor a cero.'
	}
	let error = null
	con_cantidad.forEach(function(articulo) {
		if (!error && articulo.variants && articulo.variants.length && !articulo.article_variant_id) {
			error = 'Elegí la variante de «' + articulo.name + '».'
		}
	})
	return error
}

/**
 * Cuerpo del POST del pedido (el mismo `articles` que el movimiento de depósito): sólo los artículos con cantidad, cada uno con
 * su variante si la tiene.
 *
 * @param {Object} form { from_address_id, to_address_id, notes, articulos }
 * @returns {Object} { from_address_id, to_address_id, notes, articles: [{ id, pivot: { amount, article_variant_id } }] }
 */
export function armar_payload_pedido(form) {
	let articulos = []
	;(form.articulos || []).forEach(function(articulo) {
		if (a_numero(articulo.amount) > 0) {
			articulos.push({
				id: a_numero(articulo.id),
				pivot: {
					amount: a_numero(articulo.amount),
					article_variant_id: articulo.article_variant_id ? a_numero(articulo.article_variant_id) : null,
				},
			})
		}
	})
	return {
		from_address_id: form.from_address_id,
		to_address_id: form.to_address_id,
		notes: form.notes || '',
		articles: articulos,
	}
}

/**
 * Opciones del select de variante de un artículo (la primera es «Variante», sin elegir).
 *
 * @param {Array} variantes Variantes del artículo ({ id, variant_description }).
 * @returns {Array} [{ value, text }]
 */
export function opciones_de_variante(variantes) {
	let opciones = [{ value: null, text: 'Variante' }]
	;(variantes || []).forEach(function(variante) {
		opciones.push({ value: variante.id, text: variante.variant_description })
	})
	return opciones
}
