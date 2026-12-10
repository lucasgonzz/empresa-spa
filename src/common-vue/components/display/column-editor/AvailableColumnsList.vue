<template>
	<!--
		Lista lateral "Propiedades disponibles": las propiedades que NO están en la tabla. Se agarran con el
		mouse (manito) y se arrastran a la tabla para sumarlas; una columna de la tabla que se suelta sobre
		esta lista se saca. Si la columna no se puede sacar (acciones, bloqueadas) la lista se pone en rojo.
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
				<template v-for="group in groups">
					<h6
					v-if="group.label"
					:key="'title-' + group.label"
					class="available-columns__group">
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
				</template>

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

			<footer
			v-if="accepting || rejecting"
			class="available-columns__drop-hint">
				<template v-if="rejecting">Esta columna no se puede sacar</template>
				<template v-else>Soltá para sacarla de la tabla</template>
			</footer>
		</div>
	</aside>
</template>
<script>
import { available_columns } from '@/common-vue/helpers/column_editing'

/**
 * Lista lateral de propiedades disponibles (las que no están en la tabla).
 *
 * Props:
 *  - rows: filas de la preferencia en edición.
 *  - accepting: true cuando se está arrastrando sobre la lista una columna que se puede sacar.
 *  - rejecting: true cuando se está arrastrando sobre la lista una columna que NO se puede sacar.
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
		 * Propiedades filtradas y agrupadas: primero las propias; después una sección por relación.
		 *
		 * @returns {{label: string|null, items: Object[]}[]}
		 */
		groups() {
			let groups = []
			let by_label = {}
			available_columns(this.rows, this.search_text).forEach(function (item) {
				let name = item.group_label || ''
				if (!by_label[name]) {
					by_label[name] = { label: item.group_label, items: [] }
					groups.push(by_label[name])
				}
				by_label[name].items.push(item)
			})
			return groups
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

	.available-columns__group
		margin: 10px 4px 4px
		color: var(--color-text-secondary)
		font-size: .72rem
		font-weight: 600
		text-transform: uppercase
		letter-spacing: .03em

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

	.available-columns__drop-hint
		flex: 0 0 auto
		padding: 10px 12px
		border-top: 1px solid var(--color-border)
		font-size: 13px
		font-weight: 600
		text-align: center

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
</style>
