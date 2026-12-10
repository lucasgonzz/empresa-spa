<template>
	<div class="equivalent-articles">
		<label class="font-weight-bold mb-1">Artículos equivalentes</label>
		<p v-if="!equivalents.length" class="text-muted small mb-2">No hay artículos equivalentes.</p>
		<b-table-simple v-else small responsive stacked="md" class="mb-2">
			<b-thead>
				<b-tr>
					<b-th>Artículo</b-th>
					<b-th>Marca</b-th>
					<b-th>Precio</b-th>
					<b-th>Stock</b-th>
					<b-th>Código compartido</b-th>
					<b-th v-if="can_edit"></b-th>
				</b-tr>
			</b-thead>
			<b-tbody>
				<b-tr v-for="item in equivalents" :key="item.article_id">
					<b-td stacked-heading="Artículo">{{ item.name }}</b-td>
					<b-td stacked-heading="Marca">{{ item.brand || '—' }}</b-td>
					<b-td stacked-heading="Precio">{{ price(item.final_price) }}</b-td>
					<b-td stacked-heading="Stock">{{ item.stock }}</b-td>
					<b-td stacked-heading="Código">{{ (item.shared_codes || []).join(', ') }}</b-td>
					<b-td v-if="can_edit">
						<b-button size="sm" variant="outline-danger" @click="remove_item(item)">Quitar</b-button>
					</b-td>
				</b-tr>
			</b-tbody>
		</b-table-simple>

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

/**
 * Tabla de artículos equivalentes y buscador para vincular otro (se usa el buscador de common-vue
 * sin modificarlo). Es de presentación: emite `add` (id del artículo) y `remove` (id del artículo).
 */
export default {
	components: {
		SearchComponent,
	},
	props: {
		/* Equivalentes: [{article_id, name, brand, provider_code, final_price, stock, shared_codes}]. */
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
	methods: {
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
 * En teléfono (tabla apilada) el valor de cada celda corta línea y respeta su ancho, y el rótulo
 * no se monta sobre el valor.
 */
.equivalent-articles ::v-deep .b-table-stacked-md > tbody > tr > td > div {
	white-space: normal;
	overflow-wrap: anywhere;
	word-break: break-word;
	min-width: 0;
}
.equivalent-articles ::v-deep .b-table-stacked-md > tbody > tr > td::before {
	white-space: normal;
}
</style>
