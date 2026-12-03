<template>
	<div class="facturar-remitos">

		<b-alert
		v-if="error"
		show
		variant="danger"
		data-testid="facturar-remitos-error">
			{{ error }}
		</b-alert>

		<!-- Resultado de la última factura emitida. -->
		<b-alert
		v-if="resultado"
		show
		:variant="resultado.variante"
		dismissible
		data-testid="facturar-remitos-resultado"
		@dismissed="resultado = null">
			{{ resultado.texto }}
		</b-alert>

		<clientes-y-remitos
		:clientes="clientes"
		:client_id="client_id"
		:ids_elegidos="ids_elegidos"
		@elegir_cliente="elegir_cliente"
		@cambiar_ids="cambiar_ids"></clientes-y-remitos>

		<template v-if="ids_elegidos.length">

			<datos-de-la-factura
			:afip_information_id="afip_information_id"
			:afip_tipo_comprobante_id="afip_tipo_comprobante_id"
			:afip_fecha_emision="afip_fecha_emision"
			@cambiar="cambiar_dato"></datos-de-la-factura>

			<!-- Vista previa: renglones, servicios, total y avisos. -->
			<div
			v-if="vista_previa"
			class="facturar-remitos__previa"
			data-testid="facturar-remitos-previa">
				<h6>Vista previa de la factura</h6>
				<table>
					<thead>
						<tr>
							<th>Artículo</th>
							<th class="facturar-remitos__numero">Cantidad</th>
							<th class="facturar-remitos__numero">Precio</th>
							<th class="facturar-remitos__numero">Subtotal</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="(renglon, indice) in vista_previa.items" :key="'a' + indice">
							<td data-label="Artículo">{{ renglon.name }}</td>
							<td class="facturar-remitos__numero" data-label="Cantidad">{{ renglon.amount }}</td>
							<td class="facturar-remitos__numero" data-label="Precio">{{ plata(renglon.price) }}</td>
							<td class="facturar-remitos__numero" data-label="Subtotal">{{ plata(renglon.subtotal) }}</td>
						</tr>
						<tr v-for="(servicio, indice) in vista_previa.services" :key="'s' + indice">
							<td data-label="Artículo">{{ servicio.name }}</td>
							<td class="facturar-remitos__numero" data-label="Cantidad">{{ servicio.amount }}</td>
							<td class="facturar-remitos__numero" data-label="Precio">{{ plata(servicio.price) }}</td>
							<td class="facturar-remitos__numero" data-label="Subtotal">{{ plata(servicio.price * servicio.amount) }}</td>
						</tr>
					</tbody>
				</table>
				<b-alert
				v-for="(aviso, indice) in vista_previa.avisos"
				:key="'v' + indice"
				show
				variant="warning"
				class="m-t-10">
					{{ aviso }}
				</b-alert>
				<p class="facturar-remitos__total">
					Total a facturar: <strong>{{ plata(vista_previa.total) }}</strong>
				</p>
			</div>

			<p v-else class="facturar-remitos__estimado">
				Total estimado de la selección: <strong>{{ plata(total_elegido) }}</strong>
			</p>

			<div class="facturar-remitos__acciones">
				<b-button
				variant="outline-primary"
				:disabled="ocupado"
				data-testid="facturar-remitos-previa-boton"
				@click="pedir_vista_previa">
					Ver vista previa
				</b-button>
				<b-button
				variant="primary"
				class="btn-modulo"
				:disabled="!puede_emitir"
				data-testid="facturar-remitos-emitir"
				@click="confirmar_emision">
					Emitir factura
				</b-button>
			</div>

		</template>

	</div>
</template>
<script>
import ClientesYRemitos from '@/components/remitos/facturar/ClientesYRemitos'
import DatosDeLaFactura from '@/components/remitos/facturar/DatosDeLaFactura'
import {
	agrupar_facturables_por_cliente,
	armar_payload_factura,
	mensaje_de_error,
	texto_de_error_de_factura,
	total_de_seleccion,
} from '@/utils/remitos'
import { formatear_plata } from '@/utils/formulas_produccion'

