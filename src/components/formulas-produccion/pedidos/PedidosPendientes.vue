<template>
	<div class="fp-pendientes">

		<p
		v-if="cargado && !ventas.length"
		class="fp-pendientes__vacio"
		data-testid="pedidos-vacio">
			No hay pedidos con algo para entregar. Los pedidos salen de las ventas que se entregan por remitos.
		</p>

		<template v-else-if="ventas.length">

			<!-- El scroll lateral es de la tabla, no de la página. -->
			<div class="fp-pendientes__contenedor">
				<table
				class="fp-pendientes__tabla"
				data-testid="pedidos-tabla">
					<thead>
						<tr>
							<th></th>
							<th>Venta N°</th>
							<th>Cliente</th>
							<th>Qué falta entregar</th>
						</tr>
					</thead>
					<tbody>
						<tr
						v-for="venta in ventas"
						:key="venta.sale_id"
						data-testid="pedidos-fila">
							<td>
								<b-form-checkbox
								:checked="seleccion.indexOf(venta.sale_id) != -1"
								@change="alternar(venta.sale_id)"></b-form-checkbox>
							</td>
							<td>{{ venta.num }}</td>
							<td>{{ venta.client_name || '—' }}</td>
							<td>{{ que_falta(venta) }}</td>
						</tr>
					</tbody>
				</table>
			</div>

			<b-button
			variant="primary"
			class="btn-modulo m-t-10"
			data-testid="pedidos-analizar"
			:disabled="trabajando || !seleccion.length"
			@click="$emit('analizar')">
				Calcular qué producir
			</b-button>

		</template>

	</div>
</template>
<script>
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Lista de pedidos (ventas por remitos con pendiente) con un check por pedido.

	Props:
	- ventas: pedidos de la API ({ sale_id, num, client_name, items: [{ article_name, pending }] }).
	- cargado: si la lista ya se pidió.
	- seleccion: ids de las ventas tildadas.
	- trabajando: hay un pedido en curso.

	Eventos:
	- cambio: cambió la selección (recibe el arreglo de ids).
	- analizar: se pidió calcular qué producir.
*/
export default {
	props: {
		ventas: {
			type: Array,
			default() {
				return []
			},
		},
		cargado: {
			type: Boolean,
			default: false,
		},
		seleccion: {
			type: Array,
			default() {
				return []
			},
		},
		trabajando: {
			type: Boolean,
			default: false,
		},
	},
	methods: {
		/**
		 * Tilda o destilda un pedido.
		 *
		 * @param {Number} sale_id Id de la venta.
		 * @returns {void}
		 */
		alternar(sale_id) {
			let nueva = this.seleccion.filter(function(id) {
				return id != sale_id
			})
			if (nueva.length == this.seleccion.length) {
				nueva.push(sale_id)
			}
			this.$emit('cambio', nueva)
		},
		/**
		 * @param {Object} venta Pedido de la API.
		 * @returns {String} "Balde helado: 20 · Cucurucho: 50".
		 */
		que_falta(venta) {
			let partes = []
			;(venta.items || []).forEach(function(item) {
				partes.push((item.article_name || 'Artículo') + ': ' + formatear_numero(item.pending, 0, 2))
			})
			return partes.join(' · ')
		},
	},
}
</script>
<style lang="sass">
.fp-pendientes
	&__vacio
		color: var(--color-text-secondary)

	&__contenedor
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 10px 12px
			border-top: 1px solid var(--color-border-secondary)
			white-space: nowrap
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
</style>
