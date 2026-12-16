<template>
	<div class="equivalent-articles">
		<label class="font-weight-bold mb-1">Artículos equivalentes</label>
		<p v-if="!equivalents.length" class="text-muted small mb-2">No hay artículos equivalentes.</p>
		<!--
			Tabla comun de articulos (common-vue) con el ambito `equivalencias`: las columnas las elige
			el usuario con el boton de columnas y se guardan aparte de las del listado de articulos
			(`table_equivalencias`; defaults en models/article.js, table_scopes). Los articulos vienen
			por prop (`equivalent_models`), nunca del store: por eso `mostrar_models_que_vinienen_por_prop_siempre`
			(sin eso la tabla mostraria el listado filtrado del store `article`), sin filtros de columna
			(`usar_filtros` en false: no tocan el store del listado), y la fila no hace `article/setModel`
			(`set_model_on_row_selected` en false: el modal del articulo padre esta abierto y usa ese modelo).
		-->
		<div v-else class="mb-2">
			<!--
				Botón de columnas. `keep_module_filters`: guardar columnas no limpia los filtros ni recarga el
				listado de artículos que está detrás de la ficha. No se monta dentro del modal del equivalente
				(`in_equivalent_view_modal`): ya existe el del bloque de la ficha y repetiría el id de su
				b-modal (en teléfono se abrirían dos ventanas); las columnas del ámbito salen del store.
				Limitación: si el usuario eligió vista de tarjetas para artículos (`article.display` =
				'cards'), la tabla común dibuja tarjetas y no hay botón Ver (el slot de acciones izquierdo
				no existe en ellas); List.vue no permite forzar la tabla por prop sin tocar common-vue.
			-->
			<props-to-show
			v-if="!in_equivalent_view_modal"
			class="equivalent-articles__columns mb-1"
			model_name="article"
			preference_scope="equivalencias"
			keep_module_filters></props-to-show>
			<list-component
			model_name="article"
			table_preference_scope="equivalencias"
			:models_to_show="equivalent_models"
			show_models_if_empty
			mostrar_models_que_vinienen_por_prop_siempre
			:usar_filtros="false"
			:set_model_on_row_selected="false"
			:set_table_height="false"
			:show_actualizado="false"
			:show_empty_text="false"
			:check_permissions="false">
				<template #table_left_options="slotProps">
					<div class="equivalent-articles__actions">
						<div class="equivalent-articles__buttons">
							<!-- Ver: abre el modal del artículo (no se ofrece dentro del propio modal, ver `in_equivalent_view_modal`). -->
							<b-button
							v-if="!in_equivalent_view_modal"
							size="sm"
							variant="outline-primary"
							title="Ver artículo"
							aria-label="Ver artículo"
							@click.stop="$emit('view', item_of(slotProps.model))">
								<i class="bi bi-eye"></i>
							</b-button>
						<b-button
						v-if="can_edit"
						size="sm"
						variant="outline-danger"
						@click.stop="remove_item(item_of(slotProps.model))">Quitar</b-button>
						</div>
						<!-- Codigo compartido: no es una propiedad del articulo, viene del vinculo. -->
						<small
						v-if="shared_codes_text(slotProps.model)"
						class="text-muted d-block"
						:title="'Código compartido: ' + shared_codes_text(slotProps.model)">
							Cód. compartido: {{ shared_codes_text(slotProps.model) }}
						</small>
					</div>
				</template>
			</list-component>
		</div>

		<div v-if="can_edit">
			<b-form-group label="Agregar equivalente" class="mb-1">
				<search-component
					:key="search_key"
					id="article-equivalent-new"
					model_name="article"
					:model="search_model"
					:prop="{key: 'article_id', text: 'Artículo', search_from_api: true}"
					placeholder="Buscar un artículo para agregar"
					search_from_api
					:show_selected="false"
					:save_if_not_exist="false"
					@setSelected="on_selected"></search-component>
			</b-form-group>
			<p v-if="same_article_warning" class="text-warning small mb-0" role="alert">
				No se puede agregar el mismo artículo como equivalente de sí mismo.
			</p>
		</div>
	</div>
</template>
<script>
import SearchComponent from '@/common-vue/components/search/Index'
import ListComponent from '@/common-vue/components/view/List'
import PropsToShow from '@/common-vue/components/view/header/props-to-show/Index'

/**
 * Tabla de artículos equivalentes y buscador para vincular otro (se usa el buscador de common-vue
 * sin modificarlo). Es de presentación: emite `add` (id del artículo) y `remove` (id del artículo).
 */
