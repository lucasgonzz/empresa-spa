<template>
<div
class="desglose-iva-renglon">

	<!-- Alícuota ausente, desconocida o precio sin IVA: no se inventa un neto y se carga con IVA como siempre -->
	<small
	v-if="!desglose"
	class="desglose-iva-linea desglose-iva-aviso"
	:data-testid="'venta-item-sin-alicuota-' + id_del_renglon">
		{{ texto_del_aviso }}
	</small>

	<template v-else>
		<small
		class="desglose-iva-linea"
		:data-testid="'venta-item-neto-' + id_del_renglon">
			Sin IVA {{ price(desglose.neto) }}
		</small>
		<small
		class="desglose-iva-linea"
		:data-testid="'venta-item-iva-' + id_del_renglon">
			{{ etiqueta_del_iva }} {{ price(desglose.iva) }}
		</small>
		<small
		class="desglose-iva-linea desglose-iva-final"
		:data-testid="'venta-item-final-' + id_del_renglon">
			Con IVA {{ price(desglose.final) }}
		</small>
	</template>

</div>
</template>
<script>
/*
	Las tres líneas chicas que se ven debajo del precio de un renglón de Vender cuando la opción
	«precios sin IVA» aplica (misión soporte-t251-m83): Sin IVA, IVA y Con IVA. Es sólo presentación:
	recibe el desglose ya calculado (utils/precios_sin_iva_en_vender.js::desglose_unitario) y no escribe nada.
*/
import { id_de_renglon_vender } from '@/utils/id_de_renglon_vender'
export default {
	props: {
		/* Renglón de Vender (sólo se usa para armar el id de los data-testid). */
		item: {
			type: Object,
			required: true,
		},
		/* { neto, iva, final, etiqueta } o null si el renglón no tiene alícuota válida. */
		desglose: {
			type: Object,
			default: null,
		},
		/* { tipo, porcentaje, etiqueta } de alicuota_del_renglon. */
		alicuota: {
			type: Object,
			default: null,
		},
	},
	computed: {
		/* Texto del aviso sin desglose: más preciso si el precio del artículo no lleva IVA adentro. */
		texto_del_aviso() {
			if (this.alicuota && this.alicuota.tipo === 'sin_iva_en_precio') {
				return 'El precio de este artículo no incluye IVA: se carga tal cual'
			}
			return 'Sin alícuota válida: se carga con IVA'
		},
		/* Id del renglón (con sufijo de variante si tiene), el mismo de los demás data-testid de la tabla. */
		id_del_renglon() {
			return id_de_renglon_vender(this.item)
		},
		/* Texto de la línea del IVA: «IVA 21 %», «Exento», «No gravado» o «IVA 0 %». */
		etiqueta_del_iva() {
			if (this.desglose && this.desglose.etiqueta) {
				return this.desglose.etiqueta
			}
			return this.alicuota && this.alicuota.etiqueta ? this.alicuota.etiqueta : 'IVA'
		},
	},
}
</script>
<style lang="sass" scoped>
/* Líneas chicas, alineadas a la derecha y sin cortarse en dos renglones; colores por token. */
.desglose-iva-renglon
	margin-top: 2px
	text-align: right

.desglose-iva-linea
	display: block
	font-size: 0.75rem
	line-height: 1.2
	font-weight: normal
	white-space: nowrap
	color: var(--color-text-secondary, #6c757d)

.desglose-iva-final
	color: var(--color-text-primary, inherit)

.desglose-iva-aviso
	white-space: normal
</style>
