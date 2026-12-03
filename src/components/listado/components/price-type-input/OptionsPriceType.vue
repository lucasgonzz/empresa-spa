<template>

	<div class="price-type-card__opciones">
		<!-- Datos calculados, subordinados. "Monto ganancia" se calcula SIEMPRE
		     (ArticlePricesHelper::aplicar_price_type_surchages lo devuelve haya o no recargos), asi
		     que ya no vive adentro del v-if de los recargos: hasta el 5/8/2026 estaba ahi y no se
		     veia en ninguna lista sin recargos, aunque el dato existiera. -->
		<div class="price-type-card__datos">
			<div
		v-if="(price_type_store.price_type_surchages || []).length"
			class="price-type-card__dato">
			<span class="price-type-card__dato-label">Después de recargos</span>
				{{ price(article_price_type.pivot.precio_luego_de_recargos) }}
			</div>

			<div
			v-if="tiene_monto_ganancia"
			class="price-type-card__dato price-type-card__dato--ganancia">
				<span class="price-type-card__dato-label">Ganancia</span>
				{{ price(article_price_type.pivot.monto_ganancia) }}
			</div>
		</div>

		<div
		v-if="hasExtencion('elegir_si_incluir_lista_de_precios_de_excel')"
		class="price-type-card__excel">
			<b-form-checkbox
			variant="success"
			:value="1"
			:unchecked-value="0"
			v-model="article_price_type.pivot.incluir_en_excel_para_clientes"
			size="sm">
				Incluir en Excel
			</b-form-checkbox>
		</div>
	</div>
</template>
<script>
export default {
	props: {
		article_price_type: Object,
		price_type_store: Object,
	},
	computed: {
		/**
		 * En un articulo nuevo el pivot se arma en memoria (ver init_article_price_type en
		 * Index.vue) y todavia no tiene monto_ganancia: ahi no hay nada que mostrar.
		 */
		tiene_monto_ganancia() {
			let valor = this.article_price_type.pivot.monto_ganancia

			return valor !== null && valor !== '' && typeof valor != 'undefined'
		},
	},

}
</script>
