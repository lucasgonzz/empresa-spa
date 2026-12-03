<template>
	<!-- El scroll lateral en teléfono es de la tabla, no de la página. -->
	<div class="remitos-tabla">
		<table
		class="remitos-tabla__tabla"
		data-testid="remitos-tabla">
			<thead>
				<tr>
					<th>N°</th>
					<th>Fecha</th>
					<th>Para</th>
					<th v-if="mostrar_venta">Venta</th>
					<th class="remitos-tabla__numero">Total</th>
					<th>Estado</th>
					<th>Acciones</th>
				</tr>
			</thead>
			<tbody>
				<tr
				v-for="remito in remitos"
				:key="remito.id"
				:class="{ 'remitos-tabla__fila--anulada': !!remito.annulled_at }"
				data-testid="remitos-fila">
					<td>
						<strong>{{ remito.num }}</strong>
						<b-badge
						v-if="es_muestra(remito)"
						variant="info"
						class="m-l-5">
							Muestra
						</b-badge>
					</td>
					<td>{{ fecha(remito.created_at) }}</td>
					<td class="remitos-tabla__para">{{ destinatario(remito) }}</td>
					<td v-if="mostrar_venta">{{ venta_de(remito) }}</td>
					<td class="remitos-tabla__numero">{{ total_de(remito) }}</td>
					<td>
						<b-badge :variant="remito.annulled_at ? 'secondary' : 'success'">{{ estado(remito) }}</b-badge>
					</td>
					<td class="remitos-tabla__acciones">
						<b-button-group size="sm">
							<b-button
							v-if="!es_muestra(remito)"
							variant="outline-secondary"
							title="Imprimir el remito con los precios"
							data-testid="remito-imprimir-con-precios"
							@click="imprimir(remito, 1)">
								<i class="bi bi-printer"></i>
								Con precios
							</b-button>
							<b-button
							variant="outline-secondary"
							:title="es_muestra(remito) ? 'Imprimir el remito de muestra' : 'Imprimir el remito sin los precios'"
							data-testid="remito-imprimir-sin-precios"
							@click="imprimir(remito, 0)">
								<i class="bi bi-printer"></i>
								{{ es_muestra(remito) ? 'Imprimir' : 'Sin precios' }}
							</b-button>
						</b-button-group>
						<b-button
						v-if="!remito.annulled_at"
						size="sm"
						variant="outline-danger"
						class="m-l-5"
						data-testid="remito-anular"
						@click="confirmar_anulacion(remito)">
							Anular
						</b-button>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
<script>
import { env } from '@/runtime_config'
import {
	TIPO_MUESTRA,
	destinatario_de_remito,
	estado_de_remito,
	mensaje_de_error,
	titulo_de_remito,
	total_con_precios,
} from '@/utils/remitos'
import { fecha_corta, formatear_plata } from '@/utils/formulas_produccion'

/*
	Tabla de remitos emitidos, la usan la pantalla "Remitos" (todos) y el modal de una venta (los de
	esa venta). Acá viven las dos acciones sobre un remito:

	- Imprimir: abre el PDF (`delivery-note/pdf/{id}`), con o sin precios (`?with_prices=1|0`). La
	  muestra no tiene precios, así que tiene un solo botón.
	- Anular: pide confirmación y llama a `POST api/delivery-notes/{id}/annul`. La mercadería vuelve
	  al stock, al mismo lote del que salió.

	Props:
	- remitos: lista de remitos de la API (con `items`, `client`, `sale`).
	- mostrar_venta: si se muestra la columna de la venta (en el modal de una venta sobra).

	Eventos:
	- anulado: se anuló un remito (recibe el remito); quien la usa vuelve a pedir la lista.
*/
export default {
	props: {
		remitos: {
			type: Array,
			required: true,
		},
		mostrar_venta: {
			type: Boolean,
			default: true,
		},
	},
	data() {
		return {
			/* Hay una anulación en curso: evita el doble clic. */
			anulando: false,
		}
	},
	methods: {
		/**
		 * @param {Object} remito
		 * @returns {Boolean} Si es un remito de muestra.
		 */
		es_muestra(remito) {
			return remito.type == TIPO_MUESTRA
		},
		/**
		 * @param {String} valor Fecha o datetime de la API.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(valor) {
			return fecha_corta(valor)
		},
		/**
		 * @param {Object} remito
		 * @returns {String} Cliente o destinatario.
		 */
		destinatario(remito) {
			return destinatario_de_remito(remito)
		},
		/**
		 * @param {Object} remito
		 * @returns {String} 'Vigente' o 'Anulado'.
		 */
		estado(remito) {
			return estado_de_remito(remito)
		},
		/**
		 * @param {Object} remito
		 * @returns {String} Número de la venta del remito, o un guion (la muestra no tiene venta).
		 */
		venta_de(remito) {
			if (remito.sale && (remito.sale.num || remito.sale.id)) {
				return 'N° ' + (remito.sale.num || remito.sale.id)
			}
			return remito.sale_id ? 'N° ' + remito.sale_id : '—'
		},
		/**
		 * Total del remito con los precios de la venta. La muestra, o un remito sin precios, no lo tiene.
		 *
		 * @param {Object} remito
		 * @returns {String} Importe en pesos, o un guion.
		 */
		total_de(remito) {
			if (this.es_muestra(remito) || !remito.with_prices) {
				return '—'
			}
			let texto = formatear_plata(total_con_precios(remito.items || []))
			return texto === '' ? '—' : texto
		},
		/**
		 * Abre el PDF del remito en otra pestaña.
		 *
		 * @param {Object} remito
		 * @param {Number} con_precios 1 con precios, 0 sin precios.
		 * @returns {void}
		 */
		imprimir(remito, con_precios) {
			let link = env('VUE_APP_API_URL') + '/delivery-note/pdf/' + remito.id + '?with_prices=' + con_precios
			window.open(link)
		},
		/**
		 * Pide confirmación antes de anular: anular devuelve la mercadería al stock.
		 *
		 * @param {Object} remito
		 * @returns {void}
		 */
		confirmar_anulacion(remito) {
			if (this.anulando) {
				return
			}
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Se va a anular el ' + titulo_de_remito(remito).toLowerCase() + ': la mercadería vuelve al stock (y al mismo lote del que salió). No se puede deshacer.',
				{
					title: 'Anular remito',
					okTitle: 'Anular remito',
					cancelTitle: 'Cancelar',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.anular(remito)
				}
			})
		},
		/**
		 * Anula el remito.
		 *
		 * @param {Object} remito
		 * @returns {void}
		 */
		anular(remito) {
			let self = this
			this.anulando = true
			this.$store.commit('auth/setMessage', 'Anulando el remito')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('delivery-notes/' + remito.id + '/annul', {}, {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function() {
				self.anulando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success(titulo_de_remito(remito) + ' anulado')
				self.$emit('anulado', remito)
			})
			.catch(function(err) {
				console.log(err)
				self.anulando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.error(mensaje_de_error(err))
			})
		},
	},
}
</script>
<style lang="sass">
.remitos-tabla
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
			vertical-align: middle
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
			white-space: nowrap

	&__para
		min-width: 140px

	&__numero
		text-align: right
		white-space: nowrap

	&__acciones
		white-space: nowrap

	&__fila--anulada
		color: var(--color-text-secondary)
</style>
