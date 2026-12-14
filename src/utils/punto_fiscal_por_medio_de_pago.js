/**
 * Selección del punto de venta fiscal (afip_information) según el medio de pago de la venta.
 *
 * Utilidad pura (sin Vue ni store): recibe datos y devuelve datos, así la misma regla sirve a Vender
 * (mixin vender/punto_fiscal_por_medio_de_pago) y al modal post-venta (BtnFacturar.vue).
 * Criterio conservador para pagos mixtos: sólo se elige un punto si TODOS los medios que llevan plata
 * resuelven al mismo punto; ante puntos distintos o un medio sin punto no se elige nada.
 */

import { resolver_punto_fiscal_por_sucursal } from '@/utils/punto_fiscal_por_sucursal'

/**
 * Textos del aviso que se muestra debajo del select «Factura» de Vender, por estado de la resolución.
 * El estado precios_en_blanco_con_reparto lo decide el mixin (no esta utilidad).
 */
export const MENSAJES_PUNTO_FISCAL = {
	distintos: 'Los medios de pago de esta venta tienen puntos de venta distintos: elegí el punto de venta a mano.',
	incompleto: 'Algún medio de pago de esta venta no tiene punto de venta asignado: elegí el punto de venta a mano.',
	fuera_de_la_sucursal: 'El punto de venta del medio de pago no está disponible en esta sucursal: elegí el punto de venta a mano.',
	sin_confirmar: 'Elegí el medio de pago (o confirmalo) para que el punto de venta de la sucursal se seleccione solo.',
	precios_en_blanco_con_reparto: 'Con precios en blanco, elegí el punto de venta antes de repartir el pago.',
}

/**
 * Indica si una fila de pago lleva plata (importe o importe cotizado mayor a cero).
 * El descuento o recargo de la fila no influye: decide qué medio cobró, no cuánto se factura.
 *
 * @param {object} fila Fila {current_acount_payment_method_id, amount, amount_cotizado}.
 * @returns {boolean}
 */
export function fila_lleva_plata(fila) {
	return Number(fila.amount) > 0 || Number(fila.amount_cotizado) > 0
}

/**
 * Arma las filas de pago de la venta que se está cargando en Vender.
 *
 * @param {object} estado {current_acount_payment_method_id, selected_payment_methods, client,
 *   omitir_en_cuenta_corriente, cuenta_corriente_elegida}.
 * @returns {Array} Filas {current_acount_payment_method_id, amount, amount_cotizado}. Vacío si es cuenta
 *   corriente o si no hay medio de pago.
 */
export function filas_de_pago_de_vender(estado) {
	// Cuenta corriente: la API no adjunta medios de pago, no hay nada que resolver.
	if (estado.cuenta_corriente_elegida || (estado.client && !Number(estado.omitir_en_cuenta_corriente))) {
		return []
	}
	// Reparto (pago mixto): se usan sus filas tal cual.
	let reparto = estado.selected_payment_methods || []
	if (reparto.length) {
		let filas_reparto = []
		reparto.forEach(item => {
			filas_reparto.push({
				current_acount_payment_method_id: item.current_acount_payment_method_id,
				amount: item.amount,
				amount_cotizado: item.amount_cotizado,
			})
		})
		return filas_reparto
	}
	// Medio único: una sola fila que participa por ser un id real (sin importe conocido, se toma 1).
	if (Number(estado.current_acount_payment_method_id) > 0) {
		return [{
			current_acount_payment_method_id: estado.current_acount_payment_method_id,
			amount: 1,
			amount_cotizado: null,
		}]
	}
	return []
}

/**
 * Arma las filas de pago de una venta ya guardada, desde los pivots de sus medios de pago.
 *
 * @param {object} sale Venta con current_acount_payment_methods[] (cada uno con id y pivot).
 * @returns {Array} Filas {current_acount_payment_method_id, amount, amount_cotizado}.
 */
export function filas_de_pago_de_la_venta(sale) {
	let filas = []
	let medios = (sale && sale.current_acount_payment_methods) || []
	medios.forEach(medio => {
		let pivot = medio.pivot || {}
		filas.push({
			current_acount_payment_method_id: medio.id,
			amount: pivot.amount,
			amount_cotizado: pivot.amount_cotizado,
		})
	})
	return filas
}

/**
 * Resuelve qué punto de venta fiscal corresponde a las filas de pago.
 *
 * @param {Array} filas Filas de pago (ver filas_de_pago_de_vender).
 * @param {Array} payment_methods Catálogo de medios [{id, name, afip_information_id}].
 * @param {Array} afip_informations_del_negocio Puntos de venta del negocio [{id, ...}].
 * @param {Array|null} ids_permitidos Ids que ofrece el select (sucursal/unidad); null = todos.
 * @param {object} [contexto] {address_id, medio_expreso_id, reparto_confirmado}: activa la modalidad por sucursal
 *   (branch_afip_information_ids de los medios) cuando está configurada para esa sucursal; sin contexto o sin
 *   mapa rige el punto global de cada medio, como siempre.
 * @returns {object} {estado, afip_information_id}; el id sólo viene con estado 'unico'.
 */
