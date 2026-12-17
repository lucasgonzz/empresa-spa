<template>
	<div
	v-if="is_available"
	class="mt-1">
		<!-- Acción explícita: sólo aparece al editar un presupuesto sin confirmar o una venta de un pedido web. -->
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
		:title="is_sale_mode ? 'Recalcular precios de la venta' : 'Recalcular precios del presupuesto'"
		@hidden="on_modal_hidden">
			<!-- Paso 1: elegir la lista. Paso 2 (con resultado): la tabla antes/ahora. -->
			<price-list-step
			v-if="!repricing_summary"
			v-model="selected_price_type_id"
			:price_types="price_types"
			:save_label="is_sale_mode ? 'Actualizar venta' : 'Guardar presupuesto'"
			:strict="is_sale_mode"></price-list-step>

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
				<!-- Resultado bloqueado: no se aplicó nada, así que no hay nada que deshacer ni que dar por listo. -->
				<template v-else-if="repricing_summary.blocked">
					<b-button
					variant="outline-secondary"
					@click="discard_repricing_result">
						Volver
					</b-button>
					<b-button
					variant="primary"
					@click="close_modal">
						Cerrar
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
import { sale_repricing_available } from '@/utils/sale_repricing'
import se_puede_actualizar from '@/mixins/vender/previus_sale/se_puede_actualizar'
import PriceListStep from '@/components/vender/components/remito/total-previus-sales/budget-repricing/PriceListStep'
import RepricingResult from '@/components/vender/components/remito/total-previus-sales/budget-repricing/RepricingResult'
/**
 * Orquestador de «Recalcular precios» (misión soporte-t205-m62): botón + modal de dos pasos.
 * Sólo layout y registro de los sub-componentes; la lógica está en mixins/vender/budget_repricing.js y
 * utils/budget_repricing.js.
 *
 * Misión soporte-t205-m68: también aparece al «Actualizar venta» de una venta que viene de un pedido web
 * (modo venta, utils/sale_repricing.js). Ahí un renglón sin precio en la lista elegida bloquea el cambio.
 */
export default {
	mixins: [budget_repricing, se_puede_actualizar],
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
		 * Venta guardada que se está editando (null si no hay ninguna).
		 *
		 * @returns {Object|null}
		 */
		previus_sale() {
			return this.$store.state.vender.previus_sales.previus_sale
		},
		/**
		 * La venta admite edición: misma regla que la puerta de entrada a «Actualizar venta» (sin factura,
		 * cerrada, cobrada en caja ni repartida en varios métodos de pago, y con permiso para actualizar).
		 *
		 * @returns {boolean}
		 */
		sale_is_editable() {
			if (!this.previus_sale) {
				return false
			}

			try {
				return Boolean(this.se_puede_editar_venta(this.previus_sale))
			} catch (error) {
				// Una venta con datos incompletos no se considera editable: la acción no se ofrece.
				return false
			}
		},
		/**
		 * true si el usuario tiene prohibido cambiar la lista de precios (igual que el selector principal).
		 *
		 * @returns {boolean}
		 */
		list_locked() {
			return !this.is_admin && this.can('vender.prohibir_camibar_lista_de_precios')
		},
		/**
		 * Modo venta: se edita una venta de un pedido web que admite edición y el usuario puede cambiar la lista.
		 *
		 * @returns {boolean}
		 */
		is_sale_mode() {
			return sale_repricing_available({
				budget: this.budget,
				editando_venta_previa: this.editando_venta_previa,
				previus_sale: this.previus_sale,
				sale_is_editable: this.sale_is_editable,
				list_locked: this.list_locked,
			})
		},
		/**
		 * La acción existe editando un presupuesto sin confirmar (misma regla que «Actualizar en VENDER») o una
		 * venta de un pedido web que se puede editar.
		 *
		 * @returns {boolean}
		 */
		is_available() {
			return repricing_available({
				budget: this.budget,
				editando_venta_previa: this.editando_venta_previa,
			}) || this.is_sale_mode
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
		 * Ejecuta la acción con la lista elegida (en modo venta, validando el precio de cada renglón).
		 *
		 * @returns {void}
		 */
		apply() {
			let selected_id = this.selected_price_type_id
			let price_type = this.price_types.find(model => model.id == selected_id)

			if (!price_type) {
				return
			}

			this.reprice_budget(price_type, { sale_mode: this.is_sale_mode })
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
