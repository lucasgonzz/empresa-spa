<template>
	<div class="catalog-item d-flex flex-column flex-md-row align-items-md-center border-bottom py-1 text-left">
		<div class="catalog-item__name flex-grow-1 mr-md-2 mb-1 mb-md-0">
			<form v-if="editing" class="form-inline" @submit.prevent="save_name">
				<b-form-input v-model="draft_name" size="sm" maxlength="80" :aria-label="'Nombre nuevo de ' + item.name"
					autofocus></b-form-input>
				<b-button type="submit" size="sm" variant="primary" class="ml-1" :disabled="!draft_name.trim()">Guardar</b-button>
				<b-button size="sm" variant="link" @click="editing = false">Cancelar</b-button>
			</form>
			<span v-else class="d-block text-left" style="overflow-wrap: anywhere">
				<strong v-if="level === 'brand'">{{ item.name }}</strong>
				<span v-else>{{ item.name }}</span>
				<small class="text-muted ml-2">{{ usage_text }}</small>
			</span>
		</div>
		<div v-if="can_edit && !editing" class="catalog-item__actions d-flex flex-wrap justify-content-md-end">
			<b-button size="sm" variant="outline-secondary" class="mb-1 mb-md-0" @click="start_editing">Renombrar</b-button>
			<b-button size="sm" variant="outline-primary" class="ml-1 mb-1 mb-md-0" @click="$emit('merge')">Unificar en…</b-button>
			<b-button size="sm" variant="outline-danger" class="ml-1 mb-1 mb-md-0" :disabled="!can_delete"
				:title="can_delete ? '' : 'Está en uso: unificalo con otro en lugar de borrarlo'"
				@click="ask_delete">Borrar</b-button>
		</div>
	</div>
</template>
<script>
/**
 * Fila del catálogo de vehículos (marca, modelo o versión): nombre con renombrar en línea y los botones
 * Unificar en… y Borrar. Es de presentación: emite `rename` (nombre nuevo), `merge` y `delete`.
 */
export default {
	props: {
		/* 'brand' | 'model' | 'version'. */
		level: {
			type: String,
			required: true,
		},
		/* Elemento: {id, name, compatibilities_count?, buyer_vehicles_count, models?}. */
		item: {
			type: Object,
			required: true,
		},
		/* Muestra los botones de edición. */
		can_edit: {
			type: Boolean,
			default: false,
		},
		/* Borrar queda deshabilitado cuando el elemento se usa. */
		can_delete: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Está editando el nombre en línea. */
			editing: false,
			/* Texto que se está escribiendo. */
			draft_name: '',
		}
	},
	computed: {
		/* Resumen de usos, por ejemplo «3 repuestos · 1 comprador». */
		usage_text() {
			const parts = []
			if (this.level === 'brand') {
				parts.push(this.item.models.length + (this.item.models.length === 1 ? ' modelo' : ' modelos'))
			} else {
				parts.push(this.item.compatibilities_count + (Number(this.item.compatibilities_count) === 1 ? ' compatibilidad' : ' compatibilidades'))
			}
			parts.push(this.item.buyer_vehicles_count + (Number(this.item.buyer_vehicles_count) === 1 ? ' vehículo de comprador' : ' vehículos de compradores'))
			return parts.join(' · ')
		},
	},
	methods: {
		/* Abre el campo con el nombre actual. */
		start_editing() {
			this.draft_name = this.item.name
			this.editing = true
		},
		/* Emite el nombre nuevo si cambió. */
		save_name() {
			const name = this.draft_name.trim()
			this.editing = false
			if (name && name !== this.item.name) {
				this.$emit('rename', name)
			}
		},
		/* Pide confirmación antes de borrar. */
		ask_delete() {
			if (window.confirm('¿Borrar «' + this.item.name + '»? No se puede deshacer.')) {
				this.$emit('delete')
			}
		},
	},
}
</script>
