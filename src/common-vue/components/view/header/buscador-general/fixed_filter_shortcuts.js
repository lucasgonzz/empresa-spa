/**
 * Indica si el atajo es un único símbolo o signo de puntuación Unicode.
 *
 * @param {String} shortcut Símbolo ingresado o guardado en la preferencia.
 * @returns {Boolean}
 */
export function is_fixed_filter_shortcut(shortcut) {
	return typeof shortcut === 'string' && Array.from(shortcut).length === 1 && /[\p{P}\p{S}]/u.test(shortcut)
}

/**
 * Detecta tokens que podrían ser atajos antes de conocer las preferencias.
 *
 * @param {String} query Texto ingresado.
 * @returns {Boolean} Hay un símbolo al comienzo de una palabra con valor.
 */
export function has_potential_fixed_filter_shortcut(query) {
	return /(?:^|\s)[\p{P}\p{S}]\S/u.test(query)
}

/**
 * Separa los atajos del texto sin modificar el valor editable del buscador.
 *
 * @param {String} query Texto ingresado.
 * @param {Array} fixed_filters Filtros fijos activos con su configuración.
 * @returns {Object} Texto libre y atajos reconocidos, en el orden ingresado.
 */
export function parse_fixed_filter_shortcuts(query, fixed_filters) {
	// Busca por símbolo entre los filtros activos, incluso si su control está en neutro.
	const filters_by_shortcut = new Map()
	fixed_filters.forEach(function (filter) {
		if (is_fixed_filter_shortcut(filter.shortcut)) {
			filters_by_shortcut.set(filter.shortcut, filter)
		}
	})

	// Cada reconocimiento sirve para mostrar una etiqueta y construir un filtro adicional.
	const shortcuts = []
	// Quita el token y su separador posterior. Conserva el resto del texto tal como se ingresó.
	const text = filters_by_shortcut.size ? query.replace(/(\S+)\s*/gu, function (part, token) {
		// El símbolo puede ocupar más de una unidad UTF-16.
		const symbol = String.fromCodePoint(token.codePointAt(0))
		const value = token.slice(symbol.length)
		const filter = filters_by_shortcut.get(symbol)
		if (!filter || !value) {
			return part
		}
		shortcuts.push({
			label: filter.text,
			entry: {
				key: filter.key,
				operator: filter.filter_kind === 'relation' ? 'relation_contains' : 'contains',
				value: value,
			},
		})
		return ''
	}) : query

	return { text: shortcuts.length ? text.trim() : query, shortcuts: shortcuts }
}
