<template>
	<!--
		Tarjeta de UNA devolución (nota de crédito con artículos): fecha, número, total, si está
		facturada en ARCA, la tablita de los artículos devueltos y el botón Imprimir.
	-->
	<div
	class="devolucion"
	:data-testid="'devolucion-'+devolucion.id">

		<div class="devolucion__cabecera">
			<div class="devolucion__titulo">
				<strong>Nota de crédito N° {{ devolucion.num_receipt }}</strong>
				<span class="devolucion__fecha">{{ fecha }}</span>
			</div>
			<div class="devolucion__total">
				{{ importe(devolucion.total) }}
			</div>
		</div>

		<div class="devolucion__estado">
			<b-badge
			v-if="devolucion.facturada_en_arca"
			variant="success">
				Facturada en ARCA<span v-if="devolucion.comprobante_arca && devolucion.comprobante_arca.cbte_numero"> (N° {{ devolucion.comprobante_arca.cbte_numero }})</span>
			</b-badge>
			<b-badge
			v-else
			variant="secondary">
				Sin facturar
			</b-badge>
			<span
			v-if="devolucion.detalle"
			class="devolucion__detalle">
				{{ devolucion.detalle }}
			</span>
		</div>

		<!-- La tabla tiene su propio scroll horizontal: en teléfono no ensancha la página. -->
		<div class="devolucion__tabla">
			<table>
				<thead>
					<tr>
						<th>{{ encabezado }}</th>
						<th class="devolucion__num">Cantidad</th>
						<th class="devolucion__num">Precio</th>
						<th class="devolucion__num">Subtotal</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="(articulo, index) in renglones"
					:key="index">
						<td>{{ articulo.nombre }}</td>
						<td class="devolucion__num">{{ articulo.cantidad }}</td>
						<td class="devolucion__num">{{ importe(articulo.precio) }}</td>
						<td class="devolucion__num">{{ importe(articulo.subtotal) }}</td>
					</tr>
				</tbody>
			</table>
		</div>

		<div class="devolucion__acciones">
			<b-button
			variant="outline-primary"
			size="sm"
			:data-testid="'btn-imprimir-devolucion-'+devolucion.id"
			@click="imprimir">
				<i class="bi bi-printer"></i>
				Imprimir
			</b-button>
		</div>

	</div>
</template>
<script>
import moment from 'moment'
import { env } from '@/runtime_config'
import { url_impresion_devolucion } from '@/utils/ventas_eliminadas_y_devoluciones'
export default {
	name: 'Devolucion',
	props: {
		// Devolución del contrato de GET sale/{id}/devoluciones.
		devolucion: {
			type: Object,
			required: true,
		},
	},
	computed: {
		/**
		 * Renglones de la tabla: artículos, servicios y conceptos (los dos últimos sólo vienen en el detalle por cliente).
		 *
		 * @returns {Array}
		 */
		renglones() {
			return [
				...(this.devolucion.articulos || []),
				...(this.devolucion.servicios || []),
				...(this.devolucion.conceptos || []),
			]
		},
		/**
		 * Encabezado de la primera columna: Concepto si hay servicios o conceptos, si no Artículo.
		 *
		 * @returns {string}
		 */
		encabezado() {
			const hay = (this.devolucion.servicios || []).length || (this.devolucion.conceptos || []).length
			return hay ? 'Concepto' : 'Artículo'
		},
		/**
		 * Fecha de la devolución como dd/mm/aaaa hh:mm.
		 *
		 * @returns {string}
		 */
		fecha() {
			return this.devolucion.created_at ? moment(this.devolucion.created_at).format('DD/MM/YYYY HH:mm') : ''
		},
	},
	methods: {
		/**
		 * Formatea un importe con el símbolo de la moneda de la devolución (USD si moneda_id es 2).
		 *
		 * @param {number|string} valor Importe.
		 * @returns {string}
		 */
		importe(valor) {
			const texto = this.price(valor, true)
			return this.devolucion.moneda_id == 2 ? 'USD ' + texto : texto
		},
		/**
		 * Abre el PDF de la devolución en otra pestaña. La API decide si es el de la nota de crédito
		 * interna o el comprobante de ARCA.
		 *
		 * @returns {void}
		 */
		imprimir() {
			window.open(env('VUE_APP_API_URL') + url_impresion_devolucion(this.devolucion))
		},
	},
}
</script>
<style lang="sass">
.devolucion
	padding: 12px 14px
	border-radius: 12px
	border: 1px solid var(--color-border-secondary)
	background: var(--bg-card)
	color: var(--color-text-primary)
	// Evita que la tabla ensanche la celda de la grilla: el scroll horizontal queda en la tabla.
	min-width: 0

	&__cabecera
		display: flex
		flex-wrap: wrap
		justify-content: space-between
		align-items: baseline
		gap: 4px 12px

	&__titulo
		display: flex
		flex-direction: column

	&__fecha
		font-size: 0.85rem
		color: var(--color-text-secondary)

	&__total
		font-size: 1.1rem
		font-weight: 600

	&__estado
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 6px 10px
		margin: 8px 0

	&__detalle
		font-size: 0.85rem
		color: var(--color-text-secondary)
		overflow-wrap: anywhere

	&__tabla
		overflow-x: auto
		table
			width: 100%
			min-width: 300px
			border-collapse: collapse
		th,
		td
			padding: 6px 8px
			border-bottom: 1px solid var(--color-border-secondary)
			font-size: 0.9rem
		th
			background: var(--bg-section)
			color: var(--color-text-secondary)
			font-weight: 600

	&__num
		text-align: right
		white-space: nowrap

	&__acciones
		display: flex
		justify-content: flex-end
		margin-top: 10px
</style>
