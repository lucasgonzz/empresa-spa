<template>
	<b-modal
	id="contabilidad-cerrar-ejercicio"
	size="lg"
	modal-class="contab-cerrar"
	scrollable
	:title="titulo"
	@show="cargar_vista_previa">

		<p class="contab-cerrar__ayuda">
			Al cerrar el ejercicio el sistema revalúa lo que está en moneda extranjera, pasa el resultado a
			patrimonio neto (asiento de refundición), cierra las cuentas patrimoniales y abre el ejercicio siguiente
			con los mismos saldos. Los períodos hasta el cierre quedan bloqueados. Esto es lo que va a pasar:
		</p>

		<div
		v-if="cargando"
		class="contab-cerrar__cargando">
			Revisando el ejercicio...
		</div>

		<b-alert
		v-else-if="!vista"
		show
		variant="danger"
		data-testid="contabilidad-cerrar-sin-vista">
			No se pudo revisar el ejercicio. Cerrá esta ventana y probá de nuevo.
		</b-alert>

		<template v-else>

			<!-- Chequeos previos: cada uno con su tilde o su cruz y, si falla, qué hay que hacer. -->
			<ul
			class="contab-cerrar__chequeos"
			data-testid="contabilidad-cerrar-chequeos">
				<li
				v-for="chequeo in vista.checks"
				:key="chequeo.key"
				class="contab-cerrar__chequeo"
				:class="chequeo.ok ? 'contab-cerrar__chequeo--ok' : 'contab-cerrar__chequeo--error'">
					<span class="contab-cerrar__marca">{{ chequeo.ok ? '✓' : '✕' }}</span>
					<span>{{ chequeo.message }}</span>
				</li>
			</ul>

			<!-- Revaluación de saldos en moneda extranjera que se va a asentar. -->
			<div
			v-if="revaluacion.length"
			class="contab-cerrar__bloque"
			data-testid="contabilidad-cerrar-revaluacion">
				<h6>Revaluación de saldos en moneda extranjera</h6>
				<div class="contab-cerrar__scroll">
					<table class="contab-cerrar__tabla">
						<thead>
							<tr>
								<th>Cuenta</th>
								<th>Tipo</th>
								<th class="text-right">Antes</th>
								<th class="text-right">Después</th>
								<th class="text-right">Diferencia</th>
							</tr>
						</thead>
						<tbody>
							<tr
							v-for="(linea, index) in revaluacion"
							:key="'rev-' + index">
								<td>{{ linea.nombre }}</td>
								<td>{{ etiqueta_de_tipo_de_revaluacion(linea.tipo) }}</td>
								<td class="text-right">$ {{ importe(linea.pesos_antes) }}</td>
								<td class="text-right">$ {{ importe(linea.pesos_despues) }}</td>
								<td class="text-right"><strong>$ {{ importe(linea.diferencia) }}</strong></td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>

			<!-- Refundición: cada cuenta de resultado que se salda contra el resultado del ejercicio. -->
			<div
			v-if="refundicion.length"
			class="contab-cerrar__bloque"
			data-testid="contabilidad-cerrar-refundicion">
				<h6>Refundición de cuentas de resultado</h6>
				<div class="contab-cerrar__scroll">
					<table class="contab-cerrar__tabla">
						<thead>
							<tr>
								<th>Cuenta</th>
								<th class="text-right">Saldo (debe - haber)</th>
							</tr>
						</thead>
						<tbody>
							<tr
							v-for="linea in refundicion"
							:key="'ref-' + linea.code">
								<td>{{ linea.code }} {{ linea.name }}</td>
								<td class="text-right">$ {{ importe(linea.saldo) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>

			<div
			class="contab-cerrar__resultado"
			data-testid="contabilidad-cerrar-resultado">
				Resultado del ejercicio:
				<strong>$ {{ importe(vista.resultado) }}</strong>
			</div>

		</template>

		<!-- Error textual de la API (el chequeo que falló, o «el ejercicio ya está cerrado»). -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-cerrar__error"
		data-testid="contabilidad-cerrar-error">
			{{ error_de_la_api }}
		</b-alert>

		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide('contabilidad-cerrar-ejercicio')">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			data-testid="contabilidad-cerrar-confirmar"
			:disabled="!puede_cerrar || cerrando"
			@click="cerrar">
				Cerrar ejercicio
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import { formato_importe, fecha_corta, mensaje_de_error, etiqueta_de_tipo_de_revaluacion } from '@/store/accounting'

/*
	Modal «Revisar y cerrar» un ejercicio: pide la vista previa a la API (no cierra nada), muestra los
	chequeos con tilde o cruz, la revaluación y la refundición que se van a asentar y el resultado, y recién
	con «Cerrar ejercicio» hace el cierre. Se abre desde afuera, así que se importa directo.

	Props:
	- ejercicio: ejercicio que se revisa (null: ninguno).

	Eventos:
	- cerrado: la API cerró el ejercicio (el orquestador vuelve a pedir los ejercicios y la configuración).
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
			/* Vista previa de la API (null mientras carga o si falló). */
			vista: null,
			/* Se está pidiendo la vista previa. */
			cargando: false,
			/* Hay un cierre en vuelo (candado del doble clic). */
			cerrando: false,
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
		}
	},
	computed: {
		titulo() {
			return this.ejercicio
				? 'Cerrar el ejercicio del ' + fecha_corta(this.ejercicio.start_date) + ' al ' + fecha_corta(this.ejercicio.end_date)
				: 'Cerrar el ejercicio'
		},
		puede_cerrar() {
			return !!this.vista && !!this.vista.puede_cerrar && !this.cargando
		},
		/**
		 * Renglones de la revaluación: { tipo, nombre, saldo_en_moneda, pesos_antes, pesos_despues, diferencia }.
		 *
		 * @returns {Array}
		 */
		revaluacion() {
			return this.vista && this.vista.revaluacion ? this.vista.revaluacion : []
		},
		/**
		 * Renglones de la refundición: { code, name, saldo } con saldo = debe - haber.
		 *
		 * @returns {Array}
		 */
		refundicion() {
			return this.vista && this.vista.refundicion ? this.vista.refundicion : []
		},
	},
	methods: {
		/**
		 * @param {String} tipo Tipo de renglón de la revaluación.
		 * @returns {String} Nombre legible.
		 */
		etiqueta_de_tipo_de_revaluacion(tipo) {
			return etiqueta_de_tipo_de_revaluacion(tipo)
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
		/**
		 * Se abre el modal: pide la vista previa del ejercicio.
		 *
		 * @returns {void}
		 */
		cargar_vista_previa() {
			if (!this.ejercicio) {
				return
			}
			let self = this
			this.vista = null
			this.error_de_la_api = ''
			this.cerrando = false
			this.cargando = true
			this.$store.dispatch('accounting/cargar_vista_previa_de_ejercicio', this.ejercicio.id)
			.then(function(vista) {
				self.cargando = false
				self.vista = vista
			})
		},
		/**
		 * Cierra el ejercicio. Con error muestra el texto de la API sin cerrar el modal.
		 *
		 * @returns {void}
		 */
		cerrar() {
			if (!this.puede_cerrar || this.cerrando) {
				return
			}
			let self = this
			this.cerrando = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/cerrar_ejercicio', this.ejercicio.id)
			.then(function() {
				self.cerrando = false
				self.$toast.success('Ejercicio cerrado')
				self.$bvModal.hide('contabilidad-cerrar-ejercicio')
				self.$emit('cerrado')
			})
			.catch(function(err) {
				self.cerrando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo cerrar el ejercicio.')
			})
		},
	},
}
</script>
<style lang="sass">
// Los modales de bootstrap-vue cuelgan de `body`, fuera de `#app`: colores por token y no por hexadecimal.
.contab-cerrar
	&__ayuda
		margin-bottom: 14px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__cargando
		padding: 16px 0
		color: var(--color-text-secondary)

	&__chequeos
		margin: 0 0 14px
		padding: 0
		list-style: none

	&__chequeo
		display: flex
		gap: 10px
		padding: 6px 0
		border-bottom: 1px solid var(--color-border)
		&--ok .contab-cerrar__marca
			color: var(--color-text-success-strong, #1e6b3a)
		&--error .contab-cerrar__marca
			color: var(--color-text-danger-strong, #9c3a36)

	&__marca
		flex: 0 0 18px
		font-weight: 700

	&__bloque
		margin-bottom: 14px
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-section)
		h6
			margin-bottom: 6px

	// Tablas chicas dentro del bloque: scrollean dentro de su caja en el teléfono.
	&__scroll
		overflow-x: auto

	&__tabla
		width: 100%
		font-variant-numeric: tabular-nums
		th, td
			padding: 3px 8px
			white-space: nowrap
		th
			color: var(--color-text-secondary)
			font-weight: 600

	&__resultado
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-variant-numeric: tabular-nums

	&__error
		margin-top: 12px
</style>
