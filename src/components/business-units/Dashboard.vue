<template>
	<div class="un-tablero">

		<!-- Período del tablero. -->
		<div class="un-tablero__periodo">
			<b-form-input type="date" v-model="desde" data-testid="unidades-de-negocio-desde"></b-form-input>
			<b-form-input type="date" v-model="hasta" data-testid="unidades-de-negocio-hasta"></b-form-input>
			<b-button variant="primary" class="btn-modulo" data-testid="unidades-de-negocio-ver" @click="pedir">Ver</b-button>
		</div>

		<b-alert v-if="error" show variant="danger" data-testid="unidades-de-negocio-error">{{ error }}</b-alert>

		<template v-if="tablero">

			<!-- Número grande: las ventas netas del negocio (las mismas que "Ventas netas" de Reportes). -->
			<div class="un-tablero__total">
				<span class="un-tablero__total-etiqueta">Ventas netas del período · Total del negocio</span>
				<span class="un-tablero__total-numero" data-testid="unidades-de-negocio-total">{{ importe(tablero.consolidado.ventas_netas) }}</span>
				<span class="un-tablero__nota" data-testid="unidades-de-negocio-explicacion">
					Ventas brutas {{ importe(tablero.consolidado.ventas) }} − notas de crédito {{ importe(tablero.consolidado.notas_credito) }}.
					Las notas de crédito no se reparten por unidad.
				</span>
			</div>

			<div class="un-tablero__fila-tarjetas">

				<!-- Escritorio y tablet: tabla. En teléfono se oculta y se muestran tarjetas. -->
				<b-table-simple class="un-tablero__tabla" responsive small>
					<b-thead>
						<b-tr>
							<b-th>Unidad</b-th>
							<b-th class="text-right">Ventas brutas</b-th>
							<b-th class="text-right">Cajas en pesos</b-th>
							<b-th class="text-right">Cajas en dólares</b-th>
							<b-th class="text-right">Deuda de clientes</b-th>
						</b-tr>
					</b-thead>
					<b-tbody>
						<b-tr
						v-for="fila in filas"
						:key="fila.nombre"
						:class="{ 'un-tablero__fila-total': fila.es_total, 'un-tablero__fila-sin': fila.nombre == 'Sin unidad' }">
							<b-td>
								<span v-if="fila.color" class="un-tablero__punto" :style="{ background: fila.color }"></span>
								{{ fila.nombre }}
								<a
								v-if="fila.nombre == 'Sin unidad' && puede_editar"
								href="#"
								class="un-tablero__asignar"
								data-testid="unidades-de-negocio-asignar"
								@click.prevent="$emit('asignar')">Asignar</a>
							</b-td>
							<b-td class="text-right">{{ importe(fila.ventas) }}</b-td>
							<b-td class="text-right">{{ importe(fila.cajas_pesos) }}</b-td>
							<b-td class="text-right">{{ importe(fila.cajas_dolares, 'US$') }}</b-td>
							<b-td class="text-right" data-testid="unidades-de-negocio-deuda-fila">
								{{ importe(fila.deuda_pesos) }}
								<span v-if="Number(fila.deuda_dolares) !== 0">· {{ importe(fila.deuda_dolares, 'US$') }}</span>
							</b-td>
						</b-tr>
					</b-tbody>
				</b-table-simple>

				<!-- Teléfono: cada unidad es una tarjeta apilada y el total al final. -->
				<div class="un-tablero__tarjetas">
					<div
					v-for="fila in filas"
					:key="'t' + fila.nombre"
					class="un-tablero__tarjeta"
					:class="{ 'un-tablero__tarjeta--total': fila.es_total }">
						<div class="un-tablero__tarjeta-nombre">
							<span v-if="fila.color" class="un-tablero__punto" :style="{ background: fila.color }"></span>
							{{ fila.nombre }}
						</div>
						<div>Ventas brutas: {{ importe(fila.ventas) }}</div>
						<div>Cajas en pesos: {{ importe(fila.cajas_pesos) }}</div>
						<div>Cajas en dólares: {{ importe(fila.cajas_dolares, 'US$') }}</div>
						<div>Deuda de clientes: {{ importe(fila.deuda_pesos) }}<span v-if="Number(fila.deuda_dolares) !== 0"> · {{ importe(fila.deuda_dolares, 'US$') }}</span></div>
					</div>
				</div>

				<!-- Cuentas corrientes de clientes: el total del negocio (por unidad, en la columna de la tabla). -->
				<div class="un-tablero__deuda" data-testid="unidades-de-negocio-deuda">
					<div class="un-tablero__deuda-titulo">Cuentas corrientes de clientes</div>
					<div>En pesos: {{ importe(tablero.consolidado.deuda_clientes_pesos) }}</div>
					<div>En dólares: {{ importe(tablero.consolidado.deuda_clientes_dolares, 'US$') }}</div>
					<div class="un-tablero__nota">Los clientes son compartidos entre unidades.</div>
				</div>

			</div>

		</template>

	</div>
</template>
<script>
import moment from 'moment'
import { filas_del_tablero } from '@/utils/unidades_de_negocio'
import { mensaje_de_error } from '@/store/business_unit'

