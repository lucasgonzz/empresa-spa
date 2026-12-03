<template>
	<b-button
	data-tour="compras.boton_dif"
	v-if="has_received"
	class="m-l-15"
	size="sm"
	variant="outline-info"
	@click.stop="viewDiff">
		<i class="icon-eye"></i>
		Dif
	</b-button>
</template>
<script>
export default {
	props: {
		model: {
			type: Object,
			required: true,
		},
	},
	computed: {
		has_received() {
			if (!this.model.articles) return false
			return this.model.articles.some(article => article.pivot && article.pivot.received > 0)
		},
	},
	methods: {
		/**
		 * Redondea una cantidad a 2 decimales (la precisión de las columnas) para que restar
		 * decimales no arrastre ruido de float (2,3 - 2,1 daba 0,1999999...).
		 *
		 * @param {number} valor Cantidad a redondear.
		 * @returns {number}
		 */
		redondear_a_dos(valor) {
			return Math.round(valor * 100) / 100
		},
		viewDiff() {
			const diff = (this.model.articles || []).map(article => {
				// Las cantidades llegan como texto decimal ("2.30"): se pasan a número y se redondean.
				const pedida   = article.pivot ? this.redondear_a_dos(Number(article.pivot.amount))   : 0
				const recibida = article.pivot ? this.redondear_a_dos(Number(article.pivot.received)) : 0
				const d        = this.redondear_a_dos(recibida - pedida)

				let status
				if (recibida === pedida)  status = 'completo'
				else if (recibida === 0)  status = 'no_recibido'
				else if (recibida > pedida) status = 'exceso'
				else                      status = 'parcial'

				return {
					id:       article.id,
					name:     article.name,
					pedida,
					recibida,
					diff:     d,
					status,
				}
			})

			this.$store.commit('provider_order/setImportDiff', diff)
			this.$bvModal.show('import-diff-provider-order')
		},
	},
}
</script>
