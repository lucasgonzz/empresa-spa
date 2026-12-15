<template>
	<!-- Panel de búsqueda avanzada: vive fuera de .nav-stock-movements para no heredar sus anchos fijos -->
	<div
	v-if="visible"
	data-testid="busqueda-avanzada"
	class="busqueda-avanzada m-b-15">
		<div class="busqueda-avanzada-grilla">
			<!-- Sucursal: sólo con 2 o más sucursales -->
			<b-form-group
			v-if="muestra_sucursales"
			label="Sucursal"
			class="m-b-0">
				<b-form-select
				data-testid="filtro-movimientos-sucursal"
				v-model="address_id"
				:options="opciones_sucursal"></b-form-select>
			</b-form-group>

			<b-form-group
			label="Fecha desde"
			class="m-b-0">
				<b-form-input
				data-testid="filtro-movimientos-fecha-desde"
				type="date"
				v-model="fecha_desde"></b-form-input>
			</b-form-group>

			<b-form-group
			label="Fecha hasta"
			class="m-b-0">
				<b-form-input
				data-testid="filtro-movimientos-fecha-hasta"
				type="date"
				v-model="fecha_hasta"></b-form-input>
			</b-form-group>

			<b-form-group
			label="Cantidad desde"
			class="m-b-0">
				<b-form-input
				data-testid="filtro-movimientos-cantidad-min"
				type="number"
				step="any"
				v-model="cantidad_min"></b-form-input>
			</b-form-group>

			<b-form-group
			label="Cantidad hasta"
			class="m-b-0">
				<b-form-input
				data-testid="filtro-movimientos-cantidad-max"
				type="number"
				step="any"
				v-model="cantidad_max"></b-form-input>
			</b-form-group>

			<b-form-group
			label="Stock resultante desde"
			class="m-b-0">
				<b-form-input
				data-testid="filtro-movimientos-resultante-min"
				type="number"
				step="any"
				v-model="stock_resultante_min"></b-form-input>
			</b-form-group>

			<b-form-group
			label="Stock resultante hasta"
			class="m-b-0">
				<b-form-input
				data-testid="filtro-movimientos-resultante-max"
				type="number"
				step="any"
				v-model="stock_resultante_max"></b-form-input>
			</b-form-group>

			<!-- Sobre qué stock se mide el resultante: sólo si hay sucursales -->
			<b-form-group
			v-if="muestra_sucursales"
			label="Medir el stock resultante"
			class="m-b-0">
				<b-form-select
				data-testid="filtro-movimientos-resultante-en"
				v-model="stock_resultante_en"
				:options="opciones_resultante_en"></b-form-select>
			</b-form-group>
		</div>

		<small class="busqueda-avanzada-ayuda">
			Las cantidades llevan signo: las salidas (ventas) son negativas, una venta de 5 es -5.
		</small>

		<div class="busqueda-avanzada-botones j-start">
			<b-button
			data-testid="btn-buscar-busqueda-avanzada"
			variant="primary"
			@click="buscar">
				Buscar
			</b-button>
			<b-button
			data-testid="btn-limpiar-busqueda-avanzada"
			variant="outline-secondary"
			@click="limpiar">
				Limpiar
			</b-button>
		</div>
	</div>
</template>
<script>
/**
 * Panel de búsqueda avanzada de los movimientos de stock de un artículo: sucursal, fechas, cantidad
 * del movimiento y stock resultante (global o de la sucursal elegida). Los valores viven en el store
 * article/stock_movement; "Buscar" vuelve a pedir los movimientos con esos filtros.
 */
export default {
	computed: {
		/**
		 * ¿Está abierto el panel?
		 */
		visible() {
			return this.$store.state.article.stock_movement.busqueda_avanzada_visible
		},
		/**
		 * Filtros avanzados actuales (estado del store).
		 */
		busqueda() {
			return this.$store.state.article.stock_movement.busqueda_avanzada
		},
		/**
		 * Mismo criterio del sistema para mostrar la interfaz de sucursales (2 o más).
		 */
		muestra_sucursales() {
			return this.$store.getters['address/muestra_sucursales']
		},
		/**
		 * Opciones del select de sucursal: "Todas" más las sucursales del negocio.
		 */
		opciones_sucursal() {
			let opciones = [
				{
					value: null,
					text: 'Todas',
				},
			]

			this.$store.getters['address/sucursales'].forEach(sucursal => {
				opciones.push({
					value: sucursal.id,
					text: sucursal.street,
				})
			})

			return opciones
		},
		/**
		 * Opciones de "medir el stock resultante": la de sucursal queda deshabilitada sin sucursal elegida.
		 */
		opciones_resultante_en() {
			let hay_sucursal = this.busqueda.address_id !== null && this.busqueda.address_id !== '' && this.busqueda.address_id !== undefined

			return [
				{
					value: 'global',
					text: 'Global del artículo',
				},
				{
					value: 'deposito',
					text: 'En la sucursal elegida',
					disabled: !hay_sucursal,
				},
			]
		},
		address_id: {
			get() {
				return this.busqueda.address_id
			},
			set(value) {
				this.set_filtro('address_id', value)
			},
		},
		fecha_desde: {
			get() {
				return this.busqueda.fecha_desde
			},
			set(value) {
				this.set_filtro('fecha_desde', value)
			},
		},
		fecha_hasta: {
			get() {
				return this.busqueda.fecha_hasta
			},
			set(value) {
				this.set_filtro('fecha_hasta', value)
			},
		},
		cantidad_min: {
			get() {
				return this.busqueda.cantidad_min
			},
			set(value) {
				this.set_filtro('cantidad_min', value)
			},
		},
		cantidad_max: {
			get() {
				return this.busqueda.cantidad_max
			},
			set(value) {
				this.set_filtro('cantidad_max', value)
			},
		},
		stock_resultante_min: {
			get() {
				return this.busqueda.stock_resultante_min
			},
			set(value) {
				this.set_filtro('stock_resultante_min', value)
			},
		},
		stock_resultante_max: {
			get() {
				return this.busqueda.stock_resultante_max
			},
			set(value) {
				this.set_filtro('stock_resultante_max', value)
			},
		},
		stock_resultante_en: {
			get() {
				return this.busqueda.stock_resultante_en
			},
			set(value) {
				this.set_filtro('stock_resultante_en', value)
			},
		},
		article() {
			return this.$store.state.article.model
		},
	},
	methods: {
		/**
		 * Guarda un filtro en el store.
		 *
		 * @param {String} campo Nombre del filtro.
		 * @param {*} valor Valor nuevo.
		 */
		set_filtro(campo, valor) {
			this.$store.commit('article/stock_movement/set_filtro_avanzado', {campo: campo, valor: valor})
		},
		/**
		 * Pide los movimientos con los filtros cargados.
		 */
		buscar() {
			this.$store.dispatch('article/stock_movement/getModels', this.article)
		},
		/**
		 * Vacía los filtros avanzados y vuelve a pedir la lista completa.
		 */
		limpiar() {
			this.$store.commit('article/stock_movement/limpiar_busqueda_avanzada')
			this.buscar()
		},
	}
}
</script>
<style lang="sass">
.busqueda-avanzada
	padding: 12px
	background-color: var(--bg-section, #f8fbff)

	.busqueda-avanzada-grilla
		display: grid
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr))
		gap: 12px

	.busqueda-avanzada-ayuda
		display: block
		margin-top: 8px

	.busqueda-avanzada-botones
		margin-top: 12px
		gap: 8px
</style>