<template>
	<div class="resumen-fce">
		<!-- Una tarjeta por alerta: al hacer clic filtra la tabla por esa alerta (otro clic quita el filtro). -->
		<button
		v-for="alerta in alertas"
		:key="alerta"
		type="button"
		class="resumen-fce__tarjeta"
		:class="['resumen-fce__tarjeta--' + tono(alerta), { 'resumen-fce__tarjeta--activa': alerta_activa == alerta }]"
		:data-testid="'fce-resumen-' + alerta"
		@click="$emit('elegir', alerta_activa == alerta ? '' : alerta)">
			<span class="resumen-fce__cantidad">{{ cantidad(alerta) }}</span>
			<span class="resumen-fce__nombre">{{ etiqueta(alerta) }}</span>
			<!-- Un renglón por moneda: nunca se suman pesos con dólares. -->
			<span class="resumen-fce__importe" v-for="linea in importes(alerta)" :key="linea.moneda">
				{{ linea.simbolo }} {{ linea.monto }}
			</span>
		</button>
	</div>
</template>
<script>
import { alertas_del_resumen, etiqueta_de_alerta, importes_de_alerta, tono_de_estado } from '@/utils/facturas_de_credito'
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Las cuatro tarjetas del resumen (`GET api/fce-trackings/summary`): vencen en 7 días, vencidas sin cobrar,
	plazo de aceptación por cumplirse y rechazadas sin nota de crédito.
*/
export default {
	props: {
		// Respuesta del resumen de la API.
		resumen: {
			type: Object,
			default: function() {
				return {}
			},
		},
		// Alerta que filtra la tabla ('' = ninguna).
		alerta_activa: {
			type: String,
			default: '',
		},
	},
	computed: {
		/**
		 * @returns {Array} Claves de las cuatro alertas.
		 */
		alertas() {
			return alertas_del_resumen()
		},
	},
	methods: {
		/**
		 * @param {String} alerta
		 * @returns {String} Nombre de la alerta.
		 */
		etiqueta(alerta) {
			return etiqueta_de_alerta(alerta)
		},
		/**
		 * @param {String} alerta
		 * @returns {String} Tono de color de la tarjeta.
		 */
		tono(alerta) {
			return tono_de_estado(alerta)
		},
		/**
		 * @param {String} alerta
		 * @returns {Number} Cantidad de facturas de esa alerta (0 si todavía no cargó).
		 */
		cantidad(alerta) {
			return this.resumen && this.resumen[alerta] ? Number(this.resumen[alerta].count) || 0 : 0
		},
		/**
		 * @param {String} alerta
		 * @returns {Array} Un renglón por moneda con el importe pendiente ya formateado ({ moneda, simbolo, monto }).
		 */
		importes(alerta) {
			return importes_de_alerta(this.resumen, alerta).map(function(linea) {
				return { moneda: linea.moneda, simbolo: linea.simbolo, monto: formatear_numero(linea.amount, 2, 2) }
			})
		},
	},
}
</script>
<style lang="sass">
.resumen-fce
	display: grid
	grid-template-columns: repeat(4, 1fr)
	gap: 10px
	margin-bottom: 14px

	&__tarjeta
		display: flex
		flex-direction: column
		align-items: flex-start
		gap: 2px
		padding: 10px 12px
		text-align: left
		cursor: pointer
		border: 1px solid var(--color-border, #dee2e6)
		border-radius: 8px
		background: var(--color-surface, #fff)
		color: var(--color-text-primary)

		&--danger
			background: #fdecec

		&--warning
			background: #fff5e0

		&--activa
			border-color: var(--color-primary, #4a6cf7)
			box-shadow: 0 0 0 1px var(--color-primary, #4a6cf7)

	&__cantidad
		font-size: 1.5rem
		font-weight: 600
		line-height: 1.1

	&__nombre
		font-size: .85rem

	&__importe
		font-size: .8rem
		opacity: .8

@media (max-width: 1024px)
	.resumen-fce
		grid-template-columns: repeat(2, 1fr)

@media (max-width: 575px)
	.resumen-fce
		grid-template-columns: 1fr
</style>
