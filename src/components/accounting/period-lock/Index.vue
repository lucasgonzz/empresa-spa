<template>
	<div class="contab-cierre">

		<p class="contab-cierre__ayuda">
			Al cerrar un período, los libros hasta esa fecha quedan fijos: no se pueden cargar, editar ni borrar
			asientos manuales con fecha dentro del período. Si después cambia un comprobante de ese período,
			el sistema no toca el asiento original: lo contrarresta y deja un ajuste con fecha del primer día abierto.
		</p>

		<div
		class="contab-cierre__estado"
		:class="{ 'contab-cierre__estado--cerrado': !!cierre_hasta }"
		data-testid="contabilidad-cierre-estado">
			<template v-if="cierre_hasta">
				Período cerrado hasta el <strong>{{ fecha_corta(cierre_hasta) }}</strong> inclusive.
			</template>
			<template v-else>
				No hay ningún período cerrado.
			</template>
		</div>

		<div
		v-if="puede_editar"
		class="contab-cierre__form">
			<b-form-group
			class="contab-cierre__campo"
			label="Cerrar hasta (inclusive)">
				<b-form-input
				v-model="fecha_nueva"
				type="date"
				data-testid="contabilidad-cierre-fecha"></b-form-input>
			</b-form-group>

			<b-button
			variant="primary"
			class="btn-modulo contab-cierre__boton"
			data-testid="contabilidad-cierre-guardar"
			:disabled="!fecha_nueva || guardando"
			@click="confirmar_cierre">
				Cerrar período
			</b-button>

			<b-button
			v-if="cierre_hasta"
			variant="outline-danger"
			class="btn-modulo contab-cierre__boton"
			data-testid="contabilidad-cierre-reabrir"
			:disabled="guardando"
			@click="confirmar_reapertura">
				Reabrir todo
			</b-button>
		</div>

		<small class="contab-cierre__nota">
			<template v-if="puede_editar">Reabrir o mover hacia atrás un cierre lo puede hacer sólo el dueño del comercio.</template>
			<template v-else>Para cerrar o reabrir períodos hace falta el permiso para editar la contabilidad.</template>
		</small>

		<!-- Mensaje textual de la API (por ejemplo, el 403 a un empleado que quiere reabrir). -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-cierre__error"
		data-testid="contabilidad-cierre-error">
			{{ error_de_la_api }}
		</b-alert>

	</div>
</template>
<script>
import { fecha_corta, mensaje_de_error } from '@/store/accounting'

/*
	Cierre de período: la fecha hasta la que los libros están cerrados. Cerrar hacia adelante lo puede
	hacer quien tenga el permiso; reabrir o correr el cierre hacia atrás sólo el dueño (la API contesta
	403 con su mensaje a un empleado y acá se muestra textual).
*/
export default {
	data() {
		return {
			/* Fecha elegida para cerrar 'YYYY-MM-DD'. */
			fecha_nueva: '',
			/* Hay un pedido en vuelo (candado del doble clic). */
			guardando: false,
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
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
		cierre_hasta() {
			return this.$store.state.accounting.cierre_hasta
		},
	},
	created() {
		this.$store.dispatch('accounting/cargar_configuracion')
	},
	methods: {
		/**
		 * @param {String} fecha
		 * @returns {String} Fecha como DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * Pide confirmación antes de cerrar el período.
		 *
		 * @returns {void}
		 */
		confirmar_cierre() {
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Los libros quedan cerrados hasta el ' + fecha_corta(this.fecha_nueva) + ' inclusive. Desde ese momento no se pueden cargar ni modificar asientos manuales en ese período.',
				{
					title: 'Cerrar el período',
					okTitle: 'Cerrar período',
					cancelTitle: 'Cancelar',
					okVariant: 'primary',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.guardar(self.fecha_nueva, 'Período cerrado')
				}
			})
		},
		/**
		 * Pide confirmación antes de reabrir todos los períodos.
		 *
		 * @returns {void}
		 */
		confirmar_reapertura() {
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Se van a reabrir todos los períodos: vuelve a ser posible cargar y modificar asientos manuales en fechas que hoy están cerradas.',
				{
					title: 'Reabrir los períodos',
					okTitle: 'Reabrir todo',
					cancelTitle: 'Cancelar',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.guardar(null, 'Períodos reabiertos')
				}
			})
		},
		/**
		 * Guarda el cierre (o lo saca con null). Con error muestra el mensaje textual de la API.
		 *
		 * @param {String|null} fecha 'YYYY-MM-DD' o null para reabrir.
		 * @param {String} aviso Texto del aviso de éxito.
		 * @returns {void}
		 */
		guardar(fecha, aviso) {
			if (this.guardando) {
				return
			}
			let self = this
			this.guardando = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/guardar_cierre', fecha)
			.then(function() {
				self.guardando = false
				self.fecha_nueva = ''
				self.$toast.success(aviso)
			})
			.catch(function(err) {
				self.guardando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo guardar el cierre del período.')
			})
		},
	},
}
</script>
<style lang="sass">
.contab-cierre
	max-width: 760px

	&__ayuda
		margin-bottom: 14px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__estado
		margin-bottom: 16px
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		&--cerrado
			border-color: var(--color-text-warning-strong, #7a5b00)

	&__form
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 0 12px

	&__campo
		flex: 0 1 220px
		min-width: 160px

	&__boton
		margin-bottom: 1rem

	&__nota
		display: block
		color: var(--color-text-secondary)

	&__error
		margin-top: 12px
</style>
