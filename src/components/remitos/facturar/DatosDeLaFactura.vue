<template>
	<div class="facturar-remitos-datos">
		<b-row>
			<b-col cols="12" md="4">
				<b-form-group label="Punto de venta">
					<b-form-select
					:value="afip_information_id"
					:options="opciones_de_punto_de_venta"
					data-testid="facturar-remitos-punto-de-venta"
					@change="$emit('cambiar', { campo: 'afip_information_id', valor: $event })">
						<template #first>
							<b-form-select-option :value="null" disabled>Elegí el punto de venta</b-form-select-option>
						</template>
					</b-form-select>
				</b-form-group>
			</b-col>
			<b-col cols="12" md="5">
				<b-form-group label="Tipo de comprobante">
					<b-form-select
					:value="afip_tipo_comprobante_id"
					:options="opciones_de_tipo"
					data-testid="facturar-remitos-tipo"
					@change="$emit('cambiar', { campo: 'afip_tipo_comprobante_id', valor: $event })">
						<template #first>
							<b-form-select-option :value="null" disabled>Elegí el tipo de comprobante</b-form-select-option>
						</template>
					</b-form-select>
				</b-form-group>
			</b-col>
			<b-col cols="12" md="3">
				<b-form-group label="Fecha de emisión">
					<b-form-input
					type="date"
					:value="afip_fecha_emision"
					data-testid="facturar-remitos-fecha"
					@change="$emit('cambiar', { campo: 'afip_fecha_emision', valor: $event })"></b-form-input>
				</b-form-group>
			</b-col>
		</b-row>
	</div>
</template>
<script>
import { tipos_de_comprobante_sin_fce } from '@/utils/remitos'

/*
	Paso 2 de "Facturar remitos": datos fiscales de la factura. Usa los mismos listados del store que
	la consolidación de ventas (puntos de venta y tipos de comprobante).

	Props: afip_information_id, afip_tipo_comprobante_id y afip_fecha_emision (los valores actuales).
	Evento: cambiar({ campo, valor }).
*/
export default {
	props: {
		afip_information_id: {
			default: null,
		},
		afip_tipo_comprobante_id: {
			default: null,
		},
		afip_fecha_emision: {
			type: String,
			default: '',
		},
	},
	computed: {
		/**
         * @returns {Array} Puntos de venta del comercio.
         */
		opciones_de_punto_de_venta() {
			return this.$store.state.afip_information.models.map(function(punto) {
				return { value: punto.id, text: punto.description ? punto.description : punto.razon_social }
			})
		},
		/**
         * @returns {Array} Tipos de comprobante de ARCA, sin la Factura de Crédito Electrónica (todavía no se emite desde remitos).
         */
		opciones_de_tipo() {
			return tipos_de_comprobante_sin_fce(this.$store.state.afip_tipo_comprobante.models).map(function(tipo) {
				return { value: tipo.id, text: tipo.codigo + ' - ' + tipo.name }
			})
		},
	},
}
</script>
<style lang="sass">
.facturar-remitos-datos
	margin-top: 6px
</style>
