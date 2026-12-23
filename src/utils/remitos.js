/**
 * Lógica pura de "Remitos y entregas" (extensión `remitos_entregas`).
 *
 * Acá vive todo lo que no necesita Vue ni la red, para poder probarlo con `node --test`
 * (tests/remitos.test.cjs):
 * - pendiente por renglón (pedido menos remitido),
 * - armado del cuerpo de `POST api/delivery-notes` (con `client_token` y lotes),
 * - reparto de la propuesta FEFO de lotes en la tabla y edición de las partes,
 * - validaciones locales con los mismos textos de la API,
 * - total con precios, textos de remitos, de pendientes y de la trazabilidad de un lote.
 *
 * Contrato con empresa-api: tests/Feature/Remitos/RemitosTestCase.php.
 */
import { formatear_numero, leer_numero, mensaje_de_error as mensaje_de_error_de_la_api } from '@/utils/formulas_produccion'

/** Tipo de remito que entrega lo pedido en una venta. */
export const TIPO_ENTREGA = 'delivery'

/** Tipo de remito de muestra: baja stock sin venta, sin deuda y sin factura. */
export const TIPO_MUESTRA = 'sample'

/**
 * Redondea a dos decimales (la precisión de las tablas de la API) sin arrastrar errores de coma
 * flotante.
 *
 * @param {Number|String} valor
 * @returns {Number} 0 si no es un número.
 */
export function redondear(valor) {
	let numero = Number(valor)
	if (!isFinite(numero)) {
		return 0
	}
	return Math.round((numero + Number.EPSILON) * 100) / 100
}

/**
 * Texto de un número para los avisos: coma decimal, sin ceros de más.
 *
 * @param {Number|String} valor
 * @returns {String}
 */
function texto_de_numero(valor) {
	return formatear_numero(redondear(valor), 0, 2)
}

/**
 * Lo que falta remitir de un renglón: pedido menos remitido, sin bajar de cero.
 *
 * @param {Number|String} pedido Unidades de la venta.
 * @param {Number|String} remitido Unidades de remitos vigentes.
 * @returns {Number}
 */
export function calcular_pendiente(pedido, remitido) {
	let pendiente = redondear(Number(pedido) - Number(remitido))
	return pendiente > 0 ? pendiente : 0
}

/**
 * Identificador del renglón dentro de la tabla: el artículo y, si lo hay, su variante.
 *
 * @param {Number} article_id
 * @param {Number|null} article_variant_id
 * @returns {String} Ej.: '12-0' o '12-9'.
 */
export function clave_de_renglon(article_id, article_variant_id) {
	return article_id + '-' + (article_variant_id ? article_variant_id : 0)
}

/**
 * Identificador de un renglón de servicio dentro de la tabla. No se pisa con el de ningún artículo
 * (esos son '<id>-<variante>').
 *
 * @param {Number} service_id
 * @returns {String} Ej.: 'srv-77'.
 */
export function clave_de_servicio(service_id) {
	return 'srv-' + service_id
}

/**
 * Genera el identificador que evita duplicar un remito si se aprieta dos veces "Emitir". Se genera
 * una vez por apertura del formulario. La API lo guarda en una columna de 60 caracteres.
 *
 * @returns {String} 'rem-' + 30 caracteres alfanuméricos.
 */
export function generar_client_token() {
	let alfabeto = 'abcdefghijklmnopqrstuvwxyz0123456789'
	let token = 'rem-'
	for (let i = 0; i < 30; i++) {
		token += alfabeto.charAt(Math.floor(Math.random() * alfabeto.length))
	}
	return token
}

/**
 * Texto de un error de la API (el `message` que manda con el 422) o uno genérico.
 *
 * @param {Object} error Error de axios.
 * @returns {String}
 */
export function mensaje_de_error(error) {
	return mensaje_de_error_de_la_api(error)
}

/**
 * Lee lo que contesta `GET api/delivery-notes/sale/{id}` y arma los renglones de la tabla del
 * remito. La cantidad a remitir arranca en lo que falta remitir.
 *
 * @param {Object} datos { sale_id, items: [{ article_id, article_variant_id, article_name, ordered,
 *        delivered, pending, usa_lotes, price }], delivery_notes }
 * @returns {Array} Renglones { clave, article_id, article_variant_id, name, ordered, delivered,
 *          pending, usa_lotes, price, amount (texto del campo), lots, lots_manual, faltante_de_lotes }
 */
