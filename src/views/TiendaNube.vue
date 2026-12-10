<template>
	<div>
		<nav-component></nav-component>

		<orders></orders>	
		<sync-to-t-n-article></sync-to-t-n-article>
	</div>
</template>
<script>
export default {
	components: {
		NavComponent: () => import('@/components/tienda-nube/components/Nav'),
		Orders: () => import('@/components/tienda-nube/components/orders/Index'),
		SyncToTNArticle: () => import('@/components/tienda-nube/components/SyncToTNArticle'),
	},
}
</script>