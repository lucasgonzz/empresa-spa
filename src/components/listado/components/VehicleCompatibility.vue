<template>
	<section aria-label="Compatibilidad de vehículos">
		<p v-if="loading" class="text-muted" role="status">Cargando compatibilidades…</p>
		<div v-else-if="load_failed" role="alert">
			<p class="mb-2">No se pudieron cargar las compatibilidades.</p>
			<b-button size="sm" variant="outline-primary" @click="load_rows">Reintentar</b-button>
		</div>
		<div v-else-if="ready">
			<p v-if="model.id && !revision && can('article.update')" class="text-muted" role="status">
				Podés consultar las compatibilidades. Para editarlas, actualizá el sistema.
			</p>
			<p v-if="!rows.length" class="text-muted">Este artículo no tiene vehículos compatibles cargados.</p>
			<fieldset v-for="(row, index) in rows" :key="index" class="border rounded p-2 mb-2">
				<legend class="sr-only">Vehículo {{ index + 1 }}</legend>
				<div class="form-row align-items-end">
					<div class="col-12 col-sm-6 col-xl-2">
						<label :for="'vehicle-fitment-brand-' + index">Marca</label>
						<b-form-input :id="'vehicle-fitment-brand-' + index" :value="row.brand" :readonly="!can_edit"
							maxlength="80" size="sm" list="vehicle-fitment-brands" autocomplete="off"
							@focus="load_suggestions(row.brand, row.model)"
							@input="update_row(index, 'brand', $event)"></b-form-input>
					</div>
					<div class="col-12 col-sm-6 col-xl-2">
						<label :for="'vehicle-fitment-model-' + index">Modelo</label>
						<b-form-input :id="'vehicle-fitment-model-' + index" :value="row.model" :readonly="!can_edit"
							maxlength="80" size="sm" list="vehicle-fitment-models" autocomplete="off"
							@focus="load_suggestions(row.brand, row.model)"
							@input="update_row(index, 'model', $event)"></b-form-input>
					</div>
					<div class="col-12 col-sm-6 col-xl-2">
						<label :for="'vehicle-fitment-version-' + index">Versión</label>
						<b-form-input :id="'vehicle-fitment-version-' + index" :value="row.version || ''" :readonly="!can_edit"
							maxlength="80" size="sm" placeholder="Todas" list="vehicle-fitment-versions" autocomplete="off"
							@focus="load_suggestions(row.brand, row.model)"
							@input="update_row(index, 'version', $event)"></b-form-input>
					</div>
					<div class="col-6 col-sm-3 col-xl-2">
						<label :for="'vehicle-fitment-year-from-' + index">Año desde</label>
						<b-form-input :id="'vehicle-fitment-year-from-' + index" :value="row.year_from" :readonly="!can_edit"
							type="number" min="1886" :max="maximum_year" step="1" size="sm"
							@input="update_row(index, 'year_from', $event)"></b-form-input>
					</div>
					<div class="col-6 col-sm-3 col-xl-2">
						<label :for="'vehicle-fitment-year-to-' + index">Año hasta</label>
						<b-form-input :id="'vehicle-fitment-year-to-' + index" :value="row.year_to" :readonly="!can_edit"
							type="number" min="1886" :max="maximum_year" step="1" size="sm"
							@input="update_row(index, 'year_to', $event)"></b-form-input>
					</div>
					<div class="col col-sm col-xl">
						<label :for="'vehicle-fitment-observation-' + index">Observación</label>
						<b-form-input :id="'vehicle-fitment-observation-' + index" :value="row.observation || ''"
							:readonly="!can_edit" maxlength="255" size="sm"
							@input="update_row(index, 'observation', $event)"></b-form-input>
					</div>
					<div v-if="can_edit" class="col-auto">
						<b-button size="sm" variant="outline-danger" :aria-label="'Quitar vehículo ' + (index + 1)"
							@click="remove_row(index)">Quitar</b-button>
					</div>
				</div>
				<p v-if="row.year_from && row.year_to && Number(row.year_from) > Number(row.year_to)"
					class="text-danger small mt-2 mb-0">El año hasta debe ser igual o posterior al año desde.</p>
			</fieldset>
			<b-button v-if="can_edit" size="sm" variant="outline-primary" @click="add_row">Agregar vehículo</b-button>
			<!-- Sugerencias del catálogo del comercio; se puede escribir un valor nuevo y se crea al guardar. -->
			<datalist id="vehicle-fitment-brands">
				<option v-for="name in suggestions.brands" :key="name" :value="name"></option>
			</datalist>
			<datalist id="vehicle-fitment-models">
				<option v-for="name in suggestions.models" :key="name" :value="name"></option>
			</datalist>
			<datalist id="vehicle-fitment-versions">
				<option v-for="name in suggestions.versions" :key="name" :value="name"></option>
			</datalist>
		</div>
	</section>
