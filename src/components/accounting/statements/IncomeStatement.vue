<template>
	<div class="contab-resultados">

		<!-- El mismo rango de fechas que el diario, el mayor y sumas y saldos: así los números se pueden cotejar. -->
		<date-range-filter @aplicar="cargar"></date-range-filter>

		<!-- Filtro por centro de costo (sólo con la extensión `centros_de_costo`). -->
		<b-form-group
		v-if="opciones_centros.length"
		class="contab-resultados__centro"
		label="Centro de costo">
			<b-form-select
			v-model="centro"
			:options="opciones_centros"
			data-testid="contabilidad-resultados-centro"
			@change="al_cambiar_comparativo"></b-form-select>
		</b-form-group>

		<!-- Filtro por unidad de negocio (cuentas por unidad, c3; sólo con la extensión `multiempresa`). -->
		<b-form-group
		v-if="opciones_unidades.length"
		class="contab-resultados__centro"
		label="Unidad">
			<b-form-select
			v-model="unidad"
			:options="opciones_unidades"
			data-testid="contabilidad-resultados-unidad"
			@change="al_cambiar_comparativo"></b-form-select>
		</b-form-group>

		<b-form-checkbox
		v-model="comparar"
		class="contab-resultados__comparar"
		data-testid="contabilidad-resultados-comparar"
		@change="al_cambiar_comparativo">
			Comparar con el mismo período del año anterior
		</b-form-checkbox>

		<b-alert
		v-if="cargado && !datos"
		show
		variant="danger"
		data-testid="contabilidad-resultados-error">
			No se pudo armar el estado de resultados. Probá de nuevo en un momento.
		</b-alert>

		<template v-if="datos">

			<small
			v-if="comparativo"
			class="contab-resultados__periodo">
				Comparado con el período del {{ fecha_corta(comparativo.desde) }} al {{ fecha_corta(comparativo.hasta) }}.
			</small>

			<statement-tree
			titulo="Ingresos"
			etiqueta_del_total="Total de ingresos"
			:bloque="datos.ingresos"
			:bloque_comparado="comparativo ? comparativo.ingresos : null"
			:con_comparativo="!!comparativo"></statement-tree>

			<statement-tree
			titulo="Egresos"
			etiqueta_del_total="Total de egresos"
			:bloque="datos.egresos"
			:bloque_comparado="comparativo ? comparativo.egresos : null"
			:con_comparativo="!!comparativo"></statement-tree>

			<!-- Resultado bruto (ventas menos costo) y resultado del período. -->
			<div
			class="contab-resultados__resumen"
			data-testid="contabilidad-resultados-resumen">
				<div
				v-for="linea in resumen"
				:key="linea.clave"
				class="contab-resultados__linea"
				:class="{ 'contab-resultados__linea--final': linea.final }">
					<span class="contab-resultados__etiqueta">{{ linea.nombre }}</span>
					<strong :data-testid="'contabilidad-resultados-' + linea.clave">$ {{ importe(linea.valor) }}</strong>
					<span
					v-if="comparativo"
					class="contab-resultados__anterior">
						año anterior $ {{ importe(linea.comparado) }}
					</span>
				</div>
			</div>

			<small class="contab-resultados__nota">
				El resultado cuenta los ingresos y egresos del período tal como están en el mayor. El asiento de
				refundición que genera el cierre del ejercicio no se suma acá, así el resultado no cambia al cerrar.
			</small>

		</template>

	</div>
</template>
<script>
import { formato_importe, a_numero, fecha_corta } from '@/store/accounting'

