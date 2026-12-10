<template>
	<!--
		Controles que aparecen DENTRO de cada encabezado cuando la tabla está en modo edición:
		el interruptor de salto de línea (a la izquierda del borde) y la manija para cambiar el ancho
		(en el borde derecho de la columna). Los dos frenan el pointerdown para que no arranque el
		arrastre de la columna entera.
	-->
	<span class="header-edit-controls">
		<button
		type="button"
		class="column-edit-control header-edit-controls__wrap"
		:class="{ 'header-edit-controls__wrap--active': wrap_content }"
		:aria-pressed="wrap_content ? 'true' : 'false'"
		:title="wrap_content ? 'Salto de línea: sí (el contenido pasa a varias líneas)' : 'Salto de línea: no (el contenido se corta con …)'"
		:data-testid="'column-wrap-toggle-' + column_key"
		@pointerdown.stop
		@click.stop="$emit('toggle_wrap')">
			<i class="bi bi-text-wrap"></i>
		</button>

		<span
		class="column-edit-control header-edit-controls__resize"
		role="separator"
		aria-orientation="vertical"
		title="Tirá del borde para cambiar el ancho"
		:data-testid="'column-resize-handle-' + column_key"
		@pointerdown.stop.prevent="$emit('resize_start', $event)"></span>
	</span>
</template>
<script>
/**
 * Controles de edición de un encabezado de tabla.
 *
 * Props:
 *  - column_key: key de la columna (sólo para los data-testid).
 *  - wrap_content: true si la columna tiene salto de línea activado.
 * Eventos:
 *  - toggle_wrap: se tocó el interruptor de salto de línea.
 *  - resize_start(PointerEvent): se apretó la manija del borde.
 */
export default {
	props: {
		column_key: {
			type: String,
			default: '',
		},
		wrap_content: {
			type: Boolean,
			default: false,
		},
	},
}
</script>
<style lang="sass">
.header-edit-controls
	display: contents

	// Interruptor de salto de línea: va SUPERPUESTO al título (no ocupa lugar en la fila), así en una columna angosta
	// el nombre se sigue reconociendo (cortado con "…"). Aparece al pasar por el título y se queda visible si está activo.
	// Se posiciona contra .cont-th (position: relative), a la izquierda de la manija del borde derecho.
	.header-edit-controls__wrap
		position: absolute
		top: 50%
		right: 12px
		transform: translateY(-50%)
		z-index: 2
		display: inline-flex
		align-items: center
		justify-content: center
		width: 26px
		height: 26px
		padding: 0
		border: 1px solid currentColor
		border-radius: 8px
		// Fondo del encabezado (sólido): superpuesto al título, el texto de abajo no tiene que pisar el ícono.
		background: var(--bg-table-header, #2C2C2C)
		// Hereda el color del título (claro sobre el encabezado oscuro de las dos tablas).
		color: inherit
		font-size: 15px
		line-height: 1
		cursor: pointer
		opacity: 0
		transition: opacity .15s ease, background-color .15s ease, border-color .15s ease

		&:hover, &:focus-visible
			background: #4a4a4a

	// Activo y sin el mouse encima: una insignia compacta, para tapar lo menos posible del título.
	.header-edit-controls__wrap--active
		opacity: 1
		width: 20px
		height: 20px
		font-size: 12px
		background: var(--color-primary)
		border-color: var(--color-primary)
		color: #fff

	// Manija del borde derecho: franja de 8 px (20 px con puntero grueso) que cubre todo el alto del th.
	.header-edit-controls__resize
		position: absolute
		top: 0
		right: 0
		bottom: 0
		width: 8px
		cursor: col-resize
		touch-action: none
		z-index: 3
		// Línea que se marca al pasar el mouse, para que se vea dónde se agarra.
		&::after
			content: ''
			position: absolute
			top: 6px
			bottom: 6px
			right: 2px
			width: 2px
			border-radius: 2px
			background: currentColor
			opacity: .45
			transition: background-color .15s ease, transform .15s ease, opacity .15s ease

		&:hover::after
			background: var(--color-primary)
			opacity: 1
			transform: scaleX(1.6)

	@media (pointer: coarse)
		.header-edit-controls__resize
			width: 20px
		.header-edit-controls__wrap
			opacity: 1

// El interruptor se ve al pasar el mouse por el encabezado.
th:hover .header-edit-controls__wrap
	opacity: 1

// Con el mouse en el encabezado el interruptor vuelve a su tamaño normal (más fácil de tocar) y se lee sobre el título.
th:hover .header-edit-controls__wrap--active
	width: 26px
	height: 26px
	font-size: 15px

@media (prefers-reduced-motion: reduce)
	.header-edit-controls .header-edit-controls__wrap, .header-edit-controls .header-edit-controls__resize::after
		transition: none
</style>
