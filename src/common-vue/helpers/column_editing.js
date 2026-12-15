/**
 * Lógica pura de la edición de columnas directamente sobre la tabla.
 *
 * Todas las funciones devuelven datos nuevos y NO mutan lo que reciben. No importa nada (ni Vue ni
 * Vuex): así se puede probar en node y la comparten el listado (display/table/Index.vue) y el
 * buscador (display/TableComponent.vue).
 *
 * Forma de las filas (la misma de `Modal.config_rows` y `search_config_rows`):
 *  - fila propia:  { key, label, visible, order, width, wrap_content, locked? }
 *  - bloque de relación: { key: 'rel:<relacion>', is_relation_group: true, relation, label, order,
 *                          children: [{ key: '<relacion>.<prop>', label, visible, width, wrap_content,
 *                                       relation_prop_key, ... }] }
 */

/** Ancho mínimo de una columna en px (lo mismo que valida la API). */
export const MIN_COLUMN_WIDTH_PX = 40

/** Ancho máximo de una columna en px (lo mismo que valida la API). */
export const MAX_COLUMN_WIDTH_PX = 1200

/** Escalón del ancho al redimensionar, en px. */
export const COLUMN_WIDTH_STEP_PX = 10

/** Movimiento mínimo del puntero (px) para que un clic se convierta en arrastre. */
export const DRAG_START_THRESHOLD_PX = 4

/** Ancho de la zona de los laterales donde la tabla scrollea sola, en px. */
export const EDGE_SCROLL_MARGIN_PX = 70

/** Velocidad máxima del auto-scroll (px por cuadro), igual a la de `scroll_margenes`. */
export const EDGE_SCROLL_MAX_SPEED = 20

/** Nombre visible de la columna de acciones de la derecha. */
export const RIGHT_OPTIONS_LABEL = 'Acciones (derecha)'

/** Key de la columna de acciones de la izquierda. */
export const LEFT_OPTIONS_KEY = 'table_left_options'

/** Key de la columna de acciones de la derecha. */
export const RIGHT_OPTIONS_KEY = 'table_right_options'

/**
 * Clave que identifica a una tabla editable: el modelo más el ámbito de la preferencia.
 *
 * @param {string} model_name Nombre del modelo ('sale').
 * @param {string|null} preference_scope Ámbito ('por_entregar') o vacío.
 * @returns {string} 'sale|por_entregar' o 'sale|'.
 */
export function table_key(model_name, preference_scope) {
	return String(model_name || '') + '|' + (preference_scope || '')
}

/**
 * Lleva un ancho al múltiplo de 10 más cercano (x.5 redondea hacia arriba), acotado a 40..1200.
 *
 * @param {number|string|null} raw Ancho crudo en px.
 * @returns {number} Ancho válido; un valor no numérico da el mínimo.
 */
export function snap_width(raw) {
	let number = Number(raw)
	if (raw === null || raw === '' || isNaN(number)) {
		return MIN_COLUMN_WIDTH_PX
	}
	let snapped = Math.round(number / COLUMN_WIDTH_STEP_PX) * COLUMN_WIDTH_STEP_PX
	if (snapped < MIN_COLUMN_WIDTH_PX) {
		return MIN_COLUMN_WIDTH_PX
	}
	if (snapped > MAX_COLUMN_WIDTH_PX) {
		return MAX_COLUMN_WIDTH_PX
	}
	return snapped
}

/**
 * Ancho de una columna mientras se tira de su borde.
 *
 * @param {number} start_width Ancho al empezar el gesto.
 * @param {number} pointer_dx Cuánto se movió el puntero en horizontal desde que empezó.
 * @param {number} scroll_dx Cuánto scrolleó el contenedor en horizontal desde que empezó.
 * @returns {number} Ancho escalonado y acotado.
 */
export function width_while_dragging(start_width, pointer_dx, scroll_dx) {
	return snap_width(Number(start_width) + Number(pointer_dx) + Number(scroll_dx))
}

/**
 * Indica si la key es una de las dos columnas de acciones.
 *
 * @param {string} key Key de la columna.
 * @returns {boolean}
 */
export function is_options_column_key(key) {
	return key === LEFT_OPTIONS_KEY || key === RIGHT_OPTIONS_KEY
}

