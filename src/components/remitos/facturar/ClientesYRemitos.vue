<template>
	<div class="facturar-remitos-seleccion">

		<b-alert
		v-if="!clientes.length"
		show
		variant="info"
		data-testid="facturar-remitos-vacio">
			No hay remitos para facturar. Los remitos de entrega que todavía no están en una factura aparecen acá.
		</b-alert>

		<template v-else>

			<!-- Clientes con remitos sin facturar. -->
			<b-form-group label="Cliente">
				<b-form-select
				:value="client_id"
				:options="opciones_de_clientes"
				data-testid="facturar-remitos-cliente"
				@change="$emit('elegir_cliente', $event)">
					<template #first>
						<b-form-select-option :value="null" disabled>Elegí un cliente</b-form-select-option>
					</template>
				</b-form-select>
			</b-form-group>

			<!-- Remitos del cliente elegido, con casillas. -->
			<div
			v-if="cliente_elegido"
			class="facturar-remitos-seleccion__tabla">
				<table data-testid="facturar-remitos-tabla">
					<thead>
						<tr>
							<th>
								<b-form-checkbox
								:checked="todos_tildados"
								data-testid="facturar-remitos-todos"
								@change="tildar_todos"></b-form-checkbox>
							</th>
							<th>N°</th>
							<th>Fecha</th>
							<th>Venta</th>
							<th class="facturar-remitos-seleccion__numero">Importe</th>
						</tr>
					</thead>
					<tbody>
						<tr
						v-for="remito in cliente_elegido.delivery_notes"
						:key="remito.id"
						data-testid="facturar-remitos-fila">
							<td>
								<b-form-checkbox
								:checked="esta_tildado(remito.id)"
								@change="tildar(remito.id, $event)"></b-form-checkbox>
							</td>
							<td data-label="N°"><strong>{{ remito.num }}</strong></td>
							<td data-label="Fecha">{{ fecha(remito.created_at) }}</td>
							<td data-label="Venta">N° {{ remito.sale_num }}</td>
							<td class="facturar-remitos-seleccion__numero" data-label="Importe">{{ plata(remito.total) }}</td>
						</tr>
					</tbody>
				</table>
			</div>

		</template>

	</div>
</template>
<script>
import { fecha_corta, formatear_plata } from '@/utils/formulas_produccion'

/*
	Paso 1 de "Facturar remitos": lista de clientes con remitos sin facturar y, del cliente elegido,
	la tabla de sus remitos con una casilla por remito.

	Props:
	- clientes: lista agrupada por cliente (`agrupar_facturables_por_cliente`).
	- client_id: cliente elegido (null = ninguno).
	- ids_elegidos: ids de los remitos tildados.

	Eventos:
	- elegir_cliente(client_id)
	- cambiar_ids(ids): la nueva lista de remitos tildados.
*/
export default {
	props: {
		clientes: {
			type: Array,
			required: true,
		},
		client_id: {
			default: null,
		},
		ids_elegidos: {
			type: Array,
			required: true,
		},
	},
	computed: {
		/**
         * @returns {Array} Opciones del selector de cliente, con la cantidad de remitos.
         */
		opciones_de_clientes() {
			return this.clientes.map(function(cliente) {
				return { value: cliente.client_id, text: cliente.client_name + ' (' + cliente.delivery_notes.length + ')' }
			})
		},
		/**
         * @returns {Object|null} El cliente elegido con sus remitos.
         */
		cliente_elegido() {
			let self = this
			let encontrados = this.clientes.filter(function(cliente) {
				return cliente.client_id == self.client_id
			})
			return encontrados.length ? encontrados[0] : null
		},
		/**
         * @returns {Boolean} Si están tildados todos los remitos del cliente.
         */
		todos_tildados() {
			return !!this.cliente_elegido && this.cliente_elegido.delivery_notes.length > 0
				&& this.ids_elegidos.length == this.cliente_elegido.delivery_notes.length
		},
	},
	methods: {
		/**
         * @param {Number} id Id del remito.
         * @returns {Boolean} Si está tildado.
         */
		esta_tildado(id) {
			return this.ids_elegidos.indexOf(id) != -1
		},
		/**
         * Tilda o destilda un remito y avisa la lista nueva.
         *
         * @param {Number} id Id del remito.
         * @param {Boolean} tildado
         * @returns {void}
         */
		tildar(id, tildado) {
			let ids = this.ids_elegidos.filter(function(otro) {
				return otro != id
			})
			if (tildado) {
				ids.push(id)
			}
			this.$emit('cambiar_ids', ids)
		},
		/**
         * Tilda o destilda todos los remitos del cliente.
         *
         * @param {Boolean} tildado
         * @returns {void}
         */
		tildar_todos(tildado) {
			let ids = []
			if (tildado && this.cliente_elegido) {
				this.cliente_elegido.delivery_notes.forEach(function(remito) {
					ids.push(remito.id)
				})
			}
			this.$emit('cambiar_ids', ids)
		},
		/**
         * @param {String} valor Fecha de la API.
         * @returns {String} DD/MM/AAAA.
         */
		fecha(valor) {
			return fecha_corta(valor)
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
.facturar-remitos-seleccion
	&__tabla
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		table
			width: 100%
			border-collapse: collapse
		th, td
			padding: 8px 10px
			border-top: 1px solid var(--color-border-secondary)
			vertical-align: middle
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
			white-space: nowrap

	&__numero
		text-align: right
		white-space: nowrap
</style>
