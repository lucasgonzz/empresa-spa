<template>
	<div class="remitos-pendientes">

		<p class="remitos-pendientes__ayuda">
			Ventas que se entregan por remitos y todavía tienen unidades por entregar. Con «Remitir»
			emitís el remito de lo que llevás ahora.
		</p>

		<div
		v-if="cargando && !ventas.length"
		class="text-center m-t-20 m-b-20">
			<b-spinner></b-spinner>
		</div>

		<b-alert
		v-else-if="error"
		show
		variant="danger"
		data-testid="pendientes-error">
			{{ error }}
		</b-alert>

		<b-alert
		v-else-if="cargado && !ventas.length"
		show
		variant="info"
		data-testid="pendientes-vacio">
			No hay entregas pendientes: todo lo vendido por remitos ya se entregó.
		</b-alert>

		<!-- El scroll lateral en teléfono es de la tabla, no de la página. -->
		<div
		v-else-if="ventas.length"
		class="remitos-pendientes__contenedor">
			<table
			class="remitos-pendientes__tabla"
			data-testid="pendientes-tabla">
				<thead>
					<tr>
						<th>Venta</th>
						<th>Cliente</th>
						<th class="remitos-pendientes__numero">Unidades por entregar</th>
						<th>Qué falta</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="venta in ventas"
					:key="venta.sale_id"
					data-testid="pendientes-fila">
						<td>N° {{ venta.num }}</td>
						<td class="remitos-pendientes__cliente">{{ venta.client_name }}</td>
						<td class="remitos-pendientes__numero">{{ numero(venta.pending_amount) }}</td>
						<td class="remitos-pendientes__detalle">{{ detalle(venta) }}</td>
						<td>
							<b-button
							size="sm"
							variant="outline-primary"
							data-testid="pendientes-remitir"
							@click="$emit('remitir', venta)">
								Remitir
							</b-button>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

	</div>
</template>
<script>
import {
	mensaje_de_error,
	normalizar_ventas_pendientes,
	texto_de_renglones_pendientes,
} from '@/utils/remitos'
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Pestaña "Pendientes de remitir": las ventas por remitos con unidades por entregar
	(`GET api/delivery-notes/pending-sales`).

	Eventos:
	- remitir: se eligió una venta (recibe { sale_id, num, client_name, ... }); quien la usa abre el modal de remitos.
*/
export default {
	data() {
		return {
			/* Ventas con pendiente. */
			ventas: [],
			/* Hay un pedido en curso. */
			cargando: false,
			/* Ya se pidió al menos una vez. */
			cargado: false,
			/* Error de la API. */
			error: '',
		}
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide las ventas con unidades por remitir.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.cargando = true
			this.error = ''
			this.$store.commit('auth/setMessage', 'Cargando las entregas pendientes')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('delivery-notes/pending-sales', {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.cargado = true
				self.ventas = normalizar_ventas_pendientes(res.data)
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.cargado = true
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String} Número con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * @param {Object} venta Venta con `items` pendientes.
		 * @returns {String} "Artículo 2, Otro 4".
		 */
		detalle(venta) {
			return texto_de_renglones_pendientes(venta.items)
		},
	},
}
</script>
<style lang="sass">
.remitos-pendientes
	&__ayuda
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__contenedor
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 8px 10px
			border-top: 1px solid var(--color-border-secondary)
			vertical-align: middle
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
			white-space: nowrap

	&__cliente
		min-width: 140px

	&__detalle
		min-width: 180px

	&__numero
		text-align: right
		white-space: nowrap
</style>
