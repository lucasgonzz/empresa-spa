<template>
	<div class="contab-diario">

		<date-range-filter @aplicar="cargar(1)"></date-range-filter>

		<div class="contab-diario__barra">
			<p class="contab-diario__ayuda">
				Los asientos de ventas, compras, cobros, pagos y caja se generan solos. Para registrar algo que
				el sistema no asienta por su cuenta, cargá un asiento manual (hace falta el permiso para editar la contabilidad).
			</p>
			<b-button
			v-if="puede_editar"
			variant="primary"
			class="btn-modulo"
			data-testid="contabilidad-nuevo-asiento"
			@click="$emit('nuevo-asiento')">
				Nuevo asiento manual
			</b-button>
		</div>

		<b-alert
		v-if="cargado && !asientos.length"
		show
		variant="info"
		data-testid="contabilidad-diario-vacio">
			No hay asientos entre el {{ fecha_corta(desde) }} y el {{ fecha_corta(hasta) }}.
		</b-alert>

		<entry-card
		v-for="asiento in asientos"
		:key="'asiento-' + asiento.id"
		:asiento="asiento"
		:puede_editar="puede_editar"
		@editar="$emit('editar-asiento', $event)"
		@borrar="confirmar_borrado"></entry-card>

		<!-- Paginado del libro: la API trae 50 asientos por página. -->
		<div
		v-if="paginacion.last_page > 1"
		class="contab-diario__paginado">
			<b-pagination
			:value="paginacion.page"
			:total-rows="paginacion.total"
			:per-page="paginacion.per_page"
			align="center"
			data-testid="contabilidad-diario-paginado"
			@change="cargar"></b-pagination>
		</div>

	</div>
</template>
<script>
import { fecha_corta, mensaje_de_error } from '@/store/accounting'

/*
	Libro diario: los asientos del rango elegido, por fecha y número, de a 50 por página.

	Eventos:
	- nuevo-asiento: se pidió cargar un asiento manual.
	- editar-asiento: se pidió editar un asiento manual (el asiento viaja en el evento).
*/
export default {
	components: {
		DateRangeFilter: () => import('@/components/accounting/DateRangeFilter'),
		EntryCard: () => import('@/components/accounting/journal/EntryCard'),
	},
	data() {
		return {
			/* Ya llegó la primera respuesta (evita mostrar "no hay asientos" mientras carga). */
			cargado: false,
		}
	},
	computed: {
		/**
		 * ¿El usuario puede escribir en la contabilidad (permiso `contabilidad.editar`)? El dueño siempre puede.
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('contabilidad.editar')
		},
		asientos() {
			return this.$store.state.accounting.diario
		},
		paginacion() {
			return this.$store.state.accounting.diario_paginacion
		},
		desde() {
			return this.$store.state.accounting.desde
		},
		hasta() {
			return this.$store.state.accounting.hasta
		},
	},
	created() {
		this.cargar(1)
	},
	methods: {
		/**
		 * Pide una página del diario con el rango vigente.
		 *
		 * @param {Number} pagina Página pedida.
		 * @returns {void}
		 */
		cargar(pagina) {
			let self = this
			this.$store.dispatch('accounting/cargar_diario', pagina)
			.then(function() {
				self.cargado = true
			})
		},
		/**
		 * @param {String} fecha
		 * @returns {String} Fecha como DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * Pide confirmación y borra un asiento manual. Si la API lo rechaza (por ejemplo, período
		 * cerrado) se muestra su mensaje textual.
		 *
		 * @param {Object} asiento Asiento a borrar.
		 * @returns {void}
		 */
		confirmar_borrado(asiento) {
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Se va a borrar el asiento N° ' + asiento.num + ' («' + asiento.description + '»). Esta acción no se puede deshacer.',
				{
					title: 'Borrar asiento manual',
					okTitle: 'Borrar',
					cancelTitle: 'Cancelar',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.borrar(asiento)
				}
			})
		},
		/**
		 * Borra el asiento y vuelve a pedir la página actual.
		 *
		 * @param {Object} asiento Asiento a borrar.
		 * @returns {void}
		 */
		borrar(asiento) {
			let self = this
			this.$store.dispatch('accounting/borrar_asiento', asiento.id)
			.then(function() {
				self.$toast.success('Asiento borrado')
				self.cargar(self.paginacion.page)
			})
			.catch(function(err) {
				self.$toast.error(mensaje_de_error(err, 'No se pudo borrar el asiento'))
			})
		},
	},
}
</script>
<style lang="sass">
.contab-diario
	&__barra
		display: flex
		flex-wrap: wrap
		justify-content: space-between
		align-items: center
		gap: 8px 16px
		margin-bottom: 14px

	&__ayuda
		flex: 1 1 320px
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__paginado
		margin-top: 8px
</style>
