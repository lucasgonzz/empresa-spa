<template>
	<!-- Barra de punto de venta de ARCA de la Posicion Fiscal (misión iva-posicion-fiscal-pv). Va debajo de la
	barra Pesos / Dólares / Consolidado y con el mismo aspecto de pastilla. "Todos" = el negocio entero (como se
	veia antes); cada otro item es un punto de venta (CUIT + número). Al elegir uno cambian el IVA débito y el de
	notas de crédito; compras, percepciones y retenciones son del negocio entero y no cambian.

	La barra se dibuja siempre que el negocio tenga al menos un punto de venta ("Todos" + cada punto), aunque
	sea uno solo; si la lista viene vacia no se dibuja. -->
	<div
	v-if="visible"
	class="selector-punto-venta-row"
	:data-testid="'posicion-fiscal-selector-punto-venta'">
		<span class="selector-punto-venta__titulo">Punto de venta de ARCA</span>

		<div class="horizontal-nav selector-punto-venta">
			<div
			class="item apretable"
			:class="{ active: !clave }"
			:data-testid="'posicion-fiscal-punto-venta-todos'"
			@click="elegir('')">
				Todos
			</div>
			<div
			class="item apretable"
			v-for="punto in puntos"
			:key="punto.clave"
			:class="{ active: clave == punto.clave }"
			:data-testid="'posicion-fiscal-punto-venta-' + punto.clave"
			@click="elegir(punto.clave)">
				{{ punto.etiqueta }}
			</div>
		</div>
	</div>
</template>
<script>
export default {
	created() {
		/* La lista de puntos de venta se pide una vez al entrar a la Posicion Fiscal */
		this.$store.dispatch('reportes/getPuntosDeVenta')
	},
	computed: {
		/* Puntos de venta del negocio, ordenados como los manda el servidor */
		puntos() {
			return this.$store.state.reportes.puntos_de_venta || []
		},
		/* Clave elegida ('' = Todos) */
		clave() {
			return this.$store.state.reportes.punto_venta_clave
		},
		/* Se muestra con uno o mas puntos de venta; sin ninguno no hay nada que mostrar */
		visible() {
			return this.puntos.length >= 1
		},
	},
	methods: {
		/**
		 * Elige un punto de venta (o "Todos") y vuelve a pedir la Posicion Fiscal con esa seleccion.
		 *
		 * @param {String} clave - '' para Todos, o la clave 'CUIT-PUNTO' del punto de venta
		 */
		elegir(clave) {
			if (clave == this.clave) {
				return
			}
			this.$store.commit('reportes/setPuntoVentaClave', clave)
			this.$store.dispatch('reportes/getPosicionFiscal')
		},
	},
}
</script>
<style lang="sass">
.selector-punto-venta-row
	display: flex
	flex-direction: column
	align-items: flex-start
	gap: 8px
	margin: 0 0 20px

.selector-punto-venta__titulo
	font-size: 0.78rem
	font-weight: 600
	text-transform: uppercase
	letter-spacing: 0.04em
	color: var(--color-text-secondary, #6c757d)

// Mismo aspecto de pastilla que la barra de moneda (SelectorMoneda), pero con wrap: un negocio con
// varios puntos de venta no puede desbordar la pantalla en telefono ni en tablet.
.horizontal-nav.selector-punto-venta
	display: flex
	flex-wrap: wrap
	max-width: 100%
	gap: 6px
	padding: 4px
	background-color: var(--bg-nav, #E3E3E3)
	border-radius: 8px

	.item
		border: none
		border-radius: 6px
		padding: 8px 14px
		cursor: pointer
		font-size: 0.875rem
		font-weight: 500
		line-height: 1.25
		color: var(--color-text-secondary, #6c757d)
		background-color: transparent
		white-space: nowrap
		transition: color 0.12s ease, background-color 0.12s ease

		&:hover:not(.active)
			color: var(--color-primary, #0d6efd)
			background-color: var(--bg-nav-hover, #e7f1ff)

		&.active
			color: #fff
			background-color: #0d6efd
			font-weight: 600
			box-shadow: 0 1px 2px rgba(13, 110, 253, 0.28)
</style>
