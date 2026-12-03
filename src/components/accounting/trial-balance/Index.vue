<template>
	<div class="contab-sumas">

		<date-range-filter @aplicar="cargar"></date-range-filter>

		<!-- El indicador que dice si el balance cierra: la suma del debe es igual a la del haber. -->
		<div
		v-if="cargado"
		class="contab-sumas__estado"
		:class="balancea ? 'contab-sumas__estado--ok' : 'contab-sumas__estado--error'"
		data-testid="contabilidad-sumas-estado">
			<b-badge :variant="balancea ? 'success' : 'danger'">
				{{ balancea ? 'Balancea' : 'No balancea' }}
			</b-badge>
			<span>
				Debe {{ importe(totales.debit) }} · Haber {{ importe(totales.credit) }}
				<template v-if="!balancea">
					· Diferencia {{ importe(Math.abs(totales.debit - totales.credit)) }}
				</template>
			</span>
		</div>

		<b-form-checkbox
		v-model="mostrar_sin_movimientos"
		class="contab-sumas__sin-movimientos"
		data-testid="contabilidad-sumas-sin-movimientos">
			Mostrar también las cuentas sin movimientos
		</b-form-checkbox>

		<b-alert
		v-if="cargado && !filas.length"
		show
		variant="info"
		data-testid="contabilidad-sumas-vacio">
			No hay movimientos entre el {{ fecha_corta(desde) }} y el {{ fecha_corta(hasta) }}.
		</b-alert>

		<div
		v-else-if="filas.length"
		class="tabla-modulo-wrapper">
			<b-table
			responsive
			hover
			table-class="tabla-modulo contab-sumas__tabla"
			:fields="campos"
			:items="filas"
			:tbody-tr-class="clase_de_fila"
			primary-key="clave"
			@row-clicked="tocar_fila">

				<template #cell(name)="data">
					<span
					class="contab-sumas__nombre"
					:style="{ paddingLeft: (data.item.nivel * 16) + 'px' }">
						{{ data.item.name }}
					</span>
				</template>

				<template #cell(debit)="data">
					{{ importe(data.item.debit) }}
				</template>

				<template #cell(credit)="data">
					{{ importe(data.item.credit) }}
				</template>

				<template #cell(debit_balance)="data">
					{{ data.item.debit_balance ? importe(data.item.debit_balance) : '' }}
				</template>

				<template #cell(credit_balance)="data">
					{{ data.item.credit_balance ? importe(data.item.credit_balance) : '' }}
				</template>

				<template #custom-foot>
					<b-tr class="contab-sumas__totales">
						<b-th colspan="2">Totales</b-th>
						<b-th class="text-right">{{ importe(totales.debit) }}</b-th>
						<b-th class="text-right">{{ importe(totales.credit) }}</b-th>
						<b-th class="text-right">{{ importe(total_saldo_deudor) }}</b-th>
						<b-th class="text-right">{{ importe(total_saldo_acreedor) }}</b-th>
					</b-tr>
				</template>

			</b-table>
		</div>

		<small
		v-if="filas.length"
		class="contab-sumas__ayuda">
			Tocá una cuenta imputable para ver su mayor con el mismo rango de fechas.
		</small>

	</div>
</template>
<script>
import { formato_importe, a_numero, fecha_corta, comparar_codigos } from '@/store/accounting'

