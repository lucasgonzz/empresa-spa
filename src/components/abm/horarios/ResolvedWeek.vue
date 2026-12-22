<template>
	<div class="business-hours-week">
		<h5>Así queda tu semana</h5>
		<p class="business-hours-week__note">Muestra lo último que guardaste.</p>

		<div v-for="day in ordered_week" :key="day.dia" class="business-hours-week__row">
			<span>{{ day.dia_label }}</span>
			<span class="business-hours-week__hours">{{ day_text(day) }}</span>
		</div>

		<p v-if="has_data" class="business-hours-week__note">
			Para los empleados con «Sólo dentro del horario laboral», un día sin cargar cuenta como cerrado.
		</p>
		<p class="business-hours-week__note">Si cerrás a la medianoche, poné 23:59.</p>
	</div>
</template>
<script>
/**
 * La semana tal como la resolvió la API (es la que lee el agente). Sólo lectura.
 */
export default {
	props: {
		/* Siete días: [{dia, dia_label, estado, rangos}]. */
		week: { type: Array, default: () => [] },
		/* ¿El negocio tiene algún horario guardado? */
		has_data: { type: Boolean, default: false },
	},
	computed: {
		/**
		 * La semana de lunes a domingo, como el selector de días (la API la manda desde el domingo, que es
		 * `dia_semana` 0). Ordena una copia: la prop no se toca.
		 *
		 * @returns {Array}
		 */
		ordered_week() {
			return this.week.slice().sort(function (a, b) {
				return (a.dia_semana + 6) % 7 - (b.dia_semana + 6) % 7
			})
		},
	},
	methods: {
		/**
		 * Texto de un día: sus horarios, «Cerrado» o «Sin cargar».
		 *
		 * @param {Object} day Día de la semana resuelta.
		 * @returns {string}
		 */
		day_text(day) {
			if (day.estado === 'sin_configurar') {
				return 'Sin cargar'
			}
			let ranges = []
			;(day.rangos || []).forEach(function (range) {
				ranges.push(range.desde + ' a ' + range.hasta)
			})
			return ranges.length ? ranges.join(' y ') : 'Cerrado'
		},
	},
}
</script>
<style lang="sass">
.business-hours-week
	background: var(--bg-section)
	border: 1px solid var(--color-border)
	border-radius: 12px
	padding: 12px

.business-hours-week__row
	display: flex
	justify-content: space-between
	gap: 12px
	padding: 4px 0
	border-bottom: 1px solid var(--color-border-secondary)

.business-hours-week__hours
	text-align: right

.business-hours-week__note
	color: var(--color-text-secondary)
	margin: 8px 0 0
</style>
