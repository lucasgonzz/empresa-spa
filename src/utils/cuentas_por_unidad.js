// Reglas puras de "Cuentas por unidad" (misión cuentas-por-unidad, bloque c3, extensión `multiempresa`).
//
// De qué unidad es un movimiento de cuenta corriente, cómo se filtra la lista, qué unidad se sugiere al cobrar, las fichas de
// saldo por unidad, las cajas de Tesorería por unidad y el parámetro que viaja a la API. Sin Vue, sin store y sin red: se prueba
// con `node --test tests/cuentas-por-unidad.test.cjs`.
//
// Contrato con empresa-api (tests/Feature/CuentasPorUnidad): `GET api/business-units/credit-account/{id}/saldos` devuelve
// `{ unidades: [{id, name, color, saldo}], sin_unidad, consolidado }`. `null` = "sin unidad".

/**
 * Unidad de una sucursal.
 *
 * @param {Number} address_id Id de la sucursal.
 * @param {Array} addresses Sucursales, cada una con `business_unit_id`.
 * @returns {Number|null} Id de la unidad, o null si la sucursal no tiene o no está en la lista.
 */
function unidad_de_sucursal(address_id, addresses) {
	if (address_id === null || typeof address_id === 'undefined') {
		return null
	}
	let sucursal = (addresses || []).find(function(a) {
		return a.id === address_id
	})
	if (!sucursal || sucursal.business_unit_id === null || typeof sucursal.business_unit_id === 'undefined') {
		return null
	}
	return sucursal.business_unit_id
}

/**
 * ¿El movimiento es anterior a la activación de las unidades de negocio? La API deduce la unidad por la sucursal sólo para los
 * movimientos con fecha igual o posterior a `activa_desde` (la primera unidad del dueño); lo anterior es "Sin unidad" salvo que
 * traiga la unidad grabada. Los dos valores llegan serializados igual (ISO), así que se comparan como fechas.
 *
 * @param {Object} movimiento
 * @param {String|null} activa_desde Fecha de activación que expone la API en los saldos (null/undefined = sin corte).
 * @returns {Boolean}
 */
function es_anterior_a_la_activacion(movimiento, activa_desde) {
	if (!activa_desde || !movimiento.created_at) {
		return false
	}
	let creado = new Date(movimiento.created_at).getTime()
	let corte = new Date(activa_desde).getTime()
	return !isNaN(creado) && !isNaN(corte) && creado < corte
}

/**
 * Unidad de un movimiento de cuenta corriente: la grabada en el movimiento (cobros, notas y saldo inicial); si no, la de la
 * sucursal de su venta; si no, la de la sucursal de su compra; si nada, null (sin unidad). La deducción por sucursal sólo vale
 * para movimientos con fecha >= `activa_desde` (el mismo corte que usa la API).
 *
 * @param {Object} movimiento Movimiento de `GET api/current-acount/{id}/{n}`.
 * @param {Array} addresses Sucursales del store (con `business_unit_id`).
 * @param {String|null} [activa_desde] Corte de activación (opcional: sin él no hay corte).
 * @returns {Number|null}
 */
export function unidad_del_movimiento(movimiento, addresses, activa_desde) {
	if (!movimiento) {
		return null
	}
	if (movimiento.business_unit_id !== null && typeof movimiento.business_unit_id !== 'undefined') {
		return movimiento.business_unit_id
	}
	if (es_anterior_a_la_activacion(movimiento, activa_desde)) {
		return null
	}
	if (movimiento.sale) {
		return unidad_de_sucursal(movimiento.sale.address_id, addresses)
	}
	if (movimiento.provider_order) {
		return unidad_de_sucursal(movimiento.provider_order.address_id, addresses)
	}
	return null
}