/**
 * Copia profunda de las filas (sólo datos planos).
 *
 * @param {Array} rows Filas.
 * @returns {Array} Copia independiente.
 */
function clone_rows(rows) {
	return (rows || []).map(function (row) {
		let copy = Object.assign({}, row)
		if (Array.isArray(row.children)) {
			copy.children = row.children.map(function (child) {
				return Object.assign({}, child)
			})
		}
		return copy
	})
}

/**
 * Busca una fila por key, propia o hija de un bloque.
 *
 * @param {Array} rows Filas.
 * @param {string} key Key buscada.
 * @returns {{row: Object, parent: Object|null}|null} La fila y su bloque (null si es propia).
 */
function find_row(rows, key) {
	let found = null
	;(rows || []).forEach(function (row) {
		if (found) {
			return
		}
		if (row.key === key) {
			found = { row: row, parent: null }
			return
		}
		if (Array.isArray(row.children)) {
			row.children.forEach(function (child) {
				if (!found && child.key === key) {
					found = { row: child, parent: row }
				}
			})
		}
	})
	return found
}

/**
 * Asigna `order` 0..n-1 siguiendo el orden del arreglo.
 *
 * @param {Array} rows Filas (se modifican; usar sólo sobre copias).
 * @returns {Array} Las mismas filas.
 */
function reindex_rows(rows) {
	rows.forEach(function (row, index) {
		row.order = index
	})
	return rows
}

/**
 * Indica si una columna se puede sacar de la tabla.
 *
 * @param {Array} rows Filas.
 * @param {string} key Key de la columna.
 * @returns {boolean} false para las acciones, las filas bloqueadas y las keys que no existen.
 */
export function can_remove_column(rows, key) {
	if (is_options_column_key(key)) {
		return false
	}
	let found = find_row(rows, key)
	if (!found) {
		return false
	}
	return !found.row.locked
}

/**
 * Keys de las columnas visibles en el orden en que se ven: las propias visibles y las hijas visibles de
 * cada bloque, en el orden del arreglo.
 *
 * @param {Array} rows Filas.
 * @returns {string[]}
 */
export function visible_column_keys(rows) {
	let keys = []
	;(rows || []).forEach(function (row) {
		if (row.is_relation_group) {
			;(row.children || []).forEach(function (child) {
				if (child.visible) {
					keys.push(child.key)
				}
			})
			return
		}
		if (row.visible) {
			keys.push(row.key)
		}
	})
	return keys
}

/**
 * Bloque al que pertenece una columna.
 *
 * @param {Array} rows Filas.
 * @param {string} key Key de la columna.
 * @returns {string|null} 'rel:<relacion>' si es hija, su propia key si es propia, null si no existe.
 */
export function column_block_key(rows, key) {
	let found = find_row(rows, key)
	if (!found) {
		return null
	}
	return found.parent ? found.parent.key : found.row.key
}

/**
 * Normaliza un texto para buscar: sin mayúsculas ni tildes.
 *
 * @param {string} text Texto.
 * @returns {string}
 */
