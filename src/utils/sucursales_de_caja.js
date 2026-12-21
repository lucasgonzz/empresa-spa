/**
 * Sucursales de uso de una caja (misión soporte-t193-m57, ticket #193).
 *
 * Una caja se puede usar para cobrar desde más de una sucursal sin duplicarla: misma caja, mismo saldo,
 * mismas aperturas e historial. Alcance de una caja:
 *  - `address_id` vacío -> se usa en TODAS las sucursales.
 *  - `address_id` con valor -> su sucursal propia + las sucursales adicionales (`caja.addresses`, que
 *    la API manda como `[{ id, street, ... }]`).
 *
 * La regla es una sola y tiene dos espejos con la API (CajaSucursalHelper):
 *  - `sirve_en_sucursal`: la del selector de Vender (permisiva).
 *  - `rechaza_por_sucursal`: la del guardado, estricta SÓLO para las cajas que tienen sucursales adicionales.
 *    Una caja de una sola sucursal o de todas no se valida (igual que antes de esta capacidad: endurecerla
 *    rompería ventas cuya caja por defecto apunta a otra sucursal).
 *
 * Con una API vieja `caja.addresses` llega `undefined`: se toma como «sin adicionales», o sea el
 * comportamiento de siempre.
 *
 * Funciones puras, sin store ni componente: las usan `get_caja_options` (mixins/generals.js),
 * PaymentMethodsStep.vue, el chequeo de cajas de Vender y la prueba tests/sucursales-de-caja.test.cjs.
 */
import { opera_en_vender, ve_en_tesoreria } from '@/utils/visibilidad_de_caja'
import { cajas_de_la_unidad } from '@/utils/unidades_de_negocio'

/**
 * Ids de las sucursales ADICIONALES de una caja: las de `caja.addresses`, sin la propia (`address_id`) y sin repetidos.
 *
 * @param {Object|null} caja Caja del store (con `addresses` si la API es nueva).
 * @returns {Array<Number>} Ids numéricos; vacío si la caja no tiene adicionales o la API no manda el dato.
 */
export function ids_de_sucursales_adicionales(caja) {
	if (!caja || !Array.isArray(caja.addresses)) {
		return []
	}

	// Sucursal propia de la caja (0 si es de todas).
	let propia = Number(caja.address_id) || 0

	// Ids ya vistos, para no repetir.
	let ids = []
	caja.addresses.forEach(function(address) {
		let id = Number(address && address.id)
		if (id && id !== propia && ids.indexOf(id) === -1) {
			ids.push(id)
		}
	})
	return ids
}

/**
 * ¿La caja se ofrece para la sucursal elegida? Sí si no hay sucursal elegida, si la caja es de todas, si es su
 * sucursal propia o si la sucursal está entre sus adicionales.
 *
 * @param {Object} caja Caja del store.
 * @param {Number|String|null} address_id Sucursal de la venta.
 * @returns {Boolean}
 */
export function sirve_en_sucursal(caja, address_id) {
	if (!address_id || !caja || !caja.address_id) {
		return true
	}
	if (Number(caja.address_id) === Number(address_id)) {
		return true
	}
	return ids_de_sucursales_adicionales(caja).indexOf(Number(address_id)) !== -1
}

/**
 * ¿Hay que rechazar el cobro en esta caja desde esta sucursal? Sólo cuando la caja tiene al menos una sucursal
 * adicional (alcance restringido a propósito), hay sucursal elegida y la caja no sirve en ella.
 *
 * @param {Object|null} caja Caja del store.
 * @param {Number|String|null} address_id Sucursal de la venta.
 * @returns {Boolean}
 */
export function rechaza_por_sucursal(caja, address_id) {
	if (!caja || !address_id) {
		return false
	}
	if (ids_de_sucursales_adicionales(caja).length === 0) {
		return false
	}
	return !sirve_en_sucursal(caja, address_id)
}

