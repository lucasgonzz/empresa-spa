<template>
<b-modal 
v-if="from_model" 
id="current-acounts-nota-debito" 
title="Nota Debito" 
hide-footer>
    <!-- Cuentas por unidad (c3): sólo con la extensión `multiempresa`. -->
    <select-unidad-de-negocio
    v-model="business_unit_id"
    :tocada.sync="unidad_tocada"></select-unidad-de-negocio>
    <b-form-group>
        <b-form-input
        type="number"
        min="0"
        @keydown.enter="save"
        :placeholder="placeholder"
        v-model="debe"></b-form-input>
    </b-form-group>
    <b-form-group>
        <b-form-textarea
        @keydown.enter="save"
        placeholder="Ingrese una descripcion"
        v-model="description"></b-form-textarea>
    </b-form-group>
    <btn-loader
    @clicked="save"
    :loader="loading"
    text="Registrar nota de debito"></btn-loader>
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
            debe: '',
            description: '',
            loading: false,
            // Unidad de la nota (null = sin unidad) y si la persona ya la eligió a mano.
            business_unit_id: null,
            unidad_tocada: false,
        }
    },
    computed: {
        placeholder() {
            return `Ingrese el monto de la nota de debito para ${this.from_model.name}`
        },
    },
    methods: {
        save() {
            this.loading = true
            this.$api.post('/current-acount/nota-debito', {
                credit_account_id        : this.from_credit_account.id,
                model_id                 : this.from_model.id,
                model_name               : this.from_model_name,
                debe                     : this.debe,
                description              : this.description,
                ...parametros_de_unidad(this.business_unit_id, this.hasExtencion('multiempresa')),
            })
            .then(() => {
                this.$store.dispatch('current_acount/getModels')
                this.loading = false
                this.$toast.success('Nota de debito registrada')
                this.$bvModal.hide('current-acounts-nota-debito')
                this.clear()
                this.loadModel(this.from_model_name, this.from_model.id)
                // this.updateClient(this.client)
            })
            .catch(err => {
                this.loading = false
                // El interceptor conserva el problema concreto de la conciliación.
                let respuesta = err && err.response
                if (respuesta && respuesta.status === 422 && respuesta.data && respuesta.data.errors) {
                    return
                }
                let mensaje = respuesta && respuesta.data && respuesta.data.message
                this.$toast.error(mensaje || 'Error al registrar nota de debito')
            })
        },
        clear() {
            this.debe = ''
            this.description = ''
            this.business_unit_id = null
            this.unidad_tocada = false
        }
    }
}
</script>
<style lang="sass">
</style>
