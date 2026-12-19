<template>
	<div v-if="mostrar" class="thermal-ticket-button">
		<b-button
		block
		variant="outline-primary"
		:disabled="imprimiendo"
		@click="imprimir">
			<i class="icon-print"></i>
			Imprimir ticket
		</b-button>
		<small class="text-muted">
			Imprime lo guardado en la impresora de tickets de este puesto
		</small>
	</div>
</template>
<script>
/**
 * Ticket #249: botón «Imprimir ticket» de un movimiento de depósito ya guardado.
 *
 * Pide a la API el ticket de control (sin precios) armado para el ancho de rollo del puesto y lo manda a la
 * impresora del puesto, por el agente de impresión o por QZ Tray, igual que el ticket de venta. No cambia
 * el movimiento ni mueve stock; se puede reimprimir las veces que haga falta, siempre a mano: nunca
 * reintenta solo.
 */
import print_ticket from '@/mixins/sale/print_ticket'
import {
	NO_PRINTER_MESSAGE,
	validate_width,
	show_thermal_ticket_button,
	payload_to_content,
	build_dispatch,
	error_message,
} from '@/utils/deposit_movement_thermal_ticket'
export default {
	mixins: [print_ticket],
	data() {
		return {
			// true mientras se arma y se envía el ticket: deshabilita el botón (evita el doble toque).
			imprimiendo: false,
		}
	},
	computed: {
		/**
		 * Movimiento abierto en el modal.
		 *
		 * @returns {Object|null}
		 */
		model() {
			return this.$store.state.deposit_movement.model
		},
		/**
		 * Si se dibuja el botón: movimiento guardado, no transferencia y opción del dueño encendida.
		 *
		 * @returns {boolean}
		 */
		mostrar() {
			return show_thermal_ticket_button(this.model, this.owner)
		},
	},
	methods: {
		/**
		 * Apaga el estado de "enviando": botón habilitado, loader global fuera y bytes descartados.
		 */
		terminar() {
			this.imprimiendo = false
			this.content = []
			this.$store.commit('auth/setLoading', false)
			this.$store.commit('auth/setMessage', '')
		},
		/**
		 * Envía los bytes del ticket por QZ Tray.
		 *
		 * @param {Object} envio Resultado de build_dispatch para QZ.
		 * @returns {Promise<boolean>} true si se imprimió.
		 */
		imprimir_por_qz(envio) {
			let self = this

			return self.conectar_qz()
			.then(function (conectado) {
				if (!conectado) {
					self.$toast.error(self.mensaje_qz_no_disponible())
					return false
				}

				let config = self.qz.configs.create(envio.printer_name, envio.config)

				return self.qz.print(config, self.content)
				.then(function () {
					return true
				})
			})
			.catch(function (error) {
				console.error('No se pudo imprimir el ticket del movimiento por QZ:', error)
				self.$toast.error('No se pudo imprimir en "' + envio.printer_name + '". Fijate que esté encendida, con papel, y que siga siendo la impresora elegida.')
				return false
			})
		},
		/**
		 * Pide el ticket a la API y lo manda a la impresora del puesto. Un toque, un envío.
		 */
		imprimir() {
			let self = this

			// Mientras hay un envío en curso no se acepta otro toque.
			if (self.imprimiendo) {
				return
			}

			let envio = build_dispatch(self.destino_de_impresion, '')

			if (!envio) {
				self.$toast.error(NO_PRINTER_MESSAGE)
				return
			}

			let ancho = self.ancho_impresora
			let validacion = validate_width(ancho)

			if (!validacion.valid) {
				self.$toast.error(validacion.message)
				return
			}

			self.imprimiendo = true
			self.$store.commit('auth/setMessage', 'Armando el ticket del movimiento')
			self.$store.commit('auth/setLoading', true)

			// Los errores se muestran una sola vez (en este botón): se apagan el aviso global y el toast de validación.
			self.$api.get('deposit-movement/' + self.model.id + '/thermal-ticket?ancho_mm=' + encodeURIComponent(ancho), {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function (res) {
				self.content = payload_to_content(res.data.payload_base64)

				if (envio.channel === 'agente') {
					return self.imprimir_por_agente(self.destino_de_impresion)
				}

				return self.imprimir_por_qz(envio)
			})
			.then(function (enviado) {
				self.terminar()

				if (enviado) {
					self.$toast.success('Ticket enviado a "' + envio.printer_name + '" (' + ancho + ' mm).')
				}
			})
			.catch(function (error) {
				self.terminar()
				self.$toast.error(error_message(error))
			})
		},
	},
}
</script>
<style lang="sass" scoped>
.thermal-ticket-button
	margin-top: 8px
	text-align: center
</style>
