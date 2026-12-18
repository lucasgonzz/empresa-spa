<template>
	<div v-if="view == 'sinc-articulo-salientes'">
	<view-component
	change_from_dates_option
	:show_btn_delete="false"
	:show_btn_create="false"
	model_name="sync_to_meli_article">
		<!-- Campo del artículo en el detalle: botón con el nombre que abre el modal del artículo para editarlo -->
		<template #article_id="props">
			<div v-if="props.model && props.model.article_id" class="m-b-15">
				<label class="d-block">Artículo</label>
				<button
				type="button"
				class="btn btn-link p-0 text-left"
				@click="abrir_articulo(props.model.article_id)">
					{{ props.model.article ? props.model.article.name : props.model.article_id }}
				</button>
			</div>
		</template>
		<template v-slot:body>
			<resumen-salientes></resumen-salientes>
		</template>
	</view-component>

	<!-- Modal del artículo: se abre desde el detalle de la sincronización para editarlo ahí mismo -->
	<article-view-modal
	ref="article_view_modal"
	@saved="refrescar_lista"></article-view-modal>
	</div>
</template>
<script>
export default {
	components: {
		ViewComponent: () => import('@/common-vue/components/view/Index'),
		ArticleViewModal: () => import('@/components/listado/components/article-equivalences/ArticleViewModal'),
		ResumenSalientes: () => import('@/components/mercado-libre/components/ResumenSalientes'),
	},
	methods: {
		/**
		 * Abre el modal del artículo (trae el modelo completo por id).
		 *
		 * @param {Number} article_id Id del artículo de la sincronización.
		 */
		abrir_articulo(article_id) {
			this.$refs.article_view_modal.open(null, article_id)
		},
		/**
		 * Tras guardar el artículo se vuelve a pedir la lista para reflejar el nombre actualizado.
		 * En modo errores no se pide: pisaría el listado de errores abierto desde "Cuenta".
		 */
		refrescar_lista() {
			if (this.$store.state.sync_to_meli_article.modo_errores) {
				return
			}
			this.$store.dispatch('sync_to_meli_article/getModels')
		},
	},
	created() {
		// Entrando directo a la solapa (F5, un link) solo el click en la solapa pedía la lista: se
		// pide acá si esta es la solapa abierta y todavía no hay (ver Orders.vue). En modo errores
		// no: se entró desde "Cuenta" y pedir el día pisaría ese listado.
		let store_salientes = this.$store.state.sync_to_meli_article
		if (this.view == 'sinc-articulo-salientes' && !store_salientes.models.length && !store_salientes.modo_errores) {
			this.$store.dispatch('sync_to_meli_article/getModels')
		}
	},
}
</script>