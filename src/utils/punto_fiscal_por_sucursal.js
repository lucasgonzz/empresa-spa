/**
 * Punto de venta fiscal por sucursal para cada medio de pago (misión soporte-t221-m63, ticket #221).
 *
 * Utilidad pura (sin Vue ni store). Cada medio de pago puede traer `branch_afip_information_ids`, un mapa
 * {address_id: afip_information_id}: con mapa, la sucursal de la venta identifica el punto de ese medio.
 * Sin mapa en el negocio (o sin entrada para la sucursal) se conserva el comportamiento legado, que es el
 * punto global `afip_information_id` del medio (lo resuelve la utilidad de punto fiscal por medio de pago).
 *
 * Reglas de Vender cuando la modalidad por sucursal está configurada para la sucursal elegida:
 *  - Pago único: sólo se elige el punto si el cajero eligió el medio expresamente (o confirmó el precargado).
 *  - Mixto por el total (dos o más medios distintos con plata): sólo después de «Listo» en el modal, con el
 *    punto de los medios con configuración propia si coinciden, o el único punto configurado de la sucursal.
 *  - Conflicto o punto no inequívoco: no se elige nada y queda la selección manual.
 */

/**
 * Mapa normalizado {address_id: afip_information_id} de un medio de pago.
 * Descarta entradas sin punto (null, 0, vacías) y tolera arreglo vacío (así llega un mapa vacío de PHP) o ausencia.
 *
 * @param {object|null} medio Medio de pago del catálogo.
 * @returns {object} Mapa con ids numéricos; {} si no hay configuración.
 */
export function mapa_de_puntos_del_medio(medio) {
	let crudo = medio && medio.branch_afip_information_ids
	let mapa = {}
	if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) {
		return mapa
	}
	Object.keys(crudo).forEach(address_id => {
		let punto = Number(crudo[address_id])
		if (punto > 0) {
			mapa[address_id] = punto
		}
	})
	return mapa
}

/**
 * Valor a mandar a la API: el mapa sin entradas vacías, o null cuando no queda ninguna (null borra todos).
 *
 * @param {object} mapa Mapa {address_id: afip_information_id|null}.
 * @returns {object|null}
 */
export function mapa_para_guardar(mapa) {
	let limpio = mapa_de_puntos_del_medio({ branch_afip_information_ids: mapa })
	return Object.keys(limpio).length ? limpio : null
}

/**
 * Firma de un reparto de pago (medios e importes) para saber si el que se confirmó en el modal sigue siendo el actual.
 *
 * @param {Array} filas Filas {current_acount_payment_method_id, amount, amount_cotizado}.
 * @returns {string} '' si no hay filas.
 */
export function firma_del_reparto(filas) {
	let partes = []
	;(filas || []).forEach(fila => {
		partes.push([Number(fila.current_acount_payment_method_id) || 0, Number(fila.amount) || 0, Number(fila.amount_cotizado) || 0].join(':'))
	})
	return partes.join('|')
}

/**
 * Resuelve el punto de una venta con la modalidad por sucursal.
 *
 * @param {Array} filas Filas de pago (las arma Vender desde el pago en curso).
 * @param {Array} payment_methods Catálogo de medios.
 * @param {Array} afip_informations_del_negocio Puntos del negocio [{id, address_id}].
 * @param {Array|null} ids_permitidos Ids que ofrece el select (sucursal/unidad); null = todos.
 * @param {object} contexto {address_id, medio_expreso_id, reparto_confirmado}.
 * @returns {object|null} {estado, afip_information_id}, o null si la modalidad no aplica y rige el comportamiento legado.
 *   Estados nuevos: 'sin_confirmar' (falta el gesto expreso o el «Listo» del modal).
 */
export function resolver_punto_por_sucursal(filas, payment_methods, afip_informations_del_negocio, ids_permitidos, contexto) {
	let address_id = contexto && Number(contexto.address_id)
	if (!address_id) {
		return null
	}
	// La modalidad está configurada para esta sucursal si algún medio tiene entrada para ella.
	let medios = payment_methods || []
	let configurada = medios.some(medio => mapa_de_puntos_del_medio(medio)[address_id])
	if (!configurada) {
		return null
	}
	let con_plata = (filas || []).filter(fila => Number(fila.amount) > 0 || Number(fila.amount_cotizado) > 0)
	if (!con_plata.length) {
		return null
	}
	let puntos = afip_informations_del_negocio || []
	// Cierra la resolución: el punto debe ser del catálogo y estar entre los que ofrece el select.
	let cerrar = function(punto) {
		if (!puntos.some(item => Number(item.id) === punto)) {
			return { estado: 'sin_asignar', afip_information_id: null }
		}
		if (ids_permitidos && ids_permitidos.map(Number).indexOf(punto) === -1) {
			return { estado: 'fuera_de_la_sucursal', afip_information_id: null }
		}
		return { estado: 'unico', afip_information_id: punto }
	}
	// Medios distintos con plata.
	let ids_distintos = []
	con_plata.forEach(fila => {
		let id = Number(fila.current_acount_payment_method_id)
		if (ids_distintos.indexOf(id) === -1) {
			ids_distintos.push(id)
		}
	})
	let reparto_confirmado = !!contexto.reparto_confirmado
	if (ids_distintos.length === 1) {
		let medio = medios.find(item => Number(item.id) === ids_distintos[0])
		let mapa = mapa_de_puntos_del_medio(medio)
		let punto = mapa[address_id]
		if (!punto) {
			// Con mapa sólo para otras sucursales no hay punto acá; sin mapa rige el punto global de siempre.
			return Object.keys(mapa).length ? { estado: 'sin_asignar', afip_information_id: null } : null
		}
		if (!reparto_confirmado && Number(contexto.medio_expreso_id) !== ids_distintos[0]) {
			return { estado: 'sin_confirmar', afip_information_id: null }
		}
		return cerrar(punto)
	}
	// Mixto por el total: sólo con el «Listo» del modal.
	if (!reparto_confirmado) {
		return { estado: 'sin_confirmar', afip_information_id: null }
	}
	// Puntos de los medios con configuración propia (por sucursal o global).
	let especificos = []
	ids_distintos.forEach(id => {
		let medio = medios.find(item => Number(item.id) === id)
		let mapa = mapa_de_puntos_del_medio(medio)
		let punto = mapa[address_id] || (Object.keys(mapa).length ? 0 : Number(medio && medio.afip_information_id) || 0)
		if (punto > 0 && especificos.indexOf(punto) === -1) {
			especificos.push(punto)
		}
	})
	if (especificos.length > 1) {
		return { estado: 'distintos', afip_information_id: null }
	}
	if (especificos.length === 1) {
		return cerrar(especificos[0])
	}
	// Ningún medio del mixto tiene punto propio: el único punto configurado de la sucursal.
	let configurados = []
	medios.forEach(medio => {
		let punto = mapa_de_puntos_del_medio(medio)[address_id]
		if (punto && puntos.some(item => Number(item.id) === punto) && configurados.indexOf(punto) === -1) {
			configurados.push(punto)
		}
	})
	let de_la_sucursal = configurados.filter(punto => {
		return puntos.some(item => Number(item.id) === punto && Number(item.address_id) === address_id)
	})
	let candidatos = de_la_sucursal.length ? de_la_sucursal : configurados
	if (candidatos.length === 1) {
		return cerrar(candidatos[0])
	}
	return { estado: candidatos.length ? 'distintos' : 'sin_asignar', afip_information_id: null }
}
