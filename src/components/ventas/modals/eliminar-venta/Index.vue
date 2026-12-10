<template>
	<!--
		Modal de confirmación para eliminar una venta, con el motivo de la baja.

		Reemplaza al confirm genérico ("¿Seguro que quiere eliminar esta venta?"): además de confirmar,
		pide por qué se elimina (un motivo de la lista del negocio o uno escrito a mano) y eso se guarda
		junto con la venta. Lo montan SaleModal.vue (y con él todas las pantallas que abren una venta) y
		se abre desde el botón Eliminar de la venta o desde el tacho de Depósito.

		La venta a eliminar es `$store.state.sale.delete` (la deja puesta `sale/setDelete`).
	-->
	<b-modal
	id="eliminar-venta-con-motivo"
	size="md"
	scrollable
	no-close-on-backdrop
	@show="on_show">

		<template #modal-title>
			Eliminar venta<span v-if="venta_a_eliminar && venta_a_eliminar.num"> N° {{ venta_a_eliminar.num }}</span>
		</template>

		<!-- Aviso de venta facturada: se recomienda la nota de crédito antes de eliminar. -->
		<p
		v-if="aviso_facturada"
		class="eliminar-venta__aviso">
			<i class="bi bi-exclamation-triangle"></i>
			{{ aviso_facturada }}
		</p>

		<p class="eliminar-venta__pregunta">
			¿Por qué querés eliminar esta venta?
		</p>

		<selector-de-motivo
		:motivos="motivos"
		:seleccion="seleccion"
		:texto="texto"
		@update:seleccion="seleccion = $event"
		@update:texto="texto = $event"></selector-de-motivo>

		<nuevo-motivo
		@creado="al_crear_motivo"></nuevo-motivo>

		<!-- La compensación de caja sólo se ofrece si la venta se cobró con métodos de pago. -->
		<div
		v-if="ofrece_compensar_caja"
		class="eliminar-venta__caja">
			<b-form-checkbox
			data-testid="confirm-compensar-caja"
			v-model="compensar_caja">
				Compensar caja (movimiento inverso por cada método de pago con caja)
			</b-form-checkbox>
		</div>

		<template #modal-footer>
			<div class="eliminar-venta__pie">
				<b-button
				variant="outline-secondary"
				:disabled="loading"
				@click="cancelar">
					Cancelar
				</b-button>
				<b-button
				variant="danger"
				data-testid="btn-confirmar-delete-sale"
				:disabled="!puede_confirmar || loading"
				@click="confirmar">
					<span
					v-if="loading"
					class="spinner-border spinner-border-sm"></span>
					Eliminar venta
				</b-button>
			</div>
		</template>

	</b-modal>
