<template>
	<div
	class="contab-ejercicio"
	:class="{ 'contab-ejercicio--cerrado': cerrado }"
	:data-testid="'contabilidad-ejercicio-' + ejercicio.id">

		<div class="contab-ejercicio__cabecera">
			<strong class="contab-ejercicio__titulo">
				Ejercicio {{ fecha_corta(ejercicio.start_date) }} al {{ fecha_corta(ejercicio.end_date) }}
			</strong>
			<b-badge :variant="cerrado ? 'secondary' : 'success'">
				{{ cerrado ? 'Cerrado' : 'Abierto' }}
			</b-badge>
		</div>

		<!-- Ejercicio cerrado: el resultado que quedó y cuándo se cerró. -->
		<div
		v-if="cerrado"
		class="contab-ejercicio__datos">
			<div v-if="ejercicio.result_amount !== null && ejercicio.result_amount !== undefined">
				Resultado del ejercicio:
				<strong data-testid="contabilidad-ejercicio-resultado">$ {{ importe(ejercicio.result_amount) }}</strong>
			</div>
			<div v-if="ejercicio.closed_at">Cerrado el {{ fecha_corta(ejercicio.closed_at) }}.</div>
		</div>

		<!-- Ejercicio abierto: las fechas se pueden corregir (sólo con permiso de edición). -->
		<div
		v-else-if="puede_editar"
		class="contab-ejercicio__fechas">
			<b-form-group
			class="contab-ejercicio__campo"
			label="Desde">
				<b-form-input
				v-model="inicio_local"
				type="date"
				:disabled="!es_el_primero || guardando"
				data-testid="contabilidad-ejercicio-inicio"></b-form-input>
			</b-form-group>

			<b-form-group
			class="contab-ejercicio__campo"
			label="Hasta">
				<b-form-input
				v-model="fin_local"
				type="date"
				:disabled="guardando"
				data-testid="contabilidad-ejercicio-fin"></b-form-input>
			</b-form-group>

		</div>

		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-ejercicio__error"
		data-testid="contabilidad-ejercicio-error">
			{{ error_de_la_api }}
		</b-alert>

		<!-- Botones en un solo renglón, alineados a la derecha. -->
		<div class="contab-ejercicio__acciones">
			<b-button
			v-if="!cerrado && puede_editar"
			variant="outline-primary"
			class="btn-modulo"
			data-testid="contabilidad-ejercicio-guardar-fechas"
			:disabled="!fechas_cambiaron || !fechas_validas || guardando"
			@click="guardar_fechas">
				Guardar fechas
			</b-button>

			<b-button
			v-if="!cerrado && puede_editar"
			variant="primary"
			class="btn-modulo"
			data-testid="contabilidad-ejercicio-cerrar"
			@click="$emit('revisar-y-cerrar', ejercicio)">
				Revisar y cerrar
			</b-button>

			<!-- Sólo el dueño reabre, y sólo el último ejercicio cerrado. -->
			<b-button
			v-if="puede_reabrir"
			variant="outline-danger"
			class="btn-modulo"
			data-testid="contabilidad-ejercicio-reabrir"
			@click="$emit('reabrir', ejercicio)">
				Reabrir
			</b-button>
		</div>

	</div>
</template>
<script>
import { formato_importe, fecha_corta, mensaje_de_error } from '@/store/accounting'

/*
	Tarjeta de un ejercicio contable: fechas (editables si está abierto), estado, resultado y las acciones
	«Revisar y cerrar» y «Reabrir».

	Props:
	- ejercicio: { id, start_date, end_date, status, closed_at, result_amount }.
	- es_el_primero: el ejercicio es el primero (sólo ese permite cambiar la fecha de inicio).
	- puede_editar: tiene `contabilidad.editar`.
	- puede_reabrir: es el dueño y este es el último ejercicio cerrado.

	Eventos:
	- revisar-y-cerrar: se tocó «Revisar y cerrar» (viaja el ejercicio).
	- reabrir: se tocó «Reabrir» (viaja el ejercicio).
	- actualizado: se guardaron las fechas (el orquestador vuelve a pedir los ejercicios).
*/
export default {
	props: {
		ejercicio: {
			type: Object,
			required: true,
		},
		es_el_primero: {
			type: Boolean,
			default: false,
		},
		puede_editar: {
			type: Boolean,
			default: false,
		},
		puede_reabrir: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/* Fechas en edición 'YYYY-MM-DD'. */
			inicio_local: String(this.ejercicio.start_date).substring(0, 10),
			fin_local: String(this.ejercicio.end_date).substring(0, 10),
			/* Hay un pedido en vuelo (candado del doble clic). */
			guardando: false,
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
		}
	},
	computed: {
		cerrado() {
			return this.ejercicio.status == 'closed'
		},
		fechas_cambiaron() {
			return this.inicio_local != String(this.ejercicio.start_date).substring(0, 10)
				|| this.fin_local != String(this.ejercicio.end_date).substring(0, 10)
		},
		/**
		 * ¿Las dos fechas están cargadas y el fin es posterior al inicio?
		 *
		 * @returns {Boolean}
		 */
		fechas_validas() {
			return !!this.inicio_local && !!this.fin_local && this.fin_local > this.inicio_local
		},
	},
	methods: {
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
		/**
		 * @param {String} fecha
		 * @returns {String} Fecha como DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * Guarda las fechas del ejercicio. Con error muestra el texto de la API sin perder lo escrito.
		 *
		 * @returns {void}
		 */
		guardar_fechas() {
			if (this.guardando || !this.fechas_validas) {
				return
			}
			let self = this
			this.guardando = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/guardar_fechas_de_ejercicio', {
				id: this.ejercicio.id,
				start_date: this.inicio_local,
				end_date: this.fin_local,
			})
			.then(function() {
				self.guardando = false
				self.$toast.success('Fechas del ejercicio guardadas')
				self.$emit('actualizado')
			})
			.catch(function(err) {
				self.guardando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudieron guardar las fechas del ejercicio.')
			})
		},
	},
}
</script>
<style lang="sass">
.contab-ejercicio
	margin-bottom: 14px
	padding: 14px 16px
	border-radius: 12px
	border: 1px solid var(--color-border)
	background: var(--bg-card)
	color: var(--color-text-primary)
	&--cerrado
		background: var(--bg-section)

	&__cabecera
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px 12px
		margin-bottom: 8px

	&__datos
		margin-bottom: 8px
		font-variant-numeric: tabular-nums

	&__fechas
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 0 12px

	// Campos de fecha con ancho fijo en un renglón (el .form-group global los estira o los angosta).
	&__fechas &__campo
		flex: 0 0 200px
		width: 200px
		max-width: 100%
		min-width: 0

	&__error
		margin-bottom: 10px

	&__acciones
		display: flex
		flex-wrap: wrap
		justify-content: flex-end
		gap: 8px

// Teléfono: cada fecha ocupa todo el ancho.
@media (max-width: 575.98px)
	.contab-ejercicio
		&__fechas &__campo
			flex: 1 0 100%
			width: 100%
		&__acciones
			justify-content: stretch
			.btn
				flex: 1 1 100%
</style>
