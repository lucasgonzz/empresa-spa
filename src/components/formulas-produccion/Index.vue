<template>
	<div class="formulas-produccion">

		<h4 class="formulas-produccion__titulo">Fórmulas y producción</h4>

		<!-- Sin la extensión (o sin el permiso) no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_acceso"
		show
		variant="info"
		data-testid="formulas-produccion-sin-acceso">
			Esta función no está habilitada para tu comercio o tu usuario.
		</b-alert>

		<template v-else>

			<!--
				Mismo control que usa el resto del sistema para alternar vistas de un módulo (ver
				contexto/estilo_interfaz_empresa.md §5), en modo autónomo: la URL decide qué se ve.
			-->
			<horizontal-nav
			class="formulas-produccion__nav"
			:items="nav_items"
			:selected_item_value="vista"
			:show_display="false"
			emitir_setSelected_al_inicio
			@setSelected="al_elegir_vista"></horizontal-nav>

			<formulas v-if="vista == 'formulas'"></formulas>

			<pedidos v-else-if="vista == 'pedidos'"></pedidos>

			<ordenes v-else></ordenes>

		</template>

	</div>
</template>
<script>
/*
	Orquestador de "Fórmulas y producción": solo layout y registro de sub-componentes.

	- Órdenes: se produce de un paso (vista previa → confirmar), con lotes y costo real.
	- Desde pedidos: cuánto producir para los pedidos que faltan entregar, con órdenes planificadas.
	- Fórmulas: qué insumos lleva cada producto, en qué unidad y cuánto rinde cada tanda.

	La vista activa se refleja en la URL (/formulas-produccion/ordenes, /formulas-produccion/pedidos, /formulas-produccion/formulas).
*/
const VISTAS_VALIDAS = ['ordenes', 'pedidos', 'formulas']

export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		Formulas: () => import('@/components/formulas-produccion/formulas/Index'),
		Ordenes: () => import('@/components/formulas-produccion/ordenes/Index'),
		Pedidos: () => import('@/components/formulas-produccion/pedidos/Index'),
	},
	data() {
		return {
			/* Vista activa: 'ordenes' | 'pedidos' | 'formulas'. */
			vista: 'ordenes',
		}
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión y el usuario el permiso de producción?
		 *
		 * @returns {Boolean}
		 */
		tiene_acceso() {
			return !!this.hasExtencion('formulas_produccion') && !!this.can('produccion.index')
		},
		/**
		 * Items del horizontal-nav: `route_value` coincide con VISTAS_VALIDAS para que la pestaña
		 * activa quede sincronizada con la URL sin traducir nombres.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			return [
				{ name: 'Órdenes de producción', route_value: 'ordenes', testid: 'formulas-produccion-vista-ordenes' },
				{ name: 'Desde pedidos', route_value: 'pedidos', testid: 'formulas-produccion-vista-pedidos' },
				{ name: 'Fórmulas', route_value: 'formulas', testid: 'formulas-produccion-vista-formulas' },
			]
		},
	},
	watch: {
		/* La URL manda: un clic en el menú estando en la otra pestaña tiene que cambiar la vista. */
		'$route.params.view'(view) {
			this.aplicar_vista_de_la_url(view)
		},
	},
	created() {
		this.aplicar_vista_de_la_url(this.$route.params.view)
	},
	methods: {
		/**
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en órdenes.
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			this.vista = VISTAS_VALIDAS.indexOf(view) != -1 ? view : 'ordenes'
		},
		/**
		 * Cambia de vista y la refleja en la URL sin agregar historial. El catch vacío es por el
		 * NavigationDuplicated de vue-router 3 cuando la URL ya es esa: no es un error del usuario.
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_vista(item) {
			let vista = item && item.route_value ? item.route_value : 'ordenes'
			if (vista == this.vista && this.$route.params.view == vista) {
				return
			}
			this.vista = vista
			this.$router.replace({ name: 'formulas_produccion', params: { view: vista } }).catch(function() {})
		},
	},
}
</script>
<style lang="sass">
.formulas-produccion
	&__titulo
		margin-bottom: 12px
		color: var(--color-text-primary)

	&__nav
		margin-bottom: 14px
</style>
