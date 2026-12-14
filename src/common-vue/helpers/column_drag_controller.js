import {
	DRAG_START_THRESHOLD_PX,
	edge_scroll_speed,
	insertion_index_from_pointer,
	snap_insertion_index,
	width_while_dragging,
} from '@/common-vue/helpers/column_editing'

/**
 * Controlador DOM de los gestos de la edición de columnas sobre la tabla: mover/agregar/quitar una
 * columna arrastrándola y cambiar su ancho tirando del borde.
 *
 * Usa pointer events (no el drag & drop de HTML5, que no deja controlar el cursor ni la "ficha" y no
 * anda con el dedo). Mientras dura un gesto engancha `pointermove`, `pointerup`, `pointercancel`,
 * `keydown` (Escape) y `blur` en la ventana, y corre un bucle `requestAnimationFrame` que scrollea el
 * contenedor de la tabla cuando el puntero se acerca a un lateral (la misma cuenta que el auto-scroll
 * por hover: `edge_scroll_speed`). Las decisiones salen de la lógica pura de column_editing.js.
 */

/** Clase que se pone en <body> mientras se arrastra una columna (cursor "agarrando" y sin selección de texto). */
const BODY_DRAGGING_CLASS = 'column-dragging'

/** Clase que se pone en <body> mientras se tira del borde de una columna (cursor de redimensionar). */
const BODY_RESIZING_CLASS = 'column-resizing'

/**
 * Selector de las celdas de una columna, para los ancho en vivo (th y td).
 *
 * @param {string} key Key de la columna.
 * @returns {string}
 */
function cells_selector(key) {
	return '[data-column-key="' + String(key).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]'
}

/**
 * Rectángulos de las columnas visibles, en el orden en que se ven.
 *
 * @param {HTMLElement} container Contenedor que scrollea (.cont-table).
 * @returns {{keys: string[], rects: {left: number, right: number}[], cells: HTMLElement[]}}
 */
function header_cells_info(container) {
	let keys = []
	let rects = []
	let cells = []
	container.querySelectorAll('thead th[data-column-key]').forEach(function (th) {
		let rect = th.getBoundingClientRect()
		keys.push(th.getAttribute('data-column-key'))
		rects.push({ left: rect.left, right: rect.right })
		cells.push(th)
	})
	return { keys: keys, rects: rects, cells: cells }
}

/**
 * Si el punto está dentro del rectángulo del elemento.
 *
 * @param {HTMLElement|null} element Elemento.
 * @param {number} x Coordenada horizontal.
 * @param {number} y Coordenada vertical.
 * @returns {boolean}
 */
