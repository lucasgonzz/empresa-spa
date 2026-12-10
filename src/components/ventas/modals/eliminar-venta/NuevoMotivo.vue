<template>
	<!--
		"+ Nuevo motivo": permite crear un motivo sin salir del modal de eliminar.

		Hace POST a sale-deletion-reason, agrega el motivo creado al store y le avisa al orquestador
		(`creado`) para que lo deje seleccionado.
	-->
	<div class="nuevo-motivo">

		<b-button
		v-if="!abierto"
		variant="link"
		size="sm"
		class="nuevo-motivo__abrir"
		data-testid="motivo-eliminacion-nuevo"
		@click="abrir">
			+ Nuevo motivo
		</b-button>

		<div
		v-else
		class="nuevo-motivo__form">
			<input
			ref="nombre_input"
			type="text"
			class="form-control"
			maxlength="120"
			placeholder="Nombre del motivo"
			data-testid="motivo-eliminacion-nuevo-nombre"
			v-model="nombre"
			@keyup.enter="guardar">
			<b-button
			variant="primary"
			:disabled="!nombre.trim() || guardando"
			data-testid="motivo-eliminacion-nuevo-guardar"
			@click="guardar">
				<span
				v-if="guardando"
				class="spinner-border spinner-border-sm"></span>
				Guardar
			</b-button>
			<b-button
			variant="outline-secondary"
			:disabled="guardando"
			@click="cerrar">
				Cancelar
			</b-button>
		</div>

	</div>
</template>
<script>
import axios from 'axios'
export default {
	name: 'NuevoMotivo',
	data() {
		return {
			// true cuando el formulario de alta está desplegado.
			abierto: false,
			// Nombre del motivo que se está escribiendo.
			nombre: '',
			// true mientras viaja el POST.
			guardando: false,
		}
	},
	methods: {
		/**
		 * Despliega el formulario y enfoca el campo de nombre.
		 *
		 * @returns {void}
		 */
		abrir() {
			this.abierto = true
			this.nombre = ''
			this.$nextTick(() => {
				if (this.$refs.nombre_input) {
					this.$refs.nombre_input.focus()
				}
			})
		},
		/**
		 * Cierra el formulario sin guardar.
		 *
		 * @returns {void}
		 */
		cerrar() {
			this.abierto = false
			this.nombre = ''
		},
		/**
		 * Crea el motivo en la API, lo suma al store y avisa para dejarlo seleccionado.
		 *
		 * @returns {void}
		 */
		guardar() {
			const nombre = this.nombre.trim()
			if (!nombre || this.guardando) {
				return
			}
			this.guardando = true
			this.$store.commit('auth/setMessage', 'Guardando motivo')
			this.$store.commit('auth/setLoading', true)
			axios.post('/api/sale-deletion-reason', { name: nombre })
			.then(res => {
				this.guardando = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
				// La API devuelve 200 con el motivo existente si ya había uno con ese nombre: sólo se suma al
				// store si su id todavía no está en la lista.
				const ya_estaba = this.$store.state.sale_deletion_reason.models.some(motivo => motivo.id == res.data.model.id)
				if (!ya_estaba) {
					this.$store.commit('sale_deletion_reason/add', res.data.model)
				}
				this.$emit('creado', res.data.model)
				this.cerrar()
			})
			.catch(err => {
				console.log(err)
				this.guardando = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
			})
		},
	},
}
</script>
<style lang="sass">
.nuevo-motivo
	margin-top: 8px

	&__abrir
		padding-left: 0

	// Input y botones se acomodan en filas que se parten en pantallas angostas.
	&__form
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px
		.form-control
			flex: 1 1 180px
			min-width: 0
			background: var(--bg-card)
			color: var(--color-text-primary)
</style>
