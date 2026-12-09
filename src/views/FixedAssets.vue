<template>
	<div class="bienes-de-uso-vista">

		<h4 class="bienes-de-uso-vista__titulo">Bienes de uso</h4>

		<!-- Sin la extensión (o sin el permiso) no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_acceso"
		show
		variant="info"
		data-testid="bienes-de-uso-sin-acceso">
			Esta función no está habilitada para tu comercio o tu usuario.
		</b-alert>

		<fixed-assets v-else></fixed-assets>

	</div>
</template>
<script>
import FixedAssets from '@/components/fixed-assets/Index'

/*
	Pantalla "Bienes de uso" (extensión `bienes_de_uso`): bienes con su amortización y rubros. Solo decide si se
	muestra; el contenido vive en el componente Index.
*/
export default {
	components: {
		FixedAssets,
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión y el usuario el permiso de ver los bienes de uso?
		 *
		 * @returns {Boolean}
		 */
		tiene_acceso() {
			return !!this.hasExtencion('bienes_de_uso') && !!this.can('bienes_uso.index')
		},
	},
}
</script>
<style lang="sass">
.bienes-de-uso-vista
	&__titulo
		margin: 0 0 12px
		color: var(--color-text-primary)
</style>
