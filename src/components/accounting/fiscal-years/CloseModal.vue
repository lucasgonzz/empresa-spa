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
			v-if="lineas_de_revaluacion.length"
			class="contab-cerrar__bloque"
			data-testid="contabilidad-cerrar-revaluacion">
				<h6>Revaluación de saldos en moneda extranjera</h6>
				<div
				v-for="(linea, index) in lineas_de_revaluacion"
				:key="'rev-' + index"
				class="contab-cerrar__linea">
					<span>{{ linea.nombre }}</span>
					<strong>$ {{ importe(linea.importe) }}</strong>
				</div>
			</div>

			<!-- Refundición: cada cuenta de resultado que se salda contra el resultado del ejercicio. -->
			<div
			v-if="lineas_de_refundicion.length"
			class="contab-cerrar__bloque"
			data-testid="contabilidad-cerrar-refundicion">
				<h6>Refundición de cuentas de resultado</h6>
				<div
				v-for="(linea, index) in lineas_de_refundicion"
				:key="'ref-' + index"
				class="contab-cerrar__linea">
					<span>{{ linea.nombre }}</span>
					<strong>$ {{ importe(linea.importe) }}</strong>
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
import { formato_importe, a_numero, fecha_corta, mensaje_de_error } from '@/store/accounting'

/**
 * Convierte una lista de líneas de la vista previa en { nombre, importe }, leyendo los nombres de campo
 * que puede mandar la API para la cuenta y el importe.
 *
 * @param {*} lista Arreglo de líneas; cualquier otra cosa se ignora.
 * @returns {Array}
 */
function normalizar_lineas(lista) {
	let lineas = []
	if (!Array.isArray(lista)) {
		return lineas
	}
	lista.forEach(function(item) {
		let nombre = item.name || item.account_name || item.account || item.descripcion || ''
		let importe = item.amount !== undefined ? item.amount : (item.importe !== undefined ? item.importe : (item.diferencia !== undefined ? item.diferencia : item.balance))
		if (nombre) {
			lineas.push({ nombre: nombre, importe: a_numero(importe) })
		}
	})
	return lineas
}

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
		lineas_de_revaluacion() {
			return this.vista ? normalizar_lineas(this.vista.revaluacion) : []
		},
		lineas_de_refundicion() {
			return this.vista ? normalizar_lineas(this.vista.refundicion) : []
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

	&__linea
		display: flex
		justify-content: space-between
		gap: 12px
		padding: 2px 0
		font-variant-numeric: tabular-nums

	&__resultado
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-variant-numeric: tabular-nums

	&__error
		margin-top: 12px
