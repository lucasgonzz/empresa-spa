import { is_cell_truncated } from '@/common-vue/helpers/column_editing'

/**
 * Hover que despliega la fila de una tabla.
 *
 * Fuera del modo edición, al dejar el mouse sobre una fila que tiene alguna celda cortada (columna sin
 * salto de línea cuyo contenido no entra en el ancho), esas celdas pasan a varias líneas y la fila crece
 * de forma fluida; al sacar el mouse se contrae y vuelve a su alto normal.
 *
 * Técnica: un <tr> no se puede animar en alto (`height: auto` no transiciona), así que se anima el alto de
 * los bloques `.cont-tr` cortados (que sí es animable) y la fila crece con ellos. El estado vive en estilos
 * inline y en `data-row-expanded` del tr, NO en clases: Vue reescribe `class` al re-renderizar la fila y
 * borraría una clase agregada a mano; los estilos que Vue no administra quedan.
 *
 * Usa delegación: UN set de listeners en el contenedor (`pointerover`, `pointermove` y `pointerleave`; nada por
 * celda, ni en `document` ni en `window`) y mide sólo las celdas de la fila sobre la que está el puntero, recién
 * cuando vence la espera de intención (nunca en cada movimiento).
 *
 * Reglas:
 * - Sólo se despliegan celdas de verdad cortadas y sin contenido interactivo (inputs, selects, botones,
 *   contenteditable): esas no se miden ni se tocan, para que el clic y la edición sigan como siempre.
 * - Sin hover real (pantalla táctil o puntero grueso) no se engancha nada, y un evento de tipo `touch` se ignora.
 * - No se despliega una fila mientras otra se está contrayendo (las de abajo se están moviendo): al terminar la
 *   contracción se busca la fila que quedó bajo el puntero (`elementFromPoint` con la última posición) y recién
 *   ahí arranca la espera. Así no se abre una fila equivocada ni hay cadenas de abrir/cerrar.
 * - Con `prefers-reduced-motion` no hay transición: la fila se despliega y se restaura al instante.
 *
 * Excepción documentada a "animar sólo transform/opacity": el pedido es que la fila crezca y empuje a las
 * de abajo, cosa que un transform no hace. Se mitiga con una sola fila a la vez, sólo con celdas cortadas
 * y una espera de intención de 120 ms.
 */

/** Espera (ms) con el puntero quieto sobre la fila antes de desplegarla: evita la cascada al cruzar filas. */
export const HOVER_INTENT_MS = 120

/** Duración (ms) de la animación al desplegar. */
export const EXPAND_MS = 180

/** Duración (ms) de la animación al contraer. */
export const COLLAPSE_MS = 180

/** Curva de la animación de alto (arranca rápido y frena). */
export const EASING = 'cubic-bezier(.22, 1, .36, 1)'

/** Contenido interactivo: una celda que lo contiene no se despliega (no se mide ni se toca). */
export const INTERACTIVE_CONTENT_SELECTOR = 'input, select, textarea, button, .btn, [contenteditable=""], [contenteditable="true"]'

/** Selector por defecto de las celdas que se pueden desplegar. */
const DEFAULT_CELL_SELECTOR = '.cont-tr.cell-nowrap'

/** Selector por defecto de las filas de datos (se excluyen títulos de lista, skeleton y estado vacío). */
const DEFAULT_ROW_SELECTOR = 'tbody tr:not(.list-title):not(.empty-state-row):not(.skeleton-row):not(.b-table-empty-row):not(.b-table-busy-slot)'

/**
 * Indica si una celda se puede desplegar: sin contenido interactivo y realmente cortada.
 *
 * @param {Object} params Parámetros.
 * @param {boolean} params.has_interactive_content true si la celda contiene inputs, botones, etc.
 * @param {number} params.scroll_width scrollWidth de la celda.
 * @param {number} params.client_width clientWidth de la celda.
 * @returns {boolean}
 */
