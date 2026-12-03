<template>
	<div class="remitos-emitidos">

		<h6 class="remitos-emitidos__titulo">Remitos emitidos de esta venta</h6>

		<p
		v-if="!remitos.length"
		class="remitos-emitidos__vacio"
		data-testid="remitos-emitidos-vacio">
			Todavía no se emitió ningún remito de esta venta.
		</p>

		<tabla-remitos
		v-else
		:remitos="remitos"
		:mostrar_venta="false"
		@anulado="$emit('anulado', $event)"></tabla-remitos>

	</div>
</template>
<script>
import TablaRemitos from '@/components/remitos/listado/TablaRemitos'

/*
	Remitos ya emitidos de una venta (debajo de la tabla para emitir uno nuevo). Imprimir y anular
	viven en la tabla compartida con la pantalla "Remitos".

	Props:
	- remitos: remitos de la venta (`delivery_notes` de `GET api/delivery-notes/sale/{id}`).

	Eventos:
	- anulado: se anuló un remito: hay que volver a pedir pedido, remitido y pendiente.
*/
export default {
	components: {
		TablaRemitos,
	},
	props: {
		remitos: {
			type: Array,
			default: function() {
				return []
			},
		},
	},
}
</script>
<style lang="sass">
.remitos-emitidos
	margin-top: 24px

	&__titulo
		margin-bottom: 8px
		color: var(--color-text-primary)

	&__vacio
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.9rem
</style>
