<template>
	<!--
		En escritorio y tablet es una tabla. En teléfono (< 576 px) cada renglón se apila como una tarjeta
		(ver el SASS): el artículo arriba; pedido, remitido y pendiente en una línea; la cantidad a ancho
		completo. Por eso las celdas con rótulo llevan `data-label`: el CSS lo dibuja como título de la celda.
	-->
	<div class="remito-lineas">
		<table
		class="remito-lineas__tabla"
		data-testid="remito-lineas">
			<thead>
				<tr>
					<th>{{ hay_servicios ? 'Artículo o servicio' : 'Artículo' }}</th>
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
					<td class="remito-lineas__nombre">
						{{ linea.name }}
						<small v-if="linea.es_servicio" class="remito-lineas__etiqueta">Servicio</small>
					</td>
					<template v-if="es_de_venta">
						<td class="remito-lineas__numero" data-label="Pedido">{{ numero(linea.ordered) }}</td>
						<td class="remito-lineas__numero" data-label="Remitido">{{ numero(linea.delivered) }}</td>
						<td class="remito-lineas__numero" data-label="Pendiente">
							<strong>{{ numero(linea.pending) }}</strong>
						</td>
					</template>
					<td class="remito-lineas__numero remito-lineas__celda-cantidad" :data-label="es_de_venta ? 'Este remito' : 'Cantidad'">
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
					<td v-if="muestra_lotes" class="remito-lineas__celda-ancha" data-label="Lote">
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
					<td v-if="!es_de_venta" class="remito-lineas__celda-ancha">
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
		 * @returns {Boolean} Si algún renglón es un servicio (cambia el encabezado de la primera columna).
		 */
		hay_servicios() {
			return this.lineas.some(function(linea) {
				return linea.es_servicio
			})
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

	&__etiqueta
		margin-left: 6px
		color: var(--color-text-secondary)
		font-weight: 600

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

// Teléfono: cada renglón es una tarjeta, sin scroll lateral para llegar al campo de cantidad.
@media (max-width: 575.98px)
	.remito-lineas
		overflow-x: visible
		border: none
		background: transparent

		&__tabla, tbody
			display: block

		// El encabezado sobra: cada celda trae su rótulo. Queda accesible para lectores de pantalla.
		thead
			position: absolute
			width: 1px
			height: 1px
			overflow: hidden
			clip: rect(0, 0, 0, 0)

		&__tabla tr
			display: grid
			grid-template-columns: repeat(3, minmax(0, 1fr))
			gap: 6px 10px
			margin-bottom: 10px
			padding: 10px 12px
			border: 1px solid var(--color-border)
			border-radius: 12px
			background: var(--bg-card)

		&__tabla td
			display: block
			min-width: 0
			padding: 0
			border-top: none
			text-align: left

		&__tabla td[data-label]::before
			content: attr(data-label)
			display: block
			color: var(--color-text-secondary)
			font-size: 0.75rem
			font-weight: 600

		// Artículo, cantidad, lote y botón ocupan toda la tarjeta.
		&__nombre, &__celda-cantidad, &__celda-ancha
			grid-column: 1 / -1

		&__nombre
			min-width: 0
			font-weight: 600

		&__numero
			white-space: normal

		&__cantidad
			width: 100%
			margin-left: 0
			text-align: left
</style>
