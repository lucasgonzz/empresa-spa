/**
 * Lógica pura de "Importaciones: despachos con costo puesto" (extensión `importaciones`, misión
 * importaciones-despachos).
 *
 * Acá vive todo lo que no necesita Vue ni la red, para poder probarlo con `node --test`
 * (tests/importaciones.test.cjs):
 * - validación del despacho, con los MISMOS textos que devuelve la API,
 * - armado del cuerpo del pedido (`POST/PUT api/import-dispatches`),
 * - etiquetas de los tipos de gasto y de los estados, y formato de importes.
 *
 * Contrato con empresa-api: tests/Feature/Importaciones/ImportacionesTestCase.php.
 */

/** Textos de error: son los mismos que devuelve la API. */
export const MENSAJE_SIN_PROVEEDOR = 'Elegí el proveedor del exterior.'
export const MENSAJE_SIN_TIPO_DE_CAMBIO = 'Cargá el tipo de cambio del despacho.'
export const MENSAJE_SIN_RENGLONES = 'Agregá al menos un artículo.'

/** Tipos de gasto del despacho con su nombre para mostrar (el orden es el del formulario). */
export const TIPOS_DE_GASTO = [
	{ value: 'freight', text: 'Flete' },
	{ value: 'insurance', text: 'Seguro' },
	{ value: 'duties', text: 'Derechos de importación' },
	{ value: 'statistics_fee', text: 'Tasa de estadística' },
	{ value: 'customs_broker', text: 'Despachante' },
	{ value: 'other', text: 'Otro gasto' },
]

/** Estados del despacho con su nombre para mostrar. */
const NOMBRES_DE_ESTADOS = {
	in_transit: 'En tránsito',
	settled: 'Liquidado',
}

/**
 * @param {*} valor Texto o número.
 * @returns {String} Texto sin espacios sobrantes ('' si es null o undefined).
 */
function limpiar(valor) {
	if (valor === null || valor === undefined) {
		return ''
	}
	return String(valor).trim()
}

/**
 * @param {*} valor Texto o número.
 * @returns {Number|null} El número, o null si está vacío o no es un número.
 */
function a_numero(valor) {
	let texto = limpiar(valor)
	if (texto === '') {
		return null
	}
	let numero = Number(texto)
	return isFinite(numero) ? numero : null
}

/**
 * @param {*} valor Texto o número.
 * @returns {Number} El número, o 0 si está vacío o no es un número (los importes vacíos valen cero).
 */
function a_importe(valor) {
	let numero = a_numero(valor)
	return numero === null ? 0 : numero
}

/**
 * @param {*} valor Texto o número.
 * @returns {String|null} El texto sin espacios, o null si queda vacío.
 */
function texto_o_null(valor) {
	let texto = limpiar(valor)
	return texto === '' ? null : texto
}

/**
 * Valida el formulario del despacho.
 *
 * @param {Object} form { provider_id, moneda_id, exchange_rate, items: [...] }
 * @returns {Array} Textos de error en el orden del formulario (vacío si es válido).
 */
export function validar_despacho(form) {
	let datos = form || {}
	let errores = []
	if (!a_numero(datos.provider_id)) {
		errores.push(MENSAJE_SIN_PROVEEDOR)
	}
	// El tipo de cambio solo se exige si el despacho es en dólares (moneda 2).
	if (a_numero(datos.moneda_id) === 2) {
		let tipo_de_cambio = a_numero(datos.exchange_rate)
		if (tipo_de_cambio === null || tipo_de_cambio <= 0) {
			errores.push(MENSAJE_SIN_TIPO_DE_CAMBIO)
		}
	}
	if (!Array.isArray(datos.items) || datos.items.length === 0) {
		errores.push(MENSAJE_SIN_RENGLONES)
	}
	// Cada renglón necesita cantidad y FOB mayores a cero (el mismo texto que la API, con el nombre del artículo).
	;(datos.items || []).forEach(function(renglon) {
		let cantidad = a_numero(renglon.amount)
		let fob = a_numero(renglon.fob_unit)
		if (cantidad === null || cantidad <= 0 || fob === null || fob <= 0) {
			errores.push((renglon.name || 'Un artículo') + ': la cantidad y el FOB tienen que ser mayores a cero.')
		}
	})
	// Un gasto en dólares de un despacho en pesos necesita su propio tipo de cambio.
	if (a_numero(datos.moneda_id) === 1) {
		;(datos.costs || []).forEach(function(gasto) {
			let tipo_de_cambio = a_numero(gasto.exchange_rate)
			if (a_numero(gasto.moneda_id) === 2 && (tipo_de_cambio === null || tipo_de_cambio <= 0)) {
				errores.push('Indicá el tipo de cambio del gasto en dólares «' + etiqueta_tipo_gasto(gasto.type) + '».')
			}
		})
	}
	return errores
}

