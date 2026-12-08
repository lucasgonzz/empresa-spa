<template>
	<div>
		<cost-centers></cost-centers>
	</div>
</template>
<script>
/*
	Vista de "Centros de costo" (extensión `centros_de_costo`).

	Solo monta el orquestador: el menú (`router/routes.js`) y la ruta (`router/index.js`) apuntan
	acá, y toda la pantalla vive en `components/cost-centers`.
*/
export default {
	components: {
		CostCenters: () => import('@/components/cost-centers/Index'),
	},
}
</script>
