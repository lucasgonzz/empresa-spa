<template>
	<!--
		Tarjeta compacta "Ventas eliminadas · N · $ total". Al tocarla avisa (`abrir`) para mostrar la lista.
	-->
	<button
	type="button"
	class="tarjeta-ventas-eliminadas"
	data-testid="tarjeta-ventas-eliminadas"
	@click="$emit('abrir')">
		<span class="tarjeta-ventas-eliminadas__titulo">
			<i class="bi bi-trash" aria-hidden="true"></i>
			Ventas eliminadas
		</span>
		<span class="tarjeta-ventas-eliminadas__cantidad">
			<span
			v-if="cargando"
			class="spinner-border spinner-border-sm"></span>
			<template v-else>{{ cantidad }}</template>
		</span>
		<span class="tarjeta-ventas-eliminadas__total">
			{{ texto_total }}
		</span>
	</button>
</template>
<script>
export default {
	name: 'TarjetaVentasEliminadas',
	props: {
		// Cantidad de ventas eliminadas del período.
		cantidad: {
			type: Number,
			default: 0,
		},
		// Total en pesos.
		total_pesos: {
			default: 0,
		},
		// Total en dólares (sólo se muestra si es mayor a cero).
		total_dolares: {
			default: 0,
		},
		// true mientras se pide el reporte.
		cargando: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		/**
		 * Texto del total: "$ pesos" y, si hubo ventas en dólares, "USD x y $ pesos".
		 *
		 * @returns {string}
		 */
		texto_total() {
			let texto = this.cantidad ? this.price(this.total_pesos, true) : '$0'
			if (Number(this.total_dolares) > 0) {
				texto = 'USD ' + this.price(this.total_dolares, true) + ' y ' + texto
			}
			return texto
		},
	},
}
</script>
<style lang="sass">
.tarjeta-ventas-eliminadas
	display: flex
	flex-wrap: wrap
	align-items: center
	gap: 4px 14px
	width: 100%
	padding: 12px 16px
	border-radius: 12px
	border: 1px solid var(--color-border-secondary)
	background: var(--bg-card)
	color: var(--color-text-primary)
	text-align: left
	cursor: pointer
	&:hover
		background: var(--bg-hover)

	&__titulo
		font-weight: 600
		margin-right: auto
		i
			color: var(--color-text-secondary)
			margin-right: 4px

	&__cantidad
		font-size: 1.2rem
		font-weight: 700

	&__total
		color: var(--color-text-secondary)
		overflow-wrap: anywhere
</style>