/*
	Tablero de "Unidades de negocio": por unidad, las ventas BRUTAS del período (neto de IVA, sin descontar notas de crédito)
	y los saldos de cajas; la fila final suma las unidades. Debajo del número grande se explica el total: ventas brutas
	menos notas de crédito (que no tienen sucursal y no se reparten) = ventas netas, igual a "Ventas netas" de Reportes.
	Más la deuda de clientes consolidada. Período por defecto: del 1 del mes a hoy.
*/
export default {
	data() {
		return {
			desde: moment().startOf('month').format('YYYY-MM-DD'),
			hasta: moment().format('YYYY-MM-DD'),
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Object|null} Último tablero pedido.
		 */
		tablero() {
			return this.$store.state.business_unit.tablero
		},
		/**
		 * @returns {Array} Filas de la tabla (unidades, «Sin unidad» si no es 0 y total).
		 */
		filas() {
			if (!this.tablero) {
				return []
			}
			let tablero = this.tablero
			let filas = filas_del_tablero(tablero)
			// Cuentas por unidad (c3): "Sin unidad" también se muestra si lo único que tiene es deuda de clientes (saldos
			// anteriores a la extensión, sin movimientos); si no, esa deuda no aparecería en ninguna fila.
			let sin = tablero.sin_unidad || {}
			let tiene_fila_sin_unidad = filas.some(fila => fila.nombre == 'Sin unidad')
			if (!tiene_fila_sin_unidad && (Number(sin.deuda_clientes_pesos) !== 0 || Number(sin.deuda_clientes_dolares) !== 0)) {
				filas.splice(filas.length - 1, 0, { nombre: 'Sin unidad', color: null, es_total: false, ventas: sin.ventas, cajas_pesos: sin.cajas_pesos, cajas_dolares: sin.cajas_dolares })
			}
			// A cada fila se le suma su deuda de clientes (la fila de unidad se busca por nombre; el total es el consolidado).
			return filas.map(function(fila) {
				let origen = null
				if (fila.es_total) {
					origen = tablero.consolidado
				} else if (fila.nombre == 'Sin unidad') {
					origen = tablero.sin_unidad
				} else {
					origen = tablero.unidades.find(unidad => unidad.name == fila.nombre)
				}
				return Object.assign({}, fila, {
					deuda_pesos: origen ? origen.deuda_clientes_pesos : 0,
					deuda_dolares: origen ? origen.deuda_clientes_dolares : 0,
				})
			})
		},
		/**
		 * @returns {Boolean} ¿Puede asignar lo que quedó sin unidad?
		 */
		puede_editar() {
			return !!this.can('unidades_negocio.editar')
		},
	},
	created() {
		this.pedir()
	},
	methods: {
		/**
		 * Pide el tablero del período elegido y muestra el texto del 422 si el período es inválido.
		 *
		 * @returns {void}
		 */
		pedir() {
			let self = this
			this.error = ''
			this.$store.dispatch('business_unit/pedir_tablero', { desde: this.desde, hasta: this.hasta })
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo armar el tablero')
			})
		},
		/**
		 * Formatea un importe en es-AR.
		 *
		 * @param {Number} valor
		 * @param {String} simbolo '$' por defecto; 'US$' para dólares.
		 * @returns {String}
		 */
		importe(valor, simbolo) {
			let numero = Number(valor || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
			return (simbolo || '$') + numero
		},
	},
}
</script>
<style lang="sass">
.un-tablero
	&__periodo
		display: flex
		gap: 8px
		margin-bottom: 14px
		max-width: 520px

	&__total
		display: flex
		flex-direction: column
		margin-bottom: 14px

	&__total-etiqueta
		color: var(--color-text-secondary)
		font-size: 14px

	&__total-numero
		font-size: 34px
		font-weight: 600
		letter-spacing: -0.02em
		color: var(--color-text-primary)

	&__fila-tarjetas
		display: flex
		gap: 16px
		align-items: flex-start

	&__tabla
		flex: 1 1 auto

	&__fila-total td
		font-weight: 700

	&__fila-sin td
		color: var(--color-text-secondary)

	&__punto
		display: inline-block
		width: 10px
		height: 10px
		border-radius: 50%
		margin-right: 6px

	&__asignar
		margin-left: 8px
		font-size: 13px

	&__tarjetas
		display: none

	&__tarjeta
		border: 1px solid var(--color-border, #e5e5ea)
		border-radius: 12px
		padding: 12px
		margin-bottom: 8px

	&__tarjeta--total
		font-weight: 700

	&__tarjeta-nombre
		font-weight: 600
		margin-bottom: 4px

	&__deuda
		flex: 0 0 280px
		border: 1px solid var(--color-border, #e5e5ea)
		border-radius: 12px
		padding: 12px

	&__deuda-titulo
		font-weight: 600
		margin-bottom: 6px

	&__nota
		margin-top: 6px
		font-size: 13px
		color: var(--color-text-secondary)

/* Tablet: la tarjeta de deuda va debajo de la tabla. */
@media (max-width: 1024px)
	.un-tablero__fila-tarjetas
		flex-direction: column
		align-items: stretch
	.un-tablero__deuda
		flex: 0 0 auto

/* Teléfono: tarjetas apiladas en lugar de tabla, sin scroll horizontal. */
@media (max-width: 767px)
	.un-tablero__tabla
		display: none
	.un-tablero__tarjetas
		display: block
	.un-tablero__periodo
		flex-wrap: wrap
</style>
