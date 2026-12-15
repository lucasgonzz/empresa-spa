<template>
<b-modal
v-if="from_model"
id="current-acounts-pago"
data-tour="cuentas_corrientes.modal_pago"
@shown="enfocar_primer_monto"
@hidden="limpiar_al_cerrar"
title="Pago">

    <!--
        El total encabeza el modal en vez de ser un campo mas en el medio de la lista: es el numero
        que se viene a mirar y no se tipea --sale de la suma de los metodos de pago de mas abajo
        (update_total)--.

        🔴 SIGUE SIENDO UN <input disabled>, y no un <span>, a proposito. La suite de e2e lo lee con
        `.inputValue()` (e2e/tests/compra-costeo-facturacion.spec.js) y el valor tiene que ser el
        numero crudo, no el formateado con price(). Cambiarlo por texto rompe ese spec sin que nada
        lo avise hasta que Lucas corra la suite. Lo que cambia acá es como se ve, no que elemento es.

        Por eso el input real sigue existiendo tal cual (mismo id, mismo data-testid, mismo
        v-model), pero se oculta visualmente con `.sr-only` (clase de Bootstrap, ya usada en el
        repo). Al lado va un <div> nuevo que muestra el mismo valor formateado con price() y que
        recibe el click/foco: el e2e sigue leyendo el input real, el usuario ve el numero grande.
    -->
    <div class="pago-cc__total">
        <label
        class="pago-cc__total-label"
        for="monto-pago">Total del pago</label>
        <b-form-input
        class="sr-only"
        disabled
        type="number"
        min="0"
        id="monto-pago"
        data-testid="current-acount-pago-total"
        @keydown.enter="hacerPago"
        :placeholder="placeholder"
        v-model="pago.haber"></b-form-input>

        <!--
            role="button"/tabindex/@keydown: no es un <button> porque adentro va un numero
            grande con el estilo de _inputs.sass, no el de un boton -- pero tiene que poder
            recibir foco de teclado igual que cualquier control clickeable. Enter Y espacio,
            como pide WAI-ARIA para un role="button" que no es un <button> nativo.
        -->
        <div
        class="pago-cc__total-display"
        role="button"
        tabindex="0"
        @click="focus_primer_payment_method"
        @keydown.enter="focus_primer_payment_method"
        @keydown.space.prevent="focus_primer_payment_method">{{ price(pago.haber || 0) }}</div>

        <b-button
        size="sm"
        variant="primary"
        class="pago-cc__total-btn"
        v-if="route_name == 'vender' && maked_sale"
        @click="setTotalSale">
            <i class="icon-check"></i>
            Pago el total
        </b-button>

        <!--
            flex: 1 1 100% fuerza su propia linea sea cual sea el ancho -- va DESPUES del boton
            "Pago el total" para que ese boton siga compartiendo la fila con el monto, como antes
            de este cambio, y la ayuda quede como el renglon final de la tarjeta.
        -->
        <p class="pago-cc__total-ayuda">El total se completa solo: sumá el importe en el método de pago de abajo.</p>
    </div>

    <!--
        Cuentas por unidad (c3): select "Unidad" con la sugerida ya elegida (la del movimiento elegido, la de la caja o la de la
        sucursal del usuario). Sólo con la extensión `multiempresa`; sin ella no hay nada nuevo a la vista.
    -->
    <select-unidad-de-negocio
    v-model="business_unit_id"
    :sugerida="unidad_sugerida"
    :tocada.sync="unidad_tocada"></select-unidad-de-negocio>

    <div class="pago-cc__campos">

        <b-form-group
        label="Fecha del pago">
            <b-form-checkbox
            :value="true"
            :unchecked-value="false"
            v-model="pago.current_date">
                Día de hoy
            </b-form-checkbox>
            <b-form-datepicker
            class="m-t-10"
            placeholder="Ingrese la fecha en la que se hizo el pago"
            v-if="!pago.current_date"
            v-model="pago.created_at">
            </b-form-datepicker>
        </b-form-group>

        <b-form-group
        label="Número de orden de compra">
            <b-form-input
            @keydown.enter="hacerPago"
            placeholder="Opcional"
            v-model="pago.numero_orden_de_compra"></b-form-input>
        </b-form-group>

        <b-form-group
        class="pago-cc__campo--ancho"
        label="Descripción">
            <b-form-textarea
            rows="2"
            @keydown.enter="hacerPago"
            placeholder="Ingrese una descripción"
            v-model="pago.description"></b-form-textarea>
        </b-form-group>

        <!--
            Pago de un tercero (misión pago-terceros-cc): sólo en la cuenta de un CLIENTE. Marcada, se elige
            el cliente que en realidad hizo el pago; queda relacionado con el movimiento.
        -->
        <b-form-group
        class="pago-cc__campo--ancho"
        v-if="from_model_name == 'client'">
            <b-form-checkbox
            data-testid="pago-de-tercero"
            v-model="pago_de_tercero">
                Pago de un tercero
            </b-form-checkbox>
            <third-party-payer
            v-if="pago_de_tercero"
            v-model="tercero_del_pago"
            :account_client_id="from_model.id"></third-party-payer>
        </b-form-group>

        <b-form-group
        class="pago-cc__campo--ancho"
        description="Si se activa, solo quedara registrado en la cuenta corriente, pero no impactara en el saldo del cliente"
        v-if="hasExtencion('pagos_provisorios')">
            <b-form-checkbox
            :value="1"
            :unchecked-value="1"
            v-model="pago.is_provisorio">
                Pago Provisorio
            </b-form-checkbox>
        </b-form-group>

    </div>

    <payment-methods
    ref="paymentMethodComponent"
    @hacerPago="hacerPago"
    :pago="pago"
    parent-modal-id="current-acounts-pago"></payment-methods>

    <!--
        El boton pasa al slot #modal-footer para que la franja de 60px, el radio de abajo y el
        separador se los de _modals.sass, igual que a cualquier otro modal del sistema. Antes iba
        suelto en el cuerpo con el modal en `hide-footer`, que es justo lo que la mision del
        21/8/2026 corrigio en el modal de cuentas corrientes que contiene a este.
    -->
    <template #modal-footer>
        <btn-loader
        class="pago-cc__confirmar"
        @clicked="hacerPago"
        :loader="loading"
        data-testid="btn-confirmar-pago"
        data-tour="cuentas_corrientes.boton_confirmar_pago"
        text="Registrar pago"></btn-loader>
    </template>
