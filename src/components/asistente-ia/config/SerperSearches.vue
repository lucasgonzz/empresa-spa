<template>
	<!--
		Sección «Búsquedas (Serper)» (misión config-asistente-consumo-plan, 14/12/2026): TODAS las búsquedas en
		internet que se hicieron con la cuenta del dueño en el período: las que el asistente hace cuando se lo
		pide el dueño, las imágenes automáticas del listado de artículos y otras funciones (descripción con IA,
		medidas, ficha de producto). Arriba, el resumen en dólares y los tres orígenes; abajo, la lista una por
		una, de a 25. Una búsqueda que falló o que no se cobra se marca como tal.

		La lista es una grilla de renglones y no una tabla: cada renglón arma su propio alto y nunca fuerza un
		ancho mínimo, así no hay scroll horizontal en el teléfono.
	-->
	<div class="config-uso serper-searches">
		<usage-status v-if="estado_detalle !== 'listo'" :estado="estado_detalle" :mensaje="error_detalle" @reintentar="cargar_detalle()"></usage-status>
		<template v-else>
			<period-selector></period-selector>
			<div class="config-uso__tarjeta">
				<p class="config-uso__cifra" data-testid="config-asistente-serper-resumen">{{ resumen }}</p>
				<p class="config-uso__cifra-detalle">{{ costo_total }}</p>
				<ul class="serper-searches__origenes">
					<li v-for="origen in origenes" :key="origen.clave" class="serper-searches__origen">
						<strong>{{ origen.consultas }}</strong>
						<span>{{ origen.nombre }}</span>
						<small>{{ origen.costo }}</small>
					</li>
				</ul>
			</div>

			<ul v-if="busquedas.length" class="config-uso__lista" data-testid="config-asistente-serper-lista">
				<li v-for="(busqueda, indice) in busquedas" :key="indice" class="config-uso__fila">
					<div class="config-uso__fila-texto">
						{{ busqueda.consulta }}
						<small>{{ busqueda.fecha }} · {{ busqueda.persona }} · {{ busqueda.origen }}</small>
					</div>
					<div class="config-uso__fila-valor" :class="{ 'serper-searches__cobro--falla': busqueda.fallo }">{{ busqueda.cobro }}</div>
				</li>
			</ul>
			<p v-else class="config-uso__vacio">No hubo búsquedas en este período.</p>

			<b-pagination
			v-if="total > por_pagina"
			class="serper-searches__paginas"
			:value="pagina"
			:total-rows="total"
			:per-page="por_pagina"
			align="center"
			size="sm"
			@change="ir_a_pagina"></b-pagination>
		</template>
	</div>
</template>
<script>
import UsageStatus from '@/components/asistente-ia/config/UsageStatus'
import PeriodSelector from '@/components/asistente-ia/config/PeriodSelector'
import { formato_usd, fecha_con_hora, usage_section_mixin } from '@/components/asistente-ia/config/usage_format'

// Cuántas búsquedas muestra el API por página (el contrato fija 25).
const POR_PAGINA = 25

export default {
	components: { UsageStatus, PeriodSelector },
	mixins: [usage_section_mixin],
	data() {
		return {
			por_pagina: POR_PAGINA,
		}
	},
	computed: {
		/**
		 * El bloque de búsquedas del detalle ({ consultas_cobradas, costo_usd, por_origen, lista }).
		 *
		 * @returns {Object}
		 */
		bloque() {
			return (this.detalle && this.detalle.busquedas) || {}
		},
		/**
		 * «N consultas cobradas» / «1 consulta cobrada».
		 *
		 * @returns {string}
		 */
		resumen() {
			const cantidad = Number(this.bloque.consultas_cobradas) || 0
			return cantidad + (cantidad === 1 ? ' consulta cobrada' : ' consultas cobradas')
		},
		costo_total() {
			return formato_usd(this.bloque.costo_usd)
		},
		/**
		 * Los orígenes de las búsquedas (pedidas al asistente, imágenes automáticas del listado, otras funciones).
		 *
		 * @returns {Array} [{ clave, nombre, consultas, costo }]
		 */
		origenes() {
			const origen = this.bloque.por_origen || []
			const lista = []
			origen.forEach(function (item) {
				lista.push({
					clave: item.clave,
					nombre: item.nombre,
					consultas: Number(item.consultas_cobradas) || 0,
					costo: formato_usd(item.costo_usd),
				})
			})
			return lista
		},
		/**
		 * La página de búsquedas que está a la vista.
		 *
		 * @returns {Object} { data, pagina, ultima_pagina, total }
		 */
		pagina_actual() {
			return this.bloque.lista || {}
		},
		pagina() {
			return Number(this.pagina_actual.pagina) || 1
		},
		total() {
			return Number(this.pagina_actual.total) || 0
		},
		/**
		 * Los renglones de la página, con la fecha y el cobro ya en castellano: una búsqueda fallida no se
		 * cobra, una de 0 consultas cobradas es gratis (abrir enlaces), el resto dice cuántas se cobraron.
		 *
		 * @returns {Array} [{ fecha, persona, consulta, origen, cobro, fallo }]
		 */
		busquedas() {
			const origen = this.pagina_actual.data || []
			const lista = []
			origen.forEach(function (item) {
				const cobradas = Number(item.consultas_cobradas) || 0
				let cobro = cobradas + (cobradas === 1 ? ' consulta' : ' consultas')
				const fallo = item.ok === false || item.ok === 0
				if (fallo) {
					cobro = 'Falló · no se cobra'
				} else if (cobradas === 0) {
					cobro = 'Gratis'
				}
				lista.push({
					fecha: fecha_con_hora(item.fecha),
					persona: item.persona || 'Sistema',
					consulta: item.consulta || '(sin texto)',
					origen: item.origen_nombre || item.origen,
					cobro: cobro,
					fallo: fallo,
				})
			})
			return lista
		},
	},
	methods: {
		/**
		 * Pide otra página de la lista (el período elegido no cambia).
		 *
		 * @param {number} numero Número de página.
		 */
		ir_a_pagina(numero) {
			this.cargar_detalle(numero)
		},
	},
}
</script>
<style lang="sass">
// Los tres orígenes como fichas chicas que se acomodan solas según el ancho.
.serper-searches
	&__origenes
		list-style: none
		margin: 14px 0 0 0
		padding: 0
		display: grid
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr))
		gap: 10px

	&__origen
		display: flex
		flex-direction: column
		gap: 2px
		padding: 10px 12px
		border-radius: 10px
		background: var(--bg-section)
		border: 1px solid var(--color-border-secondary)
		color: var(--color-text-primary)

		strong
			font-size: 1.05rem

		span
			font-size: .8rem

		small
			font-size: .75rem
			color: var(--color-text-secondary)

	// «Falló · no se cobra» se lee como aviso.
	&__cobro--falla
		color: var(--btn-peligro-texto)

	&__paginas
		margin-top: 14px
</style>
