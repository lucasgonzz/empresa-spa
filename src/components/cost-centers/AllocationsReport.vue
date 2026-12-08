<template>
	<div class="cc-informe">

		<!-- Rango de fechas del informe. -->
		<div class="cc-informe__rango">
			<b-form-group label="Desde">
				<b-form-input
				v-model="desde"
				type="date"
				data-testid="centros-de-costo-informe-desde"></b-form-input>
			</b-form-group>
			<b-form-group label="Hasta">
				<b-form-input
				v-model="hasta"
				type="date"
				data-testid="centros-de-costo-informe-hasta"></b-form-input>
			</b-form-group>
			<b-button
			variant="primary"
			class="btn-modulo cc-informe__aplicar"
			data-testid="centros-de-costo-informe-aplicar"
			@click="cargar">
				Ver informe
			</b-button>
		</div>

		<b-alert
		v-if="cargado && !datos"
		show
		variant="danger">
			No se pudo armar el informe. Probá de nuevo en un momento.
		</b-alert>

		<template v-if="datos">

			<b-alert
			v-if="!datos.models.length"
			show
			variant="info"
			data-testid="centros-de-costo-informe-vacio">
				No hay gastos ni compras imputados a centros de costo en este período.
			</b-alert>

			<div
			v-else
			class="tabla-modulo-wrapper">
				<b-table
				responsive
				table-class="tabla-modulo cc-informe__tabla"
				:fields="campos"
				:items="filas"
				primary-key="orden">

					<template #cell(centro)="data">
						<strong>{{ data.item.code }}</strong> {{ data.item.name }}
					</template>

					<template #cell(gastos)="data">{{ importe(data.item.gastos) }}</template>
					<template #cell(compras)="data">{{ importe(data.item.compras) }}</template>
					<template #cell(total)="data"><strong>{{ importe(data.item.total) }}</strong></template>

				</b-table>

				<!-- Totales por moneda. -->
				<div
				v-for="total in totales"
				:key="'total-' + total.moneda"
				class="cc-informe__total"
				:data-testid="'centros-de-costo-informe-total-' + total.moneda">
					<span>Total {{ total.nombre_moneda }}</span>
					<span>Gastos {{ importe(total.gastos) }}</span>
					<span>Compras {{ importe(total.compras) }}</span>
					<strong>{{ importe(total.total) }}</strong>
				</div>
			</div>

			<small class="cc-informe__nota">
				Cada importe está en la moneda del gasto o la compra. Los gastos cuentan el neto (sin IVA); las compras, su total.
			</small>

		</template>

	</div>
</template>
<script>
import moment from 'moment'

/*
	Informe operativo "Imputaciones por centro": lo imputado a cada centro (gastos y compras) en un rango, por moneda.
	Sale de las imputaciones, no del mayor: funciona sin contabilidad.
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
				{ key: 'moneda', label: 'Moneda' },
				{ key: 'gastos', label: 'Gastos', class: 'text-right' },
				{ key: 'compras', label: 'Compras', class: 'text-right' },
				{ key: 'total', label: 'Total', class: 'text-right' },
			],
		}
	},
	computed: {
		/**
		 * Filas de la tabla con el nombre de la moneda y un `orden` para la clave de fila.
		 *
		 * @returns {Array}
		 */
		filas() {
			let self = this
			let filas = []
			this.datos.models.forEach(function(fila, index) {
				filas.push(Object.assign({ orden: index, moneda: self.nombre_de_moneda(fila.moneda_id) }, fila))
			})
			return filas
		},
		/**
		 * Totales por moneda como lista.
		 *
		 * @returns {Array}
		 */
		totales() {
			let self = this
			let lista = []
			let por_moneda = this.datos.totales_por_moneda || {}
			Object.keys(por_moneda).forEach(function(moneda) {
				lista.push(Object.assign({ moneda: moneda, nombre_moneda: self.nombre_de_moneda(moneda) }, por_moneda[moneda]))
			})
			return lista
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide el informe del rango elegido.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.$store.dispatch('cost_center/cargar_informe', { desde: this.desde, hasta: this.hasta })
			.then(function(datos) {
				self.datos = datos
				self.cargado = true
			})
		},
		/**
		 * @param {Number|String} moneda_id
		 * @returns {String} Nombre de la moneda (pesos si no se encuentra).
		 */
		nombre_de_moneda(moneda_id) {
			if (Number(moneda_id) == 1) {
				return 'en pesos'
			}
			if (Number(moneda_id) == 2) {
				return 'en dólares'
			}
			return 'moneda ' + moneda_id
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
.cc-informe
	&__rango
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 8px 12px
		margin-bottom: 8px

	&__aplicar
		margin-bottom: 16px

	&__tabla
		min-width: 560px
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
