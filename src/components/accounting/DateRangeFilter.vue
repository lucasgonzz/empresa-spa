<template>
	<div class="contab-rango">

		<b-form-group
		class="contab-rango__campo"
		label="Desde">
			<b-form-input
			v-model="desde_local"
			type="date"
			data-testid="contabilidad-rango-desde"></b-form-input>
		</b-form-group>

		<b-form-group
		class="contab-rango__campo"
		label="Hasta">
			<b-form-input
			v-model="hasta_local"
			type="date"
			data-testid="contabilidad-rango-hasta"></b-form-input>
		</b-form-group>

		<div class="contab-rango__acciones">
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="contabilidad-rango-aplicar"
			:disabled="!rango_valido"
			@click="aplicar">
				Ver
			</b-button>

			<!-- Atajos: los rangos que más se piden, para no tipear las fechas. -->
			<b-button
			variant="outline-secondary"
			class="btn-modulo"
			@click="elegir_atajo('este_mes')">
				Este mes
			</b-button>
			<b-button
			variant="outline-secondary"
			class="btn-modulo"
			@click="elegir_atajo('mes_anterior')">
				Mes anterior
			</b-button>
			<b-button
			variant="outline-secondary"
			class="btn-modulo"
			@click="elegir_atajo('este_anio')">
				Este año
			</b-button>
		</div>

		<small
		v-if="!rango_valido"
		class="contab-rango__aviso">
			La fecha «Desde» no puede ser posterior a «Hasta».
		</small>

	</div>
</template>
<script>
import moment from 'moment'

/* Formato de fecha que intercambian la SPA y la API. */
const FORMATO_FECHA = 'YYYY-MM-DD'

/*
	Rango de fechas compartido por el libro diario, el mayor y sumas y saldos. El rango vive en el
	store (`accounting/set_rango`): se elige una vez y las tres pantallas lo respetan, así los
	números de una pantalla siempre se pueden cotejar con los de la otra.

	Eventos:
	- aplicar: el rango quedó guardado en el store; quien lo muestra vuelve a pedir sus datos.
*/
export default {
	data() {
		return {
			/* Valor de los inputs (todavía sin aplicar). */
			desde_local: this.$store.state.accounting.desde,
			hasta_local: this.$store.state.accounting.hasta,
		}
	},
	computed: {
		/**
		 * ¿Las dos fechas están cargadas y "desde" no es posterior a "hasta"?
		 *
		 * @returns {Boolean}
		 */
		rango_valido() {
			return !!this.desde_local && !!this.hasta_local && this.desde_local <= this.hasta_local
		},
	},
	methods: {
		/**
		 * Guarda el rango en el store y avisa para que se recarguen los datos.
		 *
		 * @returns {void}
		 */
		aplicar() {
			if (!this.rango_valido) {
				return
			}
			this.$store.commit('accounting/set_rango', { desde: this.desde_local, hasta: this.hasta_local })
			this.$emit('aplicar')
		},
		/**
		 * Completa las fechas con un rango habitual y lo aplica.
		 *
		 * @param {String} atajo 'este_mes' | 'mes_anterior' | 'este_anio'
		 * @returns {void}
		 */
		elegir_atajo(atajo) {
			let hoy = moment()
			if (atajo == 'este_mes') {
				this.desde_local = hoy.clone().startOf('month').format(FORMATO_FECHA)
				this.hasta_local = hoy.format(FORMATO_FECHA)
			} else if (atajo == 'mes_anterior') {
				let anterior = hoy.clone().subtract(1, 'month')
				this.desde_local = anterior.clone().startOf('month').format(FORMATO_FECHA)
				this.hasta_local = anterior.clone().endOf('month').format(FORMATO_FECHA)
			} else {
				this.desde_local = hoy.clone().startOf('year').format(FORMATO_FECHA)
				this.hasta_local = hoy.format(FORMATO_FECHA)
			}
			this.aplicar()
		},
	},
}
</script>
<style lang="sass">
.contab-rango
	display: flex
	flex-wrap: wrap
	align-items: flex-end
	gap: 0 12px
	margin-bottom: 8px

	&__campo
		flex: 0 1 170px
		min-width: 140px

	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-bottom: 1rem

	&__aviso
		flex: 1 0 100%
		margin-bottom: 8px
		color: var(--color-text-danger-strong, #9c3a36)

// Teléfono: filtros apilados, cada campo ocupa todo el ancho.
@media (max-width: 575.98px)
	.contab-rango
		&__campo
			flex: 1 0 100%
</style>
