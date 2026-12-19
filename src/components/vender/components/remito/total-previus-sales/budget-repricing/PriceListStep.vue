<template>
	<div>
		<!-- Qué hace la acción, en palabras del vendedor. -->
		<p>
			Los artículos ya cargados toman el precio vigente de la lista que elijas, igual que si los agregaras ahora.
			Cantidades, variantes y descuentos se mantienen.
			Nada se guarda hasta que toques «{{ save_label }}».
			<template v-if="strict">
				Si algún artículo no tiene precio en la lista elegida, no se aplica ningún cambio.
			</template>
		</p>

		<!-- Lista elegida: bloqueada con el mismo permiso que el selector principal de VENDER. -->
		<b-form-group label="Lista de precios">
			<b-form-select
			data-testid="recalcular-lista"
			:disabled="list_is_locked"
			:value="value"
			@change="on_change"
			:options="list_options"></b-form-select>
			<small
			v-if="list_is_locked"
			class="text-muted">
				No tenés permiso para cambiar la lista: sólo se refrescan los precios con la lista actual.
			</small>
		</b-form-group>
	</div>
</template>
<script>
/**
 * Primer paso del modal «Recalcular precios»: elegir la lista.
 *
 * Props:
 * - price_types: listas del negocio ({id, name}).
 * - value: id de la lista elegida (v-model).
 * - save_label: rótulo del botón que guarda lo editado («Guardar presupuesto» o «Actualizar venta»).
 * - strict: true en el modo venta, donde un artículo sin precio en la lista impide todo el cambio.
 * Eventos:
 * - input: id de la lista elegida.
 */
export default {
	props: {
		// Listas de precios del negocio.
		price_types: {
			type: Array,
			default: () => [],
		},
		// Id de la lista elegida.
		value: {
			default: null,
		},
		// Rótulo del botón que guarda lo editado, para decir cuándo se guarda de verdad.
		save_label: {
			type: String,
			default: 'Guardar presupuesto',
		},
		// Modo venta: avisa que sin precio en la lista no se aplica nada.
		strict: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		/**
		 * Opciones del select en el formato de b-form-select.
		 *
		 * @returns {Array<{value: number, text: string}>}
		 */
		list_options() {
			let options = []

			this.price_types.forEach(price_type => {
				options.push({ value: price_type.id, text: price_type.name })
			})

			return options
		},
		/**
		 * Mismo permiso que deshabilita el selector principal de lista: un no administrador con la
		 * restricción sólo puede refrescar con la lista actual.
		 *
		 * @returns {boolean}
		 */
		list_is_locked() {
			return !this.is_admin && this.can('vender.prohibir_camibar_lista_de_precios')
		},
	},
	methods: {
		/**
		 * Avisa al orquestador la lista elegida.
		 *
		 * @param {number} price_type_id Id de la lista.
		 * @returns {void}
		 */
		on_change(price_type_id) {
			this.$emit('input', price_type_id)
		},
	},
}
</script>
