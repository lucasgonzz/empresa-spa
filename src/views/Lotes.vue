<template>
	<div>
		<lotes></lotes>
	</div>
</template>
<script>
/*
	Vista de "Lotes y vencimientos" (extensión `lotes_vencimientos`).

	Solo monta el orquestador: el menú (`router/routes.js`) y la ruta (`router/index.js`) apuntan
	acá, y toda la pantalla vive en `components/lotes`.
*/
export default {
	components: {
		Lotes: () => import('@/components/lotes/Index'),
	},
}
</script>
