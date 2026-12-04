<template>
	<b-modal
	id="transferencia-resolver"
	:title="'Resolver faltante de la transferencia N° ' + (transfer ? transfer.num : '')"
	hide-footer
	@show="reiniciar">

		<b-alert v-if="error" show variant="danger" data-testid="transferencia-resolver-error">{{ error }}</b-alert>

		<div v-for="linea in pendientes" :key="'pend-' + linea.id" class="tr-resolver__linea" data-testid="transferencia-resolver-linea">

			<div class="tr-resolver__datos">
				<strong>{{ linea.article_name }}</strong>
				<span v-if="linea.lot_code">· Lote {{ linea.lot_code }}</span>
				· Pendiente {{ numero(linea.missing_amount) }}
			</div>

			<div class="tr-resolver__campos">
				<b-form-input v-model="cantidades[linea.id]" type="number" min="0" step="any" size="sm" class="tr-resolver__cantidad" data-testid="transferencia-resolver-cantidad"></b-form-input>
				<b-form-select v-model="tipos[linea.id]" :options="opciones" size="sm" data-testid="transferencia-resolver-tipo"></b-form-select>
				<b-button size="sm" variant="primary" data-testid="transferencia-resolver-confirmar" @click="resolver(linea)">Resolver</b-button>
			</div>

		</div>

		<p v-if="!pendientes.length" class="tr-resolver__vacio">No quedan faltantes pendientes.</p>

	</b-modal>
</template>
<script>
import { mensaje_de_error } from '@/store/unit_transfer'
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Resolución de los faltantes de una transferencia ya recibida: por renglón con faltante, cuánto llegó, cuánto vuelve al origen
	o cuánto es merma (de a partes: lo pendiente baja con cada resolución).

	Props: transfer (detalle con `lines`). Eventos: resuelta.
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
			/* Cantidad y tipo por renglón (clave = id del renglón). */
			cantidades: {},
			tipos: {},
			error: '',
			opciones: [
				{ value: 'llego', text: 'Llegó' },
				{ value: 'devolucion', text: 'Vuelve al origen' },
				{ value: 'merma', text: 'Es merma' },
			],
		}
	},
	computed: {
		/**
		 * @returns {Array} Renglones con faltante pendiente.
		 */
		pendientes() {
			return ((this.transfer && this.transfer.lines) || []).filter(function(linea) {
				return Number(linea.missing_amount) > 0
			})
		},
	},
	methods: {
		/**
		 * @param {Number|String} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * Precarga cada renglón con todo lo pendiente como «Llegó».
		 *
		 * @returns {void}
		 */
		reiniciar() {
			let self = this
			this.error = ''
			this.cantidades = {}
			this.tipos = {}
			this.pendientes.forEach(function(linea) {
				self.$set(self.cantidades, linea.id, linea.missing_amount)
				self.$set(self.tipos, linea.id, 'llego')
			})
		},
		/**
		 * Resuelve (total o parte) el faltante de un renglón.
		 *
		 * @param {Object} linea
		 * @returns {void}
		 */
		resolver(linea) {
			let self = this
			this.error = ''
			let cantidad = Number(this.cantidades[linea.id])
			if (!(cantidad > 0)) {
				this.error = 'La cantidad a resolver tiene que ser mayor a cero.'
				return
			}
			this.$store.dispatch('unit_transfer/resolver_faltante', { id: this.transfer.id, line_id: linea.id, kind: this.tipos[linea.id], amount: cantidad })
			.then(function() {
				self.$bvModal.hide('transferencia-resolver')
				self.$emit('resuelta')
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo resolver el faltante')
			})
		},
	},
}
</script>
<style lang="sass">
.tr-resolver
	&__linea
		margin-bottom: 14px

	&__campos
		display: flex
		gap: 6px
		margin-top: 6px

	&__cantidad
		width: 110px
</style>