export default {
	/* true cuando este bloque está dentro del modal del equivalente (ArticleViewModal). */
	inject: {
		in_equivalent_view_modal: {
			default: false,
		},
	},
	components: {
		SearchComponent,
		ListComponent,
		PropsToShow,
	},
	props: {
		/*
		 * Equivalentes: [{article_id, name, brand, provider_code, final_price, stock, shared_codes, article}].
		 * `article` (modelo completo) lo suma la API nueva; es opcional y puede venir null.
		 */
		equivalents: {
			type: Array,
			default: () => [],
		},
		/* Artículo que se edita. */
		model: {
			type: Object,
			required: true,
		},
		/* Muestra los controles de edición. */
		can_edit: {
			type: Boolean,
			default: false,
		},
		/* Aviso por haber elegido el mismo artículo. */
		same_article_warning: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Modelo del buscador (el search-component escribe `article_id` acá). */
			search_model: { article_id: 0 },
			/* Se cambia después de cada elección para que el buscador vuelva a quedar vacío. */
			search_key: 0,
		}
	},
	/*
	 * La tabla común arma sus filtros de columna en el store `article` (`article/setFilters`) según las
	 * columnas que muestra. Esas son las del listado de artículos que está detrás de este modal, y las de
	 * esta tabla son otras: se guarda una copia antes de que la tabla se monte y se devuelve al desmontar,
	 * para no dejar el listado con filtros de otras columnas.
	 */
	created() {
		const filters = this.$store.state.article.filters
		this.saved_article_filters = Array.isArray(filters) ? JSON.parse(JSON.stringify(filters)) : null
	},
	beforeDestroy() {
		if (this.saved_article_filters) {
			this.$store.commit('article/setFilters', this.saved_article_filters)
		}
	},
	computed: {
		/**
		 * Artículos para la tabla común: el modelo completo (`item.article`) cuando la API lo trae, y
		 * si no (API anterior, o artículo no encontrado) un modelo mínimo armado con los datos
		 * viejos del equivalente, para que la tabla siga mostrando lo de siempre.
		 *
		 * @returns {Array} Modelos de artículo, en el mismo orden que `equivalents`.
		 */
		equivalent_models() {
			const models = []
			this.equivalents.forEach(item => {
				if (item.article && item.article.id) {
					models.push(item.article)
					return
				}
				models.push(this.fallback_model(item))
			})
			return models
		},
	},
	methods: {
		/**
		 * Modelo de artículo mínimo con los campos del payload viejo (sin `article`).
		 *
		 * @param {Object} item Equivalente {article_id, name, brand, provider_code, final_price, stock}.
		 * @returns {Object} Modelo con las keys que usa la tabla de artículos.
		 */
		fallback_model(item) {
			// La marca del payload viejo es un nombre: se busca su id entre las marcas ya cargadas.
			const brands = (this.$store.state.brand && this.$store.state.brand.models) || []
			const brand = brands.find(candidate => candidate.name === item.brand)
			return {
				id: item.article_id,
				name: item.name,
				provider_code: item.provider_code,
				brand_id: brand ? brand.id : null,
				final_price: item.final_price,
				stock: item.stock,
			}
		},
		/**
		 * Equivalente del payload al que corresponde una fila de la tabla.
		 *
		 * @param {Object} model Artículo de la fila.
		 * @returns {Object} Item de `equivalents` (con al menos article_id y name).
		 */
		item_of(model) {
			const found = this.equivalents.find(item => Number(item.article_id) === Number(model.id))
			return found || { article_id: model.id, name: model.name, shared_codes: [] }
		},
		/**
		 * Códigos compartidos de la fila, separados por coma (vacío si no hay).
		 *
		 * @param {Object} model Artículo de la fila.
		 * @returns {string}
		 */
		shared_codes_text(model) {
			return (this.item_of(model).shared_codes || []).join(', ')
		},
		/**
		 * Emite el artículo elegido en el buscador.
		 *
		 * @param {Object} result { model } que emite el search-component.
		 */
		on_selected(result) {
			if (result && result.model) {
				this.$emit('add', result.model.id)
			}
			this.search_key++
		},
		/**
		 * Pide confirmación y emite la baja. Si el código compartido no es un vínculo manual (EQ-),
		 * quitar también corta las equivalencias de otros artículos que lo comparten.
		 *
		 * @param {Object} item Equivalente a quitar.
		 */
		remove_item(item) {
			const manual = (item.shared_codes || []).every(code => /^eq-/i.test(String(code).replace(/\s/g, '')))
			const warning = manual ? '' : ' Si el código compartido lo tienen otros artículos, también se corta esa equivalencia.'
			if (window.confirm('¿Quitar la equivalencia con ' + item.name + '?' + warning)) {
				this.$emit('remove', item.article_id)
			}
		},
	},
}
</script>
<style lang="scss" scoped>
/*
 * La tabla común dibuja arriba la barra de paginación (clase `table-filter-pagination-wrap`, de
 * display/table/pagination/Index.vue) con los totales del store `article`, es decir los del listado de
 * artículos que está detrás de la ficha ("13 resultados", páginas, "Por página"). Acá la tabla tiene sólo
 * los equivalentes, así que esa barra engaña y tocarla recargaría el listado de atrás: se oculta.
 */
.equivalent-articles ::v-deep .table-filter-pagination-wrap {
	display: none;
}
/* Acciones de cada fila (Quitar + código compartido): en columna, sin cortar el texto a mitad de palabra. */
.equivalent-articles__buttons {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}
.equivalent-articles__actions {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 4px;
	min-width: 0;
	overflow-wrap: anywhere;
}
</style>
