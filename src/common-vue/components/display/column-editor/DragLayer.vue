<template>
	<!--
		Capa de los gestos de edición de columnas. Se cuelga de <body> (en mounted) para no depender del
		transform/overflow de los modales y de las tablas, y no recibe eventos del puntero.
		Muestra: la ficha que sigue al puntero, la línea donde caería la columna, el resaltado de un bloque de
		relación y el globito con el ancho mientras se tira de un borde. Sólo anima transform y opacity.
	-->
	<div
	class="column-drag-layer"
	aria-hidden="true">
		<div
		v-if="drag_state && drag_state.active"
		class="column-drag-ghost"
		:class="{ 'column-drag-ghost--rejected': drag_state.rejecting }"
		:style="ghost_style">
			<i class="bi bi-grip-vertical"></i>
			<span>{{ drag_state.label }}</span>
		</div>

		<div
		v-if="drag_state && drag_state.active && drag_state.line"
		class="column-drag-line"
		:style="line_style"></div>

		<div
		v-if="drag_state && drag_state.active && drag_state.block_rect"
		class="column-drag-block"
		:style="block_style"></div>

		<div
		v-if="resize_state && resize_state.active"
		class="column-resize-bubble"
		:style="bubble_style">
			{{ resize_state.width }} px
		</div>
	</div>
</template>
<script>
/**
 * Capa visual de los gestos de edición de columnas.
 *
 * Props:
 *  - drag_state: { active, label, x, y, line: {x, top, height}|null, block_rect: {left, top, width, height}|null, rejecting }
 *  - resize_state: { active, width, x, y }
 */
export default {
	props: {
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
		 * Posición de la ficha (junto al puntero, con transform para no recalcular el layout).
		 *
		 * @returns {Object}
		 */
		ghost_style() {
			return { transform: 'translate3d(' + (this.drag_state.x + 14) + 'px, ' + (this.drag_state.y + 14) + 'px, 0)' }
		},
		/**
		 * Posición y alto de la línea indicadora.
		 *
		 * @returns {Object}
		 */
		line_style() {
			let line = this.drag_state.line
			return {
				transform: 'translate3d(' + (line.x - 1) + 'px, ' + line.top + 'px, 0)',
				height: line.height + 'px',
			}
		},
		/**
		 * Rectángulo del bloque de relación resaltado.
		 *
		 * @returns {Object}
		 */
		block_style() {
			let rect = this.drag_state.block_rect
			return {
				transform: 'translate3d(' + rect.left + 'px, ' + rect.top + 'px, 0)',
				width: rect.width + 'px',
				height: rect.height + 'px',
			}
		},
		/**
		 * Posición del globito del ancho, sobre el borde derecho de la columna.
		 *
		 * @returns {Object}
		 */
		bubble_style() {
			return { transform: 'translate3d(' + (this.resize_state.x + 8) + 'px, ' + (this.resize_state.y - 6) + 'px, 0)' }
		},
	},
	mounted() {
		// Se cuelga de <body>: así ningún ancestro con transform/overflow la recorta ni la desplaza.
		document.body.appendChild(this.$el)
	},
	beforeDestroy() {
		if (this.$el && this.$el.parentNode) {
			this.$el.parentNode.removeChild(this.$el)
		}
	},
}
</script>
<style lang="sass">
.column-drag-layer
	position: fixed
	top: 0
	left: 0
	width: 0
	height: 0
	z-index: 2000
	pointer-events: none

	.column-drag-ghost
		position: fixed
		top: 0
		left: 0
		display: inline-flex
		align-items: center
		gap: 6px
		max-width: 260px
		padding: 8px 12px
		border: 1px solid var(--color-primary)
		border-radius: 10px
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-size: 14px
		font-weight: 600
		box-shadow: 0 8px 24px rgba(0, 0, 0, .25)
		will-change: transform
		white-space: nowrap
		overflow: hidden
		text-overflow: ellipsis
		cursor: grabbing

	.column-drag-ghost--rejected
		border-color: var(--btn-peligro-borde)
		background: var(--btn-peligro-fondo)
		color: var(--btn-peligro-texto)

	.column-drag-line
		position: fixed
		top: 0
		left: 0
		width: 2px
		border-radius: 2px
		background: var(--color-primary)
		box-shadow: 0 0 0 3px rgba(0, 123, 255, .25)
		will-change: transform

	.column-drag-block
		position: fixed
		top: 0
		left: 0
		border: 2px solid var(--color-primary)
		border-radius: 8px
		background: rgba(0, 123, 255, .08)
		will-change: transform

	.column-resize-bubble
		position: fixed
		top: 0
		left: 0
		padding: 4px 10px
		border-radius: 8px
		background: var(--color-primary)
		color: #fff
		font-size: 13px
		font-weight: 700
		font-variant-numeric: tabular-nums
		box-shadow: 0 4px 12px rgba(0, 0, 0, .25)
		will-change: transform

// Mientras dura un gesto: cursor "agarrando" en todo y sin selección de texto.
body.column-dragging, body.column-dragging *
	cursor: grabbing !important
	user-select: none !important
	-webkit-user-select: none !important
</style>