</template>
<script>
import afip_ticket from '@/mixins/sale/afip_ticket'
import { motivo_valido, cuerpo_de_eliminacion } from '@/utils/ventas_eliminadas_y_devoluciones'
export default {
	name: 'EliminarVentaConMotivo',
	mixins: [afip_ticket],
	components: {
		SelectorDeMotivo: () => import('@/components/ventas/modals/eliminar-venta/SelectorDeMotivo'),
		NuevoMotivo: () => import('@/components/ventas/modals/eliminar-venta/NuevoMotivo'),
	},
	data() {
		return {
			// Selección actual: id del motivo, OPCION_OTRO_MOTIVO ('otro') o null si no eligió nada.
			seleccion: null,
			// Texto libre escrito cuando la selección es "Otro motivo".
			texto: '',
			// Valor del checkbox de compensar caja (tildado por defecto, como el confirm anterior).
			compensar_caja: true,
			// true mientras viaja el DELETE: bloquea los botones.
			loading: false,
		}
	},
	computed: {
		/**
		 * Venta que se va a eliminar (la deja puesta `sale/setDelete`).
		 *
		 * @returns {Object|null}
		 */
		venta_a_eliminar() {
			return this.$store.state.sale.delete
		},
		/**
		 * Motivos del negocio para mostrar en el selector.
		 *
		 * @returns {Array}
		 */
		motivos() {
			return this.$store.state.sale_deletion_reason.models
		},
		/**
		 * true si la venta se cobró con métodos de pago: sólo entonces tiene sentido compensar la caja.
		 *
		 * @returns {boolean}
		 */
		ofrece_compensar_caja() {
			const venta = this.venta_a_eliminar
			return !!(venta && venta.current_acount_payment_methods && venta.current_acount_payment_methods.length)
		},
		/**
		 * Texto de aviso si la venta está facturada y todavía no tiene nota de crédito facturada.
		 *
		 * @returns {string|null}
		 */
		aviso_facturada() {
			const venta = this.venta_a_eliminar
			if (venta && venta.afip_ticket && !this.tiene_nota_de_credito_facturada(venta)) {
				return 'Esta venta está FACTURADA, se recomienda primero generar una NOTA DE CRÉDITO.'
			}
			return null
		},
		/**
		 * true cuando hay un motivo válido (de la lista, o "Otro motivo" con texto).
		 *
		 * @returns {boolean}
		 */
		puede_confirmar() {
			return motivo_valido(this.seleccion, this.texto)
		},
	},
	methods: {
		/**
		 * Al mostrarse: vuelve a pedir los motivos del negocio y deja el modal en blanco.
		 *
		 * @returns {void}
		 */
		on_show() {
			this.seleccion = null
			this.texto = ''
			this.compensar_caja = true
			this.loading = false
			this.$store.dispatch('sale_deletion_reason/getModels')
		},
		/**
		 * Deja seleccionado el motivo recién creado desde "+ Nuevo motivo".
		 *
		 * @param {Object} motivo Motivo devuelto por la API.
		 * @returns {void}
		 */
		al_crear_motivo(motivo) {
			this.seleccion = motivo.id
		},
		/**
		 * Cierra el modal sin eliminar.
		 *
		 * @returns {void}
		 */
		cancelar() {
			this.$bvModal.hide('eliminar-venta-con-motivo')
		},
		/**
		 * Elimina la venta: deja puesto el motivo y la compensación en el store y despacha `sale/delete`.
		 *
		 * Si sale bien avisa y cierra este modal y el de la venta. Si falla (por ejemplo 422), el detalle
		 * lo muestra el interceptor global y el modal queda abierto para corregir.
		 *
		 * @returns {void}
		 */
		confirmar() {
			if (!this.puede_confirmar || this.loading) {
				return
			}
			this.loading = true
			this.$store.commit('auth/setMessage', 'Eliminando venta')
			this.$store.commit('auth/setLoading', true)
			// Sin casilla (la venta no se cobró con caja) se deja el valor por defecto (compensar), igual que la
			// API cuando el parámetro no viene; con casilla manda lo que eligió el usuario.
			this.$store.commit('sale/setCompensarCajaDelete', this.ofrece_compensar_caja ? this.compensar_caja : true)
			this.$store.commit('sale/setMotivoDelete', cuerpo_de_eliminacion(this.seleccion, this.texto))
			this.$store.dispatch('sale/delete')
			.then(() => {
				this.loading = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
				this.$toast.success('Venta eliminada')
				this.$bvModal.hide('eliminar-venta-con-motivo')
				this.$bvModal.hide('sale')
			})
			.catch(() => {
				this.loading = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
			})
		},
	},
}
</script>
<style lang="sass">
// Estilo del modal de eliminar venta: tokens del tema (modo oscuro), inputs como el resto de los modales.
#eliminar-venta-con-motivo
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

	.eliminar-venta__aviso
		padding: 8px 12px
		border-radius: 10px
		background: var(--bg-section)
		border: 1px solid var(--color-border-secondary)
		color: var(--color-text-primary)
		font-size: 0.9rem

	.eliminar-venta__pregunta
		margin-bottom: 8px
		font-weight: 600
		color: var(--color-text-primary)

	.eliminar-venta__caja
		margin-top: 16px
		padding-top: 12px
		border-top: 1px solid var(--color-border-secondary)
		color: var(--color-text-primary)

	// Pie: los dos botones se reparten el ancho y se apilan si no entran (teléfono de 360px).
	.eliminar-venta__pie
		display: flex
		flex-wrap: wrap
		justify-content: flex-end
		gap: 8px
		width: 100%
		.btn
			flex: 1 1 140px
</style>
