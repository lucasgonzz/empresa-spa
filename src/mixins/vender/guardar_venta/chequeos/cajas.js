import { rechaza_por_sucursal } from '@/utils/sucursales_de_caja'

export default {
	computed: {
		cajas() {
			return this.$store.state.caja.models 
		},
		selected_payment_methods() {
			return this.$store.state.vender.selected_payment_methods
		},
	},
	methods: {
		check_cajas() {
			console.log('check_cajas asdasd')

			if (
				this.$store.state.vender.client
				&& !this.$store.state.vender.omitir_en_cuenta_corriente
			) {
				return true
			}

			if (this.cajas.length) {

				if (!this.cajas_abiertas.length) {
					this.avisar_que_no_hay_cajas_abiertas()
					return false 
				}

				if (
					!this.$store.state.vender.caja_id
					&& this.selected_payment_methods.length == 0
					&& (
						!this.$store.state.vender.client
						|| this.$store.state.vender.omitir_en_cuenta_corriente
					)
				) {

					this.avisar_que_falta_la_caja()
					return false 
				}

				if (
					!this.$store.state.vender.caja_id
					&& this.selected_payment_methods.length > 0
				) {

					console.log(this.selected_payment_methods)


					let ok = true

					this.selected_payment_methods.forEach(pay => {
						if (!pay.caja_id) {

							let payment_method = this.$store.state.current_acount_payment_method.models.find(p => p.id == pay.current_acount_payment_method_id)
							
							this.$toast.error('Indique una CAJA para el metodo de pago '+payment_method.name)
							ok = false
						}
					})


					return ok && this.check_cajas_en_la_sucursal()
				}

				

				let caja_seleccionada = this.cajas_abiertas.find(caja => caja.id == this.$store.state.vender.caja_id)
				console.log('caja_seleccionada:')
				console.log(caja_seleccionada)
				
				if (typeof caja_seleccionada == 'undefined') {

					this.avisar_que_falta_la_caja()
					return false 
				}

				// Caja elegida y abierta: que además sirva en la sucursal de la venta (misión t193).
				return this.check_cajas_en_la_sucursal()
			}
			return true 
		},
		/**
		 * Misión t193: una caja con sucursales adicionales sólo se puede usar en su sucursal propia y en esas
		 * adicionales. Revisa la caja única de la venta y la de cada fila del reparto contra la sucursal de la venta;
		 * si alguna queda fuera de alcance avisa y frena. Una caja sin adicionales no se valida (igual que siempre).
		 * El servidor es la garantía: esto evita el viaje y da el mensaje antes.
		 *
		 * @returns {boolean} true si todas las cajas sirven en la sucursal de la venta.
		 */
		check_cajas_en_la_sucursal() {
			// Sucursal de la venta (0/null si todavía no se eligió: no hay nada que validar).
			let address_id = this.$store.state.vender.address_id
			if (!address_id) {
				return true
			}

			// Ids de las cajas usadas: la única de la venta y las de cada fila del reparto.
			let caja_ids = []
			if (this.$store.state.vender.caja_id) {
				caja_ids.push(this.$store.state.vender.caja_id)
			}
			this.selected_payment_methods.forEach(pay => {
				if (pay.caja_id) {
					caja_ids.push(pay.caja_id)
				}
			})

			let ok = true
			caja_ids.forEach(caja_id => {
				let caja = this.cajas.find(c => c.id == caja_id)
				if (ok && rechaza_por_sucursal(caja, address_id)) {
					let address = this.$store.state.address.models.find(a => a.id == address_id)
					let calle = address ? address.street : 'N° ' + address_id
					this.$toast.error('La caja «' + caja.name + '» no se usa en la sucursal «' + calle + '». Elegí otra caja.')
					ok = false
				}
			})
			return ok
		},
		/*
			Misión prueba-primera-venta (12/11/2026): en el ensayo de la prueba gratuita «Guardar venta»
			frenó tres veces seguidas, de a un requisito por vez (cajas cerradas, caja sin elegir,
			sucursal sin elegir). Los dos avisos de abajo dicen TODO lo que falta de una: si además de la
			caja falta la sucursal (la misma condición de check_sucursal, que sigue corriendo después y
			frena sola si la caja estaba bien), lo dicen en el mismo aviso.
		*/
		/**
		 * No hay ninguna caja abierta: dice dónde se abre y, si el usuario puede entrar a Tesorería,
		 * tocar el aviso lo lleva ahí. La venta en curso queda en el store: al volver sigue como estaba.
		 *
		 * @returns {void}
		 */
		avisar_que_no_hay_cajas_abiertas() {
			this.avisar_con_camino_a_tesoreria('No hay ninguna CAJA abierta. Abrí una en Tesorería: en la fila de la caja, botón «Abrir».')
		},
		/**
		 * Hay cajas abiertas pero la venta no tiene una elegida, o tiene una cerrada.
		 *
		 * Con una cerrada es casi siempre la caja por defecto del método de pago (Vender la pone aunque
		 * esté cerrada y no la cambia por otra: ver Caja.vue::usar_la_unica_caja_disponible), así que se
		 * la nombra y se dice dónde abrirla, en vez de pedir "una CAJA" con el select ya lleno.
		 *
		 * @returns {void}
		 */
		avisar_que_falta_la_caja() {
			let caja_id = this.$store.state.vender.caja_id
			let puesta = caja_id ? this.cajas.find(caja => caja.id == caja_id) : null

			if (puesta && !puesta.abierta) {
				this.avisar_con_camino_a_tesoreria('La caja «' + puesta.name + '» de esta venta está cerrada. Abrila en Tesorería: en la fila de la caja, botón «Abrir». O elegí otra caja.')
				return
			}

			if (this.falta_sucursal_de_la_venta()) {
				this.$toast.error('Indicá la CAJA y la SUCURSAL de esta venta')
				return
			}

			this.$toast.error('Indique una CAJA para esta venta')
		},
		/**
		 * Aviso de caja con el camino a Tesorería: si el usuario puede entrar, tocarlo lo lleva ahí (la
		 * venta en curso queda en el store y al volver sigue como estaba). Si además falta la sucursal,
		 * lo dice en el mismo aviso.
		 *
		 * @param {string} mensaje
		 * @returns {void}
		 */
		avisar_con_camino_a_tesoreria(mensaje) {
			let puede_ir = this.can('caja.index')

			if (puede_ir) {
				mensaje += ' Tocá este aviso para ir.'
			}

			if (this.falta_sucursal_de_la_venta()) {
				mensaje += ' Además, indicá la SUCURSAL de la venta.'
			}

			let opciones = { duration: 10000 }

			if (puede_ir) {
				opciones.onClick = () => {
					if (this.$route.name != 'caja') {
						this.$router.push({ name: 'caja' })
					}
				}
			}

			this.$toast.error(mensaje, opciones)
		},
	}
}