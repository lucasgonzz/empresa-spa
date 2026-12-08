<template>
	<div class="fp-formulas">

		<div class="fp-formulas__encabezado">
			<p class="fp-formulas__ayuda">
				Una fórmula dice qué insumos lleva un producto y cuánto de cada uno, en gramos, mililitros o
				la unidad que prefieras: el sistema lo convierte a la unidad en la que comprás. El costo sale
				del costo de compra de los insumos, no del precio de venta. Si prendés «Actualizar el costo del
				producto cuando cambie un insumo», el costo se actualiza solo cuando cambia un insumo (compra,
				Excel, ficha o dólar); si no, abrí la fórmula y usá «Usar como costo del artículo».
			</p>
			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="formulas-nueva"
			@click="nueva_formula">
				Nueva fórmula
			</b-button>
		</div>

		<p
		v-if="cargado && !formulas.length"
		class="fp-formulas__vacio"
		data-testid="formulas-vacio">
			Todavía no cargaste ninguna fórmula. Con «Nueva fórmula» elegís el producto y sus insumos.
		</p>

		<div
		v-else-if="formulas.length"
		class="fp-formulas__tabla-contenedor">
			<table
			class="fp-formulas__tabla"
			data-testid="formulas-tabla">
				<thead>
					<tr>
						<th>Producto</th>
						<th class="fp-formulas__numero">Rinde por tanda</th>
						<th class="fp-formulas__numero">Merma</th>
						<th class="fp-formulas__numero">Costo por unidad</th>
						<th class="fp-formulas__numero">Precio</th>
						<th class="fp-formulas__numero">Margen</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="formula in formulas"
					:key="formula.id"
					class="fp-formulas__fila"
					data-testid="formulas-fila"
					@click="editar_formula(formula)">
						<td>{{ formula.article_name }}</td>
						<td class="fp-formulas__numero">{{ cantidad(formula.yield_amount) }}</td>
						<td class="fp-formulas__numero">{{ porcentaje(formula.waste_percentage) }}</td>
						<td class="fp-formulas__numero">{{ costo_de(formula) }}</td>
						<td class="fp-formulas__numero">{{ precio_de(formula) }}</td>
						<td
						class="fp-formulas__numero"
						:class="{ 'fp-formulas__margen--bajo': margen_bajo(formula) }"
						:title="aviso_de(formula)">{{ margen_de(formula) }}</td>
					</tr>
				</tbody>
			</table>
		</div>

		<formula-form
		:formula_id="formula_elegida"
		@guardada="al_guardar"></formula-form>

	</div>
</template>
<script>
import FormulaForm from '@/components/formulas-produccion/formulas/FormulaForm'
import { aviso_de_margen, formatear_numero, formatear_plata, texto_de_margen } from '@/utils/formulas_produccion'

/*
	Listado de fórmulas. Tocar una fila abre el formulario para modificarla; "Nueva fórmula" abre el
	mismo formulario vacío. El costo por unidad que se muestra lo calcula la API cuando lo manda; si
	no viene, se ve un guion y el detalle de la fórmula lo calcula al abrirla.
*/
export default {
	components: {
		/* Import directo: el b-modal tiene que existir al primer clic en "Nueva fórmula". */
		FormulaForm,
	},
	data() {
		return {
			/* Id de la fórmula que está abierta en el formulario (null: fórmula nueva). */
			formula_elegida: null,
		}
	},
	computed: {
		/**
		 * @returns {Array} Fórmulas del store.
		 */
		formulas() {
			return this.$store.state.formulas_produccion.formulas
		},
		/**
		 * @returns {Boolean} Si el listado ya se pidió (para no mostrar "no hay fórmulas" antes de tiempo).
		 */
		cargado() {
			return this.$store.state.formulas_produccion.cargado_formulas
		},
	},
	created() {
		this.recargar()
	},
	methods: {
		/**
		 * Pide el listado de fórmulas.
		 *
		 * @returns {void}
		 */
		recargar() {
			this.$store.dispatch('formulas_produccion/cargar_formulas').catch(function() {})
		},
		/**
		 * @param {Object} formula Fórmula del listado.
		 * @returns {String} Precio final del producto en pesos (vacío si no tiene).
		 */
		precio_de(formula) {
			return formula.margin && formula.margin.sale_price !== null ? formatear_plata(formula.margin.sale_price) : '—'
		},
		/**
		 * @param {Object} formula Fórmula del listado.
		 * @returns {String} Margen contra el precio ("33,52 %") o "Sin precio de venta".
		 */
		margen_de(formula) {
			return texto_de_margen(formula.margin)
		},
		/**
		 * @param {Object} formula Fórmula del listado.
		 * @returns {Boolean} Si el margen está por debajo del mínimo (se marca en ámbar).
		 */
		margen_bajo(formula) {
			return !!(formula.margin && formula.margin.below_min_margin)
		},
		/**
		 * @param {Object} formula Fórmula del listado.
		 * @returns {String} Texto del aviso de margen bajo (vacío si no hay).
		 */
		aviso_de(formula) {
			return aviso_de_margen(formula.margin, formula.min_margin_percentage)
		},
		/**
		 * Abre el formulario vacío.
		 *
		 * 🔴 El show() va en un $nextTick: el formulario tiene que haber recibido ya el id por la
		 * prop (misma trampa documentada en lotes/Index.vue::abrir_detalle).
		 *
		 * @returns {void}
		 */
		nueva_formula() {
			let self = this
			this.formula_elegida = null
			this.$nextTick(function() {
				self.$bvModal.show('formula-form')
			})
		},
		/**
		 * Abre el formulario con una fórmula existente.
		 *
		 * @param {Object} formula Fila elegida.
		 * @returns {void}
		 */
		editar_formula(formula) {
			let self = this
			this.formula_elegida = formula.id
			this.$nextTick(function() {
				self.$bvModal.show('formula-form')
			})
		},
		/**
		 * Se guardó una fórmula: se refresca el listado.
		 *
		 * @returns {void}
		 */
		al_guardar() {
			this.recargar()
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		cantidad(valor) {
			return formatear_numero(valor, 0, 4)
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String} Porcentaje con coma decimal.
		 */
		porcentaje(valor) {
			return formatear_numero(valor, 0, 2) + ' %'
		},
		/**
		 * @param {Object} formula Fila del listado.
		 * @returns {String} Costo por unidad en pesos, o un guion si la API no lo mandó.
		 */
		costo_de(formula) {
			return formula.unit_cost === null ? '—' : formatear_plata(formula.unit_cost)
		},
	},
}
</script>
<style lang="sass">
.fp-formulas
	&__encabezado
		display: flex
		flex-wrap: wrap
		align-items: flex-start
		justify-content: space-between
		gap: 12px
		margin-bottom: 14px

	&__ayuda
		flex: 1 1 360px
		min-width: 0
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__vacio
		color: var(--color-text-secondary)

	/* El scroll lateral es de la tabla, no de la página. */
	&__tabla-contenedor
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 10px 12px
			border-top: 1px solid var(--color-border-secondary)
			white-space: nowrap
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem

	&__fila
		cursor: pointer
		&:hover
			background: var(--bg-section)

	&__margen--bajo
		color: var(--color-warning-text, #b45309)
		font-weight: 600

	&__numero
		text-align: right
</style>
