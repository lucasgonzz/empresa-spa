<template>
	<span>
		<!--
			Boton del detalle de la venta: cambia o agrega SOLO el cliente de una venta ya cobrada
			(camino acotado PUT sale/{id}/client). No abre "Actualizar venta": no toca renglones,
			importes, cobro ni caja.
		-->
		<b-button
		size="sm"
		variant="outline-primary"
		data-testid="btn-cambiar-cliente-venta"
		title="Cambia sólo el cliente de la venta: artículos, importes, cobro y caja quedan como están"
		@click="abrir">
			<i class="bi bi-person"></i>
			{{ texto_del_boton }}
		</b-button>

		<b-modal
		id="cambiar-cliente-venta"
		:title="texto_del_boton"
		hide-footer
		@shown="al_mostrar">
			<p
			class="m-b-10"
			data-testid="cambiar-cliente-actual">
				<span class="text-muted">Cliente actual:&nbsp;</span>
				<strong>{{ cliente_actual }}</strong>
			</p>

			<search-component
			id="cambiar_cliente_venta"
			@setSelected="al_elegir_cliente"
			@clearSelected="al_limpiar_cliente"
			:prop="{text: 'Cliente', key: 'client_id'}"
			:model="selected_client"
			model_name="client"
			:props_to_filter="['num', 'name', 'phone', 'dni', 'cuit']"
			search_from_api
			placeholder="Buscar cliente"
			input_icon="icon-user-o"></search-component>

			<p class="cambiar-cliente-venta__aviso">
				Sólo cambia el cliente: los artículos, importes, cobro y caja quedan como están.
			</p>

			<!-- Rechazo del servidor (factura, remito, puntos...): queda a la vista, no es un toast que se pierde. -->
			<b-alert
			variant="danger"
			:show="!!error_message"
			data-testid="cambiar-cliente-error">
				{{ error_message }}
			</b-alert>

			<div class="cambiar-cliente-venta__acciones">
				<b-button
				variant="outline-secondary"
				@click="$bvModal.hide('cambiar-cliente-venta')">
					Cancelar
				</b-button>
				<btn-loader
				text="Guardar"
				data-testid="btn-guardar-cambiar-cliente"
				:loader="loading"
				:block="false"
				:disabled="!selected_client"
				@clicked="guardar"></btn-loader>
			</div>
		</b-modal>
	</span>
</template>
<script>
import { mensaje_de_error_de_cambio } from '@/utils/cambio_de_cliente_de_venta'
export default {
	components: {
		SearchComponent: () => import('@/common-vue/components/search/Index'),
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
	},
	data() {
		return {
			// Cliente elegido en el buscador (null mientras no se elija).
			selected_client: null,
			// Se apaga con el boton Guardar mientras viaja el pedido.
			loading: false,
			// Texto del rechazo del servidor para el b-alert del modal ('' si no hay).
			error_message: '',
		}
	},
	computed: {
		/**
		 * Venta cargada en el store del modal de detalle.
		 *
		 * @returns {Object}
		 */
		sale_details() {
			return this.$store.state.sale.model
		},
		/**
		 * "Agregar cliente" si la venta no tiene, "Cambiar cliente" si ya tiene.
		 *
		 * @returns {string}
		 */
		texto_del_boton() {
			return this.sale_details && this.sale_details.client_id ? 'Cambiar cliente' : 'Agregar cliente'
		},
		/**
		 * Nombre del cliente actual, o "Sin cliente".
		 *
		 * @returns {string}
		 */
		cliente_actual() {
			if (this.sale_details && this.sale_details.client && this.sale_details.client.name) {
				return this.sale_details.client.name
			}
			return 'Sin cliente'
		},
	},
	methods: {
		/**
		 * Abre el modal con el formulario limpio (sin cliente elegido ni error de una vez anterior).
		 */
		abrir() {
			this.selected_client = null
			this.error_message = ''
			this.$bvModal.show('cambiar-cliente-venta')
		},
		/**
		 * Al terminar de mostrarse el modal: limpia el error por si quedó de otra apertura.
		 */
		al_mostrar() {
			this.error_message = ''
		},
		/**
		 * El buscador devolvió un cliente.
		 *
		 * @param {Object} result Resultado del buscador ({ model }).
		 */
		al_elegir_cliente(result) {
			this.selected_client = result.model
			this.error_message = ''
		},
		/**
		 * Se vació el buscador: Guardar vuelve a quedar deshabilitado.
		 */
		al_limpiar_cliente() {
			this.selected_client = null
		},
		/**
		 * Guarda el cliente elegido con PUT sale/{id}/client. Si sale bien, actualiza la venta en el
		 * listado y en el modal abierto sin recargar; si el servidor la rechaza, muestra el motivo en
		 * el modal.
		 */
		guardar() {
			if (!this.selected_client || !this.sale_details) {
				return
			}
			let self = this
			self.loading = true
			self.error_message = ''
			self.$store.commit('auth/setMessage', 'Cambiando el cliente de la venta')
			self.$store.commit('auth/setLoading', true)
			self.$api.put('sale/' + self.sale_details.id + '/client', {
				client_id: self.selected_client.id,
			})
			.then(res => {
				self.loading = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				// La fila del listado y el modal abierto pasan a mostrar el cliente nuevo.
				self.$store.commit('sale/add', res.data.model)
				self.setModel(res.data.model, 'sale', [], false, false)
				self.$toast.success('Cliente actualizado')
				self.$bvModal.hide('cambiar-cliente-venta')
			})
			.catch(err => {
				self.loading = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error_message = mensaje_de_error_de_cambio(err)
			})
		},
	},
}
</script>
<style lang="sass">
.cambiar-cliente-venta__aviso
	margin: 12px 0
	font-size: 0.875rem
	color: var(--color-text-secondary)

.cambiar-cliente-venta__acciones
	display: flex
	flex-direction: row
	justify-content: flex-end
	gap: 10px
	margin-top: 15px
</style>
