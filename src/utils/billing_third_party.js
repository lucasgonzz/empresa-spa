/**
 * Lógica pura de "Facturar a terceros" (misión facturar-a-terceros): validación de los datos del
 * tercero, armado del cuerpo del POST afip-ticket, receptor que decide el tipo de comprobante y
 * lectura de la foto del receptor que guarda el comprobante.
 *
 * Es pura (sin store ni red) para poder probarla con node. Los textos de error son LITERALMENTE los
 * mismos que devuelve la API (BillingThirdPartyHelper de empresa-api, §2.6 del plan): el usuario ve
 * el mismo mensaje antes y después de guardar.
 */
import { iva_condition_id_desde_arca, nombre_desde_arca } from '@/utils/datos_de_arca_en_cliente'

/**
 * Tipos de documento del formulario, con los códigos de ARCA que espera la API en `doc_type`.
 *
 * @type {Array<{value: number, text: string}>}
 */
export const TIPOS_DE_DOCUMENTO = [
	{ value: 80, text: 'CUIT' },
	{ value: 86, text: 'CUIL' },
	{ value: 96, text: 'DNI' },
]

/**
 * Deja sólo los dígitos de un valor (un CUIT puede venir con guiones o espacios).
 *
 * @param {*} valor Texto o número.
 * @returns {string}
 */
function solo_digitos(valor) {
	if (valor === null || typeof valor == 'undefined') {
		return ''
	}
	return String(valor).replace(/\D/g, '')
}

/**
 * Verifica un CUIT/CUIL: 11 dígitos y dígito verificador por módulo 11.
 *
 * @param {*} numero CUIT, con o sin guiones.
 * @returns {boolean}
 */
export function cuit_es_valido(numero) {
	// Sin valor no hay nada que validar (ni guiones que limpiar).
	if (numero === null || typeof numero == 'undefined' || numero === '') {
		return false
	}

	let texto = String(numero).replace(/[-\s]/g, '')

	// Tienen que ser exactamente 11 números, sin otros caracteres.
	if (!/^\d{11}$/.test(texto)) {
		return false
	}

	// Pesos oficiales de AFIP/ARCA para los primeros 10 dígitos.
	let pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
	let suma = 0
	pesos.forEach(function(peso, index) {
		suma += peso * Number(texto.charAt(index))
	})

	let resto = suma % 11
	let digito = 11 - resto
	if (digito == 11) {
		digito = 0
	}
	if (digito == 10) {
		// El resto 1 no tiene dígito verificador posible: el CUIT no es válido.
		return false
	}

	return digito == Number(texto.charAt(10))
}

/**
 * Valida los datos de un tercero antes de guardarlo. Devuelve los mismos textos que la API.
 *
 * @param {Object} datos {doc_type, doc_number, name, iva_condition_id, address, email}.
 * @returns {{valido: boolean, errores: Object}} errores por clave de campo.
 */
export function validar_tercero(datos) {
	let errores = {}
	let tercero = datos || {}
	let doc_type = Number(tercero.doc_type)

	// Tipo de documento: sólo CUIT (80), CUIL (86) o DNI (96).
	if ([80, 86, 96].indexOf(doc_type) == -1) {
		errores.doc_type = 'Elegí el tipo de documento (CUIT, CUIL o DNI).'
	} else if (doc_type == 96) {
		// DNI: 7 u 8 números.
		if (!/^\d{7,8}$/.test(solo_digitos(tercero.doc_number))) {
			errores.doc_number = 'El DNI tiene que tener 7 u 8 números.'
		}
	} else if (!cuit_es_valido(tercero.doc_number)) {
		errores.doc_number = 'El CUIT o CUIL tiene que tener 11 números y un dígito verificador válido.'
	}

	// Razón social o nombre obligatorio.
	if (!tercero.name || !String(tercero.name).trim()) {
		errores.name = 'Completá la razón social o el nombre.'
	}

	// Condición frente al IVA obligatoria.
	if (!tercero.iva_condition_id || Number(tercero.iva_condition_id) <= 0) {
		errores.iva_condition_id = 'Elegí la condición frente al IVA.'
	}

	// Email opcional, pero si viene tiene que tener forma de mail.
	if (tercero.email && String(tercero.email).trim() !== '') {
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(tercero.email).trim())) {
			errores.email = 'El email no es válido.'
		}
	}

	return { valido: Object.keys(errores).length == 0, errores: errores }
}

