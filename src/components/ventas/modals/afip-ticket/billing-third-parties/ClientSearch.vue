<template>
<div class="client-search" data-testid="tercero-buscador-cliente">

	<!--
		Buscador de clientes del sistema (misión facturar-terceros-arca-cliente). Se elige un cliente ya
		cargado y se lo usa como tercero de esta venta. Si no hay resultados y lo escrito es un CUIT o un
		DNI, Enter consulta ARCA (no se crea ningún cliente: el search-component se usa sin
		save_if_not_exist y emite setSelected con model null para que lo resolvamos acá).
	-->
	<label class="client-search__etiqueta">Elegir un cliente del sistema</label>

	<search-component
	id="billing_third_party_client_search"
	model_name="client"
	:prop="{text: 'Cliente', key: 'client_id'}"
	:model="null"
	:props_to_filter="['num', 'name', 'dni', 'cuit']"
	search_from_api
	:show_btn_create="false"
	:save_if_not_exist="false"
	emit_selected_with_null
	tax_id_afip_lookup_on_second_enter
	placeholder="Buscar cliente, CUIT o DNI"
	input_icon="icon-user-o"
	@setSelected="al_elegir"
	@requestClientAfipLookup="al_pedir_arca"></search-component>

	<p class="client-search__ayuda">
		Si no está cargado, escribí su CUIT o DNI y presioná Enter para traer los datos de ARCA.
	</p>

</div>
</template>
<script>
import {
	tipo_de_documento_por_digitos,
	resolver_tercero_de_cliente,
	buscar_tercero_por_documento,
	tercero_desde_respuesta_arca,
	cuerpo_para_guardar_tercero,
} from '@/utils/billing_third_party'

export default {
	components: {
		SearchComponent: () => import('@/common-vue/components/search/Index'),
	},
	props: {
		// Cliente de la venta que se está facturando (de él son los terceros).
		// OJO: no se llama `client` porque existe un computed GLOBAL `client` (cliente de Vender,
		// mixin global) que en Vue 2 tapa al prop y lo deja en null fuera de Vender.
		sale_client: {
			type: Object,
			required: true,
		},
		// Terceros ya cargados del cliente de la venta (para no volver a guardar uno que ya existe).
		terceros: {
			type: Array,
			default: () => [],
		},
	},
	data() {
		return {
			// true mientras corre el POST que guarda el tercero (evita el doble clic o Enter).
			guardando: false,
			// true mientras corre la consulta a ARCA.
			consultando: false,
		}
	},
	methods: {
		/**
		 * El search-component emitió una selección. Con un cliente se lo usa como tercero. Sin cliente
		 * (Enter sin resultados) se mira lo que el usuario escribió: si es un CUIT o un DNI se consulta
		 * ARCA; si es otro texto se avisa; si está vacío no se hace nada.
		 *
		 * @param {Object} seleccion {model, query, ...} del search-component.
		 * @returns {Promise|undefined} El trabajo hecho, para poder esperarlo en los tests.
		 */
		al_elegir(seleccion) {
			if (seleccion.model) {
				return this.usar_cliente(seleccion.model)
			}

			// Lo escrito sin guiones ni puntos (30-71234567-1, 30.111.222).
			let texto = String(seleccion.query || '').trim()
			if (texto === '') {
				return
			}
			let digitos = texto.replace(/\D/g, '')
			if (tipo_de_documento_por_digitos(digitos)) {
				return this.consultar_arca(digitos)
			}
			this.$toast.error('No hay clientes con «' + texto + '». Para buscarlo en ARCA escribí su CUIT o DNI.')
		},
		/**
		 * El search-component pidió consultar ARCA por sí mismo (hoy no lo hace sin save_if_not_exist;
		 * queda por si common-vue cambia). Los dos caminos son excluyentes, nunca hay doble consulta.
		 *
		 * @param {Object} pedido {normalized_digits}.
		 * @returns {Promise|undefined}
		 */
		al_pedir_arca(pedido) {
			return this.consultar_arca(pedido.normalized_digits)
		},
		/**
		 * Usa un cliente del sistema como tercero: si ya es tercero lo elige, si sus datos están
		 * completos lo guarda como tercero y lo elige, y si faltan datos abre el formulario precargado.
		 * Si el guardado falla, abre el formulario con el motivo.
		 *
		 * @param {Object} cliente Client del sistema.
		 * @returns {Promise|undefined}
		 */
		usar_cliente(cliente) {
			let self = this
			let resolucion = resolver_tercero_de_cliente(this.terceros, cliente)

			if (resolucion.accion == 'usar') {
				this.$emit('elegir', resolucion.tercero)
				return Promise.resolve()
			}
			if (resolucion.accion == 'completar') {
				this.$emit('completar', { datos: resolucion.datos, mensaje: '' })
				return Promise.resolve()
			}

			// Doble clic o Enter repetido: ya se está guardando.
			if (this.guardando) {
				return
			}

			// Guarda temprana: sin cliente de la venta no se hace el pedido ni se prende el indicador global.
			if (!this.sale_client || !this.sale_client.id) {
				this.$emit('completar', { datos: resolucion.datos, mensaje: 'No se pudo identificar al cliente de la venta.' })
				return Promise.resolve()
			}

			this.guardando = true
			this.$store.commit('auth/setMessage', 'Guardando el tercero')
			this.$store.commit('auth/setLoading', true)

			return this.$api.post('client/' + this.sale_client.id + '/billing-third-parties', cuerpo_para_guardar_tercero(resolucion.datos))
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.guardando = false

				self.$emit('elegir', res.data.model)
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.guardando = false

				let mensaje = 'No se pudo guardar el tercero. Revisá los datos y guardalo.'
				if (err && err.response && err.response.data && err.response.data.message) {
					mensaje = err.response.data.message
				}
				self.$emit('completar', { datos: resolucion.datos, mensaje: mensaje })
			})
		},
		/**
		 * Consulta el padrón de ARCA con un CUIT o DNI. Si el sistema ya tiene ese cliente se lo usa
		 * igual que si se lo hubiera elegido; si el documento ya es un tercero se lo elige; si no, abre
		 * el formulario precargado con lo de ARCA para que el usuario lo confirme. NO crea clientes.
		 *
		 * @param {String} digitos CUIT/CUIL (11) o DNI (7 u 8), sólo números.
		 * @returns {Promise|undefined}
		 */
		consultar_arca(digitos) {
			let self = this

			// Enter repetido: ya hay una consulta en curso.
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

				// El comercio ya tiene a ese cliente: mismo camino que elegirlo del buscador.
				let existente = res.data.model || res.data.client_model
				if (existente) {
					return self.usar_cliente(existente)
				}

				let datos = tercero_desde_respuesta_arca(res.data.afip_data, digitos)
				let ya_tercero = buscar_tercero_por_documento(self.terceros, [datos.doc_number, digitos])
				if (ya_tercero) {
					self.$emit('elegir', ya_tercero)
					return
				}
				self.$emit('completar', { datos: datos, mensaje: '' })
			})
			.catch(() => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.consultando = false
				self.$toast.error('Error al buscar en ARCA')
			})
		},
	},
}
</script>
<style lang="sass">
.client-search
	margin-bottom: 14px

	&__etiqueta
		display: block
		font-size: 0.8rem
		font-weight: 600
		color: var(--color-text-secondary)
		margin-bottom: 4px

	&__ayuda
		margin: 6px 0 0
		font-size: 0.8rem
		color: var(--color-text-secondary)
</style>
