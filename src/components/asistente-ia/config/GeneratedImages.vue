<template>
	<!--
		Sección «Imágenes generadas» (misión config-asistente-consumo-plan, 14/12/2026): las imágenes que el
		asistente generó con ChatGPT este mes, con su costo en dólares. Una imagen que no se pudo generar
		aparece igual, «Sin cargo». Las descripciones llegan recortadas del API.
	-->
	<div class="config-uso generated-images">
		<usage-status v-if="estado_detalle !== 'listo'" :estado="estado_detalle" :mensaje="error_detalle" @reintentar="cargar_detalle()"></usage-status>
		<template v-else>
			<period-selector></period-selector>
			<div class="config-uso__tarjeta">
				<p class="config-uso__cifra" data-testid="config-asistente-imagenes-resumen">{{ resumen }}</p>
				<p class="config-uso__cifra-detalle">{{ costo_total }}</p>
			</div>
			<ul v-if="imagenes.length" class="config-uso__lista">
				<li v-for="(imagen, indice) in imagenes" :key="indice" class="config-uso__fila">
					<div class="config-uso__fila-texto">{{ imagen.descripcion }}<small>{{ imagen.fecha }} · {{ imagen.estado }}</small></div>
					<div class="config-uso__fila-valor">{{ imagen.costo }}</div>
				</li>
			</ul>
			<p v-else class="config-uso__vacio">No se generaron imágenes en este período.</p>
		</template>
	</div>
</template>
<script>
import UsageStatus from '@/components/asistente-ia/config/UsageStatus'
import PeriodSelector from '@/components/asistente-ia/config/PeriodSelector'
import { formato_usd, fecha_con_hora, estado_de_imagen, usage_section_mixin } from '@/components/asistente-ia/config/usage_format'
export default {
	components: { UsageStatus, PeriodSelector },
	mixins: [usage_section_mixin],
	computed: {
		/**
		 * El bloque de imágenes del detalle ({ cantidad, costo_usd, lista }).
		 *
		 * @returns {Object}
		 */
		bloque() {
			return (this.detalle && this.detalle.imagenes) || {}
		},
		/**
		 * «N imágenes» / «1 imagen».
		 *
		 * @returns {string}
		 */
		resumen() {
			const cantidad = Number(this.bloque.cantidad) || 0
			return cantidad + (cantidad === 1 ? ' imagen' : ' imágenes')
		},
		costo_total() {
			return formato_usd(this.bloque.costo_usd)
		},
		/**
		 * Los renglones de la lista, con la fecha, el estado en castellano y el costo ya formateados.
		 *
		 * @returns {Array} [{ descripcion, fecha, estado, costo }]
		 */
		imagenes() {
			const origen = this.bloque.lista || []
			const lista = []
			origen.forEach(function (imagen) {
				lista.push({
					descripcion: imagen.descripcion || 'Imagen',
					fecha: fecha_con_hora(imagen.fecha),
					estado: estado_de_imagen(imagen.estado),
					costo: imagen.costo_usd === null || imagen.costo_usd === undefined ? 'Sin cargo' : formato_usd(imagen.costo_usd),
				})
			})
			return lista
		},
	},
}
</script>
