<template>
	<div class="rubros">

		<div v-if="puede_editar" class="rubros__acciones">
			<b-button variant="outline-primary" size="sm" data-testid="rubros-nuevo" @click="abrir(null)">Nuevo rubro</b-button>
		</div>

		<b-alert v-if="error" show variant="danger" data-testid="rubros-error">{{ error }}</b-alert>

		<p v-if="usa_contabilidad" class="rubros__ayuda">
			Cada rubro puede tener sus propias cuentas contables; si las dejás vacías se usan las generales. Cambiar la
			cuenta de un rubro vale para los asientos que se generen después.
		</p>

		<div class="rubros__scroll">
			<table class="table table-sm rubros__tabla">
				<thead>
					<tr>
						<th>Rubro</th>
						<th class="text-right">Vida útil sugerida (meses)</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="rubro in rubros" :key="rubro.id" :data-testid="'rubro-' + rubro.id">
						<td>{{ rubro.name }}</td>
						<td class="text-right">{{ rubro.default_useful_life_months }}</td>
						<td class="rubros__botones">
							<b-button v-if="puede_editar" size="sm" variant="outline-secondary" @click="abrir(rubro)">Editar</b-button>
							<b-button v-if="puede_editar" size="sm" variant="outline-danger" @click="borrar(rubro)">Borrar</b-button>
						</td>
					</tr>
				</tbody>
			</table>
		</div>

		<category-form-modal
		:rubro="rubro_elegido"
		:usa_contabilidad="usa_contabilidad"
		@guardado="cargar"></category-form-modal>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Rubros de bienes de uso (`GET api/fixed-assets/categories`): listado y borrado; el alta y la edición viven en el
	modal.
*/
export default {
	components: {
		CategoryFormModal: () => import('@/components/fixed-assets/CategoryFormModal'),
	},
	props: {
		// ¿El usuario puede cargar y editar?
		puede_editar: {
			type: Boolean,
			default: false,
		},
		// ¿El comercio usa Contabilidad? (muestra las cuentas de cada rubro)
		usa_contabilidad: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			rubros: [],
			/* Rubro que edita el modal (null = alta). */
			rubro_elegido: null,
			error: '',
		}
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide los rubros.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.error = ''
			this.$store.commit('auth/setMessage', 'Cargando los rubros de bienes de uso')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fixed-assets/categories', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.rubros = res.data.models || []
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Abre el modal de un rubro. 🔴 El show() va en un $nextTick para que el modal reciba antes el rubro.
		 *
		 * @param {Object|null} rubro null = alta.
		 * @returns {void}
		 */
		abrir(rubro) {
			let self = this
			this.rubro_elegido = rubro ? Object.assign({}, rubro) : null
			this.$nextTick(function() {
				self.$bvModal.show('bienes-rubro')
			})
		},
		/**
		 * Borra un rubro (la API frena si tiene bienes cargados y muestra el motivo).
		 *
		 * @param {Object} rubro
		 * @returns {void}
		 */
		borrar(rubro) {
			let self = this
			this.error = ''
			this.$store.commit('auth/setMessage', 'Borrando el rubro')
			this.$store.commit('auth/setLoading', true)
			this.$api.delete('fixed-assets/categories/' + rubro.id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargar()
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
	},
}
</script>
<style lang="sass">
.rubros
	&__acciones
		margin-bottom: 12px

	&__ayuda
		color: var(--color-text-secondary)
		font-size: .85rem

	&__scroll
		overflow-x: auto

	&__tabla
		min-width: 420px

	&__botones
		white-space: nowrap

		.btn
			margin-left: 4px
</style>
