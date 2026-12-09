<template>
	<div class="un">

		<horizontal-nav
		class="un__nav"
		:items="nav_items"
		:selected_item_value="vista"
		:show_display="false"
		emitir_setSelected_al_inicio
		@setSelected="al_elegir_vista"></horizontal-nav>

		<dashboard v-if="vista == 'tablero'" @asignar="al_elegir_vista('unidades')"></dashboard>

		<units-list v-else-if="vista == 'unidades'"></units-list>

		<transfers v-else-if="vista == 'transferencias'"></transfers>

	</div>
</template>
<script>
/*
	Orquestador de "Unidades de negocio": solo layout y registro de sub-componentes.

	Vistas (la activa se refleja en la URL, /unidades-de-negocio/<vista>):
	- tablero: ventas y cajas por unidad y total del negocio, y la deuda de clientes consolidada.
	- unidades: alta, edición y baja de las unidades y su asignación de sucursales, cajas y puntos de venta.
	- transferencias: pedidos, envíos y recepciones de mercadería entre unidades (misión transferencias-entre-unidades, c2).
	Cada solapa se ve según su permiso: `unidades_negocio.index` abre Tablero y Unidades; `unidades_transferencias.index`, Transferencias.
*/
import { pestanias_visibles } from '@/utils/transferencias_entre_unidades'

const VISTAS_VALIDAS = ['tablero', 'unidades', 'transferencias']

export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		Dashboard: () => import('@/components/business-units/Dashboard'),
		UnitsList: () => import('@/components/business-units/UnitsList'),
		Transfers: () => import('@/components/business-units/transfers/Index'),
	},
	data() {
		return {
			/* Vista activa. */
			vista: 'tablero',
		}
	},
	computed: {
		/**
		 * Items del horizontal-nav.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			let todos = [
				{ name: 'Tablero', route_value: 'tablero', testid: 'unidades-de-negocio-vista-tablero' },
				{ name: 'Unidades', route_value: 'unidades', testid: 'unidades-de-negocio-vista-unidades' },
				{ name: 'Transferencias', route_value: 'transferencias', testid: 'unidades-de-negocio-vista-transferencias' },
			]
			let visibles = this.solapas_visibles
			return todos.filter(function(item) {
				return visibles.indexOf(item.route_value) != -1
			})
		},
		/**
		 * Solapas que ve el usuario según sus permisos.
		 *
		 * @returns {Array}
		 */
		solapas_visibles() {
			return pestanias_visibles(this.can)
		},
	},
	watch: {
		/* La URL manda: un clic en el menú estando en otra solapa, o un enlace directo, cambian la vista. */
		'$route.params.view'(view) {
			this.aplicar_vista_de_la_url(view)
		},
	},
	created() {
		this.aplicar_vista_de_la_url(this.$route.params.view)
	},
	methods: {
		/**
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en «tablero».
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			let visibles = this.solapas_visibles
			if (VISTAS_VALIDAS.indexOf(view) != -1 && visibles.indexOf(view) != -1) {
				this.vista = view
			} else {
				/* Sin permiso para la solapa pedida (o sin vista en la URL): la primera que sí ve. */
				this.vista = visibles.length ? visibles[0] : 'tablero'
			}
		},
		/**
		 * Cambia de solapa y lo refleja en la URL sin recargar.
		 *
		 * @param {Object|String} elegido Item del horizontal-nav, o el nombre de la vista (desde «Asignar»).
		 * @returns {void}
		 */
		al_elegir_vista(elegido) {
			let vista = elegido && elegido.route_value ? elegido.route_value : elegido
			if (VISTAS_VALIDAS.indexOf(vista) == -1 || this.solapas_visibles.indexOf(vista) == -1) {
				return
			}
			this.vista = vista
			if (this.$route.params.view != vista) {
				this.$router.replace({ name: this.$route.name, params: { view: vista } }).catch(function() {})
			}
		},
	},
}
</script>
<style lang="sass">
.un
	&__nav
		margin-bottom: 12px
</style>
