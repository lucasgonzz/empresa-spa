<template>
	<div class="buyer-vehicle-report">
		<p class="text-muted">
			Vehículos que cargaron los compradores de tu tienda en su perfil.
			<span v-if="!loading && !load_failed">Compradores con vehículos: <strong>{{ total_buyers }}</strong>.</span>
		</p>

		<p v-if="loading" class="text-muted" role="status">Cargando el reporte…</p>
		<b-alert v-else-if="load_failed" show variant="warning">
			No se pudo cargar el reporte. Probá de nuevo en un rato.
			<b-button size="sm" variant="outline-primary" class="ml-2" @click="load_report">Reintentar</b-button>
		</b-alert>
		<p v-else-if="!rows.length" class="text-muted">Todavía ningún comprador cargó vehículos.</p>
		<b-table-simple v-else small responsive stacked="md">
			<b-thead>
				<b-tr>
					<b-th>Marca</b-th>
					<b-th>Modelo</b-th>
					<b-th>Año</b-th>
					<b-th>Compradores</b-th>
					<b-th>Repuestos</b-th>
					<b-th>En tu catálogo</b-th>
				</b-tr>
			</b-thead>
			<b-tbody>
				<b-tr v-for="(row, index) in rows" :key="index">
					<b-td stacked-heading="Marca">{{ row.brand }}</b-td>
					<b-td stacked-heading="Modelo">{{ row.model }}</b-td>
					<b-td stacked-heading="Año">{{ row.year || '—' }}</b-td>
					<b-td stacked-heading="Compradores">{{ row.buyers_count }}</b-td>
					<b-td stacked-heading="Repuestos">{{ parts_label(row) }}</b-td>
					<b-td stacked-heading="En tu catálogo">{{ catalog_label(row) }}</b-td>
				</b-tr>
			</b-tbody>
		</b-table-simple>
	</div>
</template>
<script>
/**
 * Reporte "Vehículos de tus compradores" (GET buyer-vehicles/report, PLAN §2.7). Sólo lectura.
 */
export default {
	data() {
		return {
			/* Filas: [{brand, model, year, buyers_count, in_catalog, articles_count}]. */
			rows: [],
			/* Compradores distintos con al menos un vehículo. */
			total_buyers: 0,
			loading: false,
			load_failed: false,
		}
	},
	created() {
		this.load_report()
	},
	methods: {
		/**
		 * Lee el reporte. Prende y apaga el indicador global de carga.
		 *
		 * @returns {Promise}
		 */
		load_report() {
			this.loading = true
			this.load_failed = false
			this.$store.commit('auth/setMessage', 'Cargando vehículos de los compradores')
			this.$store.commit('auth/setLoading', true)
			return this.$api.get('buyer-vehicles/report', { skip_global_error_event: true })
				.then(({ data }) => {
					this.$store.commit('auth/setLoading', false)
					this.$store.commit('auth/setMessage', '')
					this.rows = Array.isArray(data && data.rows) ? data.rows : []
					this.total_buyers = Number((data && data.total_buyers) || 0)
					this.loading = false
				})
				.catch(() => {
					this.$store.commit('auth/setLoading', false)
					this.$store.commit('auth/setMessage', '')
					this.rows = []
					this.total_buyers = 0
					this.loading = false
					this.load_failed = true
				})
		},
		/**
		 * Texto de la columna Repuestos.
		 *
		 * @param {Object} row Fila del reporte.
		 * @returns {string} Cantidad de repuestos o «Sin repuestos cargados».
		 */
		parts_label(row) {
			return Number(row.articles_count) > 0 ? String(row.articles_count) : 'Sin repuestos cargados'
		},
		/**
		 * Texto de la columna «En tu catálogo».
		 *
		 * @param {Object} row Fila del reporte.
		 * @returns {string} Sí o No.
		 */
		catalog_label(row) {
			return row.in_catalog ? 'Sí' : 'No'
		},
	},
}
</script>