/*
	Estado de resultados del rango de fechas elegido (el compartido por el diario, el mayor y sumas y saldos),
	con comparativo opcional contra el mismo rango un año antes.
*/
export default {
	components: {
		DateRangeFilter: () => import('@/components/accounting/DateRangeFilter'),
		StatementTree: () => import('@/components/accounting/statements/StatementTree'),
	},
	data() {
		return {
			/* Ya llegó la primera respuesta. */
			cargado: false,
			/* Cuerpo de la API (null si falló). */
			datos: null,
			/* Casilla «Comparar con el año anterior». */
			comparar: false,
			/* Filtro de centro de costo: null = todos, 0 = sin centro, id = ese centro. */
			centro: null,
			/* Filtro de unidad de negocio: null = todas, 0 = sin unidad, id = esa unidad (cuentas por unidad, c3). */
			unidad: null,
		}
	},
	computed: {
		/**
		 * Opciones del filtro de unidad: vacío sin la extensión `multiempresa` (el filtro no se dibuja).
		 *
		 * @returns {Array}
		 */
		opciones_unidades() {
			if (!this.hasExtencion('multiempresa')) {
				return []
			}
			let opciones = [{ value: null, text: 'Todas las unidades' }, { value: 0, text: 'Sin unidad' }]
			;(this.$store.state.business_unit.opciones || []).forEach(function(unidad) {
				opciones.push({ value: unidad.id, text: unidad.name })
			})
			return opciones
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
		 * Mismo cuerpo del período comparado, o null si no se pidió.
		 *
		 * @returns {Object|null}
		 */
		comparativo() {
			return this.datos && this.datos.comparativo ? this.datos.comparativo : null
		},
		/**
		 * Renglones del resumen: resultado bruto y resultado del período.
		 *
		 * @returns {Array}
		 */
		resumen() {
			let comparativo = this.comparativo || {}
			return [
				{ clave: 'bruto', nombre: 'Resultado bruto (ventas menos costo)', valor: a_numero(this.datos.resultado_bruto), comparado: a_numero(comparativo.resultado_bruto), final: false },
				{ clave: 'resultado', nombre: 'Resultado del período', valor: a_numero(this.datos.resultado), comparado: a_numero(comparativo.resultado), final: true },
			]
		},
	},
	created() {
		if (this.hasExtencion('centros_de_costo')) {
			this.$store.dispatch('cost_center/cargar')
		}
		if (this.hasExtencion('multiempresa')) {
			this.$store.dispatch('business_unit/cargar_opciones')
		}
		this.cargar()
	},
	methods: {
		/**
		 * Pide el estado con el rango vigente del store.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			let rango = this.$store.state.accounting
			this.$store.dispatch('accounting/cargar_estado_de_resultados', { desde: rango.desde, hasta: rango.hasta, comparar: this.comparar, centro: this.centro, unidad: this.unidad })
			.then(function(datos) {
				self.datos = datos
				self.cargado = true
			})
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
.contab-resultados
	&__centro
		max-width: 520px

	&__comparar
		margin-bottom: 12px

	&__periodo
		display: block
		margin-bottom: 8px
		color: var(--color-text-secondary)

	&__resumen
		margin: 4px 0 8px
		padding: 10px 14px
		border-radius: 10px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		font-variant-numeric: tabular-nums

	&__linea
		display: flex
		flex-wrap: wrap
		align-items: baseline
		gap: 4px 14px
		padding: 3px 0
		&--final
			margin-top: 4px
			padding-top: 8px
			border-top: 1px solid var(--color-border)
			font-size: 1.05rem

	// La etiqueta ocupa el espacio que sobra y empuja el importe a la derecha, siempre con aire entre los dos.
	&__etiqueta
		flex: 1 1 auto
		margin-right: 16px

	&__anterior
		color: var(--color-text-secondary)

	// Las fechas del filtro compartido necesitan lugar para dd/mm/aaaa y el ícono del calendario.
	.contab-rango__campo
		flex: 0 0 210px
		min-width: 210px

	&__nota
		display: block
		color: var(--color-text-secondary)

// Teléfono: cada fecha ocupa todo el ancho.
@media (max-width: 575.98px)
	.contab-resultados
		.contab-rango__campo
			flex: 1 0 100%
			min-width: 0
</style>
