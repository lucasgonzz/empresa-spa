import {
	add_column,
	can_remove_column,
	column_block_key,
	move_column,
	remove_column,
	set_column_width,
	set_column_wrap,
} from '@/common-vue/helpers/column_editing'
import { start_column_move, start_column_resize } from '@/common-vue/helpers/column_drag_controller'

/**
 * Lado "tabla" de la edición de columnas sobre la tabla, compartido por display/table/Index.vue (listados) y
 * display/TableComponent.vue (buscador).
 *
 * El componente que lo usa tiene que definir:
 *  - column_editing_active (computed, Boolean): true mientras se edita.
 *  - column_editing_rows (computed, Array): filas de la preferencia en edición (con bloques de relación).
 *  - apply_column_editing_rows(rows) (método): aplica y recuerda las filas nuevas (vista previa en vivo).
 *  - column_editing_container() (método): devuelve el elemento que scrollea (.cont-table o el de b-table).
 *  - column_editing_list_element() (método): devuelve el elemento de la lista lateral (o null).
 *  - pause_hover_edge_scroll() / resume_hover_edge_scroll() (métodos): desengancha y vuelve a enganchar el
 *    auto-scroll por hover mientras dura un gesto (para no sumar velocidades).
 *
 * Aporta el estado visual de los gestos (`drag_state`, `resize_state`) y los manejadores de eventos.
 */
