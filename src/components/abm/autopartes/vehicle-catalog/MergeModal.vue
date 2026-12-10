<template>
	<b-modal :visible="Boolean(source)" title="Unificar" ok-title="Unificar" cancel-title="Cancelar"
		:ok-disabled="!target_id" @ok="$emit('confirm', target_id)" @hidden="close">
		<div v-if="source">
			<p>
				Todo lo que usa <strong>{{ source.name }}</strong> pasa al destino que elijas y
				<strong>{{ source.name }}</strong> deja de existir. No se puede deshacer.
			</p>
			<p v-if="!targets.length" class="text-muted">No hay otro del mismo nivel para unificar.</p>
			<b-form-group v-else label="Unificar en" label-for="vehicle-catalog-merge-target">
				<b-form-select id="vehicle-catalog-merge-target" v-model="target_id" :options="options"></b-form-select>
			</b-form-group>
		</div>
	</b-modal>
</template>
<script>
/**
 * Modal para elegir el destino de «Unificar en…». Es de presentación: emite `confirm` (id del destino)
 * y `cancel`.
 */
export default {
	props: {
		/* Elemento origen {level, id, name}; null mantiene el modal cerrado. */
		source: {
			type: Object,
			default: null,
		},
		/* Destinos posibles: [{id, name}]. */
		targets: {
			type: Array,
			default: () => [],
		},
	},
	data() {
		return {
			/* Destino elegido. */
			target_id: null,
		}
	},
	computed: {
		/* Opciones del select, con una inicial vacía. */
		options() {
			const list = [{ value: null, text: 'Elegí un destino' }]
			this.targets.forEach(target => list.push({ value: target.id, text: target.name }))
			return list
		},
	},
	watch: {
		/* Cada vez que se abre arranca sin destino elegido. */
		source() {
			this.target_id = null
		},
	},
	methods: {
		/* Cierra sin unificar (Cancelar, Esc o clic afuera). */
		close() {
			this.$emit('cancel')
		},
	},
}
</script>
