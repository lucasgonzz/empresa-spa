<template>
	<div>
		<b-dropdown-divider></b-dropdown-divider>

		<dropdown-section-title
		title="PDF tabla (plantillas)"
		icon="icon-pdf"></dropdown-section-title>

		<dropdown-option-item
		v-for="opcion in opciones_del_menu"
		:key="opcion.clave"
		icon="icon-pdf"
		@click="open_table_pdf(opcion.profile, opcion.price_type_id)">
			{{ opcion.texto }}
		</dropdown-option-item>

		<p
		v-if="!article_table_pdf_profiles.length && !loading_profiles"
		class="article-dropdown-section-header text-muted small px-3 py-2 mb-0">
			Sin plantillas (Configuración → Generales → Diseños PDF)
		</p>
	</div>
</template>
<script>
import generals from '@/mixins/generals'
import listado_articles_source from '@/mixins/listado/listado_articles_source'
import { env } from '@/runtime_config'
import { armar_opciones_de_pdf_tabla, lista_en_juego, texto_aviso_sin_precio } from '@/components/listado/components/selected-filtered-options/opciones_de_pdf_tabla'

/**
 * Lista plantillas PdfColumnProfile (model_name article) y abre PDF tabular.
 * Con listas de precio activas, una opción por plantilla y por price_type, salvo las plantillas
 * atadas a una lista (`price_type_id`): esas son una sola opción y la lista la pone la API.
 * Modo "listas por extensión" (misión soporte-t179-m47: flag apagado + precios por categoría o rango):
 * además de las opciones por lista, cada plantilla sin lista fija ofrece "Plantilla" con el precio
 * general de hoy, y al abrir un PDF por lista se avisa cuántos artículos no tienen precio en ella.
 */