</b-modal>
</template>
<script>
import PaymentMethods from '@/components/common/current-acounts/pago/PaymentMethods'
import BtnLoader from '@/common-vue/components/BtnLoader'
import SelectUnidadDeNegocio from '@/components/common/current-acounts/SelectUnidadDeNegocio'
import ThirdPartyPayer from '@/components/common/current-acounts/pago/ThirdPartyPayer'
import { parametros_de_unidad, unidad_sugerida_para_cobro } from '@/utils/cuentas_por_unidad'
import { third_party_payload, third_party_error } from '@/utils/third_party_payment'

import clients from '@/mixins/clients'
import current_acounts from '@/mixins/current_acounts'
import metodos_de_pago_validacion from '@/mixins/metodos_de_pago_validacion'
export default {
	name: 'CurrentAcountPago',
    mixins: [clients, current_acounts, metodos_de_pago_validacion],
    components: {
        PaymentMethods,
    	BtnLoader,
        SelectUnidadDeNegocio,
        ThirdPartyPayer,
    },
    data() {
        return {
        	pago: {
                current_date: true,
                description: '',
                created_at: '',
                haber: '',
                is_provisorio: 0,
                current_acount_payment_methods: [],
                // checks: [
                //     {
                //         bank: '',
                //         payment_date: '',
                //         amount: '',
                //         num: '',
                //     },
                // ],
            },
        	loading: false,
            // Unidad del cobro (null = sin unidad) y si la persona ya la eligió a mano (cuentas por unidad, c3).
            business_unit_id: null,
            unidad_tocada: false,
            // Pago de un tercero: casilla y cliente elegido como tercero (sólo cuentas de clientes).
            pago_de_tercero: false,
            tercero_del_pago: null,
        }
    },
    computed: {
        /**
         * Unidad que se sugiere para el cobro: la del primer movimiento elegido que tenga unidad, si no la de la primera caja
         * con unidad, si no la de la sucursal del usuario. null si nada tiene unidad (o sin la extensión).
         *
         * @returns {Number|null}
         */
        unidad_sugerida() {
            if (!this.hasExtencion('multiempresa')) {
                return null
            }
            let lista = this.$store.state.current_acount.to_pay_list || []
            let elegidos = lista.length ? lista : (this.to_pay ? [this.to_pay] : [])
            // Sólo cuando ya llegaron los saldos de ESTA cuenta (traen el corte de activación de las unidades).
            return unidad_sugerida_para_cobro({
                elegidos: elegidos,
                payment_methods: this.pago.current_acount_payment_methods,
                cajas: this.$store.state.caja.models,
                user: this.user,
                addresses: this.$store.state.address.models,
                movimientos: this.$store.state.current_acount.models,
                saldos: this.$store.state.business_unit.saldos_de_cuenta,
                credit_account_id: this.from_credit_account ? this.from_credit_account.id : null,
            })
        },
        title() {
            return `Cuentas corriente de ${this.from_model.name}`
        },
        placeholder() {
            return `Monto total del pago de ${this.from_model.name}`
        },
        to_pay() {
            return this.$store.state.current_acount.to_pay
        },
        /**
         * Ids de los movimientos elegidos cuando el pago es a VARIOS, del mas viejo al mas nuevo.
         * Vacio con uno solo o sin seleccion: ahi no viaja `to_pay_ids` y la API se comporta
         * exactamente como siempre, con `to_pay`.
         *
         * @returns {Array}
         */
        to_pay_ids() {
            let lista = this.$store.state.current_acount.to_pay_list
            if (lista.length >= 2) {
                return lista.map(movimiento => movimiento.id)
            }
            return []
        },
        maked_sale() {
            return this.$store.state.vender.sale 
        },
        payment_plan_cuota() {
            if (this.view == 'planes-de-pago') {
                return this.$store.state.payment_plan_cuota.model 
            } else {
                return null
            }
        },
    },
    methods: {
        /**
         * Enfoca el primer monto cuando el modal termino de mostrarse.
         *
         * Cuelga del @shown del propio <b-modal> y no de un $root.$on: el bus global vive toda la
         * sesion, asi que un listener registrado ahi en mounted seguia corriendo despues de que la
         * instancia se destruia y se acumulaba uno por montaje. Un evento del componente muere con
         * el componente.
         *
         * @returns {void}
         */
        enfocar_primer_monto() {
            setTimeout(() => {
                this.focus_primer_payment_method()
                // this.$refs.paymentMethodComponent.set_all_caja_ids()
            }, 500)
        },
        focus_primer_payment_method() {
            let input = document.getElementsByClassName('payment-method-amount')[0]      
            if (input) {
                input.focus()
            }
        },
        setTotalSale() {
            this.pago.haber = this.maked_sale.total

            let input = document.getElementsByClassName('payment-method-amount')[0]                
            input.value = this.maked_sale.total

            this.pago.current_acount_payment_methods[0].amount = this.maked_sale.total
        },
    	hacerPago() {
            /*
             * Hay tres @keydown.enter="hacerPago" en el modal además del botón, y `loading` se
             * prendía recién después de check(): dos Enter seguidos mandaban dos POST iguales, y
             * con un cheque a endosar el segundo llegaba con el mismo cheque_id (chequeo
             * independiente de la misión cheques-endoso-y-bancos, 21/9/2026). Mientras hay un
             * pago en vuelo no sale otro.
             */
            if (this.loading) {
                return
            }

            if (this.check()) {
        		this.loading = true
                /*
                 * `skip_global_error_event`: el mensaje de un 422 lo muestra el catch de abajo,
                 * una sola vez. Sin la bandera, el interceptor de main.js lo sacaba como warning
                 * y acá encima salía "Error al registrar pago": dos avisos por el mismo motivo
                 * (pasaba con las cajas sin apertura; desde la misión cheques-endoso-y-bancos,
                 * 21/9/2026, también con un cheque que ya no se puede endosar).
                 */
        		this.$api.post('/current-acount/pago', {
                    credit_account_id: this.from_credit_account.id,
                    model_name: this.from_model_name,
        			model_id: this.from_model.id,
        			...this.pago,
                    to_pay: this.to_pay,
                    // Solo con 2 o mas movimientos. `to_pay` (el primero de la lista) viaja siempre,
                    // asi una API que no conoce `to_pay_ids` degrada a "al primero + FIFO".
                    ...(this.to_pay_ids.length >= 2 ? { to_pay_ids: this.to_pay_ids } : {}),
                    payment_plan_cuota: this.payment_plan_cuota,
                    // Cuentas por unidad (c3): sólo con la extensión y una unidad elegida; si no, el pedido de siempre.
                    ...parametros_de_unidad(this.business_unit_id, this.hasExtencion('multiempresa')),
                    // Pago de un tercero: sólo viaja con la casilla marcada y un tercero elegido.
                    ...third_party_payload(this.pago_de_tercero, this.tercero_del_pago, this.from_model_name),
        		}, {
                    skip_global_error_event: true,
                })
        		.then(res => {
                    this.$store.dispatch('current_acount/getModels')
        			this.loading = false
        			this.$toast.success('Pago registrado')
                    this.$bvModal.hide('current-acounts-pago')
                    // this.updateClient(this.from_model)
                    /*
                        El titular vuelve con sus cuentas y el saldo nuevo: con eso se refresca la
                        franja «Saldo actual» del modal, que si no seguía con el saldo viejo hasta
                        reabrirlo (misión prueba-primera-venta, 12/11/2026). Los datos se toman
                        ANTES de clear() y del pedido, que no los cambian pero así no dependen de eso.
                    */
                    let model_name = this.from_model_name
                    let model_id = this.from_model.id
                    let credit_account_id = this.from_credit_account.id
                    // Sin el «Cliente actualizado»: el aviso de esto ya es «Pago registrado».
                    this.loadModel(model_name, model_id, '/', false)
                    .then(() => {
                        this.refrescar_saldo_de_la_cuenta(model_name, model_id, credit_account_id)
                    })
                    this.clear()

                    this.update_ventas()

                    this.update_payment_plan_cuotas()
        		})
        		.catch(err => {
        			this.loading = false
        			console.log(err)

                    /*
                     * La API responde 422 con `message` en lenguaje de comerciante cuando el pago
                     * no puede registrarse (una caja sin apertura; un cheque a endosar que ya se
                     * endosó, se cobró, venció o no es el monto de la fila). Ese texto es el que
                     * el usuario tiene que leer; el genérico queda para cuando no vino ninguno.
                     */
                    let mensaje = 'Error al registrar pago'
                    if (err && err.response && err.response.data && err.response.data.message) {
                        mensaje = err.response.data.message
                    }
        			this.$toast.error(mensaje, {
                        duration: 10000,
                    })
        		})
            }
    	},
        /**
         * Pasa a la franja «Saldo actual» el saldo de la cuenta que trajo el titular recién recargado.
         *
         * @param {string} model_name 'client' o 'provider'.
         * @param {Number} model_id Id del titular.
         * @param {Number} credit_account_id La cuenta en la que se registró el pago.
         * @returns {void}
         */
        refrescar_saldo_de_la_cuenta(model_name, model_id, credit_account_id) {
            let modulo = this.$store.state[model_name]
            if (!modulo || !Array.isArray(modulo.models)) {
                return
            }

            let titular = modulo.models.find(model => model.id == model_id)
            if (!titular || !Array.isArray(titular.credit_accounts)) {
                return
            }

            let cuenta = titular.credit_accounts.find(credit_account => credit_account.id == credit_account_id)
            if (!cuenta) {
                return
            }

            this.$store.commit('current_acount/actualizar_saldo_de_la_cuenta', cuenta)
        },
        update_payment_plan_cuotas() {
            if (this.view == 'planes-de-pago') {
                this.$store.dispatch('payment_plan_cuota/getModels')
            }
        },
        update_ventas() {
            if (this.$store.state.sale.is_filtered) {
                // this.$store.dispatch()
            }
        },
        check() {
            // Una fila con monto y sin metodo elegido la descarta el backend en silencio.
            if (this.hay_metodo_de_pago_sin_elegir(this.pago.current_acount_payment_methods)) {
                return false
            }

            /*
             * Una fila en otra moneda que la de la cuenta necesita cotizacion. Sin ella no hay con
             * que convertir, y la fila se guardaba con el monto nominal en la moneda de la cuenta
             * (USD 10 sobre una cuenta en pesos quedaba como haber $10). La comparacion es contra
             * la moneda de la cuenta que se esta pagando, la misma que usa PaymentMethods.vue como
             * base.
             */
            if (this.hay_moneda_sin_cotizacion(this.pago.current_acount_payment_methods, this.from_credit_account.moneda_id)) {
                return false
            }

            if (this.pago.haber == '') {

                let input = document.getElementsByClassName('payment-method-amount')[0]                
               
                if (input.value != '') {
                    this.pago.haber = input.value
                    console.log('Se puso el pago de '+input.value)
                } else {

                    this.$toast.error('Ingrese el importe del pago')
                    return false
                }

            }
            
            for (const payment_method of this.pago.current_acount_payment_methods) {

                if (payment_method.type && payment_method.type.slug == 'cheque') {
                    if (payment_method.bank == '') {
                        this.$toast.error('Ingrese el banco del cheque')
                        return false 
                    }
                    if (payment_method.payment_date == '') {
                        this.$toast.error('Ingrese la fecha de cobro del cheque')
                        return false
                    } 
                    if (payment_method.amount == '') {
                        this.$toast.error('Ingrese importe del cheque')
                        return false
                    }
                    if (payment_method.num == '') {
                        this.$toast.error('Ingrese el número del cheque')
                        return false
                    }
                }

                // let ok = this.validarNumero(payment_method)

                // console.log(ok)
                
                // if (!ok.ok) {

                //     this.$toast.error(ok.reason)
                //     return false
                // }
            }

            // Pago de un tercero: con la casilla marcada hace falta un cliente distinto al de la cuenta.
            let error_de_tercero = third_party_error(this.pago_de_tercero, this.tercero_del_pago, this.from_model.id)
            if (error_de_tercero) {
                this.$toast.error(error_de_tercero)
                return false
            }

            return true
        },


        /**
         * Valida números en formato estricto: [-]1234 o [-]1234.56
         * - Sin separadores de miles
         * - Punto como separador decimal
         * - Hasta `maxDecimals` decimales (por defecto 2)
         */
        validarNumero(payment_method, maxDecimals = 2) {
            console.log('validarNumero')
            console.log(payment_method)
            let input = payment_method.amount
            if (input == null) return { ok: false, reason: "Monto vacio, complete nuevamente el monto del metodo "+payment_method.name+" por favor" };

            let s = String(input).trim();
            if (s === "") return { ok: false, reason: "Monto vacio, complete nuevamente el monto del metodo "+payment_method.name+" por favor" };

            // No permitimos comas, espacios ni símbolos raros
            console.log('validando comas en '+s)
            if (/[,\s]/.test(s))  {
                console.log('se validaron comas')
                return { ok: false, reason: "Usá punto decimal y sin comas ni espacios" };
            }

            // Construimos regex: entero o entero.dec
            const decPart = maxDecimals > 0 ? `(\\.\\d{1,${maxDecimals}})?` : ""; // <-- opcional
            const re = new RegExp(`^-?\\d+${decPart}$`);

            if (!re.test(s)) {
            if (s.includes(",")) return { ok: false, reason: "No se permite coma, usá punto decimal" };
            if ((s.match(/\./g) || []).length > 1) return { ok: false, reason: "No uses puntos de miles, solo un punto decimal" };
            if (/\.\d{3,}$/.test(s)) return { ok: false, reason: `Máximo ${maxDecimals} decimales` };
            if (/\.$/.test(s)) return { ok: false, reason: "Luego del punto deben ir decimales" };

            return { ok: false, reason: "Formato inválido. Ej: 1234.50 o 1234" };
            }

            const n = Number(s);
            if (!Number.isFinite(n)) return { ok: false, reason: "Número inválido" };

            return { ok: true };
        },

        /**
         * Se ejecuta cuando el modal termina de cerrarse, por el motivo que sea (pago registrado, X,
         * click afuera, ESC).
         *
         * 🔴 Antes `clear()` solo corria al registrar un pago. Cerrar con la X sin pagar dejaba las filas
         * (con la moneda, la cotizacion y el monto de la cuenta que se acababa de mirar) y `to_pay` en el
         * store; el modal destruye su contenido al cerrarse pero `pago` vive en este componente, asi que
         * al abrir OTRA cuenta (en la otra moneda) las filas no se reconstruian y el pago arrancaba con la
         * moneda y el monto de la cuenta anterior. Limpiando aca, cada apertura arranca de cero: las
         * filas las arma el factory de PaymentMethods.vue con la moneda y la cotizacion de la cuenta que
         * se abre. Es idempotente: si `hacerPago` ya llamo a `clear()`, esto no cambia nada.
         */
        limpiar_al_cerrar() {
            this.clear()
        },
        clear() {
            this.business_unit_id = null
            this.unidad_tocada = false
            this.pago_de_tercero = false
            this.tercero_del_pago = null
            this.pago = {
                current_date: true,
                created_at: '',
                haber: '',
                is_provisorio: 0,
                /*
                 * 🔴 SIN FILAS, A PROPOSITO: la fila la arma el factory de PaymentMethods.vue.
                 *
                 * Esto tenia antes una copia a mano de la fila del factory, y la copia se quedaba
                 * atras cada vez que el factory ganaba una clave (cheque_id, la retencion...). Le
                 * faltaban `moneda_id`, `cotizacion`, `amount_cotizado` y `__row_id`: el segundo
                 * pago de la sesion abria con la Cotizacion vacia, y como la SPA no exigia
                 * cotizacion, una fila en dolares sobre una cuenta en pesos se registraba con el
                 * monto nominal (USD 10 -> haber $10).
                 *
                 * El modal es un <b-modal> no estatico, asi que al cerrarse destruye su contenido y
                 * al abrirse vuelve a montar PaymentMethods.vue. Con el array vacio, ese mounted()
                 * (y el del bloque MultiPaymentMethods) crea la primera fila con el factory y con
                 * la moneda y la cotizacion DE LA CUENTA QUE SE ABRE: la misma fila que nace la
                 * primera vez. Dejar aca una fila armada tomaria la moneda de la cuenta que se
                 * acaba de pagar, y si la proxima es otra (en pesos despues de una en dolares) la
                 * fila arrancaria en la moneda equivocada.
                 */
                current_acount_payment_methods: [],
            }
            this.$store.commit('current_acount/setToPay', null)
            // setToPay ya la vacia; se deja explicito para que no dependa de ese detalle: una lista
            // vieja mandaria `to_pay_ids` en el pago siguiente.
            this.$store.commit('current_acount/setToPayList', [])
            this.$store.commit('current_acount/setSelected', [])
        }
    }
}
</script>
<style lang="sass">
// Modal "Pago" de una cuenta corriente. Sin `scoped` a proposito: el prefijo `pago-cc__` ya es
// unico y varias de estas reglas alcanzan a nodos que dibujan componentes hijos (el input de
// b-form-input, el label de b-form-group), que con `scoped` habria que ir a buscar con ::v-deep.
//
// Colores por token de _dark_theme.sass, nunca hexadecimales: los modales de bootstrap-vue se
// montan colgando de <body>, fuera de #app.

