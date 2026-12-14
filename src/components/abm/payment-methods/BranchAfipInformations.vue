<template>
	<!--
		Punto de venta fiscal de un medio de pago por sucursal (ticket #221): una fila por sucursal, con el mismo
		select de puntos de venta que usa Vender (filtrado por sucursal y unidad de negocio). Se guarda con el
		medio de pago en `branch_afip_information_ids` {address_id: afip_information_id}.
	-->
	<div
	class="branch-afip-informations"
	data-testid="metodo-pago-puntos-por-sucursal">
		<label class="form-label">Punto de venta por sucursal</label>
		<p class="text-muted small">
			Con la opción del negocio activa, Vender usa este punto cuando se cobra con este medio de pago en cada sucursal. Si una sucursal queda sin punto, se elige a mano.
		</p>

		<b-form-row
		v-for="address in addresses"
		:key="'branch-point-'+address.id"
		class="m-b-10 align-items-center">
			<b-col md="4">
				<label
				:for="'branch-point-'+address.id"
				class="m-b-0">
					{{ address.street }}
				</label>
			</b-col>
			<b-col md="8">
				<b-form-select
				:id="'branch-point-'+address.id"
				:data-testid="'metodo-pago-punto-sucursal-'+address.id"
				:disabled="disabled"
				:value="point_for_address(address.id)"
				:options="options_for_address(address.id)"
				@change="set_branch_point(address.id, $event)"></b-form-select>
			</b-col>
		</b-form-row>

		<p
		v-if="!addresses.length"
		class="text-muted small">
			No hay sucursales cargadas.
		</p>
	</div>
</template>

<script>
import { puntos_de_venta_de_la_unidad } from '@/utils/unidades_de_negocio'
import { mapa_de_puntos_del_medio, mapa_para_guardar } from '@/utils/punto_fiscal_por_sucursal'

/*
	Editor propio del campo `branch_afip_information_ids` del modelo current_acount_payment_method
	(lo declara el modelo con form_component). Consumidor único: ModelForm del ABM de métodos de pago.
	Props: model (medio editable), disabled. No emite eventos: escribe sobre el modelo con $set.
*/
export default {
	name: 'BranchAfipInformations',
	props: {
		/* Medio de pago que se está editando. */
		model: { type: Object, required: true },
		disabled: { type: Boolean, default: false },
	},
	computed: {
		/**
		 * Sucursales del negocio, una fila cada una.
		 *
		 * @returns {Array}
		 */
		addresses() {
			return this.$store.state.address.models
		},
	},
	methods: {
		/**
		 * Opciones del select de una sucursal: «Sin punto de venta» y los puntos de esa sucursal o sin sucursal,
		 * y con `multiempresa` sólo los de la unidad de negocio de la sucursal (misma regla que Vender).
		 *
		 * @param {number} address_id Sucursal de la fila.
		 * @returns {Array} Opciones {value, text}.
		 */
		options_for_address(address_id) {
			let opciones = [{ value: null, text: 'Sin punto de venta' }]
			let del_negocio = this.$store.state.afip_information.models
			let de_la_sucursal = del_negocio.filter(punto => {
				return !punto.address_id || Number(punto.address_id) === Number(address_id)
			})
			let filtrados = puntos_de_venta_de_la_unidad(de_la_sucursal, this.$store.state.address.models, address_id, !!this.hasExtencion('multiempresa'))
			filtrados.forEach(punto => {
				let nombre = punto.description || punto.razon_social
				opciones.push({
					value: punto.id,
					text: punto.punto_venta ? nombre + ' — PV ' + punto.punto_venta : nombre,
				})
			})
			return opciones
		},

		/**
		 * Punto guardado para una sucursal.
		 *
		 * @param {number} address_id Sucursal de la fila.
		 * @returns {number|null} Id del punto, o null si no tiene.
		 */
		point_for_address(address_id) {
			return mapa_de_puntos_del_medio(this.model)[address_id] || null
		},

		/**
		 * Guarda el punto de una sucursal en el modelo. Sin ninguna fila con punto manda null (la API borra todos).
		 *
		 * @param {number} address_id Sucursal de la fila.
		 * @param {number|null} afip_information_id Punto elegido, o null para quitarlo.
		 */
		set_branch_point(address_id, afip_information_id) {
			let mapa = Object.assign({}, mapa_de_puntos_del_medio(this.model))
			mapa[address_id] = afip_information_id
			this.$set(this.model, 'branch_afip_information_ids', mapa_para_guardar(mapa))
		},
	},
}
</script>