function point_in_element(element, x, y) {
	if (!element) {
		return false
	}
	let rect = element.getBoundingClientRect()
	return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

/**
 * Pone o saca la clase de gesto en <body>.
 *
 * @param {boolean} on true = ponerla.
 * @param {string} class_name Clase a poner o sacar.
 * @returns {void}
 */
function set_body_class(on, class_name) {
	if (typeof document === 'undefined' || !document.body) {
		return
	}
	if (on) {
		document.body.classList.add(class_name)
	} else {
		document.body.classList.remove(class_name)
	}
}

/**
 * Empieza el gesto de mover una columna (o de agregarla desde la lista, o de sacarla a la lista).
 *
 * El gesto arranca después de DRAG_START_THRESHOLD_PX de movimiento: un clic suelto no hace nada.
 *
 * @param {Object} options Opciones del gesto.
 * @param {PointerEvent} options.event Evento pointerdown que lo origina.
 * @param {string} options.key Key de la columna arrastrada.
 * @param {string} options.label Texto de la ficha que sigue al puntero.
 * @param {boolean} options.from_list true si se arrastra desde la lista lateral (agregar).
 * @param {boolean} options.can_remove false si la columna no se puede sacar (acciones, bloqueadas).
 * @param {Function} options.get_container Devuelve el contenedor que scrollea (.cont-table).
 * @param {Function} options.get_list_element Devuelve el elemento de la lista lateral (destino de "sacar") o null.
 * @param {Function} options.get_rows Devuelve las filas actuales.
 * @param {Function} [options.get_block_keys] Devuelve las keys visibles del bloque de relación al que se suma la
 *        columna (sólo al agregar una hija a un bloque ya visible) o null: en ese caso se resalta el bloque en
 *        lugar de mostrar la línea.
 * @param {Function} options.on_state Recibe el estado visual en cada cambio (ficha, línea, lista).
 * @param {Function} options.on_drop Recibe {type: 'move'|'add'|'remove'|'rejected'|'none', key, before_key}.
 * @param {Function} options.on_end Se llama siempre al terminar (soltar, cancelar, Escape).
 * @returns {{cancel: Function}} Control para cancelar el gesto desde afuera.
 */
export function start_column_move(options) {
	let start_x = options.event.clientX
	let start_y = options.event.clientY
	let pointer_x = start_x
	let pointer_y = start_y
	// Se pasa a true al superar el umbral de movimiento.
	let dragging = false
	let finished = false
	let frame_id = null
	// Última posición de inserción calculada: { index, before_key, keys }.
	let insertion = null

	/**
	 * Calcula dónde caería la columna según el puntero y arma el estado visual.
	 *
	 * @returns {void}
	 */
	function update() {
		let container = options.get_container()
		let list_element = options.get_list_element()
		let over_list = point_in_element(list_element, pointer_x, pointer_y)
		let state = {
			active: true,
			key: options.key,
			label: options.label,
			x: pointer_x,
			y: pointer_y,
			line: null,
			block_rect: null,
			over_list: over_list,
			// De dónde viene la columna y si se puede sacar: la lista lateral muestra el cartel del tacho
			// desde el primer movimiento del arrastre y necesita saberlo aunque el puntero no esté encima.
			from_list: !!options.from_list,
			can_remove: !!options.can_remove,
			rejecting: false,
			accepting: false,
		}
		insertion = null
		if (over_list) {
			if (options.from_list) {
				// Soltar una columna de la lista sobre la propia lista no hace nada.
				state.accepting = false
			} else if (options.can_remove) {
				state.accepting = true
			} else {
				state.rejecting = true
			}
		} else if (container) {
			let container_rect = container.getBoundingClientRect()
			let over_table = pointer_x >= container_rect.left && pointer_x <= container_rect.right
				&& pointer_y >= container_rect.top && pointer_y <= container_rect.bottom
			if (over_table) {
				let info = header_cells_info(container)
				let block_keys = options.get_block_keys ? options.get_block_keys(options.key) : null
				if (block_keys && block_keys.length) {
					// Se suma a un bloque que ya está en la tabla: se resalta el bloque, no hay línea.
					let left = null
					let right = null
					info.keys.forEach(function (key, position) {
						if (block_keys.indexOf(key) !== -1) {
							left = left === null ? info.rects[position].left : Math.min(left, info.rects[position].left)
							right = right === null ? info.rects[position].right : Math.max(right, info.rects[position].right)
						}
					})
					if (left !== null) {
						left = Math.max(left, container_rect.left)
						right = Math.min(right, container_rect.right)
						state.block_rect = { left: left, top: container_rect.top, width: Math.max(right - left, 0), height: container_rect.height }
					}
					insertion = { index: -1, before_key: null }
				} else if (info.rects.length) {
					let raw_index = insertion_index_from_pointer(info.rects, pointer_x)
					let index = snap_insertion_index(info.keys, raw_index, options.get_rows(), options.key)
					let before_key = index < info.keys.length ? info.keys[index] : null
					insertion = { index: index, before_key: before_key }
					let line_x = index < info.rects.length ? info.rects[index].left : info.rects[info.rects.length - 1].right
					// La línea no se sale de lo que se ve de la tabla.
					line_x = Math.min(Math.max(line_x, container_rect.left), container_rect.right)
					state.line = {
						x: line_x,
						top: container_rect.top,
						height: container_rect.height,
					}
				}
			}
		}
		options.on_state(state)
	}

	/**
	 * Bucle de auto-scroll: mientras el puntero esté cerca de un lateral de la tabla, la scrollea.
	 *
	 * @returns {void}
	 */
	function scroll_loop() {
		frame_id = null
		if (finished || !dragging) {
			return
		}
		let container = options.get_container()
		let list_element = options.get_list_element()
		if (container && !point_in_element(list_element, pointer_x, pointer_y)) {
			let rect = container.getBoundingClientRect()
			let scrollbar_width = container.offsetWidth - container.clientWidth
			let speed = edge_scroll_speed(pointer_x, rect.left, rect.right, scrollbar_width)
			if (speed !== 0) {
				container.scrollLeft += speed
				update()
			}
		}
		frame_id = window.requestAnimationFrame(scroll_loop)
	}

	/**
	 * Mueve el gesto con el puntero.
	 *
	 * @param {PointerEvent} event Evento pointermove.
	 * @returns {void}
	 */
	function on_move(event) {
		pointer_x = event.clientX
		pointer_y = event.clientY
		if (!dragging) {
			if (Math.abs(pointer_x - start_x) < DRAG_START_THRESHOLD_PX && Math.abs(pointer_y - start_y) < DRAG_START_THRESHOLD_PX) {
				return
			}
			dragging = true
			set_body_class(true, BODY_DRAGGING_CLASS)
			frame_id = window.requestAnimationFrame(scroll_loop)
		}
		if (event.cancelable) {
			event.preventDefault()
		}
		update()
	}

	/**
	 * Termina el gesto y limpia todo (listeners, bucle, clase del body, estado visual).
	 *
	 * @returns {void}
	 */
	function finish() {
		if (finished) {
			return
		}
		finished = true
		window.removeEventListener('pointermove', on_move, true)
		window.removeEventListener('pointerup', on_up, true)
		window.removeEventListener('pointercancel', on_cancel, true)
		window.removeEventListener('keydown', on_key, true)
		window.removeEventListener('blur', on_cancel)
		window.removeEventListener('dragstart', prevent_native_drag, true)
		if (frame_id !== null) {
			window.cancelAnimationFrame(frame_id)
			frame_id = null
		}
		set_body_class(false, BODY_DRAGGING_CLASS)
		options.on_state({ active: false })
		options.on_end()
	}

	/**
	 * Soltó el botón: decide qué hacer según dónde cayó.
	 *
	 * @param {PointerEvent} event Evento pointerup.
	 * @returns {void}
	 */
	function on_up(event) {
		pointer_x = event.clientX
		pointer_y = event.clientY
		if (!dragging) {
			finish()
			return
		}
		update()
		let list_element = options.get_list_element()
		let over_list = point_in_element(list_element, pointer_x, pointer_y)
		let drop = { type: 'none', key: options.key, before_key: null }
		if (over_list) {
			if (!options.from_list) {
				drop.type = options.can_remove ? 'remove' : 'rejected'
			}
		} else if (insertion) {
			drop.type = options.from_list ? 'add' : 'move'
			drop.before_key = insertion.before_key
		}
		finish()
		if (drop.type !== 'none') {
			options.on_drop(drop)
		}
	}

	/**
	 * Cancelar (pointercancel, pérdida de foco de la ventana): no cambia nada.
	 *
	 * @returns {void}
	 */
	function on_cancel() {
		finish()
	}

	/**
	 * Escape cancela el gesto sin cambios.
	 *
	 * @param {KeyboardEvent} event Evento keydown.
	 * @returns {void}
	 */
	function on_key(event) {
		if (event.key === 'Escape' || event.key === 'Esc') {
			event.stopPropagation()
			finish()
		}
	}

	/**
	 * Evita el arrastre nativo de imágenes y enlaces mientras dura el gesto.
	 *
	 * @param {Event} event Evento dragstart.
	 * @returns {void}
	 */
	function prevent_native_drag(event) {
		event.preventDefault()
	}

	window.addEventListener('pointermove', on_move, true)
	window.addEventListener('pointerup', on_up, true)
	window.addEventListener('pointercancel', on_cancel, true)
	window.addEventListener('keydown', on_key, true)
	window.addEventListener('blur', on_cancel)
	window.addEventListener('dragstart', prevent_native_drag, true)

	return { cancel: finish }
}

/**
 * Empieza el gesto de cambiar el ancho de una columna tirando de su borde derecho.
 *
 * El gesto cuenta desde DRAG_START_THRESHOLD_PX de movimiento horizontal: un clic suelto en la manija no cambia
 * el ancho, no genera guardado y no auto-scrollea aunque el borde esté en el margen de la tabla.
 *
 * Durante el gesto el ancho se escribe directo en el DOM de esa columna (th + td) sólo cuando cruza un
 * escalón de 10 px: con 50 filas, re-renderizar todas por cada escalón trabaría. Al soltar se llama
 * `on_commit` UNA vez con el ancho final y la vista se actualiza por las filas. Escape restaura el ancho.
 *
 * @param {Object} options Opciones del gesto.
 * @param {PointerEvent} options.event Evento pointerdown de la manija.
 * @param {string} options.key Key de la columna.
 * @param {number} options.start_width Ancho inicial en px.
 * @param {Function} options.get_container Devuelve el contenedor que scrollea (.cont-table).
 * @param {Function} options.on_state Recibe {active, key, width, x, y} (globito del ancho).
 * @param {Function} options.on_commit Recibe el ancho final (sólo si cambió).
 * @param {Function} options.on_end Se llama siempre al terminar.
 * @returns {{cancel: Function}} Control para cancelar el gesto desde afuera.
 */
export function start_column_resize(options) {
	let container = options.get_container()
	let start_x = options.event.clientX
	let pointer_x = start_x
	let pointer_y = options.event.clientY
	let start_scroll = container ? container.scrollLeft : 0
	let current_width = options.start_width
	let finished = false
	let frame_id = null
	// Pasa a true al superar el umbral de movimiento: hasta entonces un clic en la manija no cambia el ancho
	// (el ancho medido de las acciones puede no ser múltiplo de 10) ni arranca el auto-scroll.
	let moved = false
	// Estilos inline originales de cada celda de la columna (para restaurarlos si se cancela).
	let saved_styles = []
	let cells = container ? Array.prototype.slice.call(container.querySelectorAll(cells_selector(options.key))) : []

	cells.forEach(function (cell) {
		saved_styles.push({
			element: cell,
			width: cell.style.width,
			min_width: cell.style.minWidth,
			max_width: cell.style.maxWidth,
		})
	})

	/**
	 * Escribe el ancho en las celdas de la columna.
	 *
	 * @param {number} width Ancho en px.
	 * @returns {void}
	 */
	function apply_width(width) {
		cells.forEach(function (cell) {
			cell.style.width = width + 'px'
			cell.style.minWidth = width + 'px'
			cell.style.maxWidth = width + 'px'
		})
	}

	/**
	 * Recalcula el ancho según el puntero y lo que scrolleó el contenedor; si cruzó un escalón lo aplica.
	 *
	 * @returns {void}
	 */
	function update() {
		if (moved) {
			let scroll_dx = container ? container.scrollLeft - start_scroll : 0
			let width = width_while_dragging(options.start_width, pointer_x - start_x, scroll_dx)
			if (width !== current_width) {
				current_width = width
				apply_width(width)
			}
		}
		// El globito acompaña al borde derecho de la columna.
		let header_cell = cells.length ? cells[0] : null
		let rect = header_cell ? header_cell.getBoundingClientRect() : { right: pointer_x, top: pointer_y }
		options.on_state({ active: true, key: options.key, width: current_width, x: rect.right, y: rect.top })
	}

	/**
	 * Bucle de auto-scroll durante el redimensionado (llevar el borde más allá de lo que se ve).
	 *
	 * @returns {void}
	 */
	function scroll_loop() {
		frame_id = null
		if (finished) {
			return
		}
		if (container) {
			let rect = container.getBoundingClientRect()
			let scrollbar_width = container.offsetWidth - container.clientWidth
			let speed = edge_scroll_speed(pointer_x, rect.left, rect.right, scrollbar_width)
			if (speed !== 0) {
				container.scrollLeft += speed
				update()
			}
		}
		frame_id = window.requestAnimationFrame(scroll_loop)
	}

	/**
	 * Mueve el borde con el puntero.
	 *
	 * @param {PointerEvent} event Evento pointermove.
	 * @returns {void}
	 */
	function on_move(event) {
		pointer_x = event.clientX
		pointer_y = event.clientY
		if (!moved) {
			if (Math.abs(pointer_x - start_x) < DRAG_START_THRESHOLD_PX) {
				return
			}
			// Movimiento real: desde acá cuenta el ancho y arranca el auto-scroll del borde.
			moved = true
			frame_id = window.requestAnimationFrame(scroll_loop)
		}
		if (event.cancelable) {
			event.preventDefault()
		}
		update()
	}

	/**
	 * Termina el gesto y limpia (listeners, bucle, clase del body, globito).
	 *
	 * @returns {void}
	 */
	function finish() {
		if (finished) {
			return
		}
		finished = true
		window.removeEventListener('pointermove', on_move, true)
		window.removeEventListener('pointerup', on_up, true)
		window.removeEventListener('pointercancel', on_abort, true)
		window.removeEventListener('keydown', on_key, true)
		window.removeEventListener('blur', on_abort)
		if (frame_id !== null) {
			window.cancelAnimationFrame(frame_id)
			frame_id = null
		}
		set_body_class(false, BODY_RESIZING_CLASS)
		options.on_state({ active: false })
		options.on_end()
	}

	/**
	 * Devuelve las celdas al ancho que tenían antes del gesto.
	 *
	 * @returns {void}
	 */
	function restore_styles() {
		saved_styles.forEach(function (saved) {
			saved.element.style.width = saved.width
			saved.element.style.minWidth = saved.min_width
			saved.element.style.maxWidth = saved.max_width
		})
	}

	/**
	 * Soltó el botón: confirma el ancho si cambió.
	 *
	 * @returns {void}
	 */
	function on_up() {
		let changed = moved && current_width !== options.start_width
		finish()
		if (changed) {
			options.on_commit(current_width)
		} else {
			restore_styles()
		}
	}

	/**
	 * Cancelar (Escape, pointercancel, pérdida de foco): restaura el ancho inicial.
	 *
	 * @returns {void}
	 */
	function on_abort() {
		restore_styles()
		finish()
	}

	/**
	 * Escape cancela el gesto.
	 *
	 * @param {KeyboardEvent} event Evento keydown.
	 * @returns {void}
	 */
	function on_key(event) {
		if (event.key === 'Escape' || event.key === 'Esc') {
			event.stopPropagation()
			on_abort()
		}
	}

	set_body_class(true, BODY_RESIZING_CLASS)
	window.addEventListener('pointermove', on_move, true)
	window.addEventListener('pointerup', on_up, true)
	window.addEventListener('pointercancel', on_abort, true)
	window.addEventListener('keydown', on_key, true)
	window.addEventListener('blur', on_abort)
	update()

	return { cancel: on_abort }
}
