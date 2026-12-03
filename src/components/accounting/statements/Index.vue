<template>
	<div class="contab-estados">

		<horizontal-nav
		class="contab-estados__nav"
		:items="nav_items"
		:selected_item_value="subvista"
		:show_display="false"
		emitir_setSelected_al_inicio
		@setSelected="al_elegir_subvista"></horizontal-nav>

		<income-statement v-if="subvista == 'resultados'"></income-statement>

		<balance-sheet v-else></balance-sheet>

	</div>
</template>
<script>
/*
	Orquestador de la solapa «Estados contables» de Contabilidad: solo layout y registro de sub-componentes.

	- Estado de resultados de un rango de fechas, con comparativo.
	- Balance a una fecha, con comparativo.
*/
export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		IncomeStatement: () => import('@/components/accounting/statements/IncomeStatement'),
		BalanceSheet: () => import('@/components/accounting/statements/BalanceSheet'),
	},
	data() {
		return {
			/* Sub-vista activa: 'resultados' | 'balance'. */
			subvista: 'resultados',
		}
	},
	computed: {
		nav_items() {
			return [
				{ name: 'Estado de resultados', route_value: 'resultados', testid: 'contabilidad-estados-vista-resultados' },
				{ name: 'Balance', route_value: 'balance', testid: 'contabilidad-estados-vista-balance' },
			]
		},
	},
	methods: {
		/**
		 * Cambia de sub-vista.
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_subvista(item) {
			this.subvista = item && item.route_value ? item.route_value : 'resultados'
		},
	},
}
</script>
<style lang="sass">
.contab-estados
	&__nav
		margin-bottom: 14px
</style>
