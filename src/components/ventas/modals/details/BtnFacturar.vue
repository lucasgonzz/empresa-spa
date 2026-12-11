<template>
	<b-button
	v-if="!sale_details.afip_ticket || tiene_error_de_factura"
	id="btn_facturar"
	data-testid="btn-facturar-venta"
	size="sm"
	@click="facturar"
	variant="primary">
		<i class="bi bi-receipt"></i>
		Emitir factura
		<b-badge
		variant="light"
		class="text-primary"
		v-if="sale_details.afip_tickets.length">
			{{ sale_details.afip_tickets.length }}
		</b-badge>
	</b-button>
</template>
<script>
import afip_ticket from '@/mixins/sale/afip_ticket'
import { punto_fiscal_sugerido_para_la_venta } from '@/utils/punto_fiscal_por_medio_de_pago'
export default {
	mixins: [afip_ticket],
	components: {
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
	},
	computed: {
		/**
		 * Venta cargada en el store del modal de detalle.
		 *
		 * @returns {Object}
		 */
		sale_details() {
			return this.$store.state.sale.model 
		},
		/**
		 * Indica si la factura AFIP quedó con error (sin CAE).
		 *
		 * @returns {boolean}
		 */
		tiene_error_de_factura() {
			return this.sale_details.afip_ticket && !this.sale_details.afip_ticket.cae
		},
	},
	data() {
		return {
			loading: false,
		}
	},
	methods: {
		/**
		 * Abre el modal de confirmación para emitir comprobantes AFIP.
		 */
		facturar() {
			this.$store.commit('sale/setIsSelecteable', 1)
			this.$store.commit('sale/addSelected', this.sale_details)
			this.$bvModal.show('confirm-make-afip-tickets')

			this.set_punto_de_venta()
		},
		/**
		 * Preselecciona el punto de venta AFIP del modal de facturación.
		 *
		 * Gana la sucursal de la venta; si no tiene punto, con la opción «Elegir el punto de venta según
		 * el medio de pago» prendida se sugiere el punto de los medios guardados cuando es único.
		 * Además deja marcado en el store si el punto salió de la sucursal
		 * (punto_de_venta_por_sucursal): solo en ese caso el modal bloquea el select. Se escribe
		 * siempre, true o false, para que una venta sin sucursal -o con una sucursal sin punto de
		 * venta- no herede el bloqueo de la anterior.
		 */
		set_punto_de_venta() {
			// Opción por negocio prendida (0, false o ausente = apagada).
			let punto_fiscal_activo = !!(this.owner && Number(this.owner.auto_afip_information_by_payment_method))

			// Punto sugerido y si salió de la sucursal (ver utils/punto_fiscal_por_medio_de_pago).
			let sugerido = punto_fiscal_sugerido_para_la_venta(
				this.sale_details,
				this.$store.state.afip_information.models,
				this.$store.state.current_acount_payment_method.models,
				punto_fiscal_activo
			)

			if (sugerido.afip_information_id != null) {
				this.$store.commit('afip_ticket/set_afip_information_id', sugerido.afip_information_id)
			} else if (sugerido.limpiar_punto_anterior) {
				// Opción prendida sin punto que sugerir: no heredar el punto de la venta anterior.
				this.$store.commit('afip_ticket/set_afip_information_id', 0)
			}

			this.$store.commit('afip_ticket/set_punto_de_venta_por_sucursal', sugerido.por_sucursal)
		}
	}
}
</script>
