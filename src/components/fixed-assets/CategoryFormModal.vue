<template>
	<b-modal
	id="bienes-rubro"
	:title="rubro ? 'Editar rubro' : 'Nuevo rubro'"
	ok-title="Guardar"
	cancel-title="Cancelar"
	:ok-disabled="enviando"
	@show="al_abrir"
	@ok="guardar">

		<b-alert v-if="error" show variant="danger" data-testid="rubro-error">{{ error }}</b-alert>

		<b-form-group label="Nombre">
			<b-form-input v-model="form.name" maxlength="80" data-testid="rubro-nombre"></b-form-input>
		</b-form-group>
		<b-form-group label="Vida útil sugerida (meses)">
			<b-form-input type="number" min="1" step="1" v-model="form.default_useful_life_months" data-testid="rubro-vida"></b-form-input>
		</b-form-group>

		<!-- Cuentas propias del rubro: solo con Contabilidad y su permiso. Vacío = la cuenta general. -->
		<template v-if="muestra_cuentas && rubro">
			<b-form-group label="Cuenta del bien">
				<b-form-select v-model="form.asset_account_id" :options="opciones_de_cuenta" data-testid="rubro-cuenta-bien"></b-form-select>
			</b-form-group>
			<b-form-group label="Cuenta de amortización acumulada">
				<b-form-select v-model="form.accumulated_account_id" :options="opciones_de_cuenta" data-testid="rubro-cuenta-acumulada"></b-form-select>
			</b-form-group>
			<b-form-group label="Cuenta de amortización del ejercicio">
				<b-form-select v-model="form.expense_account_id" :options="opciones_de_cuenta" data-testid="rubro-cuenta-gasto"></b-form-select>
			</b-form-group>
		</template>

	</b-modal>
</template>
<script>
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Alta y edición de un rubro (`POST api/fixed-assets/categories` / `PUT api/fixed-assets/categories/{id}`). Con
	Contabilidad y el permiso `contabilidad.index` deja elegir las tres cuentas del rubro entre las cuentas
	imputables del plan (`GET api/contabilidad/cuentas`).
*/
export default {
	props: {
		// Rubro a editar (null = alta).
		rubro: {
			type: Object,
			default: null,
		},
		// ¿El comercio usa Contabilidad?
		usa_contabilidad: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			form: { name: '', default_useful_life_months: 60, asset_account_id: null, accumulated_account_id: null, expense_account_id: null },
			/* Cuentas imputables del plan. */
			cuentas: [],
			enviando: false,
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Boolean} ¿Se muestran las cuentas? (extensión de Contabilidad y su permiso)
		 */
		muestra_cuentas() {
			return this.usa_contabilidad && !!this.can('contabilidad.index')
		},
		/**
		 * @returns {Array} Opciones de cuenta ('' = la general).
		 */
		opciones_de_cuenta() {
			let opciones = [{ value: null, text: 'La cuenta general' }]
			this.cuentas.forEach(function(cuenta) {
				opciones.push({ value: cuenta.id, text: cuenta.code + ' ' + cuenta.name })
			})
			return opciones
		},
	},
	methods: {
		/**
		 * Al abrir: llena el formulario con el rubro y pide las cuentas si corresponde.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let self = this
			this.error = ''
			this.form = {
				name: this.rubro ? this.rubro.name : '',
				default_useful_life_months: this.rubro ? this.rubro.default_useful_life_months : 60,
				asset_account_id: this.rubro ? (this.rubro.asset_account_id || null) : null,
				accumulated_account_id: this.rubro ? (this.rubro.accumulated_account_id || null) : null,
				expense_account_id: this.rubro ? (this.rubro.expense_account_id || null) : null,
			}
			if (this.muestra_cuentas && this.rubro && !this.cuentas.length) {
				this.$api.get('contabilidad/cuentas', { skip_global_error_event: true, skip_global_validation_toast: true })
				.then(function(res) {
					self.cuentas = (res.data.models || []).filter(function(cuenta) {
						return cuenta.is_postable && cuenta.is_active
					})
				})
				.catch(function(err) {
					console.log(err)
				})
			}
		},
		/**
		 * Guarda el rubro. No cierra el modal si la API devuelve un error.
		 *
		 * @param {Object} evento Evento de b-modal.
		 * @returns {void}
		 */
		guardar(evento) {
			let self = this
			evento.preventDefault()
			let nombre = String(this.form.name || '').trim()
			if (nombre === '') {
				this.error = 'Poné el nombre del rubro.'
				return
			}
			let cuerpo = { name: nombre, default_useful_life_months: Number(this.form.default_useful_life_months) }
			if (this.muestra_cuentas && this.rubro) {
				cuerpo.asset_account_id = this.form.asset_account_id
				cuerpo.accumulated_account_id = this.form.accumulated_account_id
				cuerpo.expense_account_id = this.form.expense_account_id
			}
			this.error = ''
			this.enviando = true
			this.$store.commit('auth/setMessage', 'Guardando el rubro')
			this.$store.commit('auth/setLoading', true)
			let opciones = { skip_global_error_event: true, skip_global_validation_toast: true }
			let pedido = this.rubro
				? this.$api.put('fixed-assets/categories/' + this.rubro.id, cuerpo, opciones)
				: this.$api.post('fixed-assets/categories', cuerpo, opciones)
			pedido
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.$emit('guardado')
				self.$bvModal.hide('bienes-rubro')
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
