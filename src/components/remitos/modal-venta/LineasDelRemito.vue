<template>
	<!-- El scroll lateral en teléfono es de la tabla, no de la página. -->
	<div class="remito-lineas">
		<table
		class="remito-lineas__tabla"
		data-testid="remito-lineas">
			<thead>
				<tr>
					<th>Artículo</th>
					<template v-if="es_de_venta">
						<th class="remito-lineas__numero">Pedido</th>
						<th class="remito-lineas__numero">Remitido</th>
						<th class="remito-lineas__numero">Pendiente</th>
					</template>
					<th class="remito-lineas__numero">{{ es_de_venta ? 'Este remito' : 'Cantidad' }}</th>
					<th v-if="muestra_lotes">Lote</th>
					<th v-if="!es_de_venta"></th>
				</tr>
			</thead>
			<tbody>
				<tr
				v-for="linea in lineas"
				:key="linea.clave"
				:class="{ 'remito-lineas__fila--sin-pendiente': es_de_venta && linea.pending <= 0 }"
				data-testid="remito-linea">
					<td class="remito-lineas__nombre">{{ linea.name }}</td>
					<template v-if="es_de_venta">
						<td class="remito-lineas__numero">{{ numero(linea.ordered) }}</td>
						<td class="remito-lineas__numero">{{ numero(linea.delivered) }}</td>
						<td class="remito-lineas__numero">
							<strong>{{ numero(linea.pending) }}</strong>
						</td>
					</template>
					<td class="remito-lineas__numero">
						<b-form-input
						size="sm"
						type="number"
						min="0"
						step="any"
						class="remito-lineas__cantidad"
						:class="{ 'remito-lineas__cantidad--exceso': hay_exceso(linea) }"
						:value="linea.amount"
						:disabled="es_de_venta && linea.pending <= 0"
						data-testid="remito-cantidad"
						@input="$emit('cambiar-cantidad', { clave: linea.clave, amount: $event, confirmado: false })"
						@change="$emit('cambiar-cantidad', { clave: linea.clave, amount: $event, confirmado: true })"></b-form-input>
					</td>
					<td v-if="muestra_lotes">
						<selector-de-lotes
						v-if="linea.usa_lotes && cantidad(linea) > 0"
						:linea="linea"
						:address_id="address_id"
						@cambiar-lotes="$emit('cambiar-lotes', { clave: linea.clave, lots: $event })"
						@volver-a-la-propuesta="$emit('volver-a-la-propuesta', linea.clave)"></selector-de-lotes>
						<span
						v-else
						class="remito-lineas__sin-lotes">
							{{ linea.usa_lotes ? '' : 'No usa lotes' }}
						</span>
					</td>
					<td v-if="!es_de_venta">
						<b-button
						size="sm"
						variant="outline-danger"
						title="Sacar este artículo"
						data-testid="remito-quitar"
						@click="$emit('quitar', linea.clave)">
							Quitar
						</b-button>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
<script>
// El selector de lotes se importa directo: se usa dentro de este mismo componente, sin modal propio.
import SelectorDeLotes from '@/components/remitos/SelectorDeLotes'
import { cantidad_de_renglon } from '@/utils/remitos'
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Tabla de los renglones de un remito.

	- modo 'venta': artículo, pedido, remitido, pendiente y "este remito" (por defecto, el pendiente).
	- modo 'muestra': artículo y cantidad, con un botón para sacar el renglón.

	Si algún artículo usa lotes (y el comercio tiene la extensión de lotes) se suma la columna de lote
	con la propuesta del sistema (el que vence antes), editable por renglón.

	Props:
	- lineas: renglones (ver `normalizar_renglones_de_venta` en utils/remitos.js).
	- modo: 'venta' | 'muestra'.
	- address_id: depósito de salida (para los lotes).
	- con_lotes: si el comercio controla lotes (extensión `lotes_vencimientos`).

	Eventos:
	- cambiar-cantidad: { clave, amount, confirmado } (confirmado = el campo perdió el foco).
	- cambiar-lotes: { clave, lots }.
	- volver-a-la-propuesta: clave del renglón.
	- quitar: clave del renglón (sólo en la muestra).
*/
export default {
	components: {
		SelectorDeLotes,
	},
	props: {
		lineas: {
			type: Array,
			required: true,
		},
		modo: {
			type: String,
			default: 'venta',
		},
		address_id: {
			type: Number,
			default: null,
		},
		con_lotes: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		/**
		 * @returns {Boolean} Si es el remito de una venta (con pedido, remitido y pendiente).
		 */
		es_de_venta() {
			return this.modo == 'venta'
		},
		/**
		 * @returns {Boolean} Si se muestra la columna de lote: hace falta la extensión y algún artículo que use lotes.
		 */
		muestra_lotes() {
			return this.con_lotes && this.lineas.some(function(linea) {
				return linea.usa_lotes
			})
		},
	},
	methods: {
		/**
		 * @param {Number|String} valor
		 * @returns {String} Número con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * @param {Object} linea Renglón.
		 * @returns {Number} Cantidad que lleva el renglón.
		 */
		cantidad(linea) {
			return cantidad_de_renglon(linea)
		},
		/**
		 * @param {Object} linea Renglón.
		 * @returns {Boolean} Si lleva más de lo que queda por remitir (sólo en una venta).
		 */
		hay_exceso(linea) {
			return this.es_de_venta && cantidad_de_renglon(linea) > linea.pending
		},
	},
}
</script>
<style lang="sass">
.remito-lineas
	overflow-x: auto
	border-radius: 12px
	border: 1px solid var(--color-border)
	background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 8px 10px
			border-top: 1px solid var(--color-border-secondary)
			vertical-align: top
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
			white-space: nowrap

	&__nombre
		min-width: 140px

	&__numero
		text-align: right
		white-space: nowrap

	&__cantidad
		width: 96px
		margin-left: auto
		text-align: right
		&--exceso
			border-color: var(--color-text-danger-strong, #9c3a36)

	&__fila--sin-pendiente
		color: var(--color-text-secondary)

	&__sin-lotes
		color: var(--color-text-secondary)
		font-size: 0.85rem
</style>
