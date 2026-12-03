<template>
	<div class="contab-mayor">

		<date-range-filter @aplicar="cargar"></date-range-filter>

		<b-form-group
		class="contab-mayor__cuenta"
		label="Cuenta">
			<b-form-select
			v-model="cuenta_id"
			:options="opciones_cuentas"
			data-testid="contabilidad-mayor-cuenta"></b-form-select>
		</b-form-group>

		<!-- Filtro por centro de costo (sólo con la extensión `centros_de_costo`). -->
		<b-form-group
		v-if="opciones_centros.length"
		class="contab-mayor__cuenta"
		label="Centro de costo">
			<b-form-select
			v-model="centro_id"
			:options="opciones_centros"
			data-testid="contabilidad-mayor-centro"></b-form-select>
		</b-form-group>

		<b-alert
		v-if="!cuenta_id"
		show
		variant="info"
		data-testid="contabilidad-mayor-sin-cuenta">
			Elegí una cuenta para ver sus movimientos con el saldo después de cada uno. Las cuentas agrupadoras
			(como «Caja y bancos») no tienen movimientos propios: mirá sus cuentas hijas o sumas y saldos.
		</b-alert>

		<template v-else>

			<div class="contab-mayor__resumen">
				<div>
					<span class="contab-mayor__etiqueta">Saldo anterior al {{ fecha_corta(desde) }}</span>
					<strong data-testid="contabilidad-mayor-saldo-anterior">{{ saldo_texto(saldo_anterior) }}</strong>
				</div>
				<div>
					<span class="contab-mayor__etiqueta">Saldo al {{ fecha_corta(hasta) }}</span>
					<strong data-testid="contabilidad-mayor-saldo-final">{{ saldo_texto(saldo_final) }}</strong>
				</div>
			</div>

			<b-alert
			v-if="!movimientos.length"
			show
			variant="info"
			data-testid="contabilidad-mayor-vacio">
				Esta cuenta no tuvo movimientos entre el {{ fecha_corta(desde) }} y el {{ fecha_corta(hasta) }}.
			</b-alert>

			<div
			v-else
			class="tabla-modulo-wrapper">
				<b-table
				responsive
				table-class="tabla-modulo contab-mayor__tabla"
				:fields="campos"
				:items="movimientos"
				primary-key="orden">

					<template #cell(date)="data">
						{{ fecha_corta(data.item.date) }}
					</template>

					<template #cell(debit)="data">
						{{ data.item.debit ? importe(data.item.debit) : '' }}
					</template>

					<template #cell(credit)="data">
						{{ data.item.credit ? importe(data.item.credit) : '' }}
					</template>

					<template #cell(balance)="data">
						<strong>{{ saldo_texto(data.item.balance) }}</strong>
					</template>

				</b-table>
			</div>

			<!-- La API trae 200 movimientos por página. -->
			<div
			v-if="paginacion.last_page > 1"
			class="contab-mayor__paginado">
				<b-pagination
				:value="paginacion.page"
				:total-rows="paginacion.total"
				:per-page="paginacion.per_page"
				align="center"
				data-testid="contabilidad-mayor-paginado"
				@change="cargar"></b-pagination>
			</div>

			<small class="contab-mayor__leyenda">D: saldo deudor · A: saldo acreedor</small>

		</template>

	</div>
</template>
<script>
import { formato_importe, a_numero, fecha_corta } from '@/store/accounting'

