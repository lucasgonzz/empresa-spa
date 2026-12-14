<template>
	<!--
		Lista lateral "Propiedades disponibles": las propiedades que NO están en la tabla. Se agarran con el
		mouse (manito) y se arrastran a la tabla para sumarlas; una columna de la tabla que se suelta sobre
		esta lista se saca. Si la columna no se puede sacar (acciones, bloqueadas) la lista se pone en rojo.
		Las propiedades se organizan en tarjetas por grupo (los mismos de la ficha) y los bloques de relación
		(Cliente, Proveedor...) van cada uno en su tarjeta. Desde que se empieza a mover una columna DE LA TABLA,
		una capa sobre la lista avisa que se puede soltar ahí para sacarla (tacho) o que no se puede (candado).
		El contenedor mide lo mismo que la tabla (stretch) y la lista interna scrollea por su cuenta.
	-->
	<aside
	class="available-columns"
	:class="{
		'available-columns--accepting': accepting,
		'available-columns--rejecting': rejecting,
	}"
	data-testid="available-columns-list">
		<div class="available-columns__inner">
			<header class="available-columns__header">
				<h6 class="available-columns__title">
					Propiedades disponibles
					<span class="available-columns__count">{{ total_count }}</span>
				</h6>
				<input
				v-model="search_text"
				type="search"
				class="available-columns__search"
				placeholder="Buscar propiedad"
				autocomplete="off"
				data-testid="available-columns-search">
			</header>

			<div class="available-columns__scroll">
				<section
				v-for="group in groups"
				:key="group.id"
				class="available-columns__card"
				:data-testid="'available-columns-card-' + group.id">
					<h6
					v-if="group.label"
					class="available-columns__card-title"
					:title="group.label">
						{{ group.label }}
					</h6>
					<div
					v-for="item in group.items"
					:key="item.key"
					class="available-columns__item"
					:title="'Arrastrá «' + item.label + '» a la tabla para agregarla'"
					:data-testid="'available-column-' + item.key"
					@pointerdown="on_item_pointerdown($event, item)">
						<i class="bi bi-grip-vertical"></i>
						<span class="available-columns__label">{{ item.label }}</span>
					</div>
				</section>

				<p
				v-if="!total_count"
				class="available-columns__empty">
					Ya están todas en la tabla
				</p>
				<p
				v-else-if="!groups.length"
				class="available-columns__empty">
					Ninguna coincide con la búsqueda
				</p>
			</div>

			<!--
				Zona para sacar columnas: capa sobre la lista (no cambia el layout ni tapa los clics: no atrapa el
				puntero porque el destino es toda la lista). Sólo existe mientras se arrastra una columna de la tabla.
			-->
			<div
			v-if="removal_hint !== 'none'"
			class="available-columns__removal-zone"
			:class="{
				'available-columns__removal-zone--blocked': is_removal_blocked,
				'available-columns__removal-zone--over': is_removal_over,
			}"
			data-testid="available-columns-removal-zone"
			:data-removal-hint="removal_hint">
				<i :class="['bi', is_removal_blocked ? 'bi-lock' : 'bi-trash']"></i>
				<span class="available-columns__removal-text">{{ removal_text }}</span>
			</div>
		</div>
	</aside>
</template>
<script>
import { available_columns, available_column_groups } from '@/common-vue/helpers/column_editing'

/**
 * Lista lateral de propiedades disponibles (las que no están en la tabla).
 *
 * Props:
 *  - rows: filas de la preferencia en edición.
 *  - accepting: true cuando se está arrastrando sobre la lista una columna que se puede sacar.
 *  - rejecting: true cuando se está arrastrando sobre la lista una columna que NO se puede sacar.
 *  - removal_hint: cartel de la zona para sacar columnas: 'none' (sin cartel, por defecto), 'remove', 'remove_over',
 *    'blocked' o 'blocked_over' (ver column_removal_hint en helpers/column_editing.js).
 * Eventos:
 *  - drag_start(PointerEvent, item): se apretó una propiedad ({key, label, group_label}).
 */
