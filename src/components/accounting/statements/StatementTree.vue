<template>
	<div class="contab-arbol">

		<h6 class="contab-arbol__titulo">{{ titulo }}</h6>

		<div class="tabla-modulo-wrapper">
			<b-table
			responsive
			hover
			table-class="tabla-modulo contab-arbol__tabla"
			:fields="campos"
			:items="filas"
			:tbody-tr-class="clase_de_fila"
			primary-key="clave"
			@row-clicked="alternar_fila">

				<template #cell(name)="data">
					<span
					class="contab-arbol__nombre"
					:style="{ paddingLeft: (data.item.nivel * 18) + 'px' }">
						<!-- Las cuentas con hijas se pliegan y se despliegan con un toque. -->
						<span
						v-if="data.item.tiene_hijos"
						class="contab-arbol__flecha"
						:data-testid="'contabilidad-arbol-plegar-' + data.item.code">{{ data.item.plegada ? '▸' : '▾' }}</span>
						<span
						v-else
						class="contab-arbol__flecha contab-arbol__flecha--vacia"></span>
						<span class="contab-arbol__codigo">{{ data.item.code }}</span>
						{{ data.item.name }}
					</span>
				</template>

				<template #cell(balance)="data">
					{{ importe(data.item.balance) }}
				</template>

				<template #cell(comparado)="data">
					{{ importe(data.item.comparado) }}
				</template>

				<template #cell(diferencia)="data">
					<span :class="clase_de_diferencia(data.item.diferencia)">{{ importe(data.item.diferencia) }}</span>
				</template>

				<template #cell(variacion)="data">
					<span v-if="data.item.variacion !== null">{{ texto_de_variacion(data.item.variacion) }}</span>
				</template>

				<template #custom-foot>
					<b-tr class="contab-arbol__totales">
						<b-th>{{ etiqueta_del_total }}</b-th>
						<b-th class="text-right">{{ importe(bloque.total) }}</b-th>
						<template v-if="con_comparativo">
							<b-th class="text-right">{{ importe(total_comparado) }}</b-th>
							<b-th class="text-right">{{ importe(total_diferencia) }}</b-th>
							<b-th class="text-right">{{ texto_de_variacion(total_variacion) }}</b-th>
						</template>
					</b-tr>
				</template>

			</b-table>
		</div>

	</div>
</template>
<script>
import { formato_importe, a_numero, filas_de_arbol, variacion_porcentual } from '@/store/accounting'

