<template>
	<div class="fp-analisis m-t-15">

		<h6 class="fp-analisis__titulo">Qué producir</h6>

		<div class="fp-analisis__contenedor">
			<table
			class="fp-analisis__tabla"
			data-testid="analisis-productos">
				<thead>
					<tr>
						<th>Producto</th>
						<th class="fp-analisis__numero">Pendiente</th>
						<th class="fp-analisis__numero">En stock</th>
						<th class="fp-analisis__numero">Ya planificado</th>
						<th class="fp-analisis__numero">A producir</th>
						<th class="fp-analisis__numero">Tandas</th>
						<th class="fp-analisis__numero">Costo por unidad</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="producto in analisis.productos"
					:key="'producto-' + producto.recipe_id"
					data-testid="analisis-producto">
						<td>{{ producto.article_name }}</td>
						<td class="fp-analisis__numero">{{ numero(producto.pending) }}</td>
						<td class="fp-analisis__numero">{{ numero(producto.stock_available) }}</td>
						<td class="fp-analisis__numero">{{ numero(producto.planned) }}</td>
						<td class="fp-analisis__numero">
							<b-form-input
							class="fp-analisis__editable"
							type="number"
							min="0"
							step="any"
							v-model="producto.a_producir"
							data-testid="analisis-a-producir"></b-form-input>
						</td>
						<td class="fp-analisis__numero">{{ numero(tandas_de(producto)) }}</td>
						<td class="fp-analisis__numero">{{ plata(producto.unit_cost) }}</td>
					</tr>
				</tbody>
			</table>
		</div>

		<!-- Productos que no se planifican: se informan para que la persona decida. -->
		<div
		v-for="producto in analisis.sin_formula"
		:key="'sin-formula-' + producto.article_id"
		class="fp-analisis__aviso"
		data-testid="analisis-sin-formula">
			{{ producto.name }}: pendiente {{ numero(producto.pending) }}, en stock {{ numero(producto.stock_available) }}. No tiene fórmula: no se planifica.
		</div>

		<div
		v-for="producto in analisis.con_variantes"
		:key="'variantes-' + producto.article_id"
		class="fp-analisis__aviso"
		data-testid="analisis-con-variantes">
			{{ producto.name }}: {{ producto.message }}
		</div>

		<template v-if="analisis.insumos.length">

			<h6 class="fp-analisis__titulo m-t-15">Insumos que se necesitan</h6>

			<div class="fp-analisis__contenedor">
				<table
				class="fp-analisis__tabla"
				data-testid="analisis-insumos">
					<thead>
						<tr>
							<th>Insumo</th>
							<th class="fp-analisis__numero">Se necesita</th>
							<th class="fp-analisis__numero">Hay</th>
							<th>Estado</th>
						</tr>
					</thead>
					<tbody>
						<tr
						v-for="insumo in analisis.insumos"
						:key="'insumo-' + insumo.article_id"
						data-testid="analisis-insumo">
							<td>{{ insumo.name }}</td>
							<td class="fp-analisis__numero">{{ cantidad(insumo.amount, insumo.stock_unit) }}</td>
							<td class="fp-analisis__numero">{{ cantidad(insumo.stock_available, insumo.stock_unit) }}</td>
							<td>
								<span
								v-if="insumo.alcanza"
								class="fp-analisis__alcanza">Alcanza</span>
								<span
								v-else
								class="fp-analisis__falta">Faltan {{ insumo.faltante_texto }}</span>
							</td>
						</tr>
					</tbody>
				</table>
			</div>

		</template>

		<b-alert
		v-for="(aviso, indice) in analisis.avisos"
		:key="'aviso-' + indice"
		show
		variant="warning"
		class="m-t-10 m-b-0"
		data-testid="analisis-aviso">
			{{ aviso }}
		</b-alert>

		<div class="fp-analisis__pie">
			<div class="fp-analisis__total">
				<span>Costo estimado</span>
				<strong data-testid="analisis-costo-estimado">{{ plata(analisis.estimated_cost) }}</strong>
			</div>

			<b-form-group
			class="fp-analisis__fecha"
			label="Fecha de producción">
				<b-form-input
				type="date"
				:value="production_date"
				data-testid="analisis-fecha"
				@input="$emit('update:production_date', $event)"></b-form-input>
			</b-form-group>

			<b-button
			variant="primary"
			class="btn-modulo"
			data-testid="analisis-generar"
			:disabled="trabajando || !hay_algo_para_producir"
			@click="$emit('generar')">
				Crear órdenes planificadas
			</b-button>
		</div>

	</div>
</template>
<script>
import { formatear_cantidad, formatear_numero, formatear_plata, leer_numero } from '@/utils/formulas_produccion'

/*
	Resultado del análisis de producción de los pedidos elegidos: productos con lo pendiente, el stock,
	lo ya planificado y el "a producir" editable; productos sin fórmula o con variantes (solo se
	informan); insumos consolidados con el faltante en rojo; costo estimado y el botón que crea las
	órdenes planificadas.

	Props:
	- analisis: resultado de `normalizar_analisis` (los `a_producir` se editan acá).
	- production_date: fecha de producción ('.sync').
	- trabajando: hay un pedido en curso.

	Eventos:
	- generar: se pidió crear las órdenes planificadas.
	- update:production_date: cambió la fecha.
*/
export default {
	props: {
		analisis: {
			type: Object,
			required: true,
		},
		production_date: {
			type: String,
			default: '',
		},
		trabajando: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		/**
		 * @returns {Boolean} Si algún producto quedó con algo para producir.
		 */
		hay_algo_para_producir() {
			return this.analisis.productos.some(function(producto) {
				let cantidad = leer_numero(producto.a_producir)
				return !isNaN(cantidad) && cantidad > 0
			})
		},
	},
	methods: {
		/**
		 * Tandas que salen de la cantidad editada (la API trae las de lo calculado).
		 *
		 * @param {Object} producto Producto del análisis.
		 * @returns {Number}
		 */
		tandas_de(producto) {
			let cantidad = leer_numero(producto.a_producir)
			if (isNaN(cantidad) || !producto.to_produce) {
				return isNaN(cantidad) ? 0 : producto.batch_count
			}
			return producto.batch_count * cantidad / producto.to_produce
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Número con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * @param {Number} valor
		 * @param {String} unidad
		 * @returns {String} "48,20 l".
		 */
		cantidad(valor, unidad) {
			return formatear_cantidad(valor, unidad)
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe en pesos.
		 */
		plata(valor) {
			return formatear_plata(valor)
		},
	},
}
</script>
<style lang="sass">
.fp-analisis
	&__titulo
		margin: 0 0 8px
		color: var(--color-text-primary)

	/* El scroll lateral es de la tabla, no de la página (tablet y teléfono). */
	&__contenedor
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 8px 12px
			border-top: 1px solid var(--color-border-secondary)
			white-space: nowrap
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem

	&__numero
		text-align: right

	&__editable
		min-width: 90px
		text-align: right

	&__aviso
		margin-top: 8px
		padding: 8px 12px
		border-radius: 8px
		background: var(--bg-section)
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__alcanza
		color: var(--color-text-secondary)

	/* Rojo solo para faltantes. */
	&__falta
		color: var(--color-danger, #dc3545)
		font-weight: 600

	&__pie
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		justify-content: flex-end
		gap: 12px 24px
		margin-top: 14px

	&__total
		display: flex
		flex-direction: column
		color: var(--color-text-secondary)
		strong
			color: var(--color-text-primary)
			font-size: 1.1rem

	&__fecha
		margin-bottom: 0
</style>
