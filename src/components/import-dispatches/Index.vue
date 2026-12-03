<template>
	<div class="importaciones">

		<!-- Barra: alta de un despacho (solo con el permiso de edición). -->
		<div v-if="puede_editar" class="importaciones__barra">
			<b-button
			variant="primary"
			size="sm"
			data-testid="importaciones-nuevo"
			@click="abrir_formulario(null)">Nuevo despacho</b-button>
		</div>

		<b-alert v-if="error" show variant="danger" data-testid="importaciones-error">{{ error }}</b-alert>

		<dispatches-table
		:key="'despachos-' + refresco"
		:puede_editar="puede_editar"
		@ver="abrir_liquidacion"
		@editar="abrir_formulario"
		@borrar="borrar"></dispatches-table>

		<dispatch-form-modal
		:despacho="despacho_elegido"
		@guardado="recargar"></dispatch-form-modal>

		<settlement-modal
		:despacho="despacho_elegido"
		:puede_editar="puede_editar"
		@guardado="recargar"></settlement-modal>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Orquestador de "Importaciones" (solapa de Proveedores): solo layout y registro de sub-componentes.

	- DispatchesTable: listado de despachos con su estado y su costo puesto.
	- DispatchFormModal: alta y edición (cabecera, renglones y gastos).
	- SettlementModal: vista previa del reparto, liquidar y deshacer la liquidación.
*/
export default {
	components: {
		DispatchesTable: () => import('@/components/import-dispatches/DispatchesTable'),
		DispatchFormModal: () => import('@/components/import-dispatches/DispatchFormModal'),
		SettlementModal: () => import('@/components/import-dispatches/SettlementModal'),
	},
	data() {
		return {
			/* Despacho que están usando los modales (null: alta de uno nuevo). */
			despacho_elegido: null,
			/* Contador que se suma cada vez que hay que volver a pedir el listado. */
			refresco: 0,
			/* Error de la API al borrar. */
			error: '',
		}
	},
	computed: {
		/**
		 * ¿El usuario puede cargar, editar, liquidar y borrar despachos?
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('importaciones.editar')
		},
	},
	methods: {
		/**
		 * Abre un modal sobre un despacho. 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma
		 * sincrónica y el modal tiene que haber recibido ya el despacho por la prop.
		 *
		 * @param {String} id Id del modal.
		 * @param {Object|null} despacho
		 * @returns {void}
		 */
		abrir(id, despacho) {
			let self = this
			// Copia: así abrir el mismo despacho dos veces vuelve a cargar sus datos.
			this.despacho_elegido = despacho ? Object.assign({}, despacho) : null
			this.$nextTick(function() {
				self.$bvModal.show(id)
			})
		},
		/**
		 * @param {Object|null} despacho null = alta.
		 * @returns {void}
		 */
		abrir_formulario(despacho) {
			this.abrir('importaciones-formulario', despacho)
		},
		/**
		 * @param {Object} despacho
		 * @returns {void}
		 */
		abrir_liquidacion(despacho) {
			this.abrir('importaciones-liquidacion', despacho)
		},
		/**
		 * Borra un despacho en tránsito (y la compra que generó) después de confirmar.
		 *
		 * @param {Object} despacho
		 * @returns {void}
		 */
		borrar(despacho) {
			let self = this
			this.error = ''
			this.$bvModal.msgBoxConfirm('Se borra el despacho N° ' + despacho.number + ' y la compra al proveedor que generó. ¿Seguís?', {
				title: 'Borrar despacho',
				okTitle: 'Borrar',
				cancelTitle: 'Cancelar',
				okVariant: 'danger',
			})
			.then(function(confirmado) {
				if (!confirmado) {
					return
				}
				self.$store.commit('auth/setMessage', 'Borrando el despacho')
				self.$store.commit('auth/setLoading', true)
				self.$api.delete('import-dispatches/' + despacho.id, { skip_global_error_event: true, skip_global_validation_toast: true })
				.then(function() {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.recargar()
				})
				.catch(function(err) {
					console.log(err)
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.error = mensaje_de_error(err)
				})
			})
		},
		/**
		 * Un modal guardó algo: se vuelve a pedir el listado.
		 *
		 * @returns {void}
		 */
		recargar() {
			this.refresco++
		},
	},
}
</script>
<style lang="sass">
.importaciones
	&__barra
		display: flex
		flex-wrap: wrap
		gap: 8px 16px
		margin-bottom: 14px
</style>