/**
 * Filtra los movimientos por unidad. Devuelve un subconjunto de los mismos objetos, en el mismo orden.
 *
 * @param {Array} movimientos
 * @param {Array} addresses
 * @param {Number|null} unidad_id null = todos (la misma lista); 0 = los que no tienen unidad; otro = los de esa unidad.
 * @param {String|null} [activa_desde] Corte de activación de la API (opcional).
 * @returns {Array}
 */
export function filtrar_movimientos_por_unidad(movimientos, addresses, unidad_id, activa_desde) {
	if (unidad_id === null || typeof unidad_id === 'undefined') {
		return movimientos
	}
	return movimientos.filter(function(movimiento) {
		let unidad = unidad_del_movimiento(movimiento, addresses, activa_desde)
		if (unidad_id === 0) {
			return unidad === null
		}
		return unidad === unidad_id
	})
}

/**
 * La deuda pendiente (venta o compra sin pagar del todo) más antigua de una lista de movimientos, o null si no hay.
 *
 * @param {Array|undefined} movimientos Movimientos de la cuenta.
 * @returns {Object|null}
 */
function deuda_pendiente_mas_antigua(movimientos) {
	let elegido = null
	;(movimientos || []).forEach(function(movimiento) {
		let es_deuda = movimiento.debe !== null && typeof movimiento.debe !== 'undefined' && Number(movimiento.debe) > 0
		let pendiente = movimiento.status === 'sin_pagar' || movimiento.status === 'pagandose'
		if (!es_deuda || !pendiente) {
			return
		}
		if (elegido === null || new Date(movimiento.created_at).getTime() < new Date(elegido.created_at).getTime()) {
			elegido = movimiento
		}
	})
	return elegido
}

/**
 * Unidad que se sugiere al cobrar, por orden de prioridad: la del primer movimiento elegido que tenga unidad; la de la primera
 * caja con unidad entre las filas de pago; la de la sucursal del usuario; null.
 *
 * @param {Object} datos { elegidos, payment_methods, cajas, user, addresses, activa_desde (opcional), movimientos (opcional: los de la cuenta) }
 * @returns {Number|null}
 */
export function unidad_por_defecto_del_pago(datos) {
	let unidad = null
	let elegidos = datos.elegidos || []
	elegidos.forEach(function(movimiento) {
		if (unidad === null) {
			unidad = unidad_del_movimiento(movimiento, datos.addresses, datos.activa_desde)
		}
	})
	if (unidad !== null) {
		return unidad
	}
	// Si lo que se va a cobrar es deuda "Sin unidad", no se propone ninguna: la API rechaza un cobro de una unidad dirigido a un
	// movimiento sin unidad.
	if (elegidos.length) {
		return null
	}
	// Cobro común (sin movimientos elegidos): el cobro salda primero la deuda más antigua, así que se sugiere la unidad de ESA deuda
	// (que puede ser "Sin unidad": la historia anterior a las unidades). Sin deuda pendiente, la de la caja como siempre.
	let mas_antiguo = deuda_pendiente_mas_antigua(datos.movimientos)
	if (mas_antiguo) {
		return unidad_del_movimiento(mas_antiguo, datos.addresses, datos.activa_desde)
	}
	;(datos.payment_methods || []).forEach(function(fila) {
		if (unidad !== null || !fila.caja_id) {
			return
		}
		let caja = (datos.cajas || []).find(function(c) {
			return c.id === fila.caja_id
		})
		if (caja && caja.business_unit_id !== null && typeof caja.business_unit_id !== 'undefined') {
			unidad = caja.business_unit_id
		}
	})
	if (unidad !== null) {
		return unidad
	}
	return unidad_de_sucursal(datos.user ? datos.user.address_id : null, datos.addresses)
}

/**
 * Unidad sugerida para el cobro de una cuenta, pero SOLO cuando ya llegaron los saldos de ESA cuenta: sin ellos no se conoce el corte
 * de activación (`activa_desde`) y se sugeriría una unidad que la API puede rechazar para ventas viejas.
 *
 * @param {Object} datos Los de `unidad_por_defecto_del_pago` más `saldos` (respuesta de la API de saldos) y `credit_account_id`.
 * @returns {Number|null} null mientras los saldos no estén (o si nada tiene unidad).
 */