// --- El header del modal y el total, pegados arriba -------------------------------------------
//
// Con muchos metodos de pago cargados el CONTENIDO no scrollea solo: scrollea `.modal` entero
// --es quien tiene overflow-y:auto por defecto de bootstrap, porque este modal no lleva la prop
// `scrollable`-- y el total (lo unico que dice cuanto se esta por pagar) se iba de la pantalla
// junto con el titulo. Pedido de Lucas, 4/9/2026.
//
// 🔴 Se resuelve con `position: sticky` sobre el header nativo del modal y sobre el total, y
// A PROPOSITO no agregando la prop `scrollable`. `scrollable` le pone overflow:hidden al
// contenedor de `.modal-body` (bootstrap), y eso recorta lo que se abra adentro del modal y salga
// de su caja: el calendario de `b-form-datepicker` de "Fecha del pago" es EXACTAMENTE el caso que
// ya describe la nota grande de _modals.sass sobre por que `.modal-content` no lleva overflow
// hidden --y ya costo trabajo en otros dos componentes, que tuvieron que pasarle boundary a
// Popper por lo mismo--. Con sticky puro no se agrega ningun overflow:hidden en el camino.
//
// Los dos comparten el mismo contenedor con scroll (`.modal`, no hay ningun overflow:auto propio
// en `.modal-body` ni en `.modal-content`), asi que apilan solos: el header pega a top:0 y el
// total pega justo debajo, a `top: var(--modal-chrome-min-h)` (el alto fijo del header, mismo
// token que usa _modals.sass para header y footer).
// El id no es unico en el repo: ventas/modals/current-acounts/pago/Index.vue declara el mismo
// id="current-acounts-pago" en un componente VIEJO --sin importadores en toda src/, inalcanzable
// desde ninguna ruta hoy--. Si algun dia alguien lo reconecta, hereda este sticky en silencio.
#current-acounts-pago .modal-header
	position: sticky
	top: 0
	z-index: 3
	// Sticky no "hereda" el fondo del contenedor al repintarse: sin esto, el contenido que
	// scrollea por debajo se veria a traves del header. El token es el mismo que ya usa
	// .modal-content en _dark_theme.sass (var(--bg-card)); en claro coincide con el blanco de
	// bootstrap, asi que el estado sin scrollear queda identico a como estaba.
	background: var(--bg-card)

