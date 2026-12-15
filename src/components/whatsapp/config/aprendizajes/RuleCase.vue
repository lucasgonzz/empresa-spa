<template>
	<div class="learning-case">
		<!-- Mensaje del cliente que originó la respuesta (si se guardó). -->
		<p
		v-if="item.customer_text"
		class="learning-case__customer">
			<i class="bi bi-person"></i>
			Cliente: {{ item.customer_text }}
		</p>
		<div class="learning-case__pair">
			<div class="learning-case__side">
				<span class="learning-case__label">
					Antes (el agente)
				</span>
				<p>{{ item.agent_text }}</p>
			</div>
			<div class="learning-case__side learning-case__side--after">
				<span class="learning-case__label">
					Después ({{ etiqueta_del_despues }})
				</span>
				<p>{{ item.human_text }}</p>
			</div>
		</div>
		<small class="text-muted">
			{{ quien }} · {{ cuando }}
		</small>
	</div>
</template>
<script>
import moment from 'moment'

/**
 * Un caso «antes / después» de una corrección hecha al agente de WhatsApp: lo que dijo el agente y lo que
 * escribió la persona, con quién lo corrigió y cuándo. Lo usan las propuestas y las reglas activas.
 */
export default {
	props: {
		// Corrección: { agent_text, human_text, customer_text, kind, created_by: { name }, created_at }.
		item: {
			type: Object,
			required: true,
		},
	},
	computed: {
		/**
		 * Qué es el «después» según cómo se corrigió.
		 *
		 * @returns {string}
		 */
		etiqueta_del_despues() {
			if (this.item.kind == 'correccion') {
				return 'cómo tendría que ser'
			}
			return this.item.kind == 'descarte' ? 'lo que respondió la persona' : 'lo que se envió'
		},
		/**
		 * Quién hizo la corrección.
		 *
		 * @returns {string}
		 */
		quien() {
			return this.item.created_by && this.item.created_by.name ? this.item.created_by.name : 'Alguien del equipo'
		},
		/**
		 * Cuándo se hizo, en formato corto.
		 *
		 * @returns {string}
		 */
		cuando() {
			return this.item.created_at ? moment(this.item.created_at).format('DD/MM/YYYY HH:mm') : ''
		},
	},
}
</script>
<style lang="sass">
.learning-case
	border: 1px solid #e9ecf4
	border-radius: 10px
	padding: 10px 12px
	margin-top: 8px
	background: #fbfcff
	p
		margin: 2px 0 0
		white-space: pre-wrap
		word-break: break-word
	&__customer
		font-size: .85rem
		color: #667086
	&__pair
		display: flex
		gap: 10px
		margin: 6px 0
	&__side
		flex: 1
		min-width: 0
	&__label
		font-size: .72rem
		font-weight: 700
		text-transform: uppercase
		color: #8993aa
@media (max-width: 600px)
	.learning-case__pair
		flex-direction: column
</style>
