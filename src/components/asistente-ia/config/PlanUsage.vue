<template>
	<!--
		Sección «Uso del plan» (misión config-asistente-consumo-plan, 14/12/2026): le dice al dueño, de un
		vistazo, cuánto gastó de su saldo mensual en dólares, cuánto le queda y en qué se fue (los cinco
		rubros). Muestra costos ya calculados: nunca tarifas por token ni por búsqueda.

		Los casos: mes actual con saldo («Gastaste US$ X de US$ Y de tu plan Z este mes»), saldo agotado,
		plan sin saldo en dólares, y un mes anterior (sin saldo: no hay historia del plan, se informa sólo lo
		gastado). Un clic en un rubro lleva a su sección de detalle.
	-->
	<div class="config-uso plan-usage">
		<usage-status v-if="estado_detalle !== 'listo'" :estado="estado_detalle" :mensaje="error_detalle" @reintentar="cargar_detalle()"></usage-status>
		<template v-else>
			<period-selector></period-selector>

			<div class="config-uso__tarjeta">
				<p class="plan-usage__resumen" data-testid="config-asistente-plan-resumen">{{ resumen }}</p>
				<template v-if="con_saldo">
					<div class="plan-usage__barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="detalle.plan.porcentaje" :class="{ 'plan-usage__barra--superada': detalle.plan.supero }">
						<span :style="{ width: ancho_barra }"></span>
					</div>
					<p class="plan-usage__restante">{{ restante }}</p>
				</template>
				<p v-if="aviso" class="plan-usage__aviso" data-testid="config-asistente-plan-aviso">{{ aviso }}</p>
			</div>

			<h6 class="config-uso__subtitulo">En qué se fue</h6>
			<ul class="plan-usage__rubros">
				<li v-for="rubro in rubros" :key="rubro.clave">
					<button type="button" class="plan-usage__rubro" :data-testid="'config-asistente-rubro-' + rubro.clave" @click="$emit('ir-a', rubro.seccion)">
						<span class="plan-usage__rubro-nombre">{{ rubro.nombre }}</span>
						<span class="plan-usage__rubro-costo">{{ rubro.costo }}</span>
						<span class="plan-usage__rubro-barra"><span :style="{ width: rubro.ancho }"></span></span>
					</button>
				</li>
			</ul>
		</template>
	</div>
</template>
<script>
import UsageStatus from '@/components/asistente-ia/config/UsageStatus'
import PeriodSelector from '@/components/asistente-ia/config/PeriodSelector'
import { formato_usd, nombre_del_periodo, ancho_de_barra, usage_section_mixin } from '@/components/asistente-ia/config/usage_format'

// A qué sección de detalle lleva cada rubro (las dos de tokens comparten la sección «Tokens de agentes»).
const SECCION_DE_RUBRO = {
	asistente_personal: 'tokens',
	agente_whatsapp: 'tokens',
	embeddings: 'embeddings',
	busquedas: 'busquedas',
	imagenes: 'imagenes',
}

