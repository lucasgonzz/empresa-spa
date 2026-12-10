<template>
	<!--
		Grupo "Devoluciones" del modal de la venta: pide a la API las devoluciones (notas de crédito
		con artículos) de la venta y muestra una tarjeta por cada una, con su tabla de artículos y el
		botón Imprimir.
	-->
	<div
	class="devoluciones-venta"
	data-testid="devoluciones-de-la-venta">

		<p
		v-if="!cargando && !devoluciones.length"
		class="devoluciones-venta__vacio">
			No hay devoluciones para mostrar.
		</p>

		<devolucion
		v-for="devolucion in devoluciones"
		:key="devolucion.id"
		:devolucion="devolucion"></devolucion>

	</div>
</template>
<script>
import axios from 'axios'
export default {
	name: 'DevolucionesDeLaVenta',
	components: {
		Devolucion: () => import('@/components/ventas/modals/devoluciones/Devolucion'),
	},
	props: {
		// Venta abierta en el modal (necesita `id`).
		sale: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			// Devoluciones de la venta, en el contrato de GET sale/{id}/devoluciones.
			devoluciones: [],
			// true mientras viaja el pedido.
			cargando: false,
		}
	},
	watch: {
		/**
		 * Vuelve a pedir las devoluciones cuando se abre otra venta en el mismo modal.
		 */
		'sale.id'() {
			this.cargar()
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide las devoluciones de la venta con el indicador global de carga.
		 *
		 * @returns {void}
		 */
		cargar() {
			if (!this.sale || !this.sale.id) {
				this.devoluciones = []
				return
			}
			const sale_id = this.sale.id
			this.cargando = true
			this.$store.commit('auth/setMessage', 'Cargando devoluciones')
			this.$store.commit('auth/setLoading', true)
			axios.get('/api/sale/' + sale_id + '/devoluciones')
			.then(res => {
				this.cargando = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
				// Si mientras tanto se abrió otra venta, esta respuesta ya no corresponde.
				if (this.sale && this.sale.id == sale_id) {
					this.devoluciones = res.data.devoluciones
				}
			})
			.catch(err => {
				console.log(err)
				this.cargando = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
			})
		},
	},
}
</script>
<style lang="sass">
.devoluciones-venta
	// Grilla responsive: una tarjeta por fila en teléfono y dos desde ~768px (cada una necesita ~320px).
	display: grid
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr))
	gap: 12px
	width: 100%
	color: var(--color-text-primary)

	&__vacio
		grid-column: 1 / -1
		margin: 0
		color: var(--color-text-secondary)
</style>
