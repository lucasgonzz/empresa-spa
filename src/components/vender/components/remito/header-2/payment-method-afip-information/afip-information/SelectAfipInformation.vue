<template>

	<div class="select-afip-information w-100" data-tour="vender.selector_punto_venta">



		<b-input-group

		prepend="Factura">



			<b-form-select

			:disabled="disabled"

			:class="select_state_class"

			data-testid="venta-punto-venta"

			v-model="afip_information_id"

			@change="cambiar_a_mano"

			id="afip_information_id"

			:options="options">

			</b-form-select>

		</b-input-group>

		<!-- Aviso de la seleccion automatica por medio de pago (vacio cuando no corresponde). -->
		<p
		v-if="aviso_punto_fiscal"
		class="punto-fiscal-aviso"
		data-testid="venta-punto-venta-aviso">
			{{ aviso_punto_fiscal }}
		</p>

		<!--
			Recuperacion del catalogo de puntos de venta AFIP (mision resiliencia-recursos-
			iniciales, 25/9/2026): si el pedido individual del arranque fallo, el select de arriba
			se dibuja igual pero vacio -- esto avisa que falta algo, en vez de quedarse asi para
			siempre sin que nadie lo note.
		-->
		<p
		v-if="afip_information_recovery_state.reintentando"
		class="afip-information-recuperacion text-muted w-100 m-t-5"
		data-testid="venta-punto-venta-reintentando">
			<b-spinner small></b-spinner>
			Cargando puntos de venta…
		</p>
		<b-button
		v-else-if="afip_information_recovery_state.agotado"
		size="sm"
		variant="outline-danger"
		class="afip-information-recuperacion w-100 m-t-5"
		data-testid="venta-punto-venta-reintentar"
		@click="reintentar_puntos_de_venta_afip_ahora">
			No pudimos traer los puntos de venta. Reintentar
		</b-button>

	</div>

</template>

<script>

import vender from '@/mixins/vender'
import { puntos_de_venta_de_la_unidad } from '@/utils/unidades_de_negocio'

import set_afip_tipo_comprobante from '@/mixins/vender/set_afip_tipo_comprobante'

/* Estado (y boton manual) de la recuperacion de este catalogo si su pedido del arranque fallo. */
import afip_information_recovery from '@/mixins/vender/afip_information_recovery'

/* Decide si un cambio del select lo hizo el cajero a mano (ver el setter de afip_information_id). */
import { origen_para_el_cambio_del_select } from '@/utils/punto_fiscal_por_medio_de_pago'

/* Seleccion automatica del punto de venta segun el medio de pago (opcion por negocio, apagada por defecto). */
import punto_fiscal_por_medio_de_pago from '@/mixins/vender/punto_fiscal_por_medio_de_pago'

