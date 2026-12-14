<template>
	<!--
		Selector de mes de las secciones de uso (misión config-asistente-consumo-plan): el mes actual y los
		cinco anteriores que informa el API. Al cambiar, guarda el período en el store y pide el detalle de
		ese mes; todas las secciones comparten el período. Es un `b-form-select` sin estilos de control
		propios: hereda el del sistema.
	-->
	<div v-if="opciones.length > 1" class="config-uso__periodo">
		<label for="config-asistente-periodo">Mes</label>
		<b-form-select
		id="config-asistente-periodo"
		:value="detalle.periodo"
		:options="opciones"
		:disabled="cargando"
		data-testid="config-asistente-periodo"
		@change="cambiar"></b-form-select>
	</div>
</template>
<script>
import { nombre_del_periodo } from '@/components/asistente-ia/config/usage_format'
export default {
	computed: {
		/**
		 * El detalle que hay en el store (el selector sólo se dibuja con detalle).
		 *
		 * @returns {Object}
		 */
		detalle() {
			return this.$store.state.ai_chat.consumo_detalle || {}
		},
		/**
		 * true mientras se pide el detalle de otro mes.
		 *
		 * @returns {Boolean}
		 */
		cargando() {
			return this.$store.state.ai_chat.consumo_detalle_cargando
		},
		/**
		 * Las opciones del select: un mes por renglón, con su nombre en castellano.
		 *
		 * @returns {Array} [{ value: 'AAAA-MM', text: 'diciembre de 2026' }]
		 */
		opciones() {
			const lista = []
			const periodos = this.detalle.periodos_disponibles || []
			periodos.forEach(function (periodo) {
				lista.push({ value: periodo, text: nombre_del_periodo(periodo) })
			})
			return lista
		},
	},
	methods: {
		/**
		 * Se eligió otro mes: se recuerda en el store y se pide el detalle de ese mes.
		 *
		 * @param {string} periodo Período con formato AAAA-MM.
		 */
		cambiar(periodo) {
			this.$store.commit('ai_chat/setConsumoPeriodo', periodo)
			this.$store.dispatch('ai_chat/fetchConsumoDetalle', { periodo: periodo }).catch(function () {})
		},
	},
}
</script>
