<template>
	<div
	v-if="is_available"
	class="mt-1">
		<!-- Acción explícita: sólo aparece al editar un presupuesto sin confirmar. -->
		<b-button
		data-testid="btn-recalcular-precios-presupuesto"
		variant="outline-primary"
		size="sm"
		@click="open_modal">
			<i class="bi bi-arrow-repeat"></i>
			Recalcular precios
		</b-button>

		<b-modal
		:id="modal_id"
		size="lg"
		scrollable
		title="Recalcular precios del presupuesto"
		@hidden="on_modal_hidden">
			<!-- Paso 1: elegir la lista. Paso 2 (con resultado): la tabla antes/ahora. -->
			<price-list-step
			v-if="!repricing_summary"
			v-model="selected_price_type_id"
			:price_types="price_types"></price-list-step>

			<repricing-result
			v-else
			:summary="repricing_summary"></repricing-result>

			<template #modal-footer>
				<template v-if="!repricing_summary">
					<b-button
					variant="secondary"
					@click="close_modal">
						Cancelar
					</b-button>
					<b-button
					variant="primary"
					:disabled="!selected_price_type_id"
					@click="apply">
						Recalcular
					</b-button>
				</template>
				<template v-else>
					<b-button
					variant="outline-secondary"
					@click="undo">
						Deshacer
					</b-button>
					<b-button
					variant="primary"
					@click="close_modal">
						Listo
					</b-button>
				</template>
			</template>
		</b-modal>
	</div>
</template>
<script>
import budget_repricing from '@/mixins/vender/budget_repricing'
import { repricing_available } from '@/utils/budget_repricing'
import PriceListStep from '@/components/vender/components/remito/total-previus-sales/budget-repricing/PriceListStep'
import RepricingResult from '@/components/vender/components/remito/total-previus-sales/budget-repricing/RepricingResult'
/**
 * Orquestador de «Recalcular precios» (misión soporte-t205-m62): botón + modal de dos pasos.
 * Sólo layout y registro de los sub-componentes; la lógica está en mixins/vender/budget_repricing.js y
 * utils/budget_repricing.js.
 */
export default {
	mixins: [budget_repricing],
	components: {
		PriceListStep,
		RepricingResult,
	},
	data() {
		return {
			// Id de la lista elegida en el modal.
			selected_price_type_id: null,
		}
	},
	computed: {
		/**
		 * Presupuesto abierto en VENDER (null si es una venta nueva).
		 *
		 * @returns {Object|null}
		 */
		budget() {
			return this.$store.state.vender.budget
		},
		/**
		 * true mientras se edita una venta ya guardada (no un presupuesto).
		 *
		 * @returns {boolean}
		 */
		editando_venta_previa() {
			return this.$store.getters['vender/previus_sales/editando_venta_previa']
		},
		/**
		 * La acción existe sólo editando un presupuesto sin confirmar (misma regla que «Actualizar en VENDER»).
		 *
		 * @returns {boolean}
		 */
		is_available() {
			return repricing_available({
				budget: this.budget,
				editando_venta_previa: this.editando_venta_previa,
			})
		},
		/**
		 * Id único del modal por instancia.
		 *
		 * @returns {string}
		 */
		modal_id() {
			return 'budget-repricing-modal-' + this._uid
		},
		/**
		 * Listas de precios del negocio.
		 *
		 * @returns {Array}
		 */
		price_types() {
			return this.$store.state.price_type.models
		},
	},
	methods: {
		/**
		 * Descarta el resultado a la vista y la foto para deshacer (la foto vence cuando el resultado deja de verse).
		 *
		 * @returns {void}
		 */
		discard_repricing_result() {
			this.repricing_summary = null
			this.repricing_snapshot = null
		},
		/**
		 * Evento hidden del modal: se cerró por cualquier camino («Listo», X, Esc, click afuera, «Cancelar»).
		 * Sin resultado ni foto (cierre desde el paso de la lista) no cambia nada.
		 *
		 * @returns {void}
		 */
		on_modal_hidden() {
			this.discard_repricing_result()
		},
		/**
		 * Abre el modal siempre en el paso de elegir la lista, con la lista actual de VENDER preseleccionada.
		 *
		 * @returns {void}
		 */
		open_modal() {
			let current = this.$store.state.vender.price_type

			// Nunca se reabre sobre un resultado viejo: «Deshacer» pisaría lo editado después.
			this.discard_repricing_result()
			this.selected_price_type_id = current ? current.id : null
			this.$bvModal.show(this.modal_id)
		},
		/**
		 * Cierra el modal sin deshacer nada.
		 *
		 * @returns {void}
		 */
		close_modal() {
			this.$bvModal.hide(this.modal_id)
		},
		/**
		 * Ejecuta la acción con la lista elegida.
		 *
		 * @returns {void}
		 */
		apply() {
			let selected_id = this.selected_price_type_id
			let price_type = this.price_types.find(model => model.id == selected_id)

			if (!price_type) {
				return
			}

			this.reprice_budget(price_type)
		},
		/**
		 * Deshace la acción y vuelve al paso de elegir la lista.
		 *
		 * @returns {void}
		 */
		undo() {
			this.undo_budget_repricing()
		},
	},
}
</script>
