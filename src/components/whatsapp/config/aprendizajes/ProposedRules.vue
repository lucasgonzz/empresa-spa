<template>
	<section class="learning-block">
		<h3>
			Reglas propuestas
		</h3>
		<p
		v-if="!rules.length"
		class="learning-block__empty">
			No hay reglas esperando tu decisión.
		</p>
		<article
		v-for="rule in rules"
		:key="rule.id"
		class="learning-rule">
			<!-- Edición del texto de la propuesta antes de aceptarla. -->
			<div v-if="editing_id === rule.id">
				<textarea
				v-model="draft_text"
				class="form-control"
				rows="2"
				maxlength="300"></textarea>
				<div class="learning-rule__actions">
					<b-button
					size="sm"
					variant="primary"
					:disabled="!draft_text.trim()"
					@click="guardar_edicion(rule)">
						Guardar
					</b-button>
					<b-button
					size="sm"
					variant="outline-secondary"
					@click="editing_id = null">
						Cancelar
					</b-button>
				</div>
			</div>
			<div v-else>
				<p class="learning-rule__text">
					{{ rule.text }}
				</p>
				<span
				v-if="rule.times_corrected > 1"
				class="learning-rule__times">
					Lo corregiste {{ rule.times_corrected }} veces
				</span>
				<small
				v-if="rule.proposed_by"
				class="text-muted d-block">
					Propuesta a partir de una corrección de {{ rule.proposed_by.name }}
				</small>
				<rule-case
				v-for="item in rule.cases"
				:key="item.id"
				:item="item"></rule-case>
				<div class="learning-rule__actions">
					<b-button
					size="sm"
					variant="primary"
					@click="$emit('accept', rule)">
						Aceptar
					</b-button>
					<b-button
					size="sm"
					variant="outline-secondary"
					@click="empezar_edicion(rule)">
						Editar
					</b-button>
					<b-button
					size="sm"
					variant="outline-danger"
					@click="$emit('reject', rule)">
						Rechazar
					</b-button>
				</div>
			</div>
		</article>
	</section>
</template>
<script>
import RuleCase from '@/components/whatsapp/config/aprendizajes/RuleCase'

/**
 * Reglas que la IA propuso a partir de las correcciones y esperan la decisión del dueño: se ven con el caso
 * que las originó (antes / después) y se aceptan, editan o rechazan. Emite `accept`, `reject` y
 * `edit({ rule, text })`; quien las ejecuta es el orquestador (`Index.vue`).
 */
export default {
	components: { RuleCase },
	props: {
		// Reglas propuestas (con `cases`, `times_corrected` y `proposed_by`).
		rules: {
			type: Array,
			default: () => [],
		},
	},
	data() {
		return {
			// Id de la regla que se está editando (null = ninguna).
			editing_id: null,
			// Texto en edición.
			draft_text: '',
		}
	},
	methods: {
		/**
		 * Entra en edición de una regla con su texto actual.
		 *
		 * @param {Object} rule Regla propuesta.
		 */
		empezar_edicion(rule) {
			this.editing_id = rule.id
			this.draft_text = rule.text
		},
		/**
		 * Avisa el texto nuevo y sale de la edición.
		 *
		 * @param {Object} rule Regla editada.
		 */
		guardar_edicion(rule) {
			this.$emit('edit', { rule: rule, text: this.draft_text.trim() })
			this.editing_id = null
		},
	},
}
</script>