export default {
	components: {
		DropdownSectionTitle: () => import('@/components/listado/components/selected-filtered-options/DropdownSectionTitle'),
		DropdownOptionItem: () => import('@/components/listado/components/selected-filtered-options/DropdownOptionItem'),
	},
	mixins: [generals, listado_articles_source],
	data() {
		return {
			loading_profiles: false,
		}
	},
	computed: {
		/**
		 * Indica si el dueño trabaja con listas de precios (`user.listas_de_precio`).
		 *
		 * @returns {boolean}
		 */
		owner_uses_listas_de_precio() {
			// Las opciones por lista, salvo que la única sea la «Precio final» (misión prueba-listas-siempre, 3/11/2026).
			return this.muestra_listas
		},
		/**
		 * ¿Modo "listas por extensión"? (flag apagado + extensión de precios por categoría o rango + listas).
		 *
		 * @returns {boolean}
		 */
		modo_por_extension() {
			return !!this.$store.getters['price_type/muestra_listas_por_extension']
		},
		/**
		 * Listas de precios cargadas en store (una opción de PDF por cada una).
		 *
		 * @returns {Array}
		 */
		price_types() {
			return this.$store.state.price_type ? this.$store.state.price_type.models : []
		},
		/**
		 * Opciones del menú (plantilla o plantilla × lista) según las listas del negocio.
		 *
		 * @returns {Array} [{ clave, texto, profile, price_type_id }]
		 */
		opciones_del_menu() {
			return armar_opciones_de_pdf_tabla(this.article_table_pdf_profiles, this.price_types, this.owner_uses_listas_de_precio, this.modo_por_extension)
		},
		article_table_pdf_profiles() {
			const models = this.$store.state.pdf_column_profile.models || []
			const filtered = []
			models.forEach(function (profile) {
				if (profile.model_name === 'article') {
					filtered.push(profile)
				}
			})
			return filtered
		},
	},
	created() {
		const self = this
		self.loading_profiles = true
		self.$store.dispatch('pdf_column_profile/getModels', { model_name: 'article' })
			.then(function () {
				self.loading_profiles = false
			})
			.catch(function () {
				self.loading_profiles = false
			})
		// En el modo por extensión el flag está apagado: las listas se piden por tener la extensión.
		if ((self.ownerUsesListasDePrecio() || self.hasExtencion('lista_de_precios_por_categoria') || self.hasExtencion('lista_de_precios_por_rango_de_cantidad_vendida')) && !self.price_types.length) {
			self.$store.dispatch('price_type/getModels')
				.then(function () {})
				.catch(function () {})
		}
	},
	methods: {
		/**
		 * Arma URL del PDF y abre en nueva pestaña.
		 *
		 * El PDF respeta el orden que el usuario eligió (misión catalogo-pdf-encabezado, 18/9/2026,
		 * ajustada el 25/9/2026): con origen filtrados viajan también los filtros de solo orden;
		 * con origen seleccionados, los ids van en el orden en que se tildaron (pedido explícito de
		 * Lucas, 25/9/2026 — hasta acá salían en el orden de la tabla). Del lado de la API,
		 * ArticleTablePdfHelper conserva el orden que reciba en vez de pisarlo con created_at, así
		 * que no hizo falta tocar nada ahí.
		 *
		 * @param {Object}      profile        Perfil con id y name.
		 * @param {number|null} price_type_id  Lista de precios; query `price_type_id` si aplica.
		 * @return {void}
		 */
		open_table_pdf(profile, price_type_id) {
			if (!profile || !profile.id) {
				return
			}

			let link = env('VUE_APP_API_URL') + '/article/table-pdf?pdf_column_profile_id=' + profile.id
			let query = ''

			if (price_type_id) {
				query += '&price_type_id=' + price_type_id
			}

			if (this.use_filtered_source) {
				let active_filters = this.resolve_active_filters_for_export()
				if (!active_filters.length) {
					this.$toast.error('Aplicá un filtro en el listado', { duration: 4000 })
					return
				}

				/*
					Los filtros de solo orden (la columna que el usuario ordenó con las flechas del
					header) se suman recién ACÁ, después de haber decidido con los de valor que sí
					hay filtros: si entraran en resolve_active_filters_for_export(), ordenar una
					columna en un listado sin filtrar contaría como "filtrar" y en vez del toast de
					arriba saldría el catálogo ENTERO. Esa doctrina ("ordenar no es filtrar") vive
					en common-vue/mixins/filters.js y no se toca; lo que cambia es que el orden
					elegido ahora viaja y el PDF sale en el mismo orden que la tabla.
				*/
				let filters_to_send = active_filters.concat(this.resolve_order_only_filters())
				let json_data = JSON.stringify(filters_to_send)
				query += '&filters=' + encodeURIComponent(json_data)
			} else {
				/* En el orden en que se tildaron, igual que los demás PDFs de artículos */
				let ids = this.resolve_article_ids()
				if (!ids.length) {
					this.$toast.error('Seleccioná al menos un artículo', { duration: 4000 })
					return
				}
				query += '&articles_id=' + ids.join('-')
			}

			// El PDF se abre SIEMPRE primero y en el mismo click (si no, el navegador bloquea la ventana).
			window.open(link + query)

			// El aviso de faltantes sólo existe en el modo por extensión y con una lista en juego.
			const lista = this.modo_por_extension ? lista_en_juego(profile, price_type_id, this.price_types) : null
			if (!lista) {
				return
			}
			this.avisar_articulos_sin_precio(lista, 'pdf_column_profile_id=' + profile.id + query)
		},
		/**
		 * Consulta en paralelo cuántos artículos del PDF no tienen precio en la lista y, si falta alguno,
		 * lo avisa con un toast. Sin overlay de carga, y si la consulta falla no se muestra nada (el PDF
		 * ya salió; una API vieja responde 404).
		 *
		 * @param {Object} lista  Lista en juego ({ id, name }).
		 * @param {string} query  Misma query del PDF (`pdf_column_profile_id`, lista, filtros o ids), sin el `?` inicial.
		 * @return {void}
		 */
		avisar_articulos_sin_precio(lista, query) {
			const self = this
			self.$api.get('/article/table-pdf/sin-precio-de-lista?' + query, { skip_global_error_event: true })
				.then(function (response) {
					const datos = response && response.data ? response.data : {}
					const nombre = datos.lista || lista.name
					const texto = texto_aviso_sin_precio(datos.sin_precio, nombre)
					if (texto) {
						self.$toast.warning(texto, { duration: 8000 })
					}
				})
				.catch(function () {
					// Se ignora a propósito: el aviso es un extra y el PDF ya se abrió.
				})
		},
	},
}
</script>
