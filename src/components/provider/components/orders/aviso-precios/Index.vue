<template>
	<div
	v-if="que_superan.length"
	class="aviso-precios-resumen">
		<strong>
			{{ que_superan.length }} {{ que_superan.length == 1 ? "artículo cambia" : "artículos cambian" }} de costo más de {{ umbral_texto }} %
		</strong>
		<ul class="aviso-precios-resumen__lista">
			<li
			v-for="aviso in que_superan"
			:key="aviso.article_id">
				{{ nombre_del_articulo(aviso.article_id) }}:
				<template v-if="aviso.costo_actual !== null && aviso.costo_actual !== undefined">
					{{ price(aviso.costo_actual) }} → {{ price(aviso.costo_nuevo) }}
				</template>
				<span :class="aviso.sentido == 'sube' ? 'aviso-precio--sube' : 'aviso-precio--baja'">
					{{ porcentaje_con_signo(aviso.variacion_porcentaje) }}
				</span>
			</li>
		</ul>
		<small
		v-if="!Number(update_prices)"
		class="aviso-precios-resumen__nota">
			Esta compra no actualiza los precios: los costos de los artículos quedan como están.
		</small>
	</div>
</template>
<script>
/**
 * Resumen debajo de la tabla de artículos de la compra (misión aviso-precio-compras): cuántos artículos cambian
 * de costo más que el umbral, cuáles y de cuánto a cuánto. No dibuja nada si ninguno supera el umbral.
 */
export default {
	props: {
		/* Filas de la respuesta de `price-warnings`. */
		avisos: {
			type: Array,
			default: () => [],
		},
		/* Artículos de la compra: [{id, name}], para poner el nombre. */
		articulos: {
			type: Array,
			default: () => [],
		},
		/* Porcentaje del umbral, para el título. */
		umbral: {
			type: Number,
			default: 10,
		},
		/* Si la compra actualiza precios (si no, se aclara). */
		update_prices: {
			type: [Number, Boolean],
			default: 1,
		},
	},
	computed: {
		/**
		 * Los renglones que superan el umbral.
		 *
		 * @returns {Array}
		 */
		que_superan() {
			return this.avisos.filter(aviso => aviso.supera_umbral)
		},
		/**
		 * Umbral con coma decimal, sin ceros de más ("10", "12,5").
		 *
		 * @returns {String}
		 */
		umbral_texto() {
			return String(Number(this.umbral)).replace(".", ",")
		},
	},
	methods: {
		/**
		 * Nombre del artículo de un renglón.
		 *
		 * @param {Number} article_id
		 * @returns {String}
		 */
		nombre_del_articulo(article_id) {
			const articulo = this.articulos.find(item => Number(item.id) === Number(article_id))
			return articulo ? articulo.name : "Artículo " + article_id
		},
		/**
		 * Variación con signo y coma decimal.
		 *
		 * @param {Number} valor
		 * @returns {String}
		 */
		porcentaje_con_signo(valor) {
			const numero = Math.abs(Number(valor)).toFixed(2).replace(".", ",")
			const signo = Number(valor) > 0 ? "+" : (Number(valor) < 0 ? "−" : "")
			return signo + numero + " %"
		},
	},
}
</script>
<style scoped lang="sass">
.aviso-precios-resumen
	margin-top: 12px
	padding: 10px 14px
	border-radius: 8px
	background: #fff8e1
	color: #5f4300
.aviso-precios-resumen__lista
	margin: 6px 0 0
	padding-left: 18px
.aviso-precios-resumen__nota
	display: block
	margin-top: 6px
.aviso-precio--sube
	color: #7a5200
	font-weight: 600
.aviso-precio--baja
	color: #0b4a8f
	font-weight: 600
</style>