function normalize_text(text) {
	return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Columnas que no están en la tabla y que se pueden agregar (las de la lista lateral).
 *
 * @param {Array} rows Filas.
 * @param {string} filter_text Texto del buscador de la lista (sin mayúsculas ni tildes).
 * @returns {{key: string, label: string, group_label: string|null}[]}
 */
export function available_columns(rows, filter_text) {
	let needle = normalize_text(filter_text).trim()
	let list = []

	/**
	 * Suma un ítem si pasa el filtro.
	 *
	 * @param {Object} row Fila propia o hija.
	 * @param {string|null} group_label Etiqueta del bloque (null si es propia).
	 */
	function push_if_matches(row, group_label) {
		if (needle !== '') {
			let haystack = normalize_text(row.label) + ' ' + normalize_text(group_label)
			if (haystack.indexOf(needle) === -1) {
				return
			}
		}
		list.push({ key: row.key, label: row.label, group_label: group_label })
	}

	;(rows || []).forEach(function (row) {
		if (row.is_relation_group) {
			;(row.children || []).forEach(function (child) {
				if (!child.visible && can_remove_column(rows, child.key)) {
					push_if_matches(child, row.label)
				}
			})
			return
		}
		if (!row.visible && can_remove_column(rows, row.key)) {
			push_if_matches(row, null)
		}
	})
	return list
}

/**
 * Columnas que no están en la tabla, organizadas en tarjetas por grupo (la lista lateral).
 *
 * Mismos ítems que `available_columns` (con su misma forma {key, label, group_label}: es lo que recibe el
 * arrastre), pero agrupados:
 *  - Las propias van en una tarjeta por `property_group` (el grupo de la ficha; id 'group:<grupo>'). Las que no
 *    traen grupo (modelos sin grupos, filas armadas por otro camino) van juntas en una tarjeta sin título.
 *  - Las hijas de un bloque de relación van en la tarjeta del bloque (id = key del bloque, título = su etiqueta).
 *
 * Orden de las tarjetas: la sin título, después las propias por `property_group_order` (a igual orden, por primera
 * aparición) y al final los bloques de relación en el orden de las filas. Los ítems siguen el orden de las filas.
 * Las tarjetas vacías no se devuelven.
 *
 * El filtro (sin mayúsculas ni tildes) deja pasar un ítem si el texto está en su etiqueta o en el título de su
 * tarjeta: buscar el nombre de un grupo trae el grupo entero.
 *
 * @param {Array} rows Filas.
 * @param {string} filter_text Texto del buscador de la lista.
 * @returns {{id: string, label: string|null, items: {key: string, label: string, group_label: string|null}[]}[]}
 */
export function available_column_groups(rows, filter_text) {
	let needle = normalize_text(filter_text).trim()
	// Tarjetas de propiedades propias y de bloques, por separado (los bloques van siempre al final).
	let own_cards = []
	let own_cards_by_id = {}
	let block_cards = []

	/**
	 * Si el ítem pasa el filtro (etiqueta del ítem o título de su tarjeta).
	 *
	 * @param {Object} row Fila propia o hija.
	 * @param {string|null} card_label Título de la tarjeta.
	 * @returns {boolean}
	 */
	function matches(row, card_label) {
		if (needle === '') {
			return true
		}
		let haystack = normalize_text(row.label) + ' ' + normalize_text(card_label)
		return haystack.indexOf(needle) !== -1
	}

	;(rows || []).forEach(function (row, row_index) {
		if (row.is_relation_group) {
			let items = []
			;(row.children || []).forEach(function (child) {
				if (!child.visible && can_remove_column(rows, child.key) && matches(child, row.label)) {
					items.push({ key: child.key, label: child.label, group_label: row.label })
				}
			})
			if (items.length) {
				block_cards.push({ id: row.key, label: row.label, items: items })
			}
			return
		}
		if (row.visible || !can_remove_column(rows, row.key)) {
			return
		}
		let group_label = row.property_group || null
		if (!matches(row, group_label)) {
			return
		}
		let card_id = 'group:' + (group_label || '')
		if (!own_cards_by_id[card_id]) {
			// Sin grupo o sin orden: va primero (la tarjeta sin título) o al final de las propias.
			let order = typeof row.property_group_order == 'number' ? row.property_group_order : Infinity
			own_cards_by_id[card_id] = { id: card_id, label: group_label, items: [], order: order, appearance: row_index }
			own_cards.push(own_cards_by_id[card_id])
		}
		own_cards_by_id[card_id].items.push({ key: row.key, label: row.label, group_label: null })
	})

	own_cards.sort(function (a, b) {
		// La tarjeta sin título primero.
		if ((a.label === null) !== (b.label === null)) {
			return a.label === null ? -1 : 1
		}
		if (a.order !== b.order) {
			return a.order < b.order ? -1 : 1
		}
		return a.appearance - b.appearance
	})

	let cards = []
	own_cards.forEach(function (card) {
		cards.push({ id: card.id, label: card.label, items: card.items })
	})
	return cards.concat(block_cards)
}

/**
 * Qué cartel de "sacar de la tabla" corresponde mostrar en la lista lateral según el arrastre en curso.
 *
 * Se muestra desde que el gesto pasa el umbral de movimiento (no sólo cuando el puntero llega a la lista), pero
 * sólo al arrastrar una columna de la tabla: agregar una propiedad desde la lista no lo muestra.
 *
 * @param {Object|null} drag_state Estado del arrastre ({active, from_list, can_remove, accepting, rejecting}).
 * @returns {'none'|'remove'|'remove_over'|'blocked'|'blocked_over'} 'remove' (se puede sacar, tenue),
 *          'remove_over' (se puede sacar y el puntero está sobre la lista), 'blocked' y 'blocked_over' (no se puede).
 */
export function column_removal_hint(drag_state) {
	if (!drag_state || !drag_state.active) {
		return 'none'
	}
	if (drag_state.from_list === true) {
		return 'none'
	}
	if (drag_state.from_list === false) {
		if (drag_state.can_remove) {
			return drag_state.accepting ? 'remove_over' : 'remove'
		}
		return drag_state.rejecting ? 'blocked_over' : 'blocked'
	}
	// Estado de otra forma (sin from_list): sólo se sabe lo que dicen accepting y rejecting.
	if (drag_state.accepting) {
		return 'remove_over'
	}
	if (drag_state.rejecting) {
		return 'blocked_over'
	}
	return 'none'
}

/**
 * Posición de inserción según la coordenada horizontal del puntero.
 *
 * @param {{left: number, right: number}[]} rects Rectángulos de las columnas visibles, en orden.
 * @param {number} x Coordenada horizontal del puntero.
 * @returns {number} 0..n: el índice de la primera columna cuya mitad queda a la derecha del puntero.
 */
export function insertion_index_from_pointer(rects, x) {
	for (let i = 0; i < rects.length; i++) {
		if (x < (rects[i].left + rects[i].right) / 2) {
			return i
		}
	}
	return rects.length
}

/**
 * Corrige la posición de inserción para que no caiga adentro de un bloque de relación ajeno.
 *
 * @param {string[]} screen_keys Keys visibles en orden de pantalla.
 * @param {number} index Posición de inserción (antes de screen_keys[index]).
 * @param {Array} rows Filas.
 * @param {string} dragged_key Key de la columna arrastrada.
 * @returns {number} La misma posición, o el inicio/fin del bloque más cercano (empate: inicio).
 */
export function snap_insertion_index(screen_keys, index, rows, dragged_key) {
	if (index <= 0 || index >= screen_keys.length) {
		return index
	}
	let before_block = column_block_key(rows, screen_keys[index - 1])
	let after_block = column_block_key(rows, screen_keys[index])
	let is_relation_block = typeof before_block === 'string' && before_block.indexOf('rel:') === 0
	if (!is_relation_block || before_block !== after_block) {
		return index
	}
	// Dentro del propio bloque se puede reordenar libremente.
	if (before_block === column_block_key(rows, dragged_key)) {
		return index
	}
	let start = index
	while (start > 0 && column_block_key(rows, screen_keys[start - 1]) === before_block) {
		start--
	}
	let end = index
	while (end < screen_keys.length && column_block_key(rows, screen_keys[end]) === before_block) {
		end++
	}
	return (index - start) <= (end - index) ? start : end
}

/**
 * Posición en el arreglo de la unidad (fila propia o bloque) que contiene la key.
 *
 * @param {Array} rows Filas.
 * @param {string} key Key de una fila propia o de una hija.
 * @returns {number} Índice, o -1 si no existe.
 */
function unit_index(rows, key) {
	let found_index = -1
	rows.forEach(function (row, index) {
		if (found_index !== -1) {
			return
		}
		if (row.key === key) {
			found_index = index
			return
		}
		if (Array.isArray(row.children) && row.children.some(function (child) { return child.key === key })) {
			found_index = index
		}
	})
	return found_index
}

/**
 * Mueve la unidad (fila propia o bloque entero si key es una hija) justo antes de la unidad que contiene
 * before_key. Trabaja sobre una copia ya clonada.
 *
 * @param {Array} copy Filas clonadas (se modifican).
 * @param {string} key Key de la columna.
 * @param {string|null} before_key Key de la columna que queda a la derecha; null = al final; una key que no
 *        existe en las filas = al principio, salvo la de acciones de la derecha (al final).
 * @returns {Array} Las filas reordenadas y reindexadas.
 */
function move_unit_in_copy(copy, key, before_key) {
	let from_index = unit_index(copy, key)
	if (from_index === -1) {
		return reindex_rows(copy)
	}
	let unit = copy[from_index]
	let target_index = before_key === null || typeof before_key === 'undefined' ? -1 : unit_index(copy, before_key)
	// Un before_key que no está en las filas es un th de acciones que se dibuja igual aunque el modelo no tenga
	// esa fila: el de la izquierda (table_left_options) está pegado al borde izquierdo => "antes de la primera
	// fila"; el de la derecha (table_right_options) está pegado al borde derecho => "al final". Así el
	// resultado coincide con la línea de inserción que se dibuja en pantalla.
	if (target_index === -1 && before_key !== null && typeof before_key !== 'undefined' && before_key !== RIGHT_OPTIONS_KEY) {
		target_index = 0
	}
	// Soltar antes de la propia unidad (o de una hermana del mismo bloque) no cambia nada.
	if (target_index === from_index) {
		return reindex_rows(copy)
	}
	copy.splice(from_index, 1)
	let insert_at = copy.length
	if (target_index !== -1) {
		insert_at = target_index > from_index ? target_index - 1 : target_index
	}
	copy.splice(insert_at, 0, unit)
	return reindex_rows(copy)
}

/**
 * Mueve una columna (o el bloque entero si es hija de una relación) antes de otra.
 *
 * @param {Array} rows Filas.
 * @param {string} key Columna a mover.
 * @param {string|null} before_key Columna que queda a su derecha; null = al final.
 * @returns {Array} Filas nuevas con `order` 0..n-1.
 */
export function move_column(rows, key, before_key) {
	return move_unit_in_copy(clone_rows(rows), key, before_key)
}

/**
 * Agrega a la tabla una columna que no se veía (la visibiliza y la ubica).
 *
 * Si es hija de un bloque que ya tiene hijas visibles, el bloque no se mueve (la hija se suma en el orden
 * del modelo relacionado); si no, se mueve la unidad como en `move_column`.
 *
 * @param {Array} rows Filas.
 * @param {string} key Columna a agregar.
 * @param {string|null} before_key Columna que queda a su derecha; null = al final.
 * @returns {Array} Filas nuevas.
 */
export function add_column(rows, key, before_key) {
	let copy = clone_rows(rows)
	let found = find_row(copy, key)
	if (!found) {
		return copy
	}
	let block_already_visible = false
	if (found.parent) {
		block_already_visible = found.parent.children.some(function (child) {
			return child.visible && child.key !== key
		})
	}
	found.row.visible = true
	if (block_already_visible) {
		return reindex_rows(copy)
	}
	return move_unit_in_copy(copy, key, before_key)
}

/**
 * Saca una columna de la tabla (visible = false), sólo esa hija si es de un bloque.
 *
 * @param {Array} rows Filas.
 * @param {string} key Columna a sacar.
 * @returns {{ok: boolean, rows: Array, reason?: string}} `reason`: 'fixed' (acciones o bloqueada) o 'not_found'.
 */
export function remove_column(rows, key) {
	let found = find_row(rows, key)
	if (!found) {
		return { ok: false, reason: 'not_found', rows: rows }
	}
	if (!can_remove_column(rows, key)) {
		return { ok: false, reason: 'fixed', rows: rows }
	}
	let copy = clone_rows(rows)
	find_row(copy, key).row.visible = false
	return { ok: true, rows: copy }
}

/**
 * Cambia el ancho de una sola columna (propia o hija), escalonado y acotado.
 *
 * @param {Array} rows Filas.
 * @param {string} key Columna.
 * @param {number} width Ancho en px.
 * @returns {Array} Filas nuevas.
 */
export function set_column_width(rows, key, width) {
	let copy = clone_rows(rows)
	let found = find_row(copy, key)
	if (found) {
		found.row.width = snap_width(width)
	}
	return copy
}

/**
 * Cambia el salto de línea de una sola columna (propia o hija).
 *
 * @param {Array} rows Filas.
 * @param {string} key Columna.
 * @param {boolean} wrap_content true = las celdas pasan a varias líneas.
 * @returns {Array} Filas nuevas.
 */
export function set_column_wrap(rows, key, wrap_content) {
	let copy = clone_rows(rows)
	let found = find_row(copy, key)
	if (found) {
		found.row.wrap_content = !!wrap_content
	}
	return copy
}

/**
 * Asegura que exista la fila de las acciones de la derecha (al final, visible, bloqueada y automática).
 *
 * @param {Array} rows Filas.
 * @returns {Array} Filas nuevas; idempotente.
 */
export function ensure_right_options_row(rows) {
	let copy = clone_rows(rows)
	if (find_row(copy, RIGHT_OPTIONS_KEY)) {
		return copy
	}
	let max_order = -1
	copy.forEach(function (row) {
		if (Number(row.order) > max_order) {
			max_order = Number(row.order)
		}
	})
	copy.push({
		key: RIGHT_OPTIONS_KEY,
		label: RIGHT_OPTIONS_LABEL,
		visible: true,
		order: max_order + 1,
		width: null,
		wrap_content: false,
		locked: true,
	})
	return copy
}

/**
 * Filas planas para el PUT de table-column-preference.
 *
 * Un bloque no se guarda: se reemplaza por sus hijas, todas con el `order` del bloque. Nada de la
 * interfaz (label, expanded, locked) viaja.
 *
 * @param {Array} config_rows Filas de la interfaz.
 * @returns {{key: string, visible: boolean, order: number, width: number|null, wrap_content: boolean}[]}
 */
export function flatten_rows_for_save(config_rows) {
	let flat = []
	let order = 0

	;(config_rows || []).forEach(function (row) {
		if (!row || typeof row.key === 'undefined' || row.key === null || row.key === '') {
			return
		}

		if (row.is_relation_group) {
			;(row.children || []).forEach(function (child) {
				flat.push({
					key: child.key,
					visible: !!child.visible,
					order: order,
					width: child.width ? Number(child.width) : null,
					wrap_content: !!child.wrap_content,
				})
			})
			order++
			return
		}

		flat.push({
			key: row.key,
			visible: !!row.visible,
			order: order,
			width: row.width ? Number(row.width) : null,
			wrap_content: !!row.wrap_content,
		})
		order++
	})

	return flat
}

/**
 * Keys (propias e hijas) visibles antes y que ya no lo están después.
 *
 * @param {Array} initial_rows Filas al entrar en edición.
 * @param {Array} final_rows Filas al salir.
 * @returns {string[]}
 */
export function removed_visible_keys(initial_rows, final_rows) {
	let after = visible_column_keys(final_rows)
	return visible_column_keys(initial_rows).filter(function (key) {
		return after.indexOf(key) === -1
	})
}

/**
 * Si al guardar hay que limpiar los filtros y recargar el listado: sólo cuando se sacó una columna.
 *
 * @param {Array} initial_rows Filas al entrar en edición.
 * @param {Array} final_rows Filas al salir.
 * @returns {boolean}
 */
export function should_clear_filters(initial_rows, final_rows) {
	return removed_visible_keys(initial_rows, final_rows).length > 0
}

/**
 * Si las filas cambiaron respecto de las iniciales (compara lo que se guardaría).
 *
 * @param {Array} initial_rows Filas al entrar en edición.
 * @param {Array} final_rows Filas al salir.
 * @returns {boolean}
 */
export function rows_changed(initial_rows, final_rows) {
	return JSON.stringify(flatten_rows_for_save(initial_rows)) !== JSON.stringify(flatten_rows_for_save(final_rows))
}

/**
 * Velocidad del auto-scroll horizontal según dónde está el puntero. Es la misma cuenta de
 * `scroll_margenes` de display/table/Index.vue (handleMouseMove).
 *
 * @param {number} x Coordenada horizontal del puntero.
 * @param {number} left Borde izquierdo del contenedor.
 * @param {number} right Borde derecho del contenedor.
 * @param {number} scrollbar_width Ancho de la barra vertical (0 si no hay).
 * @returns {number} Velocidad en px por cuadro; negativa hacia la izquierda, 0 en el centro y sobre la barra.
 */
export function edge_scroll_speed(x, left, right, scrollbar_width) {
	let margin = EDGE_SCROLL_MARGIN_PX
	let bar = Number(scrollbar_width) || 0
	// Sobre la barra vertical no se scrollea (para poder usarla).
	if (bar > 0 && x > right - bar) {
		return 0
	}
	if (x < left + margin) {
		let proximity = (margin - (x - left)) / margin
		proximity = Math.min(1, Math.max(0, proximity))
		return -EDGE_SCROLL_MAX_SPEED * proximity
	}
	if (x > right - margin) {
		let usable = margin - bar
		if (usable <= 0) {
			usable = margin
		}
		let proximity = (margin - (right - x)) / usable
		proximity = Math.min(1, Math.max(0, proximity))
		return EDGE_SCROLL_MAX_SPEED * proximity
	}
	return 0
}

/**
 * Si el contenido de una celda no entra en su ancho (tolerancia de 1 px por redondeos).
 *
 * @param {number} scroll_width Ancho del contenido (scrollWidth).
 * @param {number} client_width Ancho visible (clientWidth).
 * @returns {boolean}
 */
export function is_cell_truncated(scroll_width, client_width) {
	return Number(scroll_width) - Number(client_width) > 1
}

/**
 * Qué hace el botón de columnas al tocarlo.
 *
 * @param {{editing: boolean, table_available: boolean, is_mobile: boolean}} state Estado actual.
 * @returns {string} 'finish' (guardar y salir), 'start' (editar sobre la tabla) o 'modal' (abrir la ventana).
 */
export function choose_button_action(state) {
	if (state.editing) {
		return 'finish'
	}
	if (state.table_available && !state.is_mobile) {
		return 'start'
	}
	return 'modal'
}

/**
 * Foto de las columnas que el store de un módulo tiene aplicadas, para devolverlas al salir de la edición sin
 * guardar (la vista previa pisa props_to_show apenas se entra, y ese cambio no se guardó).
 *
 * @param {Object|undefined} module_state Estado del módulo en el store (state[model_name]).
 * @param {string|null} ambito Ámbito de la tabla (props_to_show_por_ambito) o null para props_to_show.
 * @returns {{props: (Array|undefined)}|null} La foto, o null si el módulo no guarda columnas (no hay nada que restaurar).
 */
export function snapshot_props_to_show(module_state, ambito) {
	if (!module_state) {
		return null
	}
	if (ambito) {
		let per_scope = module_state.props_to_show_por_ambito
		if (!per_scope || typeof per_scope !== 'object') {
			return null
		}
		return { props: per_scope[ambito] }
	}
	if (!Array.isArray(module_state.props_to_show)) {
		return null
	}
	return { props: module_state.props_to_show }
}

/**
 * Mutación del store que devuelve las columnas a como las tenía la foto.
 *
 * Si se pasa `preview_props` (la referencia del props_to_show que dejó la última vista previa de la sesión) sólo se
 * restaura cuando el store TODAVÍA tiene esa misma referencia: si otro escribió en el medio (la reconciliación de
 * columnas dinámicas, el fallback de API del modal, una preferencia que llegó tarde) esa escritura es más nueva que la
 * foto y no se pisa. `preview_props === null` significa "la sesión nunca previsualizó nada": no hay nada nuestro que
 * devolver. Sin el parámetro (undefined) se restaura a ciegas, como antes.
 *
 * @param {{props: (Array|undefined)}|null} snapshot Foto de snapshot_props_to_show.
 * @param {string|null} ambito Ámbito de la tabla o null.
 * @param {Object} [module_state] Estado actual del módulo en el store (state[model_name]); hace falta con preview_props.
 * @param {Array|null} [preview_props] Referencia que dejó la vista previa (session.preview_props).
 * @returns {{mutation: string, payload: (Array|Object)}|null} Mutación (sin el prefijo del módulo) y su valor; null si no hay nada que restaurar.
 */
export function props_to_show_restore_commit(snapshot, ambito, module_state, preview_props) {
	if (!snapshot) {
		return null
	}
	if (preview_props !== undefined) {
		// Nunca hubo vista previa, o el store ya no tiene la que pusimos: no se toca.
		let current = preview_props === null ? null : snapshot_props_to_show(module_state, ambito)
		if (!current || current.props !== preview_props) {
			return null
		}
	}
	if (ambito) {
		return { mutation: 'set_props_to_show_por_ambito', payload: { ambito: ambito, props: snapshot.props } }
	}
	return { mutation: 'set_props_to_show', payload: snapshot.props }
}
