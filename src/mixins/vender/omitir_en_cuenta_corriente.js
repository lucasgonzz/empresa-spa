import computed from '@/mixins/vender/computed'
export default {
	mixins: [computed],
    data() {
        return {
            intentos_volver_a_llamar_set_omitir_en_cuenta_corriente: 0,
        }
    },
	methods: {
        /**
         * Elige cuenta corriente y limpia todo estado de cobro de la venta.
         * El caller recalcula el total cuando termina de cambiar el cliente o el medio.
         */
        elegir_cuenta_corriente_como_medio() {
            this.$store.commit('vender/set_omitir_en_cuenta_corriente', 0)
            this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)
            this.$store.commit('vender/setSelectedPaymentMethods', [])
            this.$store.commit('vender/set_payment_method_discount_percentage', null)
            this.$store.commit('vender/set_payment_method_discount_amount', null)
            this.$store.commit('vender/set_modal_payment_methods', [])
            this.$store.commit('vender/current_acount_payment_methods/set_payment_methods', [])
            this.$store.commit('vender/current_acount_payment_methods_with_discounts/set_payment_methods', [])
            this.$store.commit('vender/set_caja_id', 0)
            this.$store.commit('vender/set_cuota_id', 0)
            this.$store.commit('vender/set_monto_credito', 0)
            this.$store.commit('vender/set_monto_credito_real', null)
            this.$store.commit('vender/set_cantidad_cuotas', 0)
            this.$store.commit('vender/set_cuota_descuento', null)
            this.$store.commit('vender/set_cuota_recargo', null)
            this.$store.commit('vender/set_cuota_monto_descuento', null)
            this.$store.commit('vender/set_cuota_monto_recargo', null)
        },
        /**
         * Aplica siempre_omitir_en_cuenta_corriente del comercio a una venta NUEVA.
         *
         * @param {boolean} force_reset true: es una accion explicita (limpiar, guardar) y aplica
         *                              aunque se este editando un comprobante.
         */
        set_omitir_en_cuenta_corriente(force_reset = false) {
            /*
                Este es el default que produjo el bug de San Cayetano: la venta se guardo yendo a
                la cuenta corriente (omitir en 0) y, dos segundos despues de abrirla para editar,
                el reintento la ponia en 1. Al guardar, la API borraba el movimiento de cuenta
                corriente y no lo recreaba.

                El guard va adentro de la funcion porque es lo unico que frena los reintentos:
                los datos de la venta se aplican a los 500 ms y los reintentos van hasta los 10
                segundos.
            */
            if (!force_reset && (this.$store.getters['vender/previus_sales/editando_venta_previa'] || !!this.$store.state.vender.budget)) {
                return
            }
            // La selección explícita de cobro en el modo nuevo no se pisa con el default.
            if (!force_reset && this.$store.getters['vender/mostrar_cuenta_corriente_como_medio']) {
                return
            }
            if (this.authenticated) {
                if (this.owner.siempre_omitir_en_cuenta_corriente) {
                    this.$store.commit('vender/set_omitir_en_cuenta_corriente', 1)
                } 
            } else {
                this.volver_a_llamar_set_omitir_en_cuenta_corriente(force_reset)
            }

        },
        /**
         * Reintenta cuando la autenticacion todavia no esta lista.
         *
         * @param {boolean} force_reset Mismo criterio que set_omitir_en_cuenta_corriente.
         */
        volver_a_llamar_set_omitir_en_cuenta_corriente(force_reset = false) {
            if (this.intentos_volver_a_llamar_set_omitir_en_cuenta_corriente < 5) {
                setTimeout(() => {
                    this.intentos_volver_a_llamar_set_omitir_en_cuenta_corriente++
                    this.set_omitir_en_cuenta_corriente(force_reset)
                }, 2000)
            }
        },

	}
}