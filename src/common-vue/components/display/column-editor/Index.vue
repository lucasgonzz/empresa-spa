<template>
	<!--
		Orquestador de la edición de columnas sobre la tabla: SOLO layout y registro de sub-componentes.
		Arriba, la línea de ayuda; en una fila, la lista de propiedades disponibles a la izquierda y la tabla
		(slot) a la derecha; y la capa de gestos (ficha, línea, globito).

		No lleva `position`: la tabla mide su alto contra el ancestro posicionado más cercano (setHeight en
		display/table/Index.vue) y un wrapper posicionado lo rompería.
	-->
	<div
	class="column-editor"
	:class="{ 'column-editor--active': active }">
		<div
		v-if="active"
		class="column-editor__help"
		data-testid="column-editor-help">
			<i class="bi bi-hand-index-thumb"></i>
			<span>
				Arrastrá las columnas para moverlas, tirá del borde para cambiar el ancho y sumá o sacá propiedades con la lista.
				Tocá <strong>Listo</strong> para guardar. <kbd>Esc</kbd> cancela un arrastre.
			</span>
		</div>

		<div class="column-editor__body">
			<available-columns-list
			v-if="active"
			ref="list"
			:rows="rows"
			:accepting="!!(drag_state && drag_state.active && drag_state.accepting)"
			:rejecting="!!(drag_state && drag_state.active && drag_state.rejecting)"
			:removal_hint="removal_hint"
			@drag_start="on_list_drag_start"></available-columns-list>

			<div class="column-editor__content">
				<slot></slot>
			</div>
		</div>

		<drag-layer
		:drag_state="drag_state"
		:resize_state="resize_state"></drag-layer>
	</div>
</template>
<script>
import AvailableColumnsList from './AvailableColumnsList'
import DragLayer from './DragLayer'
import { column_removal_hint } from '@/common-vue/helpers/column_editing'

/**
 * Envoltorio del modo edición de columnas.
 *
 * Props:
 *  - active: true mientras la tabla se está editando.
 *  - rows: filas de la preferencia en edición (para la lista de disponibles).
 *  - drag_state: estado visual del arrastre (ficha, línea, lista aceptando/rechazando).
 *  - resize_state: estado visual del cambio de ancho (globito).
 * Eventos:
 *  - list_drag_start(PointerEvent, item): se apretó una propiedad de la lista.
 * Slots:
 *  - default: la tabla.
 */
export default {
	components: {
		AvailableColumnsList,
		DragLayer,
	},
	props: {
		active: {
			type: Boolean,
			default: false,
		},
		rows: {
			type: Array,
			default() {
				return []
			},
		},
		drag_state: {
			type: Object,
			default: null,
		},
		resize_state: {
			type: Object,
			default: null,
		},
	},
	computed: {
		/**
		 * Cartel de la zona para sacar columnas de la lista: aparece desde que se empieza a mover una columna de la
		 * tabla (no al arrastrar una propiedad desde la lista). Ver column_removal_hint.
		 *
		 * @returns {'none'|'remove'|'remove_over'|'blocked'|'blocked_over'}
		 */
		removal_hint() {
			return column_removal_hint(this.drag_state)
		},
	},
	methods: {
		/**
		 * Elemento de la lista lateral (destino de "sacar una columna"); null si no se está editando.
		 *
		 * @returns {HTMLElement|null}
		 */
		get_list_element() {
			return this.$refs.list ? this.$refs.list.$el : null
		},
		/**
		 * Reenvía el arrastre iniciado en la lista.
		 *
		 * @param {PointerEvent} event Evento pointerdown.
		 * @param {Object} item Propiedad apretada.
		 * @returns {void}
		 */
		on_list_drag_start(event, item) {
			this.$emit('list_drag_start', event, item)
		},
	},
}
</script>
<style lang="sass">
.column-editor
	.column-editor__help
		display: flex
		align-items: center
		gap: 8px
		margin-top: 15px
		padding: 8px 14px
		border: 1px solid var(--color-primary)
		border-radius: 10px
		background: var(--bg-hover)
		color: var(--color-text-primary)
		font-size: 13px

		kbd
			padding: 0 5px
			border: 1px solid var(--color-border)
			border-radius: 4px
			background: var(--bg-card)
			color: var(--color-text-primary)
			font-size: 12px

	// En el modal de búsqueda la tabla no tiene el margen superior de los listados.
	&.column-editor--compact
		.column-editor__help
			margin-top: 0
			margin-bottom: 10px
		.available-columns
			margin-top: 0

	// En el modal de búsqueda el alto lo reparte la cadena flex del modal: el editor y sus envoltorios
	// tienen que seguir siendo eslabones flex con min-height 0 para que la tabla scrollee adentro.
	&.column-editor--fill
		display: flex
		flex-direction: column
		flex: 1 1 auto
		min-height: 0
		min-width: 0
		.column-editor__body
			display: flex
			flex-direction: row
			flex: 1 1 auto
			min-height: 0
			min-width: 0
		.column-editor__content
			display: flex
			flex-direction: column
			flex: 1 1 auto
			min-height: 0
			min-width: 0

	// Con la edición abierta la tabla comparte la fila con la lista.
	&.column-editor--active .column-editor__body
		display: flex
		flex-direction: row
		align-items: stretch

	&.column-editor--active .column-editor__content
		flex: 1 1 auto
		min-width: 0
</style>
