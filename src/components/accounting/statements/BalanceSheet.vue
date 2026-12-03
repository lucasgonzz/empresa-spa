<template>
	<div class="contab-balance">

		<div class="contab-balance__barra">
			<b-form-group
			class="contab-balance__campo"
			label="Al día">
				<b-form-input
				v-model="fecha_local"
				type="date"
				data-testid="contabilidad-balance-fecha"></b-form-input>
			</b-form-group>

			<div class="contab-balance__acciones">
				<b-button
				variant="primary"
				class="btn-modulo"
				data-testid="contabilidad-balance-ver"
				:disabled="!fecha_local"
				@click="cargar">
					Ver
				</b-button>
				<b-button
				variant="outline-secondary"
				class="btn-modulo"
				@click="elegir_hoy">
					Hoy
				</b-button>
			</div>
		</div>

		<b-form-checkbox
		v-model="comparar"
		class="contab-balance__comparar"
		data-testid="contabilidad-balance-comparar"
		@change="al_cambiar_comparativo">
			Comparar con la misma fecha del año anterior
		</b-form-checkbox>

		<b-alert
		v-if="cargado && !datos"
		show
		variant="danger"
		data-testid="contabilidad-balance-error">
			No se pudo armar el balance. Probá de nuevo en un momento.
		</b-alert>

		<template v-if="datos">

			<!-- La verificación de la ecuación contable: tiene que verse siempre. -->
			<div
			class="contab-balance__verificacion"
			:class="datos.cuadra ? 'contab-balance__verificacion--ok' : 'contab-balance__verificacion--error'"
			data-testid="contabilidad-balance-verificacion">
				<b-badge :variant="datos.cuadra ? 'success' : 'danger'">
					{{ datos.cuadra ? 'Cuadra' : 'No cuadra' }}
				</b-badge>
				<span>
					Activo $ {{ importe(datos.activo.total) }}
					{{ datos.cuadra ? '=' : '≠' }}
					Pasivo $ {{ importe(datos.pasivo.total) }} + Patrimonio neto $ {{ importe(datos.patrimonio_neto.total) }}
					<template v-if="!datos.cuadra">
						· Diferencia $ {{ importe(Math.abs(a_numero(datos.diferencia))) }}
					</template>
					<template v-else>✓</template>
				</span>
			</div>

			<small
			v-if="comparativo"
			class="contab-balance__periodo">
				Comparado con el {{ fecha_corta(comparativo.fecha) }}.
			</small>

			<statement-tree
			titulo="Activo"
			etiqueta_del_total="Total del activo"
			:bloque="datos.activo"
			:bloque_comparado="comparativo ? comparativo.activo : null"
			:con_comparativo="!!comparativo"></statement-tree>

			<statement-tree
			titulo="Pasivo"
			etiqueta_del_total="Total del pasivo"
			:bloque="datos.pasivo"
			:bloque_comparado="comparativo ? comparativo.pasivo : null"
			:con_comparativo="!!comparativo"></statement-tree>

			<!-- El resultado todavía no refundido en el patrimonio entra como un renglón más, sin tocar el mayor. -->
			<statement-tree
			titulo="Patrimonio neto"
			etiqueta_del_total="Total del patrimonio neto"
			:bloque="datos.patrimonio_neto"
			:bloque_comparado="comparativo ? comparativo.patrimonio_neto : null"
			:con_comparativo="!!comparativo"
			:fila_extra="resultado_sin_cerrar"></statement-tree>

			<small class="contab-balance__nota">
				«Resultado del ejercicio (sin cerrar)» es lo ganado o perdido desde el último cierre de ejercicio: pasa
				al patrimonio neto cuando se cierra el ejercicio.
			</small>

		</template>

	</div>
</template>
<script>
import moment from 'moment'
import { formato_importe, a_numero, fecha_corta } from '@/store/accounting'

/*
	Balance (estado de situación patrimonial) a una fecha: activo, pasivo y patrimonio neto en árbol, la
	verificación «Activo = Pasivo + Patrimonio neto» y, opcionalmente, el comparativo contra la misma fecha
	un año antes. Sale de las mismas líneas de asiento que sumas y saldos.
*/
export default {
	components: {
		StatementTree: () => import('@/components/accounting/statements/StatementTree'),
	},
	data() {
		return {
			/* Ya llegó la primera respuesta. */
			cargado: false,
			/* Cuerpo de la API (null si falló). */
			datos: null,
			/* Fecha del input 'YYYY-MM-DD' (por defecto, hoy). */
			fecha_local: moment().format('YYYY-MM-DD'),
			/* Casilla «Comparar con el año anterior». */
			comparar: false,
		}
	},
	computed: {
		/**
		 * Mismo cuerpo de la fecha comparada, o null si no se pidió.
		 *
		 * @returns {Object|null}
		 */
		comparativo() {
			return this.datos && this.datos.comparativo ? this.datos.comparativo : null
		},
		/**
		 * Renglón del resultado todavía no refundido, con su valor comparado si corresponde.
		 *
		 * @returns {Object}
		 */
		resultado_sin_cerrar() {
			return {
				name: 'Resultado del ejercicio (sin cerrar)',
				balance: this.datos ? this.datos.resultado_sin_cerrar : 0,
				comparado: this.comparativo ? this.comparativo.resultado_sin_cerrar : 0,
			}
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide el balance a la fecha elegida.
		 *
		 * @returns {void}
		 */
		cargar() {
			if (!this.fecha_local) {
				return
			}
			let self = this
			this.$store.dispatch('accounting/cargar_balance', { fecha: this.fecha_local, comparar: this.comparar })
			.then(function(datos) {
				self.datos = datos
				self.cargado = true
			})
		},
		/**
		 * Vuelve a hoy y lo pide.
		 *
		 * @returns {void}
		 */
		elegir_hoy() {
			this.fecha_local = moment().format('YYYY-MM-DD')
			this.cargar()
		},
		/**
		 * Se tildó o destildó el comparativo: se vuelve a pedir (el v-model se actualiza antes de que corra esto).
		 *
		 * @returns {void}
		 */
		al_cambiar_comparativo() {
			let self = this
			this.$nextTick(function() {
				self.cargar()
			})
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
		/**
		 * @param {*} valor
		 * @returns {Number}
		 */
		a_numero(valor) {
			return a_numero(valor)
		},
		/**
		 * @param {String} fecha
		 * @returns {String} Fecha como DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
	},
}
</script>
<style lang="sass">
.contab-balance
	&__barra
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 0 12px

	&__campo
		flex: 0 1 190px
		min-width: 150px

	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-bottom: 1rem

	&__comparar
		margin-bottom: 12px

	&__verificacion
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px 12px
		margin-bottom: 10px
		padding: 8px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-variant-numeric: tabular-nums
		&--error
			border-color: var(--color-text-danger-strong, #9c3a36)

	&__periodo
		display: block
		margin-bottom: 8px
		color: var(--color-text-secondary)

	&__nota
		display: block
		color: var(--color-text-secondary)

// Teléfono: la fecha ocupa todo el ancho.
@media (max-width: 575.98px)
	.contab-balance
		&__campo
			flex: 1 0 100%
