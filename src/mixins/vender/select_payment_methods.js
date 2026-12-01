import vender_set_total from '@/mixins/vender_set_total'
import payment_methods from '@/mixins/vender/guardar_venta/chequeos/payment_methods'
import { precio_unitario_con_cuotas } from '@/utils/descuentos_en_precios'
export default {
	mixins: [vender_set_total, payment_methods],
	computed: {
	
		previus_sale() {
			return this.$store.state.vender.previus_sales.previus_sale
		},
		current_acount_payment_methods() {
			return this.$store.state.current_acount_payment_method.models
		},
		
		vender_current_acount_payment_method_id() {
			return this.$store.state.vender.current_acount_payment_method_id
		},
		modal_payment_metohds() {
			return this.$store.state.vender.modal_payment_methods
		},

	},
	methods: {


		aplicar_monto_descuento(total, current_acount_payment_method_id, selected_payment_method = null) {
			let monto_descuento = 0

			let descuento = this.get_payment_method_discount(current_acount_payment_method_id)

			if (typeof descuento != 'undefined') {
				monto_descuento = total * Number(descuento.discount_percentage) / 100

			} 

			return total - monto_descuento
		},
		get_monto_descuento(total, current_acount_payment_method_id, selected_payment_method = null) {
			let monto_descuento = 0

			let descuento = this.get_payment_method_discount(current_acount_payment_method_id)

			if (typeof descuento != 'undefined') {
				monto_descuento = total * Number(descuento.discount_percentage) / 100
			} 

			return monto_descuento
		},

		get_payment_method_discount(payment_method_id) {
			return this.current_acount_payment_method_discounts.find(payment_method_discount => {
				return payment_method_discount.current_acount_payment_method_id == payment_method_id
			})
		},

		/**
		 * Aplica el ajuste unitario por cuotas de una tarjeta de crédito.
		 *
		 * @param {Number|String} price Precio antes de las cuotas.
		 * @param {Number} current_acount_payment_method_id ID del medio de pago.
		 * @returns {Number}
		 */
		aplicar_cuotas(price, current_acount_payment_method_id) {
			if (!this.es_credito(current_acount_payment_method_id)) {
				return Number(price)
			}
			return precio_unitario_con_cuotas(price, this.cuota_descuento, this.cuota_recargo)
		}

	}
}