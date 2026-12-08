<template>
	<b-modal
	id="bienes-formulario"
	size="lg"
	:title="bien ? 'Editar bien de uso' : 'Nuevo bien de uso'"
	ok-title="Guardar"
	cancel-title="Cancelar"
	:ok-disabled="enviando"
	@show="al_abrir"
	@ok="guardar">

		<b-alert v-if="errores.length" show variant="danger" data-testid="bien-errores">
			<div v-for="texto in errores" :key="texto">{{ texto }}</div>
		</b-alert>

		<div class="bien-form">
			<b-form-group label="Nombre" class="bien-form__campo">
				<b-form-input v-model="form.name" maxlength="120" data-testid="bien-nombre"></b-form-input>
			</b-form-group>
			<b-form-group label="Identificación (patente, n.º de serie)" class="bien-form__campo">
				<b-form-input v-model="form.identification" maxlength="60" data-testid="bien-identificacion"></b-form-input>
			</b-form-group>
			<b-form-group label="Rubro" class="bien-form__campo">
				<b-form-select v-model="form.fixed_asset_category_id" :options="opciones_de_rubro" data-testid="bien-rubro" @change="al_elegir_rubro"></b-form-select>
			</b-form-group>
			<b-form-group label="Fecha de alta" class="bien-form__campo">
				<b-form-input type="date" v-model="form.acquired_at" data-testid="bien-alta"></b-form-input>
			</b-form-group>
			<b-form-group label="Valor de origen" class="bien-form__campo">
				<b-form-input type="number" min="0" step="0.01" v-model="form.origin_value" data-testid="bien-origen"></b-form-input>
			</b-form-group>
			<b-form-group label="Vida útil (meses)" class="bien-form__campo">
				<b-form-input type="number" min="1" step="1" v-model="form.useful_life_months" data-testid="bien-vida"></b-form-input>
			</b-form-group>
			<b-form-group label="Valor residual" class="bien-form__campo">
				<b-form-input type="number" min="0" step="0.01" v-model="form.residual_value" data-testid="bien-residual"></b-form-input>
			</b-form-group>
			<b-form-group label="Cuota mensual (lineal)" class="bien-form__campo">
				<div class="bien-form__cuota" data-testid="bien-cuota">{{ cuota }}</div>
			</b-form-group>
		</div>

		<b-form-group label="Notas">
			<b-form-textarea v-model="form.notes" rows="2" data-testid="bien-notas"></b-form-textarea>
		</b-form-group>

		<!-- El servidor frena los cambios económicos si el bien tiene amortizaciones en un período cerrado. -->
		<p class="bien-form__ayuda">
			El mes de alta se amortiza completo. Al editar valores, fechas o rubro se recalculan las cuotas ya registradas.
		</p>

	</b-modal>
</template>
<script>
import { armar_payload_bien, cuota_mensual, validar_bien } from '@/utils/bienes_de_uso'
import { formatear_numero, mensaje_de_error } from '@/utils/formulas_produccion'

/** Formulario vacío de un alta. */
function formulario_vacio() {
	return {
		name: '',
		identification: '',
		fixed_asset_category_id: null,
		acquired_at: '',
		origin_value: '',
		useful_life_months: '',
		residual_value: '',
		notes: '',
	}
}

/*
	Alta y edición de un bien de uso (`POST api/fixed-assets` / `PUT api/fixed-assets/{id}`). Valida local con los
	mismos textos de la API y muestra la cuota mensual calculada en vivo.
*/
export default {
	props: {
		// Renglón del listado a editar (null = alta).
		bien: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			form: formulario_vacio(),
			/* Rubros del comercio (con su vida útil sugerida). */
			rubros: [],
			errores: [],
			enviando: false,
		}
	},
	computed: {
		/**
		 * @returns {Array} Opciones del selector de rubros.
		 */
		opciones_de_rubro() {
			let opciones = [{ value: null, text: 'Elegí un rubro' }]
			this.rubros.forEach(function(rubro) {
				opciones.push({ value: rubro.id, text: rubro.name })
			})
			return opciones
		},
		/**
		 * @returns {String} Cuota mensual calculada con lo cargado.
		 */
		cuota() {
			return formatear_numero(cuota_mensual(this.form.origin_value, this.form.residual_value, this.form.useful_life_months), 2, 2)
		},
	},
	methods: {
		/**
		 * Al abrir: vacía el formulario o lo llena con el bien (con sus notas, que no vienen en el listado) y
		 * pide los rubros.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			let self = this
			this.errores = []
			this.form = formulario_vacio()
			this.cargar_rubros()
			if (!this.bien) {
				return
			}
			this.form = {
				name: this.bien.name,
				identification: this.bien.identification || '',
				fixed_asset_category_id: this.bien.fixed_asset_category_id,
				acquired_at: String(this.bien.acquired_at).substring(0, 10),
				origin_value: this.bien.origin_value,
				useful_life_months: this.bien.useful_life_months,
				residual_value: this.bien.residual_value,
				notes: '',
			}
			this.$api.get('fixed-assets/' + this.bien.id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.form.notes = res.data.model.notes || ''
			})
			.catch(function(err) {
				console.log(err)
			})
		},
		/**
		 * Pide los rubros.
		 *
		 * @returns {void}
		 */
		cargar_rubros() {
			let self = this
			this.$api.get('fixed-assets/categories', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.rubros = res.data.models || []
			})
			.catch(function(err) {
				console.log(err)
			})
		},
		/**
		 * En un alta, el rubro propone su vida útil sugerida (si todavía no se escribió una).
		 *
		 * @param {Number} id Rubro elegido.
		 * @returns {void}
		 */
		al_elegir_rubro(id) {
			if (this.bien || this.form.useful_life_months) {
				return
			}
			let elegido = this.rubros.filter(function(rubro) {
				return rubro.id == id
			})[0]
			if (elegido) {
				this.form.useful_life_months = elegido.default_useful_life_months
			}
		},
		/**
		 * Valida y guarda. No cierra el modal si hay errores.
		 *
		 * @param {Object} evento Evento de b-modal.
		 * @returns {void}
		 */
		guardar(evento) {
			let self = this
			evento.preventDefault()
			this.errores = validar_bien(this.form)
			if (this.errores.length) {
				return
			}
			this.enviando = true
			this.$store.commit('auth/setMessage', 'Guardando el bien de uso')
			this.$store.commit('auth/setLoading', true)
			let payload = armar_payload_bien(this.form)
			let pedido = this.bien
				? this.$api.put('fixed-assets/' + this.bien.id, payload, { skip_global_error_event: true, skip_global_validation_toast: true })
				: this.$api.post('fixed-assets', payload, { skip_global_error_event: true, skip_global_validation_toast: true })
			pedido
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.$emit('guardado')
				self.$bvModal.hide('bienes-formulario')
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.enviando = false
				self.errores = [mensaje_de_error(err)]
			})
		},
	},
}
</script>
<style lang="sass">
.bien-form
	display: flex
	flex-wrap: wrap
	gap: 0 16px

	&__campo
		flex: 1 1 220px

	&__cuota
		padding: 6px 0
		font-weight: 600

	&__ayuda
		color: var(--color-text-secondary)
		font-size: .85rem
</style>
