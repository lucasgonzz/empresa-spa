<template>
	<div class="tabla-fce">

		<!-- Filtros: en teléfono se pliegan detrás del botón. -->
		<b-button
		variant="outline-secondary"
		size="sm"
		class="tabla-fce__toggle"
		data-testid="fce-filtros-toggle"
		@click="filtros_abiertos = !filtros_abiertos">
			{{ filtros_abiertos ? 'Ocultar filtros' : 'Filtros' }}
		</b-button>

		<div class="tabla-fce__filtros" :class="{ 'tabla-fce__filtros--abiertos': filtros_abiertos }">
			<b-form-group class="tabla-fce__filtro" label="Aceptación">
				<b-form-select
				:value="filtros.acceptance"
				:options="opciones_de_aceptacion"
				data-testid="fce-filtro-aceptacion"
				@change="cambiar('acceptance', $event)"></b-form-select>
			</b-form-group>
			<b-form-group class="tabla-fce__filtro" label="Cobro">
				<b-form-select
				:value="filtros.collection"
				:options="opciones_de_cobro"
				data-testid="fce-filtro-cobro"
				@change="cambiar('collection', $event)"></b-form-select>
			</b-form-group>
			<b-form-group class="tabla-fce__filtro" label="Emitidas desde">
				<b-form-input
				type="date"
				:value="filtros.from"
				data-testid="fce-filtro-desde"
				@change="cambiar('from', $event)"></b-form-input>
			</b-form-group>
			<b-form-group class="tabla-fce__filtro" label="Emitidas hasta">
				<b-form-input
				type="date"
				:value="filtros.until"
				data-testid="fce-filtro-hasta"
				@change="cambiar('until', $event)"></b-form-input>
			</b-form-group>
		</div>

		<p v-if="!filas.length" class="tabla-fce__vacio" data-testid="fce-vacio">
			No hay facturas de crédito para mostrar.
		</p>

		<!--
			El scroll horizontal es de la tabla, no de la página. En teléfono (< 576 px) cada fila es una tarjeta
			apilada (ver el SASS): las celdas con rótulo llevan `data-label` y el CSS lo dibuja como título.
		-->
		<div v-else class="tabla-fce__scroll">
			<table class="table table-sm tabla-fce__tabla">
				<thead>
					<tr>
						<th>Factura</th>
						<th>Cliente</th>
						<th>Emisión</th>
						<th class="text-right">Importe</th>
						<th>Vence el pago</th>
						<th>Aceptación</th>
						<th>Cobro</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="fila in filas" :key="fila.id" :data-testid="'fce-fila-' + fila.id">
						<td class="tabla-fce__factura">
							<strong>{{ fila.cbte_letra }} {{ fila.number }}</strong>
							<div class="tabla-fce__chico">FCE {{ fila.cbte_tipo }}</div>
						</td>
						<td class="tabla-fce__cliente">{{ fila.client_name }}</td>
						<td class="tabla-fce__dato" data-label="Emisión">{{ fecha(fila.issue_date) }}</td>
						<td class="text-right tabla-fce__dato" data-label="Importe">{{ simbolo(fila.currency) }} {{ importe(fila.total) }}</td>
						<td class="tabla-fce__dato" data-label="Vence el pago">
							{{ fecha(fila.payment_due_date) }}
							<span v-if="fila.payment_due_date_estimated" class="tabla-fce__chico">(estimada)</span>
						</td>
						<td class="tabla-fce__estado" data-label="Aceptación">
							<span class="tabla-fce__chip" :class="'tabla-fce__chip--' + tono(fila.acceptance)">
								{{ etiqueta_aceptacion(fila.acceptance) }}
							</span>
							<span v-if="fila.transferred_to_agent" class="tabla-fce__chico">
								· En {{ fila.agent_name }}
							</span>
						</td>
						<td class="tabla-fce__estado" data-label="Cobro">
							<span v-if="fila.cancelled_by_credit_note" class="tabla-fce__chip tabla-fce__chip--neutral">
								Anulada por nota de crédito
							</span>
							<span v-else class="tabla-fce__chip" :class="'tabla-fce__chip--' + (fila.overdue ? 'danger' : tono(fila.collection))">
								{{ etiqueta_cobro(fila.collection) }}<template v-if="fila.overdue"> · vencida</template>
							</span>
							<div v-if="fila.collection == 'partial'" class="tabla-fce__chico">
								Falta cobrar {{ simbolo(fila.currency) }} {{ importe(fila.pending_amount) }}
							</div>
						</td>
						<td class="text-right tabla-fce__acciones">
							<b-button
							size="sm"
							variant="outline-primary"
							:data-testid="'fce-ver-' + fila.id"
							@click="$emit('ver', fila)">
								Seguimiento
							</b-button>
							<b-button
							v-if="fila.sale_id"
							size="sm"
							variant="link"
							class="tabla-fce__venta"
							:data-testid="'fce-venta-' + fila.id"
							@click="ver_venta(fila)">
								Ver venta
							</b-button>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

		<div v-if="paginacion.total > paginacion.per_page" class="tabla-fce__paginas">
			<b-pagination
			:value="paginacion.page"
			:total-rows="paginacion.total"
			:per-page="paginacion.per_page"
			size="sm"
			@change="$emit('pagina', $event)"></b-pagination>
		</div>

	</div>
