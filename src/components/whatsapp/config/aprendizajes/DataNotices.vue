<template>
	<section
	v-if="notices.length || failed.length"
	class="learning-block">
		<h3>
			Avisos
		</h3>

		<!-- Datos que el agente dijo mal: se corrigen en el sistema, no con una regla. -->
		<article
		v-for="item in notices"
		:key="'dato-' + item.id"
		class="learning-rule">
			<p class="learning-rule__text">
				<i class="bi bi-exclamation-triangle"></i>
				{{ item.data_notice }}
			</p>
			<rule-case :item="item"></rule-case>
			<div class="learning-rule__actions">
				<b-button
				size="sm"
				variant="outline-primary"
				@click="$emit('resolve', item)">
					Ya lo corregí
				</b-button>
			</div>
		</article>

		<!-- Correcciones que la IA no pudo procesar: se reintentan. -->
		<article
		v-for="item in failed"
		:key="'error-' + item.id"
		class="learning-rule">
			<p class="learning-rule__text">
				<i class="bi bi-arrow-repeat"></i>
				Una corrección quedó sin procesar: {{ motivo(item) }}
			</p>
			<rule-case :item="item"></rule-case>
			<div class="learning-rule__actions">
				<b-button
				size="sm"
				variant="outline-primary"
				@click="$emit('retry', item)">
					Reintentar
				</b-button>
			</div>
		</article>
	</section>
</template>
<script>
import RuleCase from '@/components/whatsapp/config/aprendizajes/RuleCase'

/**
 * Avisos de la pantalla de aprendizajes: datos que el agente dijo mal («corregí este dato en el sistema») con
 * «Ya lo corregí», y correcciones que la IA no pudo procesar con «Reintentar». Emite `resolve` y `retry`.
 */
export default {
	components: { RuleCase },
	props: {
		// Correcciones clasificadas como dato, sin resolver.
		notices: {
			type: Array,
			default: () => [],
		},
		// Correcciones en error o sin procesar.
		unprocessed: {
			type: Array,
			default: () => [],
		},
	},
	computed: {
		/**
		 * Correcciones que de verdad fallaron o quedaron trabadas: las `pendiente` recién creadas se están
		 * por analizar y no son un error.
		 *
		 * @returns {Array}
		 */
		failed() {
			return this.unprocessed.filter(item => item.status != 'pendiente')
		},
	},
	methods: {
		/**
		 * Motivo legible de una corrección sin procesar.
		 *
		 * @param {Object} item Corrección.
		 * @returns {string}
		 */
		motivo(item) {
			if (item.distill_error == 'saldo_agotado') {
				return 'se agotó el saldo de IA del mes.'
			}
			if (item.distill_error == 'sin_configurar') {
				return 'no hay una IA configurada.'
			}
			return 'la IA no pudo analizarla.'
		},
	},
}
</script>
