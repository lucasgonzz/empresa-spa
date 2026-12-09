/**
 * Lógica pura de "Bienes de uso y amortizaciones" (extensión `bienes_de_uso`, misión bienes-de-uso).
 *
 * Acá vive todo lo que no necesita Vue ni la red, para poder probarlo con `node --test`
 * (tests/bienes-de-uso.test.cjs):
 * - validación del alta del bien y de la baja, con los MISMOS textos que devuelve la API,
 * - armado del cuerpo de cada pedido (`POST/PUT api/fixed-assets`, `POST api/fixed-assets/{id}/dispose`),
 * - cuota mensual lineal, meses que se pueden amortizar y etiqueta del estado.
 *
 * Contrato con empresa-api: tests/Feature/BienesDeUso/BienesDeUsoTestCase.php.
 */

/** Textos de error: son los mismos que devuelve la API. */
export const MENSAJE_SIN_NOMBRE = 'Poné el nombre del bien.'
export const MENSAJE_SIN_RUBRO = 'Elegí el rubro.'
export const MENSAJE_SIN_FECHA_DE_ALTA = 'Poné la fecha de alta.'
export const MENSAJE_ORIGEN = 'El valor de origen tiene que ser mayor a cero.'
export const MENSAJE_VIDA_UTIL = 'La vida útil tiene que ser de al menos 1 mes.'
export const MENSAJE_RESIDUAL = 'El valor residual tiene que ser menor al valor de origen.'
export const MENSAJE_SIN_PRECIO = 'Poné el precio de venta.'
export const MENSAJE_BAJA_FUTURA = 'La fecha de la baja no puede ser posterior a hoy'
export const MENSAJE_YA_DADO_DE_BAJA = 'El bien ya está dado de baja.'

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
 * Pasa 'AAAA-MM-DD' a 'DD/MM/AAAA'.
 *
 * @param {String} fecha
 * @returns {String}
 */
function fecha_corta(fecha) {
	let partes = limpiar(fecha).substring(0, 10).split('-')
	if (partes.length != 3) {
		return limpiar(fecha)
	}
	return partes[2] + '/' + partes[1] + '/' + partes[0]
}

/**
 * Valida el formulario del alta o la edición de un bien.
 *
 * @param {Object} form { name, fixed_asset_category_id, acquired_at, origin_value, useful_life_months, residual_value }
 * @returns {Array} Textos de error en el orden del formulario (vacío si es válido).
 */
export function validar_bien(form) {
	let datos = form || {}
	let errores = []
	if (limpiar(datos.name) === '') {
		errores.push(MENSAJE_SIN_NOMBRE)
	}
	if (!a_numero(datos.fixed_asset_category_id)) {
		errores.push(MENSAJE_SIN_RUBRO)
	}
	if (limpiar(datos.acquired_at) === '') {
		errores.push(MENSAJE_SIN_FECHA_DE_ALTA)
	}
	let origen = a_numero(datos.origin_value)
	if (origen === null || origen <= 0) {
		errores.push(MENSAJE_ORIGEN)
	}
	let vida = a_numero(datos.useful_life_months)
	if (vida === null || vida < 1 || Math.floor(vida) !== vida) {
		errores.push(MENSAJE_VIDA_UTIL)
	}
	let residual = a_numero(datos.residual_value)
	if (residual === null) {
		residual = 0
	}
	if (residual < 0 || (origen !== null && origen > 0 && residual >= origen)) {
		errores.push(MENSAJE_RESIDUAL)
	}
	return errores
}

/**
 * Cuerpo del `POST api/fixed-assets` (alta) o `PUT api/fixed-assets/{id}` (edición).
 *
 * @param {Object} form Formulario del bien.
 * @returns {Object} Números como números; textos sin espacios y vacíos como null.
 */
export function armar_payload_bien(form) {
	let datos = form || {}
	let identificacion = limpiar(datos.identification)
	let notas = limpiar(datos.notes)
	let residual = a_numero(datos.residual_value)
	return {
		name: limpiar(datos.name),
		identification: identificacion === '' ? null : identificacion,
		fixed_asset_category_id: a_numero(datos.fixed_asset_category_id),
		acquired_at: limpiar(datos.acquired_at),
		origin_value: a_numero(datos.origin_value),
		useful_life_months: a_numero(datos.useful_life_months),
		residual_value: residual === null ? 0 : residual,
		notes: notas === '' ? null : notas,
	}
}

