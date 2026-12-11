import mercado_pago_qr from '@/mixins/mercado_pago_qr'
import vender_set_total from '@/mixins/vender_set_total'
import set_afip_tipo_comprobante from '@/mixins/vender/set_afip_tipo_comprobante'
import { decidir_punto_del_qr, ids_de_puntos_permitidos, MENSAJES_PUNTO_DEL_QR } from '@/utils/punto_de_venta_del_qr'

/**
 * Lo que comparten el botón "Cobrar con QR" (components/vender/components/CobrarConQr.vue) y el
 * modal "Esperando el pago" (components/vender/modals/CobroQrMercadoPago.vue) sobre la venta en
 * curso (misión cobro-qr-mercado-pago, 26/10/2026):
 *
 * - La FOTO del cobro de la venta antes de que el QR ponga su método: método único, reparto en
 *   varios métodos, cuotas, caja y punto de venta (con su origen y tipo de comprobante). Si el cobro no se llega a crear, el cajero lo cancela, lo cierra
 *   sin pago o quita el cobro QR de la venta, la venta vuelve a como estaba. Sin esto, cancelar un
 *   QR dejaba la venta con el método de Mercado Pago puesto y el reparto que había armado perdido.
 * - Poner un método de pago como método único (lo que hace el QR).
 * - Poner el punto de venta de ARCA propio del QR.
 * - Refrescar la lista de pagos QR sin venta (`GET /api/mercado-pago/qr/cobros?pagados_sin_venta=1`).
 *
 * La foto vive en el store (`vender.mercado_pago_qr_foto_del_pago`) porque la saca el botón y la
 * puede restaurar el modal; limpiar_vender() la borra.
 */
