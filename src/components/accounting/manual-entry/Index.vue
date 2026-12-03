<template>
	<b-modal
	id="contabilidad-asiento-manual"
	size="lg"
	modal-class="contab-manual"
	scrollable
	:title="titulo"
	@show="preparar_formulario">

		<p class="contab-manual__ayuda">
			Cada renglón va al <strong>debe</strong> o al <strong>haber</strong> de una cuenta. El asiento se
			puede guardar cuando el total del debe es igual al total del haber.
		</p>

		<div class="contab-manual__cabecera">
			<b-form-group
			class="contab-manual__fecha"
			label="Fecha">
				<b-form-input
				v-model="fecha"
				type="date"
				data-testid="contabilidad-manual-fecha"></b-form-input>
			</b-form-group>

			<b-form-group
			class="contab-manual__descripcion"
			label="Descripción">
				<b-form-input
				v-model="descripcion"
				maxlength="255"
				placeholder="Por ejemplo: Aporte de capital del socio"
				data-testid="contabilidad-manual-descripcion"></b-form-input>
			</b-form-group>
		</div>

		<entry-lines
		:lineas="lineas"
		:opciones_cuentas="opciones_cuentas"
		:opciones_centros="opciones_centros"
		@cambiar-renglon="cambiar_renglon"
		@agregar="agregar_renglon"
		@quitar="quitar_renglon"></entry-lines>

		<!-- Totales vivos: se recalculan con cada tecla. -->
		<div
		class="contab-manual__totales"
		:class="{ 'contab-manual__totales--ok': balancea, 'contab-manual__totales--error': hay_importes && !balancea }"
		data-testid="contabilidad-manual-totales">
			<div>
				<span class="contab-manual__etiqueta">Total debe</span>
				<strong data-testid="contabilidad-manual-total-debe">{{ importe(total_debe) }}</strong>
			</div>
			<div>
				<span class="contab-manual__etiqueta">Total haber</span>
				<strong data-testid="contabilidad-manual-total-haber">{{ importe(total_haber) }}</strong>
			</div>
			<div>
				<span class="contab-manual__etiqueta">Diferencia</span>
				<strong data-testid="contabilidad-manual-diferencia">{{ importe(Math.abs(diferencia_en_centavos) / 100) }}</strong>
			</div>
		</div>

		<!-- Guía: qué falta para poder guardar, y un atajo para cuadrar la diferencia. -->
		<div
		v-if="problemas.length"
		class="contab-manual__guia"
		data-testid="contabilidad-manual-guia">
			<span>{{ problemas[0] }}</span>
			<b-button
			v-if="hay_importes && diferencia_en_centavos != 0"
			size="sm"
			variant="link"
			data-testid="contabilidad-manual-cuadrar"
			@click="cuadrar_diferencia">
				Cuadrar con un renglón nuevo
			</b-button>
		</div>

		<!-- Error textual de la API (período cerrado, no balancea, cuenta padre...). -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-manual__error"
		data-testid="contabilidad-manual-error">
			{{ error_de_la_api }}
		</b-alert>

		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide('contabilidad-asiento-manual')">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			data-testid="contabilidad-manual-guardar"
			:disabled="problemas.length > 0 || guardando"
			@click="guardar">
				Guardar asiento
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import { formato_importe, a_numero, a_centavos, fecha_corta, mensaje_de_error } from '@/store/accounting'
import moment from 'moment'

/* Contador para darle a cada renglón una clave estable (el v-for no puede usar el índice si se quitan renglones). */
let proxima_clave = 1

