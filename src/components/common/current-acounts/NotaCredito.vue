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
    text="Registrar nota de credito"></btn-loader>
</b-modal>
</template>
<script>
import BtnLoader from '@/common-vue/components/BtnLoader'
import SelectUnidadDeNegocio from '@/components/common/current-acounts/SelectUnidadDeNegocio'
import { parametros_de_unidad } from '@/utils/cuentas_por_unidad'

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
        }
    },
    computed: {
        placeholder() {
            return `Ingrese el monto de la nota de credito para ${this.from_model.name}`
        },
    },
    methods: {
        notaCredito() {
            this.loading = true
            this.$api.post('/current-acount/nota-credito', {
                credit_account_id   : this.from_credit_account.id,
                model_id            : this.from_model.id,
                model_name          : this.from_model_name,
                form                : this.form,
                ...parametros_de_unidad(this.business_unit_id, this.hasExtencion('multiempresa')),
            })
            .then(() => {
                this.$store.dispatch('current_acount/getModels')
                this.loading = false
                this.$toast.success('Nota de credito registrada')
                this.$bvModal.hide('current-acounts-nota-credito')
                this.loadModel(this.from_model_name, this.from_model.id)
                this.clear()
                // this.updateClient(this.client)
            })
            .catch(err => {
                this.loading = false
                // El interceptor muestra los detalles del 422; otro aviso genérico los taparía.
                let respuesta = err && err.response
                if (respuesta && respuesta.status === 422 && respuesta.data && respuesta.data.errors) {
                    return
                }
                let mensaje = respuesta && respuesta.data && respuesta.data.message
                this.$toast.error(mensaje || 'Error al registrar nota de credito')
            })
        },
        clear() {
            this.form.nota_credito = ''
            this.form.description = ''
            this.business_unit_id = null
            this.unidad_tocada = false
        }
    }
}
</script>
<style lang="sass">
</style>