</template>
<script>
import { etiqueta_de_aceptacion, etiqueta_de_cobro, simbolo_de_moneda, tono_de_estado } from '@/utils/facturas_de_credito'
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Tabla de facturas de crédito con filtros y chips de estado. No pide datos: recibe las filas y avisa
	(`filtrar`, `pagina`, `ver`) para que el orquestador (Index.vue) los pida.
*/
export default {
	props: {
		// Filas de `GET api/fce-trackings`.
		filas: {
			type: Array,
			default: function() {
				return []
			},
		},
		// Filtros actuales { acceptance, collection, from, until }.
		filtros: {
			type: Object,
			default: function() {
				return {}
			},
		},
		// Paginación { page, per_page, total }.
		paginacion: {
			type: Object,
			default: function() {
				return { page: 1, per_page: 25, total: 0 }
			},
		},
	},
	data() {
		return {
			/* Los filtros se pliegan en teléfono. */
			filtros_abiertos: false,
		}
	},
	computed: {
		/**
		 * @returns {Array} Opciones del filtro de aceptación.
		 */
		opciones_de_aceptacion() {
			return [
				{ value: '', text: 'Todas' },
				{ value: 'pending', text: etiqueta_de_aceptacion('pending') },
				{ value: 'accepted', text: etiqueta_de_aceptacion('accepted') },
				{ value: 'rejected', text: etiqueta_de_aceptacion('rejected') },
				{ value: 'tacit', text: etiqueta_de_aceptacion('tacit') },
			]
		},
		/**
		 * @returns {Array} Opciones del filtro de cobro.
		 */
		opciones_de_cobro() {
			return [
				{ value: '', text: 'Todos' },
				{ value: 'uncollected', text: etiqueta_de_cobro('uncollected') },
				{ value: 'partial', text: etiqueta_de_cobro('partial') },
				{ value: 'collected', text: etiqueta_de_cobro('collected') },
				{ value: 'no_account', text: etiqueta_de_cobro('no_account') },
			]
		},
	},
	methods: {
		/**
		 * Avisa un cambio de filtro.
		 *
		 * @param {String} clave acceptance | collection | from | until.
		 * @param {String} valor
		 * @returns {void}
		 */
		cambiar(clave, valor) {
			this.$emit('filtrar', Object.assign({}, this.filtros, { [clave]: valor }))
		},
		/**
		 * @param {String} estado
		 * @returns {String} Tono de color del chip.
		 */
		tono(estado) {
			return tono_de_estado(estado)
		},
		/**
		 * @param {String} estado
		 * @returns {String}
		 */
		etiqueta_aceptacion(estado) {
			return etiqueta_de_aceptacion(estado)
		},
		/**
		 * @param {String} estado
		 * @returns {String}
		 */
		etiqueta_cobro(estado) {
			return etiqueta_de_cobro(estado)
		},
		/**
		 * Abre la venta de la fila con el mismo mecanismo del resto del sistema (`show_model` pide la venta y
		 * abre el modal de venta). Una fila sin venta no hace nada.
		 *
		 * @param {Object} fila Fila de la tabla (usa `sale_id`).
		 * @returns {void}
		 */
		ver_venta(fila) {
			if (!fila || !fila.sale_id) {
				return
			}
			this.show_model('sale', fila.sale_id)
		},
		/**
		 * @param {String} moneda Código de moneda del comprobante.
		 * @returns {String} Símbolo de la moneda.
		 */
		simbolo(moneda) {
			return simbolo_de_moneda(moneda)
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formatear_numero(valor, 2, 2)
		},
		/**
		 * @param {String|null} valor 'AAAA-MM-DD'.
		 * @returns {String} 'DD/MM/AAAA' ('' si no hay).
		 */
		fecha(valor) {
			if (!valor) {
				return ''
			}
			let partes = String(valor).substr(0, 10).split('-')
			return partes[2] + '/' + partes[1] + '/' + partes[0]
		},
	},
}
</script>
<style lang="sass">
.tabla-fce
	&__toggle
		display: none
		margin-bottom: 8px

	&__filtros
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__filtro
		min-width: 160px

	&__scroll
		overflow-x: auto

	&__tabla
		min-width: 860px

	&__chico
		font-size: .75rem
		opacity: .7

	&__vacio
		color: var(--color-text-secondary)

	&__chip
		display: inline-block
		padding: 2px 8px
		border-radius: 10px
		font-size: .78rem
		background: #eef0f3
		color: #444

		&--danger
			background: #fdecec
			color: #a33a3a

		&--warning
			background: #fff1d6
			color: #8a5a00

		&--success
			background: #e4f5e8
			color: #2b6b3d

	&__acciones
		white-space: nowrap

	&__venta
		margin-left: 8px
		font-size: .8rem