export default {
	data() {
		return {
			// Estado visual de un arrastre de columna (ficha, línea, lista); null si no hay gesto.
			drag_state: null,
			// Estado visual del cambio de ancho (globito); null si no hay gesto.
			resize_state: null,
			// Control del gesto en curso (para cancelarlo si la tabla se destruye); null si no hay.
			column_gesture: null,
		}
	},
	beforeDestroy() {
		if (this.column_gesture) {
			this.column_gesture.cancel()
		}
		// Si se editaba y no hay cambios sin guardar, la vista previa no queda pisando las columnas del módulo.
		// Sólo la tabla de los listados tiene esa sesión en el store (la del buscador la lleva su modal).
		if (typeof this.discard_unchanged_column_editing_session === 'function') {
			let discarded = this.discard_unchanged_column_editing_session()
			// Con la sesión descartada, una preferencia guardada que llegó durante la edición queda aplicada.
			if (discarded === true && typeof this.reapply_saved_column_preferences === 'function') {
				this.reapply_saved_column_preferences()
			}
		}
	},
	methods: {
		/**
		 * Busca una fila (propia o hija de un bloque) de la preferencia en edición.
		 *
		 * @param {string} key Key de la columna.
		 * @returns {Object|null} La fila, o null si la tabla no la tiene como fila editable.
		 */
		column_editing_find_row(key) {
			let found = null
			;(this.column_editing_rows || []).forEach(function (row) {
				if (row.key === key) {
					found = row
				}
				if (Array.isArray(row.children)) {
					row.children.forEach(function (child) {
						if (child.key === key) {
							found = child
						}
					})
				}
			})
			return found
		},
		/**
		 * Si la columna tiene una fila editable (la columna de acciones de la derecha sin contenido no la tiene).
		 *
		 * @param {string} key Key de la columna.
		 * @returns {boolean}
		 */
		column_editing_has_row(key) {
			return !!this.column_editing_find_row(key)
		},
		/**
		 * Si la columna tiene el salto de línea activado (para el interruptor del título).
		 *
		 * @param {string} key Key de la columna.
		 * @returns {boolean}
		 */
		column_editing_wrap_of(key) {
			let row = this.column_editing_find_row(key)
			return !!(row && row.wrap_content)
		},
		/**
		 * Texto de la ficha que sigue al puntero: el nombre de la columna; si es de un bloque de relación, el
		 * bloque ("Cliente · 2 columnas") porque se mueve entero.
		 *
		 * @param {string} key Key de la columna.
		 * @returns {string}
		 */
		column_editing_ghost_label(key) {
			let rows = this.column_editing_rows || []
			let label = key
			rows.forEach(function (row) {
				if (row.key === key) {
					label = row.label || key
				}
				if (Array.isArray(row.children)) {
					row.children.forEach(function (child) {
						if (child.key === key) {
							let visible = row.children.filter(function (item) { return item.visible }).length
							label = visible > 1
								? (row.label || row.relation) + ' · ' + visible + ' columnas'
								: (row.label || row.relation) + ': ' + (child.label || child.relation_prop_key)
						}
					})
				}
			})
			return label
		},
		/**
		 * Si al agregar esta columna desde la lista se suma a un bloque de relación que ya está en la tabla,
		 * devuelve las keys visibles de ese bloque (para resaltarlo); si no, null.
		 *
		 * @param {string} key Key de la columna que se agrega.
		 * @returns {string[]|null}
		 */
		column_editing_block_keys(key) {
			let rows = this.column_editing_rows || []
			let block_key = column_block_key(rows, key)
			if (typeof block_key !== 'string' || block_key.indexOf('rel:') !== 0) {
				return null
			}
			let visible_keys = []
			rows.forEach(function (row) {
				if (row.key === block_key) {
					row.children.forEach(function (child) {
						if (child.visible) {
							visible_keys.push(child.key)
						}
					})
				}
			})
			return visible_keys.length ? visible_keys : null
		},
		/**
		 * Apretó el botón del puntero sobre la tabla en edición: si fue sobre una celda o un título, arranca el
		 * arrastre de esa columna. Con dedo sólo se arrastra desde el encabezado (para que deslizar el cuerpo
		 * siga scrolleando).
		 *
		 * @param {PointerEvent} event Evento pointerdown.
		 * @returns {void}
		 */
		on_table_pointerdown(event) {
			if (!this.column_editing_active || this.column_gesture) {
				return
			}
			if (event.pointerType === 'mouse' && event.button !== 0) {
				return
			}
			let target = event.target
			if (!target || !target.closest || target.closest('.column-edit-control')) {
				return
			}
			let container = this.column_editing_container()
			let cell = target.closest('[data-column-key]')
			if (!cell || !container || !container.contains(cell)) {
				return
			}
			if (event.pointerType === 'touch' && cell.tagName !== 'TH') {
				return
			}
			let key = cell.getAttribute('data-column-key')
			if (!this.column_editing_has_row(key)) {
				return
			}
			// Sin esto el navegador selecciona texto o arrastra imágenes de las celdas.
			if (event.pointerType === 'mouse') {
				event.preventDefault()
			}
			this.begin_column_move(event, key, false)
		},
		/**
		 * Apretó una propiedad de la lista lateral: arranca el arrastre para agregarla a la tabla.
		 *
		 * @param {PointerEvent} event Evento pointerdown.
		 * @param {Object} item Propiedad de la lista ({key, label, group_label}).
		 * @returns {void}
		 */
		on_list_drag_start(event, item) {
			if (!this.column_editing_active || this.column_gesture) {
				return
			}
			this.begin_column_move(event, item.key, true)
		},
		/**
		 * Arranca el gesto de mover / agregar / sacar una columna.
		 *
		 * @param {PointerEvent} event Evento pointerdown.
		 * @param {string} key Key de la columna.
		 * @param {boolean} from_list true si viene de la lista lateral.
		 * @returns {void}
		 */
		begin_column_move(event, key, from_list) {
			let self = this
			this.pause_hover_edge_scroll()
			this.column_gesture = start_column_move({
				event: event,
				key: key,
				label: this.column_editing_ghost_label(key),
				from_list: from_list,
				can_remove: can_remove_column(this.column_editing_rows, key),
				get_container: function () {
					return self.column_editing_container()
				},
				get_list_element: function () {
					return self.column_editing_list_element()
				},
				get_rows: function () {
					return self.column_editing_rows
				},
				get_block_keys: from_list ? function (dragged_key) {
					return self.column_editing_block_keys(dragged_key)
				} : null,
				on_state: function (state) {
					self.drag_state = state.active ? state : null
				},
				on_drop: function (drop) {
					self.on_column_drop(drop)
				},
				on_end: function () {
					self.column_gesture = null
					self.drag_state = null
					self.resume_hover_edge_scroll()
				},
			})
		},
		/**
		 * Resuelve dónde se soltó la columna.
		 *
		 * @param {{type: string, key: string, before_key: string|null}} drop Resultado del gesto.
		 * @returns {void}
		 */
		on_column_drop(drop) {
			let rows = this.column_editing_rows
			if (drop.type === 'move') {
				this.apply_column_editing_rows(move_column(rows, drop.key, drop.before_key))
			} else if (drop.type === 'add') {
				this.apply_column_editing_rows(add_column(rows, drop.key, drop.before_key))
			} else if (drop.type === 'remove') {
				let result = remove_column(rows, drop.key)
				if (result.ok) {
					this.apply_column_editing_rows(result.rows)
				}
			} else if (drop.type === 'rejected' && this.$toast && this.$toast.info) {
				this.$toast.info('Esta columna no se puede sacar de la tabla')
			}
		},
		/**
		 * Apretó la manija del borde derecho de una columna: arranca el cambio de ancho (de a 10 px).
		 *
		 * @param {PointerEvent} event Evento pointerdown de la manija.
		 * @param {string} key Key de la columna.
		 * @returns {void}
		 */
		on_resize_start(event, key) {
			if (!this.column_editing_active || this.column_gesture) {
				return
			}
			if (event.pointerType === 'mouse' && event.button !== 0) {
				return
			}
			let self = this
			let container = this.column_editing_container()
			let row = this.column_editing_find_row(key)
			if (!container || !row) {
				return
			}
			// Ancho inicial: el elegido; si es automático (acciones), el que mide hoy el encabezado.
			let start_width = Number(row.width)
			if (!start_width) {
				let header_cell = container.querySelector('thead th[data-column-key="' + key + '"]')
				start_width = header_cell ? Math.round(header_cell.getBoundingClientRect().width) : 100
			}
			this.pause_hover_edge_scroll()
			this.column_gesture = start_column_resize({
				event: event,
				key: key,
				start_width: start_width,
				get_container: function () {
					return self.column_editing_container()
				},
				on_state: function (state) {
					self.resize_state = state.active ? state : null
				},
				on_commit: function (width) {
					self.apply_column_editing_rows(set_column_width(self.column_editing_rows, key, width))
				},
				on_end: function () {
					self.column_gesture = null
					self.resize_state = null
					self.resume_hover_edge_scroll()
				},
			})
		},
		/**
		 * Tocó el interruptor de salto de línea del título de una columna.
		 *
		 * @param {string} key Key de la columna.
		 * @returns {void}
		 */
		on_toggle_wrap(key) {
			this.apply_column_editing_rows(set_column_wrap(this.column_editing_rows, key, !this.column_editing_wrap_of(key)))
		},
		/**
		 * Mira las primeras filas de la tabla y dice si la columna de acciones de la derecha trae contenido
		 * (botones o texto). Sólo en ese caso se ofrece como columna editable.
		 *
		 * @returns {boolean}
		 */
		column_editing_right_options_has_content() {
			let container = this.column_editing_container()
			if (!container) {
				return false
			}
			let cells = container.querySelectorAll('tbody tr td[data-column-key="table_right_options"]')
			let has_content = false
			let limit = Math.min(cells.length, 10)
			for (let i = 0; i < limit; i++) {
				let inner = cells[i].querySelector('.cont-tr') || cells[i]
				// trim() también saca los &nbsp; que dejan las celdas vacías.
				if (inner.children.length || (inner.textContent || '').trim() !== '') {
					has_content = true
				}
			}
			return has_content
		},
	},
}
