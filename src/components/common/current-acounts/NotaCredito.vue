<template>
<b-modal 
v-if="from_model" 
id="current-acounts-nota-credito" 
data-tour="cuentas_corrientes.modal_nota_credito" 
title="Nota Credito" 
hide-footer>
    <!-- Cuentas por unidad (c3): sólo con la extensión `multiempresa`. -->
    <select-unidad-de-negocio
    v-model="business_unit_id"
    :tocada.sync="unidad_tocada"></select-unidad-de-negocio>
    <!--
        Mision soporte-t250-m82: con la extension `nota_credito_proveedor_a_compra` y UNA compra
        pendiente marcada en la cuenta del proveedor, se muestra antes de confirmar a que compra se
        aplica la nota. Sin extension o sin seleccion este bloque no existe y el modal es el de siempre.
    -->
    <div
    v-if="destino.estado == 'valido'"
    class="nota-credito-destino"
    data-testid="nota-credito-destino">
        <div>
            Se aplica primero a
            <strong>{{ destino.movimiento.detalle }}</strong>
            · Saldo pendiente {{ importe_con_formato(destino.saldo) }}
        </div>
        <b-form-checkbox
        v-model="aplicar_a_la_compra"
        class="mt-2">
            Aplicar primero a esta compra
        </b-form-checkbox>
        <div
        v-if="aplicar_a_la_compra && prevision.a_la_compra > 0"
        class="text-muted mt-2"
        data-testid="nota-credito-prevision">
            {{ importe_con_formato(prevision.a_la_compra) }} a esta compra.
            <span v-if="prevision.remanente > 0">
                {{ importe_con_formato(prevision.remanente) }} a las demás deudas pendientes, de la más vieja a la más nueva; si no hay, quedan a favor.
            </span>
        </div>
        <div
        v-else-if="!aplicar_a_la_compra"
        class="text-muted mt-2">
            Se aplicará a la deuda más vieja, como siempre.
        </div>
    </div>
    <div
    v-if="destino.estado == 'invalido'"
    class="nota-credito-destino"
    data-testid="nota-credito-destino-invalido">
        <div>{{ destino.motivo }}</div>
        <b-form-checkbox
        v-model="sin_destino_confirmado"
        class="mt-2">
            Registrarla sin elegir compra (se aplica a la deuda más vieja)
        </b-form-checkbox>
    </div>
    <b-form-group>
        <b-form-input
        type="number"
        min="0"
        @keydown.enter="notaCredito"
        :placeholder="placeholder"
        v-model="form.nota_credito"></b-form-input>
    </b-form-group>
    <b-form-group>
        <b-form-textarea
        type="text"
        @keydown.enter="notaCredito"
        placeholder="Ingrese una descripcion"
        v-model="form.description"></b-form-textarea>
    </b-form-group>
    <btn-loader
    @clicked="notaCredito"
    :loader="loading"
    :disabled="loading || !puede_registrar(destino, sin_destino_confirmado)"
    text="Registrar nota de credito"></btn-loader>
</b-modal>
</template>
<script>
import BtnLoader from '@/common-vue/components/BtnLoader'
import SelectUnidadDeNegocio from '@/components/common/current-acounts/SelectUnidadDeNegocio'
import { parametros_de_unidad } from '@/utils/cuentas_por_unidad'
import {
    destino_de_la_nota_credito,
    aplicacion_prevista,
    parametros_de_destino,
    puede_registrar,
    importe_con_formato,
} from '@/utils/nota_credito_a_compra'

