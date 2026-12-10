<template>
	<div class="vehicle-catalog">
		<p class="text-muted">
			Marcas, modelos y versiones de los vehículos de tus repuestos. Unificá los nombres repetidos
			(por ejemplo «VW» y «Volkswagen») para que los compradores encuentren todo junto.
		</p>

		<b-alert v-if="error_message" show dismissible variant="danger" @dismissed="error_message = ''">
			{{ error_message }}
		</b-alert>

		<p v-if="loading && !brands.length" class="text-muted" role="status">Cargando el catálogo…</p>
		<b-alert v-else-if="load_failed" show variant="warning">
			No se pudo cargar el catálogo. Probá de nuevo en un rato.
			<b-button size="sm" variant="outline-primary" class="ml-2" @click="load_catalog">Reintentar</b-button>
		</b-alert>
		<p v-else-if="!brands.length" class="text-muted">Todavía no cargaste vehículos en ningún repuesto.</p>

		<div v-for="brand in brands" :key="'brand-' + brand.id" class="vehicle-catalog__brand">
			<catalog-item
				level="brand"
				:item="brand"
				:can_edit="can_edit"
				:can_delete="can_delete('brand', brand.id)"
				@rename="rename_item('brand', brand.id, $event)"
				@merge="open_merge('brand', brand)"
				@delete="delete_item('brand', brand.id)"></catalog-item>
			<div v-for="model in brand.models" :key="'model-' + model.id" class="vehicle-catalog__model">
				<catalog-item
					level="model"
					:item="model"
					:can_edit="can_edit"
					:can_delete="can_delete('model', model.id)"
					@rename="rename_item('model', model.id, $event)"
					@merge="open_merge('model', model)"
					@delete="delete_item('model', model.id)"></catalog-item>
				<div v-for="version in model.versions" :key="'version-' + version.id" class="vehicle-catalog__version">
					<catalog-item
						level="version"
						:item="version"
						:can_edit="can_edit"
						:can_delete="can_delete('version', version.id)"
						@rename="rename_item('version', version.id, $event)"
						@merge="open_merge('version', version)"
						@delete="delete_item('version', version.id)"></catalog-item>
				</div>
			</div>
		</div>

		<merge-modal
			:source="merge_source"
			:targets="merge_source_targets"
			@confirm="confirm_merge"
			@cancel="merge_source = null"></merge-modal>
	</div>
</template>
<script>
/**
 * Orquestador de ABM → Autopartes → Vehículos (PLAN §2.7: vehicle-catalog).
 *
 * Es el único que llama a la API: lee el árbol marca → modelo → versión, renombra, unifica y borra.
 * CatalogItem (una fila) y MergeModal (elegir el destino de «Unificar en…») son de presentación.
 */
