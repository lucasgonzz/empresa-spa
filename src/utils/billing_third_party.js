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
