<template>
	<div
	class="j-end align-center">

		<!-- Cuentas por unidad (c3): filtra las cajas y el total por unidad. Sólo con la extensión `multiempresa`. -->
		<select-unidad v-if="hasExtencion('multiempresa')"></select-unidad>

		<total></total>

		<btn-movimientos-entre-cajas></btn-movimientos-entre-cajas>

		<btn-resumen-caja></btn-resumen-caja>
	</div>
</template>
<script>
export default {
	components: {
		SelectUnidad: () => import('@/components/caja/components/horizontal-nav-center/SelectUnidad'),
		Total: () => import('@/components/caja/components/horizontal-nav-center/Total'),
		BtnMovimientosEntreCajas: () => import('@/components/caja/components/horizontal-nav-center/BtnMovimientosEntreCajas'),
		BtnResumenCaja: () => import('@/components/caja/components/horizontal-nav-center/BtnResumenCaja'), 
	},
}
</script>