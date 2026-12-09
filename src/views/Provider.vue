<template> 
	<div>
		<nav-component></nav-component>
		<providers></providers>
		<orders></orders>
		<!-- Importaciones (misión importaciones-despachos): solapa con la extensión `importaciones`. -->
		<import-dispatches v-if="$route.params.view == 'importaciones' && hasExtencion('importaciones') && can('importaciones.index')"></import-dispatches>
	</div>
</template>
<script>
export default {
	components: {
		NavComponent: () => import('@/components/provider/components/Nav'),
		Providers: () => import('@/components/provider/components/providers/Index'),
		Orders: () => import('@/components/provider/components/orders/Index'),
		ImportDispatches: () => import('@/components/import-dispatches/Index'),
	}
}
</script>