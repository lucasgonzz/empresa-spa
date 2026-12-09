<template>
	<b-modal
	id="transferencia-recibir"
	:title="'Recibir la transferencia N° ' + (transfer ? transfer.num : '')"
	size="lg"
	hide-footer
	@show="armar_lineas">

		<b-alert v-if="error" show variant="danger" data-testid="transferencia-recibir-error">{{ error }}</b-alert>

		<div v-for="linea in lineas" :key="'linea-' + linea.line_id" class="tr-recibir__linea" data-testid="transferencia-recibir-linea">

			<div class="tr-recibir__datos">
				<strong>{{ linea.article_name }}</strong>
				<span>Enviado {{ numero(linea.sent_amount) }}</span>
				<span v-if="linea.lot_code">· Lote {{ linea.lot_code }}</span>
				<span v-if="linea.expiration_date">· vence {{ fecha(linea.expiration_date) }}</span>
			</div>

			<div class="tr-recibir__llego">
				<label>Llegó</label>
				<b-form-input
				v-model="linea.received_amount"
				type="number"
				min="0"
				step="any"
				class="tr-recibir__cantidad"
				data-testid="transferencia-recibir-cantidad"></b-form-input>
			</div>

			<!-- Si llegó de menos, hay que decir qué pasó con la diferencia. -->
			<b-form-select
			v-if="diferencia(linea) > 0"
			v-model="linea.difference_destination"
			:options="opciones_de_destino"
			data-testid="transferencia-recibir-destino"></b-form-select>

			<!-- Si llegó de más, se descuenta del origen. -->
			<p v-if="diferencia(linea) < 0" class="tr-recibir__sobra" data-testid="transferencia-recibir-sobra">
				Sobran {{ numero(-diferencia(linea)) }}: se descuentan de {{ origen }}.
			</p>

		</div>

		<b-form-group label="Nota de la recepción">
			<b-form-textarea v-model="notes" rows="2"></b-form-textarea>
		</b-form-group>

		<div class="tr-recibir__acciones">
			<b-button variant="outline-danger" data-testid="transferencia-rechazar" @click="rechazar">Rechazar todo</b-button>
			<b-button variant="primary" data-testid="transferencia-confirmar-recepcion" @click="recibir">Confirmar recepción</b-button>
		</div>

	</b-modal>
</template>
<script>
import { mensaje_de_error } from '@/store/unit_transfer'
import { armar_payload_recepcion, diferencia, lineas_para_recibir, validar_recepcion } from '@/utils/transferencias_entre_unidades'
import { fecha_corta, formatear_numero } from '@/utils/formulas_produccion'

/*
	Recepción de una transferencia en camino: por renglón lo enviado, el lote y su vencimiento y lo que llegó (precargado con lo
	enviado). Si llegó de menos hay que elegir qué pasa con la diferencia (queda como faltante, es merma o vuelve al origen); si
	llegó de más se avisa que se descuenta del origen. «Rechazar todo» devuelve todo lo enviado al origen.

	Props: transfer (detalle con `lines`). Eventos: recibida.
*/
export default {
	props: {
		transfer: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Renglones del modal (ver `lineas_para_recibir`). */
			lineas: [],
			notes: '',
			error: '',
			/* Qué pasa con una diferencia. */
			opciones_de_destino: [
				{ value: '', text: 'Elegí qué pasó con la diferencia' },
				{ value: 'faltante', text: 'Queda como faltante (en camino)' },
				{ value: 'merma', text: 'Es merma (se perdió)' },
				{ value: 'devolucion', text: 'Vuelve al origen' },
			],
		}
	},
	computed: {
		/**
		 * @returns {String} Nombre de la sucursal de origen.
		 */
		origen() {
			return this.transfer && this.transfer.from_address ? this.transfer.from_address.street : 'el origen'
		},
	},
	methods: {
		/**
		 * @param {Object} linea
		 * @returns {Number} Enviado menos recibido.
		 */
		diferencia(linea) {
			return diferencia(linea)
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * @param {String} valor Fecha AAAA-MM-DD.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(valor) {
			return fecha_corta(valor)
		},
		/**
		 * Precarga los renglones con lo enviado.
		 *
		 * @returns {void}
		 */
		armar_lineas() {
			this.error = ''
			this.notes = ''
			this.lineas = this.transfer ? lineas_para_recibir(this.transfer) : []
		},
		/**
		 * Valida y confirma la recepción.
		 *
		 * @returns {void}
		 */
		recibir() {
			let self = this
			this.error = ''
			let error = validar_recepcion(this.lineas)
			if (error) {
				this.error = error
				return
			}
			let payload = armar_payload_recepcion(this.lineas)
			payload.notes = this.notes
			this.$store.dispatch('unit_transfer/recibir', { id: this.transfer.id, payload: payload })
			.then(function() {
				self.$bvModal.hide('transferencia-recibir')
				self.$emit('recibida')
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo confirmar la recepción')
			})
		},
		/**
		 * Rechaza todo tras confirmar: vuelve al origen.
		 *
		 * @returns {void}
		 */
		rechazar() {
			let self = this
			if (!window.confirm('¿Rechazar toda la transferencia? Todo lo enviado vuelve a ' + this.origen + '.')) {
				return
			}
			this.error = ''
			this.$store.dispatch('unit_transfer/rechazar', { id: this.transfer.id, notes: this.notes })
			.then(function() {
				self.$bvModal.hide('transferencia-recibir')
				self.$emit('recibida')
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo rechazar la transferencia')
			})
		},
	},
}
</script>
<style lang="sass">
.tr-recibir
	&__linea
		margin-bottom: 14px
		padding-bottom: 10px
		border-bottom: 1px solid var(--color-border, #e5e5ea)

	&__datos
		display: flex
		flex-wrap: wrap
		gap: 6px
		margin-bottom: 6px

	&__llego
		display: flex
		align-items: center
		gap: 8px
		margin-bottom: 6px

	&__cantidad
		width: 140px

	&__sobra
		margin: 4px 0 0
		color: var(--color-text-secondary)

	&__acciones
		display: flex
		gap: 8px
		justify-content: flex-end

@media (max-width: 600px)
	.tr-recibir__cantidad
		width: 100%
		font-size: 20px
</style>