import clients from '@/mixins/clients'
import current_acounts from '@/mixins/current_acounts'
export default {
    name: 'CurrentAcountNotaCredito',
    mixins: [clients, current_acounts],
    components: {
        BtnLoader,
        SelectUnidadDeNegocio,
    },
    data() {
        return {
            form: {
               nota_credito: '',
               description: '',
            },
            loading: false,
            // Unidad de la nota (null = sin unidad) y si la persona ya la eligió a mano.
            business_unit_id: null,
            unidad_tocada: false,
            // Con una compra marcada: si la nota se aplica primero a ella (tildado por defecto).
            aplicar_a_la_compra: true,
            // Con una seleccion invalida: confirma registrarla sin elegir compra.
            sin_destino_confirmado: false,
            // Ultima descripcion que precargamos nosotros, para no pisar lo que escribio la persona.
            descripcion_precargada: '',
        }
    },
    computed: {
        /**
         * Destino de la nota segun la seleccion de la cuenta corriente y la extension del comercio.
         * @returns {Object} {estado, movimiento, saldo, motivo}
         */
        destino() {
            return destino_de_la_nota_credito(
                this.selected_current_acounts,
                this.from_model_name,
                !!this.hasExtencion('nota_credito_proveedor_a_compra')
            )
        },
        /**
         * Id de la compra elegida (o null): dispara el reinicio del bloque cuando cambia la seleccion.
         * @returns {Number|null}
         */
        destino_id() {
            return this.destino.movimiento ? this.destino.movimiento.id : null
        },
        /**
         * Cuanto de lo escrito va a la compra y cuanto al resto de las deudas.
         * @returns {Object} {a_la_compra, remanente}
         */
        prevision() {
            return aplicacion_prevista(this.form.nota_credito, this.destino.saldo)
        },
        placeholder() {
            return `Ingrese el monto de la nota de credito para ${this.from_model.name}`
        },
    },
    watch: {
        /**
         * Cambia la compra marcada: vuelve a tildar "aplicar", suelta la confirmacion de "sin
         * compra" y precarga la descripcion (editable) sin pisar lo que la persona ya escribio.
         */
        destino_id: {
            // immediate: si el modal se crea con la compra ya marcada, tambien se precarga.
            immediate: true,
            handler(nuevo) {
                this.aplicar_a_la_compra = true
                this.sin_destino_confirmado = false

                if (this.form.description == '' || this.form.description == this.descripcion_precargada) {
                    this.descripcion_precargada = nuevo ? 'Aplicada a ' + this.destino.movimiento.detalle : ''
                    this.form.description = this.descripcion_precargada
                }
            },
        },
    },
    methods: {
        importe_con_formato,
        puede_registrar,
        /**
         * Registra la nota. Manda `to_pay_id` sólo con la extension prendida y una compra valida
         * marcada y confirmada; si no, el envio es identico al de siempre.
         */
        notaCredito() {
            // Un envio en curso no se repite: con doble Enter se registrarian dos notas.
            if (this.loading) {
                return
            }
            if (!puede_registrar(this.destino, this.sin_destino_confirmado)) {
                return
            }
            let self = this
            // Si se manda destino (to_pay_id), para avisar luego si la API no lo confirmo.
            let pidio_destino = !!parametros_de_destino(this.destino, this.aplicar_a_la_compra).to_pay_id
            this.$store.commit('auth/setMessage', 'Registrando nota de credito')
            this.$store.commit('auth/setLoading', true)
            this.loading = true
            this.$api.post('/current-acount/nota-credito', {
                credit_account_id   : this.from_credit_account.id,
                model_id            : this.from_model.id,
                model_name          : this.from_model_name,
                form                : this.form,
                ...parametros_de_unidad(this.business_unit_id, this.hasExtencion('multiempresa')),
                ...parametros_de_destino(this.destino, this.aplicar_a_la_compra),
            })
            .then(res => {
                self.$store.commit('auth/setLoading', false)
                self.$store.commit('auth/setMessage', '')
                self.$store.dispatch('current_acount/getModels')
                self.loading = false
                let destino_aplicado = res && res.data && res.data.destino
                if (destino_aplicado) {
                    self.$toast.success('Nota de credito registrada: ' + importe_con_formato(destino_aplicado.aplicado)
                        + ' aplicados a ' + destino_aplicado.detalle)
                } else if (pidio_destino) {
                    // Se pidio un destino y la API no lo confirmo: se avisa, no se da por aplicado.
                    self.$toast.warning('Nota de credito registrada, pero no se confirmo a que compra se aplico. Revisa la cuenta corriente.')
                } else {
                    self.$toast.success('Nota de credito registrada')
                }
                self.$bvModal.hide('current-acounts-nota-credito')
                self.loadModel(self.from_model_name, self.from_model.id)
                self.clear()
                // this.updateClient(this.client)
            })
            .catch(err => {
                self.$store.commit('auth/setLoading', false)
                self.$store.commit('auth/setMessage', '')
                self.loading = false
                // El interceptor muestra los detalles del 422; otro aviso genérico los taparía.
                let respuesta = err && err.response
                if (respuesta && respuesta.status === 422 && respuesta.data && respuesta.data.errors) {
                    return
                }
                // 422 de destino (`error_destino_nota_credito`): trae su mensaje explicado y no se registro nada.
                let mensaje = respuesta && respuesta.data && respuesta.data.message
                self.$toast.error(mensaje || 'Error al registrar nota de credito')
            })
        },
        clear() {
            this.form.nota_credito = ''
            this.form.description = ''
            this.business_unit_id = null
            this.unidad_tocada = false
            this.aplicar_a_la_compra = true
            this.sin_destino_confirmado = false
            this.descripcion_precargada = ''
        }
    }
}
</script>
<style lang="sass">
.nota-credito-destino
	margin-bottom: 1rem
	padding: 0.75rem 1rem
	border-radius: 10px
	background: var(--ficha-superficie, rgba(128, 128, 128, 0.08))
	overflow-wrap: anywhere
</style>
