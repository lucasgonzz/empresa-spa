<template>
	<b-modal
	id="fce-seguimiento"
	size="lg"
	scrollable
	hide-footer
	:title="titulo"
	modal-class="modal-fce">

		<div v-if="fila" class="modal-fce__cuerpo">

			<p class="modal-fce__resumen">
				{{ fila.client_name }} · {{ simbolo(fila.currency) }} {{ importe(fila.total) }} · vence el pago {{ fecha(fila.payment_due_date) }}
				<span v-if="fila.payment_due_date_estimated">(estimada)</span>
			</p>

			<p class="modal-fce__estados">
				<span class="modal-fce__chip" :class="'modal-fce__chip--' + tono(fila.acceptance)">{{ etiqueta_aceptacion(fila.acceptance) }}</span>
				<span class="modal-fce__chip" :class="'modal-fce__chip--' + tono(fila.collection)">{{ etiqueta_cobro(fila.collection) }}</span>
				<span v-if="fila.cancelled_by_credit_note" class="modal-fce__chip">Anulada por nota de crédito</span>
			</p>

			<!-- Una rechazada se cancela con la nota de crédito, que se emite desde la venta. -->
			<b-alert
			v-if="fila.acceptance == 'rejected' && !fila.cancelled_by_credit_note"
			show
			variant="warning"
			data-testid="fce-aviso-nota-de-credito">
				Para cancelar la deuda emití la nota de crédito desde la venta.
			</b-alert>

			<b-alert v-if="error" show variant="danger" data-testid="fce-error">{{ error }}</b-alert>

			<!-- Datos de la acción que se está por registrar. -->
			<div class="modal-fce__datos">
				<b-form-group label="Fecha" class="modal-fce__campo">
					<b-form-input type="date" v-model="datos.date" data-testid="fce-fecha"></b-form-input>
				</b-form-group>
				<b-form-group label="Motivo del rechazo" class="modal-fce__campo">
					<b-form-input v-model="datos.reason" maxlength="255" data-testid="fce-motivo"></b-form-input>
				</b-form-group>
				<b-form-group label="Agente de depósito colectivo" class="modal-fce__campo">
					<b-form-input v-model="datos.agent_name" maxlength="120" placeholder="Caja de Valores" data-testid="fce-agente"></b-form-input>
				</b-form-group>
			</div>

			<div class="modal-fce__acciones">
				<b-button size="sm" variant="success" :disabled="enviando" data-testid="fce-aceptar" @click="registrar('accept')">Aceptada</b-button>
				<b-button size="sm" variant="danger" :disabled="enviando" data-testid="fce-rechazar" @click="registrar('reject')">Rechazada</b-button>
				<b-button
				v-if="fila.acceptance != 'pending'"
				size="sm"
				variant="outline-secondary"
				:disabled="enviando"
				data-testid="fce-volver-pendiente"
				@click="registrar('reset_pending')">Volver a pendiente</b-button>
				<b-button
				v-if="!fila.transferred_to_agent"
				size="sm"
				variant="outline-primary"
				:disabled="enviando"
				data-testid="fce-transmitir"
				@click="registrar('transfer_to_agent')">Pasada al agente</b-button>
				<b-button
				v-else
				size="sm"
				variant="outline-secondary"
				:disabled="enviando"
				@click="registrar('undo_transfer')">Deshacer pase al agente</b-button>
				<!-- El cobro con cuenta corriente se carga en la cuenta corriente: el botón es solo para facturas sin ella. -->
				<b-button
				v-if="fila.collection == 'no_account'"
				size="sm"
				variant="outline-success"
				:disabled="enviando"
				data-testid="fce-cobrada"
				@click="registrar('mark_collected')">Marcar cobrada</b-button>
				<b-button
				v-if="fila.collection == 'collected' && fila.manual_collected_at"
				size="sm"
				variant="outline-secondary"
				:disabled="enviando"
				@click="registrar('unmark_collected')">Quitar cobrada</b-button>
			</div>

			<p v-if="fila.collection != 'no_account' && fila.collection != 'collected'" class="modal-fce__ayuda">
				El cobro de esta factura se registra en la cuenta corriente del cliente.
			</p>

			<b-form-group label="Notas" class="modal-fce__notas">
				<b-form-textarea v-model="datos.notes" rows="2" data-testid="fce-notas"></b-form-textarea>
				<b-button size="sm" variant="outline-secondary" class="mt-1" :disabled="enviando" @click="registrar('notes')">Guardar notas</b-button>
			</b-form-group>

			<h6 class="modal-fce__subtitulo">Historial</h6>
			<p v-if="!historial.length" class="modal-fce__ayuda">Todavía no registraste nada.</p>
			<ul v-else class="modal-fce__historial" data-testid="fce-historial">
				<li v-for="evento in historial" :key="evento.id">
					{{ fecha(evento.created_at) }} · {{ nombre_de_accion(evento.action) }}
					<span v-if="evento.detail">— {{ evento.detail }}</span>
				</li>
			</ul>

		</div>

	</b-modal>
</template>
<script>
import {
	armar_payload_seguimiento,
	etiqueta_de_aceptacion,
	etiqueta_de_cobro,
	fecha_de_hoy,
	simbolo_de_moneda,
	tono_de_estado,
	validar_accion,
} from '@/utils/facturas_de_credito'
import { formatear_numero, mensaje_de_error } from '@/utils/formulas_produccion'

