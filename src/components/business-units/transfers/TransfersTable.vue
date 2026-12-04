<template>
	<div class="tr-tabla">

		<p v-if="!transfers.length" class="tr-tabla__vacio" data-testid="transferencias-vacio">No hay transferencias para mostrar.</p>

		<div v-for="transfer in transfers" :key="transfer.id" class="tr-tabla__fila" :data-testid="'transferencia-' + transfer.id">

			<div class="tr-tabla__numero">
				N° {{ transfer.num }}
				<span class="tr-tabla__fecha">{{ fecha(transfer.created_at) }}</span>
			</div>

			<div class="tr-tabla__lados">
				<span class="tr-tabla__punto" :style="{ background: color_de(transfer.from_address_id) }"></span>
				{{ sucursal(transfer.from_address) }}
				→
				<span class="tr-tabla__punto" :style="{ background: color_de(transfer.to_address_id) }"></span>
				{{ sucursal(transfer.to_address) }}
			</div>

			<div class="tr-tabla__estado">
				<b-badge :variant="variante(transfer)" :data-testid="'transferencia-estado-' + transfer.id">{{ etiqueta(transfer) }}</b-badge>
			</div>

			<div class="tr-tabla__remitos">
				<b-button v-if="transfer.shipping_note_number" size="sm" variant="link" @click="imprimir(transfer, 'salida')">
					Salida {{ numero_de_remito(transfer.shipping_note_number) }}
				</b-button>
				<b-button v-if="transfer.receipt_note_number" size="sm" variant="link" @click="imprimir(transfer, 'recepcion')">
					Recepción {{ numero_de_remito(transfer.receipt_note_number) }}
				</b-button>
			</div>

			<div class="tr-tabla__accion">
				<b-button
				v-if="transfer.transfer_status == 'pedido' && puede_enviar"
				size="sm"
				variant="primary"
				:data-testid="'transferencia-enviar-' + transfer.id"
				@click="$emit('enviar', transfer)">Enviar</b-button>
				<b-button
				v-if="transfer.transfer_status == 'pedido' && puede_enviar"
				size="sm"
				variant="outline-danger"
				@click="$emit('borrar', transfer)">Borrar</b-button>
				<b-button
				v-if="transfer.transfer_status == 'en_transito' && puede_recibir"
				size="sm"
				variant="primary"
				:data-testid="'transferencia-recibir-' + transfer.id"
				@click="$emit('recibir', transfer)">Recibir</b-button>
				<b-button
				v-if="con_faltante(transfer) && puede_recibir"
				size="sm"
				variant="outline-primary"
				:data-testid="'transferencia-resolver-' + transfer.id"
				@click="$emit('resolver', transfer)">Resolver faltante</b-button>
			</div>

		</div>

	</div>
</template>
<script>
import { env } from '@/runtime_config'
import { etiqueta_de_estado, numero_de_remito } from '@/utils/transferencias_entre_unidades'
import { fecha_corta } from '@/utils/formulas_produccion'

/*
	Lista de transferencias: una fila por transferencia con su número, de qué sucursal a cuál (con el color de su unidad), el
	estado, los remitos imprimibles y la acción que corresponde según el estado y el permiso. En el teléfono cada fila es una
	tarjeta apilada (sin scroll horizontal).

	Props: transfers, puede_enviar, puede_recibir, unidades. Eventos: enviar, recibir, resolver y borrar (con la transferencia).
*/
export default {
	props: {
		transfers: {
			type: Array,
			required: true,
		},
		puede_enviar: {
			type: Boolean,
			default: false,
		},
		puede_recibir: {
			type: Boolean,
			default: false,
		},
		unidades: {
			type: Array,
			default: function() {
				return []
			},
		},
	},
	methods: {
		/**
		 * @param {Object} transfer
		 * @returns {String} Etiqueta del estado.
		 */
		etiqueta(transfer) {
			return etiqueta_de_estado(transfer)
		},
		/**
		 * @param {Number|String} numero
		 * @returns {String} Número de remito con ocho cifras.
		 */
		numero_de_remito(numero) {
			return numero_de_remito(numero)
		},
		/**
		 * @param {String} fecha Fecha y hora de la API.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * @param {Object|null} address Sucursal de la transferencia.
		 * @returns {String} Su nombre.
		 */
		sucursal(address) {
			return address ? address.street : '—'
		},
		/**
		 * Color de la unidad a la que pertenece una sucursal (gris si no tiene).
		 *
		 * @param {Number} address_id
		 * @returns {String}
		 */
		color_de(address_id) {
			let color = '#8e8e93'
			this.unidades.forEach(function(unidad) {
				if ((unidad.address_ids || []).indexOf(address_id) != -1) {
					color = unidad.color || color
				}
			})
			return color
		},
		/**
		 * Color del badge según el estado (gris pedido, azul en camino, verde recibida, ámbar con diferencias, rojo rechazada).
		 *
		 * @param {Object} transfer
		 * @returns {String}
		 */
		variante(transfer) {
			let por_estado = { pedido: 'secondary', en_transito: 'primary', recibido: 'success', recibido_con_diferencias: 'warning', rechazado: 'danger' }
			return this.con_faltante(transfer) ? 'warning' : por_estado[transfer.transfer_status] || 'secondary'
		},
		/**
		 * @param {Object} transfer
		 * @returns {Boolean} ¿Tiene algún faltante pendiente de resolver?
		 */
		con_faltante(transfer) {
			return (transfer.lines || []).some(function(linea) {
				return Number(linea.missing_amount) > 0
			})
		},
		/**
		 * Abre el remito (PDF) en otra pestaña.
		 *
		 * @param {Object} transfer
		 * @param {String} nota 'salida' o 'recepcion'.
		 * @returns {void}
		 */
		imprimir(transfer, nota) {
			window.open(env('VUE_APP_API_URL') + '/unit-transfer/pdf/' + transfer.id + '?note=' + nota)
		},
	},
}
</script>
<style lang="sass">
.tr-tabla
	&__vacio
		color: var(--color-text-secondary)

	&__fila
		display: grid
		grid-template-columns: 110px 1fr 150px 190px auto
		align-items: center
		gap: 8px
		padding: 10px 0
		border-bottom: 1px solid var(--color-border, #e5e5ea)

	&__fecha
		display: block
		font-size: 12px
		color: var(--color-text-secondary)

	&__punto
		display: inline-block
		width: 10px
		height: 10px
		border-radius: 50%
		margin: 0 4px 0 2px

	&__accion
		display: flex
		gap: 6px
		justify-content: flex-end

@media (max-width: 1024px)
	.tr-tabla__fila
		grid-template-columns: 100px 1fr auto

	.tr-tabla__remitos
		grid-column: 1 / -1

@media (max-width: 600px)
	.tr-tabla__fila
		grid-template-columns: 1fr

	.tr-tabla__accion
		justify-content: flex-start
</style>