export default {

	mixins: [vender, set_afip_tipo_comprobante, afip_information_recovery, punto_fiscal_por_medio_de_pago],

	methods: {

		/**

		 * El cajero cambio el punto de venta a mano: marca el origen para que la seleccion automatica no lo pise y recalcula.

		 */

		cambiar_a_mano() {

			this.$store.commit('vender/set_afip_information_origen', 'manual')

			this.change()

		},

		/**

		 * Recalcula totales y tipo de comprobante al cambiar el punto de venta AFIP.

		 */

		change() {

			this.setTotal()



			this.set_afip_tipo_comprobante()

		},

	},

	computed: {

		afip_information_id: {

			get() {

				return this.$store.state.vender.afip_information_id

			},

			/**

			 * Setter del v-model. b-form-select emite input antes que change y entre los dos corre el watcher automatico:

			 * si el valor difiere del que tiene el store (cambio del cajero) se marca el origen manual ANTES de commitear el id.

			 * Si es igual es un eco programatico de la automatica y no se marca.

			 */

			set(value) {

				if (origen_para_el_cambio_del_select(value, this.$store.state.vender.afip_information_id) === 'manual') {

					this.$store.commit('vender/set_afip_information_origen', 'manual')

				}

				this.$store.commit('vender/setAfipInformationId', value)

			},

		},

		/**

		 * Deshabilitado al editar venta previa o al guardar como presupuesto.

		 *

		 * @returns {boolean}

		 */

		disabled() {

			if (this.editando_venta_previa || this.guardar_como_presupuesto) {

				return true

			}

			return false

		},

		/**

		 * Indica si hay un punto de venta AFIP seleccionado (id distinto de 0).

		 *

		 * @returns {boolean}

		 */

		facturando() {

			return this.afip_information_id != 0

		},

		/**

		 * Clase visual del select según valor seleccionado o estado disabled.

		 *

		 * @returns {string}

		 */

		select_state_class() {

			if (this.disabled) {

				return 'select-afip-information__select--disabled'

			}



			if (this.facturando) {

				return 'select-afip-information__select--selected'

			}



			return 'select-afip-information__select--empty'

		},

		options() {

			let options = [

				{

					value: 0,

					// Entre 768 y 991 px (tablet) el select mide un tercio del renglon y el texto largo
					// quedaba cortado (a 820 px, ronda 6 de la prueba gratuita; a 390 px alcanza con la
					// letra mas chica de los estilos): ahi va la version corta. En el resto, el de siempre.
					text: this.$vssWidth >= 768 && this.$vssWidth < 992 ? 'Punto de venta' : 'Seleccione Punto de Venta',

				},

			]

			let text

			this.afip_information_filtered.forEach(afip_information => {

				if (afip_information.description) {

					text = afip_information.description

				} else {

					text = afip_information.razon_social

				}

				options.push({

					value: afip_information.id,

					text,

				})

			})

			return options

		},

		afip_information_filtered() {

			if (this.address_id == 0) {

				return this.afip_informations

			}



			let filtrados = this.afip_informations.filter(afip_information => {

				return !afip_information.address_id || afip_information.address_id == this.address_id

			})

			// Con la extensión `multiempresa`, además sólo los puntos de venta de la unidad de la sucursal (y los sin unidad).
			return puntos_de_venta_de_la_unidad(filtrados, this.$store.state.address.models, this.address_id, !!this.hasExtencion('multiempresa'))

		},

		afip_informations() {

			return this.$store.state.afip_information.models

		},

	},

}

</script>

<style scoped lang="sass">

@import '@/sass/_custom'



.select-afip-information
	select
		height: 36px

	/* Tablet y celular (ronda 6 de la prueba gratuita): el renglon «Factura | Punto de venta» es */
	/* angosto (a 820 px la columna mide un tercio). Un poco menos de letra y de relleno, para que */
	/* el texto corto del select (ver options) se lea entero. */
	@media (max-width: 991.98px)
		::v-deep .input-group-text
			padding-left: 8px
			padding-right: 8px
			font-size: 0.875rem

		select
			font-size: 0.875rem
			padding-left: 8px
			padding-right: 22px
			background-position: right 6px center

	/* Sin selección: fondo oscuro para destacar que falta elegir punto de venta */

	::v-deep select.select-afip-information__select--empty:not(:disabled)

		background-color: #333 !important

		border-color: #333 !important

		color: #fff !important

		font-weight: 700



	/* Con selección: verde para indicar punto de venta activo */

	::v-deep select.select-afip-information__select--selected:not(:disabled)

		background-color: $green !important

		border-color: darken($green, 8%) !important

		color: #fff !important

		font-weight: 700



	/* Disabled: apariencia estándar de select deshabilitado (anula oscuro/verde) */

	::v-deep select.select-afip-information__select--disabled,

	::v-deep select.select-afip-information__select:disabled

		background-color: var(--bg-section, #e9ecef) !important

		border-color: var(--color-border, #ced4da) !important

		color: var(--color-text-secondary, #6c757d) !important

		font-weight: 400

		opacity: 1

		cursor: not-allowed

		-webkit-text-fill-color: var(--color-text-secondary, #6c757d)



	/* Flecha del select disabled coherente con Bootstrap */

	::v-deep select.select-afip-information__select--disabled,

	::v-deep select.select-afip-information__select:disabled

		background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' width='4' height='5' viewBox='0 0 4 5'%3e%3cpath fill='%236c757d' d='M2 0L0 2h4zm0 5L0 3h4z'/%3e%3c/svg%3e") !important

/* Aviso de la seleccion automatica por medio de pago: texto chico con el color de advertencia */
.punto-fiscal-aviso
	width: 100%
	margin-top: 5px
	margin-bottom: 0
	font-size: 0.8125rem
	color: var(--color-warning-text, #b45309)

/* Recuperacion del catalogo de puntos de venta AFIP (mision resiliencia-recursos-iniciales, 25/9/2026) */
.afip-information-recuperacion
	margin-bottom: 0
	font-size: 0.9em

</style>


