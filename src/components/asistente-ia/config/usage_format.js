/**
 * Formateo puro del detalle de consumo del plan (misión config-asistente-consumo-plan).
 *
 * Son funciones sin estado ni dependencias, para que las usen las secciones de uso del modal de
 * configuración del asistente y se puedan probar solas en node. Todo sale en castellano rioplatense:
 * coma decimal, punto de miles y el símbolo «US$».
 */

// Nombres de los meses en castellano, índice 0 = enero.
const NOMBRES_DE_MESES = [
	'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
	'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

// Texto de los estados de un pedido de imagen (los valores son los de `ia_imagen_pedidos.estado`).
const ESTADOS_DE_IMAGEN = {
	pendiente: 'En proceso',
	lista: 'Lista',
	fallida: 'No se pudo generar',
	no_disponible: 'No disponible',
}

/**
 * Agrupa de a tres los dígitos de un entero con punto de miles.
 *
 * @param {string} digitos Sólo dígitos, sin signo.
 * @returns {string}
 */
function agrupar_miles(digitos) {
	return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/**
 * Un monto en dólares para mostrarle al dueño.
 *
 * null o no numérico -> «—»; 0 -> «US$ 0,00»; entre 0 y un centavo -> «menos de US$ 0,01»;
 * el resto con dos decimales, coma decimal y punto de miles («US$ 1.234,56»).
 *
 * @param {number|string|null} valor Monto en dólares.
 * @returns {string}
 */
export function formato_usd(valor) {
	if (valor === null || valor === undefined || valor === '' || isNaN(Number(valor))) {
		return '—'
	}
	const numero = Number(valor)
	if (numero > 0 && numero < 0.01) {
		return 'menos de US$ 0,01'
	}
	const partes = Math.abs(numero).toFixed(2).split('.')
	return (numero < 0 ? '-' : '') + 'US$ ' + agrupar_miles(partes[0]) + ',' + partes[1]
}

/**
 * Una cantidad de tokens con punto de miles («1.234.567»). null -> «—».
 *
 * @param {number|string|null} valor Cantidad de tokens.
 * @returns {string}
 */
export function formato_tokens(valor) {
	if (valor === null || valor === undefined || valor === '' || isNaN(Number(valor))) {
		return '—'
	}
	return agrupar_miles(String(Math.round(Math.abs(Number(valor)))))
}

/**
 * El nombre en castellano de un período «AAAA-MM» («2026-11» -> «noviembre de 2026»).
 * Si el texto no se entiende devuelve lo que llegó.
 *
 * @param {string} periodo Período con formato AAAA-MM.
 * @returns {string}
 */
export function nombre_del_periodo(periodo) {
	const coincidencia = /^(\d{4})-(\d{2})$/.exec(String(periodo || ''))
	if (!coincidencia || Number(coincidencia[2]) < 1 || Number(coincidencia[2]) > 12) {
		return periodo ? String(periodo) : ''
	}
	return NOMBRES_DE_MESES[Number(coincidencia[2]) - 1] + ' de ' + coincidencia[1]
}

/**
 * El ancho CSS de una barra de progreso: un porcentaje 0..100 -> «N%». null o inválido -> «0%».
 *
 * @param {number|null} porcentaje Porcentaje.
 * @returns {string}
 */
export function ancho_de_barra(porcentaje) {
	const numero = Number(porcentaje)
	if (porcentaje === null || porcentaje === undefined || isNaN(numero)) {
		return '0%'
	}
	return Math.max(0, Math.min(100, Math.round(numero))) + '%'
}

/**
 * El texto en castellano del estado de un pedido de imagen. Un estado desconocido se muestra tal cual.
 *
 * @param {string} estado Valor de `ia_imagen_pedidos.estado`.
 * @returns {string}
 */
export function estado_de_imagen(estado) {
	return ESTADOS_DE_IMAGEN[estado] || (estado ? String(estado) : '—')
}

/**
 * Completa con cero a la izquierda un número de uno o dos dígitos.
 *
 * @param {number} numero
 * @returns {string}
 */
function dos_digitos(numero) {
	return (numero < 10 ? '0' : '') + numero
}

/**
 * La fecha de un renglón del detalle como «15/12/2026 09:30».
 *
 * Si el API manda la fecha SIN zona («2026-12-15 09:30:00», hora local del negocio) se arma a mano del
 * texto. Si trae zona («...Z» o «...-03:00») se pasa a la hora del navegador con Date. Si no se entiende
 * devuelve lo que llegó.
 *
 * @param {string|null} valor Fecha del API.
 * @returns {string}
 */
export function fecha_con_hora(valor) {
	const texto = String(valor || '')
	if (/(Z|[+-]\d{2}:?\d{2})$/.test(texto) && /T/.test(texto)) {
		const fecha = new Date(texto)
		if (!isNaN(fecha.getTime())) {
			return dos_digitos(fecha.getDate()) + '/' + dos_digitos(fecha.getMonth() + 1) + '/' + fecha.getFullYear() + ' ' + dos_digitos(fecha.getHours()) + ':' + dos_digitos(fecha.getMinutes())
		}
	}
	const coincidencia = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(texto)
	if (!coincidencia) {
		return texto
	}
	return coincidencia[3] + '/' + coincidencia[2] + '/' + coincidencia[1] + ' ' + coincidencia[4] + ':' + coincidencia[5]
}