export function normalizar_renglones_de_venta(datos) {
	let renglones = []
	let origen = datos && Array.isArray(datos.items) ? datos.items : []
	origen.forEach(function(fila) {
		let pendiente = fila.pending !== undefined && fila.pending !== null
			? redondear(fila.pending)
			: calcular_pendiente(fila.ordered, fila.delivered)
		/* La API de a3a no manda el nombre en todas las versiones: se acepta de tres lugares. */
		let nombre = fila.article_name || fila.name || (fila.article && fila.article.name) || ('Artículo ' + fila.article_id)
		renglones.push({
			clave: clave_de_renglon(fila.article_id, fila.article_variant_id),
			article_id: fila.article_id,
			article_variant_id: fila.article_variant_id ? fila.article_variant_id : null,
			name: nombre,
			ordered: redondear(fila.ordered),
			delivered: redondear(fila.delivered),
			pending: pendiente,
			usa_lotes: !!fila.usa_lotes,
			price: fila.price === null || fila.price === undefined ? null : redondear(fila.price),
			amount: pendiente > 0 ? String(pendiente) : '0',
			lots: [],
			lots_manual: false,
			faltante_de_lotes: 0,
		})
	})
	/* Servicios de la venta: sólo llegan si el dueño activó "remitir servicios"; sin la clave todo queda como antes. */
	let servicios = datos && Array.isArray(datos.services) ? datos.services : []
	servicios.forEach(function(fila) {
		let pendiente_del_servicio = fila.pending !== undefined && fila.pending !== null
			? redondear(fila.pending)
			: calcular_pendiente(fila.ordered, fila.delivered)
		renglones.push({
			clave: clave_de_servicio(fila.service_id),
			service_id: fila.service_id,
			article_id: null,
			article_variant_id: null,
			es_servicio: true,
			name: fila.service_name || fila.name || ('Servicio ' + fila.service_id),
			ordered: redondear(fila.ordered),
			delivered: redondear(fila.delivered),
			pending: pendiente_del_servicio,
			usa_lotes: false,
			price: fila.price === null || fila.price === undefined ? null : redondear(fila.price),
			amount: pendiente_del_servicio > 0 ? String(pendiente_del_servicio) : '0',
			lots: [],
			lots_manual: false,
			faltante_de_lotes: 0,
		})
	})
	return renglones
}

/**
 * Cantidad que lleva un renglón, leída del campo (admite coma).
 *
 * @param {Object} linea Renglón con `amount`.
 * @returns {Number} 0 si el campo está vacío o no es un número.
 */
export function cantidad_de_renglon(linea) {
	let cantidad = leer_numero(linea ? linea.amount : '')
	return isNaN(cantidad) ? 0 : redondear(cantidad)
}

/**
 * Suma de las partes de lote de un renglón.
 *
 * @param {Array} lots [{ article_lot_id, amount }]
 * @returns {Number}
 */
export function suma_de_lotes(lots) {
	let suma = 0
	;(lots || []).forEach(function(parte) {
		let cantidad = leer_numero(parte.amount)
		suma += isNaN(cantidad) ? 0 : cantidad
	})
	return redondear(suma)
}

/**
 * Cuerpo de `POST api/delivery-notes`.
 *
 * Las claves vacías no se mandan (la API completa el depósito y el resto). Los renglones sin
 * cantidad se descartan. Los lotes viajan sólo si el renglón tiene partes elegidas; sin ellas la
 * API reparte sola por vencimiento (FEFO).
 *
 * @param {Object} datos { type, sale_id, client_id, recipient_name, address_id, with_prices,
 *        observations, client_token, lineas }
 * @returns {Object} Cuerpo listo para enviar.
 */
