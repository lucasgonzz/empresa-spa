<template>
<div class="third-party-form">

	<!-- Mensaje de la API (422) cuando rechaza el guardado. -->
	<b-alert
	:show="!!mensaje_api"
	variant="danger"
	class="third-party-form__aviso"
	data-testid="tercero-error-api">
		{{ mensaje_api }}
	</b-alert>

	<b-form-group
	label="Tipo de documento"
	:state="estado('doc_type')"
	:invalid-feedback="errores.doc_type">
		<b-form-select
		v-model="datos.doc_type"
		:options="tipos_de_documento"
		:state="estado('doc_type')"
		data-testid="tercero-doc-type"></b-form-select>
	</b-form-group>

	<!-- El número de documento y, sólo con CUIT, la búsqueda en ARCA (debajo del número en teléfono). -->
	<b-form-group
	label="Número de documento"
	:state="estado('doc_number')"
	:invalid-feedback="errores.doc_number">
		<div class="third-party-form__documento">
			<b-form-input
			v-model="datos.doc_number"
			inputmode="numeric"
			placeholder="Sin guiones"
			:state="estado('doc_number')"
			data-testid="tercero-doc-number"></b-form-input>
			<b-button
			v-if="es_cuit"
			variant="outline-primary"
			class="third-party-form__buscar"
			:disabled="buscando"
			data-testid="tercero-buscar-arca"
			@click="buscar_en_arca">
				Buscar en ARCA
			</b-button>
		</div>
	</b-form-group>

	<b-form-group
	label="Razón social o nombre"
	:state="estado('name')"
	:invalid-feedback="errores.name">
		<b-form-input
		v-model="datos.name"
		:state="estado('name')"
		data-testid="tercero-name"></b-form-input>
	</b-form-group>

	<b-form-group
	label="Condición frente al IVA"
	:state="estado('iva_condition_id')"
	:invalid-feedback="errores.iva_condition_id">
		<b-form-select
		v-model="datos.iva_condition_id"
		:options="getOptions({key: 'iva_condition_id', text: 'Condicion IVA'})"
		:state="estado('iva_condition_id')"
		data-testid="tercero-iva"></b-form-select>
	</b-form-group>

	<b-form-group label="Domicilio (opcional)">
		<b-form-input
		v-model="datos.address"
		data-testid="tercero-address"></b-form-input>
	</b-form-group>

	<b-form-group
	label="Email (opcional)"
	:state="estado('email')"
	:invalid-feedback="errores.email">
		<b-form-input
		v-model="datos.email"
		type="email"
		:state="estado('email')"
		data-testid="tercero-email"></b-form-input>
	</b-form-group>

	<div class="third-party-form__pie">
		<b-button
		v-if="puede_volver"
		variant="outline-secondary"
		@click="$emit('volver')">
			Volver a la lista
		</b-button>
		<btn-loader
		class="third-party-form__guardar"
		text="Guardar y usar"
		:loader="guardando"
		data-testid="tercero-guardar"
		@clicked="guardar"></btn-loader>
	</div>

</div>
</template>
<script>
import BtnLoader from '@/common-vue/components/BtnLoader'
import { TIPOS_DE_DOCUMENTO, validar_tercero, tercero_desde_arca } from '@/utils/billing_third_party'