export default {
	components: { UsageStatus, PeriodSelector },
	mixins: [usage_section_mixin],
	computed: {
		/**
		 * El plan del detalle ({ nombre, saldo_usd, gastado_usd, restante_usd, porcentaje, supero }).
		 *
		 * @returns {Object}
		 */
		plan() {
			return (this.detalle && this.detalle.plan) || {}
		},
		/**
		 * true si hay un saldo en dólares contra el cual mostrar la barra (sólo el mes actual con plan).
		 *
		 * @returns {Boolean}
		 */
		con_saldo() {
			return !!(this.detalle && this.detalle.es_mes_actual && this.plan.saldo_usd !== null && this.plan.saldo_usd !== undefined)
		},
		/**
		 * La frase principal: cuánto se gastó (y de cuánto), según el caso.
		 *
		 * @returns {string}
		 */
		resumen() {
			const plan = this.plan
			if (!this.detalle.es_mes_actual) {
				if (plan.gastado_usd === null || plan.gastado_usd === undefined) {
					return 'No hay costos disponibles de ' + nombre_del_periodo(this.detalle.periodo) + '.'
				}
				return 'En ' + nombre_del_periodo(this.detalle.periodo) + ' se gastaron ' + formato_usd(plan.gastado_usd)
			}
			if (!this.con_saldo) {
				return 'Tu plan no tiene un saldo mensual en dólares. Te mostramos lo que se usó.'
			}
			return 'Gastaste ' + formato_usd(plan.gastado_usd) + ' de ' + formato_usd(plan.saldo_usd) + ' de tu plan ' + (plan.nombre || '') + ' este mes'
		},
		/**
		 * «Te quedan US$ X» (sólo con saldo).
		 *
		 * @returns {string}
		 */
		restante() {
			return 'Te quedan ' + formato_usd(this.plan.restante_usd)
		},
		/**
		 * El aviso de saldo agotado, o '' si no corresponde.
		 *
		 * @returns {string}
		 */
		aviso() {
			return this.con_saldo && this.plan.supero ? 'Usaste todo el saldo de este mes. Escribinos si necesitás ampliarlo.' : ''
		},
		/**
		 * El ancho de la barra del plan.
		 *
		 * @returns {string} «N%»
		 */
		ancho_barra() {
			return ancho_de_barra(this.plan.porcentaje)
		},
		/**
		 * Los cinco rubros con su costo formateado y el ancho de su mini barra (proporcional a lo gastado en total).
		 *
		 * @returns {Array} [{ clave, nombre, costo, ancho, seccion }]
		 */
		rubros() {
			const origen = (this.detalle && this.detalle.rubros) || []
			let total = 0
			origen.forEach(function (rubro) {
				total += Number(rubro.costo_usd) || 0
			})
			const lista = []
			origen.forEach(function (rubro) {
				lista.push({
					clave: rubro.clave,
					nombre: rubro.nombre,
					costo: formato_usd(rubro.costo_usd),
					ancho: total > 0 ? ancho_de_barra(((Number(rubro.costo_usd) || 0) / total) * 100) : '0%',
					seccion: SECCION_DE_RUBRO[rubro.clave] || 'tokens',
				})
			})
			return lista
		},
	},
}
</script>
<style lang="sass">
.plan-usage
	&__resumen
		font-size: 1.05rem
		font-weight: 700
		color: var(--color-text-primary)
		margin: 0 0 12px 0

	// La barra del saldo: la pista y, adentro, lo gastado. Pasa al color de peligro cuando se agotó.
	&__barra
		overflow: hidden
		height: 12px
		border-radius: 20px
		background: var(--color-border-secondary)

		> span
			display: block
			height: 100%
			border-radius: 20px
			background: var(--color-primary)
			transition: width .3s ease

		&--superada > span
			background: var(--btn-peligro-texto)

	&__restante
		font-size: .9rem
		color: var(--color-text-secondary)
		margin: 10px 0 0 0

	&__aviso
		font-size: .85rem
		font-weight: 600
		color: var(--btn-peligro-texto)
		margin: 10px 0 0 0

	// Los rubros: una lista de renglones clickeables, cada uno con su costo y una mini barra proporcional.
	&__rubros
		list-style: none
		margin: 0
		padding: 0
		display: flex
		flex-direction: column
		gap: 8px

	&__rubro
		display: grid
		grid-template-columns: minmax(0, 1fr) auto
		gap: 6px 12px
		align-items: center
		width: 100%
		padding: 12px 14px
		text-align: left
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		box-shadow: none

		&:hover
			border-color: var(--color-primary)

	&__rubro-nombre
		font-size: .9rem
		font-weight: 600

	&__rubro-costo
		font-size: .9rem
		font-weight: 700

	&__rubro-barra
		grid-column: 1 / -1
		overflow: hidden
		height: 6px
		border-radius: 20px
		background: var(--color-border-secondary)

		> span
			display: block
			height: 100%
			border-radius: 20px
			background: var(--config-panel-marca)

@media (prefers-reduced-motion: reduce)
	.plan-usage__barra > span
		transition: none
</style>
