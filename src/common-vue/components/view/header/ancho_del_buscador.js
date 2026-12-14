/**
 * Cuenta de «¿el buscador general necesita su propia fila?» del view-header (ver Index.vue).
 *
 * 🔴 Todo se mide sumando hijos y NO mirando el ancho de los contenedores que envuelven: el ancho de un
 * contenedor cambia según la disposición que decide esta misma cuenta, y el encabezado oscilaría entre una
 * fila y dos.
 */

/** Lo mínimo que tiene que medir la píldora del buscador cuando comparte línea con filtros. */
export const ANCHO_MINIMO_PILDORA = 300

/** Tope de la columna central en la fila única (el max-width de .view-header__center). */
export const ANCHO_MAXIMO_CENTRO = 520

/**
 * Decide si la píldora más los filtros, en una sola línea, entran en la columna central.
 *
 * @param {Object} medidas Anchos en px.
 * @param {number} medidas.ancho_total Ancho útil del encabezado (0 si está oculto).
 * @param {number} medidas.ancho_izquierda Ancho en una línea de la zona de acciones.
 * @param {number} medidas.ancho_derecha Ancho en una línea de la zona del módulo.
 * @param {number} medidas.separacion_columnas column-gap de la grilla.
 * @param {number[]} medidas.anchos_filtros Ancho en una línea de cada bloque de filtros (0 = no está).
 * @param {number} medidas.separacion_filtros Separación entre la píldora y cada bloque.
 * @returns {boolean|null} true = fila propia; false = una sola fila; null = no se puede medir, no cambiar.
 */
export function necesita_fila_propia(medidas) {
	if (!(medidas.ancho_total > 0)) {
		return null
	}
	/** Lo que le queda al centro: hay dos separaciones de columna aunque una zona esté vacía. */
	let disponible = medidas.ancho_total - medidas.ancho_izquierda - medidas.ancho_derecha - 2 * medidas.separacion_columnas
	disponible = Math.min(disponible, ANCHO_MAXIMO_CENTRO)

	/** Lo que pide el buscador en una línea. */
	let necesario = ANCHO_MINIMO_PILDORA
	medidas.anchos_filtros.forEach(function (ancho) {
		if (ancho > 0) {
			necesario += medidas.separacion_filtros + ancho
		}
	})

	return necesario > disponible
}

/**
 * Ancho que ocuparía un elemento si nada bajara de línea. Si envuelve (o adentro tiene uno de los grupos del
 * encabezado que envuelven), suma sus hijos más la separación; si no, es su ancho en pantalla. Los
 * elementos ocultos y los flotantes (menús desplegables, modales) no cuentan.
 *
 * @param {Element|null} elemento Elemento a medir.
 * @param {Function} estilo_de getComputedStyle (inyectable en los tests).
 * @param {boolean} [sumar_hijos] Fuerza a sumar los hijos aunque el contenedor no envuelva.
 * @returns {number} Ancho en px, sin los márgenes del propio elemento.
 */
export function ancho_en_una_linea(elemento, estilo_de, sumar_hijos) {
	if (!elemento) {
		return 0
	}
	/** Estilo calculado del contenedor. */
	let estilo = estilo_de(elemento)
	/** True si el ancho en pantalla de este elemento puede depender del lugar que le den. */
	let envuelve = sumar_hijos
		|| estilo.flexWrap === 'wrap'
		|| (!!elemento.children.length && !!elemento.querySelector('.view-header__group, .grupo-estado__content, .filtros-fijos'))

	if (!envuelve) {
		return elemento.offsetWidth
	}

	/** Separación horizontal entre hijos ('normal' en un bloque = 0). */
	let separacion = parseFloat(estilo.columnGap) || 0
	/** Suma de los hijos visibles. */
	let total = 0
	/** Cuántos hijos ocupan lugar, para contar las separaciones. */
	let visibles = 0

	Array.prototype.forEach.call(elemento.children, function (hijo) {
		let estilo_hijo = estilo_de(hijo)
		if (estilo_hijo.position === 'absolute' || estilo_hijo.position === 'fixed') {
			return
		}
		let ancho = ancho_en_una_linea(hijo, estilo_de)
		if (!ancho) {
			return
		}
		total += ancho + (parseFloat(estilo_hijo.marginLeft) || 0) + (parseFloat(estilo_hijo.marginRight) || 0)
		visibles++
	})

	return visibles ? total + separacion * (visibles - 1) : 0
}