/**
 * Cajas que ofrece el desplegable de Vender, en el mismo orden de filtros de siempre: abierta -> sucursal
 * (propia o adicional) -> unidad de negocio (multiempresa) -> moneda -> empleado que puede operarla.
 *
 * @param {Array<Object>} cajas Catálogo de cajas del store.
 * @param {Object} opciones
 * @param {Number|String|null} opciones.address_id Sucursal de la venta (sin ella no se filtra por sucursal ni unidad).
 * @param {Number|String|null} opciones.moneda_id Moneda del cobro (null sirve para todas).
 * @param {Object} opciones.user Usuario logueado.
 * @param {Array<Object>} opciones.addresses Sucursales del store (para la unidad de negocio).
 * @param {Boolean} opciones.multiempresa ¿El comercio tiene la extensión `multiempresa`?
 * @param {String} [opciones.regla] Regla de visibilidad del último filtro: `'vender'` (por defecto, «Quiénes la usan en
 *   Vender») o `'tesoreria'` (gastos, Agenda y transferencias: «Quiénes la ven en Tesorería», misión soporte-t249-m81).
 * @param {Boolean} [opciones.incluir_cerradas] Sin conexión (misión vender-offline-cajas): suma las cajas cerradas
 *   DETRÁS de las abiertas, porque la copia del equipo puede estar vieja y la caja pudo abrirse desde otra
 *   computadora. Sucursal, unidad, moneda y empleado se siguen filtrando igual. Por defecto false: idéntico a siempre.
 * @returns {Array<Object>} Subconjunto de las mismas cajas.
 */
export function cajas_para_el_selector(cajas, opciones) {
	let { address_id, moneda_id, user, addresses, multiempresa } = opciones

	// Regla de visibilidad del último filtro: sin la opción es la de Vender, igual que siempre.
	let regla_de_tesoreria = opciones.regla === 'tesoreria'

	// Con la opción se ofrecen también las cerradas (sólo sin conexión); sin ella, sólo las abiertas.
	let incluir_cerradas = !!opciones.incluir_cerradas
	let disponibles = (cajas || []).filter(function(caja) {
		return caja.abierta || incluir_cerradas
	})

	if (address_id) {
		// Sólo las de la sucursal elegida (propia o adicional) y las que sirven en todas.
		disponibles = disponibles.filter(function(caja) {
			return sirve_en_sucursal(caja, address_id)
		})

		// Con multiempresa, además sólo las de la unidad de la sucursal (y las sin unidad).
		disponibles = cajas_de_la_unidad(disponibles, addresses || [], address_id, !!multiempresa)
	}

	// Sólo las de la moneda del cobro; una caja sin moneda sirve para todas.
	if (moneda_id) {
		disponibles = disponibles.filter(function(caja) {
			if (caja.moneda_id !== null) {
				return caja.moneda_id == moneda_id
			}
			return true
		})
	}

	// Sólo las que el usuario puede operar (administrador siempre; con lista de empleados, sólo los de la lista).
	// Con la regla de Tesorería se usa la lista de «Quiénes la ven en Tesorería» (con herencia de la de Vender).
	let operables = disponibles.filter(function(caja) {
		return regla_de_tesoreria ? ve_en_tesoreria(caja, user) : opera_en_vender(caja, user)
	})
	if (!incluir_cerradas) {
		return operables
	}
	// Las abiertas primero, cada grupo en su orden de siempre.
	return operables.filter(function(caja) {
		return caja.abierta
	}).concat(operables.filter(function(caja) {
		return !caja.abierta
	}))
}

/**
 * Ids de las cajas que se validan contra la sucursal de la venta. Con reparto (filas en
 * `selected_payment_methods`) el servidor usa SÓLO las cajas de las filas e ignora `caja_id` (que en el store queda
 * desactualizado porque el selector está oculto), así que acá también: sólo las filas. Sin reparto, la caja única.
 *
 * @param {Number|String|null} caja_id Caja única de la venta (`vender.caja_id`).
 * @param {Array<Object>} selected_payment_methods Filas del reparto (`{ caja_id, ... }`); vacío o undefined = sin reparto.
 * @returns {Array<Number|String>} Ids de caja (con repetidos si dos filas usan la misma); filas sin caja se ignoran.
 */
export function cajas_a_validar(caja_id, selected_payment_methods) {
	let filas = selected_payment_methods || []

	// Sin reparto: la caja única de la venta, si hay.
	if (filas.length === 0) {
		return caja_id ? [caja_id] : []
	}

	// Con reparto: sólo las cajas de las filas que tienen una.
	return filas.filter(function(fila) {
		return !!fila.caja_id
	}).map(function(fila) {
		return fila.caja_id
	})
}
