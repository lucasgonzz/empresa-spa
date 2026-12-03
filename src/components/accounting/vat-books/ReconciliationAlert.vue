<template>
	<div class="contab-cuadre">

		<!-- Todo sale de la misma fuente: si el libro cuadra con el mayor se dice con las dos cifras. -->
		<b-alert
		v-if="datos.cuadra"
		show
		variant="success"
		class="contab-cuadre__franja"
		data-testid="contabilidad-libro-cuadra">
			<strong>Cuadra con el mayor.</strong>
			IVA del libro $ {{ importe(datos.iva_libro) }} = IVA del mayor $ {{ importe(datos.iva_mayor) }}.
			<template v-if="libro == 'compras'">
				Percepciones de IVA $ {{ importe(datos.percepcion_iva_libro) }} y de Ingresos Brutos
				$ {{ importe(datos.percepcion_iibb_libro) }} también coinciden.
			</template>
		</b-alert>

		<!-- Si no cuadra se avisa con la diferencia y el detalle de dónde está. El TXT se puede bajar igual. -->
		<b-alert
		v-else
		show
		variant="warning"
		class="contab-cuadre__franja"
		data-testid="contabilidad-libro-descuadre">
			<strong>El libro no cuadra con el mayor.</strong>
			{{ texto_principal }}
			<template v-if="libro == 'compras' && hay_diferencia_de_percepciones">
				<br>
				Percepciones: IVA libro $ {{ importe(datos.percepcion_iva_libro) }} / mayor $ {{ importe(datos.percepcion_iva_mayor) }};
				Ingresos Brutos libro $ {{ importe(datos.percepcion_iibb_libro) }} / mayor $ {{ importe(datos.percepcion_iibb_mayor) }}.
			</template>
			<ul
			v-if="detalle.length"
			class="contab-cuadre__detalle"
			data-testid="contabilidad-libro-descuadre-detalle">
				<li
				v-for="(linea, index) in detalle"
				:key="index">
					{{ linea }}
				</li>
			</ul>
		</b-alert>

	</div>
</template>
<script>
import { formato_importe, a_centavos, texto_de_descuadre, texto_de_detalle } from '@/store/accounting'

/*
	Franja de cuadre de un libro de IVA contra el mayor contable: verde si el IVA del libro es igual al de las
	cuentas de IVA del mes, ámbar con la diferencia y el detalle por comprobante si no.

	Props:
	- libro: 'ventas' | 'compras'.
	- datos: respuesta de la API del libro (iva_libro, iva_mayor, diferencia, cuadra, detalle y, en compras, las percepciones).
*/
export default {
	props: {
		libro: {
			type: String,
			required: true,
		},
		datos: {
			type: Object,
			required: true,
		},
	},
	computed: {
		/**
		 * Frase principal del descuadre: las dos cifras y la diferencia.
		 *
		 * @returns {String}
		 */
		texto_principal() {
			return texto_de_descuadre(this.datos.iva_mayor, this.datos.iva_libro, this.datos.diferencia) + '.'
		},
		/**
		 * Una oración por cada causa que informa la API.
		 *
		 * @returns {Array}
		 */
		detalle() {
			let lineas = []
			;(this.datos.detalle || []).forEach(function(item) {
				lineas.push(texto_de_detalle(item))
			})
			return lineas
		},
		/**
		 * ¿Las percepciones del libro difieren de las del mayor? (sólo importa en compras)
		 *
		 * @returns {Boolean}
		 */
		hay_diferencia_de_percepciones() {
			return a_centavos(this.datos.percepcion_iva_libro) != a_centavos(this.datos.percepcion_iva_mayor)
				|| a_centavos(this.datos.percepcion_iibb_libro) != a_centavos(this.datos.percepcion_iibb_mayor)
		},
	},
	methods: {
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
	},
}
</script>
<style lang="sass">
.contab-cuadre
	&__franja
		margin-bottom: 12px

	&__detalle
		margin: 8px 0 0
		padding-left: 18px
</style>