export default {
	props: {
		rows: {
			type: Array,
			default() {
				return []
			},
		},
		accepting: {
			type: Boolean,
			default: false,
		},
		rejecting: {
			type: Boolean,
			default: false,
		},
		removal_hint: {
			type: String,
			default: 'none',
		},
	},
	data() {
		return {
			// Texto del buscador de la lista (sin mayúsculas ni tildes al comparar).
			search_text: '',
		}
	},
	computed: {
		/**
		 * Cantidad total de propiedades que no están en la tabla (sin filtro).
		 *
		 * @returns {number}
		 */
		total_count() {
			return available_columns(this.rows, '').length
		},
		/**
		 * Propiedades filtradas y organizadas en tarjetas: una por grupo de propiedades y una por bloque de relación.
		 *
		 * @returns {{id: string, label: string|null, items: Object[]}[]}
		 */
		groups() {
			return available_column_groups(this.rows, this.search_text)
		},
		/**
		 * Si el cartel de la zona es el de "esta columna no se puede sacar" (candado).
		 *
		 * @returns {boolean}
		 */
		is_removal_blocked() {
			return this.removal_hint === 'blocked' || this.removal_hint === 'blocked_over'
		},
		/**
		 * Si el puntero está sobre la lista (la zona se resalta).
		 *
		 * @returns {boolean}
		 */
		is_removal_over() {
			return this.removal_hint === 'remove_over' || this.removal_hint === 'blocked_over'
		},
		/**
		 * Texto de la zona según el cartel: invita a soltar ahí y, encima de la lista, confirma que se suelta.
		 *
		 * @returns {string}
		 */
		removal_text() {
			if (this.is_removal_blocked) {
				return 'Esta columna no se puede sacar'
			}
			return this.is_removal_over ? 'Soltá para sacarla de la tabla' : 'Soltala acá para sacarla de la tabla'
		},
	},
	methods: {
		/**
		 * Apretó una propiedad: arranca el arrastre (lo resuelve el host con el controlador).
		 *
		 * @param {PointerEvent} event Evento pointerdown.
		 * @param {Object} item Propiedad apretada.
		 * @returns {void}
		 */
		on_item_pointerdown(event, item) {
			if (event.pointerType === 'mouse' && event.button !== 0) {
				return
			}
			// Sin esto el navegador empieza a seleccionar texto o a arrastrar nativamente.
			if (event.pointerType === 'mouse') {
				event.preventDefault()
			}
			this.$emit('drag_start', event, item)
		},
	},
}
</script>
<style lang="sass">
.available-columns
	position: relative
	flex: 0 0 220px
	width: 220px
	min-height: 300px
	margin-top: 15px
	margin-right: 12px
	border: 1px solid var(--color-border)
	border-radius: 12px
	background: var(--bg-card)
	color: var(--color-text-primary)
	transition: border-color .15s ease, box-shadow .15s ease

	// La lista interna ocupa todo el alto del contenedor (que se estira al de la tabla) y scrollea sola.
	.available-columns__inner
		position: absolute
		top: 0
		right: 0
		bottom: 0
		left: 0
		display: flex
		flex-direction: column
		min-height: 0

	.available-columns__header
		flex: 0 0 auto
		padding: 12px 12px 8px
		border-bottom: 1px solid var(--color-border)

	.available-columns__title
		display: flex
		align-items: center
		justify-content: space-between
		margin: 0 0 8px
		font-size: .92rem
		font-weight: 700

	.available-columns__count
		min-width: 24px
		padding: 1px 8px
		border-radius: 999px
		background: var(--bg-section)
		color: var(--color-text-secondary)
		font-size: .75rem
		font-weight: 600
		text-align: center

	.available-columns__search
		width: 100%
		padding: 6px 10px
		border: 1px solid var(--color-border)
		border-radius: 8px
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-size: 13px

	.available-columns__scroll
		flex: 1 1 auto
		min-height: 0
		padding: 8px
		overflow-y: auto

	// Tarjeta de un grupo de propiedades (o de un bloque de relación): título arriba y las propiedades adentro.
	.available-columns__card
		margin-bottom: 10px
		padding: 8px 8px 2px
		border: 1px solid var(--color-border)
		border-radius: 12px
		background: var(--bg-section)

	// Título del grupo: chico y en mayúsculas; los largos cortan con puntos suspensivos y no desbordan la tarjeta.
	.available-columns__card-title
		margin: 2px 2px 8px
		overflow: hidden
		color: var(--color-text-secondary)
		font-size: .72rem
		font-weight: 600
		text-overflow: ellipsis
		text-transform: uppercase
		letter-spacing: .03em
		white-space: nowrap

	// Cada propiedad: la manito indica que se agarra.
	.available-columns__item
		display: flex
		align-items: center
		gap: 6px
		margin-bottom: 6px
		padding: 8px 10px
		border: 1px solid var(--color-border)
		border-radius: 10px
		background: var(--bg-card)
		font-size: 14px
		cursor: grab
		touch-action: pan-y
		user-select: none
		transition: border-color .15s ease, background-color .15s ease

		&:hover
			border-color: var(--color-primary)
			background: var(--bg-hover)

	.available-columns__label
		flex: 1 1 auto
		min-width: 0
		overflow: hidden
		text-overflow: ellipsis
		white-space: nowrap

	.available-columns__empty
		margin: 16px 6px
		color: var(--color-text-secondary)
		font-size: 13px
		text-align: center

	// Zona para sacar columnas: capa sobre toda la lista. No atrapa el puntero (pointer-events) porque el destino
	// del soltar es la lista entera. Entra con una animación de opacidad y desplazamiento (sólo transform y opacity).
	.available-columns__removal-zone
		position: absolute
		top: 8px
		right: 8px
		bottom: 8px
		left: 8px
		z-index: 2
		display: flex
		flex-direction: column
		align-items: center
		justify-content: center
		gap: 10px
		padding: 16px
		border: 2px dashed var(--color-border)
		border-radius: 12px
		background: var(--bg-card)
		color: var(--color-text-secondary)
		font-size: 14px
		font-weight: 600
		text-align: center
		opacity: .94
		pointer-events: none
		animation: available-columns-zone-in .15s ease

		.bi
			font-size: 2.4rem
			line-height: 1

	// El puntero está sobre la lista y se puede sacar: resaltada.
	.available-columns__removal-zone--over
		border-color: var(--color-primary)
		background: var(--bg-hover)
		color: var(--color-text-primary)
		opacity: 1

		.bi
			color: var(--color-primary)

	// No se puede sacar (acciones, bloqueadas): candado tenue; en rojo cuando el puntero está encima.
	.available-columns__removal-zone--blocked.available-columns__removal-zone--over
		border-color: var(--btn-peligro-borde)
		background: var(--btn-peligro-fondo)
		color: var(--btn-peligro-texto)

		.bi
			color: var(--btn-peligro-texto)

@keyframes available-columns-zone-in
	from
		opacity: 0
		transform: scale(.98)
	to
		opacity: .94
		transform: scale(1)

// Destino válido para sacar una columna.
.available-columns--accepting
	border-color: var(--color-primary)
	box-shadow: 0 0 0 3px rgba(0, 123, 255, .2)

// Destino que rechaza la columna (acciones y bloqueadas).
.available-columns--rejecting
	border-color: var(--btn-peligro-borde)
	background: var(--btn-peligro-fondo)
	color: var(--btn-peligro-texto)
	box-shadow: 0 0 0 3px rgba(180, 68, 63, .2)

// Tablet: la lista más angosta para no tapar la tabla.
@media (max-width: 1024px)
	.available-columns
		flex-basis: 180px
		width: 180px

@media (prefers-reduced-motion: reduce)
	.available-columns, .available-columns .available-columns__item
		transition: none

	.available-columns .available-columns__removal-zone
		animation: none
</style>
