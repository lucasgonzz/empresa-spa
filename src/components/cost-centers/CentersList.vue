<template>
	<div class="cc-centros">

		<!-- Alta / edición de un centro. -->
		<div class="cc-centros__form">
			<b-form-input
			v-model="codigo"
			class="cc-centros__codigo"
			maxlength="30"
			placeholder="Código (ej. HEL)"
			data-testid="centros-de-costo-codigo"></b-form-input>

			<b-form-input
			v-model="nombre"
			class="cc-centros__nombre"
			maxlength="120"
			placeholder="Nombre (ej. Helados)"
			data-testid="centros-de-costo-nombre"
			@keyup.enter="guardar"></b-form-input>

			<b-button
			variant="primary"
			class="btn-modulo"
			:disabled="guardando"
			data-testid="centros-de-costo-guardar"
			@click="guardar">
				{{ editando ? 'Guardar cambios' : 'Agregar centro' }}
			</b-button>

			<b-button
			v-if="editando"
			variant="outline-secondary"
			class="btn-modulo"
			@click="cancelar_edicion">
				Cancelar
			</b-button>
		</div>

		<!-- Mensaje textual de la API (código repetido, datos vacíos, centro con uso...). -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		data-testid="centros-de-costo-error">
			{{ error_de_la_api }}
		</b-alert>

		<b-alert
		v-if="!centros.length"
		show
		variant="info"
		data-testid="centros-de-costo-vacio">
			Todavía no cargaste ningún centro de costo. Un centro es un sector o línea de producto (por ejemplo
			Helados o Polvos) al que después le repartís gastos y compras.
		</b-alert>

		<div
		v-else
		class="tabla-modulo-wrapper">
			<b-table
			responsive
			table-class="tabla-modulo cc-centros__tabla"
			:fields="campos"
			:items="centros"
			primary-key="id">

				<template #cell(estado)="data">
					<b-badge :variant="Number(data.item.is_active) == 1 ? 'success' : 'secondary'">
						{{ Number(data.item.is_active) == 1 ? 'Activo' : 'Desactivado' }}
					</b-badge>
				</template>

				<template #cell(acciones)="data">
					<b-button
					size="sm"
					variant="outline-secondary"
					class="btn-modulo btn-modulo--fila"
					:data-testid="'centros-de-costo-editar-' + data.item.id"
					@click="editar(data.item)">
						Editar
					</b-button>
					<b-button
					size="sm"
					variant="outline-secondary"
					class="btn-modulo btn-modulo--fila"
					:data-testid="'centros-de-costo-activar-' + data.item.id"
					@click="cambiar_estado(data.item)">
						{{ Number(data.item.is_active) == 1 ? 'Desactivar' : 'Activar' }}
					</b-button>
					<b-button
					size="sm"
					variant="outline-danger"
					class="btn-modulo btn-modulo--fila"
					:data-testid="'centros-de-costo-borrar-' + data.item.id"
					@click="borrar(data.item)">
						Borrar
					</b-button>
				</template>

			</b-table>
		</div>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/store/cost_center'

/*
	ABM de centros de costo. Un centro con imputaciones o asientos no se borra (la API contesta 422 con el
	motivo): se desactiva, y deja de ofrecerse en imputaciones nuevas conservando las que ya tiene.
*/
export default {
	data() {
		return {
			/* Campos del formulario. */
			codigo: '',
			nombre: '',
			/* Centro que se está editando (null: alta). */
			editando: null,
			guardando: false,
			error_de_la_api: '',
			/* Columnas de la tabla. */
			campos: [
				{ key: 'code', label: 'Código' },
				{ key: 'name', label: 'Nombre' },
				{ key: 'estado', label: 'Estado' },
				{ key: 'acciones', label: '', class: 'text-right' },
			],
		}
	},
	computed: {
		/**
		 * @returns {Array} Centros del dueño (activos e inactivos).
		 */
		centros() {
			return this.$store.state.cost_center.centros
		},
	},
	created() {
		this.$store.dispatch('cost_center/cargar', true)
	},
	methods: {
		/**
		 * Alta o edición según haya un centro en edición. Con error muestra el mensaje textual de la API.
		 *
		 * @returns {void}
		 */
		guardar() {
			let self = this
			if (this.guardando) {
				return
			}
			this.guardando = true
			this.error_de_la_api = ''
			let centro = { code: this.codigo, name: this.nombre }
			if (this.editando) {
				centro.id = this.editando.id
				centro.is_active = this.editando.is_active
			}
			this.$store.dispatch('cost_center/guardar', centro)
			.then(function() {
				self.guardando = false
				self.$toast.success('Centro guardado')
				self.cancelar_edicion()
			})
			.catch(function(err) {
				self.guardando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo guardar el centro de costo.')
			})
		},
		/**
		 * Carga un centro en el formulario para editarlo.
		 *
		 * @param {Object} centro
		 * @returns {void}
		 */
		editar(centro) {
			this.editando = centro
			this.codigo = centro.code
			this.nombre = centro.name
			this.error_de_la_api = ''
		},
		/**
		 * Vuelve el formulario al modo alta.
		 *
		 * @returns {void}
		 */
		cancelar_edicion() {
			this.editando = null
			this.codigo = ''
			this.nombre = ''
		},
		/**
		 * Activa o desactiva un centro.
		 *
		 * @param {Object} centro
		 * @returns {void}
		 */
		cambiar_estado(centro) {
			let self = this
			this.error_de_la_api = ''
			this.$store.dispatch('cost_center/guardar', {
				id: centro.id,
				code: centro.code,
				name: centro.name,
				is_active: Number(centro.is_active) == 1 ? 0 : 1,
			})
			.catch(function(err) {
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo cambiar el estado del centro.')
			})
		},
		/**
		 * Borra un centro (con confirmación). Si tiene uso, la API explica por qué no.
		 *
		 * @param {Object} centro
		 * @returns {void}
		 */
		borrar(centro) {
			let self = this
			this.error_de_la_api = ''
			this.$bvModal.msgBoxConfirm('¿Borrar el centro de costo ' + centro.name + '?', {
				title: 'Borrar centro',
				okVariant: 'danger',
				okTitle: 'Borrar',
				cancelTitle: 'Cancelar',
			})
			.then(function(confirmado) {
				if (!confirmado) {
					return null
				}
				return self.$store.dispatch('cost_center/borrar', centro.id)
				.then(function() {
					self.$toast.success('Centro borrado')
				})
				.catch(function(err) {
					self.error_de_la_api = mensaje_de_error(err, 'No se pudo borrar el centro de costo.')
				})
			})
		},
	},
}
</script>
<style lang="sass">
.cc-centros
	&__form
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-bottom: 14px

	&__codigo
		flex: 0 0 180px
		width: 180px

	&__nombre
		flex: 1 1 240px
		min-width: 0

	&__tabla
		min-width: 520px

// Teléfono: los campos del formulario ocupan todo el ancho.
@media (max-width: 575.98px)
	.cc-centros
		&__codigo, &__nombre
			flex: 1 0 100%
			width: 100%
</style>
