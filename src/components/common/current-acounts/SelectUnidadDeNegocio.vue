<template>
<b-form-group
v-if="hasExtencion('multiempresa')"
class="select-unidad-de-negocio"
label="Unidad"
data-testid="select-unidad-de-negocio">
	<b-form-select
	:value="value"
	:options="opciones_del_select"
	@change="elegir"></b-form-select>
</b-form-group>
</template>
<script>
/**
 * Select "Unidad" de los formularios de la cuenta corriente (cobro, nota de crédito, nota de débito y saldo inicial).
 *
 * Misión cuentas-por-unidad (c3). Se monta sólo con la extensión `multiempresa`; sin ella no dibuja nada ni pide nada.
 *
 * Props:
 *  - value: unidad elegida (id, o null = "Sin unidad"). Se usa con v-model.
 *  - sugerida: unidad que sugiere el formulario (la del movimiento elegido, la de la caja, la de la sucursal del usuario).
 *    Mientras la persona no tocó el select, cada cambio de la sugerida lo vuelve a elegir.
 *  - tocada: la persona ya eligió a mano (se usa con .sync). Una vez tocada, la sugerencia no pisa su elección.
 *
 * Eventos: `input` (v-model) y `update:tocada`.
 */
export default {
	name: 'SelectUnidadDeNegocio',
	props: {
		value: {
			type: Number,
			default: null,
		},
		sugerida: {
			type: Number,
			default: null,
		},
		tocada: {
			type: Boolean,
			default: false,
		},
	},
	created() {
		if (this.hasExtencion('multiempresa')) {
			// Una sola vez por sesión: el store no vuelve a pedirlas si ya están.
			this.$store.dispatch('business_unit/cargar_opciones')
		}
	},
	watch: {
		/**
		 * La sugerencia cambió (otra caja, otro movimiento elegido): se vuelve a elegir salvo que la persona ya haya tocado.
		 */
		sugerida: {
			immediate: true,
			handler(sugerida) {
				if (!this.tocada && this.hasExtencion('multiempresa')) {
					this.$emit('input', sugerida)
				}
			},
		},
	},
	computed: {
		/**
		 * Opciones del select: "Sin unidad" y cada unidad del dueño.
		 *
		 * @returns {Array}
		 */
		opciones_del_select() {
			let opciones = [{ value: null, text: 'Sin unidad' }]
			let unidades = this.$store.state.business_unit.opciones || []
			unidades.forEach(function(unidad) {
				opciones.push({ value: unidad.id, text: unidad.name })
			})
			return opciones
		},
	},
	methods: {
		/**
		 * La persona eligió una unidad: se avisa el valor y que ya no hay que pisarlo con la sugerencia.
		 *
		 * @param {Number|null} unidad_id
		 * @returns {void}
		 */
		elegir(unidad_id) {
			this.$emit('input', unidad_id)
			this.$emit('update:tocada', true)
		},
	},
}
</script>
<style lang="sass">
.select-unidad-de-negocio
	margin-bottom: 12px
</style>
