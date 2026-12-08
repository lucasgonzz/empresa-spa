<template>
	<b-modal
	id="bienes-detalle"
	size="lg"
	scrollable
	hide-footer
	:title="bien ? bien.name : 'Bien de uso'"
	@show="cargar">

		<div v-if="bien" class="bienes-detalle">

			<p class="bienes-detalle__resumen">
				{{ bien.category_name }} · alta {{ fecha_corta(bien.acquired_at) }} · origen {{ importe(bien.origin_value) }} ·
				vida útil {{ bien.useful_life_months }} meses · cuota {{ importe(bien.monthly_amount) }}
			</p>

			<p v-if="bien.disposed_at" class="bienes-detalle__resumen" data-testid="bienes-detalle-baja">
				{{ etiqueta_estado(bien) }} el {{ fecha_corta(bien.disposed_at) }}
			</p>

			<b-alert v-if="error" show variant="danger">{{ error }}</b-alert>

			<h6>Amortizaciones registradas</h6>
			<p v-if="!cuotas.length" class="bienes-detalle__vacio">Todavía no se registró ninguna amortización.</p>
			<div v-else class="bienes-detalle__scroll">
				<table class="table table-sm" data-testid="bienes-cuotas">
					<thead>
						<tr><th>Mes</th><th class="text-right">Importe</th></tr>
					</thead>
					<tbody>
						<tr v-for="cuota in cuotas" :key="cuota.period">
							<td>{{ etiqueta_de_periodo(cuota.period) }}</td>
							<td class="text-right">{{ importe(cuota.amount) }}</td>
						</tr>
					</tbody>
				</table>
			</div>

		</div>

	</b-modal>
</template>
<script>
import { etiqueta_estado, etiqueta_de_periodo } from '@/utils/bienes_de_uso'
import { formatear_numero, mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Detalle de un bien: sus datos y las cuotas de amortización registradas (`GET api/fixed-assets/{id}`).
*/
export default {
	props: {
		// Renglón del listado elegido (null = ninguno).
		bien: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			cuotas: [],
			error: '',
		}
	},
	methods: {
		/**
		 * Pide las cuotas registradas del bien.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.cuotas = []
			this.error = ''
			if (!this.bien) {
				return
			}
			this.$store.commit('auth/setMessage', 'Cargando las amortizaciones del bien')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fixed-assets/' + this.bien.id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cuotas = res.data.model.depreciations || []
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		importe(valor) {
			return formatear_numero(valor, 2, 2)
		},
		fecha_corta(fecha) {
			let partes = String(fecha || '').substring(0, 10).split('-')
			return partes.length == 3 ? partes[2] + '/' + partes[1] + '/' + partes[0] : ''
		},
		etiqueta_estado(bien) {
			return etiqueta_estado(bien)
		},
		etiqueta_de_periodo(periodo) {
			return etiqueta_de_periodo(periodo)
		},
	},
}
</script>
<style lang="sass">
.bienes-detalle
	&__resumen
		color: var(--color-text-secondary)

	&__scroll
		overflow-x: auto
</style>
