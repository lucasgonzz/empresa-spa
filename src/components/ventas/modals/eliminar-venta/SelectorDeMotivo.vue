<template>
	<!--
		Lista de motivos de eliminación en radios apilados, más "Otro motivo" con un cuadro de texto.

		No guarda estado propio: recibe la selección y el texto por props y avisa los cambios con
		`update:seleccion` y `update:texto` (los dos se pueden usar con `.sync`).
	-->
	<div class="selector-de-motivo">

		<label
		v-for="motivo in motivos"
		:key="motivo.id"
		class="selector-de-motivo__opcion"
		:class="{'selector-de-motivo__opcion--activa': seleccion === motivo.id}">
			<input
			type="radio"
			name="motivo-eliminacion"
			:data-testid="'motivo-eliminacion-'+motivo.id"
			:checked="seleccion === motivo.id"
			@change="elegir(motivo.id)">
			<span>{{ motivo.name }}</span>
		</label>

		<label
		class="selector-de-motivo__opcion"
		:class="{'selector-de-motivo__opcion--activa': es_otro}">
			<input
			type="radio"
			name="motivo-eliminacion"
			data-testid="motivo-eliminacion-otro"
			:checked="es_otro"
			@change="elegir(opcion_otro)">
			<span>Otro motivo</span>
		</label>

		<!-- El texto libre sólo aparece con "Otro motivo"; la API lo recorta a 255 caracteres. -->
		<textarea
		v-if="es_otro"
		class="form-control selector-de-motivo__texto"
		data-testid="motivo-eliminacion-texto"
		maxlength="255"
		rows="3"
		placeholder="Escribí por qué eliminás la venta"
		:value="texto"
		@input="$emit('update:texto', $event.target.value)"></textarea>

	</div>
</template>
<script>
import { OPCION_OTRO_MOTIVO } from '@/utils/ventas_eliminadas_y_devoluciones'
export default {
	name: 'SelectorDeMotivo',
	props: {
		// Motivos del negocio ({id, name}) que se ofrecen como radios.
		motivos: {
			type: Array,
			default: () => [],
		},
		// Selección actual: id de un motivo, 'otro' o null.
		seleccion: {
			default: null,
		},
		// Texto escrito para "Otro motivo".
		texto: {
			type: String,
			default: '',
		},
	},
	data() {
		return {
			// Valor que identifica a "Otro motivo" en la selección.
			opcion_otro: OPCION_OTRO_MOTIVO,
		}
	},
	computed: {
		/**
		 * true cuando está elegido "Otro motivo".
		 *
		 * @returns {boolean}
		 */
		es_otro() {
			return this.seleccion === OPCION_OTRO_MOTIVO
		},
	},
	methods: {
		/**
		 * Avisa la opción elegida al orquestador.
		 *
		 * @param {number|string} valor Id del motivo o 'otro'.
		 * @returns {void}
		 */
		elegir(valor) {
			this.$emit('update:seleccion', valor)
		},
	},
}
</script>
<style lang="sass">
.selector-de-motivo
	display: flex
	flex-direction: column
	gap: 6px

	&__opcion
		display: flex
		align-items: center
		gap: 10px
		margin: 0
		padding: 8px 12px
		border-radius: 10px
		border: 1px solid var(--color-border-secondary)
		background: var(--bg-card)
		color: var(--color-text-primary)
		cursor: pointer
		overflow-wrap: anywhere
		input
			flex: 0 0 auto
			margin: 0
		&:hover
			background: var(--bg-hover)
		&--activa
			border-color: var(--color-primary)
			background: var(--bg-section)

	&__texto
		width: 100%
		resize: vertical
		background: var(--bg-card)
		color: var(--color-text-primary)
</style>
