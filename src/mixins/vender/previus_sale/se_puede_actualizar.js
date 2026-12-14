import { se_puede_cambiar_cliente_de_venta } from '@/utils/cambio_de_cliente_de_venta'

export default {
	methods: {
		se_puede_actualizar_venta(sale = null) {

			if (!this.hasPermissionTo('sale.update')) {
				console.log('no puede 1')
				return false
			}
			
			if (sale) {

				if (sale.is_cerrada) {

					return false 
				}

				if (sale.afip_tickets.length) {
					console.log('no puede 2')

					return false 
				}

				if (sale.caja_id 
					&& sale.caja_id != 0) {
					console.log('no puede 3')

					return false
				}

				if (sale.current_acount_payment_methods
					&& sale.current_acount_payment_methods.length >= 1
					&& this.$store.state.caja.models.length 
				) {
					
					console.log('no puede 4')

					return false
				}
			}

			return true
		},

		/**
		 * Indica si la venta se cobro repartida en mas de un metodo de pago.
		 *
		 * @param {Object} sale
		 * @returns {boolean}
		 */
		tiene_multiples_metodos_de_pago(sale) {

			if (!sale || !sale.current_acount_payment_methods) {

				return false
			}

			return sale.current_acount_payment_methods.length > 1
		},

		/**
		 * Indica si se puede editar el CONTENIDO de la venta (articulos, precios, cliente).
		 *
		 * Es mas estricto que se_puede_actualizar_venta(): ademas de todo lo de aquel, exige que
		 * la venta no tenga un reparto en multiples metodos de pago.
		 *
		 * POR QUE ES UN METODO APARTE Y NO UNA CONDICION MAS ADENTRO DEL OTRO (no unificar):
		 * se_puede_actualizar_venta() tambien decide si se muestra el boton "Cerrar" en
		 * ventas/components/table-buttons/CerrarVenta.vue. Meterle esta condicion adentro haria
		 * desaparecer el boton Cerrar de toda venta con reparto, y en su lugar CerrarVenta.vue
		 * pinta un badge que dice "Cerrada" sobre una venta que no lo esta. Cerrar una venta y
		 * editar su contenido son dos permisos distintos y tienen que preguntarse distinto.
		 *
		 * @param {Object} sale
		 * @returns {boolean}
		 */
		se_puede_editar_venta(sale = null) {

			if (!this.se_puede_actualizar_venta(sale)) {

				return false
			}

			return !this.tiene_multiples_metodos_de_pago(sale)
		},

		/**
		 * Indica si se muestra el boton "Cambiar cliente" / "Agregar cliente" de una venta ya cobrada.
		 *
		 * Es el camino acotado (PUT sale/{id}/client): cambia SOLO el cliente, sin tocar renglones,
		 * importes, cobro, caja ni factura. Se ofrece unicamente cuando la venta NO se puede editar
		 * entera (si se puede, el cliente se cambia por "Actualizar venta" como siempre), el usuario
		 * puede actualizar ventas y la venta cumple la regla de datos (sin factura, de contado,
		 * no cerrada ni consolidada). El servidor revalida todo y es la autoridad.
		 *
		 * Metodo APARTE y sin tocar los dos de arriba: se_puede_actualizar_venta() tambien decide el
		 * boton "Cerrar" (ver el comentario de se_puede_editar_venta()).
		 *
		 * @param {Object} sale
		 * @returns {boolean}
		 */
		se_puede_cambiar_cliente(sale = null) {

			if (!this.hasPermissionTo('sale.update')) {

				return false
			}

			if (this.se_puede_editar_venta(sale)) {

				return false
			}

			return se_puede_cambiar_cliente_de_venta(sale)
		},
	}
}