/*
	Árbol de cuentas de un estado contable (ingresos, egresos, activo, pasivo, patrimonio neto): una fila por
	cuenta con su saldo natural, sangría por nivel, rubros plegables y, si se pidió, el saldo del período
	comparado con su diferencia y variación.

	Props:
	- titulo: nombre del bloque.
	- bloque: { total, cuentas: [nodo] } del período actual (nodo = { code, name, balance, children }).
	- bloque_comparado: lo mismo del período comparado, o null.
	- con_comparativo: mostrar las columnas del comparativo.
	- fila_extra: renglón suelto al final ({ name, balance, comparado }), por ejemplo «Resultado del ejercicio (sin cerrar)».
	- etiqueta_del_total: texto de la fila de total.
*/
export default {
	props: {
		titulo: {
			type: String,
			required: true,
		},
		bloque: {
			type: Object,
			required: true,
		},
		bloque_comparado: {
			type: Object,
			default: null,
		},
		con_comparativo: {
			type: Boolean,
			default: false,
		},
		fila_extra: {
			type: Object,
			default: null,
		},
		etiqueta_del_total: {
			type: String,
			default: 'Total',
		},
	},
	data() {
		return {
			/* Cuentas plegadas por el usuario: { codigo: true }. */
			plegados: {},
		}
	},
	computed: {
		/**
		 * Columnas: cuenta e importe, y con comparativo el saldo comparado, la diferencia y la variación.
		 *
		 * @returns {Array}
		 */
		campos() {
			let campos = [
				{ key: 'name', label: 'Cuenta' },
				{ key: 'balance', label: 'Importe', class: 'text-right' },
			]
			if (this.con_comparativo) {
				campos.push({ key: 'comparado', label: 'Año anterior', class: 'text-right' })
				campos.push({ key: 'diferencia', label: 'Diferencia', class: 'text-right' })
				campos.push({ key: 'variacion', label: 'Variación', class: 'text-right' })
			}
			return campos
		},
		/**
		 * Filas visibles: el árbol aplanado y, al final, el renglón suelto si lo hay.
		 *
		 * @returns {Array}
		 */
		filas() {
			/* Sin comparativo no hay árbol comparado (null); con comparativo pero sin cuentas, todo se compara contra cero. */
			let comparados = null
			if (this.con_comparativo) {
				comparados = this.bloque_comparado ? this.bloque_comparado.cuentas || [] : []
			}
			let filas = filas_de_arbol(this.bloque.cuentas || [], comparados, this.plegados)
			filas.forEach(function(fila) {
				fila.variacion = fila.comparado === null ? null : variacion_porcentual(fila.balance, fila.comparado)
			})
			if (this.fila_extra) {
				let comparado = this.con_comparativo ? a_numero(this.fila_extra.comparado) : null
				filas.push({
					clave: 'extra',
					code: '',
					name: this.fila_extra.name,
					balance: a_numero(this.fila_extra.balance),
					nivel: 0,
					tiene_hijos: false,
					plegada: false,
					comparado: comparado,
					diferencia: comparado === null ? null : Math.round((a_numero(this.fila_extra.balance) - comparado) * 100) / 100,
					variacion: comparado === null ? null : variacion_porcentual(this.fila_extra.balance, comparado),
				})
			}
			return filas
		},
		total_comparado() {
			return this.bloque_comparado ? a_numero(this.bloque_comparado.total) : 0
		},
		total_diferencia() {
			return Math.round((a_numero(this.bloque.total) - this.total_comparado) * 100) / 100
		},
		total_variacion() {
			return variacion_porcentual(this.bloque.total, this.total_comparado)
		},
	},
	methods: {
		/**
		 * @param {Number|null} valor
		 * @returns {String} Importe con coma decimal y punto de miles; vacío si no hay valor.
		 */
		importe(valor) {
			return valor === null || valor === undefined ? '' : formato_importe(valor)
		},
		/**
		 * @param {Number|null} variacion Porcentaje.
		 * @returns {String} '+20,0 %' / '-66,7 %'; guion si no hay base de comparación.
		 */
		texto_de_variacion(variacion) {
			if (variacion === null) {
				return '–'
			}
			return (variacion > 0 ? '+' : '') + String(variacion.toFixed(1)).replace('.', ',') + ' %'
		},
		/**
		 * Clase de la diferencia: el signo se ve sin depender sólo del color.
		 *
		 * @param {Number|null} diferencia
		 * @returns {String}
		 */
		clase_de_diferencia(diferencia) {
			if (diferencia === null || diferencia === 0) {
				return ''
			}
			return diferencia > 0 ? 'contab-arbol__sube' : 'contab-arbol__baja'
		},
		/**
		 * Clase de la fila: los rubros (con hijas) van en negrita y se pueden plegar.
		 *
		 * @param {Object} fila
		 * @returns {String}
		 */
		clase_de_fila(fila) {
			if (!fila) {
				return ''
			}
			return fila.tiene_hijos ? 'contab-arbol__fila contab-arbol__fila--rubro' : 'contab-arbol__fila'
		},
		/**
		 * Pliega o despliega un rubro al tocar su fila.
		 *
		 * @param {Object} fila
		 * @returns {void}
		 */
		alternar_fila(fila) {
			if (!fila.tiene_hijos) {
				return
			}
			this.$set(this.plegados, fila.code, !this.plegados[fila.code])
		},
	},
}
</script>
<style lang="sass">
.contab-arbol
	margin-bottom: 16px

	&__titulo
		margin-bottom: 6px
		font-weight: 700
		color: var(--color-text-primary)

	&__tabla
		td, th
			font-variant-numeric: tabular-nums

	&__flecha
		display: inline-block
		width: 16px
		color: var(--color-text-secondary)

	&__codigo
		margin-right: 6px
		color: var(--color-text-secondary)

	// El signo ya viene en el número; el color sólo refuerza.
	&__sube
		color: var(--color-text-success-strong, #1e6b3a)

	&__baja
		color: var(--color-text-danger-strong, #9c3a36)

// El estilo va en el <td> y no en el <tr> (ver _controles_modulo.sass).
.tabla-modulo-wrapper .tabla-modulo .contab-arbol__fila--rubro
	cursor: pointer
	td
		font-weight: 700

.tabla-modulo-wrapper .tabla-modulo .contab-arbol__totales th
	font-weight: 700
	border-top: 2px solid var(--color-border)
</style>
