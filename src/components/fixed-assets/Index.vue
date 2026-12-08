<template>
	<div class="bienes">

		<!-- Mismo control que usa el resto del sistema para alternar vistas de un módulo. -->
		<horizontal-nav
		class="bienes__nav"
		:items="nav_items"
		:selected_item_value="vista"
		:show_display="false"
		emitir_setSelected_al_inicio
		@setSelected="al_elegir_vista"></horizontal-nav>

		<!-- Barra: frecuencia de los asientos (si usa contabilidad) y botón de amortizar. -->
		<div v-if="vista == 'bienes' && puede_editar" class="bienes__barra">
			<b-form-group
			v-if="usa_contabilidad"
			label="Asientos de amortización"
			class="bienes__frecuencia">
				<b-form-select
				:value="frecuencia"
				:options="opciones_de_frecuencia"
				size="sm"
				data-testid="bienes-frecuencia"
				@change="cambiar_frecuencia"></b-form-select>
			</b-form-group>
			<b-button
			variant="primary"
			size="sm"
			data-testid="bienes-amortizar"
			@click="abrir_amortizar">Amortizar hasta…</b-button>
		</div>

		<b-alert v-if="error" show variant="danger" data-testid="bienes-error">{{ error }}</b-alert>

		<assets-table
		v-if="vista == 'bienes'"
		:key="'bienes-' + refresco"
		:puede_editar="puede_editar"
		@nuevo="abrir_formulario(null)"
		@ver="abrir_detalle"
		@editar="abrir_formulario"
		@baja="abrir_baja"></assets-table>

		<categories-table
		v-else
		:key="'rubros-' + refresco"
		:puede_editar="puede_editar"
		:usa_contabilidad="usa_contabilidad"></categories-table>

		<asset-form-modal
		:bien="bien_elegido"
		@guardado="recargar"></asset-form-modal>

		<asset-detail-modal :bien="bien_elegido"></asset-detail-modal>

		<disposal-modal
		:bien="bien_elegido"
		@guardado="recargar"></disposal-modal>

		<depreciate-modal @guardado="recargar"></depreciate-modal>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Orquestador de "Bienes de uso": solo layout y registro de sub-componentes.

	Vistas (la activa se refleja en la URL, /bienes-de-uso/<vista>):
	- bienes: listado con valor residual contable a una fecha, alta, detalle, baja o venta y "Amortizar hasta…".
	- rubros: rubros de bienes de uso y, con Contabilidad, las cuentas de cada uno.
*/
const VISTAS_VALIDAS = ['bienes', 'rubros']

