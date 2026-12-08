<template>
	<div class="tableros-externos-vista">

		<h4 class="tableros-externos-vista__titulo">Tableros externos</h4>

		<!-- Sin la extensión no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_acceso"
		show
		variant="info"
		data-testid="tableros-externos-sin-acceso">
			Esta función no está habilitada para tu comercio.
		</b-alert>

		<tableros-externos v-else></tableros-externos>

	</div>
</template>
<script>
import TablerosExternos from '@/components/tableros-externos/Index'

/*
	Pantalla "Tableros externos" (extensión `api_datos`): claves de solo lectura para conectar Power BI, Excel o
	Looker Studio a los datos del comercio. Solo decide si se muestra; el contenido vive en el componente Index.
*/
export default {
	components: {
		TablerosExternos,
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión?
		 *
		 * @returns {Boolean}
		 */
		tiene_acceso() {
			return !!this.hasExtencion('api_datos')
		},
	},
}
</script>
<style lang="sass">
.tableros-externos-vista
	&__titulo
		margin: 0 0 12px
		color: var(--color-text-primary)
</style>