/**
 * Cuerpo del `POST api/import-dispatches` (alta) o `PUT api/import-dispatches/{id}` (edición). No modifica el formulario.
 *
 * @param {Object} form Formulario del despacho.
 * @returns {Object} Números como números; textos sin espacios y vacíos como null; importes vacíos en 0.
 */
export function armar_payload(form) {
	let datos = form || {}
	let renglones = []
	;(datos.items || []).forEach(function(renglon) {
		let armado = {
			article_id: a_numero(renglon.article_id),
			amount: a_importe(renglon.amount),
			fob_unit: a_importe(renglon.fob_unit),
			unit_weight: a_numero(renglon.unit_weight),
			lot_code: texto_o_null(renglon.lot_code),
			lot_expiration_date: texto_o_null(renglon.lot_expiration_date),
			update_cost: renglon.update_cost ? 1 : 0,
		}
		// En una edición el renglón lleva su id (la API compara artículo, cantidad y FOB contra lo guardado).
		if (renglon.id) {
			armado.id = renglon.id
		}
		renglones.push(armado)
	})
	let gastos = []
	;(datos.costs || []).forEach(function(gasto) {
		let armado = {
			type: limpiar(gasto.type),
			description: texto_o_null(gasto.description),
			provider_id: a_numero(gasto.provider_id),
			moneda_id: a_numero(gasto.moneda_id) || 1,
			exchange_rate: a_numero(gasto.exchange_rate),
			amount: a_importe(gasto.amount),
			vat: a_importe(gasto.vat),
			vat_perception: a_importe(gasto.vat_perception),
			income_tax_perception: a_importe(gasto.income_tax_perception),
			iibb_perception: a_importe(gasto.iibb_perception),
		}
		if (gasto.id) {
			armado.id = gasto.id
		}
		gastos.push(armado)
	})
	return {
		number: limpiar(datos.number),
		dispatch_date: limpiar(datos.dispatch_date).substring(0, 10),
		provider_id: a_numero(datos.provider_id),
		moneda_id: a_numero(datos.moneda_id) || 2,
		exchange_rate: a_numero(datos.exchange_rate),
		allocation_method: limpiar(datos.allocation_method) === 'weight' ? 'weight' : 'value',
		address_id: a_numero(datos.address_id),
		notes: texto_o_null(datos.notes),
		items: renglones,
		costs: gastos,
	}
}

/**
 * Nombre en castellano de un tipo de gasto.
 *
 * @param {String} tipo Valor de `type`.
 * @returns {String} El nombre; el valor tal cual si no se conoce.
 */
export function etiqueta_tipo_gasto(tipo) {
	let encontrado = TIPOS_DE_GASTO.filter(function(item) {
		return item.value === tipo
	})[0]
	return encontrado ? encontrado.text : (tipo || '')
}

/**
 * Nombre en castellano del estado de un despacho.
 *
 * @param {String} estado Valor de `status`.
 * @returns {String} 'En tránsito' | 'Liquidado'; el valor tal cual si no se conoce.
 */
export function etiqueta_estado(estado) {
	return NOMBRES_DE_ESTADOS[estado] || estado || ''
}

/**
 * Importe para mostrar: dos decimales, coma decimal y punto de miles.
 *
 * @param {*} valor Número o texto numérico.
 * @returns {String} '1.234,50'; '0,00' si el valor viene vacío.
 */
export function formato_plata(valor) {
	let numero = a_numero(valor)
	if (numero === null) {
		return '0,00'
	}
	let partes = Math.abs(numero).toFixed(2).split('.')
	let enteros = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')
	return (numero < 0 ? '-' : '') + enteros + ',' + partes[1]
}
