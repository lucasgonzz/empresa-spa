<template>
	<div class="business-hours-day">
		<div class="business-hours-day__header">
			<strong>{{ label }}</strong>
			<b-button
			v-if="can_edit"
			class="btn-modulo btn-modulo--fila"
			variant="outline-danger"
			@click="$emit('remove_day')">Quitar día</b-button>
		</div>

		<p v-if="!day.rangos.length" class="business-hours-day__closed">Cerrado</p>

		<div v-for="(range, index) in day.rangos" :key="index" class="business-hours-day__range">
			<template v-if="can_edit">
				<input
				v-model="range.desde"
				type="time"
				class="form-control business-hours-day__time"
				:aria-label="label + ': desde'">
				<span>a</span>
				<input
				v-model="range.hasta"
				type="time"
				class="form-control business-hours-day__time"
				:aria-label="label + ': hasta'">
				<b-button
				class="btn-modulo btn-modulo--fila"
				variant="outline-secondary"
				:aria-label="'Quitar horario de ' + label"
				@click="$emit('remove_range', index)">Quitar</b-button>
			</template>
			<span v-else>{{ range.desde }} a {{ range.hasta }}</span>
		</div>

		<b-button
		v-if="can_edit"
		class="btn-modulo btn-modulo--fila"
		variant="outline-primary"
		@click="$emit('add_range')">Agregar horario</b-button>
	</div>
</template>
<script>
/**
 * Tarjeta de un día en ABM > Horarios: sus horarios (desde / hasta). Sin horarios, el día está cerrado.
 *
 * Los campos escriben directo sobre `day.rangos` (el objeto es del orquestador); agregar y quitar se piden
 * con eventos: `add_range`, `remove_range(index)` y `remove_day`.
 */
export default {
	props: {
		/* {dia, rangos: [{desde, hasta}]}. */
		day: { type: Object, required: true },
		/* Nombre visible del día. */
		label: { type: String, default: '' },
		can_edit: { type: Boolean, default: false },
	},
}
</script>
<style lang="sass">
.business-hours-day
	background: var(--bg-card)
	border: 1px solid var(--color-border)
	border-radius: 12px
	padding: 12px
	margin-bottom: 12px

.business-hours-day__header
	display: flex
	align-items: center
	justify-content: space-between
	gap: 8px
	margin-bottom: 8px

.business-hours-day__closed
	color: var(--color-text-secondary)
	margin-bottom: 8px

.business-hours-day__range
	display: flex
	align-items: center
	gap: 8px
	margin-bottom: 8px

// min-width 0 deja que los dos campos se achiquen en un teléfono sin que la tarjeta scrollee de costado.
.business-hours-day__time
	flex: 1 1 0
	min-width: 0
</style>
