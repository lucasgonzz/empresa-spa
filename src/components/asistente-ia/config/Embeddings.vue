<template>
	<!--
		Sección «Embeddings» (misión config-asistente-consumo-plan, 14/12/2026): lo que gastó del plan la
		búsqueda inteligente de artículos de OpenAI. Se gasta en dos momentos: al indexar el catálogo (cuando
		se cargan o cambian artículos) y cada vez que se busca. Sólo costos ya calculados, sin tarifas.
	-->
	<div class="config-uso embeddings-usage">
		<usage-status v-if="estado_detalle !== 'listo'" :estado="estado_detalle" :mensaje="error_detalle" @reintentar="cargar_detalle()"></usage-status>
		<template v-else>
			<period-selector></period-selector>
			<div class="config-uso__tarjeta">
				<p class="config-uso__cifra">{{ costo_total }}</p>
				<p class="config-uso__cifra-detalle">{{ tokens_total }} tokens</p>
				<ul class="config-uso__lista">
					<li v-for="parte in partes" :key="parte.clave" class="config-uso__fila" :data-testid="'config-asistente-embeddings-' + parte.clave">
						<div class="config-uso__fila-texto">{{ parte.nombre }}<small>{{ parte.tokens }} tokens</small></div>
						<div class="config-uso__fila-valor">{{ parte.costo }}</div>
					</li>
				</ul>
			</div>
			<p class="config-uso__nota">
				Es lo que usa tu sistema para entender lo que escribís cuando buscás un artículo, aunque no lo
				escribas igual que en tu catálogo. Se gasta al indexar tus artículos y cada vez que buscás.
			</p>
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
		 * Los embeddings del detalle ({ tokens, costo_usd, indexar, busqueda }).
		 *
		 * @returns {Object}
		 */
		embeddings() {
			return (this.detalle && this.detalle.embeddings) || {}
		},
		costo_total() {
			return formato_usd(this.embeddings.costo_usd)
		},
		tokens_total() {
			return formato_tokens(this.embeddings.tokens || 0)
		},
		/**
		 * Los dos momentos en que se gasta: indexar el catálogo y buscar.
		 *
		 * @returns {Array} [{ clave, nombre, tokens, costo }]
		 */
		partes() {
			const indexar = this.embeddings.indexar || {}
			const busqueda = this.embeddings.busqueda || {}
			return [
				{ clave: 'indexar', nombre: 'Indexar el catálogo', tokens: formato_tokens(indexar.tokens || 0), costo: formato_usd(indexar.costo_usd) },
				{ clave: 'busqueda', nombre: 'Búsquedas', tokens: formato_tokens(busqueda.tokens || 0), costo: formato_usd(busqueda.costo_usd) },
			]
		},
	},
}
</script>
