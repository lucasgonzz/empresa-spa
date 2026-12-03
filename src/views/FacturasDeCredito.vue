<template>
	<div class="facturas-de-credito-vista">

		<h4 class="facturas-de-credito-vista__titulo">Facturas de crédito</h4>

		<!-- Sin la extensión (o sin el permiso) no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_acceso"
		show
		variant="info"
		data-testid="facturas-de-credito-sin-acceso">
			Esta función no está habilitada para tu comercio o tu usuario.
		</b-alert>

		<facturas-de-credito v-else></facturas-de-credito>

	</div>
</template>
<script>
import FacturasDeCredito from '@/components/facturas-de-credito/Index'

/*
	Pantalla "Facturas de crédito" (extensión `fce_mipyme`): seguimiento de las Facturas de Crédito
	Electrónicas MiPyME emitidas. Solo decide si se muestra; el contenido vive en el componente Index.
*/
export default {
	components: {
		FacturasDeCredito,
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión y el usuario el permiso de ver comprobantes?
		 *
		 * @returns {Boolean}
		 */
		tiene_acceso() {
			return !!this.hasExtencion('fce_mipyme') && !!this.can('comprobantes.index')
		},
	},
}
</script>
<style lang="sass">
.facturas-de-credito-vista
	&__titulo
		margin: 0 0 12px
		color: var(--color-text-primary)
</style>
