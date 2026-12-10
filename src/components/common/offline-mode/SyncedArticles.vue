<template>
<!-- Sección "Artículos": cuántos hay descargados en esta computadora y cuándo se sincronizaron. -->
<section
class="offline-articles"
data-testid="offline-articulos">

	<h5 class="offline-articles__titulo">
		Artículos sincronizados
	</h5>

	<p
	class="offline-articles__cantidad"
	data-testid="offline-articulos-cantidad">
		Artículos en esta computadora: <b>{{ cantidad }}</b>
	</p>

	<p
	class="offline-articles__fecha"
	data-testid="offline-articulos-fecha">
		{{ texto_sincronizacion }}
	</p>

	<p
	v-if="!modo_activo"
	class="offline-articles__aviso"
	data-testid="offline-articulos-apagado">
		El modo sin conexión de artículos está apagado (General → Módulo de VENDER). Las ventas igual se guardan en el equipo si el servidor falla.
	</p>
</section>
</template>
<script>
import { articles_sync_text } from '@/offline/offline_sales_history'

/**
 * Sección de artículos del modal "Offline". Sólo muestra lo que le pasa Index.vue.
 */
export default {
	props: {
		/** Artículos descargados en esta computadora. */
		cantidad: {
			type: Number,
			default: 0,
		},
		/** Momento real (ISO) de la última sincronización en esta máquina. */
		sync_at: {
			type: String,
			default: null,
		},
		/** Marca de la descarga incremental, respaldo (se muestra "aprox."). */
		marca: {
			type: String,
			default: null,
		},
		/** ¿Está prendido el modo sin conexión de artículos? */
		modo_activo: {
			type: Boolean,
			default: true,
		},
	},
	computed: {
		/**
		 * Frase de la última sincronización ("dd/mm/aaaa a las HH:mm", "aprox." o "Nunca...").
		 *
		 * @returns {string}
		 */
		texto_sincronizacion() {
			return articles_sync_text({
				cantidad: this.cantidad,
				sync_at: this.sync_at,
				marca: this.marca,
				modo_activo: this.modo_activo,
			})
		},
	},
}
</script>
<style lang="sass">
.offline-articles
	color: var(--color-text-primary)

	&__titulo
		margin: 12px 0

	&__cantidad,
	&__fecha
		margin: 0 0 4px

	&__aviso
		margin: 10px 0 0
		color: var(--color-text-secondary)
</style>
