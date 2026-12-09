<template>
	<div
	v-if="aviso"
	class="aviso-precio"
	:class="clase_del_aviso"
	v-b-tooltip.hover="texto_del_tooltip">
		<template v-if="aviso.variacion_porcentaje !== null && aviso.variacion_porcentaje !== undefined">
			<span
			v-if="aviso.costo_actual !== null && aviso.costo_actual !== undefined"
			class="aviso-precio__anterior">
				{{ price(aviso.costo_actual) }}
			</span>
			<strong class="aviso-precio__variacion">
				{{ porcentaje_con_signo }}
			</strong>
		</template>
		<span
		v-else-if="texto_sin_variacion"
		class="aviso-precio__sin-dato">
			{{ texto_sin_variacion }}
		</span>
		<small
		v-if="aviso.formulas_total > 0"
		class="aviso-precio__formulas">
			Usado en: {{ aviso.formulas.join(", ") }}<template v-if="aviso.formulas_total > aviso.formulas.length"> y {{ aviso.formulas_total - aviso.formulas.length }} más</template>
		</small>
	</div>
</template>
<script>
/**
 * Aviso de precio de UN renglón de la compra (misión aviso-precio-compras): costo anterior del artículo,
 * variación en % con signo y color, tooltip con el último costo pagado a este proveedor y, si el insumo se
 * usa en fórmulas de producción, en cuáles. Lo usan la carga manual (celda `#belongs`) y la revisión del
 * escaneo. Sólo muestra: no pide nada ni escribe nada.
 */
export default {
	props: {
		/* Fila de la respuesta de `price-warnings` para este artículo (o null mientras no hay respuesta). */
		aviso: {
			type: Object,
			default: null,
		},
	},
	computed: {
		/**
		 * Clase de color del aviso: suba o baja que superan el umbral, o gris tenue si queda dentro.
		 *
		 * @returns {String}
		 */
		clase_del_aviso() {
			if (!this.aviso || this.aviso.variacion_porcentaje === null || this.aviso.variacion_porcentaje === undefined) {
				return "aviso-precio--tenue"
			}
			if (this.aviso.supera_umbral && this.aviso.sentido == "sube") {
				return "aviso-precio--sube"
			}
			if (this.aviso.supera_umbral && this.aviso.sentido == "baja") {
				return "aviso-precio--baja"
			}
			return "aviso-precio--tenue"
		},
		/**
		 * Variación con signo y coma decimal: "+11,11 %", "−11,11 %" o "0,00 %".
		 *
		 * @returns {String}
		 */
		porcentaje_con_signo() {
			const valor = Number(this.aviso.variacion_porcentaje)
			const numero = Math.abs(valor).toFixed(2).replace(".", ",")
			const signo = valor > 0 ? "+" : (valor < 0 ? "−" : "")
			return signo + numero + " %"
		},
		/**
		 * Qué decir cuando no se pudo calcular la variación.
		 *
		 * @returns {String}
		 */
		texto_sin_variacion() {
			if (this.aviso.motivo_sin_variacion == "sin_costo_anterior") {
				return "Sin costo anterior"
			}
			if (this.aviso.motivo_sin_variacion == "sin_cotizacion") {
				return "Sin cotización del dólar"
			}
			return ""
		},
		/**
		 * Tooltip: último costo pagado a este proveedor, su fecha y la variación contra él.
		 *
		 * @returns {String}
		 */
		texto_del_tooltip() {
			if (!this.aviso || this.aviso.ultimo_costo_proveedor === null || this.aviso.ultimo_costo_proveedor === undefined) {
				return ""
			}
			let texto = "Último costo con este proveedor: " + this.price(this.aviso.ultimo_costo_proveedor) + " (" + this.date(this.aviso.ultima_compra_fecha) + ")"
			if (this.aviso.variacion_proveedor_porcentaje !== null && this.aviso.variacion_proveedor_porcentaje !== undefined) {
				texto += ". Contra ese costo: " + String(this.aviso.variacion_proveedor_porcentaje).replace(".", ",") + " %"
			}
			return texto
		},
	},
}
</script>
<style scoped lang="sass">
.aviso-precio
	display: inline-flex
	flex-direction: column
	align-items: flex-start
	line-height: 1.2
	padding: 2px 8px
	border-radius: 6px
	font-size: 13px
.aviso-precio__anterior
	opacity: .7
	margin-right: 6px
.aviso-precio__formulas
	opacity: .75
	max-width: 220px
// Suba que supera el umbral: ámbar. Baja que lo supera: azul. Dentro del umbral: gris tenue.
.aviso-precio--sube
	background: #fff3cd
	color: #7a5200
.aviso-precio--baja
	background: #d6e9ff
	color: #0b4a8f
.aviso-precio--tenue
	color: #6c757d
</style>
