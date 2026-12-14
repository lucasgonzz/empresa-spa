<template>
<div class="third-party-payer" data-testid="pago-tercero">

	<!--
		Tercero ya elegido: se muestra quién pagó y se puede cambiar.
	-->
	<div
	v-if="value"
	class="third-party-payer__elegido"
	data-testid="pago-tercero-elegido">
		<span class="third-party-payer__chip">Pagó: {{ etiqueta }}</span>
		<b-button
		size="sm"
		variant="outline-secondary"
		@click="$emit('input', null)">Cambiar</b-button>
	</div>

	<template v-else>

		<!--
			Buscador de clientes del sistema (sin crear nada con el texto escrito: save_if_not_exist=false).
			Con un texto que no es cliente, search-component emite setSelected con model null y la query, y
			acá se decide si se consulta ARCA. El id es único por instancia porque en Vender hay dos
			modales de pago montados.
		-->
		<search-component
		:key="buscador_clave"
		:id="buscador_id"
		model_name="client"
		:prop="{text: 'Cliente', key: 'client_id'}"
		:model="null"
		:props_to_filter="['num', 'name', 'dni', 'cuit']"
		:props_to_send_to_api="props_de_busqueda"
		search_from_api
		:show_btn_create="false"
		:save_if_not_exist="false"
		emit_selected_with_null
		tax_id_afip_lookup_on_second_enter
		placeholder="Buscar cliente, CUIT o DNI"
		input_icon="icon-user-o"
		@setSelected="al_elegir"
		@requestClientAfipLookup="al_pedir_arca"></search-component>

		<p class="third-party-payer__ayuda">
			Si no está cargado, escribí su CUIT o DNI y presioná Enter para traer los datos de ARCA.
		</p>

		<!-- Datos que devolvió ARCA para un documento que no es cliente: se crea sólo con confirmación. -->
		<div
		v-if="propuesta_de_arca"
		class="third-party-payer__arca"
		data-testid="pago-tercero-arca">
			<p class="third-party-payer__arca-nombre">{{ nombre_de_arca }}</p>
			<p class="third-party-payer__arca-datos">
				{{ documento_de_arca }} · {{ propuesta_de_arca.afip_data.condicion_iva || 'Sin condición de IVA' }}
			</p>
			<btn-loader
			@clicked="crear_cliente_desde_arca"
			:loader="creando"
			text="Crear cliente y usar"></btn-loader>
		</div>

	</template>

</div>
</template>
<script>
import BtnLoader from '@/common-vue/components/BtnLoader'
import { propiedades_de_cliente_desde_arca, nombre_desde_arca } from '@/utils/datos_de_arca_en_cliente'
import {
	third_party_error,
	third_party_label,
	document_digits_kind,
	client_body_from_properties,
	third_party_search_params,
} from '@/utils/third_party_payment'
import client_model from '@/models/client'

