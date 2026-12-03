<template>
	<!--
		Elemento `descontar_stock` del diseño de Vender (mision diseno-vender-configurable,
		28/9/2026). La condicion para mostrarlo la calculaba stage-3/IvaYStock.vue, que agrupaba
		este interruptor con el de IVA y las observaciones; con los diseños cada uno es un campo
		suelto que se puede ubicar en cualquier etapa, asi que la condicion vive aca.

		Con la extension `remitos_entregas` (mision remitos-entregas, 3/12/2026) el mismo elemento
		suma el interruptor "Entregar por remitos": el catalogo de elementos de Vender esta fijado
		en 34 (tests/vender-secciones-personalizables.test.cjs), asi que no se agrega uno nuevo.
	-->
	<div
	v-if="puede_usar_discount_stock"
	class="descontar-stock-elemento">

		<vender-toggle
		v-model="discount_stock"
		:disabled="is_disabled || uses_delivery_notes">
			Descontar stock
		</vender-toggle>

		<!--
			Prendido, el stock no baja al vender: baja con cada remito, por lo realmente entregado.
			Apaga y bloquea "Descontar stock" (una venta nunca tiene los dos criterios).
		-->
		<vender-toggle
		v-if="muestra_entregar_por_remitos"
		v-model="uses_delivery_notes"
		input_id="vender-entregar-por-remitos"
		:disabled="entregar_por_remitos_bloqueado">
			Entregar por remitos
		</vender-toggle>

	</div>
</template>
<script>
import VenderToggle from '@/components/vender/components/VenderToggle'
export default {
	components: {
		VenderToggle,
	},
	computed: {
		/**
		 * Si este usuario puede usar el interruptor "Descontar stock": la extension
		 * hide_iva_and_discount_stock_in_vender lo oculta para todo el negocio, y ademas hace
		 * falta el permiso vender.discount_stock. Es la regla que tenia can_use_discount_stock en el
		 * difunto stage-3/IvaYStock.vue, y la misma que el `disponible` de `descontar_stock` en
		 * layout/elementos.js: si se cambia una, se cambia la otra.
		 *
		 * @returns {boolean}
		 */
		puede_usar_discount_stock() {
			return !this.hasExtencion('hide_iva_and_discount_stock_in_vender')
				&& this.can('vender.discount_stock')
		},

		/*
		 * Venta previa que se está actualizando (si existe).
		 * Se usa para determinar si discount_stock ya fue activado y guardado,
		 * en cuyo caso no se puede desactivar.
		 */
		previus_sale() {
			return this.$store.state.vender.previus_sales.previus_sale
		},

		/*
		 * El toggle se deshabilita cuando se está actualizando una venta
		 * que ya tenía discount_stock activado (ya descontó stock en algún momento).
		 * Una vez que se activó y se guardó, no puede desactivarse.
		 */
		is_disabled() {
			return this.previus_sale
				&& this.previus_sale.id
				&& this.previus_sale.discount_stock == 1
		},

		/**
		 * ¿Se ofrece "Entregar por remitos"? Solo con la extension `remitos_entregas`: sin ella este
		 * elemento se ve exactamente como siempre.
		 *
		 * @returns {boolean}
		 */
		muestra_entregar_por_remitos() {
			return !!this.hasExtencion('remitos_entregas')
		},

		/**
		 * "Entregar por remitos" no se puede cambiar al editar una venta: una venta por remitos sigue
		 * siendo por remitos, y una que ya descontó stock al venderse no admite remitos (la API
		 * responde 422 si se intenta).
		 *
		 * @returns {boolean}
		 */
		entregar_por_remitos_bloqueado() {
			return !!(this.previus_sale && this.previus_sale.id)
		},

		/*
		 * Computed con getter/setter para enlazar "Entregar por remitos" con el store. Al prenderlo,
		 * `discount_stock` pasa a 0 (el stock baja con cada remito); al apagarlo vuelve a 1, el valor
		 * por defecto de una venta nueva.
		 */
		uses_delivery_notes: {
			get() {
				return this.$store.state.vender.uses_delivery_notes == 1
			},
			set(value) {
				this.$store.commit('vender/set_uses_delivery_notes', value ? 1 : 0)
				this.$store.commit('vender/set_discount_stock', value ? 0 : 1)
			},
		},

		/*
		 * Computed con getter/setter para enlazar el toggle con el store.
		 * Lee y escribe el estado vender/discount_stock como boolean.
		 */
		discount_stock: {
			get() {
				return this.$store.state.vender.discount_stock == 1
			},
			set(value) {
				this.$store.commit('vender/set_discount_stock', value ? 1 : 0)
			},
		},
	},
}
</script>
<style lang="sass">
/* Los dos interruptores van juntos y bajan de renglon en pantallas angostas. */
.descontar-stock-elemento
	display: flex
	flex-wrap: wrap
	align-items: center
	gap: 0 16px
</style>
