<template>
	<b-modal
	id="contabilidad-documento-compra"
	size="md"
	modal-class="contab-documento"
	scrollable
	:title="titulo"
	@show="preparar_formulario">

		<p class="contab-documento__ayuda">
			ARCA pide la letra, el punto de venta y el número del comprobante, y el documento de quien lo emitió.
			Lo que completes acá se usa sólo en el libro de IVA y en los archivos para ARCA: no cambia la compra ni el gasto.
		</p>

		<b-form-group
		class="contab-documento__excluir">
			<b-form-checkbox
			v-model="excluido"
			data-testid="contabilidad-documento-excluir">
				No va al libro de IVA
			</b-form-checkbox>
			<small class="contab-documento__nota">
				Sirve para un comprobante que no corresponde declarar. Sale del libro y de los archivos, y queda
				anotado en el aviso de cuadre.
			</small>
		</b-form-group>

		<template v-if="!excluido">

			<b-form-group label="Tipo de comprobante">
				<b-form-select
				v-model="formulario.cbte_tipo"
				:options="opciones_de_tipo"
				data-testid="contabilidad-documento-tipo"></b-form-select>
			</b-form-group>

			<div class="contab-documento__fila">
				<b-form-group
				class="contab-documento__corto"
				label="Punto de venta">
					<b-form-input
					v-model="formulario.punto_venta"
					type="number"
					min="1"
					max="99999"
					placeholder="0001"
					data-testid="contabilidad-documento-punto-venta"></b-form-input>
				</b-form-group>

				<b-form-group
				class="contab-documento__largo"
				label="Número">
					<b-form-input
					v-model="formulario.cbte_numero"
					type="number"
					min="1"
					placeholder="00001234"
					data-testid="contabilidad-documento-numero"></b-form-input>
				</b-form-group>
			</div>

			<div class="contab-documento__fila">
				<b-form-group
				class="contab-documento__corto"
				label="Documento">
					<b-form-select
					v-model="formulario.doc_tipo"
					:options="opciones_de_documento"
					data-testid="contabilidad-documento-doc-tipo"></b-form-select>
				</b-form-group>

				<b-form-group
				class="contab-documento__largo"
				label="Número de documento">
					<b-form-input
					v-model="formulario.doc_numero"
					maxlength="20"
					placeholder="CUIT sin guiones"
					data-testid="contabilidad-documento-doc-numero"></b-form-input>
				</b-form-group>
			</div>

			<b-form-group label="Razón social o nombre">
				<b-form-input
				v-model="formulario.denominacion"
				maxlength="120"
				data-testid="contabilidad-documento-denominacion"></b-form-input>
			</b-form-group>

			<!-- Un gasto sólo guarda el IVA: el neto y la alícuota se proponen al 21%, y acá se pueden corregir. -->
			<template v-if="es_gasto">
				<div class="contab-documento__fila">
					<b-form-group
					class="contab-documento__largo"
					label="Neto gravado (opcional)">
						<b-form-input
						v-model="formulario.net_amount"
						type="number"
						min="0"
						step="0.01"
						data-testid="contabilidad-documento-neto"></b-form-input>
					</b-form-group>

					<b-form-group
					class="contab-documento__corto"
					label="Alícuota">
						<b-form-select
						v-model="formulario.vat_rate_code"
						:options="opciones_de_alicuota"
						data-testid="contabilidad-documento-alicuota"></b-form-select>
					</b-form-group>
				</div>
				<small class="contab-documento__nota">
					Si dejás el neto vacío, se calcula con el IVA del gasto al 21%.
				</small>
			</template>

		</template>

		<!-- Qué falta para guardar, en lenguaje claro. -->
		<div
		v-if="problemas.length"
		class="contab-documento__guia"
		data-testid="contabilidad-documento-guia">
			{{ problemas[0] }}
		</div>

		<!-- Error textual de la API dentro del modal. -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-documento__error"
		data-testid="contabilidad-documento-error">
			{{ error_de_la_api }}
		</b-alert>

		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide('contabilidad-documento-compra')">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			data-testid="contabilidad-documento-guardar"
			:disabled="problemas.length > 0 || guardando"
			@click="guardar">
				Guardar
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import { a_numero, etiqueta_de_alicuota, etiqueta_de_origen, mensaje_de_error, tipo_de_comprobante_de_letra } from '@/store/accounting'

