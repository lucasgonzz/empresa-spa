<template>
<div class="caja-select-unidad">
	<b-form-select
	size="sm"
	:value="unidad"
	:options="opciones_del_select"
	data-testid="tesoreria-select-unidad"
	@change="elegir"></b-form-select>
</div>
</template>
<script>
/**
 * Select "Todas las unidades / cada unidad / Sin unidad" de Tesorería (misión cuentas-por-unidad, c3).
 *
 * Guarda la elección en `business_unit/unidad_tesoreria`; la lista de cajas (Caja.vue) y el total (Total.vue) la leen. Se monta
 * sólo con la extensión `multiempresa` (lo decide el Index que lo usa).
 */
export default {
	name: 'TesoreriaSelectUnidad',
	created() {
		this.$store.dispatch('business_unit/cargar_opciones')
	},
	computed: {
		/** @returns {Number|null} Unidad elegida (null = todas, 0 = sin unidad). */
		unidad() {
			return this.$store.state.business_unit.unidad_tesoreria
		},
		/**
		 * @returns {Array} Opciones del select.
		 */
		opciones_del_select() {
			let opciones = [{ value: null, text: 'Todas las unidades' }]
			let unidades = this.$store.state.business_unit.opciones || []
			unidades.forEach(function(unidad) {
				opciones.push({ value: unidad.id, text: unidad.name })
			})
			opciones.push({ value: 0, text: 'Sin unidad' })
			return opciones
		},
	},
	methods: {
		/**
		 * Elige la unidad que filtra las cajas.
		 *
		 * @param {Number|null} unidad_id
		 * @returns {void}
		 */
		elegir(unidad_id) {
			this.$store.commit('business_unit/set_unidad_tesoreria', unidad_id)
		},
	},
}
</script>
<style lang="sass">
.caja-select-unidad
	margin-right: 12px
	min-width: 160px
</style>
