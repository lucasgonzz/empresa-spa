<template>
	<b-modal
	id="bienes-amortizar"
	title="Amortizar hasta…"
	ok-title="Amortizar"
	cancel-title="Cancelar"
	:ok-disabled="enviando"
	@show="al_abrir"
	@ok="amortizar">

		<p class="bienes-amortizar__ayuda">
			Registra las cuotas de amortización que faltan de todos los bienes hasta el mes elegido. Se puede repetir
			sin miedo: no duplica nada. Nunca incluye el mes en curso.
		</p>

		<b-form-group label="Hasta el mes">
			<b-form-select v-model="periodo" :options="opciones" data-testid="amortizar-periodo"></b-form-select>
		</b-form-group>

		<b-alert v-if="error" show variant="danger" data-testid="amortizar-error">{{ error }}</b-alert>
		<b-alert v-if="resultado !== null" show variant="success" data-testid="amortizar-resultado">{{ resultado }}</b-alert>

	</b-modal>
</template>
<script>
import { etiqueta_de_periodo, meses_para_amortizar } from '@/utils/bienes_de_uso'
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Modal "Amortizar hasta…": `POST api/fixed-assets/depreciate {period}`. Misma lógica que el comando mensual.
*/
export default {
	data() {
		return {
			/* Mes elegido ('AAAA-MM'). */
			periodo: '',
			/* Meses elegibles (los 24 anteriores al actual). */
			opciones: [],
			enviando: false,
			error: '',
			/* Texto del resultado (null = todavía no se amortizó). */
			resultado: null,
		}
	},
	methods: {
		/**
		 * Arma las opciones con los meses anteriores al actual y deja elegido el último.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let ahora = new Date()
			let mes = ahora.getMonth() + 1
			let hoy = ahora.getFullYear() + '-' + (mes < 10 ? '0' + mes : mes) + '-01'
			this.opciones = meses_para_amortizar(hoy, 24).map(function(periodo) {
				return { value: periodo, text: etiqueta_de_periodo(periodo) }
			})
			this.periodo = this.opciones[0].value
			this.error = ''
			this.resultado = null
		},
		/**
		 * Pide la amortización. No cierra el modal: muestra cuántas cuotas se crearon.
		 *
		 * @param {Object} evento Evento de b-modal (se frena el cierre).
		 * @returns {void}
		 */
		amortizar(evento) {
			let self = this
			evento.preventDefault()
			this.error = ''
			this.enviando = true
			this.$store.commit('auth/setMessage', 'Amortizando los bienes de uso')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('fixed-assets/depreciate', { period: this.periodo }, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				let creadas = res.data.created
				self.resultado = creadas == 0 ? 'Ya estaba todo amortizado hasta ese mes.' : 'Se registraron ' + creadas + ' cuota(s) de amortización.'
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
	},
}
</script>
<style lang="sass">
.bienes-amortizar
	&__ayuda
		color: var(--color-text-secondary)
</style>
