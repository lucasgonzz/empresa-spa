<template>
	<!--
		Punto de venta de ARCA de un QR. Con una API vieja (el QR no trae afip_information_id) o sin puntos
		de venta cargados, no se dibuja.
	-->
	<div
	v-if="visible"
	class="mercado-pago-qr-punto">
		<label
		:for="'mercado-pago-qr-punto-' + qr.id"
		class="mercado-pago-qr__label">Punto de venta de ARCA</label>

		<b-form-select
		:id="'mercado-pago-qr-punto-' + qr.id"
		data-testid="mercado-pago-qr-punto-de-venta"
		class="mercado-pago-qr-punto__select"
		:options="opciones"
		:disabled="guardando"
		v-model="seleccionado"
		@change="guardar"></b-form-select>

		<p class="mercado-pago-qr-punto__ayuda">
			Al cobrar con este QR, Vender elige este punto de venta (le gana al del método de pago).
		</p>
	</div>
</template>
<script>
import mercado_pago_qr from '@/mixins/mercado_pago_qr'
import { puntos_para_el_qr } from '@/utils/punto_de_venta_del_qr'

/**
 * Selector del punto de venta de ARCA de un QR: guarda al cambiar (`PUT /api/mercado-pago/qr/cajas/{id}`)
 * y emite `actualizado` con el QR que devuelve la API.
 */
export default {
	name: 'MercadoPagoQrPuntoDeVentaDelQr',
	mixins: [mercado_pago_qr],
	props: {
		// QR con la forma `QrCaja` del contrato
		qr: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			// Punto elegido en el select (null = sin punto)
			seleccionado: this.qr.afip_information_id || null,
			guardando: false,
		}
	},
	computed: {
		/**
		 * Catálogo de puntos de venta del comercio.
		 *
		 * @returns {Array}
		 */
		puntos_de_venta() {
			return this.$store.state.afip_information.models || []
		},
		/**
		 * Si se dibuja: la API tiene que mandar la clave y tiene que haber algún punto de venta.
		 *
		 * @returns {Boolean}
		 */
		visible() {
			return typeof this.qr.afip_information_id != 'undefined' && this.puntos_de_venta.length > 0
		},
		/**
		 * Opciones del select.
		 *
		 * @returns {Array}
		 */
		opciones() {
			return puntos_para_el_qr(this.puntos_de_venta, this.qr)
		},
	},
	watch: {
		/**
		 * Lo guardado manda si el QR cambia desde afuera.
		 */
		'qr.afip_information_id'(valor) {
			this.seleccionado = valor || null
		},
	},
	methods: {
		/**
		 * Guarda el punto elegido. Si falla, el select vuelve al valor guardado.
		 *
		 * @param {Number|null} valor Punto elegido.
		 * @returns {void}
		 */
		guardar(valor) {
			let self = this
			self.guardando = true
			this.$store.commit('auth/setMessage', 'Guardando el punto de venta del QR')
			this.$store.commit('auth/setLoading', true)

			this.qr_actualizar_punto_de_venta(this.qr.id, valor)
			.then(res => {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success('Punto de venta del QR guardado')
				self.$emit('actualizado', res.data.qr)
			})
			.catch(err => {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.seleccionado = self.qr.afip_information_id || null
				console.log(err)
				self.$toast.error(self.qr_mensaje_de_error(err, 'No se pudo guardar el punto de venta del QR'))
			})
		},
	},
}
</script>
<style lang="sass">
.mercado-pago-qr-card
	// Renglón propio dentro del ítem de la lista, alineado con el texto (después de la miniatura)
	.mercado-pago-qr-punto
		flex-basis: 100%
		min-width: 0
		padding-left: 76px

	.mercado-pago-qr-punto__select
		width: 100%
		max-width: 420px

	.mercado-pago-qr-punto__ayuda
		margin: 4px 0 0
		font-size: 12px
		color: var(--color-text-secondary)

@media (max-width: 575px)
	.mercado-pago-qr-card
		.mercado-pago-qr-punto
			padding-left: 0

		.mercado-pago-qr-punto__select
			max-width: none
</style>
