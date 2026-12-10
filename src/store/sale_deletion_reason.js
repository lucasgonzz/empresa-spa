import __base_store from '@/store/__base_store'

/**
 * Store de motivos de eliminación de ventas (los que se ofrecen en el modal de eliminar una venta).
 */
export default __base_store({
	state: {
		model_name: 'sale_deletion_reason',
	},
})