/* Alícuotas que se pueden elegir para el neto de un gasto (código numérico de ARCA). */
const CODIGOS_DE_ALICUOTA = [5, 4, 6, 8, 9, 3]

/*
	Modal para completar los datos fiscales de una compra o de un gasto del libro de IVA: tipo, punto de venta,
	número, documento y razón social; en un gasto, además, el neto y la alícuota. También permite sacar el
	comprobante del libro («No va al libro»).

	Se abre desde afuera (el orquestador del libro lo muestra con $bvModal), así que se importa directo y no
	perezoso: el modal tiene que haber recibido el renglón por la prop antes del `show`.

	Props:
	- renglon: renglón del libro de compras que se está completando (null: ninguno).

	Eventos:
	- guardado: la API guardó los datos (el orquestador vuelve a pedir el libro).
*/
export default {
	props: {
		renglon: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Valores de los campos. */
			formulario: {
				cbte_tipo: null,
				punto_venta: '',
				cbte_numero: '',
				doc_tipo: 80,
				doc_numero: '',
				denominacion: '',
				net_amount: '',
				vat_rate_code: 5,
			},
			/* «No va al libro». */
			excluido: false,
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
			/* Hay un pedido en vuelo (candado del doble clic). */
			guardando: false,
		}
	},
	computed: {
		titulo() {
			return this.renglon ? 'Datos fiscales: ' + etiqueta_de_origen(this.renglon.source_type, this.renglon.source_id) : 'Datos fiscales'
		},
		/**
		 * ¿El renglón es un gasto? (pide neto y alícuota)
		 *
		 * @returns {Boolean}
		 */
		es_gasto() {
			return !!this.renglon && this.renglon.source_type == 'expenses'
		},
		/**
		 * Tipos de comprobante que se pueden elegir (facturas A, B, C y M).
		 *
		 * @returns {Array}
		 */
		opciones_de_tipo() {
			return [
				{ value: null, text: 'Elegí un tipo' },
				{ value: tipo_de_comprobante_de_letra('A'), text: 'Factura A' },
				{ value: tipo_de_comprobante_de_letra('B'), text: 'Factura B' },
				{ value: tipo_de_comprobante_de_letra('C'), text: 'Factura C' },
				{ value: tipo_de_comprobante_de_letra('M'), text: 'Factura M' },
			]
		},
		opciones_de_documento() {
			return [
				{ value: 80, text: 'CUIT' },
				{ value: 96, text: 'DNI' },
			]
		},
		opciones_de_alicuota() {
			let opciones = []
			CODIGOS_DE_ALICUOTA.forEach(function(codigo) {
				opciones.push({ value: codigo, text: etiqueta_de_alicuota(String(codigo).padStart(4, '0')) })
			})
			return opciones
		},
		/**
		 * Lo que falta para poder guardar. Vacía si se puede guardar.
		 *
		 * @returns {Array}
		 */
		problemas() {
			let problemas = []
			if (this.excluido) {
				return problemas
			}
			if (!this.formulario.cbte_tipo) {
				problemas.push('Elegí el tipo de comprobante.')
			}
			if (!(a_numero(this.formulario.punto_venta) >= 1 && a_numero(this.formulario.punto_venta) <= 99999)) {
				problemas.push('Escribí el punto de venta (entre 1 y 99999).')
			}
			if (!(a_numero(this.formulario.cbte_numero) >= 1)) {
				problemas.push('Escribí el número del comprobante.')
			}
			let documento = String(this.formulario.doc_numero || '').replace(/\D/g, '')
			if (!documento) {
				problemas.push('Escribí el CUIT o el DNI de quien emitió el comprobante.')
			} else if (this.formulario.doc_tipo == 80 && documento.length != 11) {
				problemas.push('El CUIT tiene 11 dígitos.')
			}
			if (!String(this.formulario.denominacion || '').trim()) {
				problemas.push('Escribí la razón social o el nombre.')
			}
			return problemas
		},
	},
	methods: {
		/**
		 * Se abre el modal: carga los datos que ya tiene el renglón (o los que propuso el sistema).
		 *
		 * @returns {void}
		 */
		preparar_formulario() {
			this.error_de_la_api = ''
			this.guardando = false
			this.excluido = false
			let renglon = this.renglon || {}
			this.formulario = {
				cbte_tipo: renglon.cbte_tipo || null,
				punto_venta: renglon.punto_venta || '',
				cbte_numero: renglon.cbte_numero || '',
				doc_tipo: renglon.doc_tipo == 96 ? 96 : 80,
				doc_numero: renglon.doc_numero && renglon.doc_numero != '0' ? String(renglon.doc_numero).replace(/^0+/, '') : '',
				denominacion: renglon.denominacion || '',
				net_amount: '',
				vat_rate_code: 5,
			}
		},
		/**
		 * Guarda los datos. Con error muestra el texto de la API dentro del modal, sin cerrarlo.
		 *
		 * @returns {void}
		 */
		guardar() {
			if (this.problemas.length || this.guardando || !this.renglon) {
				return
			}
			let self = this
			let cuerpo = {
				source_type: this.renglon.source_type,
				source_id: this.renglon.source_id,
				excluded: this.excluido ? 1 : 0,
			}
			if (!this.excluido) {
				cuerpo.cbte_tipo = Number(this.formulario.cbte_tipo)
				cuerpo.punto_venta = Number(this.formulario.punto_venta)
				cuerpo.cbte_numero = Number(this.formulario.cbte_numero)
				cuerpo.doc_tipo = Number(this.formulario.doc_tipo)
				cuerpo.doc_numero = String(this.formulario.doc_numero).replace(/\D/g, '')
				cuerpo.denominacion = String(this.formulario.denominacion).trim()
				/* Sólo un gasto con neto cargado manda el desglose; si no, la API lo propone. */
				if (this.es_gasto && a_numero(this.formulario.net_amount) > 0) {
					cuerpo.net_amount = a_numero(this.formulario.net_amount)
					cuerpo.vat_rate_code = Number(this.formulario.vat_rate_code)
				}
			}
			this.guardando = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/guardar_documento_de_compra', cuerpo)
			.then(function() {
				self.guardando = false
				self.$toast.success(self.excluido ? 'El comprobante salió del libro' : 'Datos del comprobante guardados')
				self.$bvModal.hide('contabilidad-documento-compra')
				self.$emit('guardado')
			})
			.catch(function(err) {
				self.guardando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudieron guardar los datos del comprobante.')
			})
		},
	},
}
</script>
<style lang="sass">
// Los modales de bootstrap-vue cuelgan de `body`, fuera de `#app`: colores por token y no por hexadecimal.
// Inputs con el trato de los modales prolijos (contexto/estilo_interfaz_empresa.md §3), scopeado por id.
#contabilidad-documento-compra
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.contab-documento
	&__ayuda
		margin-bottom: 14px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__nota
		display: block
		margin-top: 4px
		color: var(--color-text-secondary)

	&__fila
		display: flex
		flex-wrap: wrap
		gap: 0 12px

	&__corto
		flex: 1 1 140px

	&__largo
		flex: 2 1 200px

	&__guia
		padding: 8px 12px
		border-radius: 8px
		border: 1px solid var(--color-border)
		background: var(--bg-section)
		color: var(--color-text-secondary)

	&__error
		margin-top: 12px
</style>
