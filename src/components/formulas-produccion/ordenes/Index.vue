<template>
	<div class="fp-ordenes">

		<div class="fp-ordenes__encabezado">
			<p class="fp-ordenes__ayuda">
				Elegí una fórmula y cuántas unidades querés producir: antes de confirmar vas a ver qué insumos
				y qué lotes se van a usar (primero los que vencen antes) y cuánto cuesta. Al confirmar se
				descuentan los insumos y se da de alta el producto con su lote y vencimiento.
			</p>
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="orden-nueva"
			@click="abrir_nueva">
				Nueva orden
			</b-button>
		</div>

		<p
		v-if="cargado && !ordenes.length"
		class="fp-ordenes__vacio"
		data-testid="ordenes-vacio">
			Todavía no hay órdenes de producción. Con «Nueva orden» producís a partir de una fórmula.
		</p>

		<div
		v-else-if="ordenes.length"
		class="fp-ordenes__tabla-contenedor">
			<table
			class="fp-ordenes__tabla"
			data-testid="ordenes-tabla">
				<thead>
					<tr>
						<th>N°</th>
						<th>Fecha</th>
						<th>Producto</th>
						<th class="fp-ordenes__numero">Cantidad</th>
						<th>Lote</th>
						<th>Vence</th>
						<th class="fp-ordenes__numero">Costo por unidad</th>
						<th>Estado</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="orden in ordenes"
					:key="orden.id"
					class="fp-ordenes__fila"
					:class="{ 'fp-ordenes__fila--anulada': orden.anulada }"
					data-testid="ordenes-fila"
					@click="abrir_detalle(orden)">
						<td>{{ orden.run_number }}</td>
						<td>{{ fecha(orden.production_date) }}</td>
						<td>{{ orden.article_name }}</td>
						<td class="fp-ordenes__numero">{{ cantidad(orden.obtained_amount) }}</td>
						<td>{{ orden.lot_code }}</td>
						<td>{{ fecha(orden.expiration_date) }}</td>
						<td class="fp-ordenes__numero">{{ plata(orden.unit_cost) }}</td>
						<td>
							<b-badge :variant="orden.anulada ? 'secondary' : (orden.planificada ? 'info' : 'success')">{{ orden.estado }}</b-badge>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

		<b-pagination
		v-if="paginacion.total > paginacion.per_page"
		class="m-t-15"
		:value="paginacion.page"
		:total-rows="paginacion.total"
		:per-page="paginacion.per_page"
		@change="cargar_pagina"></b-pagination>

		<nueva-orden
		:planificada="orden_a_producir"
		@confirmada="al_confirmar"></nueva-orden>

		<detalle-orden
		:orden_id="orden_elegida"
		@anulada="recargar"
		@producir="producir_planificada"></detalle-orden>

	</div>
</template>
<script>
import NuevaOrden from '@/components/formulas-produccion/ordenes/NuevaOrden'
import DetalleOrden from '@/components/formulas-produccion/ordenes/DetalleOrden'
import { fecha_corta, formatear_cantidad, formatear_plata } from '@/utils/formulas_produccion'

/*
	Listado de órdenes de producción, la más nueva primero. "Nueva orden" abre la vista previa y la
	confirmación; tocar una fila abre el detalle con lo que se consumió y el botón de anular.
*/
export default {
	components: {
		/* Imports directos: un componente asíncrono todavía no montó su b-modal al primer clic. */
		NuevaOrden,
		DetalleOrden,
	},
	data() {
		return {
			/* Id de la orden que mira el detalle (null: ninguna). */
			orden_elegida: null,
			/* Si el listado ya se pidió una vez (para no decir "no hay órdenes" antes de tiempo). */
			cargado: false,
			/* Orden planificada que se está por producir (null: orden nueva común). */
			orden_a_producir: null,
		}
	},
	computed: {
		/**
		 * @returns {Array} Órdenes de la página actual.
		 */
		ordenes() {
			return this.$store.state.formulas_produccion.ordenes
		},
		/**
		 * @returns {Object} { page, per_page, total } de la API.
		 */
		paginacion() {
			return this.$store.state.formulas_produccion.paginacion
		},
	},
	created() {
		this.cargar_pagina(1)
	},
	methods: {
		/**
		 * Pide una página de órdenes.
		 *
		 * @param {Number} pagina Número de página.
		 * @returns {void}
		 */
		cargar_pagina(pagina) {
			let self = this
			this.$store.dispatch('formulas_produccion/cargar_ordenes', { page: pagina })
			.then(function() {
				self.cargado = true
			})
			.catch(function() {
				self.cargado = true
			})
		},
		/**
		 * Vuelve a pedir la página actual (después de confirmar o anular una orden).
		 *
		 * @returns {void}
		 */
		recargar() {
			this.cargar_pagina(this.paginacion.page)
		},
		/**
		 * Abre el formulario de una orden nueva.
		 *
		 * @returns {void}
		 */
		abrir_nueva() {
			let self = this
			this.orden_a_producir = null
			this.$nextTick(function() {
				self.$bvModal.show('orden-nueva')
			})
		},
		/**
		 * Se pidió producir una orden planificada desde pedidos: se abre el formulario con sus datos.
		 *
		 * 🔴 El show() va en un $nextTick para que el formulario ya haya recibido la orden por la prop.
		 *
		 * @param {Object} orden Orden planificada (normalizada).
		 * @returns {void}
		 */
		producir_planificada(orden) {
			let self = this
			this.orden_a_producir = orden
			this.$nextTick(function() {
				self.$bvModal.show('orden-nueva')
			})
		},
		/**
		 * Se confirmó una orden: se vuelve a la primera página para verla arriba de todo y se abre
		 * su detalle.
		 *
		 * @param {Object} orden Orden creada.
		 * @returns {void}
		 */
		al_confirmar(orden) {
			this.cargar_pagina(1)
			this.abrir_detalle(orden)
		},
		/**
		 * Abre el detalle de una orden.
		 *
		 * 🔴 El show() va en un $nextTick: el detalle tiene que haber recibido ya el id por la prop
		 * (misma trampa documentada en lotes/Index.vue::abrir_detalle).
		 *
		 * @param {Object} orden Fila elegida.
		 * @returns {void}
		 */
		abrir_detalle(orden) {
			let self = this
			this.orden_elegida = orden.id
			this.$nextTick(function() {
				self.$bvModal.show('orden-detalle')
			})
		},
		/**
		 * @param {String|null} valor Fecha AAAA-MM-DD.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(valor) {
			return fecha_corta(valor)
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		cantidad(valor) {
			return formatear_cantidad(valor)
		},
		/**
		 * @param {Number|null} valor
		 * @returns {String} Importe en pesos (vacío si no hay).
		 */
		plata(valor) {
			return formatear_plata(valor)
		},
	},
}
</script>
<style lang="sass">
.fp-ordenes
	&__encabezado
		display: flex
		flex-wrap: wrap
		align-items: flex-start
		justify-content: space-between
		gap: 12px
		margin-bottom: 14px

	&__ayuda
		flex: 1 1 360px
		min-width: 0
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__vacio
		color: var(--color-text-secondary)

	/* El scroll lateral es de la tabla, no de la página. */
	&__tabla-contenedor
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

	&__fila
		cursor: pointer
		&:hover
			background: var(--bg-section)
		&--anulada
			color: var(--color-text-secondary)
			text-decoration: line-through

	&__numero
		text-align: right
</style>
