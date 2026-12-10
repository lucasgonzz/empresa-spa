<template>
	<div>
		<excel-dropdown-option-item icon="icon-right" @click="$bvModal.show(modal_id)">
			Importar equivalencias
		</excel-dropdown-option-item>

		<b-modal :id="modal_id" title="Importar equivalencias" hide-footer>
			<form @submit.prevent="submit_import">
				<p>Primera fila del Excel: <code>codigo_interno, codigo_proveedor, referencias</code>.</p>
				<p>Identificá el artículo por código interno o de proveedor. En <code>referencias</code> separá los números de pieza con coma o punto y coma. Los artículos que comparten un número de pieza quedan como equivalentes.</p>
				<b-form-group label="Qué hacer con las referencias que ya tiene cada artículo">
					<b-form-radio v-model="mode" name="reference-code-import-mode" value="add" :disabled="submitting || active">
						Agregar a las que ya tiene
					</b-form-radio>
					<b-form-radio v-model="mode" name="reference-code-import-mode" value="replace" :disabled="submitting || active">
						Reemplazar las que ya tiene
					</b-form-radio>
					<small class="text-muted d-block mt-1">
						Reemplazar no toca los equivalentes que vinculaste a mano (los vínculos manuales hechos con «Agregar equivalente»).
					</small>
				</b-form-group>
				<b-form-group label="Archivo Excel (.xlsx, hasta 10 MB)" label-for="article-reference-code-file">
					<b-form-file id="article-reference-code-file" v-model="file" accept=".xlsx"
						:disabled="submitting || active" placeholder="Elegí un archivo" browse-text="Buscar"
						drop-placeholder="Soltá el archivo acá"></b-form-file>
				</b-form-group>
				<b-button type="submit" size="sm" variant="primary" :disabled="!file || submitting || active">
					{{ submitting ? 'Enviando…' : 'Importar equivalencias' }}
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
import VehicleCompatibilityImport from './VehicleCompatibilityImport'

/**
 * Importador de equivalencias (códigos de referencia por artículo).
 *
 * Reutiliza toda la mecánica del importador de compatibilidades (envío, sondeo del estado, recuperación
 * del último trabajo) y sólo cambia el modal, el endpoint de subida, la clave de almacenamiento y el
 * campo `mode`. El estado se consulta en el mismo endpoint vehicle-compatibility-imports/{id}.
 */
export default {
	extends: VehicleCompatibilityImport,
	data() {
		return {
			/* 'add' agrega a lo que ya tiene cada artículo; 'replace' lo reemplaza (salvo vínculos manuales). */
			mode: 'add',
		}
	},
	computed: {
		/* Id propio del modal. */
		modal_id() {
			return 'article-reference-code-import'
		},
		/* Endpoint de subida del Excel de equivalencias. */
		upload_endpoint() {
			return 'article-reference-code-imports'
		},
		/* Clave de localStorage propia: no pisa la de las compatibilidades. */
		storage_prefix() {
			return 'cc:importacion-equivalencias'
		},
	},
	methods: {
		/* Además del archivo viaja el modo de importación. */
		form_fields() {
			return { mode: this.mode }
		},
	},
}
</script>