// bootstrap-vue deja .modal-body con el padding: 1rem de Bootstrap en las cuatro puntas. Sin
// sacarle el de arriba, `.pago-cc__total` (primer hijo del body) arranca 16px mas abajo que el
// header, y recien al scrollear esos 16px queda "enganchado" al sticky (top:
// var(--modal-chrome-min-h)) -- un salto visible justo en el momento de pegarse, que es lo que
// Lucas reporto como "se mueve" / "no queda bien anclado" (22/9/2026). Sacando solo el
// padding-top el total queda pegado al header desde que el modal se abre, sin salto ninguno; los
// laterales y el inferior del padding siguen intactos, asi que .pago-cc__campos conserva el
// margen de siempre.
#current-acounts-pago .modal-body
	padding-top: 0

.pago-cc__total
	position: sticky
	top: var(--modal-chrome-min-h)
	z-index: 2
	// Sombra propia y permanente (no solo al pegarse): separa el total de los campos de abajo
	// tanto pegado como sin pegar, mismo criterio de elevacion que .totales-chip.
	box-shadow: 0 1px 3px var(--shadow-color)
	display: flex
	flex-wrap: wrap
	align-items: center
	gap: 10px
	padding: 12px 14px
	margin-bottom: 16px
	border-radius: 12px
	border: 1px solid var(--color-border)
	background: var(--bg-section)

	.pago-cc__total-label
		flex: 1 1 100%
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.78rem
		font-weight: 600
		text-transform: uppercase
		letter-spacing: 0.02em

	// El div que reemplaza visualmente al input (que sigue vivo pero oculto con .sr-only, ver
	// comentario del template). Mismo look que tenia el input deshabilitado: el numero grande que
	// se viene a mirar, ahora ademas clickeable para saltar al primer metodo de pago.
	//
	// 🔴 Un <div> no hereda el font-size que el input real tomaba de _inputs.sass
	// (input.form-control) ni el de _ui_sizes.sass (.ui-small input.form-control): hay que
	// declararlos a mano para que el numero no cambie de tamaño al migrar de elemento.
	.pago-cc__total-display
		flex: 1 1 160px
		min-width: 0
		color: var(--color-text-primary)
		font-weight: 700
		font-size: 1.4rem
		cursor: pointer

		&:hover,
		&:focus-visible
			outline: 2px solid var(--color-primary)
			outline-offset: 2px
			border-radius: 4px

	.pago-cc__total-ayuda
		flex: 1 1 100%
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.72rem

	.pago-cc__total-btn
		flex: 0 0 auto

