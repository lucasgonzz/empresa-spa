<template>
    <div>
        <!--
            El botón Eliminar de la venta ya no abre el confirm genérico: `solo_emitir_delete` hace que
            BtnDelete sólo avise (`press_delete_btn`) y acá se abre el modal que pide el motivo.
        -->
        <model-index
        :show_btn_save="false"
        :show_btn_remove_belongs_to_many="false"
        check_permissions
        solo_emitir_delete
        @press_delete_btn="abrir_eliminar_venta"
        :show_btn_delete="mostrar_btn_eliminar"
        model_name="sale">
            <template v-slot:model_modal_header>
                <sale-details></sale-details>
            </template>
            <template v-slot:articles>
                <sale-articles-attachment-table
                v-if="selected_sale && selected_sale.id"
                :sale="selected_sale"></sale-articles-attachment-table>
            </template>
            <!-- Grupo "Devoluciones": notas de crédito de los artículos devueltos de esta venta. -->
            <template v-slot:devoluciones>
                <devoluciones-de-la-venta
                v-if="selected_sale && selected_sale.id"
                :sale="selected_sale"></devoluciones-de-la-venta>
            </template>
        </model-index>

        <eliminar-venta-con-motivo></eliminar-venta-con-motivo>
    </div>
</template>
<script>
export default {
    props: {
        // Los consumidores (ej. notas de crédito) pueden apagar el botón Eliminar. Antes llegaba por
        // herencia de atributos hacia <model-index>; con la raíz en un <div> hay que declararla.
        show_btn_delete: {
            type: Boolean,
            default: true,
        },
    },
    components: {
        ModelIndex: () => import('@/common-vue/components/model/Index'),
        SaleDetails: () => import('@/components/ventas/modals/details/Index'),
        SaleArticlesAttachmentTable: () => import('@/components/ventas/modals/details/SaleArticlesAttachmentTable'),
        DevolucionesDeLaVenta: () => import('@/components/ventas/modals/devoluciones/Index'),
        EliminarVentaConMotivo: () => import('@/components/ventas/modals/eliminar-venta/Index'),
    },
    computed: {
        /**
         * Venta abierta en el modal.
         *
         * @returns {Object|null}
         */
        selected_sale() {
            return this.$store.state.sale.model 
        },
        /**
         * Indica si se ofrece el botón Eliminar: lo permite el consumidor, la venta no tiene factura
         * autorizada (afip_tickets) y no está ya eliminada (deleted_at, se abre en modo lectura).
         *
         * @returns {boolean}
         */
        mostrar_btn_eliminar() {
            if (!this.show_btn_delete) {
                return false
            }
            if (this.selected_sale && this.selected_sale.afip_tickets && this.selected_sale.afip_tickets.length) {
                return false
            }
            if (this.selected_sale && this.selected_sale.deleted_at) {
                return false
            }
            return true
        },
    },
    methods: {
        /**
         * Deja la venta abierta como la que se va a eliminar y muestra el modal con el motivo.
         *
         * @returns {void}
         */
        abrir_eliminar_venta() {
            this.$store.commit('sale/setDelete', this.selected_sale)
            this.$bvModal.show('eliminar-venta-con-motivo')
        },
    },
}
</script>
