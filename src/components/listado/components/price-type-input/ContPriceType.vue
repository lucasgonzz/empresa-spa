<template>
	<div
	class="cont-price-types">

		<!-- El precio de la lista es el dato que el usuario viene a ver: va primero y grande, con el
		     mismo criterio que el precio final unico en modal-props/FinalPrice.vue. Al lado, el
		     boton que explica de donde salio ese numero. -->
		<div class="price-type-card__encabezado">
			<div class="price-type-card__precio">
				{{ price(article_price_type.pivot.final_price) }}
			</div>

			<!-- Sin id de articulo no hay nada que explicar (alta nueva) y el endpoint contestaria
			     404, asi que el boton no se dibuja. -->
			<b-button
			v-if="article.id"
			class="price-type-card__info btn-explicacion"
			@click="info"
			variant="outline-secondary"
			title="Ver cómo se calculó este precio"
			size="sm">
				<i class="bi bi-question-lg"></i>
			</b-button>
		</div>


		<div class="price-type-card__campos">
			<price-mode-switch
			:data-tour="anclar_opciones ? 'listado.opciones_lista_precio' : null"
			:manual="indicar_final_price"
			@change="cambiar_modo_precio"></price-mode-switch>

			<b-input-group
			v-if="!indicar_final_price && can('article.percentage_gain')"
			class="price-type-card__campo price-type-card__campo--manda"
			prepend="%">
				<b-form-input
				type="number"
				aria-label="Margen de ganancia"
				:value="margen_editable"
				:disabled="usa_margen_proveedor"
				@input="editar_margen"
				placeholder="Margen de ganancia"></b-form-input>
			</b-input-group>

			<b-input-group
			v-if="indicar_final_price"
			class="price-type-card__campo price-type-card__campo--manda"
			prepend="$">
				<b-form-input
				type="number"
				aria-label="Precio final"
				v-model="article_price_type.pivot.final_price"
				placeholder="Precio final"></b-form-input>
			</b-input-group>

			<template v-if="!indicar_final_price">
				<slot name="provider-margin"></slot>
			</template>
		</div>

		<!-- Una linea que dice de donde salio ese precio, para no tener que deducirlo del interruptor
		     ni de cual de los dos inputs quedo gris. -->
		<div class="price-type-card__origen mt-2">
			<template v-if="indicar_final_price">
				Precio fijado a mano
			</template>
			<template v-else>
				Margen de {{ percentage_texto }}
			</template>
		</div>
	</div>
</template>
<script>
import descripcion_de_lista from '@/components/listado/components/price-type-input/descripcion_de_lista'
import PriceModeSwitch from './PriceModeSwitch.vue'

export default {
	mixins: [descripcion_de_lista],
	components: { PriceModeSwitch },
	props: {
		article_price_type: Object,
		anclar_opciones: Boolean,
		usa_margen_proveedor: Boolean,
		margen_proveedor: Number,
	},
	computed: {
		article() {
			return this.$store.state.article.model
		},
		indicar_final_price() {
			return Number(this.article_price_type.pivot.setear_precio_final) === 1
		},
		/** Muestra el porcentaje efectivo sin escribirlo sobre el margen guardado. */
		margen_editable() {
			return this.usa_margen_proveedor ? this.margen_proveedor : this.article_price_type.pivot.percentage
		},
		/**
		 * El porcentaje del pivot puede venir como string, null, o con muchos decimales (cuando el
		 * backend lo calcula hacia atras a partir de un precio fijado a mano). Se muestra redondeado
		 * a dos decimales, solo para el texto: el input sigue mostrando el valor tal cual.
		 */
		percentage_texto() {
			let valor = this.margen_editable

			if (valor === null || valor === '' || typeof valor == 'undefined') {
				return '0%'
			}

			return this.porcentaje_es(Math.round(parseFloat(valor) * 100) / 100) + '%'
		},

	},
	methods: {
		/**
		 * Cambia el modo de precio sin borrar la preferencia de proveedor.
		 * @param {Boolean} manual
		 */
		cambiar_modo_precio(manual) {
			this.article_price_type.pivot.setear_precio_final = Number(manual)
		},
		/**
		 * Conserva el margen propio cuando se muestra el del proveedor.
		 * @param {String} valor
		 */
		editar_margen(valor) {
			if (!this.usa_margen_proveedor) {
				this.article_price_type.pivot.percentage = valor
			}
		},
		/**
		 * Pide el desglose del precio de ESTA lista y lo muestra en el mismo modal que ya usa el
		 * precio final unico (modal-props/FinalPrice.vue). El pedido y sus cuidados (modal que abre
		 * antes, contador de pedido) viven en el mixin, que comparte con PriceTypeMonedas.vue.
		 */
		info() {
			this.info_de_lista(this.article_price_type.id)
		},
	},
}
</script>
