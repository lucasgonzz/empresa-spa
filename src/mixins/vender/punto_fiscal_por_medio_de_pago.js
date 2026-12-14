import { filas_de_pago_de_vender, fila_lleva_plata, resolver_punto_fiscal, MENSAJES_PUNTO_FISCAL } from '@/utils/punto_fiscal_por_medio_de_pago'
import { firma_del_reparto } from '@/utils/punto_fiscal_por_sucursal'

/**
 * Mixin de SelectAfipInformation.vue: elige solo el punto de venta fiscal según el medio de pago
 * (opción por negocio auto_afip_information_by_payment_method, apagada por defecto).
 *
 * Lee de this: owner, disabled, hasExtencion, afip_informations, afip_information_filtered, change()
 * y el store (vender, current_acount_payment_method). Manda el cajero: si cambió el select a mano
 * (afip_information_origen = 'manual') no se vuelve a tocar en esa venta; tampoco si lo puso el QR de
 * Mercado Pago con el que se cobra ('qr').
 */
export default {
	computed: {
		/**
		 * Indica si el dueño prendió la opción (0, false o ausente = apagada).
		 *
		 * @returns {boolean}
		 */
		punto_fiscal_activo() {
			return !!(this.owner && Number(this.owner.auto_afip_information_by_payment_method))
		},

		/**
		 * Resolución del punto fiscal para el pago actual de Vender.
		 *
		 * @returns {object} {estado, afip_information_id}; estado puede ser precios_en_blanco_con_reparto.
		 */
		resolucion_punto_fiscal() {
			let vender = this.$store.state.vender
			// Filas de pago de la venta en curso (vacías si es cuenta corriente).
			let filas = filas_de_pago_de_vender({
				current_acount_payment_method_id: vender.current_acount_payment_method_id,
				selected_payment_methods: vender.selected_payment_methods,
				client: vender.client,
				omitir_en_cuenta_corriente: vender.omitir_en_cuenta_corriente,
				cuenta_corriente_elegida: this.$store.getters['vender/cuenta_corriente_elegida'],
			})
			// Con precios en blanco, elegir el punto cambia los precios: con reparto no se toca nada.
			if (this.hasExtencion('articulos_precios_en_blanco') && filas.filter(fila_lleva_plata).length >= 2) {
				return { estado: 'precios_en_blanco_con_reparto', afip_information_id: null }
			}
			// Ids que ofrece el select según sucursal y unidad de negocio.
			let ids_permitidos = []
			this.afip_information_filtered.forEach(punto => {
				ids_permitidos.push(punto.id)
			})
			// Modalidad por sucursal (branch_afip_information_ids): la sucursal de la venta, el medio que eligió el cajero
			// y si confirmó el reparto con «Listo». Los medios precargados o restaurados no cuentan como gesto.
			let reparto = vender.selected_payment_methods || []
			let contexto = {
				address_id: vender.address_id,
				medio_expreso_id: vender.medio_de_pago_expreso_id,
				reparto_confirmado: reparto.length > 0 && vender.reparto_confirmado_firma !== '' && vender.reparto_confirmado_firma === firma_del_reparto(reparto),
			}
			return resolver_punto_fiscal(filas, this.$store.state.current_acount_payment_method.models, this.afip_informations, ids_permitidos, contexto)
		},

		/**
		 * Texto del aviso debajo del select. Vacío salvo con la opción prendida, select habilitado,
		 * origen distinto de manual y punto sin elegir (precios en blanco con reparto avisa con cualquier punto).
		 *
		 * @returns {string}
		 */
		aviso_punto_fiscal() {
			let vender = this.$store.state.vender
			if (!this.punto_fiscal_activo || this.disabled || vender.afip_information_origen == 'manual' || vender.afip_information_origen == 'qr') {
				return ''
			}
			let estado = this.resolucion_punto_fiscal.estado
			// Precios en blanco con reparto: la automática no toca nada y el punto que dejó puede no cubrir a todos los
			// medios, así que se avisa con cualquier punto mientras no haya elegido el cajero.
			if (estado === 'precios_en_blanco_con_reparto') {
				return MENSAJES_PUNTO_FISCAL[estado] || ''
			}
			// Los demás estados avisan sólo con el select sin punto.
			if (Number(vender.afip_information_id) != 0) {
				return ''
			}
			return MENSAJES_PUNTO_FISCAL[estado] || ''
		},

		/**
		 * Clave que cambia cuando cambia algo que influye en la selección (la observa el watcher).
		 *
		 * @returns {string}
		 */
		clave_punto_fiscal() {
			let vender = this.$store.state.vender
			let resolucion = this.resolucion_punto_fiscal
			return [
				this.punto_fiscal_activo ? 1 : 0,
				this.disabled ? 1 : 0,
				resolucion.estado,
				resolucion.afip_information_id,
				vender.afip_information_id,
				vender.afip_information_origen,
			].join('|')
		},
	},
	watch: {
		clave_punto_fiscal: {
			immediate: true,
			handler() {
				this.aplicar_punto_fiscal_por_medio_de_pago()
			},
		},
	},
	methods: {
		/**
		 * Aplica la selección automática del punto de venta. Idempotente: no hace nada con la opción
		 * apagada, select deshabilitado, origen manual o 'qr', o precios en blanco con reparto.
		 */
		aplicar_punto_fiscal_por_medio_de_pago() {
			let vender = this.$store.state.vender
			if (!this.punto_fiscal_activo || this.disabled || vender.afip_information_origen == 'manual' || vender.afip_information_origen == 'qr') {
				return
			}
			let resolucion = this.resolucion_punto_fiscal
			if (resolucion.estado === 'precios_en_blanco_con_reparto') {
				return
			}
			if (resolucion.estado === 'unico') {
				// Sólo si el punto elegido es otro: así la segunda llamada no hace nada.
				if (Number(vender.afip_information_id) !== Number(resolucion.afip_information_id)) {
					this.$store.commit('vender/setAfipInformationId', resolucion.afip_information_id)
					this.$store.commit('vender/set_afip_information_origen', 'auto')
					this.change()
				}
				return
			}
			// Otro estado (incluido 'sin_confirmar': falta el gesto del cajero o el «Listo» del modal): si el punto
			// lo había puesto la automática, vuelve a «sin factura».
			if (vender.afip_information_origen == 'auto') {
				this.$store.commit('vender/setAfipInformationId', 0)
				this.$store.commit('vender/set_afip_information_origen', '')
				this.change()
			}
		},
	},
}
