<template>
	<b-modal
	id="formula-form"
	size="xl"
	scrollable
	:title="titulo"
	@show="al_abrir">

		<div class="fp-form">

			<!-- Producto: se elige al crear; una fórmula existente no cambia de producto. -->
			<b-form-group
			class="fp-form__producto"
			label="Producto que se fabrica">
				<div
				v-if="formula_guardada_id"
				class="fp-form__producto-fijo"
				data-testid="formula-producto-fijo">
					{{ formulario.article_name }}
				</div>
				<search-component
				v-else
				id="formula-producto"
				model_name="article"
				:model="modelo_de_producto"
				:prop="{key: 'article_id', text: 'Producto', search_from_api: true}"
				placeholder="Buscar el producto"
				search_from_api
				:save_if_not_exist="false"
				@setSelected="al_elegir_producto"
				@clearSelected="al_quitar_producto"></search-component>
			</b-form-group>

			<div class="fp-form__datos">
				<b-form-group
				class="fp-form__campo"
				label="Rinde por tanda"
				description="Cuántas unidades del producto salen de una tanda de esta fórmula.">
					<b-form-input
					type="number"
					min="0"
					step="any"
					v-model="formulario.yield_amount"
					data-testid="formula-rinde"
					@change="pedir_costo"></b-form-input>
				</b-form-group>

				<b-form-group
				class="fp-form__campo"
				label="Merma (%)"
				description="Lo que se pierde en el proceso: baja las unidades que rinde la tanda.">
					<b-form-input
					type="number"
					min="0"
					max="99.99"
					step="any"
					v-model="formulario.waste_percentage"
					data-testid="formula-merma"
					@change="pedir_costo"></b-form-input>
				</b-form-group>

				<b-form-group
				class="fp-form__campo"
				label="Costos fijos (%)"
				description="Se suma sobre el costo de los insumos (energía, mano de obra, envases).">
					<b-form-input
					type="number"
					min="0"
					step="any"
					v-model="formulario.fixed_cost_percentage"
					data-testid="formula-costos-fijos"
					@change="pedir_costo"></b-form-input>
				</b-form-group>
			</div>

			<!-- Costo automático y margen contra el precio de venta (producción desde pedidos). -->
			<div class="fp-form__datos">
				<b-form-group
				class="fp-form__campo fp-form__campo--ancho"
				description="Cuando cambia el costo de un insumo (por una compra, una importación o la ficha), el costo del producto se recalcula solo.">
					<b-form-checkbox
					v-model="formulario.cost_follows_formula"
					switch
					data-testid="formula-costo-automatico">
						Actualizar el costo del producto cuando cambie un insumo
					</b-form-checkbox>
				</b-form-group>

				<b-form-group
				class="fp-form__campo"
				label="Margen mínimo (%)"
				description="Avisa si el margen contra el precio de venta queda por debajo.">
					<b-form-input
					type="number"
					min="0"
					max="99.99"
					step="any"
					v-model="formulario.min_margin_percentage"
					data-testid="formula-margen-minimo"></b-form-input>
				</b-form-group>

				<div
				v-if="margen"
				class="fp-form__campo fp-form__margen"
				data-testid="formula-margen">
					<span>Margen contra el precio</span>
					<strong :class="{ 'fp-form__margen--bajo': !!margen.below_min_margin }">{{ texto_del_margen }}</strong>
					<small v-if="aviso_del_margen">{{ aviso_del_margen }}</small>
				</div>
			</div>

			<h6 class="fp-form__subtitulo">Insumos de una tanda</h6>

			<insumos-de-la-formula
			v-model="formulario.inputs"
			:lineas_de_costo="lineas_de_costo"
			@cambio="pedir_costo"></insumos-de-la-formula>

			<!-- Totales alineados a la derecha. -->
			<div
			class="fp-form__totales"
			data-testid="formula-totales">
				<div class="fp-form__total">
					<span>Insumos</span>
					<strong>{{ plata(costo ? costo.materials_cost : null) }}</strong>
				</div>
				<div class="fp-form__total">
					<span>Con costos fijos</span>
					<strong>{{ plata(costo ? costo.cost_with_fixed : null) }}</strong>
				</div>
				<div class="fp-form__total fp-form__total--principal">
					<span>Costo por unidad</span>
					<strong data-testid="formula-costo-unitario">{{ plata(costo ? costo.unit_cost : null) }}</strong>
				</div>
			</div>

			<p
			v-if="formula_guardada_id"
			class="fp-form__nota">
				Este costo sale del costo de compra de cada insumo. Si no prendiste la actualización automática,
				usá «Usar como costo del artículo» cuando quieras llevarlo al producto.
			</p>

			<b-alert
			v-if="error"
			show
			variant="danger"
			class="m-t-10 m-b-0"
			data-testid="formula-error">
				{{ error }}
			</b-alert>

		</div>

		<template #modal-footer>
			<b-button
			variant="outline-secondary"
			@click="$bvModal.hide('formula-form')">
				Cerrar
			</b-button>
			<b-button
			v-if="formula_guardada_id"
			variant="outline-primary"
			data-testid="formula-usar-costo"
			:disabled="trabajando"
			@click="usar_costo">
				Usar como costo del artículo
			</b-button>
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="formula-guardar"
			:disabled="trabajando"
			@click="guardar">
				Guardar fórmula
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import SearchComponent from '@/common-vue/components/search/Index'
import {
	armar_payload_formula,
	aviso_de_margen,
	texto_de_margen,
	problemas_de_la_formula,
	formatear_plata,
	mensaje_de_error,
} from '@/utils/formulas_produccion'