export default {
	/*
		set_afip_tipo_comprobante declara `afip_information_id` de sólo lectura. Los dos componentes que
		usan este mixin lo listan ANTES de vender_presupuestos, que trae mixins/vender.js con la versión con
		setter, y esa es la que queda.
	*/
	mixins: [mercado_pago_qr, vender_set_total, set_afip_tipo_comprobante],
	methods: {
		/**
		 * Saca la foto del cobro de la venta, si todavía no hay una. Si ya hay, se conserva la primera:
		 * es la de antes de que cualquier QR tocara la venta (volver a generar o usar otro pago QR no
		 * tiene que pisarla con el método del QR).
		 *
		 * @returns {void}
		 */
		qr_sacar_foto_del_pago() {
			if (this.$store.state.vender.mercado_pago_qr_foto_del_pago) {
				return
			}

			let vender = this.$store.state.vender

			/*
				Copia profunda: el reparto y las líneas del modal de métodos de pago son objetos que se
				siguen editando en el store, y una referencia los traería ya cambiados.
			*/
			let copiar = valor => {
				return JSON.parse(JSON.stringify(typeof valor == 'undefined' ? null : valor))
			}

			this.$store.commit('vender/set_mercado_pago_qr_foto_del_pago', {
				current_acount_payment_method_id: vender.current_acount_payment_method_id,
				selected_payment_methods: copiar(vender.selected_payment_methods || []),
				modal_payment_methods: copiar(vender.modal_payment_methods || []),
				reparto_payment_methods: copiar(vender.current_acount_payment_methods ? vender.current_acount_payment_methods.payment_methods : []),
				cuota_id: vender.cuota_id,
				monto_credito: vender.monto_credito,
				cantidad_cuotas: vender.cantidad_cuotas,
				cuota_descuento: vender.cuota_descuento,
				cuota_recargo: vender.cuota_recargo,
				cuota_monto_descuento: vender.cuota_monto_descuento,
				cuota_monto_recargo: vender.cuota_monto_recargo,
				caja_id: vender.caja_id,
				afip_information_id: vender.afip_information_id,
				afip_information_origen: vender.afip_information_origen,
				afip_tipo_comprobante_id: vender.afip_tipo_comprobante_id,
			})
		},

		/**
		 * Vuelve la venta al cobro de la foto y recalcula el total. Sin foto, no hace nada.
		 *
		 * 🔴 La caja se repone un tick DESPUÉS del método: al cambiar el método, Caja.vue aplica la caja
		 * por defecto en su watcher, que corre en ese tick, y pisaría la caja de la foto.
		 *
		 * @returns {Boolean} true si había foto y se restauró.
		 */
		qr_restaurar_foto_del_pago() {
			let foto = this.$store.state.vender.mercado_pago_qr_foto_del_pago
			if (!foto) {
				return false
			}

			this.$store.commit('vender/setCurrentAcountPaymentMethodId', foto.current_acount_payment_method_id)
			this.$store.commit('vender/setSelectedPaymentMethods', foto.selected_payment_methods || [])
			this.$store.commit('vender/current_acount_payment_methods/set_payment_methods', foto.reparto_payment_methods || [])
			this.$store.commit('vender/set_modal_payment_methods', foto.modal_payment_methods || [])

			this.$store.commit('vender/set_cuota_id', foto.cuota_id)
			this.$store.commit('vender/set_monto_credito', foto.monto_credito)
			this.$store.commit('vender/set_cantidad_cuotas', foto.cantidad_cuotas)
			this.$store.commit('vender/set_cuota_descuento', foto.cuota_descuento)
			this.$store.commit('vender/set_cuota_recargo', foto.cuota_recargo)
			this.$store.commit('vender/set_cuota_monto_descuento', foto.cuota_monto_descuento)
			this.$store.commit('vender/set_cuota_monto_recargo', foto.cuota_monto_recargo)

			this.$store.commit('vender/set_mercado_pago_qr_foto_del_pago', null)

			/* Antes del total: el punto de venta cambia los precios en blanco */
			if (typeof foto.afip_information_id != 'undefined') {
				this.$store.commit('vender/setAfipInformationId', foto.afip_information_id)
				this.$store.commit('vender/set_afip_information_origen', foto.afip_information_origen)
				this.$store.commit('vender/set_afip_tipo_comprobante_id', foto.afip_tipo_comprobante_id)
			}

			this.setTotal()

			this.$nextTick(() => {
				this.$store.commit('vender/set_caja_id', foto.caja_id)
			})

			return true
		},

		/**
		 * Deja la venta con un método de pago como método único: vacía el reparto en varios métodos y
		 * las cuotas igual que PaymentMethod.vue::set_payment_methods_null(), y recalcula el total (el
		 * método puede tener descuento o recargo). Antes saca la foto, si no la había.
		 *
		 * @param {Number} current_acount_payment_method_id Método a poner.
		 * @returns {Boolean} true si el método cambió (hay que aplicar su caja por defecto).
		 */
		qr_poner_metodo_unico(current_acount_payment_method_id) {
			this.qr_sacar_foto_del_pago()

			let cambio = Number(this.$store.state.vender.current_acount_payment_method_id) != Number(current_acount_payment_method_id)

			this.$store.commit('vender/setCurrentAcountPaymentMethodId', current_acount_payment_method_id)

			this.$store.commit('vender/setSelectedPaymentMethods', [])
			this.$store.commit('vender/current_acount_payment_methods/set_payment_methods', [])
			/* El reparto quedó sin efecto, así que sus montos de descuento/recargo también */
			this.$store.commit('vender/set_modal_payment_methods', [])

			/* Las cuotas son del método anterior (mismas mutaciones que limpiar_cuotas() de PaymentMethod.vue) */
			this.$store.commit('vender/set_cuota_id', 0)
			this.$store.commit('vender/set_monto_credito', 0)
			this.$store.commit('vender/set_cantidad_cuotas', 0)
			this.$store.commit('vender/set_cuota_descuento', null)
			this.$store.commit('vender/set_cuota_recargo', null)
			this.$store.commit('vender/set_cuota_monto_descuento', null)
			this.$store.commit('vender/set_cuota_monto_recargo', null)

			this.setTotal()

			return cambio
		},

		/**
		 * Pone en la venta el punto de venta de ARCA del QR, si corresponde (el elegido a mano manda).
		 * Queda con origen 'qr' para que la elección automática por método de pago no lo toque.
		 *
		 * @param {Number|null} afip_information_id_del_qr Punto del QR (null = no tiene).
		 * @returns {{aplicar: Boolean, afip_information_id: Number, motivo: String}} La decisión.
		 */
		qr_aplicar_punto_del_qr(afip_information_id_del_qr) {
			let state = this.$store.state
			let getters = this.$store.getters

			let decision = decidir_punto_del_qr({
				afip_information_id_del_qr: afip_information_id_del_qr,
				origen_actual: state.vender.afip_information_origen,
				afip_informations: state.afip_information.models,
				ids_permitidos: ids_de_puntos_permitidos(state.afip_information.models, state.vender.address_id, state.address.models, !!this.hasExtencion('multiempresa')),
				bloqueado: !!(getters['vender/previus_sales/editando_venta_previa'] || getters['vender/en_modo_presupuesto']),
			})

			if (decision.aplicar) {
				this.$store.commit('vender/setAfipInformationId', decision.afip_information_id)
				this.$store.commit('vender/set_afip_information_origen', 'qr')
				this.setTotal()
				this.set_afip_tipo_comprobante()
			} else if (decision.motivo == 'fuera_de_la_sucursal') {
				this.$toast.info(MENSAJES_PUNTO_DEL_QR.fuera_de_la_sucursal, { duration: 8000 })
			}

			return decision
		},

		/**
		 * Vuelve a pedir los pagos QR sin venta y los deja en el store. Cualquier error (404 de una
		 * API vieja, red) deja la lista vacía sin avisar nada: el aviso simplemente no aparece.
		 *
		 * @returns {void}
		 */
		qr_refrescar_pagados_sin_venta() {
			let self = this
			this.qr_pedir_pagados_sin_venta()
			.then(res => {
				let cobros = res && res.data && Array.isArray(res.data.cobros) ? res.data.cobros : []
				self.$store.commit('vender/set_mercado_pago_qr_pagados_sin_venta', cobros)
			})
			.catch(err => {
				console.log('Pagos QR sin venta no disponibles', err)
				self.$store.commit('vender/set_mercado_pago_qr_pagados_sin_venta', [])
			})
		},
	},
}
