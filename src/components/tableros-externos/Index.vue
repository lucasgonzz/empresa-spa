<template>
	<div class="tableros-externos">

		<b-alert v-if="error" show variant="danger" dismissible data-testid="tableros-externos-error" @dismissed="error = ''">{{ error }}</b-alert>

		<lista-de-claves
		:claves="claves"
		:catalogo="catalogo"
		@revocar="revocar"></lista-de-claves>

		<nueva-clave
		:catalogo="catalogo"
		:guardando="guardando"
		@crear="crear"></nueva-clave>

		<!-- La clave en claro solo vive en este `data` y se borra al cerrar el modal. -->
		<clave-creada
		:clave="clave_creada"
		:nombre="nombre_de_la_clave_creada"
		@cerrar="cerrar_clave_creada"></clave-creada>

		<guia-de-conexion
		:catalogo="catalogo"
		:base_url="base_url"></guia-de-conexion>

	</div>
</template>
<script>
import ListaDeClaves from '@/components/tableros-externos/ListaDeClaves'
import NuevaClave from '@/components/tableros-externos/NuevaClave'
import ClaveCreada from '@/components/tableros-externos/ClaveCreada'
import GuiaDeConexion from '@/components/tableros-externos/GuiaDeConexion'
import { mensaje_de_error } from '@/utils/tableros_externos'

/*
	Orquestador de "Tableros externos": pide el catálogo y las claves (`GET api/data-api-keys/datasets` y
	`GET api/data-api-keys`), crea (`POST`) y revoca (`DELETE`). Solo layout y datos: lo que se ve vive en los
	cuatro componentes.

	🔴 La clave en claro viaja una sola vez, en la respuesta del POST. Se guarda en este `data` (nunca en Vuex ni en
	el almacenamiento del navegador) y se borra al cerrar el modal.
*/
export default {
	components: {
		ListaDeClaves,
		NuevaClave,
		ClaveCreada,
		GuiaDeConexion,
	},
	data() {
		return {
			/* Claves del comercio (sin el hash, con su uso de los últimos 30 días). */
			claves: [],
			/* Datasets del catálogo, con su disponibilidad para este comercio. */
			catalogo: [],
			/* URL base de la API de datos (la da la API, que conoce su dominio). */
			base_url: '',
			/* Clave recién creada, en claro. null = no hay modal abierto. */
			clave_creada: null,
			/* Nombre de la clave recién creada, para el título del modal. */
			nombre_de_la_clave_creada: '',
			/* true mientras se crea una clave (deshabilita el botón). */
			guardando: false,
			/* Error de la API al listar, crear o revocar. */
			error: '',
		}
	},
	created() {
		this.cargar_catalogo()
		this.cargar_claves()
	},
	methods: {
		/**
		 * Pide el catálogo de datasets y la URL base.
		 *
		 * @returns {void}
		 */
		cargar_catalogo() {
			let self = this
			this.$store.commit('auth/setMessage', 'Cargando los conjuntos de datos')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('data-api-keys/datasets', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.catalogo = res.data.models || []
				self.base_url = res.data.base_url || ''
			})
			.catch(function(err) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Pide las claves del comercio.
		 *
		 * @returns {void}
		 */
		cargar_claves() {
			let self = this
			this.$store.commit('auth/setMessage', 'Cargando las claves de acceso')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('data-api-keys', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.claves = res.data.models || []
			})
			.catch(function(err) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Crea una clave y abre el modal que la muestra una sola vez.
		 *
		 * @param {Object} formulario { nombre, alcances }
		 * @returns {void}
		 */
		crear(formulario) {
			let self = this
			this.error = ''
			this.guardando = true
			this.$store.commit('auth/setMessage', 'Creando la clave de acceso')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('data-api-keys', { nombre: formulario.nombre, alcances: formulario.alcances }, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.guardando = false
				self.nombre_de_la_clave_creada = res.data.model ? res.data.model.name : ''
				self.clave_creada = res.data.clave
				self.cargar_claves()
			})
			.catch(function(err) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.guardando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Revoca una clave (deja de funcionar al instante) y refresca la lista.
		 *
		 * @param {Object} clave Fila de la lista.
		 * @returns {void}
		 */
		revocar(clave) {
			let self = this
			this.error = ''
			this.$store.commit('auth/setMessage', 'Revocando la clave')
			this.$store.commit('auth/setLoading', true)
			this.$api.delete('data-api-keys/' + clave.id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargar_claves()
			})
			.catch(function(err) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Cierra el modal de la clave creada y la borra de la memoria: no se puede volver a ver.
		 *
		 * @returns {void}
		 */
		cerrar_clave_creada() {
			this.clave_creada = null
			this.nombre_de_la_clave_creada = ''
		},
	},
}
</script>
<style lang="sass">
.tableros-externos
	display: flex
	flex-direction: column
	gap: 16px
</style>
