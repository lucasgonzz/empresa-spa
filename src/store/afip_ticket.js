import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

import moment from 'moment'
import generals from '@/common-vue/mixins/generals'
export default {
	namespaced: true,
	state: {
		problemas_al_facturar: [],
		afip_tickets_for_make: [],
		/*
			Ventas que se guardaron sin conexion CON punto de venta y que al volver la conexion se
			persistieron en el servidor sin factura. Cada elemento es
			{ sale, afip: {...}, fecha_original } -- el contrato que devuelve sync_pending_sales().

			Vive en el store y no en un evento porque el que produce la lista (el mixin offline,
			mezclado en App.vue) y el que la consume (el modal, un chunk async) no arrancan al mismo
			tiempo: el modal puede terminar de bajar despues de que la sincronizacion ya termino, y
			un evento emitido antes de que exista el que escucha no lo escucha nadie.
		*/
		ventas_offline_para_facturar: [],
		forma_de_pago: '',
		permiso_existente: '',
		incoterms: 'FOB',
		afip_information_id: 0,
		/*
			true SOLO cuando el punto de venta puesto no lo eligio el usuario sino el sistema:
			BtnFacturar.vue lo prende cuando lo saca de la sucursal de la venta (el punto de
			venta cuya address_id es la de la venta). Mientras esta en true, el select del modal
			de confirmacion queda bloqueado, porque esa asignacion no se cambia a mano.

			Es una bandera aparte y no se deduce de afip_information_id: con un punto de venta
			elegido a mano el id tambien es distinto de cero, y bloquear por eso era justo el
			defecto (el select se trababa en el acto al elegir uno). Se apaga junto con el id en
			limpiar_datos_de_facturacion() del mixin sale/afip_ticket.
		*/
		punto_de_venta_por_sucursal: false,
		afip_tipo_comprobante_id: 0,
		monto_a_facturar: '',
		/*
			Reparto del importe personalizado por alicuota. Cada fila es
			{ key: '21', importe: 12100 }, donde `key` es la CLAVE INTERNA de AFIP y no el
			porcentaje: '10' es 10,5 % y '2' es 2,5 %. Y `importe` es el total de esa alicuota
			CON IVA incluido, no la base imponible.

			Vacio significa "no repartir": el backend liquida todo al 21 %, que es lo que hace hoy.
		*/
		importe_personalizado_ivas: [],
    	afip_fecha_emision: moment().format('YYYY-MM-DD'),
		/*
			Tercero elegido en "Facturar a terceros" (BillingThirdParty serializado) o null si se
			factura al cliente de la venta. Vive en el store porque el que arma el body del POST es
			el mixin y el que lo elige es ConfirmAfipTickets; se limpia en
			limpiar_datos_de_facturacion() para que no pase a la venta de otro cliente.
		*/
		billing_third_party: null,
		loading: false,
		props_to_show: [],

		modal_afip_errors_abierto: false,

		model: null,
	},
	mutations: {
		set_modal_afip_errors_abierto(state, value) {
			state.modal_afip_errors_abierto = value
		},
		set_model(state, value) {
			state.model = value
		},
		set_incoterms(state, value) {
			state.incoterms = value
		},
		set_forma_de_pago(state, value) {
			state.forma_de_pago = value
		},
		set_permiso_existente(state, value) {
			state.permiso_existente = value
		},
		set_props_to_show(state, value) {
			state.props_to_show = value
		},
		set_afip_tickets_for_make(state, value) {
			state.afip_tickets_for_make = value
		},
		add_afip_tickets_for_make(state, value) {
			state.afip_tickets_for_make.push(value)
		},
		set_ventas_offline_para_facturar(state, value) {
			state.ventas_offline_para_facturar = value
		},
		setLoading(state, value) {
			state.loading = value
		},
		setFilters(state, value) {
			state.filters = value
		},
		addFilter(state, filter_to_add) {
			let index = state.filters.findIndex(filter => {
				return filter.key == filter_to_add.key
			})

			if (index == -1) {
				state.filters.unshift(filter_to_add)
			} else {
				state.filters.splice(index, 1, filter_to_add)
			}
		},
		setFiltered(state, value) {
			state.filtered = value
		},
		set_problemas_al_facturar(state, value) {
			state.problemas_al_facturar = value
		},
		set_afip_information_id(state, value) {
			state.afip_information_id = value
		},
		set_punto_de_venta_por_sucursal(state, value) {
			state.punto_de_venta_por_sucursal = value
		},
		set_afip_tipo_comprobante_id(state, value) {
			state.afip_tipo_comprobante_id = value
		},
		set_monto_a_facturar(state, value) {
			state.monto_a_facturar = value
		},
		set_importe_personalizado_ivas(state, value) {
			state.importe_personalizado_ivas = value
		},
		/**
		 * Setea el tercero elegido para facturar (o null para facturar al cliente).
		 *
		 * @param {Object} state
		 * @param {Object|null} value BillingThirdParty serializado.
		 */
		set_billing_third_party(state, value) {
			state.billing_third_party = value
		},
    
	},
	actions: {
		get_problemas_al_facturar({commit, state, dispatch}) {
			commit('setLoading', true)
			let url = '/api/afip-ticket/problemas-al-facturar'
			return axios.get(url)
			.then(res => {
				
				commit('setLoading', false)
				commit('set_problemas_al_facturar', res.data.models)
			})
			.catch(err => {
				commit('setLoading', false)
				console.log(err)
			})
		},
	},
}
