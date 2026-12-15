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
								@input="guardar_opcion(grupo.servicios, $event)">
								Aplicar {{ grupo.titulo.toLowerCase() }} en los servicios
							</vender-toggle>
						</div>
						<div class="vender-rate-panel__section vender-rate-panel__section--footer">
							<span class="vender-rate-panel__section-label">Precios de artículos</span>
							<vender-toggle
								:input_id="'cliente-'+grupo.precios"
								:disabled="disabled"
								:value="opcion_activa(grupo.precios)"
								@input="guardar_opcion(grupo.precios, $event)">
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
	/**
	 * Estado local que SE DIBUJA. El formulario genérico de clientes (common-vue/components/model/Index.vue,
	 * computed `model()`) entrega una copia plana `{ ...model }` que Vue 2 no observa: escribir en ella con
	 * `$set` no avisa a nadie, así que dibujar desde `model` dejaba a los interruptores con la lista del
	 * primer dibujo y cada clic partía de ella (se perdían los marcados anteriores). Por eso lo dibujado
	 * vive acá, en datos propios reactivos, y el modelo sólo se escribe para que el formulario lo guarde
	 * (mismo patrón que CreateBuyer.vue y FieldCheckboxToggle.vue).
	 *
	 * @returns {{seleccion: Object, opciones: Object}} Ids marcados por relación y las cuatro opciones.
	 */
	data() {
		return this.leer_estado_del_modelo()
	},
	watch: {
		/**
		 * Cuando el formulario pasa a otro cliente o al modelo devuelto por el guardado (cambia la identidad
		 * del prop), el editor se reinicia desde ese modelo. Sin `deep`: las escrituras propias del editor
		 * no deben reiniciarlo.
		 *
		 * @returns {void}
		 */
		model() {
			let estado = this.leer_estado_del_modelo()
			this.seleccion = estado.seleccion
			this.opciones = estado.opciones
		},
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
		/**
		 * Lee del modelo recibido lo que el editor dibuja.
		 *
		 * @returns {{seleccion: Object, opciones: Object}} `seleccion`: ids marcados de descuentos y
		 *   recargos; `opciones`: las cuatro preferencias (servicios y precios de artículos) en 0/1/boolean.
		 */
		leer_estado_del_modelo() {
			// Ids marcados por relación, con el tipo que usan los catálogos.
			let seleccion = { discounts: [], surchages: [] }
			Object.keys(seleccion).forEach(relacion => {
				(this.model[relacion] || []).forEach(ajuste => {
					seleccion[relacion].push(ajuste.id)
				})
			})
			// Preferencias tal cual las trae el modelo (se convierten a booleano al dibujar).
			let opciones = {}
			;['discounts_in_services', 'surchages_in_services', 'discounts_in_article_prices', 'surchages_in_article_prices'].forEach(campo => {
				opciones[campo] = this.model[campo]
			})
			return { seleccion, opciones }
		},
		/**
		 * Convierte el valor guardado de una preferencia a booleano para el interruptor compartido.
		 *
		 * @param {string} campo Nombre del campo (ej. `discounts_in_services`).
		 * @returns {boolean}
		 */
		opcion_activa(campo) {
			return Number(this.opciones[campo]) === 1
		},
		/**
		 * Ids marcados de una relación, tomados del estado local reactivo (no del modelo).
		 *
		 * @param {string} relacion `discounts` o `surchages`.
		 * @returns {Array<number>}
		 */
		ids_seleccionados(relacion) {
			return this.seleccion[relacion]
		},
		/**
		 * Guarda la selección de un panel: actualiza lo dibujado y escribe en el modelo la relación con el
		 * formato que espera el formulario y la API (arreglo de objetos con `id`).
		 *
		 * @param {Object} grupo Panel (trae `relacion` y los `ajustes` del catálogo).
		 * @param {Array<number>} ids Ids marcados, emitidos por el interruptor.
		 * @returns {void}
		 */
		guardar_seleccion(grupo, ids) {
			// Copia: el interruptor emite su propio arreglo y no debe quedar compartido.
			this.$set(this.seleccion, grupo.relacion, ids.slice())
			// Catálogo vigente + relación actual (conserva ajustes ya vinculados que salieron del catálogo).
			const registros = [...grupo.ajustes, ...(this.model[grupo.relacion] || [])]
			let elegidos = []
			ids.forEach(id => {
				const registro = registros.find(ajuste => ajuste.id === id)
				// Un id que no está en ningún lado se descarta en vez de mandar `undefined`.
				if (registro) {
					elegidos.push(registro)
				}
			})
			this.$set(this.model, grupo.relacion, elegidos)
		},
		/**
		 * Guarda una preferencia binaria (servicios o precios de artículos): actualiza lo dibujado y el modelo.
		 *
		 * @param {string} campo Nombre del campo del modelo.
		 * @param {boolean} valor Valor emitido por el interruptor.
		 * @returns {void}
		 */
		guardar_opcion(campo, valor) {
			this.$set(this.opciones, campo, valor)
			this.$set(this.model, campo, valor)
		},
	},
}
</script>

<style lang="sass">
@import '@/components/vender/sass/_vender-client-block'
</style>
