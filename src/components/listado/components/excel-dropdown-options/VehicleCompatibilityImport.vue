<template>
	<div>
		<b-dropdown-divider></b-dropdown-divider>
		<excel-dropdown-option-item icon="icon-right" @click="$bvModal.show(modal_id)">
			Importar compatibilidades de vehículos
		</excel-dropdown-option-item>

		<b-modal :id="modal_id" title="Importar compatibilidades de vehículos" hide-footer>
			<form @submit.prevent="submit_import">
				<p>Primera fila del Excel: <code>codigo_interno, codigo_proveedor, marca, modelo, anio_desde, anio_hasta, observacion</code>. Opcional: <code>version</code> (o <code>motor</code>); vacía sirve para todas las versiones.</p>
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

			<section v-if="import_id" class="mt-3" aria-label="Resultado de la importación">
				<div aria-live="polite">
					<p v-if="result" class="mb-1 font-weight-bold">{{ status_text }}</p>
					<p v-else-if="checking" role="status" class="mb-2">Consultando la última importación…</p>
					<p v-if="result && result.processed !== undefined" class="mb-2">
						{{ result.processed }} filas procesadas · {{ result.imported }} importadas
					</p>
					<p v-if="status_error" class="mb-2 text-danger" role="alert">No se pudo consultar el estado de la importación.</p>
				</div>
				<b-button v-if="status_error" size="sm" variant="outline-primary" :disabled="checking"
					@click="refresh_status">Reintentar consulta</b-button>
				<ul v-if="result && result.errors && result.errors.length" class="mb-0 pl-4">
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
			import_id: null,
			result: null,
			submitting: false,
			checking: false,
			submit_error: '',
			status_error: false,
			status_timer: null,
			context_version: 0,
			stopped: false,
		}
	},
	computed: {
		/* Id del modal. Las variantes (p. ej. el importador de equivalencias) lo sobrescriben. */
		modal_id() {
			return 'vehicle-compatibility-import'
		},
		/* Endpoint al que se sube el Excel (el estado siempre se consulta en vehicle-compatibility-imports/{id}). */
		upload_endpoint() {
			return 'vehicle-compatibility-imports'
		},
		/* Prefijo de la clave de localStorage con el último trabajo de este importador. */
		storage_prefix() {
			return 'cc:importacion-compatibilidad-vehiculos'
		},
		/* Cada usuario recupera sólo su último identificador en el comercio actual. */
		storage_key() {
			const user = this.user
			return user && user.id
				? this.storage_prefix + ':' + (user.owner_id || user.id) + ':' + user.id
				: null
		},
		/* Impide duplicar un envío mientras se recupera o procesa la importación anterior. */
		active() {
			return Boolean(this.import_id && (!this.result || ['queued', 'processing'].includes(this.result.status)))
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
	watch: {
		storage_key: {
			immediate: true,
			/* Recupera el estado sin arrastrar el archivo ni la información de otra sesión. */
			handler(key) {
				this.context_version++
				clearTimeout(this.status_timer)
				this.file = null
				this.result = null
				this.submitting = false
				this.checking = false
				this.submit_error = ''
				this.status_error = false
				this.import_id = this.read_import_id(key)
				if (this.import_id) {
					this.refresh_status()
				}
			},
		},
	},
	/* Detiene las consultas si el usuario sale de Listado. */
	beforeDestroy() {
		this.stopped = true
		clearTimeout(this.status_timer)
	},
	methods: {
		/* Acepta únicamente identificadores positivos representables por el navegador. */
		import_id_from(value) {
			const id = Number(value)
			return Number.isSafeInteger(id) && id > 0 ? id : null
		},
		/* Lee sólo el identificador. Con almacenamiento bloqueado la importación sigue funcionando. */
		read_import_id(key) {
			try {
				return key ? this.import_id_from(window.localStorage.getItem(key)) : null
			} catch {
				return null
			}
		},
		/* Registra el ID, incluso si la respuesta llega después de salir del Listado. */
		remember_import(key, id) {
			if (!key) {
				return
			}

			try {
				/* Una respuesta tardía de otra pestaña no reemplaza un trabajo más nuevo. */
				if (id > this.read_import_id(key)) {
					window.localStorage.setItem(key, String(id))
				}
			} catch {
				// La API sigue disponible aunque no se pueda escribir en el navegador.
			}
		},
		/* Deja de ofrecer un trabajo que ya no existe, sin borrar otro que se haya iniciado. */
		forget_import(key, id) {
			try {
				if (key && this.read_import_id(key) === id) {
					window.localStorage.removeItem(key)
				}
			} catch {
				// La limpieza del estado en pantalla no depende del almacenamiento.
			}
		},
		/* Campos extra del multipart además de `file`. Las variantes lo sobrescriben (p. ej. `mode`). */
		form_fields() {
			return {}
		},
		/* Valida el archivo y envía el campo multipart `file` más los de form_fields(). */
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
			const extra_fields = this.form_fields()
			Object.keys(extra_fields).forEach(field => body.append(field, extra_fields[field]))
			const key = this.storage_key
			const version = this.context_version
			this.submitting = true

			return this.$api.post(this.upload_endpoint, body, {
				headers: { 'Content-Type': 'multipart/form-data' },
				skip_global_error_event: true,
				/* Al navegar, la respuesta todavía puede confirmar el trabajo ya encolado. */
				skip_navigation_cancel: true,
			})
				.then(({ data }) => {
					const id = this.import_id_from(data && data.id)
					if (!id) {
						throw new Error('La respuesta no trajo el identificador de la importación.')
					}

					this.remember_import(key, id)
					if (this.stopped || version !== this.context_version) {
						return
					}

					this.submitting = false
					this.file = null
					this.status_error = false
					this.import_id = id
					this.result = data

					/* Un fallo de despacho puede llegar ya terminal, con el motivo en el GET. */
					if (!this.active) {
						return this.refresh_status()
					}

					this.schedule_status()
				})
				.catch(error => {
					if (this.stopped || version !== this.context_version) {
						return
					}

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
			if (!this.import_id || this.checking || this.stopped) {
				return
			}

			const id = this.import_id
			const key = this.storage_key
			const version = this.context_version
			clearTimeout(this.status_timer)
			this.checking = true
			this.status_error = false

			return this.$api.get('vehicle-compatibility-imports/' + id, { skip_global_error_event: true })
				.then(({ data }) => {
					if (this.stopped || version !== this.context_version || id !== this.import_id) {
						return
					}

					this.checking = false
					this.result = data
					this.schedule_status()
				})
				.catch(error => {
					if (this.stopped || version !== this.context_version || id !== this.import_id) {
						return
					}

					this.checking = false
					if (error.response && error.response.status === 404) {
						this.forget_import(key, id)
						this.import_id = null
						this.result = null
						this.submit_error = 'Esa importación ya no está disponible.'
						return
					}

					this.status_error = true
				})
		},
	},
}
</script>