export function armar_payload_remito(datos) {
	let es_muestra = datos.type == TIPO_MUESTRA
	let payload = {
		type: es_muestra ? TIPO_MUESTRA : TIPO_ENTREGA,
		/* La muestra no tiene precios; en la entrega, lo que eligió la persona (por defecto con precios). */
		with_prices: !es_muestra && datos.with_prices !== false ? 1 : 0,
		client_token: datos.client_token,
		items: [],
	}
	if (!es_muestra && datos.sale_id) {
		payload.sale_id = datos.sale_id
	}
	if (es_muestra && datos.client_id) {
		payload.client_id = datos.client_id
	}
	let destinatario = datos.recipient_name ? String(datos.recipient_name).trim() : ''
	if (es_muestra && destinatario !== '') {
		payload.recipient_name = destinatario
	}
	if (datos.address_id) {
		payload.address_id = datos.address_id
	}
	let observaciones = datos.observations ? String(datos.observations).trim() : ''
	if (observaciones !== '') {
		payload.observations = observaciones
	}
	;(datos.lineas || []).forEach(function(linea) {
		let cantidad = cantidad_de_renglon(linea)
		if (cantidad <= 0) {
			return
		}
		/* Un servicio viaja sólo con su id y la cantidad: no tiene variante ni lotes. */
		if (linea.es_servicio || linea.service_id) {
			payload.items.push({ service_id: linea.service_id, amount: cantidad })
			return
		}
		let item = { article_id: linea.article_id, amount: cantidad }
		if (linea.article_variant_id) {
			item.article_variant_id = linea.article_variant_id
		}
		let partes = []
		;(linea.lots || []).forEach(function(parte) {
			let cantidad_de_parte = leer_numero(parte.amount)
			if (parte.article_lot_id && !isNaN(cantidad_de_parte) && cantidad_de_parte > 0) {
				partes.push({ article_lot_id: parte.article_lot_id, amount: cantidad_de_parte })
			}
		})
		if (partes.length) {
			item.lots = partes
		}
		payload.items.push(item)
	})
	return payload
}

/**
 * Pasa la respuesta de `GET api/article-lots/fefo` a las partes de lote de un renglón.
 *
 * @param {Object|null} propuesta { partes: [{ article_lot_id, amount, code, expiration_date }], faltante }
 * @returns {Object} { lots, faltante }
 */
export function repartir_propuesta_fefo(propuesta) {
	let lotes = []
	let partes = propuesta && Array.isArray(propuesta.partes) ? propuesta.partes : []
	partes.forEach(function(parte) {
		lotes.push({
			article_lot_id: parte.article_lot_id,
			amount: redondear(parte.amount),
			code: parte.code || null,
			expiration_date: parte.expiration_date || null,
		})
	})
	return {
		lots: lotes,
		faltante: propuesta && propuesta.faltante ? redondear(propuesta.faltante) : 0,
	}
}

/**
 * Copia de un renglón con los lotes que propone el sistema (el que vence antes). No toca el
 * original: la tabla reemplaza la línea entera.
 *
 * @param {Object} linea Renglón de la tabla.
 * @param {Object} propuesta Respuesta de `article-lots/fefo`.
 * @returns {Object}
 */
export function aplicar_propuesta_a_linea(linea, propuesta) {
	let reparto = repartir_propuesta_fefo(propuesta)
	return Object.assign({}, linea, {
		lots: reparto.lots,
		lots_manual: false,
		faltante_de_lotes: reparto.faltante,
	})
}

/**
 * Pide la propuesta FEFO (primero el lote que vence antes) para un renglón.
 *
 * No toca el indicador de carga: lo maneja quien llama, que a veces lanza varios pedidos juntos.
 * El error se resuelve en el lugar (sin aviso global), porque se muestra dentro del modal.
 *
 * @param {Object} api Instancia de axios (`this.$api`).
 * @param {Number} article_id Artículo.
 * @param {Number|null} address_id Depósito de salida (null: lo decide la API).
 * @param {Number} cantidad Unidades que lleva el renglón.
 * @returns {Promise} Resuelve con la respuesta de `GET api/article-lots/fefo`.
 */
export function pedir_propuesta_fefo(api, article_id, address_id, cantidad) {
	let params = { article_id: article_id, amount: cantidad }
	if (address_id) {
		params.address_id = address_id
	}
	return api.get('article-lots/fefo', {
		params: params,
		skip_global_error_event: true,
		skip_global_validation_toast: true,
	})
}

/**
 * Pide los lotes con saldo de un artículo en un depósito, para el selector de un renglón.
 *
 * @param {Object} api Instancia de axios (`this.$api`).
 * @param {Number} article_id Artículo.
 * @param {Number|null} address_id Depósito de salida.
 * @returns {Promise} Resuelve con la respuesta de `GET api/article-lots` (usar `normalizar_opciones_de_lote`).
 */