export default {
	name: 'ThirdPartyPayer',
	components: {
		BtnLoader,
		SearchComponent: () => import('@/common-vue/components/search/Index'),
	},
	props: {
		// Cliente tercero elegido (v-model). null = ninguno.
		// OJO: no usar los nombres `client` ni `from_model`: hay computeds globales que los tapan.
		value: {
			type: Object,
			default: null,
		},
		// Id del cliente dueño de la cuenta corriente (no puede ser su propio tercero).
		account_client_id: {
			type: Number,
			default: null,
		},
	},
	data() {
		return {
			// Datos de ARCA {afip_data, digitos} esperando que el usuario confirme la creación.
			propuesta_de_arca: null,
			// true mientras corre la consulta a ARCA.
			consultando: false,
			// true mientras corre el POST que crea el cliente.
			creando: false,
			// Props de búsqueda que pisan las del buscador general embebido (nombre, CUIT, DNI...), para que
			// un cliente ya cargado se encuentre sin importar la preferencia de búsqueda guardada del usuario.
			props_de_busqueda: third_party_search_params(),
			// Clave del search-component: al cambiar se vuelve a montar y se limpia su chip interno.
			buscador_clave: 0,
		}
	},
	computed: {
		/**
		 * Id del buscador, único por instancia (hay dos modales de pago montados en Vender).
		 *
		 * @returns {String}
		 */
		buscador_id() {
			return 'pago_tercero_cliente_' + this._uid
		},
		/**
		 * Texto del tercero elegido.
		 *
		 * @returns {String}
		 */
		etiqueta() {
			return third_party_label(this.value)
		},
		/**
		 * Nombre que informó ARCA.
		 *
		 * @returns {String}
		 */
		nombre_de_arca() {
			return this.propuesta_de_arca ? nombre_desde_arca(this.propuesta_de_arca.afip_data) : ''
		},
		/**
		 * «CUIT n» o «DNI n» de la propuesta de ARCA.
		 *
		 * @returns {String}
		 */
		documento_de_arca() {
			if (!this.propuesta_de_arca) {
				return ''
			}
			let tipo = document_digits_kind(this.propuesta_de_arca.digitos) == 'dni' ? 'DNI' : 'CUIT'
			return tipo + ' ' + this.propuesta_de_arca.digitos
		},
	},
	methods: {
		/**
		 * Usa un cliente existente como tercero, salvo que sea el mismo de la cuenta.
		 *
		 * @param {Object} cliente Cliente del sistema.
		 * @returns {void}
		 */
		usar_cliente(cliente) {
			let motivo = third_party_error(true, cliente, this.account_client_id)
			if (motivo) {
				this.$toast.error(motivo)
				// El search-component dejó su chip con el cliente rechazado: se lo vuelve a montar limpio.
				this.buscador_clave++
				return
			}
			this.propuesta_de_arca = null
			this.$emit('input', cliente)
		},
		/**
		 * El search-component emitió una selección. Con cliente se lo usa; sin cliente (Enter sin
		 * resultados) se mira lo escrito: CUIT o DNI consulta ARCA, otro texto avisa, vacío no hace nada.
		 *
		 * @param {Object} seleccion {model, query}.
		 * @returns {Promise|undefined}
		 */
		al_elegir(seleccion) {
			if (seleccion.model) {
				this.usar_cliente(seleccion.model)
				return
			}
			let texto = String(seleccion.query || '').trim()
			if (texto === '') {
				return
			}
			if (document_digits_kind(texto)) {
				return this.consultar_arca(texto.replace(/\D/g, ''))
			}
			this.$toast.error('No hay clientes con «' + texto + '». Para buscarlo en ARCA escribí su CUIT o DNI.')
		},
		/**
		 * El search-component pidió consultar ARCA por sí mismo (hoy no lo hace sin save_if_not_exist).
		 *
		 * @param {Object} pedido {normalized_digits}.
		 * @returns {Promise|undefined}
		 */
		al_pedir_arca(pedido) {
			return this.consultar_arca(pedido.normalized_digits)
		},
		/**
		 * Consulta el padrón de ARCA. Si el sistema ya tiene ese cliente lo elige; si no, deja una
		 * propuesta para que el usuario confirme. NO crea nada.
		 *
		 * @param {String} digitos CUIT (11) o DNI (7-8), sólo números.
		 * @returns {Promise|undefined}
		 */
		consultar_arca(digitos) {
			let self = this
			if (this.consultando) {
				return
			}
			this.consultando = true
			this.$store.commit('auth/setMessage', 'Consultando a ARCA')
			this.$store.commit('auth/setLoading', true)

			return this.$api.get('client/get-afip-information-by-cuit/' + encodeURIComponent(digitos))
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.consultando = false

				if (res.data.hubo_un_error) {
					self.$toast.error('ARCA dice: ' + res.data.error, { duration: 7000 })
					return
				}

				let existente = res.data.model || res.data.client_model
				if (existente) {
					self.usar_cliente(existente)
					return
				}
				self.propuesta_de_arca = { afip_data: res.data.afip_data, digitos: digitos }
			})
			.catch(() => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.consultando = false
				self.$toast.error('Error al buscar en ARCA')
			})
		},
		/**
		 * Crea el cliente con los datos de ARCA (mismo POST client que el formulario) y lo elige.
		 *
		 * @returns {Promise|undefined}
		 */
		crear_cliente_desde_arca() {
			let self = this
			// Doble clic: ya se está creando.
			if (this.creando || !this.propuesta_de_arca) {
				return
			}
			this.creando = true
			this.$store.commit('auth/setMessage', 'Creando el cliente')
			this.$store.commit('auth/setLoading', true)

			let propuesta = this.propuesta_de_arca

			return propiedades_de_cliente_desde_arca(this, propuesta.afip_data)
			.then(propiedades => {
				let cuerpo = client_body_from_properties(propiedades, client_model.properties)
				// ARCA no informa el DNI en la consulta por DNI: se guarda el que se escribió.
				if (!cuerpo.dni && document_digits_kind(propuesta.digitos) == 'dni') {
					cuerpo.dni = propuesta.digitos
				}
				return self.$api.post('client', cuerpo)
			})
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.creando = false

				self.$store.commit('client/add', res.data.model)
				self.propuesta_de_arca = null
				self.$emit('input', res.data.model)
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.creando = false

				let mensaje = 'No se pudo crear el cliente'
				if (err && err.response && err.response.data && err.response.data.message) {
					mensaje = err.response.data.message
				}
				self.$toast.error(mensaje)
			})
		},
	},
}
</script>
<style lang="sass">
// Pago de un tercero en la cuenta corriente (misión pago-terceros-cc). Colores por token.
.third-party-payer
	margin-top: 8px

	&__elegido
		display: flex
		align-items: center
		flex-wrap: wrap
		gap: 8px

	&__chip
		padding: 4px 10px
		background: var(--bg-section)
		border: 1px solid var(--color-border)
		border-radius: 999px
		color: var(--color-text-primary)
		overflow-wrap: anywhere

	&__ayuda
		margin: 6px 0 0
		font-size: 0.8rem
		color: var(--color-text-secondary)

	&__arca
		margin-top: 10px
		padding: 10px 12px
		background: var(--bg-section)
		border: 1px solid var(--color-border)
		border-radius: 8px

	&__arca-nombre
		margin: 0
		font-weight: 600
		color: var(--color-text-primary)

	&__arca-datos
		margin: 2px 0 8px
		color: var(--color-text-secondary)
</style>