export function unidad_sugerida_para_cobro(datos) {
	if (!datos.saldos || datos.saldos.credit_account_id !== datos.credit_account_id) {
		return null
	}
	return unidad_por_defecto_del_pago(Object.assign({}, datos, { activa_desde: datos.saldos.activa_desde }))
}

/**
 * Fichas de saldo por unidad: una por unidad, "Sin unidad" sólo si es distinto de 0, y al final el total.
 *
 * @param {Object} respuesta Respuesta de la API de saldos.
 * @returns {Array} [{ nombre, color, saldo, es_total }]
 */
export function filas_de_saldos(respuesta) {
	let filas = []
	;(respuesta.unidades || []).forEach(function(unidad) {
		filas.push({ nombre: unidad.name, color: unidad.color || null, saldo: unidad.saldo, es_total: false })
	})
	if (Number(respuesta.sin_unidad) !== 0) {
		filas.push({ nombre: 'Sin unidad', color: null, saldo: respuesta.sin_unidad, es_total: false })
	}
	filas.push({ nombre: 'Total', color: null, saldo: respuesta.consolidado, es_total: true })
	return filas
}

/**
 * Cajas que muestra Tesorería según la unidad elegida. Subconjunto de las mismas cajas.
 *
 * @param {Array} cajas Cajas con `business_unit_id`.
 * @param {Number|null} unidad_id null = todas; 0 = las sin unidad; otro = las de esa unidad.
 * @returns {Array}
 */
export function cajas_de_tesoreria(cajas, unidad_id) {
	if (unidad_id === null || typeof unidad_id === 'undefined') {
		return cajas
	}
	return cajas.filter(function(caja) {
		let sin_unidad = caja.business_unit_id === null || typeof caja.business_unit_id === 'undefined'
		if (unidad_id === 0) {
			return sin_unidad
		}
		return caja.business_unit_id === unidad_id
	})
}

/**
 * Cajas que muestra la tabla de Tesorería. Sin unidad elegida devuelve las visibles, exactamente como antes. Con unidad elegida parte
 * de lo que la tabla está mostrando (la búsqueda del store si hay una activa, si no todas las visibles), se queda con las que el
 * usuario puede ver y las filtra por la unidad.
 *
 * Por qué hace falta: la tabla común (display/Index.vue) muestra el resultado de `filtered` del store apenas el listado está
 * "filtrado" (el listado por defecto también lo marca), y en ese caso IGNORA la lista que le pasa la vista; por eso la vista le
 * pasa además `mostrar_models_que_vinienen_por_prop_siempre` cuando hay una unidad elegida.
 *
 * @param {Object} datos { visibles, filtradas, esta_filtrado, unidad_id }
 * @returns {Array}
 */
export function cajas_a_mostrar(datos) {
	if (datos.unidad_id === null || typeof datos.unidad_id === 'undefined') {
		return datos.visibles
	}
	let base = datos.esta_filtrado ? (datos.filtradas || []) : datos.visibles
	let ids_visibles = datos.visibles.map(function(caja) {
		return caja.id
	})
	let permitidas = base.filter(function(caja) {
		return ids_visibles.indexOf(caja.id) !== -1
	})
	return cajas_de_tesoreria(permitidas, datos.unidad_id)
}

/**
 * Parámetro que se suma al POST de cobro, nota o saldo inicial: nada si la extensión no está activa o no hay unidad.
 *
 * @param {Number|null} unidad_id
 * @param {Boolean} activa El cliente tiene la extensión `multiempresa`.
 * @returns {Object} `{}` o `{ business_unit_id }`
 */
export function parametros_de_unidad(unidad_id, activa) {
	if (!activa || unidad_id === null || typeof unidad_id === 'undefined' || unidad_id === '') {
		return {}
	}
	return { business_unit_id: unidad_id }
}