export function pedir_lotes_con_saldo(api, article_id, address_id) {
	let params = { article_id: article_id, con_saldo: 1, per_page: 100 }
	if (address_id) {
		params.address_id = address_id
	}
	return api.get('article-lots', {
		params: params,
		skip_global_error_event: true,
		skip_global_validation_toast: true,
	})
}

/**
 * Lee las opciones de lote que devuelve `GET api/article-lots` (lista paginada) para armar el
 * selector de un renglón.
 *
 * @param {Object} datos { models: { data: [...] } | [...] }
 * @returns {Array} [{ id, code, expiration_date, saldo, sin_identificar }]
 */
export function normalizar_opciones_de_lote(datos) {
	let modelos = datos && datos.models ? datos.models : []
	let filas = Array.isArray(modelos) ? modelos : (Array.isArray(modelos.data) ? modelos.data : [])
	let opciones = []
	filas.forEach(function(lote) {
		opciones.push({
			id: lote.id,
			code: lote.code,
			expiration_date: lote.expiration_date || null,
			saldo: redondear(lote.saldo_total),
			sin_identificar: !!lote.is_unidentified,
		})
	})
	return opciones
}

/**
 * Cambia el lote de una parte, con su código y vencimiento.
 *
 * @param {Array} lots Partes del renglón.
 * @param {Number} indice Parte que cambia.
 * @param {Number|null} article_lot_id Lote elegido.
 * @param {Array} opciones Opciones de lote (de `normalizar_opciones_de_lote`).
 * @returns {Array} Partes nuevas.
 */
export function cambiar_lote_de_parte(lots, indice, article_lot_id, opciones) {
	let elegido = null
	;(opciones || []).forEach(function(opcion) {
		if (opcion.id == article_lot_id) {
			elegido = opcion
		}
	})
	let nuevas = lots.slice()
	nuevas[indice] = Object.assign({}, nuevas[indice], {
		article_lot_id: article_lot_id ? article_lot_id : null,
		code: elegido ? elegido.code : null,
		expiration_date: elegido ? elegido.expiration_date : null,
	})
	return nuevas
}

/**
 * Cambia la cantidad de una parte.
 *
 * @param {Array} lots Partes del renglón.
 * @param {Number} indice Parte que cambia.
 * @param {String|Number} cantidad Lo que se escribió (admite coma).
 * @returns {Array} Partes nuevas.
 */
export function cambiar_cantidad_de_parte(lots, indice, cantidad) {
	let numero = leer_numero(cantidad)
	let nuevas = lots.slice()
	nuevas[indice] = Object.assign({}, nuevas[indice], { amount: isNaN(numero) ? 0 : numero })
	return nuevas
}

/**
 * Agrega una parte vacía (lote sin elegir) con la cantidad que falta cubrir.
 *
 * @param {Array} lots Partes del renglón.
 * @param {Number} cantidad Lo que falta cubrir.
 * @returns {Array} Partes nuevas.
 */
export function agregar_parte_de_lote(lots, cantidad) {
	let nuevas = lots.slice()
	nuevas.push({ article_lot_id: null, amount: cantidad > 0 ? redondear(cantidad) : 0, code: null, expiration_date: null })
	return nuevas
}

/**
 * Saca una parte.
 *
 * @param {Array} lots Partes del renglón.
 * @param {Number} indice Parte que se saca.
 * @returns {Array} Partes nuevas.
 */
export function quitar_parte_de_lote(lots, indice) {
	return lots.filter(function(parte, posicion) {
		return posicion != indice
	})
}

/**
 * Aviso de exceso: el remito lleva más de lo que queda por remitir (mismo texto que la API).
 *
 * @param {String} nombre Nombre del artículo.
 * @param {Number} pendiente Lo que queda por remitir.
 * @param {Number} lleva Lo que lleva el remito.
 * @returns {String}
 */
export function texto_de_exceso(nombre, pendiente, lleva) {
	return 'Del artículo ' + nombre + ' quedan ' + texto_de_numero(pendiente) + ' por remitir y el remito lleva ' + texto_de_numero(lleva)
}

/**
 * Aviso de exceso de un servicio (mismo texto que la API).
 *
 * @param {String} nombre Nombre del servicio.
 * @param {Number} pendiente Lo que queda por remitir.
 * @param {Number} lleva Lo que lleva el remito.
 * @returns {String}
 */
export function texto_de_exceso_de_servicio(nombre, pendiente, lleva) {
	return 'Del servicio ' + nombre + ' quedan ' + texto_de_numero(pendiente) + ' por remitir y el remito lleva ' + texto_de_numero(lleva)
}