</template>
<script>
export default {
	props: {
		model: {
			type: Object,
			required: true,
		},
	},
	/* Mantiene las filas leídas aparte del modelo hasta que el usuario las modifica. */
	data() {
		return {
			rows: [],
			loading: false,
			load_failed: false,
			ready: false,
			revision: null,
			load_version: 0,
			/* Sugerencias de marca, modelo y versión del catálogo del comercio (vehicle-catalog/suggestions). */
			suggestions: { brands: [], models: [], versions: [] },
			/* Respuestas ya pedidas, por marca + modelo normalizados, para no repetir la petición. */
			suggestions_cache: {},
		}
	},
	computed: {
		/* Una ficha existente debe haber leído una revisión antes de permitir cambios. */
		can_edit() {
			return this.model.id
				? Boolean(this.revision) && this.can('article.update')
				: this.can('article.store')
		},
		/* El ERP admite modelos del próximo año. */
		maximum_year() {
			return new Date().getFullYear() + 1
		},
	},
	watch: {
		model: {
			immediate: true,
			/* Ignora notificaciones del mismo objeto cuando se agrega una propiedad reactiva. */
			handler(model, previous) {
				if (model !== previous) {
					this.load_rows()
				}
			},
		},
	},
	/* Una respuesta tardía no puede modificar el editor después de cerrar la ficha. */
	beforeDestroy() {
		this.load_version++
	},
	methods: {
		/* Carga el detalle remoto de la ficha actual. En el alta todavía no hay identificador. */
		load_rows() {
			const model = this.model
			const version = ++this.load_version
			this.rows = []
			this.load_failed = false
			this.loading = false
			this.ready = !model.id
			this.revision = null

			/* Al cambiar de grupo el formulario recrea el editor con las filas y revisión del borrador. */
			const draft_revision = model.vehicle_compatibilities_revision
			if (Array.isArray(model.vehicle_compatibilities) && (!model.id || this.valid_revision(draft_revision))) {
				this.rows = model.vehicle_compatibilities
				this.revision = model.id ? draft_revision : null
				this.ready = true
				return
			}

			/* El formulario general envía el modelo entero. No arrastrar un token sin filas. */
			this.$delete(model, 'vehicle_compatibilities_revision')
			this.$delete(model, 'vehicle_compatibilities')

			if (!model.id || !this.can('article.index')) {
				return
			}

			this.loading = true
			return this.$api.get('article/' + model.id + '/vehicle-compatibilities', { skip_global_error_event: true })
				.then(({ data }) => {
					if (version !== this.load_version || model !== this.model) {
						return
					}

					if (!Array.isArray(data && data.vehicle_compatibilities)) {
						throw new Error('No se recibieron compatibilidades.')
					}

					this.rows = data.vehicle_compatibilities
					this.revision = this.valid_revision(data.revision) ? data.revision : null
					this.ready = true
					this.loading = false
				})
				.catch(() => {
					if (version === this.load_version && model === this.model) {
						this.loading = false
						this.load_failed = true
					}
				})
		},
		/* Trata la revisión como un valor opaco y rechaza una ausencia o un texto vacío. */
		valid_revision(revision) {
			return typeof revision === 'string' && Boolean(revision.trim())
		},
		/* Marca como editada sólo la ficha actual y envía las filas en su guardado habitual. */
		replace_rows(rows) {
			if (!this.ready || !this.can_edit) {
				return
			}

			this.rows = rows
			this.$set(this.model, 'vehicle_compatibilities', rows)
			if (this.model.id) {
				this.$set(this.model, 'vehicle_compatibilities_revision', this.revision)
			}
		},
		/**
		 * Pide las sugerencias de marca, modelo y versión. Se cachea por marca + modelo y un fallo
		 * (API anterior, sin red) no bloquea el formulario: se puede escribir igual y no usa el indicador global.
		 *
		 * @param {string} brand Marca escrita en la fila (puede estar vacía).
		 * @param {string} model Modelo escrito en la fila (puede estar vacío).
		 * @returns {Promise} Siempre resuelve.
		 */
		load_suggestions(brand, model) {
			const key = String(brand || '').trim().toLowerCase() + '|' + String(model || '').trim().toLowerCase()
			if (this.suggestions_cache[key]) {
				this.suggestions = this.suggestions_cache[key]
				return Promise.resolve()
			}

			return this.$api.get('vehicle-catalog/suggestions', {
				params: { brand: brand || '', model: model || '' },
				skip_global_error_event: true,
			})
				.then(({ data }) => {
					const loaded = {
						brands: Array.isArray(data && data.brands) ? data.brands : [],
						models: Array.isArray(data && data.models) ? data.models : [],
						versions: Array.isArray(data && data.versions) ? data.versions : [],
					}
					this.$set(this.suggestions_cache, key, loaded)
					this.suggestions = loaded
				})
				.catch(() => {
					/* Sin sugerencias el campo sigue siendo de texto libre. */
				})
		},
		/* Abre un renglón vacío para agregar una combinación (version null = sirve para todas las versiones). */
		add_row() {
			this.replace_rows([...this.rows, { brand: '', model: '', version: null, year_from: '', year_to: '', observation: null }])
		},
		/* Actualiza el campo de una fila existente sin cambiar lo cargado de otras filas. */
		update_row(index, field, value) {
			const row = this.rows[index]
			if (!row || row[field] === value || ((field === 'observation' || field === 'version') && !row[field] && !value)) {
				return
			}

			const rows = this.rows.slice()
			rows[index] = { ...row, [field]: value }
			this.replace_rows(rows)
		},
		/* Conserva un arreglo vacío si el usuario quita la última compatibilidad. */
		remove_row(index) {
			const rows = this.rows.slice()
			rows.splice(index, 1)
			this.replace_rows(rows)
		},
	},
}
</script>
