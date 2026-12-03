<template>
	<div class="cc-resultados">

		<!-- Rango de fechas del informe. -->
		<div class="cc-resultados__rango">
			<b-form-group label="Desde">
				<b-form-input
				v-model="desde"
				type="date"
				data-testid="centros-de-costo-resultados-desde"></b-form-input>
			</b-form-group>
			<b-form-group label="Hasta">
				<b-form-input
				v-model="hasta"
				type="date"
				data-testid="centros-de-costo-resultados-hasta"></b-form-input>
			</b-form-group>
			<b-button
			variant="primary"
			class="btn-modulo cc-resultados__aplicar"
			data-testid="centros-de-costo-resultados-aplicar"
			@click="cargar">
				Ver resultados
			</b-button>
		</div>

		<b-alert
		v-if="cargado && !datos"
		show
		variant="danger">
			No se pudieron armar los resultados. Probá de nuevo en un momento.
		</b-alert>

		<template v-if="datos">

			<b-alert
			v-if="!datos.models.length"
			show
			variant="info"
			data-testid="centros-de-costo-resultados-vacio">
				No hay ingresos ni egresos en este período.
			</b-alert>

			<div
			v-else
			class="tabla-modulo-wrapper">
				<b-table
				responsive
				table-class="tabla-modulo cc-resultados__tabla"
				:fields="campos"
				:items="filas"
				primary-key="orden">

					<template #cell(centro)="data">
						<strong v-if="data.item.code">{{ data.item.code }}</strong> {{ data.item.name }}
					</template>

					<template #cell(ingresos)="data">{{ importe(data.item.ingresos) }}</template>
					<template #cell(egresos)="data">{{ importe(data.item.egresos) }}</template>
					<template #cell(resultado)="data"><strong>{{ importe(data.item.resultado) }}</strong></template>

				</b-table>

				<div
				class="cc-resultados__total"
				data-testid="centros-de-costo-resultados-total">
					<span>Total</span>
					<span>Ingresos {{ importe(datos.total.ingresos) }}</span>
					<span>Egresos {{ importe(datos.total.egresos) }}</span>
					<strong>Resultado {{ importe(datos.total.resultado) }}</strong>
				</div>
			</div>

			<small class="cc-resultados__nota">
				Sale del mayor, igual que el estado de resultados: el total coincide con su resultado del mismo período.
				La compra de mercadería no aparece acá porque es stock, no resultado; sólo cuentan las cuentas de ingresos y egresos.
			</small>

		</template>

	</div>
</template>
<script>
import moment from 'moment'

/*
	Resultados por centro de costo (sólo con contabilidad): ingresos, egresos y resultado de cada centro y de lo que
	no tiene centro, leídos del mayor.
*/
export default {
	data() {
		return {
			desde: moment().startOf('month').format('YYYY-MM-DD'),
			hasta: moment().format('YYYY-MM-DD'),
			cargado: false,
			datos: null,
			campos: [
				{ key: 'centro', label: 'Centro' },
				{ key: 'ingresos', label: 'Ingresos', class: 'text-right' },
				{ key: 'egresos', label: 'Egresos', class: 'text-right' },
				{ key: 'resultado', label: 'Resultado', class: 'text-right' },
			],
		}
	},
	computed: {
		/**
		 * @returns {Array} Filas con un `orden` para la clave de fila.
		 */
		filas() {
			let filas = []
			this.datos.models.forEach(function(fila, index) {
				filas.push(Object.assign({ orden: index }, fila))
			})
			return filas
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide los resultados del rango elegido.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.$store.dispatch('cost_center/cargar_resultados', { desde: this.desde, hasta: this.hasta })
			.then(function(datos) {
				self.datos = datos
				self.cargado = true
			})
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return Number(valor || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
		},
	},
}
</script>
<style lang="sass">
.cc-resultados
	&__rango
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 8px 12px
		margin-bottom: 8px

	&__aplicar
		margin-bottom: 16px

	&__tabla
		min-width: 480px
		td
			font-variant-numeric: tabular-nums

	&__total
		display: flex
		flex-wrap: wrap
		justify-content: flex-end
		gap: 4px 18px
		margin-top: 8px
		padding: 8px 12px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		font-variant-numeric: tabular-nums

	&__nota
		display: block
		margin-top: 8px
		color: var(--color-text-secondary)
</style>
