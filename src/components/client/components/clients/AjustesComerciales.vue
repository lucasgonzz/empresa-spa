<template>
	<b-form-row>
		<b-col
			v-for="grupo in grupos"
			:key="grupo.relacion"
			md="6"
			class="mb-3">
			<div class="vender-rate-panel" :class="grupo.clase">
				<div class="vender-rate-panel__box">
					<div class="vender-rate-panel__header">
						<span class="vender-rate-panel__title">{{ grupo.titulo }}</span>
					</div>
					<div class="vender-rate-panel__body">
						<div class="vender-rate-panel__section">
							<div class="vender-client-block__checkbox-list" v-if="grupo.ajustes.length">
								<toggle-de-ajuste-de-venta
									v-for="ajuste in grupo.ajustes"
									:key="ajuste.id"
									:ajuste="ajuste"
									:tipo="grupo.tipo"
									:input_id="'cliente-'+grupo.tipo+'-'+ajuste.id"
									:id_prefix="'cliente-'+grupo.tipo+'-detalle-'"
									:disabled="disabled"
									:value="ids_seleccionados(grupo.relacion)"
									@input="guardar_seleccion(grupo, $event)"></toggle-de-ajuste-de-venta>
							</div>
							<p v-else class="vender-rate-panel__section-hint mb-0">No hay {{ grupo.titulo.toLowerCase() }} disponibles.</p>
						</div>
						<div class="vender-rate-panel__section">
							<span class="vender-rate-panel__section-label">Servicios</span>
							<vender-toggle
								:input_id="'cliente-'+grupo.servicios"
								:disabled="disabled"
								:value="opcion_activa(grupo.servicios)"
								@input="$set(model, grupo.servicios, $event)">
								Aplicar {{ grupo.titulo.toLowerCase() }} en los servicios
							</vender-toggle>
						</div>
						<div class="vender-rate-panel__section vender-rate-panel__section--footer">
							<span class="vender-rate-panel__section-label">Precios de artículos</span>
							<vender-toggle
								:input_id="'cliente-'+grupo.precios"
								:disabled="disabled"
								:value="opcion_activa(grupo.precios)"
								@input="$set(model, grupo.precios, $event)">
								Aplicar {{ grupo.titulo.toLowerCase() }} directamente a los precios de los artículos en Vender
							</vender-toggle>
						</div>
					</div>
				</div>
			</div>
		</b-col>
	</b-form-row>
</template>

<script>
import VenderToggle from '@/components/vender/components/VenderToggle'
import ToggleDeAjusteDeVenta from '@/components/vender/components/stage-3/ToggleDeAjusteDeVenta'

export default {
	name: 'AjustesComerciales',
	components: { VenderToggle, ToggleDeAjusteDeVenta },
	props: {
		/* Modelo editable de la ficha de cliente. */
		model: { type: Object, required: true },
		disabled: { type: Boolean, default: false },
	},
	computed: {
		/** Datos de cada panel, con los mismos porcentajes válidos que usa Vender. */
		grupos() {
			return [
				{
					titulo: 'Descuentos',
					tipo: 'descuento',
					clase: 'vender-rate-panel--discount',
					relacion: 'discounts',
					servicios: 'discounts_in_services',
					precios: 'discounts_in_article_prices',
					ajustes: this.$store.state.discount.models.filter(ajuste =>
						!ajuste.deleted_at && Number(ajuste.percentage) > 0 && Number(ajuste.percentage) <= 100
					),
				},
				{
					titulo: 'Recargos',
					tipo: 'recargo',
					clase: 'vender-rate-panel--surcharge',
					relacion: 'surchages',
					servicios: 'surchages_in_services',
					precios: 'surchages_in_article_prices',
					ajustes: this.$store.state.surchage.models.filter(ajuste =>
						!ajuste.deleted_at && Number(ajuste.percentage) > 0
					),
				},
			]
		},
	},
	methods: {
		/** Convierte el valor de API a booleano para el interruptor compartido. */
		opcion_activa(campo) {
			return Number(this.model[campo]) === 1
		},
		/** Lee los ids con el tipo que usan los catálogos para marcar los interruptores. */
		ids_seleccionados(relacion) {
			return (this.model[relacion] || []).map(ajuste => ajuste.id)
		},
		/** Conserva el formato de relación usado por el formulario de clientes. */
		guardar_seleccion(grupo, ids) {
			const registros = [...grupo.ajustes, ...(this.model[grupo.relacion] || [])]
			const seleccion = ids.map(id => registros.find(ajuste => ajuste.id === id))
			this.$set(this.model, grupo.relacion, seleccion)
		},
	},
}
</script>

<style lang="sass">
@import '@/components/vender/sass/_vender-client-block'
</style>