/** Nombre legible de cada acción para el historial. */
const NOMBRES_DE_ACCION = {
	accept: 'Aceptada',
	reject: 'Rechazada',
	reset_pending: 'Vuelta a pendiente',
	transfer_to_agent: 'Pasada al agente de depósito',
	undo_transfer: 'Pase al agente deshecho',
	mark_collected: 'Marcada como cobrada',
	unmark_collected: 'Cobro desmarcado',
	notes: 'Notas',
}

/*
	Modal de seguimiento de una factura: registra la aceptación, el rechazo (con motivo), el pase al agente de
	depósito colectivo, el cobro manual (solo sin cuenta corriente) y notas, y muestra el historial. Cada acción es
	un `PUT api/fce-trackings/{id}`; al terminar avisa (`guardado`) para que Index.vue recargue la lista.
*/
export default {
	props: {
		// Fila elegida en la tabla (null = ninguna).
		fila_inicial: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Última versión de la fila (la respuesta de cada PUT la reemplaza). */
			fila: null,
			/* Datos de la acción. */
			datos: { date: '', reason: '', agent_name: '', notes: '' },
			/* Historial de la fila. */
			historial: [],
			/* Pedido en curso y mensaje de error. */
			enviando: false,
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {String} Título del modal con el número de la factura.
		 */
		titulo() {
			return this.fila ? 'Factura ' + this.fila.cbte_letra + ' ' + this.fila.number : 'Seguimiento'
		},
	},
	watch: {
		fila_inicial(valor) {
			this.fila = valor
			this.error = ''
			this.datos = {
				date: '',
				reason: '',
				agent_name: '',
				notes: valor && valor.notes ? valor.notes : '',
			}
			this.historial = []
			if (valor) {
				this.cargar_historial(valor.id)
			}
		},
	},
	methods: {
		/**
		 * Pide el detalle (con el historial) de la factura.
		 *
		 * @param {Number} id Id del seguimiento.
		 * @returns {void}
		 */
		cargar_historial(id) {
			let self = this
			this.$store.commit('auth/setMessage', 'Cargando el historial de la factura')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fce-trackings/' + id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.historial = res.data.model && res.data.model.events ? res.data.model.events : []
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
			})
		},
		/**
		 * Registra una acción: valida local, pide y actualiza la fila y el historial.
		 *
		 * @param {String} accion Acción de la API.
		 * @returns {void}
		 */
		registrar(accion) {
			let self = this
			// Fecha local: toISOString usa UTC y de noche daría el día siguiente.
			let hoy = fecha_de_hoy()
			let mensaje = validar_accion(accion, this.datos, hoy)
			if (mensaje) {
				this.error = mensaje
				return
			}
			this.error = ''
			this.enviando = true
			this.$store.commit('auth/setMessage', 'Guardando el seguimiento de la factura')
			this.$store.commit('auth/setLoading', true)
			this.$api.put('fce-trackings/' + this.fila.id, armar_payload_seguimiento(accion, this.datos), {
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.fila = res.data.model
				self.historial = res.data.model.events || []
				self.$emit('guardado')
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * @param {String} moneda Código de moneda del comprobante.
		 * @returns {String} Símbolo de la moneda.
		 */
		simbolo(moneda) {
			return simbolo_de_moneda(moneda)
		},
		/**
		 * @param {String} accion
		 * @returns {String} Nombre legible de la acción.
		 */
		nombre_de_accion(accion) {
			return NOMBRES_DE_ACCION[accion] || accion
		},
		/**
		 * @param {String} estado
		 * @returns {String}
		 */
		etiqueta_aceptacion(estado) {
			return etiqueta_de_aceptacion(estado)
		},
		/**
		 * @param {String} estado
		 * @returns {String}
		 */
		etiqueta_cobro(estado) {
			return etiqueta_de_cobro(estado)
		},
		/**
		 * @param {String} estado
		 * @returns {String}
		 */
		tono(estado) {
			return tono_de_estado(estado)
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String}
		 */
		importe(valor) {
			return formatear_numero(valor, 2, 2)
		},
		/**
		 * @param {String|null} valor 'AAAA-MM-DD' (o con hora).
		 * @returns {String} 'DD/MM/AAAA'.
		 */
		fecha(valor) {
			if (!valor) {
				return ''
			}
			let partes = String(valor).substr(0, 10).split('-')
			return partes[2] + '/' + partes[1] + '/' + partes[0]
		},
	},
}
</script>
<style lang="sass">
.modal-fce
	&__estados
		display: flex
		flex-wrap: wrap
		gap: 6px

	&__chip
		display: inline-block
		padding: 2px 8px
		border-radius: 10px
		font-size: .78rem
		background: #eef0f3
		color: #444

		&--danger
			background: #fdecec
			color: #a33a3a

		&--warning
			background: #fff1d6
			color: #8a5a00

		&--success
			background: #e4f5e8
			color: #2b6b3d

	&__datos
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__campo
		flex: 1 1 200px

	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-bottom: 12px

	&__ayuda
		font-size: .85rem
		color: var(--color-text-secondary)

	&__historial
		padding-left: 18px
		font-size: .85rem

@media (max-width: 575px)
	.modal-fce
		.modal-dialog
			margin: 0
			max-width: 100%
</style>
