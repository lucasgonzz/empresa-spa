import { receptor_del_comprobante } from '@/utils/billing_third_party'

export default {
	methods: {
		/**
		 * Imprime el bloque del receptor. Si la factura se emitió a un tercero (el ticket guarda una
		 * foto del receptor), imprime al tercero y no al cliente de la venta; si no, al cliente como
		 * siempre.
		 */
		info_cliente() {
			/*
				Foto del receptor del primer comprobante (el que imprime el Ticket 2.0). Es null sin
				tercero o en tickets viejos: ahi se imprime al cliente como hasta ahora.
			*/
			let tickets = this.sale_to_print && this.sale_to_print.afip_tickets
			let receptor = receptor_del_comprobante(tickets && tickets.length ? tickets[0] : null)

			if (receptor) {

				this.letra_grande()

				this.content.push("Cliente: "+receptor.name+'\n')

				if (receptor.address) {
					this.content.push("Direccion: "+receptor.address+'\n')
				}

				this.letra_normal()
				this.linea()

				return
			}

			if (this.sale_to_print.client) {

            	this.letra_grande()

				this.content.push("Cliente: "+this.sale_to_print.client.name+'\n')

				if (this.sale_to_print.client.address) {
					this.content.push("Direccion: "+this.sale_to_print.client.address+'\n')
				}

            	this.letra_normal()
				this.linea()
			}
		},
	},
}