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

	<!-- El número de documento y, a su lado en la misma fila, la búsqueda en ARCA (CUIT, CUIL o DNI). Enter también busca. -->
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
			data-testid="tercero-doc-number"
			@keydown.enter.prevent="buscar_en_arca"></b-form-input>
			<b-button
			variant="outline-primary"
			class="btn-modulo third-party-form__buscar"
			:disabled="buscando"
			data-testid="tercero-buscar-arca"
			@click="buscar_en_arca">
				<i class="bi bi-search"></i>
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
			Volver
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
import {
	TIPOS_DE_DOCUMENTO,
	validar_tercero,
	tipo_de_documento_por_digitos,
	aplicar_arca_al_formulario,
	cuerpo_para_guardar_tercero,
} from '@/utils/billing_third_party'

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
		// true si hay una pantalla a la que volver (la lista con el buscador de clientes).
		puede_volver: {
			type: Boolean,
			default: false,
		},
		// Datos iniciales de un ALTA que vienen del buscador de clientes o de ARCA
		// ({doc_type, doc_number, name, iva_condition_id, address, email}); null = alta vacía.
		precarga: {
			type: Object,
			default: null,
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
	},
	methods: {
		/**
		 * Campos iniciales: los del tercero que se edita, los de la precarga de un alta (cliente del
		 * sistema o ARCA) o vacíos para un alta a mano.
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
			let vacios = { doc_type: 80, doc_number: '', name: '', iva_condition_id: 0, address: '', email: '' }
			if (this.precarga) {
				return Object.assign(vacios, this.precarga)
			}
			return vacios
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
		 * Consulta el padrón de ARCA con el número escrito, sea CUIT, CUIL (11 números) o DNI (7 u 8), y
		 * precarga el documento, la razón social, la condición IVA y el domicilio. Se dispara con el botón
		 * y con Enter en el número. Si ya hay una búsqueda en curso no hace nada (Enter repetido).
		 *
		 * @returns {Promise|undefined} La consulta, para poder esperarla en los tests.
		 */
		buscar_en_arca() {
			let self = this

			// Un Enter repetido no dispara una segunda consulta mientras corre la primera.
			if (this.buscando) {
				return
			}

			// Sólo los dígitos: el usuario puede escribir el CUIT con guiones.
			let digitos = String(this.datos.doc_number || '').replace(/\D/g, '')

			if (!tipo_de_documento_por_digitos(digitos)) {
				this.$toast.error('Escribí un CUIT o CUIL (11 números) o un DNI (7 u 8 números) para buscarlo en ARCA')
				return
			}

			this.buscando = true
			this.$store.commit('auth/setMessage', 'Consultando a ARCA')
			this.$store.commit('auth/setLoading', true)

			return this.$api.get('client/get-afip-information-by-cuit/' + encodeURIComponent(digitos))
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.buscando = false

				if (res.data.hubo_un_error) {
					self.$toast.error('ARCA dice: ' + res.data.error, { duration: 7000 })
					return
				}

				// Con un DNI, ARCA devuelve el CUIT real: el tercero pasa a CUIT.
				self.datos = aplicar_arca_al_formulario(self.datos, res.data.afip_data, digitos)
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
			let cuerpo = cuerpo_para_guardar_tercero(this.datos)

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

	// Número y botón siempre en la misma fila (también en teléfono). La forma del botón la da
	// btn-modulo y la del input src/sass/_inputs.sass: acá sólo se reparte el ancho.
	&__documento
		display: flex
		align-items: center
		gap: 8px

		.form-control
			flex: 1 1 auto
			min-width: 0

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

	// Los inputs y selects toman la forma global de src/sass/_inputs.sass (regla de controles del 9/12).

	legend, label
		font-size: 0.8rem
		font-weight: 600
		color: var(--color-text-secondary)
		margin-bottom: 4px
</style>
