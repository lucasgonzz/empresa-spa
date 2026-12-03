<template>
	<b-modal
	id="contabilidad-reabrir-ejercicio"
	size="md"
	modal-class="contab-reabrir"
	:title="titulo"
	@show="preparar_formulario">

		<b-alert
		show
		variant="warning"
		class="contab-reabrir__aviso">
			Reabrir un ejercicio cerrado anula sus asientos de cierre: el sistema los contrarresta con las fechas
			originales, el ejercicio vuelve a estar abierto y se desbloquean sus períodos. Queda registrado quién
			lo hizo y por qué. Al volver a cerrarlo se generan asientos nuevos.
		</b-alert>

		<b-form-group label="¿Por qué lo reabrís?">
			<b-form-textarea
			v-model="motivo"
			rows="3"
			maxlength="255"
			placeholder="Por ejemplo: faltaba cargar una factura de diciembre"
			data-testid="contabilidad-reabrir-motivo"></b-form-textarea>
		</b-form-group>

		<!-- Error textual de la API (por ejemplo, «Primero reabrí el ejercicio del ... al ...»). -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-reabrir__error"
		data-testid="contabilidad-reabrir-error">
			{{ error_de_la_api }}
		</b-alert>

		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide('contabilidad-reabrir-ejercicio')">
				Cancelar
			</b-button>
			<b-button
			variant="danger"
			data-testid="contabilidad-reabrir-confirmar"
			:disabled="!motivo_valido || reabriendo"
			@click="reabrir">
				Reabrir ejercicio
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import { fecha_corta, mensaje_de_error } from '@/store/accounting'

/*
	Modal para reabrir un ejercicio cerrado. Sólo lo muestra el dueño (la API lo vuelve a exigir con un 403) y el
	motivo es obligatorio: queda en el historial. Se abre desde afuera, así que se importa directo.

	Props:
	- ejercicio: ejercicio cerrado que se reabre (null: ninguno).

	Eventos:
	- reabierto: la API reabrió el ejercicio (el orquestador vuelve a pedir los ejercicios y la configuración).
*/
export default {
	props: {
		ejercicio: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Motivo escrito por el dueño. */
			motivo: '',
			/* Hay un pedido en vuelo (candado del doble clic). */
			reabriendo: false,
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
		}
	},
	computed: {
		titulo() {
			return this.ejercicio
				? 'Reabrir el ejercicio del ' + fecha_corta(this.ejercicio.start_date) + ' al ' + fecha_corta(this.ejercicio.end_date)
				: 'Reabrir el ejercicio'
		},
		motivo_valido() {
			return String(this.motivo).trim().length > 0
		},
	},
	methods: {
		/**
		 * Se abre el modal: deja el formulario en blanco.
		 *
		 * @returns {void}
		 */
		preparar_formulario() {
			this.motivo = ''
			this.error_de_la_api = ''
			this.reabriendo = false
		},
		/**
		 * Reabre el ejercicio con el motivo. Con error muestra el texto de la API sin cerrar el modal.
		 *
		 * @returns {void}
		 */
		reabrir() {
			if (!this.motivo_valido || this.reabriendo || !this.ejercicio) {
				return
			}
			let self = this
			this.reabriendo = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/reabrir_ejercicio', { id: this.ejercicio.id, motivo: String(this.motivo).trim() })
			.then(function() {
				self.reabriendo = false
				self.$toast.success('Ejercicio reabierto')
				self.$bvModal.hide('contabilidad-reabrir-ejercicio')
				self.$emit('reabierto')
			})
			.catch(function(err) {
				self.reabriendo = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo reabrir el ejercicio.')
			})
		},
	},
}
</script>
<style lang="sass">
// Los modales de bootstrap-vue cuelgan de `body`, fuera de `#app`: colores por token y no por hexadecimal.
// Inputs con el trato de los modales prolijos (contexto/estilo_interfaz_empresa.md §3), scopeado por id.
#contabilidad-reabrir-ejercicio
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.contab-reabrir
	&__aviso
		font-size: 0.9rem

	&__error
		margin-top: 12px
</style>
