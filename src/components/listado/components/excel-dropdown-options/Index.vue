<template>
	<div>
		<!-- <excel-para-clientes></excel-para-clientes> -->
		<excel-price-types></excel-price-types>
		<articles-pre-imports></articles-pre-imports>
		<articles-pre-imports></articles-pre-imports>

		<vehicle-compatibility-import
		v-if="hasExtencion('compatibilidad_vehiculos') && can('article.update')"></vehicle-compatibility-import>

		<article-reference-code-import
		v-if="hasExtencion('compatibilidad_vehiculos') && can('article.update')"></article-reference-code-import>

		<filter-history-options></filter-history-options>
	</div>
</template>
<script>
export default {
	components: {
		// ExcelParaClientes: () => import('@/components/listado/components/excel-dropdown-options/ExcelParaClientes'),
		ExcelPriceTypes: () => import('@/components/listado/components/excel-dropdown-options/ExcelPriceTypes'),
		ArticlesPreImports: () => import('@/components/listado/components/excel-dropdown-options/ArticlesPreImports'),
		VehicleCompatibilityImport: () => import('@/components/listado/components/excel-dropdown-options/VehicleCompatibilityImport'),
		ArticleReferenceCodeImport: () => import('@/components/listado/components/excel-dropdown-options/ArticleReferenceCodeImport'),
		FilterHistoryOptions: () => import('@/components/listado/components/excel-dropdown-options/FilterHistoryOptions'),
	}
}
</script>