/**
 * Valida el formulario de la baja o venta.
 *
 * @param {Object} form { date, type: 'sale'|'write_off', price }
 * @param {Object} bien { acquired_at, disposed_at }
 * @param {String} [hoy] 'AAAA-MM-DD'; si se pasa, la fecha no puede ser posterior (misma regla que la API).
 * @returns {Array} Textos de error (vacío si es válida).
 */
export function validar_baja(form, bien, hoy) {
	let datos = form || {}
	let el_bien = bien || {}
	if (limpiar(el_bien.disposed_at) !== '') {
		return [MENSAJE_YA_DADO_DE_BAJA]
	}
	let errores = []
	let fecha = limpiar(datos.date)
	let alta = limpiar(el_bien.acquired_at).substring(0, 10)
	if (fecha !== '' && limpiar(hoy) !== '' && fecha > limpiar(hoy)) {
		errores.push(MENSAJE_BAJA_FUTURA)
	}
	if (fecha !== '' && alta !== '' && fecha < alta) {
		errores.push('La fecha de baja no puede ser anterior a la fecha de alta (' + fecha_corta(alta) + ').')
	}
	if (datos.type == 'sale') {
		let precio = a_numero(datos.price)
		if (precio === null || precio < 0) {
			errores.push(MENSAJE_SIN_PRECIO)
		}
	}
	return errores
}

/**
 * Cuerpo del `POST api/fixed-assets/{id}/dispose`: sin `price` si no es una venta.
 *
 * @param {Object} form { date, type, price, notes }
 * @returns {Object}
 */
export function armar_payload_baja(form) {
	let datos = form || {}
	let payload = {
		date: limpiar(datos.date),
		type: datos.type,
	}
	if (datos.type == 'sale') {
		payload.price = a_numero(datos.price)
	}
	let notas = limpiar(datos.notes)
	if (notas !== '') {
		payload.notes = notas
	}
	return payload
}

/**
 * Cuota mensual lineal: (origen - residual) / vida, a 2 decimales.
 *
 * @param {*} origen Valor de origen.
 * @param {*} residual Valor residual.
 * @param {*} vida Vida útil en meses.
 * @returns {Number} 0 si la vida útil no es válida.
 */
export function cuota_mensual(origen, residual, vida) {
	let meses = a_numero(vida)
	if (meses === null || meses < 1) {
		return 0
	}
	let valor_origen = a_numero(origen) || 0
	let valor_residual = a_numero(residual) || 0
	return Number(((valor_origen - valor_residual) / meses).toFixed(2))
}

/**
 * Meses que se pueden elegir en "Amortizar hasta...": del mes anterior al actual hacia atrás (nunca el actual).
 *
 * @param {String} hoy 'AAAA-MM-DD'.
 * @param {Number} cantidad Cuántos meses.
 * @returns {Array} ['AAAA-MM', ...], el más nuevo primero.
 */
export function meses_para_amortizar(hoy, cantidad) {
	let anio = Number(limpiar(hoy).substring(0, 4))
	let mes = Number(limpiar(hoy).substring(5, 7))
	let meses = []
	for (let i = 0; i < cantidad; i++) {
		mes--
		if (mes < 1) {
			mes = 12
			anio--
		}
		meses.push(anio + '-' + (mes < 10 ? '0' + mes : String(mes)))
	}
	return meses
}

/**
 * @param {Object} bien { disposed_at, disposal_type }
 * @returns {String} 'Vigente', 'Vendido' o 'Dado de baja'.
 */
export function etiqueta_estado(bien) {
	let el_bien = bien || {}
	if (limpiar(el_bien.disposed_at) === '') {
		return 'Vigente'
	}
	return el_bien.disposal_type == 'sale' ? 'Vendido' : 'Dado de baja'
}

/**
 * @param {String} periodo 'AAAA-MM'.
 * @returns {String} 'MM/AAAA'.
 */
export function etiqueta_de_periodo(periodo) {
	let partes = limpiar(periodo).split('-')
	return partes.length == 2 ? partes[1] + '/' + partes[0] : limpiar(periodo)
}