/*
	Sumas y saldos: por cuenta, lo que se debitó, lo que se acreditó y el saldo, en árbol con
	subtotales por cuenta padre, y el indicador de si el balance cierra. Los números son los mismos
	del libro diario y del mayor: están hechos con los mismos asientos y el mismo rango de fechas.

	Eventos:
	- ver-mayor: se tocó una cuenta imputable (viaja el id de la cuenta).
*/
export default {
	components: {
		DateRangeFilter: () => import('@/components/accounting/DateRangeFilter'),
	},
	data() {
		return {
			/* Ya llegó la primera respuesta. */
			cargado: false,
			/* Mostrar las cuentas que no tuvieron movimientos en el rango. */
			mostrar_sin_movimientos: false,
			/* Columnas de la tabla. */
			campos: [
				{ key: 'code', label: 'Código' },
				{ key: 'name', label: 'Cuenta' },
				{ key: 'debit', label: 'Debe', class: 'text-right' },
				{ key: 'credit', label: 'Haber', class: 'text-right' },
				{ key: 'debit_balance', label: 'Saldo deudor', class: 'text-right' },
				{ key: 'credit_balance', label: 'Saldo acreedor', class: 'text-right' },
			],
		}
	},
	computed: {
		desde() {
			return this.$store.state.accounting.desde
		},
		hasta() {
			return this.$store.state.accounting.hasta
		},
		totales() {
			return this.$store.state.accounting.sumas_totales
		},
		balancea() {
			return this.$store.state.accounting.sumas_balancea
		},
		/**
		 * Filas listas para la tabla, ordenadas por código y con su nivel de sangría (cantidad de
		 * puntos del código). Las cuentas sin movimientos se ocultan salvo que se pida verlas.
		 *
		 * @returns {Array}
		 */
		filas() {
			let mostrar_todas = this.mostrar_sin_movimientos
			let cuentas_por_codigo = this.cuentas_por_codigo
			let codigos_con_hijas = this.codigos_con_hijas
			let filas = []
			this.$store.state.accounting.sumas.forEach(function(fila) {
				let debe = a_numero(fila.debit)
				let haber = a_numero(fila.credit)
				if (!mostrar_todas && Math.round(debe * 100) == 0 && Math.round(haber * 100) == 0) {
					return
				}
				let cuenta = cuentas_por_codigo[String(fila.code)] || {}
				let nivel = String(fila.code || '').split('.').length - 1
				/* Una cuenta es agrupadora si la API o el plan lo dicen, o si otra fila cuelga de su código. */
				let es_padre = Number(fila.is_postable) === 0 || Number(cuenta.is_postable) === 0 || !!codigos_con_hijas[String(fila.code)]
				filas.push({
					clave: String(fila.code),
					id: fila.id || fila.accounting_account_id || cuenta.id || null,
					code: fila.code,
					name: fila.name,
					debit: debe,
					credit: haber,
					debit_balance: a_numero(fila.debit_balance),
					credit_balance: a_numero(fila.credit_balance),
					nivel: nivel,
					es_padre: es_padre,
				})
			})
			filas.sort(function(a, b) {
				return comparar_codigos(a.code, b.code)
			})
			return filas
		},
		/**
		 * Plan de cuentas indexado por código, para completar el id y si es agrupadora.
		 *
		 * @returns {Object}
		 */
		cuentas_por_codigo() {
			let indice = {}
			this.$store.state.accounting.cuentas.forEach(function(cuenta) {
				indice[String(cuenta.code)] = cuenta
			})
			return indice
		},
		/**
		 * Códigos de las filas que tienen otra fila colgando de ellos (1.1 tiene a 1.1.01).
		 *
		 * @returns {Object} { codigo: true }
		 */
		codigos_con_hijas() {
			let con_hijas = {}
			this.$store.state.accounting.sumas.forEach(function(fila) {
				let partes = String(fila.code || '').split('.')
				while (partes.length > 1) {
					partes.pop()
					con_hijas[partes.join('.')] = true
				}
			})
			return con_hijas
		},
		/**
		 * Suma de los saldos deudores de las cuentas imputables (las filas padre sólo acumulan a las hijas).
		 *
		 * @returns {Number}
		 */
		total_saldo_deudor() {
			return this.total_de_saldos('debit_balance')
		},
		total_saldo_acreedor() {
			return this.total_de_saldos('credit_balance')
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide sumas y saldos con el rango vigente.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.$store.dispatch('accounting/cargar_sumas')
			.then(function() {
				self.cargado = true
			})
		},
		/**
		 * Suma una columna de saldos sólo en las filas hoja (las que no tienen hijas visibles en el
		 * listado completo), para que el total no cuente dos veces lo que ya acumula un padre.
		 *
		 * @param {String} campo 'debit_balance' | 'credit_balance'
		 * @returns {Number}
		 */
		total_de_saldos(campo) {
			let codigos_con_hijas = this.codigos_con_hijas
			let total = 0
			this.$store.state.accounting.sumas.forEach(function(fila) {
				if (!codigos_con_hijas[String(fila.code)]) {
					total += a_numero(fila[campo])
				}
			})
			return total
		},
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
		 * Clase de la fila: las cuentas padre van en negrita; las imputables, clickeables.
		 *
		 * @param {Object} fila
		 * @returns {String}
		 */
		clase_de_fila(fila) {
			if (!fila) {
				return ''
			}
			return fila.es_padre ? 'contab-sumas__fila contab-sumas__fila--padre' : 'contab-sumas__fila contab-sumas__fila--hoja'
		},
		/**
		 * Se tocó una fila: si es una cuenta imputable con id, se abre su mayor.
		 *
		 * @param {Object} fila
		 * @returns {void}
		 */
		tocar_fila(fila) {
			if (!fila.es_padre && fila.id) {
				this.$emit('ver-mayor', fila.id)
			}
		},
	},
}
</script>
<style lang="sass">
.contab-sumas
	&__estado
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

	&__sin-movimientos
		margin-bottom: 12px

	&__tabla
		// Piso de ancho: abajo de esto las celdas se parten; con `responsive` scrollea dentro de su caja.
		min-width: 760px
		td, th
			font-variant-numeric: tabular-nums

	&__ayuda
		display: block
		margin-top: 6px
		color: var(--color-text-secondary)

// Cuentas padre en negrita y cuentas imputables con la mano. El estilo va en el <td> y no en el <tr>
// porque _tables.sass y _dark_theme.sass pintan el <tr> con !important (ver _controles_modulo.sass).
.tabla-modulo-wrapper .tabla-modulo .contab-sumas__fila--padre td
	font-weight: 700

.tabla-modulo-wrapper .tabla-modulo .contab-sumas__fila--hoja
	cursor: pointer

.tabla-modulo-wrapper .tabla-modulo .contab-sumas__totales th
	font-weight: 700
	border-top: 2px solid var(--color-border)
</style>