/**
 * Aviso de lotes que no suman la cantidad del renglón.
 *
 * @param {String} nombre Nombre del artículo.
 * @param {Number} suma Lo que suman los lotes.
 * @param {Number} lleva Lo que lleva el renglón.
 * @returns {String}
 */
export function texto_de_lotes_que_no_suman(nombre, suma, lleva) {
	return 'Los lotes de ' + nombre + ' suman ' + texto_de_numero(suma) + ' y el renglón lleva ' + texto_de_numero(lleva)
}

/**
 * Problemas que se pueden detectar antes de mandar el remito. La API los vuelve a controlar: esto
 * sólo ahorra el viaje y deja el aviso al lado de la tabla.
 *
 * El pendiente sólo se controla en un renglón que lo trae (`pending` numérico): la muestra no tiene
 * venta, así que no hay nada que comparar.
 *
 * @param {Array} lineas Renglones de la tabla.
 * @returns {Array} Textos; vacío si el remito se puede emitir.
 */
export function problemas_del_remito(lineas) {
	let problemas = []
	let con_cantidad = 0
	;(lineas || []).forEach(function(linea) {
		let cantidad = cantidad_de_renglon(linea)
		if (cantidad <= 0) {
			return
		}
		con_cantidad++
		if (typeof linea.pending == 'number' && cantidad > linea.pending) {
			problemas.push(linea.es_servicio
				? texto_de_exceso_de_servicio(linea.name, linea.pending, cantidad)
				: texto_de_exceso(linea.name, linea.pending, cantidad))
		}
		let partes = linea.lots || []
		if (linea.usa_lotes && partes.length) {
			let sin_lote = partes.some(function(parte) {
				return !parte.article_lot_id
			})
			if (sin_lote) {
				problemas.push('En ' + linea.name + ' hay un renglón de lote sin elegir el lote')
			} else if (suma_de_lotes(partes) != cantidad) {
				problemas.push(texto_de_lotes_que_no_suman(linea.name, suma_de_lotes(partes), cantidad))
			}
		}
	})
	if (con_cantidad == 0) {
		return ['El remito no tiene ningún renglón con cantidad.']
	}
	return problemas
}

/**
 * Total del remito con precios: Σ cantidad × precio (el precio es la foto del precio de la venta).
 *
 * @param {Array} lineas Renglones con `amount` y `price`.
 * @returns {Number}
 */
export function total_con_precios(lineas) {
	let total = 0
	;(lineas || []).forEach(function(linea) {
		if (linea.price !== null && linea.price !== undefined) {
			total += cantidad_de_renglon(linea) * Number(linea.price)
		}
	})
	return redondear(total)
}

/**
 * Título de un remito: "Remito N° 1" o "Remito de muestra N° 3".
 *
 * @param {Object} remito { num, type }
 * @returns {String}
 */
export function titulo_de_remito(remito) {
	let prefijo = remito.type == TIPO_MUESTRA ? 'Remito de muestra' : 'Remito'
	return prefijo + ' N° ' + remito.num
}

/**
 * @param {Object} remito { annulled_at }
 * @returns {String} 'Anulado' o 'Vigente'.
 */
export function estado_de_remito(remito) {
	return remito.annulled_at ? 'Anulado' : 'Vigente'
}

/**
 * A quién va el remito: el cliente o, en una muestra, el destinatario escrito a mano.
 *
 * @param {Object} remito { client, recipient_name }
 * @returns {String} Un guion si no hay a quién.
 */
export function destinatario_de_remito(remito) {
	if (remito.client && remito.client.name) {
		return remito.client.name
	}
	if (remito.recipient_name) {
		return remito.recipient_name
	}
	return '—'
}

/**
 * Lee `GET api/delivery-notes/pending-sales`: las ventas que se entregan por remitos y todavía
 * tienen algo por remitir.
 *
 * @param {Object} datos { models: [{ sale_id, num, client_name, pending_amount, items }] }
 * @returns {Array} [{ sale_id, num, client_name, pending_amount, items: [{ article_id, name, pending }] }]
 */
