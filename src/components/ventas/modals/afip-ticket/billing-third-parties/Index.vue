<template>
<div>
	<!--
		Terceros de facturación del cliente de la venta (misión facturar-a-terceros). Se abre sobre
		el modal «Emitir facturas». Este archivo es el orquestador: arma el modal, carga la lista de
		terceros del cliente y reparte el trabajo entre la lista y el formulario.
	-->
	<b-modal
	id="billing-third-parties"
	size="md"
	centered
	scrollable
	hide-footer
	dialog-class="billing-third-parties-dialog"
	:title="titulo"
	@show="al_abrir">

		<div
		class="billing-third-parties"
		data-testid="billing-third-parties">

			<!-- API vieja (sin la ruta de terceros): se avisa sin romper el modal. -->
			<b-alert
			:show="sin_soporte"
			variant="warning"
			class="billing-third-parties__aviso"
			data-testid="billing-third-parties-sin-soporte">
				Esta función necesita la última actualización del sistema.
			</b-alert>

			<b-alert
			:show="!!mensaje_error && !sin_soporte"
			variant="danger"
			class="billing-third-parties__aviso">
				{{ mensaje_error }}
			</b-alert>

			<third-party-list
			v-if="!sin_soporte && vista == 'lista'"
			:terceros="terceros"
			:cargando="cargando"
			@elegir="elegir"
			@editar="editar"
			@borrar="borrar"
			@nuevo="nuevo"></third-party-list>

			<third-party-form
			v-if="!sin_soporte && vista == 'formulario'"
			:key="'form-' + version_formulario"
			:sale_client="sale_client"
			:tercero="tercero_en_edicion"
			:puede_volver="terceros.length > 0"
			@guardado="elegir"
			@volver="volver_a_la_lista"></third-party-form>

		</div>

	</b-modal>
</div>
</template>
<script>
export default {
	components: {
		ThirdPartyList: () => import('@/components/ventas/modals/afip-ticket/billing-third-parties/ThirdPartyList'),
		ThirdPartyForm: () => import('@/components/ventas/modals/afip-ticket/billing-third-parties/ThirdPartyForm'),
	},
	props: {
		// Cliente de la venta que se está facturando (de él son los terceros).
		// OJO: no se llama `client` porque existe un computed GLOBAL `client` (cliente de Vender,
		// mixin global) que en Vue 2 tapa al prop y lo deja en null fuera de Vender.
		sale_client: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			// Terceros ya cargados del cliente.
			terceros: [],
			// 'lista' o 'formulario'.
			vista: 'lista',
			// Tercero que se está editando (null = alta de uno nuevo).
			tercero_en_edicion: null,
			// true mientras corre el GET de la lista.
			cargando: false,
			// true si la API no tiene todavía la ruta de terceros (404).
			sin_soporte: false,
			// Texto de un error de red o del servidor.
			mensaje_error: '',
			// Se incrementa cada vez que se abre el formulario para que arranque con datos nuevos.
			version_formulario: 0,
		}
	},
	computed: {
		/**
		 * Título del modal con el nombre del cliente.
		 *
		 * @returns {String}
		 */
		titulo() {
			return 'Facturar a terceros de ' + (this.sale_client ? this.sale_client.name : '')
		},
	},
	methods: {
		/**
		 * Al abrir el modal: vuelve a pedir la lista (puede haber cambiado) y arranca en ella.
		 */
		al_abrir() {
			this.version_formulario++
			this.sin_soporte = false
			this.mensaje_error = ''
			this.tercero_en_edicion = null
			this.cargar_terceros()
		},
		/**
		 * Trae los terceros del cliente. Con la lista vacía abre directo el formulario. Un 404 es una
		 * API vieja sin la función: se muestra el aviso y el modal no se rompe.
		 */
		cargar_terceros() {
			let self = this

			// Guarda temprana: sin cliente no se hace el pedido ni se prende el indicador global,
			// así el modal nunca queda colgado.
			if (!this.sale_client || !this.sale_client.id) {
				this.cargando = false
				this.mensaje_error = 'No se pudo identificar al cliente de la venta.'
				return
			}

			this.cargando = true
			this.$store.commit('auth/setMessage', 'Buscando los terceros del cliente')
			this.$store.commit('auth/setLoading', true)

			this.$api.get('client/' + this.sale_client.id + '/billing-third-parties')
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false

				self.terceros = res.data.models || []
				self.vista = self.terceros.length ? 'lista' : 'formulario'
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false

				if (err.response && err.response.status == 404) {
					self.sin_soporte = true
					return
				}
				self.mensaje_error = 'No se pudieron cargar los terceros. Probá de nuevo.'
			})
		},
		/**
		 * Un tercero quedó elegido (clic en la lista o recién guardado): avisa al modal de facturar
		 * y se cierra.
		 *
		 * @param {Object} tercero BillingThirdParty serializado.
		 */
		elegir(tercero) {
			this.$emit('elegido', tercero)
			this.$bvModal.hide('billing-third-parties')
		},
		/** Abre el formulario vacío para cargar otro tercero. */
		nuevo() {
			this.version_formulario++
			this.tercero_en_edicion = null
			this.vista = 'formulario'
		},
		/**
		 * Abre el formulario con los datos de un tercero.
		 *
		 * @param {Object} tercero
		 */
		editar(tercero) {
			this.version_formulario++
			this.tercero_en_edicion = tercero
			this.vista = 'formulario'
		},
		/** Vuelve del formulario a la lista. */
		volver_a_la_lista() {
			this.tercero_en_edicion = null
			this.vista = 'lista'
		},
		/**
		 * Borra un tercero (borrado lógico en la API) después de confirmarlo.
		 *
		 * @param {Object} tercero
		 */
		borrar(tercero) {
			let self = this

			this.$bvModal.msgBoxConfirm('¿Borrar a ' + tercero.name + ' de la lista de terceros? Las facturas ya emitidas no cambian.', {
				title: 'Borrar tercero',
				okVariant: 'danger',
				okTitle: 'Borrar',
				cancelTitle: 'Cancelar',
				centered: true,
			})
			.then(confirmado => {
				if (!confirmado) {
					return
				}

				self.$store.commit('auth/setMessage', 'Borrando el tercero')
				self.$store.commit('auth/setLoading', true)

				self.$api.delete('billing-third-parties/' + tercero.id)
				.then(() => {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')

					self.terceros = self.terceros.filter(item => item.id != tercero.id)
					if (!self.terceros.length) {
						self.vista = 'formulario'
					}
				})
				.catch(() => {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.$toast.error('No se pudo borrar el tercero')
				})
			})
		},
	},
}
</script>
<style lang="sass">
// Se pisa el ancho como en confirm-afip-dialog: dos clases por el bootstrap repetido en cada hoja.
.modal-dialog.billing-third-parties-dialog
	max-width: 520px

.billing-third-parties
	color: var(--color-text-primary)

	&__aviso
		font-size: 0.85rem

@media (max-width: 576px)
	.modal-dialog.billing-third-parties-dialog
		max-width: none
		margin: 8px
</style>
