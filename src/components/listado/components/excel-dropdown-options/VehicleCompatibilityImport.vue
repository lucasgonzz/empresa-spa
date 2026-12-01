<template>
	<div>
		<b-dropdown-divider></b-dropdown-divider>
		<excel-dropdown-option-item icon="icon-right" @click="$bvModal.show('vehicle-compatibility-import')">
			Importar compatibilidades de vehículos
		</excel-dropdown-option-item>

		<b-modal id="vehicle-compatibility-import" title="Importar compatibilidades de vehículos" hide-footer>
			<form @submit.prevent="submit_import">
				<p>Primera fila del Excel: <code>codigo_interno, codigo_proveedor, marca, modelo, anio_desde, anio_hasta, observacion</code>.</p>
				<p>Identificá el artículo por código interno o de proveedor. Usá formato de texto para conservar los ceros iniciales.</p>
				<b-form-group label="Archivo Excel (.xlsx, hasta 10 MB)" label-for="vehicle-compatibility-file">
					<b-form-file id="vehicle-compatibility-file" v-model="file" accept=".xlsx"
						:disabled="submitting || active" placeholder="Elegí un archivo" browse-text="Buscar"
						drop-placeholder="Soltá el archivo acá"></b-form-file>
				</b-form-group>
				<b-button type="submit" size="sm" variant="primary" :disabled="!file || submitting || active">
					{{ submitting ? 'Enviando…' : 'Importar compatibilidades' }}
				</b-button>
			</form>

			<b-alert v-if="submit_error" show variant="danger" class="mt-3 mb-0">{{ submit_error }}</b-alert>

			<section v-if="result" class="mt-3" aria-label="Resultado de la importación">
				<div aria-live="polite">
					<p class="mb-1 font-weight-bold">{{ status_text }}</p>
					<p v-if="result.processed !== undefined" class="mb-2">
						{{ result.processed }} filas procesadas · {{ result.imported }} importadas
					</p>
					<p v-if="status_error" class="mb-2 text-danger" role="alert">No se pudo consultar el estado de la importación.</p>
				</div>
				<b-button v-if="status_error" size="sm" variant="outline-primary" :disabled="checking"
					@click="refresh_status">Reintentar consulta</b-button>
				<ul v-if="result.errors && result.errors.length" class="mb-0 pl-4">
					<li v-for="(error, index) in result.errors" :key="index">
						<strong v-if="error.row !== null && error.row !== undefined">Fila {{ error.row }}:</strong>
						{{ error.message }}
					</li>
				</ul>
			</section>
		</b-modal>
	</div>
</template>
<script>
export default {
	components: {
		ExcelDropdownOptionItem: () => import('@/common-vue/components/horizontal-nav/ExcelDropdownOptionItem'),
	},
	/* La importación sigue consultándose aunque se cierre el modal. */
	data() {
		return {
			file: null,
			result: null,
			submitting: false,
			checking: false,
			submit_error: '',
			status_error: false,
			status_timer: null,
			stopped: false,
		}
	},
	computed: {
		/* Impide duplicar un envío mientras la importación anterior está en curso. */
		active() {
			return this.result && ['queued', 'processing'].includes(this.result.status)
		},
		/* Traduce el estado de la cola a un mensaje breve para el usuario. */
		status_text() {
			return {
				queued: 'Importación en espera',
				processing: 'Procesando el archivo…',
				completed: 'Importación finalizada',
				failed: 'La importación no se pudo completar',
			}[this.result.status]
		},
	},
	/* Detiene las consultas si el usuario sale de Listado. */
	beforeDestroy() {
		this.stopped = true
		clearTimeout(this.status_timer)
	},
	methods: {
		/* Valida el archivo y envía únicamente el campo multipart que recibe el importador. */
		submit_import() {
			if (!this.file || this.submitting || this.active) {
				return
			}

			this.submit_error = ''
			if (!/\.xlsx$/i.test(this.file.name) || this.file.size > 10 * 1024 * 1024) {
				this.submit_error = 'Elegí un archivo .xlsx de hasta 10 MB.'
				return
			}

			const body = new FormData()
			body.append('file', this.file)
			this.submitting = true

			return this.$api.post('vehicle-compatibility-imports', body, {
				headers: { 'Content-Type': 'multipart/form-data' },
				skip_global_error_event: true,
			})
				.then(({ data }) => {
					this.submitting = false
					if (this.stopped) {
						return
					}

					this.file = null
					this.status_error = false
					this.result = data
					this.schedule_status()
				})
				.catch(error => {
					this.submitting = false
					const response = error.response && error.response.data
					const file_errors = response && response.errors && response.errors.file
					this.submit_error = (file_errors && file_errors[0]) || (response && response.message)
						|| 'No se pudo iniciar la importación.'
				})
		},
		/* Programa la próxima consulta únicamente mientras hay trabajo pendiente. */
		schedule_status() {
			if (!this.stopped && this.active) {
				this.status_timer = setTimeout(() => this.refresh_status(), 1500)
			}
		},
		/* Lee el resultado acumulado; ante un fallo permite consultar el mismo trabajo. */
		refresh_status() {
			if (!this.active || this.checking || this.stopped) {
				return
			}

			clearTimeout(this.status_timer)
			this.checking = true
			this.status_error = false

			return this.$api.get('vehicle-compatibility-imports/' + this.result.id, { skip_global_error_event: true })
				.then(({ data }) => {
					this.checking = false
					if (!this.stopped) {
						this.result = data
						this.schedule_status()
					}
				})
				.catch(() => {
					this.checking = false
					this.status_error = true
				})
		},
	},
}
</script>
