import computed from '@/mixins/vender/computed'

/*
	El id del metodo de pago "Efectivo" en el catalogo current_acount_payment_methods.

	No es un bug que este fijo: ese catalogo es GLOBAL, no por comercio, y lo siembra
	CurrentAcountPaymentMethodSeeder siempre en el mismo orden (1 Cheque, 2 Debito,
	3 Efectivo, 4 Transferencia, 5 Credito, 6 Mercado Pago, 7 Retencion), con la advertencia
	en el propio seeder de que las filas nuevas van al final justamente porque el 1 y el 3 se
	usan hardcodeados. Asi que el 3 es el Efectivo en todas las bases, y es el fallback del
	formulario de cobro cuando el dueño no configuro default_current_acount_payment_method_id.
*/
const METODO_DE_PAGO_EFECTIVO = 3

export default {
	mixins: [computed],
    computed: {
        exigir_eleccion_medio_pago() {
            return !!(this.owner && this.owner.vender_exigir_eleccion_medio_pago)
        },
    },
    data() {
        return {
            intentos_volver_a_llamar_default_payment_method: 0,
        }
    },
	methods: {

        /**
         * Aplica la configuración del comercio para iniciar el cobro de la venta.
         * @param {boolean} force_reset true: reemplaza el método actual (tras venta o reset explícito).
         *                            false: solo asigna si aún no hay método (id 0), p. ej. al entrar a Vender.
         */
        setDefaultPaymentMethod(force_reset = false) {
            /*
                Editando un comprobante guardado no se aplica ningun default: la venta ya tiene su
                metodo de pago (o ninguno, a proposito, si va a la cuenta corriente).

                El guard va ACA ADENTRO y no en el llamador porque lo que produce el bug son los
                reintentos: cuando la autenticacion no esta lista, esta funcion se reagenda sola a
                los 2, 4, 6, 8 y 10 segundos, y la venta que se esta editando se aplica a los 500
                ms. Todos los reintentos caen despues. Un guard en el llamador no los frena.

                force_reset en true se usa al limpiar el formulario para empezar otra venta.

                Ojo con por que no alcanza el guard de abajo: una venta a cuenta corriente tiene
                current_acount_payment_method_id en 0, que es falsy, o sea que justo el estado que
                hay que proteger es el que ese guard no distingue de "el usuario no eligio nada".
            */
            if (!force_reset && (this.$store.getters['vender/previus_sales/editando_venta_previa'] || !!this.$store.state.vender.budget)) {
                return
            }
            // Un ID 0 con Cuenta corriente elegida representa una decisión, no un medio faltante.
            if (this.$store.getters['vender/cuenta_corriente_elegida']) {
                return
            }
            // Sin forzar: conservar la selección del usuario al volver a Vender desde otro módulo
            if (!force_reset && this.current_acount_payment_method_id) {
                return
            }
            if (!this.authenticated || !this.owner) {
                this.volver_a_llamar_default_payment_method()
                return
            }

            if (this.exigir_eleccion_medio_pago) {
                if (force_reset) {
                    this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)
                }
                return
            }

            const metodo = this.owner.default_current_acount_payment_method_id || METODO_DE_PAGO_EFECTIVO
            this.$store.commit('vender/setCurrentAcountPaymentMethodId', metodo)
        },
        /**
         * Reintenta al completar la autenticación, respetando la selección que haya desde entonces.
         */
        volver_a_llamar_default_payment_method() {
            if (this.intentos_volver_a_llamar_default_payment_method < 5) {
                setTimeout(() => {
                    if (this._isDestroyed) {
                        return
                    }
                    this.intentos_volver_a_llamar_default_payment_method++
                    this.setDefaultPaymentMethod()
                }, 2000)
            }
        },

        
        bloquear_metodo_de_pago() {
            if (!this.omitir_en_cuenta_corriente) {
                this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)
                this.$store.commit('vender/setSelectedPaymentMethods', [])
                /* Sin reparto activo, los montos de descuento/recargo que dejo el reparto anterior no aplican mas */
                this.$store.commit('vender/set_modal_payment_methods', [])
            }
        },
        bloquear_caja() {
            if (!this.omitir_en_cuenta_corriente) {
                this.$store.commit('vender/set_caja_id', 0)
            }
        },
        habilitar_metodo_de_pago() {
            // Sacar el cliente puede volver la venta a contado. Conservá el medio de esta venta.
            if (this.exigir_eleccion_medio_pago) {
                return
            }
            this.$store.commit('vender/setCurrentAcountPaymentMethodId', METODO_DE_PAGO_EFECTIVO)
        },
	}
}