/*
	Mayor de una cuenta: sus movimientos del rango con el saldo anterior y el saldo corrido después
	de cada uno (debe - haber). Sólo se mayoriza lo imputable: las cuentas agrupadoras no se ofrecen.
*/
export default {
	components: {
		DateRangeFilter: () => import('@/components/accounting/DateRangeFilter'),
	},
	data() {
		return {
			/* Columnas de la tabla. */
			campos: [
				{ key: 'date', label: 'Fecha' },
				{ key: 'numero', label: 'Asiento' },
				{ key: 'texto', label: 'Descripción' },
				{ key: 'debit', label: 'Debe', class: 'text-right' },
				{ key: 'credit', label: 'Haber', class: 'text-right' },
				{ key: 'balance', label: 'Saldo', class: 'text-right' },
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
		saldo_anterior() {
			return this.$store.state.accounting.mayor_saldo_anterior
		},
		paginacion() {
			return this.$store.state.accounting.mayor_paginacion
		},
		/**
		 * Cuenta elegida; al cambiarla se vuelve a pedir el mayor.
		 */
		cuenta_id: {
			get() {
				return this.$store.state.accounting.mayor_cuenta_id
			},
			set(valor) {
				this.$store.commit('accounting/set_mayor_cuenta_id', valor)
				this.cargar()
			},
		},
		/**
		 * Centro de costo elegido para filtrar (null: todos); al cambiarlo se vuelve a pedir el mayor.
		 */
		centro_id: {
			get() {
				return this.$store.state.accounting.mayor_centro_id
			},
			set(valor) {
				this.$store.commit('accounting/set_mayor_centro_id', valor)
				this.cargar()
			},
		},
		/**
		 * Opciones del filtro de centro: vacío sin la extensión `centros_de_costo` (el filtro no se dibuja).
		 *
		 * @returns {Array}
		 */
		opciones_centros() {
			if (!this.hasExtencion('centros_de_costo')) {
				return []
			}
			let opciones = [{ value: null, text: 'Todos los centros' }, { value: 0, text: 'Sin centro' }]
			this.$store.state.cost_center.centros.forEach(function(centro) {
				opciones.push({ value: centro.id, text: centro.code + ' · ' + centro.name })
			})
			return opciones
		},
		/**
		 * Opciones del select: sólo las cuentas imputables activas, con su código.
		 *
		 * @returns {Array}
		 */
		opciones_cuentas() {
			let opciones = [{ value: null, text: 'Elegí una cuenta' }]
			this.$store.getters['accounting/cuentas_imputables'].forEach(function(cuenta) {
				opciones.push({ value: cuenta.id, text: cuenta.code + ' · ' + cuenta.name })
			})
			return opciones
		},
		/**
		 * Movimientos tal como los devuelve la API, con el número y el texto del asiento resueltos
		 * (la API los puede mandar con distintos nombres) y un `orden` para la clave de fila.
		 *
		 * @returns {Array}
		 */
		movimientos() {
			let filas = []
			this.$store.state.accounting.mayor.forEach(function(fila, index) {
				filas.push({
					orden: index,
					date: fila.date,
					numero: fila.num !== undefined ? fila.num : (fila.entry_num !== undefined ? fila.entry_num : fila.journal_entry_id),
					texto: fila.description || fila.entry_description || fila.detail || '',
					debit: a_numero(fila.debit),
					credit: a_numero(fila.credit),
					balance: a_numero(fila.balance),
				})
			})
			return filas
		},
		/**
		 * Saldo al final del rango (el que calcula la API, que sirve aunque haya varias páginas).
		 *
		 * @returns {Number}
		 */
		saldo_final() {
			return this.$store.state.accounting.mayor_saldo_final
		},
	},
	created() {
		// Sin la extensión el filtro por centro no existe y no se pide nada.
		if (this.hasExtencion('centros_de_costo')) {
			this.$store.dispatch('cost_center/cargar')
		} else {
			this.$store.commit('accounting/set_mayor_centro_id', null)
		}
		this.cargar()
	},
	methods: {
		/**
		 * Pide el mayor de la cuenta elegida con el rango vigente.
		 *
		 * @param {Number} pagina Página pedida; si el evento del filtro manda otra cosa, la primera.
		 * @returns {void}
		 */
		cargar(pagina) {
			this.$store.dispatch('accounting/cargar_mayor', typeof pagina == 'number' ? pagina : 1)
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
		/**
		 * Saldo con su naturaleza: positivo es deudor (D), negativo acreedor (A).
		 *
		 * @param {Number} valor Debe - haber.
		 * @returns {String} Por ejemplo '1.250,00 D'.
		 */
		saldo_texto(valor) {
			let numero = a_numero(valor)
			if (Math.round(numero * 100) == 0) {
				return '0,00'
			}
			return formato_importe(Math.abs(numero)) + (numero > 0 ? ' D' : ' A')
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
.contab-mayor
	&__cuenta
		max-width: 520px

	&__resumen
		display: flex
		flex-wrap: wrap
		gap: 8px 32px
		margin-bottom: 14px
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-variant-numeric: tabular-nums

	&__etiqueta
		display: block
		font-size: 0.8rem
		color: var(--color-text-secondary)

	&__tabla
		// Piso de ancho: abajo de esto las celdas se parten; con `responsive` scrollea dentro de su caja.
		min-width: 640px
		td
			font-variant-numeric: tabular-nums

	&__paginado
		margin-top: 8px

	&__leyenda
		display: block
		margin-top: 6px
		color: var(--color-text-secondary)
</style>