@media (max-width: 575px)
	.tabla-fce
		&__toggle
			display: inline-block

		&__filtros
			display: none

			&--abiertos
				display: flex

// Teléfono: cada factura es una tarjeta apilada, sin scroll lateral (mismo patrón que TablaRemitos).
@media (max-width: 575.98px)
	.tabla-fce
		&__scroll
			overflow-x: visible

		&__tabla, tbody
			display: block
			min-width: 0

		// El encabezado sobra: cada celda trae su rótulo. Queda accesible para lectores de pantalla.
		thead
			position: absolute
			width: 1px
			height: 1px
			overflow: hidden
			clip: rect(0, 0, 0, 0)

		&__tabla tr
			display: grid
			grid-template-columns: repeat(6, minmax(0, 1fr))
			gap: 6px 10px
			margin-bottom: 10px
			padding: 10px 12px
			border: 1px solid var(--color-border, #dee2e6)
			border-radius: 12px
			background: var(--bg-card, #fff)

		&__tabla td
			display: block
			min-width: 0
			padding: 0
			border-top: none
			// `.text-right` de bootstrap es !important: en la tarjeta todo va alineado a la izquierda.
			text-align: left !important

		&__tabla td[data-label]::before
			content: attr(data-label)
			display: block
			color: var(--color-text-secondary)
			font-size: 0.75rem
			font-weight: 600

		// Factura y cliente arriba, uno al lado del otro.
		&__factura, &__cliente
			grid-column: span 3

		// Emisión y vencimiento del pago en una línea (dos columnas); el importe, en la suya a ancho completo,
		// para que un importe de 8 cifras con decimales no choque con la fecha de al lado.
		&__dato
			grid-column: span 3

		&__tabla td:nth-child(4)
			grid-column: 1 / -1
			overflow-wrap: anywhere

		// Las etiquetas de aceptación y de cobro, cada una a lo ancho.
		&__estado
			grid-column: 1 / -1

		// Los dos botones, uno debajo del otro y a ancho completo.
		&__acciones
			grid-column: 1 / -1
			display: flex
			flex-direction: column
			gap: 6px
			white-space: normal
			.btn
				width: 100%
				margin: 0
</style>