/*
	Modal de asiento manual (alta y edición): fecha, descripción y renglones cuenta/debe/haber.

	La validación de que el asiento balancea se hace en pantalla antes de enviar: "Guardar asiento"
	queda deshabilitado hasta que la suma del debe es igual a la del haber, y mientras tanto el modal
	dice qué falta. La API vuelve a validar y su mensaje (período cerrado, no balancea, cuenta padre)
	se muestra textual dentro del modal.

	Eventos:
	- guardado: el asiento se guardó (el orquestador vuelve a pedir la vista activa).
*/
export default {
	components: {
		EntryLines: () => import('@/components/accounting/manual-entry/EntryLines'),
	},
	props: {
		/* Asiento manual a editar (ya normalizado por el store); null para uno nuevo. */
		asiento: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Fecha del asiento 'YYYY-MM-DD'. */
			fecha: '',
			/* Descripción libre. */
			descripcion: '',
			/* Renglones en edición: [{ clave, accounting_account_id, debit, credit }]. */
			lineas: [],
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
			/* Hay un pedido en vuelo (candado del doble clic). */
			guardando: false,
		}
	},
	computed: {
		titulo() {
			return this.asiento ? 'Editar asiento manual N° ' + this.asiento.num : 'Nuevo asiento manual'
		},
		/**
		 * Opciones del select de centros de costo del renglón: vacío sin la extensión `centros_de_costo` (no hay
		 * columna Centro). Incluye los centros que ya usa el asiento que se edita, aunque hoy estén desactivados.
		 *
		 * @returns {Array}
		 */
		opciones_centros() {
			if (!this.hasExtencion('centros_de_costo')) {
				return []
			}
			let usados = {}
			if (this.asiento) {
				this.asiento.lines.forEach(function(linea) {
					if (linea.cost_center_id) {
						usados[linea.cost_center_id] = true
					}
				})
			}
			let opciones = [{ value: null, text: 'Sin centro' }]
			this.$store.state.cost_center.centros.forEach(function(centro) {
				let activo = Number(centro.is_active) == 1
				if (activo || usados[centro.id]) {
					opciones.push({ value: centro.id, text: centro.code + ' · ' + centro.name + (activo ? '' : ' (desactivado)') })
				}
			})
			return opciones
		},
		/**
		 * Opciones del select de cuentas: las imputables activas, más las que ya usa el asiento que se
		 * está editando (aunque hoy estén desactivadas, para no perderlas al guardar).
		 *
		 * @returns {Array}
		 */
		opciones_cuentas() {
			let usadas = {}
			if (this.asiento) {
				this.asiento.lines.forEach(function(linea) {
					usadas[linea.accounting_account_id] = true
				})
			}
			let opciones = [{ value: null, text: 'Elegí una cuenta' }]
			this.$store.state.accounting.cuentas.forEach(function(cuenta) {
				let imputable = Number(cuenta.is_postable) == 1
				let activa = Number(cuenta.is_active) == 1
				if (imputable && (activa || usadas[cuenta.id])) {
					opciones.push({ value: cuenta.id, text: cuenta.code + ' · ' + cuenta.name + (activa ? '' : ' (desactivada)') })
				}
			})
			return opciones
		},
		total_debe() {
			let total = 0
			this.lineas.forEach(function(linea) {
				total += a_numero(linea.debit)
			})
			return total
		},
		total_haber() {
			let total = 0
			this.lineas.forEach(function(linea) {
				total += a_numero(linea.credit)
			})
			return total
		},
		/**
		 * Diferencia debe - haber en centavos enteros (se compara en centavos para evitar errores de coma flotante).
		 *
		 * @returns {Number}
		 */
		diferencia_en_centavos() {
			let debe = 0
			let haber = 0
			this.lineas.forEach(function(linea) {
				debe += a_centavos(linea.debit)
				haber += a_centavos(linea.credit)
			})
			return debe - haber
		},
		/* ¿Se cargó algún importe? */
		hay_importes() {
			return this.total_debe > 0 || this.total_haber > 0
		},
		/* ¿El total del debe es igual al del haber (y hay algo cargado)? */
		balancea() {
			return this.hay_importes && this.diferencia_en_centavos == 0
		},
		/**
		 * Renglones que tienen algún dato cargado (los vacíos se ignoran).
		 *
		 * @returns {Array}
		 */
		lineas_con_datos() {
			return this.lineas.filter(function(linea) {
				return !!linea.accounting_account_id || a_numero(linea.debit) > 0 || a_numero(linea.credit) > 0
			})
		},
		/**
		 * Lo que falta para poder guardar, en lenguaje claro y por orden de importancia. Si está vacía,
		 * el asiento se puede guardar.
		 *
		 * @returns {Array}
		 */
		problemas() {
			let problemas = []
			if (!this.fecha) {
				problemas.push('Elegí la fecha del asiento.')
			}
			let cierre = this.$store.state.accounting.cierre_hasta
			if (this.fecha && cierre && this.fecha <= cierre) {
				problemas.push('La fecha cae en un período cerrado (hasta el ' + fecha_corta(cierre) + '). Elegí una fecha posterior.')
			}
			if (!String(this.descripcion).trim()) {
				problemas.push('Escribí una descripción para reconocer el asiento más adelante.')
			}
			if (this.lineas_con_datos.length < 2) {
				problemas.push('Un asiento necesita al menos dos renglones con cuenta e importe.')
			}
			let incompletos = this.lineas_con_datos.filter(function(linea) {
				return !linea.accounting_account_id || (a_numero(linea.debit) <= 0 && a_numero(linea.credit) <= 0)
			})
			if (incompletos.length) {
				problemas.push('Hay renglones sin cuenta o sin importe: completalos o dejalos vacíos.')
			}
			let dobles = this.lineas_con_datos.filter(function(linea) {
				return a_numero(linea.debit) > 0 && a_numero(linea.credit) > 0
			})
			if (dobles.length) {
				problemas.push('Cada renglón va al debe o al haber, no a los dos.')
			}
			if (this.hay_importes && this.diferencia_en_centavos != 0) {
				let falta = Math.abs(this.diferencia_en_centavos) / 100
				problemas.push('El asiento no balancea: falta cargar ' + this.importe(falta) + ' al ' + (this.diferencia_en_centavos > 0 ? 'haber' : 'debe') + '.')
			}
			return problemas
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
		 * Arma un renglón vacío con una clave nueva.
		 *
		 * @returns {Object}
		 */
		renglon_vacio() {
			return { clave: proxima_clave++, accounting_account_id: null, cost_center_id: null, debit: '', credit: '' }
		},
		/**
		 * Se abre el modal: carga el asiento a editar o deja el formulario en blanco con dos renglones.
		 *
		 * @returns {void}
		 */
		preparar_formulario() {
			let self = this
			// Centros de costo para la columna Centro (sólo con la extensión).
			if (this.hasExtencion('centros_de_costo')) {
				this.$store.dispatch('cost_center/cargar')
			}
			this.error_de_la_api = ''
			this.guardando = false
			if (this.asiento) {
				this.fecha = String(this.asiento.date).substring(0, 10)
				this.descripcion = this.asiento.description
				this.lineas = []
				this.asiento.lines.forEach(function(linea) {
					let renglon = self.renglon_vacio()
					renglon.accounting_account_id = linea.accounting_account_id
					renglon.cost_center_id = linea.cost_center_id ? linea.cost_center_id : null
					renglon.debit = linea.debit > 0 ? linea.debit : ''
					renglon.credit = linea.credit > 0 ? linea.credit : ''
					self.lineas.push(renglon)
				})
				return
			}
			this.fecha = moment().format('YYYY-MM-DD')
			this.descripcion = ''
			this.lineas = [this.renglon_vacio(), this.renglon_vacio()]
		},
		/**
		 * Aplica un cambio de un renglón. Al escribir un importe en el debe se vacía el haber del mismo
		 * renglón (y al revés): un renglón va a un solo lado.
		 *
		 * @param {Object} cambio { index, campo, valor }
		 * @returns {void}
		 */
		cambiar_renglon(cambio) {
			let renglon = this.lineas[cambio.index]
			if (!renglon) {
				return
			}
			this.$set(renglon, cambio.campo, cambio.valor)
			if (cambio.campo == 'debit' && a_numero(cambio.valor) > 0) {
				this.$set(renglon, 'credit', '')
			}
			if (cambio.campo == 'credit' && a_numero(cambio.valor) > 0) {
				this.$set(renglon, 'debit', '')
			}
		},
		/**
		 * Suma un renglón vacío al final.
		 *
		 * @returns {void}
		 */
		agregar_renglon() {
			this.lineas.push(this.renglon_vacio())
		},
		/**
		 * Saca un renglón (siempre quedan al menos dos).
		 *
		 * @param {Number} index Posición del renglón.
		 * @returns {void}
		 */
		quitar_renglon(index) {
			if (this.lineas.length > 2) {
				this.lineas.splice(index, 1)
			}
		},
		/**
		 * Agrega un renglón con la diferencia, del lado que falta, para que el asiento balancee.
		 * La cuenta la elige el usuario.
		 *
		 * @returns {void}
		 */
		cuadrar_diferencia() {
			let diferencia = this.diferencia_en_centavos
			if (diferencia == 0) {
				return
			}
			let renglon = this.renglon_vacio()
			let importe = Math.abs(diferencia) / 100
			if (diferencia > 0) {
				renglon.credit = importe
			} else {
				renglon.debit = importe
			}
			/* Si hay un renglón vacío al final, se usa en vez de agregar otro. */
			let ultimo = this.lineas[this.lineas.length - 1]
			let ultimo_vacio = ultimo && !ultimo.accounting_account_id && a_numero(ultimo.debit) <= 0 && a_numero(ultimo.credit) <= 0
			if (ultimo_vacio) {
				this.lineas.splice(this.lineas.length - 1, 1, renglon)
			} else {
				this.lineas.push(renglon)
			}
		},
		/**
		 * Guarda el asiento (alta o edición). Con error muestra el mensaje textual de la API sin cerrar el modal.
		 *
		 * @returns {void}
		 */
		guardar() {
			if (this.problemas.length || this.guardando) {
				return
			}
			let self = this
			let renglones = []
			this.lineas_con_datos.forEach(function(linea) {
				let renglon = {
					accounting_account_id: linea.accounting_account_id,
					debit: a_numero(linea.debit),
					credit: a_numero(linea.credit),
				}
				// El centro viaja sólo si se eligió uno (sin la extensión la clave no existe).
				if (linea.cost_center_id) {
					renglon.cost_center_id = linea.cost_center_id
				}
				renglones.push(renglon)
			})
			this.guardando = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/guardar_asiento', {
				id: this.asiento ? this.asiento.id : null,
				date: this.fecha,
				description: String(this.descripcion).trim(),
				lines: renglones,
			})
			.then(function() {
				self.guardando = false
				self.$toast.success('Asiento guardado')
				self.$bvModal.hide('contabilidad-asiento-manual')
				self.$emit('guardado')
			})
			.catch(function(err) {
				self.guardando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo guardar el asiento. Revisá los datos e intentá de nuevo.')
			})
		},
	},
}
</script>
<style lang="sass">
// Inputs del modal con el trato de los modales prolijos del sistema (ver contexto/estilo_interfaz_empresa.md §3).
#contabilidad-asiento-manual
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.contab-manual
	&__ayuda
		margin-bottom: 14px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__cabecera
		display: flex
		flex-wrap: wrap
		gap: 0 12px

	&__fecha
		flex: 0 1 180px
		min-width: 150px

	&__descripcion
		flex: 1 1 260px

	&__totales
		display: flex
		flex-wrap: wrap
		justify-content: flex-end
		gap: 8px 28px
		margin-top: 14px
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-section)
		color: var(--color-text-primary)
		font-variant-numeric: tabular-nums
		&--ok
			border-color: var(--color-text-success-strong, #1f7a3d)
		&--error
			border-color: var(--color-text-danger-strong, #9c3a36)

	&__etiqueta
		display: block
		font-size: 0.8rem
		color: var(--color-text-secondary)

	&__guia
		display: flex
		flex-wrap: wrap
		align-items: center
		justify-content: space-between
		gap: 4px 12px
		margin-top: 10px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__error
		margin: 10px 0 0
</style>
