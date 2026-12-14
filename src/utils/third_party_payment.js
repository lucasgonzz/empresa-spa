/**
 * Lógica pura del pago de un tercero en la cuenta corriente de un cliente (misión pago-terceros-cc).
 *
 * Un pago de tercero es un cobro registrado en la cuenta corriente de un cliente que en realidad hizo
 * otro cliente ya cargado en el sistema. Acá vive lo que se puede probar sin montar componentes:
 * el cuerpo que viaja a la API, la validación, la etiqueta que se muestra y el tipo de documento.
 */

/**
 * Cuerpo extra del POST de pago: sólo viaja con la casilla marcada, un tercero con id y la cuenta de un cliente.
 *
 * @param {Boolean} active Casilla «Pago de un tercero».
 * @param {Object|null} third_party Cliente elegido como tercero.
 * @param {String} model_name 'client' | 'provider' (titular de la cuenta).
 * @returns {Object} {third_party_client_id} o {}.
 */
export function third_party_payload(active, third_party, model_name) {
	if (active && third_party && third_party.id && model_name === 'client') {
		return { third_party_client_id: third_party.id }
	}
	return {}
}

/**
 * Motivo por el que no se puede registrar el pago de un tercero (null = está bien).
 *
 * @param {Boolean} active Casilla «Pago de un tercero».
 * @param {Object|null} third_party Cliente elegido como tercero.
 * @param {Number} account_client_id Id del cliente dueño de la cuenta corriente.
 * @returns {String|null}
 */
export function third_party_error(active, third_party, account_client_id) {
	if (!active) {
		return null
	}
	if (!third_party || !third_party.id) {
		return 'Elegí el cliente que hizo el pago o desmarcá «Pago de un tercero».'
	}
	if (third_party.id == account_client_id) {
		return 'El tercero no puede ser el mismo cliente de la cuenta corriente.'
	}
	return null
}

/**
 * Texto del tercero: «Nombre (CUIT 20111111112)», «Nombre (DNI 30111222)» o «Nombre».
 * El CUIT va primero si no está vacío.
 *
 * @param {Object} client Cliente tercero.
 * @returns {String}
 */
export function third_party_label(client) {
	if (!client) {
		return ''
	}
	let name = client.name || ''
	if (client.cuit) {
		return name + ' (CUIT ' + client.cuit + ')'
	}
	if (client.dni) {
		return name + ' (DNI ' + client.dni + ')'
	}
	return name
}

/**
 * Tipo de documento según la cantidad de dígitos del texto: 11 = CUIT, 7 u 8 = DNI.
 *
 * @param {String} text Texto escrito (admite guiones y puntos).
 * @returns {String|null} 'cuit' | 'dni' | null
 */
export function document_digits_kind(text) {
	let digits = String(text || '').replace(/\D/g, '')
	if (digits.length === 11) {
		return 'cuit'
	}
	if (digits.length === 7 || digits.length === 8) {
		return 'dni'
	}
	return null
}

/**
 * Valores que el buscador de clientes del tercero manda a global-search en lugar de los del buscador
 * general embebido (props_to_send_to_api pisa las claves del cuerpo ya armado). Así encontrar a un cliente
 * por nombre, CUIT, DNI, razón social o número no depende de la preferencia de búsqueda guardada del usuario.
 *
 * @returns {Array<{key: String, value: *}>}
 */
export function third_party_search_params() {
	return [
		{ key: 'props', value: ['num', 'name', 'dni', 'cuit', 'razon_social'] },
		{ key: 'relation_props', value: [] },
		{ key: 'extra_filters', value: [] },
	]
}

/**
 * Cuerpo de un cliente nuevo con los valores por defecto de las propiedades del modelo (lo mismo que arma
 * el formulario de clientes al crear: cada propiedad con su `value`). Se omiten las propiedades sin valor
 * y las de texto vacío: la API convierte '' en null, así que no cambian lo que se guarda. Quedan las que
 * tienen un default real (0, 1), imprescindibles para columnas NOT NULL como
 * pasar_ventas_a_la_cuenta_corriente_sin_esperar_a_facturar.
 *
 * @param {Array} model_properties Propiedades del modelo (src/models/client.js, `properties`).
 * @returns {Object}
 */
export function client_default_body(model_properties) {
	let body = {}
	;(model_properties || []).forEach(property => {
		if (typeof property.value !== 'undefined' && property.value !== '') {
			body[property.key] = property.value
		}
	})
	return body
}

/**
 * Pasa la lista [{key, value}] de propiedades de cliente a un objeto {key: value} para el POST. Si se
 * pasan las propiedades del modelo, parte de sus defaults y las de la lista los pisan.
 *
 * @param {Array} properties Salida de propiedades_de_cliente_desde_arca.
 * @param {Array} [model_properties] Propiedades del modelo cliente (para los defaults del formulario).
 * @returns {Object}
 */
export function client_body_from_properties(properties, model_properties) {
	let body = client_default_body(model_properties)
	;(properties || []).forEach(property => {
		body[property.key] = property.value
	})
	return body
}
