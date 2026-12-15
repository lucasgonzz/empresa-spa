<template>
	<section class="learning-block">
		<h3>
			Reglas activas ({{ activas_count }} de {{ tope }})
		</h3>
		<p
		v-if="!rules.length"
		class="learning-block__empty">
			Todavía no aceptaste ninguna regla. Las que aceptes las sigue el agente desde su próxima respuesta.
		</p>
		<article
		v-for="rule in rules"
		:key="rule.id"
		class="learning-rule">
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
				<div class="learning-rule__actions">
					<b-button
					size="sm"
					variant="outline-secondary"
					@click="empezar_edicion(rule)">
						Editar
					</b-button>
					<b-button
					size="sm"
					variant="outline-danger"
					@click="$emit('deactivate', rule)">
						Desactivar
					</b-button>
				</div>
			</div>
		</article>

		<!-- Reglas desactivadas o rechazadas: plegadas, con «Reactivar». -->
		<div v-if="inactive_rules.length">
			<b-button
			variant="link"
			class="learning-block__toggle"
			@click="ver_inactivas = !ver_inactivas">
				{{ ver_inactivas ? 'Ocultar' : 'Ver' }} reglas desactivadas o rechazadas ({{ inactive_rules.length }})
			</b-button>
			<div v-if="ver_inactivas">
				<article
				v-for="rule in inactive_rules"
				:key="rule.id"
				class="learning-rule learning-rule--inactive">
					<p class="learning-rule__text">
						{{ rule.text }}
					</p>
					<span class="learning-rule__times">
						{{ rule.status == 'rechazada' ? 'Rechazada' : 'Desactivada' }}
						<template v-if="rule.times_corrected > 1">
							· lo corregiste {{ rule.times_corrected }} veces
						</template>
					</span>
					<div class="learning-rule__actions">
						<b-button
						size="sm"
						variant="outline-primary"
						@click="$emit('reactivate', rule)">
							Reactivar
						</b-button>
					</div>
				</article>
			</div>
		</div>
	</section>
</template>
<script>
/**
 * Reglas activas (las que el agente sigue) con su contador «X de 30», y las desactivadas o rechazadas plegadas.
 * Emite `deactivate`, `reactivate` y `edit({ rule, text })`; quien las ejecuta es el orquestador (`Index.vue`).
 */
export default {
	props: {
		// Reglas activas.
		rules: {
			type: Array,
			default: () => [],
		},
		// Reglas desactivadas o rechazadas.
		inactive_rules: {
			type: Array,
			default: () => [],
		},
		// Cuántas hay activas.
		activas_count: {
			type: Number,
			default: 0,
		},
		// Tope de reglas activas.
		tope: {
			type: Number,
			default: 30,
		},
	},
	data() {
		return {
			// Id de la regla que se está editando (null = ninguna).
			editing_id: null,
			// Texto en edición.
			draft_text: '',
			// Mostrar las inactivas.
			ver_inactivas: false,
		}
	},
	methods: {
		/**
		 * Entra en edición de una regla con su texto actual.
		 *
		 * @param {Object} rule Regla activa.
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
