<template>
	<div>
		<accounting></accounting>
	</div>
</template>
<script>
/*
	Vista de "Contabilidad" (extensión `contabilidad`).

	Solo monta el orquestador: el menú (`router/routes.js`) y la ruta (`router/index.js`) apuntan
	acá, y toda la pantalla vive en `components/accounting`.
*/
export default {
	components: {
		Accounting: () => import('@/components/accounting/Index'),
	},
}
</script>
