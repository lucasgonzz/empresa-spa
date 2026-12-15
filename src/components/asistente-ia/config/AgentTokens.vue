<template>
	<!--
		Sección «Tokens de agentes» (misión config-asistente-consumo-plan, 14/12/2026): lo que consumieron del
		plan el asistente personal y el agente de WhatsApp, por separado, con el detalle por función. Los
		costos son los ya calculados en dólares; las tarifas por token no se muestran.

		«Asistente personal» incluye también las funciones de IA del sistema que no son el agente de WhatsApp
		(importar Excel o PDF, escanear facturas, validar imágenes, resúmenes): el detalle por función dice
		cuál fue cuál.
	-->
	<div class="config-uso agent-tokens">
		<usage-status v-if="estado_detalle !== 'listo'" :estado="estado_detalle" :mensaje="error_detalle" @reintentar="cargar_detalle()"></usage-status>
		<template v-else>
			<period-selector></period-selector>
			<div class="agent-tokens__tarjetas">
				<div v-for="agente in agentes" :key="agente.clave" class="config-uso__tarjeta" :data-testid="'config-asistente-tokens-' + agente.clave">
					<h6 class="config-uso__subtitulo">{{ agente.nombre }}</h6>
					<p class="config-uso__cifra">{{ agente.costo }}</p>
					<p class="config-uso__cifra-detalle">{{ agente.tokens }} tokens</p>
					<ul v-if="agente.procesos.length" class="config-uso__lista">
						<li v-for="proceso in agente.procesos" :key="proceso.proceso" class="config-uso__fila">
							<div class="config-uso__fila-texto">{{ proceso.nombre }}<small>{{ proceso.tokens }} tokens</small></div>
							<div class="config-uso__fila-valor">{{ proceso.costo }}</div>
						</li>
					</ul>
					<p v-else class="config-uso__vacio">No hubo consumo en este período.</p>
				</div>
			</div>
		</template>
	</div>
</template>
<script>
import UsageStatus from '@/components/asistente-ia/config/UsageStatus'
import PeriodSelector from '@/components/asistente-ia/config/PeriodSelector'
import { formato_usd, formato_tokens, usage_section_mixin } from '@/components/asistente-ia/config/usage_format'
export default {
	components: { UsageStatus, PeriodSelector },
	mixins: [usage_section_mixin],
	computed: {
		/**
		 * Las dos tarjetas (asistente personal y agente de WhatsApp) con todo ya formateado.
		 *
		 * @returns {Array} [{ clave, nombre, costo, tokens, procesos: [{ proceso, nombre, tokens, costo }] }]
		 */
		agentes() {
			const tokens = (this.detalle && this.detalle.tokens) || {}
			const definicion = [
				{ clave: 'asistente_personal', nombre: 'Asistente personal' },
				{ clave: 'agente_whatsapp', nombre: 'Agente de WhatsApp' },
			]
			const lista = []
			definicion.forEach(function (agente) {
				const datos = tokens[agente.clave] || {}
				const procesos = []
				const origen_procesos = datos.procesos || []
				origen_procesos.forEach(function (proceso) {
					procesos.push({
						proceso: proceso.proceso,
						nombre: proceso.nombre,
						tokens: formato_tokens(proceso.tokens),
						costo: formato_usd(proceso.costo_usd),
					})
				})
				lista.push({
					clave: agente.clave,
					nombre: agente.nombre,
					costo: formato_usd(datos.costo_usd),
					tokens: formato_tokens(datos.tokens || 0),
					procesos: procesos,
				})
			})
			return lista
		},
	},
}
</script>
<style lang="sass">
// Dos tarjetas lado a lado en escritorio; se apilan solas cuando no entran (tablet, teléfono).
.agent-tokens__tarjetas
	display: grid
	grid-template-columns: repeat(auto-fit, minmax(260px, 1fr))
	gap: 14px
</style>
