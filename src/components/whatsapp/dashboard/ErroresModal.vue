<template>
	<b-modal
	id="whatsapp-errores"
	:title="titulo"
	size="lg"
	scrollable
	@shown="cargar_lista">
		<p
		v-if="cargando && !lista.length"
		class="text-center text-muted">
			Cargando errores...
		</p>
		<p
		v-else-if="!lista.length"
		class="text-center text-muted">
			No hay errores pendientes de este tipo
		</p>
		<ul
		v-else
		class="whatsapp-errores__lista">
			<li
			v-for="error in lista"
			:key="error.id"
			class="whatsapp-errores__fila">
				<div class="whatsapp-errores__texto">
					<span class="whatsapp-errores__mensaje">
						{{ error.message }}
						<b-badge v-if="!error.seen_at" variant="danger">Sin ver</b-badge>
					</span>
					<small class="whatsapp-errores__meta">
						Con {{ contacto(error) }} · {{ cuando(error) }}
					</small>
				</div>
				<div class="whatsapp-errores__acciones">
					<b-button
					v-if="!error.seen_at"
					variant="outline-secondary"
					size="sm"
					:disabled="cargando"
					@click="marcar_visto([error.id])">
						Visto
					</b-button>
					<b-button
					variant="outline-success"
					size="sm"
					:disabled="cargando"
					@click="resolver([error.id])">
						Resuelto
					</b-button>
				</div>
			</li>
		</ul>
		<template #modal-footer="{ hide }">
			<b-button
			variant="outline-secondary"
			:disabled="cargando || !hay_sin_ver"
			@click="marcar_visto(null)">
				Marcar todo como visto
			</b-button>
			<b-button
			variant="success"
			:disabled="cargando || !lista.length"
			@click="resolver(null)">
				Resolver todos
			</b-button>
			<b-button
			variant="light"
			@click="hide()">
				Cerrar
			</b-button>
		</template>
	</b-modal>
</template>
<script>
import moment from 'moment'

/**
 * Modal con los errores de WhatsApp de un tipo (misión errores-whatsapp-resumen): qué pasó, con
 * quién y cuándo, con los botones «Visto» y «Resuelto» por fila y por tipo. Lo abre el tablero
 * (`dashboard/Index.vue`) al hacer clic en una tarjeta del grupo «Errores». Toda la lógica de red
 * vive en el store `whatsapp_errores`; las acciones devuelven el resumen y el tablero se actualiza solo.
 */
export default {
	props: {
		// Tarjeta del grupo «Errores» que se abrió (tiene `type` y `etiqueta`).
		tarjeta: {
			type: Object,
			default: null,
		},
	},
	computed: {
		/** Título del modal: la etiqueta del tipo abierto. */
		titulo() {
			return this.tarjeta ? this.tarjeta.etiqueta : 'Errores'
		},
		/** Errores del tipo abierto, último primero. */
		lista() {
			return this.$store.state.whatsapp_errores.lista
		},
		/** true mientras hay una petición en curso. */
		cargando() {
			return this.$store.state.whatsapp_errores.cargando
		},
		/** true si alguno de los errores listados todavía no se marcó como visto. */
		hay_sin_ver() {
			return this.lista.some(error => !error.seen_at)
		},
	},
	methods: {
		/**
		 * Pide la lista del tipo al abrirse el modal.
		 *
		 * @returns {Promise|void}
		 */
		cargar_lista() {
			if (!this.tarjeta) {
				return
			}
			return this.$store.dispatch('whatsapp_errores/getErrores', { type: this.tarjeta.type, incluir_resueltos: false })
			.catch(() => {
				this.$toast.error('No se pudieron cargar los errores')
			})
		},
		/**
		 * Marca como vistos los errores indicados; sin ids, todos los del tipo.
		 *
		 * @param {Array|null} ids
		 * @returns {Promise}
		 */
		marcar_visto(ids) {
			return this.$store.dispatch('whatsapp_errores/marcarVistos', this.seleccion(ids))
			.catch(() => {
				this.$toast.error('No se pudo marcar como visto')
			})
		},
		/**
		 * Marca como resueltos los errores indicados; sin ids, todos los del tipo.
		 *
		 * @param {Array|null} ids
		 * @returns {Promise}
		 */
		resolver(ids) {
			return this.$store.dispatch('whatsapp_errores/resolver', this.seleccion(ids))
			.catch(() => {
				this.$toast.error('No se pudo marcar como resuelto')
			})
		},
		/**
		 * Cuerpo del PUT: por ids si vienen, si no por tipo (la API exige uno de los dos).
		 *
		 * @param {Array|null} ids
		 * @returns {{ids: Array|undefined, type: String|undefined}}
		 */
		seleccion(ids) {
			if (ids) {
				return { ids: ids, type: this.tarjeta.type }
			}
			return { type: this.tarjeta.type }
		},
		/**
		 * Nombre del contacto, o el teléfono, o «—» si el error no tiene contacto.
		 *
		 * @param {Object} error
		 * @returns {String}
		 */
		contacto(error) {
			if (error.whatsapp_chat && error.whatsapp_chat.display_name) {
				return error.whatsapp_chat.display_name
			}
			return error.phone || '—'
		},
		/**
		 * Fecha del último intento, con «· N veces» si se repitió.
		 *
		 * @param {Object} error
		 * @returns {String}
		 */
		cuando(error) {
			let texto = moment(error.last_occurred_at).format('DD/MM/YYYY HH:mm')
			if (error.occurrences > 1) {
				texto += ' · ' + error.occurrences + ' veces'
			}
			return texto
		},
	},
}
</script>
<style lang="sass">
.whatsapp-errores
	&__lista
		list-style: none
		margin: 0
		padding: 0
	&__fila
		display: flex
		align-items: flex-start
		justify-content: space-between
		gap: .75rem
		padding: .65rem 0
		border-bottom: 1px solid var(--wa-borde)
		&:last-child
			border-bottom: 0
	&__texto
		display: flex
		flex-direction: column
		min-width: 0
	&__mensaje
		overflow-wrap: anywhere
	&__meta
		color: var(--color-text-secondary)
	&__acciones
		display: flex
		flex-wrap: wrap
		justify-content: flex-end
		gap: .4rem
		flex-shrink: 0
@media (max-width: 575.98px)
	.whatsapp-errores__fila
		flex-direction: column
</style>
