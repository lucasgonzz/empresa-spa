<template>
	<div v-if="summary">
		<!-- Total de antes y de ahora (el total real de VENDER). -->
		<p
		data-testid="recalcular-totales"
		class="mb-2">
			Total antes <strong>{{ price(summary.total_before) }}</strong>
			&rarr;
			Total ahora <strong>{{ price(summary.total_after) }}</strong>
		</p>

		<!-- Aviso de renglones que conservaron su precio y hay que mirar. -->
		<b-alert
		v-if="summary.counts.review"
		show
		variant="warning">
			{{ review_text }}
		</b-alert>

		<!-- Una fila por renglón; en pantallas chicas se apila (una tarjeta por renglón). -->
		<b-table
		stacked="md"
		small
		:fields="fields"
		:items="summary.rows"
		:tbody-tr-class="row_class">
			<!--
				Artículo con su variante (si la tiene), para distinguir dos variantes del mismo artículo.
				Usa getItemDisplayName (mixin global generals): suma variant_description sólo si el nombre
				no la trae ya (los renglones de variante que arma el back vienen como "<artículo> <variante>").
			-->
			<template #cell(name)="data">
				{{ getItemDisplayName(data.item) }}
			</template>
			<template #cell(precio_antes)="data">
				{{ price(data.item.precio_antes) }}
			</template>
			<template #cell(precio_ahora)="data">
				{{ price(data.item.precio_ahora) }}
			</template>
			<template #cell(status)="data">
				<b-badge
				v-if="data.item.status == 'repriced'"
				variant="success">
					Recalculado
				</b-badge>
				<b-badge
				v-else-if="data.item.status == 'kept'"
				variant="secondary">
					Se conserva
				</b-badge>
				<b-badge
				v-else
				variant="warning">
					Requiere revisión
				</b-badge>
				<div
				v-if="data.item.reason"
				class="small text-muted text-break text-wrap">
					{{ data.item.reason }}
				</div>
			</template>
		</b-table>
	</div>
</template>
<script>
/**
 * Segundo paso del modal «Recalcular precios»: el resultado antes de guardar.
 *
 * Props:
 * - summary: resultado de summarize_repricing ({rows, counts, total_before, total_after}).
 */
export default {
	props: {
		// Resultado de la acción (utils/budget_repricing.js::summarize_repricing).
		summary: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			// Columnas de la tabla: Artículo · Cantidad · Antes · Ahora · Estado.
			fields: [
				{ key: 'name', label: 'Artículo' },
				{ key: 'amount', label: 'Cantidad' },
				{ key: 'precio_antes', label: 'Antes' },
				{ key: 'precio_ahora', label: 'Ahora' },
				// El estado puede traer un motivo largo: la celda parte el texto en vez de desbordar el modal.
				{ key: 'status', label: 'Estado', tdClass: 'text-break' },
			],
		}
	},
	computed: {
		/**
		 * Texto del aviso de renglones por revisar, en singular o plural.
		 *
		 * @returns {string}
		 */
		review_text() {
			let count = this.summary.counts.review

			if (count == 1) {
				return '1 renglón requiere revisión: se conservó su precio.'
			}

			return count + ' renglones requieren revisión: se conservó su precio.'
		},
	},
	methods: {
		/**
		 * Clase de la fila: las que requieren revisión se resaltan.
		 *
		 * @param {Object} item Fila de la tabla.
		 * @returns {string}
		 */
		row_class(item) {
			return item && item.status == 'review' ? 'table-warning' : ''
		},
	},
}
</script>