// El modal se abre tambien en pantallas chicas con el body en .ui-small (_ui_sizes.sass), que le
// baja el font-size a los inputs reales -- este selector replica esa reduccion para el div nuevo.
.ui-small .pago-cc__total-display
	font-size: 1rem

// --- Los campos del pago --------------------------------------------------------------------
.pago-cc__campos
	display: grid
	grid-template-columns: repeat(2, minmax(0, 1fr))
	gap: 12px
	margin-bottom: 16px

	.form-group
		margin-bottom: 0
		min-width: 0

	// `legend` ademas de `label`: b-form-group sin la prop `label-for` dibuja un <fieldset> con
	// <legend>, no un <label> (bootstrap-vue/src/components/form-group/form-group.js:240 y :247).
	// Ninguno de estos campos pasa label-for, asi que una regla que apunte solo a `label` no
	// matchearia ninguna de las tres etiquetas.
	> .form-group > legend,
	> .form-group > label
		display: block
		margin-bottom: 4px
		color: var(--color-text-secondary)
		font-size: 0.78rem
		font-weight: 600
		text-transform: uppercase
		letter-spacing: 0.02em

.pago-cc__campo--ancho
	grid-column: 1 / -1

// Mismo radio/borde/foco que el bloque de metodos de pago (src/sass/_metodos_de_pago.sass), y
// mismos tokens: --metodo-pago-input-radius y --metodo-pago-focus-ring. No se duplican como
// variables nuevas aca porque son custom properties de CSS, globales una vez que el stylesheet
// carga -- no importa en que archivo .sass se declararon.
.pago-cc__campos
	input.form-control,
	select.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		transition: border-color .15s ease, box-shadow .15s ease

		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

// El boton confirmatorio del footer ocupa la franja a la derecha, como el resto de los modales.
.pago-cc__confirmar
	margin: 0

// 576px es el breakpoint `sm` de bootstrap, el mismo que usa el resto del sistema.
@media (max-width: 575.98px)
	.pago-cc__campos
		grid-template-columns: minmax(0, 1fr)
</style>
