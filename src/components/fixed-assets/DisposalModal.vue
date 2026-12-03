<template>
	<b-modal
	id="bienes-baja"
	:title="bien ? (bien.disposed_at ? 'Baja de ' : 'Dar de baja: ') + bien.name : 'Baja de un bien'"
	ok-title="Confirmar"
	cancel-title="Cancelar"
	:ok-disabled="enviando || !!(bien && bien.disposed_at)"
	@show="al_abrir"
	@ok="confirmar">

		<template v-if="bien">

			<b-alert v-if="errores.length" show variant="danger" data-testid="baja-errores">
				<div v-for="texto in errores" :key="texto">{{ texto }}</div>
			</b-alert>

			<!-- Un bien ya dado de baja solo permite anularla. -->
			<template v-if="bien.disposed_at">
				<p data-testid="baja-ya-dada">{{ etiqueta }} el {{ fecha_corta(bien.disposed_at) }}.</p>
				<b-button variant="outline-danger" size="sm" :disabled="enviando" data-testid="baja-anular" @click="anular">Anular baja</b-button>
			</template>

			<template v-else>
				<b-form-group label="Qué pasó">
					<b-form-radio-group v-model="form.type" :options="opciones_de_tipo" data-testid="baja-tipo" @change="calcular"></b-form-radio-group>
				</b-form-group>
				<b-form-group label="Fecha">
					<b-form-input type="date" v-model="form.date" :max="hoy()" data-testid="baja-fecha" @change="calcular"></b-form-input>
				</b-form-group>
				<b-form-group v-if="form.type == 'sale'" label="Precio de venta (neto)">
					<b-form-input type="number" min="0" step="0.01" v-model="form.price" data-testid="baja-precio" @change="calcular"></b-form-input>
				</b-form-group>
				<b-form-group label="Nota">
					<b-form-textarea v-model="form.notes" rows="2" data-testid="baja-nota"></b-form-textarea>
				</b-form-group>

				<!-- Vista previa que calcula la API: amortizado, valor de libro y resultado. -->
				<div v-if="vista_previa" class="baja-previa" data-testid="baja-previa">
					<div>Amortizado a la fecha: <strong>{{ importe(vista_previa.accumulated) }}</strong></div>
					<div>Valor de libro: <strong>{{ importe(vista_previa.book_value) }}</strong></div>
					<div :class="vista_previa.result < 0 ? 'baja-previa__perdida' : 'baja-previa__ganancia'">
						{{ vista_previa.result < 0 ? 'Pérdida' : 'Ganancia' }}: <strong>{{ importe(Math.abs(vista_previa.result)) }}</strong>
					</div>
				</div>
				<p class="baja-previa__ayuda">
					El cobro del precio se registra aparte (asiento manual o movimiento de caja).
				</p>
			</template>

		</template>

	</b-modal>
</template>
<script>
import { armar_payload_baja, etiqueta_estado, validar_baja } from '@/utils/bienes_de_uso'
import { formatear_numero, mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Baja o venta de un bien: muestra la vista previa de la API (amortizado, valor de libro y ganancia o pérdida) y
	confirma con `POST api/fixed-assets/{id}/dispose`; un bien ya dado de baja ofrece anularla
	(`POST api/fixed-assets/{id}/undo-disposal`).
*/
export default {
	props: {
		// Renglón del listado elegido (null = ninguno).
		bien: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			form: { date: '', type: 'sale', price: '', notes: '' },
			vista_previa: null,
			errores: [],
			enviando: false,
			opciones_de_tipo: [
				{ value: 'sale', text: 'Venta' },
				{ value: 'write_off', text: 'Baja (rotura, descarte)' },
			],
		}
	},
	computed: {
		/**
		 * @returns {String} Estado del bien dado de baja.
		 */
		etiqueta() {
			return etiqueta_estado(this.bien)
		},
	},
	methods: {
		/**
		 * @returns {String} Hoy como 'AAAA-MM-DD' (fecha local).
		 */
		hoy() {
			let ahora = new Date()
			let mes = ahora.getMonth() + 1
			let dia = ahora.getDate()
			return ahora.getFullYear() + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (dia < 10 ? '0' + dia : dia)
		},
		/**
		 * Deja el formulario con la fecha de hoy y sin vista previa.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let ahora = new Date()
			let mes = ahora.getMonth() + 1
			let dia = ahora.getDate()
			this.form = {
				date: ahora.getFullYear() + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (dia < 10 ? '0' + dia : dia),
				type: 'sale',
				price: '',
				notes: '',
			}
			this.vista_previa = null
			this.errores = []
			this.calcular()
		},
		/**
		 * Pide la vista previa a la API con lo cargado (si hay fecha y, en una venta, precio).
		 *
		 * @returns {void}
		 */
		calcular() {
			let self = this
			if (!this.bien || this.bien.disposed_at || !this.form.date || (this.form.type == 'sale' && this.form.price === '')) {
				this.vista_previa = null
				return
			}
			let params = { date: this.form.date, type: this.form.type }
			if (this.form.type == 'sale') {
				params.price = this.form.price
			}
			this.$api.get('fixed-assets/' + this.bien.id + '/disposal-preview', { params: params, skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.vista_previa = res.data
				self.errores = []
			})
			.catch(function(err) {
				console.log(err)
				self.vista_previa = null
				self.errores = [mensaje_de_error(err)]
			})
		},
		/**
		 * Valida y confirma la baja. No cierra el modal si hay errores.
		 *
		 * @param {Object} evento Evento de b-modal.
		 * @returns {void}
		 */
		confirmar(evento) {
			evento.preventDefault()
			this.errores = validar_baja(this.form, this.bien, this.hoy())
			if (this.errores.length) {
				return
			}
			this.enviar('fixed-assets/' + this.bien.id + '/dispose', armar_payload_baja(this.form), 'Dando de baja el bien de uso')
		},
		/**
		 * Anula la baja del bien.
		 *
		 * @returns {void}
		 */
		anular() {
			this.enviar('fixed-assets/' + this.bien.id + '/undo-disposal', {}, 'Anulando la baja del bien de uso')
		},
		/**
		 * Manda un pedido de baja o anulación y cierra el modal si salió bien.
		 *
		 * @param {String} ruta
		 * @param {Object} cuerpo
		 * @param {String} mensaje Texto del indicador de carga.
		 * @returns {void}
		 */
		enviar(ruta, cuerpo, mensaje) {
			let self = this
			this.enviando = true
			this.$store.commit('auth/setMessage', mensaje)
			this.$store.commit('auth/setLoading', true)
			this.$api.post(ruta, cuerpo, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.$emit('guardado')
				self.$bvModal.hide('bienes-baja')
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.errores = [mensaje_de_error(err)]
			})
		},
		importe(valor) {
			return formatear_numero(valor, 2, 2)
		},
		fecha_corta(fecha) {
			let partes = String(fecha || '').substring(0, 10).split('-')
			return partes.length == 3 ? partes[2] + '/' + partes[1] + '/' + partes[0] : ''
		},
	},
}
</script>
<style lang="sass">
.baja-previa
	padding: 10px 12px
	margin-bottom: 8px
	border-radius: 8px
	background: var(--color-surface-secondary, #f4f5f7)

	&__perdida
		color: #a33a3a

	&__ganancia
		color: #2b6b3d

	&__ayuda
		color: var(--color-text-secondary)
		font-size: .85rem
</style>
