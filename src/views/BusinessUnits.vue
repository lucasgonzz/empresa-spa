<template>
	<div class="unidades-de-negocio-vista">

		<h4 class="unidades-de-negocio-vista__titulo">Unidades de negocio</h4>

		<!-- Sin la extensión (o sin el permiso) no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_acceso"
		show
		variant="info"
		data-testid="unidades-de-negocio-sin-acceso">
			Esta función no está habilitada para tu comercio o tu usuario.
		</b-alert>

		<business-units v-else></business-units>

	</div>
</template>
<script>
import BusinessUnits from '@/components/business-units/Index'

/*
	Pantalla "Unidades de negocio" (extensión `multiempresa`): tablero consolidado y unidades. Solo decide si se
	muestra; el contenido vive en el componente Index.
*/
export default {
	components: {
		BusinessUnits,
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión y el usuario el permiso de ver las unidades de negocio o las transferencias?
		 *
		 * @returns {Boolean}
		 */
		tiene_acceso() {
			return !!this.hasExtencion('multiempresa') && (!!this.can('unidades_negocio.index') || !!this.can('unidades_transferencias.index'))
		},
	},
}
</script>
<style lang="sass">
.unidades-de-negocio-vista
	&__titulo
		margin: 0 0 12px
		color: var(--color-text-primary)
</style>
