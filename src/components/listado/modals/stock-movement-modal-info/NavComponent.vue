<template>
	<div 
	class="nav-stock-movements m-b-15 j-start">
		<div
		class="j-start align-center w-100">
			Mostrar los ultimos 
			<b-form-input
			type="number"
			min="1"
			v-model="ultimos_movimientos"></b-form-input>
			movimientos
		</div>

		<b-form-select
		v-model="concepto_id"
		:options="options"></b-form-select>

		<b-button
		data-testid="btn-buscar-movimientos"
		@click="search"
		variant="primary">
			<i class="icon-search"></i>
		</b-button>

		<!-- Abre o cierra el panel de búsqueda avanzada; el número son los filtros activos -->
		<b-button
		data-testid="btn-busqueda-avanzada"
		@click="toggle_busqueda_avanzada"
		variant="outline-primary">
			Búsqueda avanzada<span v-if="filtros_activos > 0"> ({{ filtros_activos }})</span>
		</b-button>
	</div>
</template>
<script>
export default {
	computed: {
		ultimos_movimientos: {
			get() {
				return this.$store.state.article.stock_movement.ultimos_movimientos
			},
			set(value) {
				this.$store.commit('article/stock_movement/set_ultimos_movimientos', value)
			},
		},
		concepto_id: {
			get() {
				return this.$store.state.article.stock_movement.concepto_id
			},
			set(value) {
				this.$store.commit('article/stock_movement/set_concepto_id', value)
			},
		},
		options() {
			let options = [
				{
					value: 0,
					text: 'Todos'
				}
			]

			this.concepto_stock_movement.forEach(concepto => {
				options.push({
					value: concepto.id,
					text: concepto.name 
				})
			})

			return options
		},
		concepto_stock_movement() {
			return this.$store.state.concepto_stock_movement.models
		},
		article() {
			return this.$store.state.article.model
		},
		/**
		 * Cantidad de filtros avanzados cargados (para el contador del botón).
		 */
		filtros_activos() {
			return this.$store.getters['article/stock_movement/filtros_avanzados_activos']
		},
		/**
		 * ¿Está abierto el panel de búsqueda avanzada?
		 */
		busqueda_avanzada_visible() {
			return this.$store.state.article.stock_movement.busqueda_avanzada_visible
		},
	},
	methods: {
		/**
		 * Alterna la visibilidad del panel de búsqueda avanzada.
		 */
		toggle_busqueda_avanzada() {
			this.$store.commit('article/stock_movement/set_busqueda_avanzada_visible', !this.busqueda_avanzada_visible)
		},
		search() {
			this.$store.dispatch('article/stock_movement/getModels', this.article)
		}
	}
}
</script>
<style lang="sass">
.nav-stock-movements
	// Sólo en pantallas angostas la fila se envuelve (en escritorio queda en una línea como siempre)
	@media (max-width: 767px)
		flex-wrap: wrap
		gap: 8px 0

	input  
		width: 80px
		margin: 0 10px

	select  
		width: 250px
		margin-right: 15px
</style>