/*
	Pestaña "Facturar remitos" (extensión `remitos_entregas`): elegís un cliente, tildás los remitos sin
	facturar (de una o varias ventas), revisás la vista previa y emitís UNA factura electrónica por lo
	realmente entregado. La factura no toca el stock ni la cuenta corriente.

	Orquesta: pide `GET delivery-notes/invoiceable`, `POST delivery-notes/invoice/preview` y
	`POST delivery-notes/invoice`, con el indicador global de carga.

	Evento: facturado (se emitió una factura; la pantalla recarga la lista de remitos).
*/
export default {
	components: {
		ClientesYRemitos,
		DatosDeLaFactura,
	},
	data() {
		return {
			/* Clientes con remitos facturables. */
			clientes: [],
			/* Cliente elegido y remitos tildados. */
			client_id: null,
			ids_elegidos: [],
			/* Datos fiscales. */
			afip_information_id: null,
			afip_tipo_comprobante_id: null,
			afip_fecha_emision: '',
			/* Vista previa pedida a la API (null = todavía no se pidió o la selección cambió). */
			vista_previa: null,
			/* Resultado de la última emisión ({ variante, texto }). */
			resultado: null,
			/* Hay un pedido en curso / texto del último error. */
			ocupado: false,
			error: '',
		}
	},
	computed: {
		/**
         * @returns {Number} Total estimado de los remitos tildados.
         */
		total_elegido() {
			let cliente = this.clientes.filter(function(otro) {
				return otro.client_id == this.client_id
			}, this)[0]
			return cliente ? total_de_seleccion(cliente.delivery_notes, this.ids_elegidos) : 0
		},
		/**
         * @returns {Boolean} Si están completos los datos para emitir.
         */
		puede_emitir() {
			return !this.ocupado && this.ids_elegidos.length > 0 && !!this.afip_information_id && !!this.afip_tipo_comprobante_id
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
         * Pide los clientes con remitos facturables (`GET api/delivery-notes/invoiceable`).
         *
         * @returns {void}
         */
		cargar() {
			let self = this
			this.error = ''
			this.$store.commit('auth/setMessage', 'Cargando los remitos para facturar')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('delivery-notes/invoiceable', {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.clientes = agrupar_facturables_por_cliente(res.data)
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
         * Cambia de cliente: se limpian la selección y la vista previa.
         *
         * @param {Number} client_id
         * @returns {void}
         */
		elegir_cliente(client_id) {
			this.client_id = client_id
			this.ids_elegidos = []
			this.vista_previa = null
		},
		/**
         * Cambia los remitos tildados: la vista previa deja de valer.
         *
         * @param {Array} ids
         * @returns {void}
         */
		cambiar_ids(ids) {
			this.ids_elegidos = ids
			this.vista_previa = null
		},
		/**
         * Guarda un dato fiscal.
         *
         * @param {Object} cambio { campo, valor }
         * @returns {void}
         */
		cambiar_dato(cambio) {
			this[cambio.campo] = cambio.valor
		},
		/**
         * Pide la vista previa de la selección (`POST api/delivery-notes/invoice/preview`).
         *
         * @returns {void}
         */
		pedir_vista_previa() {
			let self = this
			this.ocupado = true
			this.error = ''
			this.$store.commit('auth/setMessage', 'Calculando la factura')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('delivery-notes/invoice/preview', {
				client_id: this.client_id,
				delivery_note_ids: this.ids_elegidos,
			}, {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.ocupado = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.vista_previa = res.data
			})
			.catch(function(err) {
				console.log(err)
				self.ocupado = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.vista_previa = null
				self.error = mensaje_de_error(err)
			})
		},
		/**
         * Pide confirmación: emitir una factura electrónica no se deshace.
         *
         * @returns {void}
         */
		confirmar_emision() {
			if (!this.puede_emitir) {
				return
			}
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Se va a emitir una factura electrónica por ' + formatear_plata(this.total_elegido) + ' con ' + this.ids_elegidos.length + ' remito(s). No se puede deshacer.',
				{
					title: 'Emitir factura',
					okTitle: 'Emitir factura',
					cancelTitle: 'Cancelar',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.emitir()
				}
			})
		},
		/**
         * Emite la factura (`POST api/delivery-notes/invoice`) y muestra el número o el motivo.
         *
         * @returns {void}
         */
		emitir() {
			let self = this
			this.ocupado = true
			this.error = ''
			this.$store.commit('auth/setMessage', 'Emitiendo la factura')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('delivery-notes/invoice', armar_payload_factura({
				client_id: this.client_id,
				delivery_note_ids: this.ids_elegidos,
				afip_information_id: this.afip_information_id,
				afip_tipo_comprobante_id: this.afip_tipo_comprobante_id,
				afip_fecha_emision: this.afip_fecha_emision,
			}), {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.ocupado = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.resultado = self.leer_resultado(res.data.model)
				self.elegir_cliente(null)
				self.cargar()
				self.$emit('facturado')
			})
			.catch(function(err) {
				console.log(err)
				self.ocupado = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				// Si la factura quedó creada y ARCA falló, se avisa que se reintenta desde Ventas.
				let aviso = texto_de_error_de_factura(err)
				self.error = aviso.creada ? '' : aviso.texto
				self.resultado = aviso.creada ? { variante: 'warning', texto: aviso.texto } : null
				self.cargar()
			})
		},
		/**
         * Texto del resultado: el número de comprobante y el CAE, o que ARCA no autorizó.
         *
         * @param {Object} venta Contenedora devuelta por la API.
         * @returns {Object} { variante, texto }
         */
		leer_resultado(venta) {
			let tickets = venta && venta.afip_tickets ? venta.afip_tickets : []
			let autorizado = tickets.filter(function(ticket) {
				return ticket.cae
			})[0]
			if (autorizado) {
				return { variante: 'success', texto: 'Factura emitida: comprobante ' + autorizado.cbte_numero + ', CAE ' + autorizado.cae + '.' }
			}
			return { variante: 'warning', texto: 'ARCA no autorizó la factura. Revisala en Ventas > Ver consolidadas: se puede reintentar desde ahí.' }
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
.facturar-remitos
	&__previa
		margin-top: 10px
		overflow-x: auto
		table
			width: 100%
			border-collapse: collapse
		th, td
			padding: 6px 10px
			border-top: 1px solid var(--color-border-secondary)
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
			white-space: nowrap

	&__numero
		text-align: right
		white-space: nowrap

	&__total, &__estimado
		margin: 10px 0

	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-top: 10px
</style>
