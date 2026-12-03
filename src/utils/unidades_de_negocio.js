/*
	Reglas puras de "Unidades de negocio / multiempresa" (misión unidades-de-negocio, c1).

	Qué sucursales, cajas y puntos de venta ofrece Vender según la unidad, validación del formulario de unidad con los
	MISMOS textos que la API y armado de las filas del tablero. Sin Vue ni red: se prueba con node
	(tests/unidades-de-negocio.test.cjs).

	Los registros traen `business_unit_id` (null = sin unidad). Con `activa = false` (el comercio no tiene la extensión
	`multiempresa`) las funciones devuelven la lista recibida tal cual: Vender queda idéntico a hoy.
*/

/**
 * Unidad de una sucursal.
 *
 * @param {Array} addresses Sucursales.
 * @param {Number|String|null} address_id Sucursal elegida.
 * @returns {Number|null} Id de la unidad, o null si la sucursal no existe, no se eligió o no tiene unidad.
 */
function unidad_de_la_sucursal(addresses, address_id) {
	if (!address_id) {
		return null
	}
	let sucursal = (addresses || []).filter(function(address) {
		return address.id == address_id
	})[0]
	return sucursal && sucursal.business_unit_id ? sucursal.business_unit_id : null
}

/**
 * Deja los registros de la unidad indicada y los que no tienen unidad.
 *
 * @param {Array} lista Cajas o puntos de venta.
 * @param {Number|null} unidad_id
 * @returns {Array} Subconjunto de los mismos objetos.
 */
function de_la_unidad_o_sin_unidad(lista, unidad_id) {
	return lista.filter(function(registro) {
		return !registro.business_unit_id || registro.business_unit_id == unidad_id
	})
}

/**
 * Sucursales que puede elegir el usuario en Vender.
 *
 * Dueño (sin `owner_id`) -> todas. Empleado cuya sucursal tiene unidad -> las de esa unidad, las sin unidad y la actual
 * (la elegida nunca desaparece). Empleado sin sucursal o con una sin unidad -> todas.
 *
 * @param {Array} addresses Sucursales.
 * @param {Object} user { owner_id, address_id }
 * @param {Boolean} activa ¿El comercio tiene la extensión?
 * @param {Number|null} address_id_actual Sucursal elegida hoy.
 * @returns {Array}
 */
export function sucursales_permitidas(addresses, user, activa, address_id_actual) {
	if (!activa || !user || !user.owner_id) {
		return addresses
	}
	let unidad_id = unidad_de_la_sucursal(addresses, user.address_id)
	if (!unidad_id) {
		return addresses
	}
	return addresses.filter(function(address) {
		return !address.business_unit_id || address.business_unit_id == unidad_id || address.id == address_id_actual
	})
}

/**
 * Cajas que ofrece Vender para la sucursal elegida: las de su unidad y las sin unidad. Sin sucursal, con una sin
 * unidad o desconocida, todas.
 *
 * @param {Array} cajas
 * @param {Array} addresses
 * @param {Number|null} address_id
 * @param {Boolean} activa
 * @returns {Array}
 */
export function cajas_de_la_unidad(cajas, addresses, address_id, activa) {
	if (!activa) {
		return cajas
	}
	let unidad_id = unidad_de_la_sucursal(addresses, address_id)
	return unidad_id ? de_la_unidad_o_sin_unidad(cajas, unidad_id) : cajas
}

/**
 * Puntos de venta que ofrece Vender para la sucursal elegida (misma regla que las cajas).
 *
 * @param {Array} afip_informations
 * @param {Array} addresses
 * @param {Number|null} address_id
 * @param {Boolean} activa
 * @returns {Array}
 */
export function puntos_de_venta_de_la_unidad(afip_informations, addresses, address_id, activa) {
	if (!activa) {
		return afip_informations
	}
	let unidad_id = unidad_de_la_sucursal(addresses, address_id)
	return unidad_id ? de_la_unidad_o_sin_unidad(afip_informations, unidad_id) : afip_informations
}

/**
 * Valida el formulario de una unidad con los mismos textos que la API.
 *
 * @param {Object} form { id (opcional), name }
 * @param {Array} unidades [{ id, name }] Las que ya existen.
 * @returns {String|null} El texto del error, o null si es válido.
 */
export function validar_unidad(form, unidades) {
	let nombre = String((form && form.name) || '').trim()
	if (nombre === '') {
		return 'Poné un nombre a la unidad de negocio'
	}
	let repetida = (unidades || []).filter(function(unidad) {
		return unidad.id !== form.id && String(unidad.name).trim().toLowerCase() === nombre.toLowerCase()
	})[0]
	if (repetida) {
		return 'Ya hay una unidad de negocio llamada «' + repetida.name + '»'
	}
	return null
}

/**
 * Cuerpo del POST/PUT de una unidad: nombre sin espacios sobrantes, ids numéricos y [] si falta una lista.
 *
 * @param {Object} form { name, color, address_ids, caja_ids, afip_information_ids }
 * @returns {Object}
 */
export function armar_payload_unidad(form) {
	let numeros = function(lista) {
		let ids = []
		;(lista || []).forEach(function(id) {
			ids.push(Number(id))
		})
		return ids
	}
	return {
		name: String(form.name || '').trim(),
		color: form.color,
		address_ids: numeros(form.address_ids),
		caja_ids: numeros(form.caja_ids),
		afip_information_ids: numeros(form.afip_information_ids),
	}
}

/**
 * Filas de la tabla del tablero: una por unidad, "Sin unidad" sólo si algún importe es distinto de 0 y al final el
 * "Total del negocio" (el consolidado de la API).
 *
 * @param {Object} respuesta { unidades, sin_unidad, consolidado }
 * @returns {Array} [{ nombre, color, es_total, ventas, cajas_pesos, cajas_dolares }]
 */
export function filas_del_tablero(respuesta) {
	let filas = []
	respuesta.unidades.forEach(function(unidad) {
		filas.push({ nombre: unidad.name, color: unidad.color || null, es_total: false, ventas: unidad.ventas, cajas_pesos: unidad.cajas_pesos, cajas_dolares: unidad.cajas_dolares })
	})
	let sin = respuesta.sin_unidad
	if (sin && (Number(sin.ventas) !== 0 || Number(sin.cajas_pesos) !== 0 || Number(sin.cajas_dolares) !== 0)) {
		filas.push({ nombre: 'Sin unidad', color: null, es_total: false, ventas: sin.ventas, cajas_pesos: sin.cajas_pesos, cajas_dolares: sin.cajas_dolares })
	}
	let total = respuesta.consolidado
	filas.push({ nombre: 'Total del negocio', color: null, es_total: true, ventas: total.ventas, cajas_pesos: total.cajas_pesos, cajas_dolares: total.cajas_dolares })
	return filas
}