/**
 * Cuerpo del POST afip-ticket con el tercero. Sin tercero (id no mayor a cero) devuelve EL MISMO
 * objeto sin tocar, para que el pedido sea idéntico al de siempre; con tercero devuelve una copia
 * que suma sólo `billing_third_party_id`.
 *
 * @param {Object} cuerpo Cuerpo de hoy.
 * @param {*} billing_third_party_id Id del tercero elegido (o null/0/'').
 * @returns {Object}
 */
export function cuerpo_con_tercero(cuerpo, billing_third_party_id) {
	if (!(Number(billing_third_party_id) > 0)) {
		return cuerpo
	}
	return Object.assign({}, cuerpo, { billing_third_party_id: Number(billing_third_party_id) })
}

/**
 * Receptor que decide si la factura es A o B: el tercero si hay, y si no el cliente de la venta.
 *
 * @param {Object|null} cliente Cliente de la venta.
 * @param {Object|null} tercero Tercero elegido.
 * @returns {Object|null}
 */
export function receptor_para_tipo_comprobante(cliente, tercero) {
	return tercero || cliente
}

/**
 * Convierte la consulta de padrón (afip_data) en los campos del formulario del tercero, con las
 * mismas reglas que el alta de clientes.
 *
 * @param {Object} afip_data `afip_data` de GET client/get-afip-information-by-cuit/{cuit}.
 * @returns {{name: string, iva_condition_id: number, address: string}}
 */
export function tercero_desde_arca(afip_data) {
	return {
		name: nombre_desde_arca(afip_data),
		iva_condition_id: iva_condition_id_desde_arca(afip_data.condicion_iva),
		address: afip_data.direccion,
	}
}

/**
 * Tipo de documento que corresponde a un número según sus dígitos: 11 dígitos son un CUIT/CUIL (80) y
 * 7 u 8 son un DNI (96). Es lo que la API de ARCA acepta consultar (ver
 * AfipConstanciaInscripcionController::resolve_afip_lookup_for_client_modal).
 *
 * @param {*} valor Número con o sin guiones, puntos o espacios.
 * @returns {number|null} 80, 96 o null si el largo no es de ningún documento.
 */
export function tipo_de_documento_por_digitos(valor) {
	// Sólo importan los dígitos: el usuario puede escribir 30-71234567-1 o 30.111.222.
	let digitos = solo_digitos(valor)
	if (digitos.length == 11) {
		return 80
	}
	if (digitos.length == 7 || digitos.length == 8) {
		return 96
	}
	return null
}

/**
 * Convierte un cliente del sistema en los campos del formulario de un tercero. El documento sale del
 * CUIT y, si éste no clasifica como documento, del DNI (así un DNI cargado por error en el campo CUIT
 * se guarda como DNI). Si ninguno clasifica queda un CUIT con lo que haya, para que el usuario lo vea y
 * lo corrija en el formulario.
 *
 * @param {Object} cliente Client del sistema (name, razon_social, cuit, dni, iva_condition_id, address, email).
 * @returns {{doc_type: number, doc_number: string, name: string, iva_condition_id: number, address: string, email: string}}
 */
export function tercero_desde_cliente(cliente) {
	let origen = cliente || {}
	// Dígitos de cada campo de documento del cliente.
	let digitos_cuit = solo_digitos(origen.cuit)
	let digitos_dni = solo_digitos(origen.dni)

	let doc_type = 80
	let doc_number = digitos_cuit || digitos_dni
	if (tipo_de_documento_por_digitos(digitos_cuit)) {
		doc_type = tipo_de_documento_por_digitos(digitos_cuit)
		doc_number = digitos_cuit
	} else if (tipo_de_documento_por_digitos(digitos_dni)) {
		doc_type = tipo_de_documento_por_digitos(digitos_dni)
		doc_number = digitos_dni
	}

	// La razón social es lo que va en la factura; si no hay, el nombre de fantasía del cliente.
	let razon_social = origen.razon_social ? String(origen.razon_social).trim() : ''
	let name = razon_social ? razon_social : String(origen.name || '').trim()

	return {
		doc_type: doc_type,
		doc_number: doc_number,
		name: name,
		iva_condition_id: Number(origen.iva_condition_id) || 0,
		address: origen.address ? String(origen.address) : '',
		email: origen.email ? String(origen.email) : '',
	}
}

