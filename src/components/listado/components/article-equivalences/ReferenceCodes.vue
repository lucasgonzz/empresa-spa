<template>
	<div class="mb-3">
		<label class="font-weight-bold mb-1">Códigos de referencia (números de pieza)</label>
		<p v-if="!reference_codes.length" class="text-muted small mb-2">
			Este artículo no tiene códigos. Dos artículos con el mismo código son equivalentes.
		</p>
		<ul class="list-inline mb-2">
			<li v-for="item in reference_codes" :key="item.id" class="list-inline-item mb-1">
				<b-badge variant="light" class="border p-2">
					{{ item.code }}
					<small v-if="item.source === 'link'" class="text-muted">· vínculo manual</small>
					<b-button v-if="can_edit" size="sm" variant="link" class="p-0 ml-1 text-danger"
						:aria-label="'Quitar el código ' + item.code" @click="$emit('remove', item.id)">×</b-button>
				</b-badge>
			</li>
		</ul>
		<!-- Input y botón en línea: el botón va como append del grupo. -->
		<form v-if="can_edit" @submit.prevent="submit_code">
			<b-input-group size="sm">
				<b-form-input v-model="new_code" maxlength="80" aria-label="Nuevo código de referencia"
					placeholder="Ej.: 5U0 413 031"></b-form-input>
				<template #append>
					<b-button type="submit" variant="outline-primary" :disabled="!new_code.trim()">Agregar</b-button>
				</template>
			</b-input-group>
		</form>
	</div>
</template>
<script>
/**
 * Chips con los códigos de referencia del artículo y un campo para agregar otro.
 * Es de presentación: emite `add` (código escrito) y `remove` (id del código).
 */
export default {
	props: {
		/* Códigos del artículo: [{id, code, source}]. */
		reference_codes: {
			type: Array,
			default: () => [],
		},
		/* Muestra los controles de edición. */
		can_edit: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Texto del código que se está escribiendo. */
			new_code: '',
		}
	},
	methods: {
		/* Emite el código escrito y limpia el campo. */
		submit_code() {
			const code = this.new_code.trim()
			if (!code) {
				return
			}
			this.$emit('add', code)
			this.new_code = ''
		},
	},
}
</script>
