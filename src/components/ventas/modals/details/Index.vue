<template>
    <div>
        <!-- Historial de bajas: se muestra apenas la venta tiene registros (eliminada o ya restaurada). -->
        <historial-de-eliminaciones
        v-if="tiene_historial"></historial-de-eliminaciones>
        <budget-order-production-info></budget-order-production-info>
        <!--
            Una venta eliminada se abre en modo lectura: sin las acciones de SaleInfo (facturar, nota
            de crédito, actualizar en Vender), que sobre una venta en la papelera no tienen sentido.
        -->
        <sale-info
        v-if="!(venta && venta.deleted_at)"></sale-info>
        <hr>
    </div>
</template>
<script>
export default {
    name: 'SaleDetails',
    components: {
        BudgetOrderProductionInfo: () => import('@/components/ventas/modals/details/BudgetOrderProductionInfo'),
        SaleInfo: () => import('@/components/ventas/modals/details/SaleInfo'),
        HistorialDeEliminaciones: () => import('@/components/ventas/modals/details/HistorialDeEliminaciones'),
    },
    computed: {
        /**
         * Venta abierta en el modal.
         *
         * @returns {Object|null}
         */
        venta() {
            return this.$store.state.sale.model
        },
        /**
         * true si la venta trae registros del historial de eliminaciones.
         *
         * @returns {boolean}
         */
        tiene_historial() {
            return !!(this.venta && this.venta.sale_deletion_records && this.venta.sale_deletion_records.length)
        },
    },
}
</script>