export function resolver_punto_fiscal(filas, payment_methods, afip_informations_del_negocio, ids_permitidos, contexto) {
	// Modalidad por sucursal: si aplica decide ella; si no (null) sigue el comportamiento legado.
	if (contexto) {
		let por_sucursal = resolver_punto_fiscal_por_sucursal(filas, payment_methods, afip_informations_del_negocio, ids_permitidos, contexto)
		if (por_sucursal) {
			return por_sucursal
		}
	}
	// Sólo cuentan las filas que llevan plata.
	let filas_con_plata = (filas || []).filter(fila_lleva_plata)
	if (!filas_con_plata.length) {
		return { estado: 'sin_pagos', afip_information_id: null }
	}
	// Ids de los puntos del negocio (un punto asignado fuera de esta lista cuenta como sin asignar).
	let ids_del_negocio = []
	;(afip_informations_del_negocio || []).forEach(punto => {
		ids_del_negocio.push(Number(punto.id))
	})
	// Punto resuelto de cada fila con plata (null = sin asignar) y cantidad de filas sin asignar.
	let puntos_distintos = []
	let sin_asignar = 0
	filas_con_plata.forEach(fila => {
		let medio = (payment_methods || []).find(item => Number(item.id) == Number(fila.current_acount_payment_method_id))
		let punto = medio ? Number(medio.afip_information_id) : 0
		if (punto > 0 && ids_del_negocio.indexOf(punto) !== -1) {
			if (puntos_distintos.indexOf(punto) === -1) {
				puntos_distintos.push(punto)
			}
		} else {
			sin_asignar++
		}
	})
	if (sin_asignar === filas_con_plata.length) {
		return { estado: 'sin_asignar', afip_information_id: null }
	}
	if (sin_asignar > 0) {
		return { estado: 'incompleto', afip_information_id: null }
	}
	if (puntos_distintos.length > 1) {
		return { estado: 'distintos', afip_information_id: null }
	}
	// Un único punto: debe estar entre los que ofrece el select de esta sucursal.
	if (ids_permitidos && ids_permitidos.map(Number).indexOf(puntos_distintos[0]) === -1) {
		return { estado: 'fuera_de_la_sucursal', afip_information_id: null }
	}
	return { estado: 'unico', afip_information_id: puntos_distintos[0] }
}

/**
 * Punto de venta que sugiere el modal «Facturar» del detalle de una venta ya guardada.
 * La sucursal de la venta sigue ganando (y bloquea el select); si no hay, con la opción prendida
 * se usa el punto de los medios de pago guardados cuando es único.
 *
 * @param {object} sale Venta (address_id y current_acount_payment_methods con pivot).
 * @param {Array} afip_informations Puntos de venta del negocio.
 * @param {Array} payment_methods Catálogo de medios de pago.
 * @param {boolean} punto_fiscal_activo Opción del negocio prendida.
 * @returns {object} {afip_information_id (o null), por_sucursal, limpiar_punto_anterior}; limpiar_punto_anterior es
 *   true sólo con la opción prendida, sin punto de sucursal y sin punto único de los medios.
 */
export function punto_fiscal_sugerido_para_la_venta(sale, afip_informations, payment_methods, punto_fiscal_activo) {
	// 1) La sucursal de la venta, como hasta ahora.
	if (sale && sale.address_id) {
		let de_la_sucursal = (afip_informations || []).find(punto => punto.address_id == sale.address_id)
		if (typeof de_la_sucursal != 'undefined') {
			return { afip_information_id: de_la_sucursal.id, por_sucursal: true }
		}
	}
	// 2) El punto de los medios de pago, sólo con la opción prendida.
	if (punto_fiscal_activo) {
		let resolucion = resolver_punto_fiscal(filas_de_pago_de_la_venta(sale), payment_methods, afip_informations, null)
		if (resolucion.estado === 'unico') {
			return { afip_information_id: resolucion.afip_information_id, por_sucursal: false, limpiar_punto_anterior: false }
		}
		// Opción prendida y sin punto que sugerir: el modal debe volver a «sin punto» y no heredar el de la venta anterior.
		return { afip_information_id: null, por_sucursal: false, limpiar_punto_anterior: true }
	}
	return { afip_information_id: null, por_sucursal: false, limpiar_punto_anterior: false }
}

/**
 * Decide si el cambio del select de punto de venta lo hizo el cajero a mano.
 * Se usa en el setter del v-model, antes de commitear el id: b-form-select emite `input` antes que `change`
 * y entre los dos corre el watcher automático, así que el origen manual tiene que quedar marcado ya en `input`.
 * Si el valor nuevo es igual al del store es un eco programático (la automática cambió el valor) y no es manual.
 *
 * @param {number|string} valor_nuevo Valor que emite el select.
 * @param {number|string} valor_actual Valor que hoy tiene el store (vender.afip_information_id).
 * @returns {string|null} 'manual' si cambió a mano; null si es un eco y no hay que marcar nada.
 */
export function origen_para_el_cambio_del_select(valor_nuevo, valor_actual) {
	return Number(valor_nuevo) !== Number(valor_actual) ? 'manual' : null
}