export default {
	components: {
		CatalogItem: () => import('@/components/abm/autopartes/vehicle-catalog/CatalogItem'),
		MergeModal: () => import('@/components/abm/autopartes/vehicle-catalog/MergeModal'),
	},
	data() {
		return {
			/* Árbol del contrato: [{id, name, buyer_vehicles_count, models: [{..., versions: [...]}]}]. */
			brands: [],
			loading: false,
			load_failed: false,
			/* Mensaje de la última acción rechazada por la API (422 nombre repetido, 409 en uso…). */
			error_message: '',
			/* Elemento que se está por unificar: {level, id, name} o null con el modal cerrado. */
			merge_source: null,
		}
	},
	computed: {
		/* Sólo quien puede actualizar artículos ve los botones de edición. */
		can_edit() {
			return this.can('article.update')
		},
		/* Destinos posibles de la unificación en curso. */
		merge_source_targets() {
			return this.merge_source ? this.merge_targets(this.merge_source.level, this.merge_source.id) : []
		},
	},
	created() {
		this.load_catalog()
	},
	methods: {
		/**
		 * Lista plana de elementos de un nivel, con su marca y modelo padre.
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @returns {Array} [{item, brand, model}].
		 */
		flat_items(level) {
			const list = []
			this.brands.forEach(brand => {
				if (level === 'brand') {
					list.push({ item: brand, brand: brand, model: null })
					return
				}
				brand.models.forEach(model => {
					if (level === 'model') {
						list.push({ item: model, brand: brand, model: model })
						return
					}
					model.versions.forEach(version => list.push({ item: version, brand: brand, model: model }))
				})
			})
			return list
		},
		/**
		 * Busca un elemento por nivel e id.
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {number} id Id del elemento.
		 * @returns {Object|undefined} {item, brand, model}.
		 */
		find_item(level, id) {
			return this.flat_items(level).filter(entry => entry.item.id === id)[0]
		},
		/**
		 * Un elemento se puede borrar sólo si no se usa: una marca sin modelos ni vehículos de compradores;
		 * un modelo o una versión sin compatibilidades ni vehículos de compradores.
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {number} id Id del elemento.
		 * @returns {boolean}
		 */
		can_delete(level, id) {
			const entry = this.find_item(level, id)
			if (!entry) {
				return false
			}
			const item = entry.item
			if (Number(item.buyer_vehicles_count) > 0) {
				return false
			}
			if (level === 'brand') {
				return !item.models.length
			}
			return !(Number(item.compatibilities_count) > 0)
		},
		/**
		 * Destinos de «Unificar en…»: otros del mismo nivel (marcas y modelos de cualquier marca del dueño);
		 * las versiones, sólo del mismo modelo.
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {number} id Id del origen.
		 * @returns {Array} [{id, name}].
		 */
		merge_targets(level, id) {
			const source = this.find_item(level, id)
			if (!source) {
				return []
			}
			const targets = []
			this.flat_items(level).forEach(entry => {
				if (entry.item.id === id) {
					return
				}
				if (level === 'version' && entry.model.id !== source.model.id) {
					return
				}
				const name = level === 'model' ? entry.brand.name + ' ' + entry.item.name : entry.item.name
				targets.push({ id: entry.item.id, name: name })
			})
			return targets
		},
		/**
		 * Prende el indicador global de carga.
		 *
		 * @param {string} message Qué se está haciendo.
		 */
		start_loading(message) {
			this.$store.commit('auth/setMessage', message)
			this.$store.commit('auth/setLoading', true)
		},
		/* Apaga el indicador global (en .then y en .catch). */
		stop_loading() {
			this.$store.commit('auth/setLoading', false)
			this.$store.commit('auth/setMessage', '')
		},
		/**
		 * Lee el árbol del catálogo (GET vehicle-catalog).
		 *
		 * @returns {Promise}
		 */
		load_catalog() {
			this.loading = true
			this.load_failed = false
			this.start_loading('Cargando vehículos')
			return this.$api.get('vehicle-catalog', { skip_global_error_event: true })
				.then(({ data }) => {
					this.stop_loading()
					this.brands = Array.isArray(data && data.brands) ? data.brands : []
					this.loading = false
				})
				.catch(() => {
					this.stop_loading()
					this.loading = false
					this.load_failed = true
				})
		},
		/**
		 * Ejecuta una escritura; si sale bien relee el árbol y si la API la rechaza muestra su mensaje.
		 *
		 * @param {string} message Texto del indicador global.
		 * @param {Function} request Devuelve la promesa de la API.
		 * @returns {Promise}
		 */
		write(message, request) {
			this.error_message = ''
			this.start_loading(message)
			return request()
				.then(() => {
					this.stop_loading()
					return this.load_catalog()
				})
				.catch(error => {
					this.stop_loading()
					const response = error && error.response && error.response.data
					this.error_message = (response && response.message) || 'No se pudo completar la acción.'
				})
		},
		/**
		 * Renombra un elemento (PUT vehicle-catalog/{level}/{id}).
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {number} id Id del elemento.
		 * @param {string} name Nombre nuevo.
		 * @returns {Promise}
		 */
		rename_item(level, id, name) {
			return this.write('Renombrando', () =>
				this.$api.put('vehicle-catalog/' + level + '/' + id, { name: name }, { skip_global_error_event: true }))
		},
		/**
		 * Unifica el origen en el destino (POST vehicle-catalog/{level}/{id}/merge).
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {number} id Id del origen (desaparece).
		 * @param {number} target_id Id del destino.
		 * @returns {Promise}
		 */
		merge_items(level, id, target_id) {
			return this.write('Unificando', () =>
				this.$api.post('vehicle-catalog/' + level + '/' + id + '/merge', { target_id: target_id }, { skip_global_error_event: true }))
		},
		/**
		 * Borra un elemento sin uso (DELETE vehicle-catalog/{level}/{id}); la API responde 409 si se usa.
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {number} id Id del elemento.
		 * @returns {Promise}
		 */
		delete_item(level, id) {
			return this.write('Borrando', () =>
				this.$api.delete('vehicle-catalog/' + level + '/' + id, { skip_global_error_event: true }))
		},
		/**
		 * Abre el modal para elegir el destino de la unificación.
		 *
		 * @param {string} level 'brand' | 'model' | 'version'.
		 * @param {Object} item Elemento origen.
		 */
		open_merge(level, item) {
			this.merge_source = { level: level, id: item.id, name: item.name }
		},
		/**
		 * Confirma la unificación elegida en el modal.
		 *
		 * @param {number} target_id Destino elegido.
		 * @returns {Promise|undefined}
		 */
		confirm_merge(target_id) {
			const source = this.merge_source
			this.merge_source = null
			if (!source || !target_id) {
				return
			}
			return this.merge_items(source.level, source.id, target_id)
		},
	},
}
</script>
<style lang="scss" scoped>
/* Árbol alineado a la izquierda con sangría por nivel: marca sin sangría, modelo y versión más adentro. */
.vehicle-catalog {
	text-align: left;
}
.vehicle-catalog__model {
	margin-left: 20px;
}
.vehicle-catalog__version {
	margin-left: 40px;
}
</style>