export default {
	components: {
		BtnLoader,
	},
	props: {
		// Cliente dueño de los terceros (el alta cuelga de él).
		// OJO: no se llama `client` porque existe un computed GLOBAL `client` (cliente de Vender,
		// mixin global) que en Vue 2 tapa al prop y lo deja en null fuera de Vender.
		sale_client: {
			type: Object,
			required: true,
		},
		// Tercero a editar; null = alta de uno nuevo.
		tercero: {
			type: Object,
			default: null,
		},
		// true si hay una lista a la que volver (con la lista vacía el formulario es lo único).
		puede_volver: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			// Campos del formulario. Un tercero en edición los precarga.
			datos: this.datos_iniciales(),
			// Errores locales por campo (los de validar_tercero).
			errores: {},
			// true después del primer intento de guardar: recién ahí se marcan los campos en rojo.
			intento: false,
			// Mensaje del 422 de la API.
			mensaje_api: '',
			// true mientras corre el POST/PUT.
			guardando: false,
			// true mientras corre la búsqueda en ARCA.
			buscando: false,
		}
	},
	computed: {
		/**
		 * Opciones del tipo de documento (CUIT, CUIL, DNI) sin la opción «Seleccione» genérica.
		 *
		 * @returns {Array}
		 */
		tipos_de_documento() {
			return [{ value: null, text: 'Seleccione tipo de documento' }].concat(TIPOS_DE_DOCUMENTO)
		},
		/**
		 * La búsqueda en ARCA sólo existe para CUIT.
		 *
		 * @returns {Boolean}
		 */
		es_cuit() {
			return Number(this.datos.doc_type) == 80
		},
	},
	methods: {
		/**
		 * Campos iniciales: los del tercero que se edita o vacíos para un alta.
		 *
		 * @returns {Object}
		 */
		datos_iniciales() {
			if (this.tercero) {
				return {
					doc_type: Number(this.tercero.doc_type),
					doc_number: this.tercero.doc_number,
					name: this.tercero.name,
					iva_condition_id: this.tercero.iva_condition_id,
					address: this.tercero.address || '',
					email: this.tercero.email || '',
				}
			}
			return { doc_type: 80, doc_number: '', name: '', iva_condition_id: 0, address: '', email: '' }
		},
		/**
		 * Estado de validación de un campo para Bootstrap: false con error (sólo tras intentar
		 * guardar), null en el resto.
		 *
		 * @param {String} campo
		 * @returns {Boolean|null}
		 */
		estado(campo) {
			if (this.intento && this.errores[campo]) {
				return false
			}
			return null
		},
		/**
		 * Consulta el padrón de ARCA por CUIT (la misma consulta que usa el alta de clientes) y
		 * precarga razón social, condición IVA y domicilio.
		 */
		buscar_en_arca() {
			let self = this
			let digitos = String(this.datos.doc_number || '').replace(/\D/g, '')

			if (digitos.length != 11) {
				this.$toast.error('Escribí el CUIT completo (11 números) para buscarlo en ARCA')
				return
			}

			this.buscando = true
			this.$store.commit('auth/setMessage', 'Consultando a ARCA')
			this.$store.commit('auth/setLoading', true)

			this.$api.get('client/get-afip-information-by-cuit/' + encodeURIComponent(digitos))
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.buscando = false

				if (res.data.hubo_un_error) {
					self.$toast.error('ARCA dice: ' + res.data.error, { duration: 7000 })
					return
				}

				let desde_arca = tercero_desde_arca(res.data.afip_data)
				self.datos.name = desde_arca.name
				self.datos.iva_condition_id = desde_arca.iva_condition_id
				self.datos.address = desde_arca.address || ''
			})
			.catch(() => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.buscando = false
				self.$toast.error('Error al buscar en ARCA')
			})
		},
		/**
		 * Valida y guarda el tercero (alta o edición) y lo deja elegido. Muestra los errores locales
		 * o el mensaje del 422 de la API.
		 */
		guardar() {
			let self = this

			this.intento = true
			this.mensaje_api = ''

			let resultado = validar_tercero(this.datos)
			this.errores = resultado.errores
			if (!resultado.valido) {
				return
			}

			// El documento va sin guiones ni espacios; los opcionales vacíos van como null.
			let cuerpo = {
				doc_type: Number(this.datos.doc_type),
				doc_number: String(this.datos.doc_number).replace(/\D/g, ''),
				name: String(this.datos.name).trim(),
				iva_condition_id: Number(this.datos.iva_condition_id),
				address: this.datos.address ? String(this.datos.address).trim() : null,
				email: this.datos.email ? String(this.datos.email).trim() : null,
			}

			// Guarda temprana: un alta sin cliente no hace el pedido ni prende el indicador global.
			if (!this.tercero && (!this.sale_client || !this.sale_client.id)) {
				this.mensaje_api = 'No se pudo identificar al cliente de la venta.'
				return
			}

			this.guardando = true
			this.$store.commit('auth/setMessage', 'Guardando el tercero')
			this.$store.commit('auth/setLoading', true)

			let pedido
			if (this.tercero) {
				pedido = this.$api.put('billing-third-parties/' + this.tercero.id, cuerpo)
			} else {
				pedido = this.$api.post('client/' + this.sale_client.id + '/billing-third-parties', cuerpo)
			}

			pedido
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.guardando = false

				self.$emit('guardado', res.data.model)
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.guardando = false

				if (err.response && err.response.data && err.response.data.message) {
					self.mensaje_api = err.response.data.message
					return
				}
				self.mensaje_api = 'No se pudo guardar el tercero. Probá de nuevo.'
			})
		},
	},
}
</script>
<style lang="sass">
.third-party-form
	&__aviso
		font-size: 0.85rem

	&__documento
		display: flex
		gap: 8px

	&__buscar
		flex-shrink: 0
		white-space: nowrap

	&__pie
		display: flex
		align-items: center
		justify-content: space-between
		gap: 10px
		margin-top: 8px

	&__guardar
		margin-left: auto

	.form-group
		margin-bottom: 14px

	.form-control,
	.custom-select
		min-height: var(--toolbar-control-h)
		height: auto
		padding: 0.25rem 0.7rem
		font-size: 0.95rem
		border: 1px solid var(--color-border)
		border-radius: 10px
		box-shadow: none

	legend, label
		font-size: 0.8rem
		font-weight: 600
		color: var(--color-text-secondary)
		margin-bottom: 4px

// En teléfono «Buscar en ARCA» baja debajo del número y el formulario queda en una columna.
@media (max-width: 576px)
	.third-party-form__documento
		flex-direction: column

	.third-party-form__buscar
		width: 100%