export function normalizar_ventas_pendientes(datos) {
	let ventas = []
	let modelos = datos && Array.isArray(datos.models) ? datos.models : []
	modelos.forEach(function(modelo) {
		let renglones = []
		;(modelo.items || []).forEach(function(fila) {
			renglones.push({
				article_id: fila.article_id,
				name: fila.article_name || fila.name || (fila.article && fila.article.name) || ('Artículo ' + fila.article_id),
				pending: redondear(fila.pending),
			})
		})
		/* Servicios pendientes (sólo si la API los manda): se muestran junto a los artículos en "Qué falta". */
		;(modelo.services || []).forEach(function(fila) {
			renglones.push({
				service_id: fila.service_id,
				name: fila.service_name || fila.name || ('Servicio ' + fila.service_id),
				pending: redondear(fila.pending),
				es_servicio: true,
			})
		})
		ventas.push({
			sale_id: modelo.sale_id,
			num: modelo.num || modelo.sale_num || modelo.sale_id,
			client_name: modelo.client_name || (modelo.client && modelo.client.name) || '—',
			created_at: modelo.created_at || null,
			pending_amount: redondear(modelo.pending_amount),
			items: renglones,
		})
	})
	return ventas
}

/**
 * Lista corta de lo que falta: "A 2, C 2".
 *
 * @param {Array} items [{ name, pending }]
 * @returns {String}
 */
export function texto_de_renglones_pendientes(items) {
	let partes = []
	;(items || []).forEach(function(fila) {
		partes.push(fila.name + ' ' + texto_de_numero(fila.pending))
	})
	return partes.join(', ')
}

/**
 * ¿La fila de la trazabilidad de un lote es de un remito (entrega, muestra o anulación)?
 *
 * @param {Object} fila Fila de `GET api/article-lots/{id}/trazabilidad`.
 * @returns {Boolean}
 */
export function es_trazabilidad_de_remito(fila) {
	return !!fila && (fila.tipo == 'remito' || fila.tipo == 'remito_muestra' || fila.tipo == 'anulacion_remito')
}

/**
 * Frase de una fila de trazabilidad de remito.
 *
 * @param {Object} fila { tipo, delivery_note_num, client_name }
 * @returns {String|null} null si la fila no es de un remito.
 */
export function descripcion_de_trazabilidad_de_remito(fila) {
	if (!es_trazabilidad_de_remito(fila)) {
		return null
	}
	let numero = fila.delivery_note_num ? ' N° ' + fila.delivery_note_num : ''
	if (fila.tipo == 'anulacion_remito') {
		return 'Anulación del remito' + numero
	}
	if (fila.tipo == 'remito_muestra') {
		return 'Muestra' + numero + (fila.client_name ? ' a ' + fila.client_name : '')
	}
	return 'Remito' + numero + ' a ' + (fila.client_name ? fila.client_name : 'cliente sin nombre')
}

// --- Factura de remitos (misión remitos-factura-agrupada, a3b) ------------------------------------
// Contrato con empresa-api: tests/Feature/Remitos/FacturaDeRemitosEscenarios.php
// (`GET delivery-notes/invoiceable`, `POST delivery-notes/invoice/preview`, `POST delivery-notes/invoice`).

/**
 * Lee lo que contesta `GET api/delivery-notes/invoiceable` y deja un renglón por cliente con sus
 * remitos (importes numéricos) y el total. Los clientes salen ordenados por nombre y los remitos por
 * número; un cliente sin remitos no aparece.
 *
 * @param {Object} datos { models: [{ client_id, client_name, delivery_notes: [{ id, num, sale_id, sale_num, total, created_at }] }] }
 * @returns {Array} [{ client_id, client_name, delivery_notes, total }]
 */
export function agrupar_facturables_por_cliente(datos) {
	let modelos = datos && Array.isArray(datos.models) ? datos.models : []
	let clientes = []
	modelos.forEach(function(cliente) {
		let remitos = []
		let total = 0
		;(cliente.delivery_notes || []).forEach(function(remito) {
			let copia = Object.assign({}, remito, { total: redondear(remito.total) })
			remitos.push(copia)
			total += copia.total
		})
		if (!remitos.length) {
			return
		}
		remitos.sort(function(a, b) {
			return Number(a.num) - Number(b.num)
		})
		clientes.push({
			client_id: cliente.client_id,
			client_name: cliente.client_name,
			delivery_notes: remitos,
			total: redondear(total),
		})
	})
	clientes.sort(function(a, b) {
		return String(a.client_name).localeCompare(String(b.client_name))
	})
	return clientes
}

