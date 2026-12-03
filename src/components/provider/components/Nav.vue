<template>
	<b-row
	v-if="user">
		<b-col>
			<horizontal-nav
			:items="items"
			set_view
			:show_display="false"
			@setSelected="setSelected"></horizontal-nav>
		</b-col>
	</b-row>
</template>
<script>
import HorizontalNav from '@/common-vue/components/horizontal-nav/Index'
export default {
	components: {
		HorizontalNav,
	},
	computed: {
		items() {
			let items = []
			if (this.can('provider.index') || this.can('provider.create')) {
				items.push({name: 'proveedores', call_models: 'provider'})
			}
			if (this.can('provider_order.index') || this.can('provider_order.create')) {
				items.push({name: 'compras', call_models: 'provider_order', data_tour: 'compras.solapa_compras'})
			} 
			// Importaciones (misión importaciones-despachos): solo con la extensión y el permiso de lectura.
			if (this.hasExtencion('importaciones') && this.can('importaciones.index')) {
				items.push({name: 'importaciones'})
			}
			return items
		}
	},
	methods: {
		setSelected(item) {
			// if (item.name == 'lista') {
			// 	this.$store.dispatch('providers/getModels')
			// }
			// if (item.name == 'pedidos') {
			// 	this.$store.dispatch('providers/orders/getModels')
			// }
		},
	}
}
</script>
