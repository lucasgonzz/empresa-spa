<template>
	<div class="contab-pendientes">

		<p class="contab-pendientes__ayuda">
			Son documentos (ventas, compras, cobros...) que el sistema todavía no pudo pasar a la contabilidad.
			Mientras estén acá, los totales pueden estar incompletos. Corregí lo que dice cada uno y
			reintentá: no se duplica nada.
		</p>

		<b-button
		variant="primary"
		class="btn-modulo contab-pendientes__reintentar"
		data-testid="contabilidad-pendientes-reintentar"
		:disabled="!puede_editar || !filas.length || procesando"
		@click="reintentar">
			Reintentar ahora
		</b-button>
		<small
		v-if="!puede_editar"
		class="contab-pendientes__sin-permiso">
			Para reintentar hace falta el permiso para editar la contabilidad.
		</small>

		<b-alert
		v-if="!filas.length"
		show
		variant="success"
		data-testid="contabilidad-pendientes-vacio">
			No hay nada pendiente: todo lo que se hizo ya está asentado.
		</b-alert>

		<div
		v-else
		class="tabla-modulo-wrapper">
			<b-table
			responsive
			table-class="tabla-modulo contab-pendientes__tabla"
			:fields="campos"
			:items="filas"
			primary-key="id">

				<template #cell(documento)="data">
					<strong>{{ data.item.documento }}</strong>
				</template>

				<template #cell(que_paso)="data">
					<div>{{ data.item.error }}</div>
					<small
					v-if="data.item.sugerencia"
					class="contab-pendientes__sugerencia">
						{{ data.item.sugerencia }}
					</small>
				</template>

			</b-table>
		</div>

	</div>
</template>
<script>
import { etiqueta_de_origen } from '@/store/accounting'

/*
	Pendientes: documentos que el generador de asientos no pudo asentar (venta en dólares sin
	cotización, gasto que no balancea...). Cada uno muestra el error que dejó el sistema con una
	pista de qué hacer, y "Reintentar ahora" vuelve a correr el proceso.
*/
export default {
	data() {
		return {
			/* Hay un reintento en vuelo. */
			procesando: false,
			/* Columnas de la tabla. */
			campos: [
				{ key: 'documento', label: 'Documento' },
				{ key: 'intentos', label: 'Intentos', class: 'text-center' },
				{ key: 'que_paso', label: 'Qué pasó' },
			],
		}
	},
	computed: {
		/**
		 * ¿El usuario puede escribir en la contabilidad (permiso `contabilidad.editar`)? El dueño siempre puede.
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('contabilidad.editar')
		},
		/**
		 * Pendientes con el documento en castellano y el error en lenguaje claro.
		 *
		 * @returns {Array}
		 */
		filas() {
			let self = this
			let filas = []
			this.$store.state.accounting.pendientes.forEach(function(pendiente) {
				filas.push({
					id: pendiente.id,
					documento: etiqueta_de_origen(pendiente.source_type, pendiente.source_id),
					intentos: Number(pendiente.attempts) || 0,
					error: pendiente.error || 'Todavía no se intentó asentar este documento.',
					sugerencia: self.sugerencia_de(pendiente.error),
				})
			})
			return filas
		},
	},
	created() {
		this.$store.dispatch('accounting/cargar_pendientes')
	},
	methods: {
		/**
		 * Pista de qué hacer según el error que dejó el sistema. Si no se reconoce, no se agrega nada
		 * y queda sólo el texto original.
		 *
		 * @param {String|null} error Mensaje guardado en el pendiente.
		 * @returns {String}
		 */
		sugerencia_de(error) {
			let texto = String(error || '').toLowerCase()
			if (texto.indexOf('cotizaci') !== -1) {
				return 'Cargá la cotización del dólar de ese día y reintentá.'
			}
			if (texto.indexOf('no balancea') !== -1) {
				return 'Los importes del documento no cierran entre sí: revisá el documento y reintentá.'
			}
			if (texto.indexOf('cuenta') !== -1 && texto.indexOf('padre') !== -1) {
				return 'La operación apunta a una cuenta agrupadora: en «Plan de cuentas» elegí una imputable.'
			}
			return ''
		},
		/**
		 * Vuelve a correr el proceso que asienta los pendientes y avisa cuántos quedaron.
		 *
		 * @returns {void}
		 */
		reintentar() {
			if (this.procesando) {
				return
			}
			let self = this
			this.procesando = true
			this.$store.dispatch('accounting/procesar_pendientes')
			.then(function(quedan) {
				self.procesando = false
				if (quedan === null) {
					return
				}
				if (quedan == 0) {
					self.$toast.success('Listo: no queda nada pendiente')
				} else {
					self.$toast.warning('Todavía quedan ' + quedan + ' sin asentar: revisá lo que dice cada uno')
				}
			})
		},
	},
}
</script>
<style lang="sass">
.contab-pendientes
	&__ayuda
		margin-bottom: 12px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__reintentar
		margin-bottom: 14px

	&__sin-permiso
		display: block
		margin: -8px 0 14px
		color: var(--color-text-secondary)

	&__tabla
		// Piso de ancho: abajo de esto las celdas se parten; con `responsive` scrollea dentro de su caja.
		min-width: 520px

	&__sugerencia
		color: var(--color-text-secondary)
</style>