/**
 * Total estimado de los remitos tildados.
 *
 * @param {Array} remitos [{ id, total }]
 * @param {Array} ids_elegidos Ids de los remitos tildados.
 * @returns {Number} Suma redondeada a dos decimales (0 si no hay ninguno).
 */
export function total_de_seleccion(remitos, ids_elegidos) {
	let total = 0
	let elegidos = (ids_elegidos || []).map(Number)
	;(remitos || []).forEach(function(remito) {
		if (elegidos.indexOf(Number(remito.id)) != -1) {
			total += Number(remito.total) || 0
		}
	})
	return redondear(total)
}

/**
 * Arma el cuerpo de `POST api/delivery-notes/invoice`: ids únicos y numéricos (ordenados) y los datos
 * fiscales; la fecha y la forma de pago viajan sólo si se completaron.
 *
 * @param {Object} datos { client_id, delivery_note_ids, afip_information_id, afip_tipo_comprobante_id,
 *        afip_fecha_emision, forma_de_pago }
 * @returns {Object}
 */
export function armar_payload_factura(datos) {
	let ids = []
	;(datos.delivery_note_ids || []).forEach(function(id) {
		let numero = Number(id)
		if (numero && ids.indexOf(numero) == -1) {
			ids.push(numero)
		}
	})
	ids.sort(function(a, b) {
		return a - b
	})
	let payload = {
		client_id: Number(datos.client_id),
		delivery_note_ids: ids,
		afip_information_id: Number(datos.afip_information_id),
		afip_tipo_comprobante_id: Number(datos.afip_tipo_comprobante_id),
	}
	if (datos.afip_fecha_emision) {
		payload.afip_fecha_emision = datos.afip_fecha_emision
	}
	if (datos.forma_de_pago) {
		payload.forma_de_pago = datos.forma_de_pago
	}
	return payload
}

/**
 * Texto de la columna "Factura" de un remito: "N° 25 · CAE 71234567890123" si la factura tiene CAE,
 * "Sin CAE" si está facturado pero ARCA no la autorizó y "—" si no está facturado.
 *
 * @param {Object} remito { invoice: { num, afip_tickets: [{ cae }] } | null }
 * @returns {String}
 */
export function texto_de_factura(remito) {
	let factura = remito ? remito.invoice : null
	if (!factura) {
		return '—'
	}
	let con_cae = null
	;(factura.afip_tickets || []).forEach(function(ticket) {
		if (ticket && ticket.cae && !con_cae) {
			con_cae = ticket
		}
	})
	if (!con_cae) {
		return 'Sin CAE'
	}
	return 'N° ' + (factura.num || factura.id) + ' · CAE ' + con_cae.cae
}

/**
 * Texto de un error de `POST api/delivery-notes/invoice`. Si la API avisa que la factura ya quedó
 * creada (`factura_creada`) pero ARCA falló, el texto lo dice y manda a reintentar desde Ventas.
 *
 * @param {Object} error Error de axios.
 * @returns {Object} { creada: Boolean, texto: String }
 */
export function texto_de_error_de_factura(error) {
	let datos = error && error.response && error.response.data ? error.response.data : {}
	let motivo = mensaje_de_error(error)
	if (datos.factura_creada) {
		return {
			creada: true,
			texto: 'La factura quedó creada pero ARCA no la autorizó: reintentala desde Ventas → Ver consolidadas. Motivo: ' + motivo,
		}
	}
	return { creada: false, texto: motivo }
}

// --- Factura de remitos: sin Factura de Crédito Electrónica por ahora ----------------------------------

/** Códigos de ARCA de la Factura de Crédito Electrónica MiPyME (A, B y C): la factura de remitos todavía no las emite. */
export const CODIGOS_FCE = ['201', '206', '211']

/**
 * @param {Object} tipo Tipo de comprobante { codigo }.
 * @returns {Boolean} Si es una Factura de Crédito Electrónica MiPyME.
 */
export function es_tipo_fce(tipo) {
	return !!tipo && CODIGOS_FCE.indexOf(String(tipo.codigo)) != -1
}

/**
 * Tipos de comprobante que se ofrecen para facturar remitos: todos menos los de FCE.
 *
 * @param {Array} tipos Tipos de comprobante del store.
 * @returns {Array}
 */
export function tipos_de_comprobante_sin_fce(tipos) {
	return (tipos || []).filter(function(tipo) {
		return !es_tipo_fce(tipo)
	})
}
