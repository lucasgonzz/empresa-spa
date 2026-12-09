<template>
	<div class="cc">

		<h4 class="cc__titulo">Centros de costo</h4>

		<!-- Sin la extensión no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_extension"
		show
		variant="info"
		data-testid="centros-de-costo-sin-extension">
			Esta función no está habilitada para tu comercio.
		</b-alert>

		<!-- Con la extensión pero sin el permiso del empleado. -->
		<b-alert
		v-else-if="!tiene_permiso"
		show
		variant="info"
		data-testid="centros-de-costo-sin-permiso">
			No tenés permiso para administrar los centros de costo.
		</b-alert>

		<template v-else>

			<horizontal-nav
			class="cc__nav"
			:items="nav_items"
			:selected_item_value="vista"
			:show_display="false"
			emitir_setSelected_al_inicio
			@setSelected="al_elegir_vista"></horizontal-nav>

			<centers-list v-if="vista == 'centros'"></centers-list>

			<allocations-report v-else-if="vista == 'imputaciones'"></allocations-report>

			<results-by-center v-else-if="vista == 'resultados' && tiene_contabilidad"></results-by-center>

		</template>

	</div>
</template>
<script>
/*
	Orquestador de "Centros de costo": solo layout y registro de sub-componentes.

	Vistas (la activa se refleja en la URL, /centros-de-costo/<vista>):
	- centros: alta, edición, desactivación y baja de los centros.
	- imputaciones: informe operativo de lo imputado a cada centro (gastos y compras), sin contabilidad.
	- resultados: resultados por centro leídos del mayor (sólo si el comercio también tiene `contabilidad`).
*/
const VISTAS_VALIDAS = ['centros', 'imputaciones', 'resultados']

export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		CentersList: () => import('@/components/cost-centers/CentersList'),
		AllocationsReport: () => import('@/components/cost-centers/AllocationsReport'),
		ResultsByCenter: () => import('@/components/cost-centers/ResultsByCenter'),
	},
	data() {
		return {
			/* Vista activa. */
			vista: 'centros',
		}
	},
	computed: {
		/**
		 * @returns {Boolean} ¿El comercio tiene la extensión `centros_de_costo`?
		 */
		tiene_extension() {
			return !!this.hasExtencion('centros_de_costo')
		},
		/**
		 * @returns {Boolean} ¿El usuario tiene el permiso `centros_de_costo.index`? (el dueño siempre lo tiene)
		 */
		tiene_permiso() {
			return !!this.can('centros_de_costo.index')
		},
		/**
		 * @returns {Boolean} ¿El comercio también tiene contabilidad y el usuario puede verla?
		 */
		tiene_contabilidad() {
			return !!this.hasExtencion('contabilidad') && !!this.can('contabilidad.index')
		},
		/**
		 * Items del horizontal-nav; «Resultados» sólo aparece con contabilidad.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			let items = [
				{ name: 'Centros', route_value: 'centros', testid: 'centros-de-costo-vista-centros' },
				{ name: 'Imputaciones', route_value: 'imputaciones', testid: 'centros-de-costo-vista-imputaciones' },
			]
			if (this.tiene_contabilidad) {
				items.push({ name: 'Resultados', route_value: 'resultados', testid: 'centros-de-costo-vista-resultados' })
			}
			return items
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
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en «centros».
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			this.vista = VISTAS_VALIDAS.indexOf(view) != -1 ? view : 'centros'
		},
		/**
		 * Cambia de vista y la refleja en la URL sin agregar historial (el catch vacío es por el
		 * NavigationDuplicated de vue-router 3).
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_vista(item) {
			let vista = item && item.route_value ? item.route_value : 'centros'
			if (vista == this.vista && this.$route.params.view == vista) {
				return
			}
			this.vista = vista
			this.$router.replace({ name: 'centros_de_costo', params: { view: vista } }).catch(function() {})
		},
	},
}
</script>
<style lang="sass">
.cc
	&__titulo
		margin-bottom: 12px
		color: var(--color-text-primary)

	&__nav
		margin-bottom: 14px
</style>
