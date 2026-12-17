<template>
	<div v-if="summary">
		<!-- Cambio bloqueado (modo venta): no se aplicó nada, se muestra el total actual. -->
		<template v-if="summary.blocked">
			<b-alert
			show
			variant="danger"
			data-testid="recalcular-bloqueado">
				No se aplicó el cambio: {{ blocked_subject }} precio en «{{ blocked_list_name }}».
				Cargales precio en esa lista o sacalos de la venta y volvé a intentar.
			</b-alert>
			<p
			data-testid="recalcular-totales"
			class="mb-2">
				Total actual <strong>{{ price(summary.total_before) }}</strong>
			</p>
		</template>

		<!-- Total de antes y de ahora (el total real de VENDER). -->
		<p
		v-else
		data-testid="recalcular-totales"
		class="mb-2">
			Total antes <strong>{{ price(summary.total_before) }}</strong>
			&rarr;
			Total ahora <strong>{{ price(summary.total_after) }}</strong>
		</p>

		<!-- Aviso de renglones que conservaron su precio y hay que mirar. -->
		<b-alert
		v-if="!summary.blocked && summary.counts.review"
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
				<!-- Con el cambio bloqueado no se aplicó nada: ninguna fila tiene precio nuevo. -->
				<template v-if="summary.blocked || data.item.status == 'blocked'">&mdash;</template>
				<template v-else>{{ price(data.item.precio_ahora) }}</template>
			</template>
			<template #cell(status)="data">
				<!-- Con el cambio bloqueado, las filas que sí tienen precio no se recalcularon: badge neutro. Las conservadas y las de revisión no se tocan. -->
				<b-badge
				v-if="summary.blocked && data.item.status == 'repriced'"
				variant="secondary">
					Tiene precio en esta lista
				</b-badge>
				<b-badge
				v-else-if="data.item.status == 'repriced'"
				variant="success">
					Recalculado
				</b-badge>
				<b-badge
				v-else-if="data.item.status == 'kept'"
				variant="secondary">
					Se conserva
				</b-badge>
				<b-badge
				v-else-if="data.item.status == 'blocked'"
				variant="danger">
					Sin precio en esta lista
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
 * - summary: resultado de summarize_repricing ({rows, counts, total_before, total_after}). En el modo
 *   venta puede traer además `blocked` (true si no se aplicó nada) y `price_type_name`.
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
		 * Sujeto de la alerta de cambio no aplicado (modo venta), en singular o plural.
		 *
		 * @returns {string}
		 */
		blocked_subject() {
			let count = this.summary.counts.blocked

			return count == 1 ? '1 renglón no tiene' : count + ' renglones no tienen'
		},
		/**
		 * Nombre de la lista elegida para la alerta (con un texto genérico si no viene).
		 *
		 * @returns {string}
		 */
		blocked_list_name() {
			return this.summary.price_type_name || 'la lista elegida'
		},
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
		 * Clase de la fila: las que requieren revisión se resaltan en amarillo y las bloqueadas en rojo.
		 *
		 * @param {Object} item Fila de la tabla.
		 * @returns {string}
		 */
		row_class(item) {
			if (item && item.status == 'blocked') {
				return 'table-danger'
			}

			return item && item.status == 'review' ? 'table-warning' : ''
		},
	},
}
</script>
