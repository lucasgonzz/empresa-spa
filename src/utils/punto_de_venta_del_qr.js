/**
 * Punto de venta de ARCA propio de cada QR de Mercado Pago (misión punto-venta-por-qr).
 *
 * Funciones puras (sin Vue ni store): qué QR se va a usar para cobrar, si corresponde poner su punto
 * de venta en la venta y qué puntos se le pueden asignar en el ABM.
 *
 * Orden de prioridad del punto de venta en Vender: el elegido a mano por el cajero ('manual'), después
 * el del QR ('qr') y por último el de la elección automática por método de pago ('auto').
 */
import { puntos_de_venta_de_la_unidad } from '@/utils/unidades_de_negocio'

/** Avisos para el cajero, por motivo de decidir_punto_del_qr(). */
export const MENSAJES_PUNTO_DEL_QR = {
	fuera_de_la_sucursal: 'El punto de venta del QR no está disponible en esta sucursal: se cobra con el punto que tenía la venta.',
}

/**
 * El de id más alto de una lista de QR.
 *
 * @param {Array} qrs
 * @returns {Object|null}
 */
function el_mas_nuevo(qrs) {
	let elegido = null
	qrs.forEach(qr => {
		if (!elegido || Number(qr.id) > Number(elegido.id)) {
			elegido = qr
		}
	})
	return elegido
}

/**
 * El QR en el que la API va a cargar el cobro.
 *
 * 🔴 Es un espejo EXACTO de MercadoPagoQrService::resolver_qr() de empresa-api: si se cambia uno, cambiar
 * el otro. La API recibe el id resuelto acá (qr_id) y no cobra si no coincide con el suyo.
 *
 * 1) el de la caja; 2) el de la sucursal sin caja; 3) el General (sin caja ni sucursal); 4) el único
 * activo; 5) ninguno. Sólo cuentan los activos; entre varios gana el de id más alto.
 *
 * @param {Array} qrs QR con la forma QrCaja.
 * @param {Number|null} caja_id Caja de la venta (0/null = sin caja).
 * @param {Number|null} address_id Sucursal de la venta (0/null = sin sucursal).
 * @returns {Object|null}
 */
export function resolver_qr_de_la_venta(qrs, caja_id, address_id) {
	let activos = (qrs || []).filter(qr => {
		return qr && qr.activo
	})
	let elegido = null

	if (Number(caja_id) > 0) {
		elegido = el_mas_nuevo(activos.filter(qr => {
			return Number(qr.caja_id) == Number(caja_id)
		}))
	}

	if (!elegido && Number(address_id) > 0) {
		elegido = el_mas_nuevo(activos.filter(qr => {
			return !qr.caja_id && Number(qr.address_id) == Number(address_id)
		}))
	}

	if (!elegido) {
		elegido = el_mas_nuevo(activos.filter(qr => {
			return !qr.caja_id && !qr.address_id
		}))
	}

	if (!elegido && activos.length === 1) {
		elegido = activos[0]
	}

	return elegido
}

/**
 * Ids de los puntos de venta que ofrece Vender para la sucursal: mismo criterio que
 * SelectAfipInformation.vue (afip_information_filtered).
 *
 * @param {Array} afip_informations Catálogo de puntos de venta.
 * @param {Number|null} address_id Sucursal de la venta (0 = todos).
 * @param {Array} addresses Sucursales.
 * @param {Boolean} multiempresa ¿El comercio tiene la extensión?
 * @returns {Array<Number>}
 */
export function ids_de_puntos_permitidos(afip_informations, address_id, addresses, multiempresa) {
	let puntos = afip_informations || []

	if (address_id != 0) {
		let de_la_sucursal = puntos.filter(punto => {
			return !punto.address_id || punto.address_id == address_id
		})
		puntos = puntos_de_venta_de_la_unidad(de_la_sucursal, addresses, address_id, multiempresa)
	}

	let ids = []
	puntos.forEach(punto => {
		ids.push(punto.id)
	})
	return ids
}

/**
 * Decide si el punto de venta del QR se pone en la venta.
 *
 * @param {Object} datos {afip_information_id_del_qr, origen_actual, afip_informations, ids_permitidos,
 *        bloqueado} (bloqueado = venta previa en edición o presupuesto).
 * @returns {{aplicar: Boolean, afip_information_id: Number, motivo: String}} motivo: 'sin_punto',
 *          'bloqueado', 'manual', 'punto_inexistente', 'fuera_de_la_sucursal' u 'ok'.
 */
export function decidir_punto_del_qr(datos) {
	let punto_id = Number(datos.afip_information_id_del_qr) || 0
	let motivo = 'ok'

	let existe = (datos.afip_informations || []).some(punto => {
		return punto.id == punto_id
	})
	let permitido = (datos.ids_permitidos || []).some(id => {
		return id == punto_id
	})

	if (!punto_id) {
		motivo = 'sin_punto'
	} else if (datos.bloqueado) {
		motivo = 'bloqueado'
	} else if (datos.origen_actual == 'manual') {
		motivo = 'manual'
	} else if (!existe) {
		motivo = 'punto_inexistente'
	} else if (!permitido) {
		motivo = 'fuera_de_la_sucursal'
	}

	return {
		aplicar: motivo == 'ok',
		afip_information_id: punto_id,
		motivo: motivo,
	}
}

/**
 * Opciones del select "Punto de venta de ARCA" de un QR en el ABM: sin punto, más los puntos sin
 * sucursal o de la sucursal del QR (todos si el QR no tiene sucursal).
 *
 * @param {Array} afip_informations Catálogo de puntos de venta.
 * @param {Object} qr QR con la forma QrCaja.
 * @returns {Array<{value: Number|null, text: String}>}
 */
export function puntos_para_el_qr(afip_informations, qr) {
	let opciones = [{ value: null, text: 'Sin punto (usa el del método de pago)' }]

	let disponibles = (afip_informations || []).filter(punto => {
		return !qr.address_id || !punto.address_id || punto.address_id == qr.address_id
	})
	disponibles.forEach(punto => {
		opciones.push({
			value: punto.id,
			text: (punto.description || punto.razon_social) + ' — PV ' + punto.punto_venta,
		})
	})

	return opciones
}