/*
	Formulario de una fórmula (modal): producto, rinde, merma, costos fijos y la tabla de insumos.
	El costo se calcula en la API (`POST api/formulas/preview-cost`) cada vez que cambia algo, sin
	guardar nada; "Guardar fórmula" crea o modifica la receta; "Usar como costo del artículo" copia
	el costo por unidad al producto.

	Props:
	- formula_id: id de la fórmula a modificar (null: fórmula nueva).

	Eventos:
	- guardada: se guardó la fórmula (el listado se vuelve a pedir).
*/
export default {
	components: {
		/* Buscador de common-vue: sin registrarlo, el producto no se puede elegir. */
		SearchComponent,
		InsumosDeLaFormula: () => import('@/components/formulas-produccion/formulas/InsumosDeLaFormula'),
	},
	props: {
		formula_id: {
			default: null,
		},
	},
	data() {
		return {
			/* Lo que se edita: producto, parámetros y lista de insumos. */
			formulario: this.formulario_vacio(),
			/* Id de la fórmula ya guardada (null mientras es nueva). */
			formula_guardada_id: null,
			/* Costo teórico que devolvió la API: { lines, materials_cost, cost_with_fixed, unit_cost }. */
			costo: null,
			/* Margen contra el precio de venta que devolvió la API (null: fórmula nueva o sin cargar). */
			margen: null,
			/* Mensaje de error de la API o de las validaciones locales. */
			error: '',
			/* Hay un guardado o una actualización de costo en curso. */
			trabajando: false,
			/* Número del último cálculo de costo: una respuesta vieja que llega tarde se descarta. */
			secuencia_costo: 0,
			/* Modelo del buscador de producto (el search-component escribe `article_id` acá). */
			modelo_de_producto: { article_id: 0 },
			/* Temporizador que junta varios cambios seguidos en un solo cálculo de costo. */
			temporizador: null,
		}
	},
	computed: {
		/**
		 * @returns {String} Margen contra el precio de venta ("33,52 %" o "Sin precio de venta").
		 */
		texto_del_margen() {
			return texto_de_margen(this.margen)
		},
		/**
		 * @returns {String} Aviso si el margen quedó por debajo del mínimo de la fórmula (vacío si no).
		 */
		aviso_del_margen() {
			return aviso_de_margen(this.margen, this.formulario.min_margin_percentage)
		},
		/**
		 * @returns {String} Título del modal.
		 */
		titulo() {
			return this.formula_guardada_id ? 'Fórmula de ' + this.formulario.article_name : 'Nueva fórmula'
		},
		/**
		 * @returns {Array} Líneas de costo por insumo que mandó la API ([] si todavía no hay cálculo).
		 */
		lineas_de_costo() {
			return this.costo && Array.isArray(this.costo.lines) ? this.costo.lines : []
		},
	},
	beforeDestroy() {
		clearTimeout(this.temporizador)
	},
	methods: {
		/**
		 * Estado inicial de un formulario sin datos.
		 *
		 * @returns {Object}
		 */
		formulario_vacio() {
			return {
				article_id: null,
				article_name: '',
				yield_amount: 1,
				waste_percentage: 0,
				fixed_cost_percentage: 0,
				/* Fórmulas nuevas: el costo del producto sigue al de los insumos (las existentes lo prenden a mano). */
				cost_follows_formula: true,
				min_margin_percentage: '',
				inputs: [],
			}
		},
		/**
		 * Al abrirse el modal: vacía el formulario o carga la fórmula que se va a modificar.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let self = this
			this.error = ''
			this.costo = null
			this.margen = null
			this.secuencia_costo++
			clearTimeout(this.temporizador)
			this.modelo_de_producto = { article_id: 0 }
			if (!this.formula_id) {
				this.formula_guardada_id = null
				this.formulario = this.formulario_vacio()
				return
			}
			this.formula_guardada_id = this.formula_id
			this.$store.dispatch('formulas_produccion/cargar_formula', this.formula_id)
			.then(function(resultado) {
				self.formulario = {
					article_id: resultado.formula.article_id,
					article_name: resultado.formula.article_name,
					yield_amount: resultado.formula.yield_amount,
					waste_percentage: resultado.formula.waste_percentage,
					fixed_cost_percentage: resultado.formula.fixed_cost_percentage,
					cost_follows_formula: resultado.formula.cost_follows_formula,
					min_margin_percentage: resultado.formula.min_margin_percentage,
					inputs: resultado.formula.inputs,
				}
				self.margen = resultado.margin
				self.costo = resultado.cost
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Se eligió el producto en el buscador.
		 *
		 * @param {Object} resultado { model } que emite el search-component.
		 * @returns {void}
		 */
		al_elegir_producto(resultado) {
			if (!resultado || !resultado.model) {
				return
			}
			this.formulario.article_id = resultado.model.id
			this.formulario.article_name = resultado.model.name
			this.pedir_costo()
		},
		/**
		 * Se limpió el buscador de producto.
		 *
		 * @returns {void}
		 */
		al_quitar_producto() {
			this.formulario.article_id = null
			this.formulario.article_name = ''
		},
		/**
		 * Pide el costo a la API un instante después del último cambio. No pide nada si todavía
		 * falta el producto, algún insumo o alguna cantidad (no hay nada que calcular).
		 *
		 * @returns {void}
		 */
		pedir_costo() {
			let self = this
			clearTimeout(this.temporizador)
			this.temporizador = setTimeout(function() {
				self.calcular_costo()
			}, 400)
		},
		/**
		 * Calcula el costo teórico con lo que hay en el formulario (no guarda nada).
		 *
		 * @returns {void}
		 */
		calcular_costo() {
			let self = this
			if (problemas_de_la_formula(this.formulario).length) {
				this.costo = null
				return
			}
			this.secuencia_costo++
			let secuencia = this.secuencia_costo
			this.$store.dispatch('formulas_produccion/calcular_costo', armar_payload_formula(this.formulario))
			.then(function(costo) {
				if (secuencia != self.secuencia_costo) {
					return
				}
				self.error = ''
				self.costo = costo
			})
			.catch(function(err) {
				if (secuencia == self.secuencia_costo) {
					self.costo = null
					self.error = mensaje_de_error(err)
				}
			})
		},
		/**
		 * Guarda la fórmula (crea o modifica) y deja el costo definitivo que calculó la API.
		 *
		 * @returns {void}
		 */
		guardar() {
			let self = this
			let problemas = problemas_de_la_formula(this.formulario)
			if (problemas.length) {
				this.error = problemas[0]
				return
			}
			this.error = ''
			this.trabajando = true
			this.$store.dispatch('formulas_produccion/guardar_formula', {
				id: this.formula_guardada_id,
				cuerpo: armar_payload_formula(this.formulario),
			})
			.then(function(formula) {
				self.trabajando = false
				self.formula_guardada_id = formula.id
				self.$toast.success('Fórmula guardada')
				self.$emit('guardada', formula)
				self.$bvModal.hide('formula-form')
			})
			.catch(function(err) {
				self.trabajando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Lleva el costo por unidad de la fórmula al costo del artículo producido.
		 *
		 * @returns {void}
		 */
		usar_costo() {
			let self = this
			this.error = ''
			this.trabajando = true
			this.$store.dispatch('formulas_produccion/usar_costo', this.formula_guardada_id)
			.then(function() {
				self.trabajando = false
				self.$toast.success('El costo de ' + self.formulario.article_name + ' quedó en ' + self.plata(self.costo ? self.costo.unit_cost : null))
			})
			.catch(function(err) {
				self.trabajando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * @param {Number|String|null} valor
		 * @returns {String} Importe en pesos, o un guion si todavía no hay cálculo.
		 */
		plata(valor) {
			let texto = formatear_plata(valor)
			return texto === '' ? '—' : texto
		},
	},
}
</script>
<style lang="sass">
#formula-form
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.fp-form
	&__producto-fijo
		font-weight: 600
		color: var(--color-text-primary)

	&__datos
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__campo
		flex: 1 1 200px
		min-width: 0
		&--ancho
			flex: 2 1 320px

	&__margen
		display: flex
		flex-direction: column
		color: var(--color-text-secondary)
		&--bajo
			color: var(--color-warning-text, #b45309)

	&__subtitulo
		margin: 8px 0
		color: var(--color-text-primary)

	&__totales
		display: flex
		flex-direction: column
		align-items: flex-end
		gap: 4px
		margin-top: 14px

	&__total
		display: flex
		justify-content: space-between
		gap: 24px
		min-width: 260px
		color: var(--color-text-secondary)
		&--principal
			padding-top: 6px
			border-top: 1px solid var(--color-border-secondary)
			color: var(--color-text-primary)
			font-size: 1.1rem

	&__nota
		margin: 12px 0 0
		color: var(--color-text-secondary)
		font-size: 0.85rem
</style>