/**
 * Busca, entre los terceros ya cargados, el primero cuyo documento (sólo dígitos) esté en la lista.
 *
 * @param {Array} terceros BillingThirdParty serializados.
 * @param {Array} documentos Documentos a buscar (con o sin guiones); los vacíos se ignoran.
 * @returns {Object|null} El tercero o null.
 */
export function buscar_tercero_por_documento(terceros, documentos) {
	// Documentos buscados en dígitos, sin vacíos (un documento vacío no es de ningún tercero).
	let buscados = []
	;(documentos || []).forEach(function(documento) {
		let digitos = solo_digitos(documento)
		if (digitos !== '') {
			buscados.push(digitos)
		}
	})

	let encontrado = (terceros || []).find(function(tercero) {
		return buscados.indexOf(solo_digitos(tercero.doc_number)) != -1
	})
	return encontrado || null
}

/**
 * Decide qué hacer al elegir un cliente del sistema como tercero:
 *  - 'usar': ya hay un tercero con ese documento, se usa sin guardar de nuevo (la API rechazaría el duplicado);
 *  - 'guardar': los datos son válidos, se guarda el tercero directamente;
 *  - 'completar': faltan o están mal datos, se abre el formulario precargado.
 *
 * @param {Array} terceros Terceros del cliente de la venta.
 * @param {Object} cliente Client del sistema elegido.
 * @returns {{accion: string, tercero: Object|null, datos: Object}}
 */
export function resolver_tercero_de_cliente(terceros, cliente) {
	let datos = tercero_desde_cliente(cliente)
	let origen = cliente || {}

	let existente = buscar_tercero_por_documento(terceros, [datos.doc_number, origen.cuit, origen.dni])
	if (existente) {
		return { accion: 'usar', tercero: existente, datos: datos }
	}
	if (validar_tercero(datos).valido) {
		return { accion: 'guardar', tercero: null, datos: datos }
	}
	return { accion: 'completar', tercero: null, datos: datos }
}

/**
 * Convierte la respuesta de ARCA en los campos de un tercero. Si ARCA informa un CUIT válido el tercero
 * queda como CUIT (identifica sin ambigüedad, es lo que imprime la factura y con lo que la API encuentra
 * al cliente existente), aunque se haya consultado un DNI; si no, conserva el documento consultado.
 * Ojo: por DNI el padrón A13 informa condición «NO DETERMINADO», que se traduce a Consumidor final;
 * por eso quien llama debe dejar que el usuario lo confirme en el formulario.
 *
 * @param {Object} afip_data `afip_data` de GET client/get-afip-information-by-cuit/{cuit}.
 * @param {*} digitos_consultados Número que se consultó (con o sin guiones).
 * @returns {{doc_type: number, doc_number: string, name: string, iva_condition_id: number, address: string, email: string}}
 */
export function tercero_desde_respuesta_arca(afip_data, digitos_consultados) {
	let desde_arca = tercero_desde_arca(afip_data)
	let doc_type
	let doc_number
	if (cuit_es_valido(afip_data.cuit)) {
		doc_type = 80
		doc_number = solo_digitos(afip_data.cuit)
	} else {
		doc_type = tipo_de_documento_por_digitos(digitos_consultados)
		doc_number = solo_digitos(digitos_consultados)
	}
	return {
		doc_type: doc_type,
		doc_number: doc_number,
		name: desde_arca.name,
		iva_condition_id: desde_arca.iva_condition_id,
		address: desde_arca.address || '',
		email: '',
	}
}

