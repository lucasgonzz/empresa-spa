<template>
	<!--
		Editor de descripción por canal del formulario de artículo (misión descripcion-articulo-por-canal).
		Reutiliza el TextEditor de common-vue (el mismo que dibuja ModelForm para `texteditor`) en modo
		`solo_cambio_de_usuario`: el modelo sólo cambia cuando la persona edita (teclado, pegado, barra de
		herramientas). Abrir el artículo, mostrar el texto legado o la normalización de Quill no lo tocan.
		Existe para (1) MOSTRAR el texto legado (sólo lectura) cuando el artículo todavía no tiene el campo
		nuevo y (2) alojar «Generar con IA» en el editor de Categoría. Se monta con los slots
		#general_description, #online_store_description y #meli_description_html de Listado.vue.
	-->
	<div class="descripcion-por-canal-editor">
		<div
		v-if="show_ai_btn"
		class="m-b-10">
			<article-descriptions-ai-btn
			:parent_model="model"
			parent_model_name="article"
			:current_html="current_value"
			target_key="general_description"></article-descriptions-ai-btn>
		</div>
		<text-editor
		:id="'article-' + field"
		:value="current_value"
		:solo_cambio_de_usuario="true"
		@input="set_value"></text-editor>
	</div>
</template>
<script>
import { marcar_descripcion_editada } from '@/utils/descripcion_por_canal'
export default {
	name: 'DescripcionPorCanalEditor',
	components: {
		TextEditor: () => import('@/common-vue/components/model/form/TextEditor'),
		ArticleDescriptionsAiBtn: () => import('@/components/listado/components/ArticleDescriptionsAiBtn'),
	},
	props: {
		/** Clave del artículo que edita: 'general_description', 'online_store_description' o 'meli_description_html'. */
		field: {
			type: String,
			required: true,
		},
	},
	computed: {
		/** Artículo del formulario (el mismo objeto reactivo que edita ModelForm). */
		model() {
			return this.$store.state.article.model
		},
		/**
		 * Lo que muestra el editor. Con el campo en null (artículo sin migrar) se muestra el texto legado,
		 * pero SÓLO se muestra: el modelo sigue en null hasta que la persona edite, y la API conserva el
		 * texto viejo. Un campo vaciado a propósito llega como '' y no se vuelve a llenar.
		 */
		current_value() {
			const value = this.model ? this.model[this.field] : null
			if (typeof value == 'string') {
				return value
			}
			return this.legacy_html
		},
		/** Texto legado en HTML; '' si no hay, si el artículo es nuevo o si el canal no tiene legado. */
		legacy_html() {
			const model = this.model
			if (!model || !model.id) {
				return ''
			}
			if (this.field == 'meli_description_html') {
				return this.plain_text_to_html(model.meli_descripcion)
			}
			if (this.field == 'general_description') {
				// Vaciado intencional ya guardado: el servidor lo marca manual con el campo en null.
				if (model.general_description_source === 'manual') {
					return ''
				}
				return this.category_legacy_html(model)
			}
			return ''
		},
		/** «Generar con IA» exige la extensión «Agentes de IA» y un artículo guardado en el editor de Categoría. */
		show_ai_btn() {
			return this.field == 'general_description' && !!this.hasExtencion('agentes_ia')
		},
	},
	methods: {
		/** Sólo lo llama el editor ante un cambio real de la persona. */
		set_value(value) {
			this.$set(this.model, this.field, value)
			marcar_descripcion_editada(this.model, this.field)
		},
		/**
		 * Texto legado de Categoría: las filas de «Descripciones» (título + contenido, en orden) y, si no
		 * hay filas, el texto plano `descripcion`.
		 *
		 * @param {object} model Artículo.
		 * @returns {string} HTML, '' si no hay nada.
		 */
		category_legacy_html(model) {
			const rows = Array.isArray(model.descriptions) ? model.descriptions : []
			const html = rows.map(row => {
				const title = row && row.title ? '<p><strong>' + this.escape_html(String(row.title)) + '</strong></p>' : ''
				const content = row && row.content ? this.content_to_html(String(row.content)) : ''
				return title + content
			}).join('')
			return html || this.plain_text_to_html(model.descripcion)
		},
		/** El contenido de una fila puede ser HTML (editor/IA) o texto plano (textarea viejo). */
		content_to_html(content) {
			return /<\/?[a-z][\s\S]*>/i.test(content) ? content : this.plain_text_to_html(content)
		},
		plain_text_to_html(text) {
			if (!text || !String(text).trim()) {
				return ''
			}
			return '<p>' + this.escape_html(String(text)).replace(/\r?\n/g, '<br>') + '</p>'
		},
		escape_html(text) {
			return text
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;')
		},
	},
}
</script>
