<template>
	<div
	@click="show_sale"
	class="venta s-1">
		<p
		class="m-0">
			<strong>Venta N° {{ sale.num }}</strong>
		</p>
		<hr>
		<p>
			Total: {{ price(sale.total, false) }}
		</p>
		<p>
			{{ sale.articles.length }} articulos
		</p>
		<!-- Con la opción de cobros por entregar prendida: cuánto se cobró de la venta y cuánto falta (ticket #211). -->
		<p
		v-if="mostrar_cobrado_y_saldo"
		class="venta__cobrado-y-saldo"
		data-testid="venta-cobrado-y-saldo">
			Cobrado {{ precio_con_cero(cobrado_y_saldo_de_la_venta.cobrado) }} · Saldo {{ precio_con_cero(cobrado_y_saldo_de_la_venta.saldo) }}
		</p>

		<b-button
		v-if="!sale.terminada"
		block
		@click.stop="call_terminada(sale)"
		size="sm"
		variant="success">
			Marcar como Entregada
		</b-button>
		<b-button
		block
		size="sm"
		v-else
		disabled>
			<i class="icon-check"></i>
			Ya se entrego
		</b-button>
	</div>
</template>
<script>
import marcar_como_terminada from '@/mixins/sale/marcar_como_terminada'
import { opcion_activa as cobros_por_entregar_activa, cobrado_y_saldo } from '@/utils/cobros_por_entregar'
export default {
	mixins: [marcar_como_terminada],
	props: {
		sale: Object,
	},
	computed: {
		/**
		 * La línea «Cobrado / Saldo» sólo se muestra con la opción del comercio prendida (el empleado toma la
		 * de su dueño); apagada la tarjeta queda como siempre.
		 */
		mostrar_cobrado_y_saldo() {
			return cobros_por_entregar_activa(this.$store.state.auth.user)
		},
		/**
		 * Lo cobrado y lo que falta de la venta, leído del débito de su cuenta corriente
		 * (la hoja de ruta ya trae `sale.current_acount`).
		 */
		cobrado_y_saldo_de_la_venta() {
			return cobrado_y_saldo(this.sale)
		},
	},
	methods: {
		/**
		 * Formatea un importe sin decimales mostrando el cero como «$0».
		 * El `price()` global devuelve '-' para 0 (lo trata como vacío), y acá un cobrado de 0 es un
		 * dato real: la tarjeta no puede decir «Cobrado - · Saldo $1.000.000».
		 * @param {Number} importe Monto a formatear.
		 * @returns {String} Importe formateado; «$0» si es cero.
		 */
		precio_con_cero(importe) {
			if (Number(importe) === 0) {
				return '$0'
			}
			return this.price(importe, false)
		},
		show_sale() {
            this.show_model('sale', this.sale.id)
		},
		call_terminada() {
			this.terminada(this.sale)
			.then(() => {
				this.$store.dispatch('road_map/getModels')
				this.$bvModal.hide('road_map')
			})
		}
	}
}
</script>
<style lang="sass">
.venta
	background: var(--bg-card, #FFF)
	margin: 10px
	padding: 20px
	border-radius: 10px
	cursor: pointer

	// Línea «Cobrado · Saldo»: color de texto secundario por token, sin colores fijos (tema claro y oscuro).
	.venta__cobrado-y-saldo
		color: var(--color-text-secondary)

	@media screen and (max-width: 768px)
		width: 94%
	@media screen and (min-width: 768px)
		width: 300px
</style>