export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		AssetsTable: () => import('@/components/fixed-assets/AssetsTable'),
		CategoriesTable: () => import('@/components/fixed-assets/CategoriesTable'),
		AssetFormModal: () => import('@/components/fixed-assets/AssetFormModal'),
		AssetDetailModal: () => import('@/components/fixed-assets/AssetDetailModal'),
		DisposalModal: () => import('@/components/fixed-assets/DisposalModal'),
		DepreciateModal: () => import('@/components/fixed-assets/DepreciateModal'),
	},
	data() {
		return {
			/* Vista activa. */
			vista: 'bienes',
			/* Frecuencia de los asientos del comercio ('monthly' | 'annual'). */
			frecuencia: 'monthly',
			/* Bien que están usando los modales (null: alta de uno nuevo). */
			bien_elegido: null,
			/* Contador que se suma cada vez que hay que volver a pedir los datos de la vista activa. */
			refresco: 0,
			/* Error de la API al cambiar la frecuencia. */
			error: '',
			/* Opciones del selector de frecuencia. */
			opciones_de_frecuencia: [
				{ value: 'monthly', text: 'Uno por mes' },
				{ value: 'annual', text: 'Uno por ejercicio' },
			],
		}
	},
	computed: {
		/**
		 * ¿El usuario puede cargar, editar, dar de baja y amortizar?
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('bienes_uso.editar')
		},
		/**
		 * ¿El comercio usa Contabilidad? (muestra la frecuencia de los asientos y las cuentas de los rubros)
		 *
		 * @returns {Boolean}
		 */
		usa_contabilidad() {
			return !!this.hasExtencion('contabilidad')
		},
		/**
		 * Items del horizontal-nav: `route_value` coincide con VISTAS_VALIDAS.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			return [
				{ name: 'Bienes', route_value: 'bienes', testid: 'bienes-vista-bienes' },
				{ name: 'Rubros', route_value: 'rubros', testid: 'bienes-vista-rubros' },
			]
		},
	},
	watch: {
		/* La URL manda: un clic en el menú o un enlace directo cambian la vista aunque el componente ya esté montado. */
		'$route.params.view'(view) {
			this.aplicar_vista_de_la_url(view)
		},
	},
	created() {
		this.aplicar_vista_de_la_url(this.$route.params.view)
		this.cargar_frecuencia()
	},
	methods: {
		/**
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en los bienes.
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			this.vista = VISTAS_VALIDAS.indexOf(view) != -1 ? view : 'bienes'
		},
		/**
		 * Cambia de vista y la refleja en la URL sin agregar historial (el catch vacío es por el
		 * NavigationDuplicated de vue-router 3).
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_vista(item) {
			let vista = item && item.route_value ? item.route_value : 'bienes'
			if (vista == this.vista && this.$route.params.view == vista) {
				return
			}
			this.vista = vista
			this.$router.replace({ name: 'bienes_de_uso', params: { view: vista } }).catch(function() {})
		},
		/**
		 * Pide la frecuencia de los asientos (solo importa si el comercio usa Contabilidad).
		 *
		 * @returns {void}
		 */
		cargar_frecuencia() {
			let self = this
			this.$store.commit('auth/setMessage', 'Cargando la configuración de bienes de uso')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fixed-assets/settings', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.frecuencia = res.data.model.frequency
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
			})
		},
		/**
		 * Guarda la frecuencia elegida (vale para las corridas que se creen después).
		 *
		 * @param {String} frecuencia 'monthly' | 'annual'.
		 * @returns {void}
		 */
		cambiar_frecuencia(frecuencia) {
			let self = this
			this.error = ''
			this.$store.commit('auth/setMessage', 'Guardando la frecuencia de los asientos')
			this.$store.commit('auth/setLoading', true)
			this.$api.put('fixed-assets/settings', { frequency: frecuencia }, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.frecuencia = res.data.model.frequency
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Abre un modal sobre un bien. 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma
		 * sincrónica y el modal tiene que haber recibido ya el bien por la prop.
		 *
		 * @param {String} id Id del modal.
		 * @param {Object|null} bien
		 * @returns {void}
		 */
		abrir(id, bien) {
			let self = this
			// Copia: así abrir el mismo bien dos veces vuelve a cargar sus datos.
			this.bien_elegido = bien ? Object.assign({}, bien) : null
			this.$nextTick(function() {
				self.$bvModal.show(id)
			})
		},
		/**
		 * @param {Object|null} bien null = alta.
		 * @returns {void}
		 */
		abrir_formulario(bien) {
			this.abrir('bienes-formulario', bien)
		},
		/**
		 * @param {Object} bien
		 * @returns {void}
		 */
		abrir_detalle(bien) {
			this.abrir('bienes-detalle', bien)
		},
		/**
		 * @param {Object} bien
		 * @returns {void}
		 */
		abrir_baja(bien) {
			this.abrir('bienes-baja', bien)
		},
		/**
		 * @returns {void}
		 */
		abrir_amortizar() {
			this.abrir('bienes-amortizar', null)
		},
		/**
		 * Un modal guardó algo: se vuelve a pedir lo que muestra la vista activa.
		 *
		 * @returns {void}
		 */
		recargar() {
			this.refresco++
		},
	},
}
</script>
<style lang="sass">
.bienes
	&__nav
		margin-bottom: 14px

	&__barra
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 8px 16px
		margin-bottom: 14px

		.form-group
			margin-bottom: 0

	&__frecuencia
		min-width: 200px
</style>
