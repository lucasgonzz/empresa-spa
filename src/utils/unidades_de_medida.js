/**
 * Familias de las unidades de medida (misión unidades-medida-familias): lógica pura, sin Vue ni red.
 *
 * Las familias son fijas porque de ellas dependen las conversiones (fórmulas, precio por kilo o por
 * litro). La API manda `family` en cada unidad; si no la manda (API todavía sin actualizar) se deduce
 * de la magnitud o del nombre, así el select agrupa igual.
 */
import { magnitud_de_unidad_medida } from '@/utils/formulas_produccion'
import { separadores_es_desde_dato } from '@/common-vue/helpers/formato_numero'

/**
 * Las familias en el orden en que se muestran. `referencia` y `referencia_singular` son la unidad
 * contra la que se expresa la equivalencia; "Otras" no tiene conversión.
 */
export const FAMILIAS = [
	{ key: 'unit', nombre: 'Unidades', referencia: 'unidades', referencia_singular: 'unidad', ejemplo: '1 Caja = 24 unidades' },
	{ key: 'mass', nombre: 'Peso', referencia: 'kilos', referencia_singular: 'kilo', ejemplo: '1 Tonelada = 1.000 kilos' },
	{ key: 'volume', nombre: 'Volumen', referencia: 'litros', referencia_singular: 'litro', ejemplo: '1 Bidón = 5 litros' },
	{ key: 'length', nombre: 'Longitud', referencia: 'metros', referencia_singular: 'metro', ejemplo: '1 Bobina = 100 metros' },
	{ key: 'other', nombre: 'Otras', referencia: null, referencia_singular: null, ejemplo: null },
]

/**
 * Busca una familia por su clave.
 *
 * @param {String} key Clave de la familia ('unit', 'mass', 'volume', 'length' u 'other').
 * @returns {Object|null} Fila de FAMILIAS, o null si la clave no existe.
 */
function familia_por_clave(key) {
	let encontrada = FAMILIAS.filter(function(familia) {
		return familia.key === key
	})
	return encontrada.length ? encontrada[0] : null
}

/**
 * Familia a la que pertenece una unidad.
 *
 * @param {Object|null} unidad Fila de `unidad_medidas` ({ name, magnitude, family }).
 * @returns {String} Clave de FAMILIAS; 'other' si no se puede determinar.
 */
export function familia_de_unidad(unidad) {
	if (unidad && familia_por_clave(unidad.family)) {
		return unidad.family
	}
	let magnitud = magnitud_de_unidad_medida(unidad)
	return familia_por_clave(magnitud) ? magnitud : 'other'
}

/**
 * Tamaño de una unidad para ordenar dentro de su familia. Sin factor cargado va al final.
 *
 * @param {Object} unidad
 * @returns {Number}
 */
function tamano(unidad) {
	let factor = parseFloat(unidad.base_factor)
	return isNaN(factor) ? Number.MAX_VALUE : factor
}

/**
 * Convierte las opciones planas de un select en opciones agrupadas por familia, con el formato que
 * bootstrap-vue dibuja como <optgroup>.
 *
 * @param {Array} opciones [{ value, text }] como las arma getOptions.
 * @param {Array} unidades Filas de `unidad_medidas` del store.
 * @returns {Array} Primero las opciones sin unidad (el "Seleccione …") y después
 *                  { label, options } por cada familia que tenga unidades.
 */
export function agrupar_opciones_por_familia(opciones, unidades) {
	/* Unidad de cada id, para saber a qué familia va cada opción. */
	let unidad_por_id = {}
	let filas = unidades || []
	filas.forEach(function(unidad) {
		unidad_por_id[unidad.id] = unidad
	})

	let sueltas = []
	let por_familia = {}
	opciones.forEach(function(opcion) {
		let unidad = unidad_por_id[opcion.value]
		if (!unidad) {
			sueltas.push(opcion)
			return
		}
		let key = familia_de_unidad(unidad)
		if (!por_familia[key]) {
			por_familia[key] = []
		}
		por_familia[key].push({ opcion: opcion, unidad: unidad })
	})

	let grupos = []
	FAMILIAS.forEach(function(familia) {
		let items = por_familia[familia.key]
		if (!items) {
			return
		}
		items.sort(function(a, b) {
			let diferencia = tamano(a.unidad) - tamano(b.unidad)
			if (diferencia !== 0) {
				return diferencia
			}
			return String(a.unidad.name).localeCompare(String(b.unidad.name))
		})
		let opciones_del_grupo = []
		items.forEach(function(item) {
			opciones_del_grupo.push(item.opcion)
		})
		grupos.push({ label: familia.nombre, options: opciones_del_grupo })
	})

	return sueltas.concat(grupos)
}

/**
 * Número con separadores argentinos, hasta 9 decimales y sin ceros de relleno.
 *
 * @param {Number} numero
 * @returns {String}
 */
function numero_es(numero) {
	/* toFixed evita la notación exponencial (1e-7) de los números muy chicos. */
	let texto = numero.toFixed(9).replace(/\.?0+$/, '')
	return separadores_es_desde_dato(texto)
}

/**
 * Cuenta en vivo que va debajo del campo "Equivalencia" del formulario.
 *
 * @param {Object|null} unidad Lo que se está cargando ({ name, family, equivalence }).
 * @returns {String} "1 Bolsa = 25 kilos", el pedido de cargar el número, o '' si no lleva.
 */
export function nota_de_equivalencia(unidad) {
	if (!unidad) {
		return ''
	}
	let familia = familia_por_clave(unidad.family)
	if (!familia || !familia.referencia) {
		return ''
	}

	/* Se acepta coma decimal porque es lo que la persona tipea. */
	let equivalencia = Number(String(unidad.equivalence || '').replace(',', '.'))
	if (!(equivalencia > 0)) {
		let pregunta = familia.key === 'unit' ? 'cuántas' : 'cuántos'
		return 'Cargá a ' + pregunta + ' ' + familia.referencia + ' equivale. Ejemplo: ' + familia.ejemplo + '.'
	}

	let nombre = String(unidad.name || '').trim() || 'unidad nueva'
	let referencia = equivalencia === 1 ? familia.referencia_singular : familia.referencia
	return '1 ' + nombre + ' = ' + numero_es(equivalencia) + ' ' + referencia
}