export function is_expandable_cell(params) {
	return !params.has_interactive_content && is_cell_truncated(params.scroll_width, params.client_width)
}

/**
 * Indica si hay un hover real que aprovechar: puntero con hover y que no sea grueso (táctil).
 *
 * @param {Object} params Parámetros.
 * @param {boolean} params.hover_hover Resultado de `(hover: hover)`.
 * @param {boolean} params.pointer_coarse Resultado de `(pointer: coarse)`.
 * @returns {boolean}
 */
export function should_bind_hover(params) {
	return !!params.hover_hover && !params.pointer_coarse
}

/**
 * Indica si un tipo de puntero dispara el despliegue (el toque no: no hay hover real).
 *
 * @param {string} pointer_type Valor de `event.pointerType`.
 * @returns {boolean}
 */
export function allows_pointer_type(pointer_type) {
	return pointer_type !== 'touch'
}

/**
 * Indica si el usuario pidió menos movimiento.
 *
 * @returns {boolean}
 */
function prefers_reduced_motion() {
	return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

/**
 * Estilos inline que se aplican a una celda desplegada.
 *
 * @returns {Object} Propiedad CSS (camelCase) -> valor.
 */
function expanded_cell_styles() {
	return {
		whiteSpace: 'normal',
		overflowWrap: 'anywhere',
		wordBreak: 'break-word',
		webkitMaskImage: 'none',
		maskImage: 'none',
		alignItems: 'flex-start',
		overflow: 'hidden',
		textOverflow: 'clip',
	}
}

/**
 * Engancha el hover que despliega la fila a un contenedor.
 *
 * @param {HTMLElement} container Contenedor de la tabla (.cont-table o el wrapper de b-table).
 * @param {Object} options Opciones.
 * @param {Function} options.is_enabled Devuelve true si el despliegue está permitido en este momento.
 * @param {string} [options.cell_selector] Selector de las celdas desplegables.
 * @param {string} [options.row_selector] Selector de las filas de datos.
 * @returns {Object|null} Manija para `unbind_row_hover_expand`/`collapse_all`; null si no hay mouse (táctil).
 */
export function bind_row_hover_expand(container, options) {
	if (!container) {
		return null
	}
	// Sin mouse (teléfono / tablet táctil) o con puntero grueso no hay hover real: el toque abriría filas solas.
	if (window.matchMedia && !should_bind_hover({
		hover_hover: window.matchMedia('(hover: hover)').matches,
		pointer_coarse: window.matchMedia('(pointer: coarse)').matches,
	})) {
		return null
	}
	let cell_selector = options.cell_selector || DEFAULT_CELL_SELECTOR
	let row_selector = options.row_selector || DEFAULT_ROW_SELECTOR

	let handle = {
		container: container,
		is_enabled: options.is_enabled,
		cell_selector: cell_selector,
		row_selector: row_selector,
		hover_row: null,
		timer: null,
		// Última posición conocida del puntero (para saber qué fila quedó debajo al terminar una contracción).
		last_x: null,
		last_y: null,
		// true si hay una fila esperando a que termine la contracción en curso para resolver cuál desplegar.
		resolve_after_collapse: false,
		// Filas desplegadas o contrayéndose: [{ row, cells: [{ element, original_style, height_before, timer }] }]
		entries: [],
		on_over: null,
		on_move: null,
		on_leave: null,
	}

	handle.on_over = function (event) {
		handle_pointer_over(handle, event)
	}
	handle.on_move = function (event) {
		remember_pointer_position(handle, event)
	}
	handle.on_leave = function () {
		handle_pointer_leave(handle)
	}
	container.addEventListener('pointerover', handle.on_over)
	container.addEventListener('pointermove', handle.on_move)
	container.addEventListener('pointerleave', handle.on_leave)
	return handle
}

/**
 * Desengancha el hover y deja las filas como estaban.
 *
 * @param {Object|null} handle Manija devuelta por `bind_row_hover_expand`.
 * @returns {void}
 */
export function unbind_row_hover_expand(handle) {
	if (!handle) {
		return
	}
	handle.container.removeEventListener('pointerover', handle.on_over)
	handle.container.removeEventListener('pointermove', handle.on_move)
	handle.container.removeEventListener('pointerleave', handle.on_leave)
	collapse_all(handle)
}

/**
 * Contrae al instante (sin animar) todas las filas desplegadas y cancela la espera pendiente.
 * Se usa al entrar en edición, al cambiar los modelos o al desmontar.
 *
 * @param {Object|null} handle Manija devuelta por `bind_row_hover_expand`.
 * @returns {void}
 */
export function collapse_all(handle) {
	if (!handle) {
		return
	}
	if (handle.timer) {
		window.clearTimeout(handle.timer)
		handle.timer = null
	}
	handle.hover_row = null
	handle.resolve_after_collapse = false
	handle.entries.slice().forEach(function (entry) {
		restore_entry(handle, entry)
	})
}

/**
 * Guarda la última posición del puntero (dos asignaciones, sin lecturas de layout).
 *
 * @param {Object} handle Manija.
 * @param {PointerEvent} event Evento de puntero.
 * @returns {void}
 */
function remember_pointer_position(handle, event) {
	if (!allows_pointer_type(event.pointerType)) {
		return
	}
	handle.last_x = event.clientX
	handle.last_y = event.clientY
}

/**
 * Indica si alguna fila se está contrayendo (las filas de abajo se están moviendo).
 *
 * @param {Object} handle Manija.
 * @returns {boolean}
 */
function has_collapsing_entry(handle) {
	return handle.entries.some(function (entry) {
		return entry.collapsing === true
	})
}

/**
 * Arranca la espera de intención sobre una fila; al vencer la despliega, salvo que otra se esté contrayendo.
 *
 * @param {Object} handle Manija.
 * @param {HTMLElement} row Fila sobre la que está el puntero.
 * @returns {void}
 */
function start_hover_timer(handle, row) {
	handle.timer = window.setTimeout(function () {
		handle.timer = null
		if (handle.hover_row !== row || !handle.is_enabled()) {
			return
		}
		if (has_collapsing_entry(handle)) {
			// Hay filas moviéndose: se resuelve cuando termine la contracción.
			handle.resolve_after_collapse = true
			return
		}
		expand_row(handle, row)
	}, HOVER_INTENT_MS)
}

/**
 * Manejador de pointerover (delegado): detecta en qué fila de datos está el puntero.
 *
 * @param {Object} handle Manija.
 * @param {PointerEvent} event Evento pointerover.
 * @returns {void}
 */
function handle_pointer_over(handle, event) {
	// El toque no es hover: se ignora.
	if (!allows_pointer_type(event.pointerType)) {
		return
	}
	remember_pointer_position(handle, event)
	let target = event.target
	let row = target && target.closest ? target.closest(handle.row_selector) : null
	if (row && !handle.container.contains(row)) {
		row = null
	}
	if (row === handle.hover_row) {
		return
	}
	handle.hover_row = row
	handle.resolve_after_collapse = false
	if (handle.timer) {
		window.clearTimeout(handle.timer)
		handle.timer = null
	}
	// Todo lo que estuviera desplegado y no sea esta fila se contrae (animado).
	handle.entries.slice().forEach(function (entry) {
		if (entry.row !== row && !entry.collapsing) {
			start_collapse(handle, entry)
		}
	})
	if (!row || !handle.is_enabled()) {
		return
	}
	let existing = find_entry(handle, row)
	if (existing) {
		// Volvió a entrar a mitad de la contracción: revierte desde el alto actual.
		grow_entry(handle, existing)
		return
	}
	if (has_collapsing_entry(handle)) {
		// No se despliega nada mientras otra fila se contrae: se resuelve al terminar.
		handle.resolve_after_collapse = true
		return
	}
	start_hover_timer(handle, row)
}

/**
 * Cuando termina la última contracción, busca la fila que quedó bajo el puntero y arranca su espera.
 *
 * @param {Object} handle Manija.
 * @returns {void}
 */
function resolve_pending_hover(handle) {
	handle.resolve_after_collapse = false
	if (!handle.is_enabled() || handle.last_x === null || typeof document === 'undefined' || !document.elementFromPoint) {
		return
	}
	let element = document.elementFromPoint(handle.last_x, handle.last_y)
	let row = element && element.closest ? element.closest(handle.row_selector) : null
	if (row && !handle.container.contains(row)) {
		row = null
	}
	handle.hover_row = row
	if (row) {
		start_hover_timer(handle, row)
	}
}

/**
 * Manejador de pointerleave del contenedor: el puntero salió de toda la tabla.
 *
 * @param {Object} handle Manija.
 * @returns {void}
 */
function handle_pointer_leave(handle) {
	handle.hover_row = null
	handle.resolve_after_collapse = false
	if (handle.timer) {
		window.clearTimeout(handle.timer)
		handle.timer = null
	}
	handle.entries.slice().forEach(function (entry) {
		if (!entry.collapsing) {
			start_collapse(handle, entry)
		}
	})
}

/**
 * Entrada de la fila en la lista de filas desplegadas.
 *
 * @param {Object} handle Manija.
 * @param {HTMLElement} row Fila.
 * @returns {Object|null}
 */
function find_entry(handle, row) {
	let found = null
	handle.entries.forEach(function (entry) {
		if (entry.row === row) {
			found = entry
		}
	})
	return found
}

/**
 * Despliega una fila si alguna de sus celdas está efectivamente cortada.
 *
 * @param {Object} handle Manija.
 * @param {HTMLElement} row Fila de datos.
 * @returns {void}
 */
function expand_row(handle, row) {
	let truncated = []
	row.querySelectorAll(handle.cell_selector).forEach(function (cell) {
		// Con celdas que contienen un único hijo ancho (ej. modal), se mide ese hijo.
		// Una celda con controles (inputs, botones...) no se mide ni se toca.
		if (cell.querySelector(INTERACTIVE_CONTENT_SELECTOR) !== null) {
			return
		}
		let measured = cell.firstElementChild && cell.classList.contains('cell-ancho-de-modal') ? cell.firstElementChild : cell
		if (is_expandable_cell({ has_interactive_content: false, scroll_width: measured.scrollWidth, client_width: measured.clientWidth })) {
			truncated.push(cell)
		}
	})
	if (!truncated.length) {
		return
	}
	let entry = { row: row, cells: [], collapsing: false }
	truncated.forEach(function (cell) {
		entry.cells.push({
			element: cell,
			original_style: cell.getAttribute('style'),
			height_before: cell.getBoundingClientRect().height,
			timer: null,
		})
	})
	handle.entries.push(entry)
	row.setAttribute('data-row-expanded', 'true')

	// Estado "cortado": se fija el alto actual y se activa el salto de línea, para medir el alto final.
	entry.cells.forEach(function (item) {
		let style = item.element.style
		style.height = item.height_before + 'px'
		let rules = expanded_cell_styles()
		Object.keys(rules).forEach(function (name) {
			style[name] = rules[name]
		})
	})
	grow_entry(handle, entry)
}

/**
 * Anima el alto de las celdas de la entrada desde el alto actual hasta el alto completo de su contenido.
 *
 * @param {Object} handle Manija.
 * @param {Object} entry Entrada de la fila.
 * @returns {void}
 */
function grow_entry(handle, entry) {
	let reduced = prefers_reduced_motion()
	// Si venía contrayéndose, deja de hacerlo y se cancela el aviso de fin de contracción.
	entry.collapsing = false
	clear_transition_listener(entry)
	entry.cells.forEach(function (item) {
		let element = item.element
		if (item.timer) {
			window.clearTimeout(item.timer)
			item.timer = null
		}
		let current = element.getBoundingClientRect().height
		// Alto completo: se suelta el alto fijo para medir scrollHeight con el salto de línea activo.
		element.style.transition = 'none'
		element.style.height = 'auto'
		let full = element.scrollHeight
		element.style.height = current + 'px'
		// Reflow para que el navegador tome el alto actual como punto de partida.
		void element.offsetHeight
		if (reduced) {
			element.style.transition = 'none'
		} else {
			element.style.transition = 'height ' + EXPAND_MS + 'ms ' + EASING
		}
		element.style.height = full + 'px'
	})
}

/**
 * Empieza a contraer una fila (animado) y, al terminar, la deja como estaba.
 *
 * @param {Object} handle Manija.
 * @param {Object} entry Entrada de la fila.
 * @returns {void}
 */
function start_collapse(handle, entry) {
	let reduced = prefers_reduced_motion()
	entry.collapsing = true
	entry.cells.forEach(function (item) {
		let element = item.element
		if (item.timer) {
			window.clearTimeout(item.timer)
		}
		if (reduced) {
			item.timer = null
			return
		}
		let current = element.getBoundingClientRect().height
		element.style.transition = 'none'
		element.style.height = current + 'px'
		void element.offsetHeight
		element.style.transition = 'height ' + COLLAPSE_MS + 'ms ' + EASING
		element.style.height = item.height_before + 'px'
		// Si transitionend no llega (alto igual, pestaña oculta), un respaldo termina de limpiar.
		item.timer = window.setTimeout(function () {
			item.timer = null
			restore_entry_if_done(handle, entry)
		}, COLLAPSE_MS + 80)
	})
	if (reduced) {
		restore_entry(handle, entry)
		return
	}
	// Al terminar la transición de la primera celda se restaura toda la fila.
	let first = entry.cells[0]
	if (first) {
		clear_transition_listener(entry)
		entry.on_transition_end = function (event) {
			if (event.target !== first.element || event.propertyName !== 'height') {
				return
			}
			clear_transition_listener(entry)
			restore_entry_if_done(handle, entry)
		}
		first.element.addEventListener('transitionend', entry.on_transition_end)
	}
}

/**
 * Saca el listener de fin de transición de la entrada (si lo tiene), para que no se acumulen.
 *
 * @param {Object} entry Entrada de la fila.
 * @returns {void}
 */
function clear_transition_listener(entry) {
	if (entry.on_transition_end && entry.cells[0]) {
		entry.cells[0].element.removeEventListener('transitionend', entry.on_transition_end)
	}
	entry.on_transition_end = null
}

/**
 * Restaura la fila sólo si sigue contrayéndose (si el usuario volvió a entrar, no se toca).
 *
 * @param {Object} handle Manija.
 * @param {Object} entry Entrada de la fila.
 * @returns {void}
 */
function restore_entry_if_done(handle, entry) {
	if (handle.hover_row === entry.row) {
		return
	}
	restore_entry(handle, entry)
}

/**
 * Devuelve las celdas de la fila a su estado original (estilos inline y marca) y la saca de la lista.
 *
 * @param {Object} handle Manija.
 * @param {Object} entry Entrada de la fila.
 * @returns {void}
 */
function restore_entry(handle, entry) {
	clear_transition_listener(entry)
	entry.cells.forEach(function (item) {
		if (item.timer) {
			window.clearTimeout(item.timer)
			item.timer = null
		}
		if (item.original_style === null) {
			item.element.removeAttribute('style')
		} else {
			item.element.setAttribute('style', item.original_style)
		}
	})
	entry.row.removeAttribute('data-row-expanded')
	let index = handle.entries.indexOf(entry)
	if (index !== -1) {
		handle.entries.splice(index, 1)
	}
	// Terminó la última contracción y había una fila esperando: se resuelve cuál quedó bajo el puntero.
	if (handle.resolve_after_collapse && !has_collapsing_entry(handle)) {
		resolve_pending_hover(handle)
	}
}
