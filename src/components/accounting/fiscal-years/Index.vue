<template>
	<div class="contab-ejercicios">

		<p class="contab-ejercicios__ayuda">
			Un ejercicio es el año contable de tu comercio. Cuando termina lo cerrás: el sistema pasa el resultado al
			patrimonio neto, deja los saldos listos para el ejercicio siguiente y bloquea el período para que nadie
			lo modifique sin querer.
		</p>

		<b-alert
		v-if="cargado && !ejercicios.length"
		show
		variant="info"
		data-testid="contabilidad-ejercicios-vacio">
			Todavía no hay ejercicios para mostrar.
		</b-alert>

		<fiscal-year-card
		v-for="(ejercicio, indice) in ejercicios"
		:key="ejercicio.id"
		:ejercicio="ejercicio"
		:es_el_primero="indice == 0"
		:puede_editar="puede_editar"
		:puede_reabrir="es_el_ultimo_cerrado(ejercicio) && !!is_owner"
		@revisar-y-cerrar="abrir_cierre"
		@reabrir="abrir_reapertura"
		@actualizado="cargar"></fiscal-year-card>

		<small
		v-if="hay_cerrados && !is_owner"
		class="contab-ejercicios__nota">
			Reabrir un ejercicio cerrado lo puede hacer sólo el dueño del comercio.
		</small>

		<!-- Historial: cierres y reaperturas de ejercicios y de períodos, con el motivo. -->
		<div
		v-if="registros.length"
		class="contab-ejercicios__historial">
			<h6>Historial</h6>
			<div class="tabla-modulo-wrapper">
				<b-table
				responsive
				hover
				table-class="tabla-modulo contab-ejercicios__tabla"
				:fields="campos_del_historial"
				:items="registros"
				primary-key="id"
				data-testid="contabilidad-ejercicios-historial">

					<template #cell(created_at)="data">
						{{ fecha_corta(data.item.created_at) }}
					</template>

					<template #cell(action)="data">
						{{ etiqueta_de_accion_del_registro(data.item.action) }}
					</template>

					<template #cell(detalle)="data">
						<span v-if="data.item.detail">{{ data.item.detail }}</span>
						<span
						v-else-if="data.item.locked_until_after || data.item.locked_until_before"
						class="contab-ejercicios__cambio">
							{{ fecha_corta(data.item.locked_until_before) || 'sin cierre' }} → {{ fecha_corta(data.item.locked_until_after) || 'sin cierre' }}
						</span>
					</template>

				</b-table>
			</div>
		</div>

		<close-modal
		:ejercicio="ejercicio_elegido"
		@cerrado="al_cambiar_el_cierre"></close-modal>

		<reopen-modal
		:ejercicio="ejercicio_elegido"
		@reabierto="al_cambiar_el_cierre"></reopen-modal>

	</div>
</template>
<script>
import { fecha_corta, etiqueta_de_accion_del_registro } from '@/store/accounting'
import CloseModal from '@/components/accounting/fiscal-years/CloseModal'
import ReopenModal from '@/components/accounting/fiscal-years/ReopenModal'

/*
	Orquestador de la solapa «Ejercicios» de Contabilidad: solo layout y registro de sub-componentes.

	- Una tarjeta por ejercicio (fechas, estado, resultado) con «Revisar y cerrar» y, sólo para el dueño, «Reabrir».
	- Historial de cierres y reaperturas.
	- Los modales de cierre y de reapertura se abren desde acá.
*/
export default {
	components: {
		FiscalYearCard: () => import('@/components/accounting/fiscal-years/FiscalYearCard'),
		CloseModal,
		ReopenModal,
	},
	data() {
		return {
			/* Ya llegó la primera respuesta. */
			cargado: false,
			/* Ejercicios ordenados por inicio. */
			ejercicios: [],
			/* Últimos movimientos del historial. */
			registros: [],
			/* Ejercicio que están revisando los modales. */
			ejercicio_elegido: null,
			/* Columnas del historial. */
			campos_del_historial: [
				{ key: 'created_at', label: 'Fecha' },
				{ key: 'action', label: 'Movimiento' },
				{ key: 'detalle', label: 'Detalle' },
			],
		}
	},
	computed: {
		/**
		 * ¿El usuario puede escribir en la contabilidad (`contabilidad.editar`)? El dueño siempre puede.
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('contabilidad.editar')
		},
		hay_cerrados() {
			return this.ejercicios.some(function(ejercicio) {
				return ejercicio.status == 'closed'
			})
		},
		/**
		 * Id del último ejercicio cerrado: la API sólo deja reabrir ese.
		 *
		 * @returns {Number|null}
		 */
		id_del_ultimo_cerrado() {
			let id = null
			this.ejercicios.forEach(function(ejercicio) {
				if (ejercicio.status == 'closed') {
					id = ejercicio.id
				}
			})
			return id
		},
	},
	created() {
		this.cargar()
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
		 * @param {String} accion
		 * @returns {String} Nombre del movimiento del historial.
		 */
		etiqueta_de_accion_del_registro(accion) {
			return etiqueta_de_accion_del_registro(accion)
		},
		/**
		 * @param {Object} ejercicio
		 * @returns {Boolean} Es el último ejercicio cerrado.
		 */
		es_el_ultimo_cerrado(ejercicio) {
			return ejercicio.status == 'closed' && ejercicio.id == this.id_del_ultimo_cerrado
		},
		/**
		 * Pide los ejercicios y el historial.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.$store.dispatch('accounting/cargar_ejercicios')
			.then(function(datos) {
				self.cargado = true
				if (datos) {
					self.ejercicios = datos.models || []
					self.registros = datos.logs || []
				}
			})
		},
		/**
		 * Abre el modal de cierre con el ejercicio elegido.
		 *
		 * 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma sincrónica y el modal tiene
		 * que haber recibido ya el ejercicio por la prop.
		 *
		 * @param {Object} ejercicio
		 * @returns {void}
		 */
		abrir_cierre(ejercicio) {
			let self = this
			this.ejercicio_elegido = ejercicio
			this.$nextTick(function() {
				self.$bvModal.show('contabilidad-cerrar-ejercicio')
			})
		},
		/**
		 * Abre el modal de reapertura con el ejercicio elegido (mismo cuidado con el $nextTick).
		 *
		 * @param {Object} ejercicio
		 * @returns {void}
		 */
		abrir_reapertura(ejercicio) {
			let self = this
			this.ejercicio_elegido = ejercicio
			this.$nextTick(function() {
				self.$bvModal.show('contabilidad-reabrir-ejercicio')
			})
		},
		/**
		 * Se cerró o se reabrió un ejercicio: cambia el período bloqueado, así que además de los ejercicios se
		 * vuelve a pedir la configuración (el asiento manual la usa para avisar de fechas cerradas).
		 *
		 * @returns {void}
		 */
		al_cambiar_el_cierre() {
			this.$store.dispatch('accounting/cargar_configuracion')
			this.cargar()
		},
	},
}
</script>
<style lang="sass">
.contab-ejercicios
	max-width: 960px

	&__ayuda
		margin-bottom: 14px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__nota
		display: block
		margin-bottom: 14px
		color: var(--color-text-secondary)

	&__historial
		margin-top: 18px
		h6
			margin-bottom: 6px

	&__tabla
		td, th
			font-variant-numeric: tabular-nums
</style>