/**
 * Aplica la respuesta de ARCA a los datos del formulario sin mutarlos: devuelve una copia con
 * documento, nombre, condición IVA y domicilio de ARCA y el email que ya tenía el usuario. Excepción:
 * si el usuario eligió CUIL y ARCA devuelve ese mismo número como CUIT, queda CUIL.
 *
 * @param {Object} datos Campos actuales del formulario.
 * @param {Object} afip_data `afip_data` de la consulta a ARCA.
 * @param {*} digitos_consultados Número que se consultó.
 * @returns {Object} Copia nueva con los campos de ARCA.
 */
export function aplicar_arca_al_formulario(datos, afip_data, digitos_consultados) {
	let desde_arca = tercero_desde_respuesta_arca(afip_data, digitos_consultados)
	let resultado = Object.assign({}, datos, {
		doc_type: desde_arca.doc_type,
		doc_number: desde_arca.doc_number,
		name: desde_arca.name,
		iva_condition_id: desde_arca.iva_condition_id,
		address: desde_arca.address,
	})

	// El CUIL y el CUIT tienen el mismo formato: se respeta lo que el usuario eligió a propósito.
	if (Number(datos.doc_type) == 86 && resultado.doc_type == 80 && resultado.doc_number == solo_digitos(digitos_consultados)) {
		resultado.doc_type = 86
	}
	return resultado
}

/**
 * Cuerpo del POST/PUT de un tercero a partir de los campos del formulario: documento sin guiones ni
 * espacios, textos recortados y los opcionales vacíos como null (es lo que espera la API).
 *
 * @param {Object} datos {doc_type, doc_number, name, iva_condition_id, address, email}.
 * @returns {{doc_type: number, doc_number: string, name: string, iva_condition_id: number, address: string|null, email: string|null}}
 */
export function cuerpo_para_guardar_tercero(datos) {
	let address = datos.address ? String(datos.address).trim() : ''
	let email = datos.email ? String(datos.email).trim() : ''
	return {
		doc_type: Number(datos.doc_type),
		doc_number: solo_digitos(datos.doc_number),
		name: String(datos.name).trim(),
		iva_condition_id: Number(datos.iva_condition_id),
		address: address !== '' ? address : null,
		email: email !== '' ? email : null,
	}
}

/**
 * Formatea un documento: el CUIT/CUIL de 11 dígitos con guiones (30-71234567-1); el resto, tal cual.
 *
 * @param {*} doc_number
 * @returns {string}
 */
function documento_con_guiones(doc_number) {
	let digitos = solo_digitos(doc_number)
	if (digitos.length == 11) {
		return digitos.substr(0, 2) + '-' + digitos.substr(2, 8) + '-' + digitos.substr(10, 1)
	}
	return digitos
}

/**
 * Línea que ve el usuario con el tercero elegido: «Empresa X SA · CUIT 30-71234567-1 · Responsable inscripto».
 *
 * @param {Object} tercero BillingThirdParty serializado.
 * @returns {string}
 */
export function texto_del_receptor(tercero) {
	let partes = [tercero.name]
	let tipo = TIPOS_DE_DOCUMENTO.find(function(tipo_de_documento) {
		return tipo_de_documento.value == Number(tercero.doc_type)
	})
	partes.push((tipo ? tipo.text + ' ' : '') + documento_con_guiones(tercero.doc_number))
	if (tercero.iva_condition && tercero.iva_condition.name) {
		partes.push(tercero.iva_condition.name)
	}
	return partes.join(' · ')
}

/**
 * Foto del receptor que guardó el comprobante. Devuelve null si el ticket no tiene
 * `receptor_doc_type` (factura sin tercero o ticket viejo) o si no hay ticket.
 *
 * @param {Object|null} afip_ticket Ticket tal como lo devuelve la API.
 * @returns {{name, address, doc_type, doc_number, iva}|null}
 */
export function receptor_del_comprobante(afip_ticket) {
	if (!afip_ticket || !afip_ticket.receptor_doc_type) {
		return null
	}
	return {
		name: afip_ticket.receptor_name,
		address: afip_ticket.receptor_address,
		doc_type: afip_ticket.receptor_doc_type,
		doc_number: afip_ticket.cuit_cliente,
		iva: afip_ticket.iva_cliente,
	}
}
