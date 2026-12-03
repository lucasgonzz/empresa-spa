<template>
	<div class="contab-posicion">

		<b-alert
		v-if="cargado && !datos"
		show
		variant="danger"
		data-testid="contabilidad-posicion-error">
			No se pudo calcular la posición de IVA. Probá de nuevo en un momento.
		</b-alert>

		<template v-if="datos">

			<!-- Resumen del mes elegido, en una frase. -->
			<div
			v-if="ultimo"
			class="contab-posicion__resumen"
			:class="{ 'contab-posicion__resumen--pagar': a_pagar > 0 }"
			data-testid="contabilidad-posicion-resumen">
				<strong>{{ nombre_del_mes }}:</strong>
				<template v-if="a_pagar > 0">
					IVA a pagar <strong>$ {{ importe(a_pagar) }}</strong>.
				</template>
				<template v-else>
					no hay IVA a pagar.
				</template>
				<template v-if="tecnico_a_favor > 0">
					Saldo técnico a favor para el mes siguiente: $ {{ importe(tecnico_a_favor) }}.
				</template>
				<template v-if="libre_a_favor > 0">
					Saldo de libre disponibilidad a favor: $ {{ importe(libre_a_favor) }}.
				</template>
			</div>

			<b-alert
			v-if="!meses.length"
			show
			variant="info"
			data-testid="contabilidad-posicion-vacia">
				Todavía no hay meses para mostrar: la posición de IVA arranca en el mes en que se activó la contabilidad.
			</b-alert>

			<div
			v-else
			class="tabla-modulo-wrapper">
				<b-table
				responsive
				hover
				table-class="tabla-modulo contab-posicion__tabla"
				:fields="campos"
				:items="meses"
				:tbody-tr-class="clase_de_fila"
				primary-key="mes">

					<template #cell(mes)="data">
						{{ nombre_de_mes(data.item.mes) }}
					</template>

					<template #head(retenciones)>
						Retenciones*
					</template>

				</b-table>
			</div>

			<small class="contab-posicion__nota">
				La posición sale de las cuentas de IVA del mayor, mes a mes, con el saldo técnico y el de libre
				disponibilidad que se arrastran de un mes al siguiente.
				<template v-if="datos.retenciones_origen == 'certificados'">
					*Las retenciones de IVA salen de los certificados cargados, no de una cuenta del mayor.
				</template>
				Un saldo a favor anterior a la activación se carga con un asiento manual.
			</small>

		</template>

	</div>
</template>
<script>
import { formato_importe, a_numero, nombre_de_mes } from '@/store/accounting'

/*
	Posición de IVA mensual con arrastre: por mes, débito fiscal (ventas), notas de crédito, crédito fiscal
	(compras), saldo técnico, percepciones, retenciones y saldo de libre disponibilidad, hasta el IVA a pagar.
	Todo sale de las mismas cuentas del mayor que usan el libro de IVA y el balance.

	Props:
	- mes: 'AAAA-MM' hasta el que se muestra la cadena de meses.

	El orquestador vuelve a montar este componente (con `key`) cuando cambia el mes.
*/
export default {
	props: {
		mes: {
			type: String,
			required: true,
		},
	},
	data() {
		return {
			/* Ya llegó la primera respuesta. */
			cargado: false,
			/* Cuerpo de la API (null si falló). */
			datos: null,
		}
	},
	computed: {
		/**
		 * Columnas de la tabla: el mes y un importe formateado por cada concepto de la posición.
		 *
		 * @returns {Array}
		 */
		campos() {
			let conceptos = [
				['debito_fiscal', 'Débito fiscal'],
				['notas_credito', 'Notas de crédito'],
				['credito_fiscal', 'Crédito fiscal'],
				['tecnico_anterior', 'Técnico anterior'],
				['tecnico_a_favor', 'Técnico a favor'],
				['determinado', 'IVA determinado'],
				['percepciones', 'Percepciones'],
				['retenciones', 'Retenciones'],
				['libre_anterior', 'Libre disp. anterior'],
				['libre_a_favor', 'Libre disp. a favor'],
				['a_pagar', 'A pagar'],
			]
			let campos = [{ key: 'mes', label: 'Mes' }]
			conceptos.forEach(function(concepto) {
				campos.push({
					key: concepto[0],
					label: concepto[1],
					class: 'text-right',
					formatter: function(valor) {
						return formato_importe(valor)
					},
				})
			})
			return campos
		},
		nombre_del_mes() {
			return nombre_de_mes(this.mes)
		},
		/**
		 * Meses de la cadena, con cada importe numérico y formateado para la tabla.
		 *
		 * @returns {Array}
		 */
		meses() {
			let filas = []
			;((this.datos && this.datos.models) || []).forEach(function(mes) {
				let fila = { mes: mes.mes }
				Object.keys(mes).forEach(function(clave) {
					if (clave != 'mes') {
						fila[clave] = a_numero(mes[clave])
					}
				})
				filas.push(fila)
			})
			return filas
		},
		/**
		 * Último mes de la cadena: el que se pidió.
		 *
		 * @returns {Object|null}
		 */
		ultimo() {
			return this.meses.length ? this.meses[this.meses.length - 1] : null
		},
		a_pagar() {
			return this.ultimo ? this.ultimo.a_pagar : 0
		},
		tecnico_a_favor() {
			return this.ultimo ? this.ultimo.tecnico_a_favor : 0
		},
		libre_a_favor() {
			return this.ultimo ? this.ultimo.libre_a_favor : 0
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide la posición de IVA hasta el mes elegido.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.$store.dispatch('accounting/cargar_posicion_de_iva', this.mes)
			.then(function(datos) {
				self.datos = datos
				self.cargado = true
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
		 * @param {String} mes 'AAAA-MM'
		 * @returns {String} 'Junio 2030'
		 */
		nombre_de_mes(mes) {
			return nombre_de_mes(mes)
		},
		/**
		 * Clase de la fila: el mes pedido va resaltado.
		 *
		 * @param {Object} fila
		 * @returns {String}
		 */
		clase_de_fila(fila) {
			return fila && fila.mes == this.mes ? 'contab-posicion__fila contab-posicion__fila--actual' : 'contab-posicion__fila'
		},
	},
}
</script>
<style lang="sass">
.contab-posicion
	&__resumen
		margin-bottom: 12px
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		&--pagar
			border-color: var(--color-text-warning-strong, #7a5b00)

	&__tabla
		// Piso de ancho: abajo de esto las celdas se parten; con `responsive` scrollea dentro de su caja.
		min-width: 1000px
		td, th
			font-variant-numeric: tabular-nums

	&__nota
		display: block
		margin-top: 6px
		color: var(--color-text-secondary)

// El estilo va en el <td> y no en el <tr> (ver _controles_modulo.sass).
.tabla-modulo-wrapper .tabla-modulo .contab-posicion__fila--actual td
	font-weight: 700
</style>
