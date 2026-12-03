<template>
	<div>
		<formulas-produccion></formulas-produccion>
	</div>
</template>
<script>
/*
	Vista de "Fórmulas y producción" (extensión `formulas_produccion`).

	Solo monta el orquestador: el menú (`router/routes.js`) y la ruta (`router/index.js`) apuntan
	acá, y toda la pantalla vive en `components/formulas-produccion`.
*/
export default {
	components: {
		FormulasProduccion: () => import('@/components/formulas-produccion/Index'),
	},
}
</script>
