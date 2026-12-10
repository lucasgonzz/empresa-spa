<template>
	<!--
		Lista de ventas eliminadas del período, con el motivo y quién las eliminó. Tocar una fila
		abre la venta en modo lectura (el <sale-modal> que Reportes ya tiene montado).
	-->
	<b-modal
	id="ventas-eliminadas-lista"
	title="Ventas eliminadas"
	size="xl"
	scrollable
	hide-footer>

		<p
		v-if="!ventas.length"
		class="ventas-eliminadas-lista__vacio">
			No hay ventas eliminadas en el período.
		</p>

		<!-- Tabla con scroll horizontal propio: en teléfono no ensancha la página. -->
		<div
		v-else
		class="ventas-eliminadas-lista__tabla">
			<table>
				<thead>
					<tr>
						<th>N°</th>
						<th>Fecha de la venta</th>
						<th>Fecha de eliminación</th>
						<th>Cliente</th>
						<th class="ventas-eliminadas-lista__num">Total</th>
						<th>Motivo</th>
						<th>Eliminada por</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="venta in ventas"
					:key="venta.id"
					:data-testid="'fila-venta-eliminada-'+venta.id"
					@click="abrir_venta(venta)">
						<td>{{ venta.num }}</td>
						<td>{{ fecha(venta.fecha_venta) }}</td>
						<td>{{ fecha(venta.fecha_eliminacion) }}</td>
						<td>{{ venta.cliente || '-' }}</td>
						<td class="ventas-eliminadas-lista__num">{{ importe(venta) }}</td>
						<td>{{ motivo_para_mostrar(venta.motivo) }}</td>
						<td>{{ venta.eliminada_por || '-' }}</td>
					</tr>
				</tbody>
			</table>
		</div>

	</b-modal>
</template>
<script>
import axios from 'axios'
import moment from 'moment'
import { motivo_para_mostrar } from '@/utils/ventas_eliminadas_y_devoluciones'
export default {
	name: 'ModalListaVentasEliminadas',
	props: {
		// Ventas eliminadas del período (contrato de GET reportes/ventas-eliminadas).
		ventas: {
			type: Array,
			default: () => [],
		},
	},
	methods: {
		/**
		 * Texto de motivo para mostrar (con el reemplazo "Sin motivo cargado"); se expone al template.
		 *
		 * @param {string|null} motivo Motivo de la venta.
		 * @returns {string}
		 */
		motivo_para_mostrar(motivo) {
			return motivo_para_mostrar(motivo)
		},
		/**
		 * Formatea una fecha de la API como dd/mm/aaaa.
		 *
		 * @param {string} valor Fecha 'Y-m-d H:i:s'.
		 * @returns {string}
		 */
		fecha(valor) {
			return valor ? moment(valor).format('DD/MM/YYYY') : '-'
		},
		/**
		 * Total de la venta con el prefijo USD si es en dólares.
		 *
		 * @param {Object} venta Fila de la lista.
		 * @returns {string}
		 */
		importe(venta) {
			const texto = this.price(venta.total, true)
			return venta.moneda_id == 2 ? 'USD ' + texto : texto
		},
		/**
		 * Pide el detalle de la venta eliminada y la abre en el modal de ventas (modo lectura).
		 *
		 * @param {Object} venta Fila de la lista.
		 * @returns {void}
		 */
		abrir_venta(venta) {
			this.$store.commit('auth/setMessage', 'Cargando venta')
			this.$store.commit('auth/setLoading', true)
			axios.get('/api/reportes/ventas-eliminadas/' + venta.id)
			.then(res => {
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
				this.setModel(res.data.model, 'sale')
			})
			.catch(err => {
				console.log(err)
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
			})
		},
	},
}
</script>
<style lang="sass">
.ventas-eliminadas-lista
	&__vacio
		margin: 0
		color: var(--color-text-secondary)

	&__tabla
		overflow-x: auto
		color: var(--color-text-primary)
		table
			width: 100%
			min-width: 640px
			border-collapse: collapse
		th,
		td
			padding: 8px 10px
			border-bottom: 1px solid var(--color-border-secondary)
			font-size: 0.9rem
		th
			background: var(--bg-section)
			color: var(--color-text-secondary)
			font-weight: 600
			white-space: nowrap
		tbody tr
			cursor: pointer
			&:hover
				background: var(--bg-hover)

	&__num
		text-align: right
		white-space: nowrap
</style>
