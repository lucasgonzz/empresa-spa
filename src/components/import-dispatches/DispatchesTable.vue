<template>
	<div class="despachos-tabla">

		<b-alert v-if="error" show variant="danger" data-testid="despachos-error-lista">{{ error }}</b-alert>

		<p v-if="!filas.length && !cargando" class="despachos-tabla__vacio" data-testid="despachos-vacio">
			Todavía no cargaste despachos de importación.
		</p>

		<!-- El scroll horizontal es de la tabla, no de la página; en teléfono cada fila es una tarjeta apilada. -->
		<div v-else-if="filas.length" class="despachos-tabla__scroll">
			<table class="table table-sm despachos-tabla__tabla">
				<thead>
					<tr>
						<th>Número</th>
						<th>Fecha</th>
						<th>Proveedor</th>
						<th class="text-right">FOB</th>
						<th class="text-right">Tipo de cambio</th>
						<th>Estado</th>
						<th class="text-right">Costo puesto</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="fila in filas" :key="fila.id" :data-testid="'despacho-fila-' + fila.id">
						<td data-label="Número"><strong>{{ fila.number }}</strong></td>
						<td data-label="Fecha">{{ fecha_corta(fila.dispatch_date) }}</td>
						<td data-label="Proveedor">{{ fila.provider ? fila.provider.name : '—' }}</td>
						<td data-label="FOB" class="text-right">{{ fob_de(fila) }}</td>
						<td data-label="Tipo de cambio" class="text-right">{{ fila.moneda_id == 2 ? formato_plata(fila.exchange_rate) : '—' }}</td>
						<td data-label="Estado">
							<b-badge :variant="fila.status == 'settled' ? 'success' : 'warning'">{{ etiqueta_estado(fila.status) }}</b-badge>
						</td>
						<td data-label="Costo puesto" class="text-right">{{ fila.settlement ? '$ ' + formato_plata(fila.settlement.total_cost) : '—' }}</td>
						<td class="despachos-tabla__acciones">
							<b-button size="sm" variant="outline-primary" :data-testid="'despacho-ver-' + fila.id" @click="$emit('ver', fila)">
								{{ fila.status == 'settled' || !puede_editar ? 'Ver' : 'Vista previa y liquidar' }}
							</b-button>
							<b-button v-if="puede_editar && fila.status != 'settled'" size="sm" variant="outline-secondary" :data-testid="'despacho-editar-' + fila.id" @click="$emit('editar', fila)">Editar</b-button>
							<b-button v-if="puede_editar && fila.status != 'settled'" size="sm" variant="outline-danger" :data-testid="'despacho-borrar-' + fila.id" @click="$emit('borrar', fila)">Borrar</b-button>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

	</div>
</template>
<script>
import { etiqueta_estado, formato_plata } from '@/utils/importaciones'
import { mensaje_de_error } from '@/utils/formulas_produccion'

export default {
	props: {
		/* ¿Puede editar, liquidar y borrar? */
		puede_editar: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Despachos del listado. */
			filas: [],
			/* Mientras espera la respuesta de la API. */
			cargando: false,
			/* Error de la API al pedir el listado. */
			error: '',
		}
	},
	created() {
		this.cargar()
	},
	methods: {
		etiqueta_estado,
		formato_plata,
		/**
		 * Pide el listado de despachos.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.error = ''
			this.cargando = true
			this.$store.commit('auth/setMessage', 'Cargando los despachos de importación')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('import-dispatches', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.filas = res.data.models || []
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * @param {String} fecha 'AAAA-MM-DD' (o con hora).
		 * @returns {String} 'DD/MM/AAAA'.
		 */
		fecha_corta(fecha) {
			let partes = String(fecha || '').substring(0, 10).split('-')
			return partes.length == 3 ? partes[2] + '/' + partes[1] + '/' + partes[0] : ''
		},
		/**
		 * Valor FOB total del despacho en su moneda (suma de cantidad por FOB unitario de cada renglón).
		 *
		 * @param {Object} despacho
		 * @returns {String} Por ejemplo 'u$s 10.000,00'.
		 */
		fob_de(despacho) {
			let total = 0
			;(despacho.items || []).forEach(function(renglon) {
				total += Number(renglon.amount) * Number(renglon.fob_unit)
			})
			return (despacho.moneda_id == 2 ? 'u$s ' : '$ ') + formato_plata(total)
		},
	},
}
</script>
<style lang="sass">
.despachos-tabla
	&__vacio
		color: var(--color-text-secondary)

	&__scroll
		overflow-x: auto

	&__tabla
		min-width: 720px

	&__acciones
		white-space: nowrap

		.btn
			margin-left: 4px

	@media (max-width: 767px)
		&__tabla
			min-width: 0

			thead
				display: none

			tr
				display: block
				margin-bottom: 12px
				border: 1px solid var(--color-border, #dee2e6)
				border-radius: 6px

			td
				display: flex
				justify-content: space-between
				border-top: 0

			td[data-label]::before
				content: attr(data-label)
				font-weight: 600
				margin-right: 12px

		&__acciones
			white-space: normal
			flex-wrap: wrap
</style>
