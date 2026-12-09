<template>

	<div

	v-if="force_show || (panel_enabled ? !!target_client : !!(target_client && target_client.phone))"

	@mouseenter="on_mouse_enter"

	@mouseleave="on_mouse_leave"

	@focusin="on_focus_in"

	@focusout="on_focus_out"

	@keydown.esc="on_escape"
	@keydown.tab="on_button_tab">

		<b-button
		ref="boton"
		size="sm"
		class="m-l-10"
		variant="success"
		aria-label="Enviar comprobante por WhatsApp"
		title="Enviar comprobante por WhatsApp"
		:disabled="disabled"
		:aria-expanded="panel_enabled ? String(panel_open) : null"
		:aria-haspopup="panel_enabled ? 'dialog' : null"
		@click="on_button_click">
			<i class="bi bi-whatsapp"></i>
		</b-button>

		<!--
			Panel de números (misión whatsapp-numeros-del-cliente). `position: fixed` no escapa de un `mask-image`
			de un ancestro (la celda `.cont-tr.cell-nowrap` de Ventas lo recorta), así que `v-whatsapp-portal`
			lo monta en el `.modal-content` más cercano (el foco del b-modal no se lo roba) o, fuera de un
			modal, en <body>. Como ya no es descendiente del botón, el mouse y el foco del panel se escuchan
			en el panel mismo.
		-->
		<div
		v-if="panel_open"
		v-whatsapp-portal
		ref="panel_box"
		:class="['whatsapp-panel-box', 'whatsapp-panel-box--' + panel_position.lado]"
		:style="{ top: panel_position.top + 'px', left: panel_position.left + 'px' }"
		@click.stop
		@mousedown.stop
		@mouseenter="on_mouse_enter"
		@mouseleave="on_mouse_leave"
		@keydown.esc="on_escape"
		@focusin="panel_has_focus = true"
		@focusout="on_panel_focus_out">
			<whatsapp-numbers-panel
			ref="panel"
			:numbers_list="numbers_list"
			:initial_phone="panel_initial_phone"
			:is_loading="is_loading_numbers"
			:is_sending="is_sending"
			@send="send_to_typed_number"
			@pick="send_to_listed_number"
			@close="close_panel(true)"></whatsapp-numbers-panel>

		</div>

	</div>

</template>

<script>

import { is_vender_print_profile_a4 } from '@/constants/vender_print_shortcut_options'

import hay_hover from '@/utils/hay_hover'

import { envio_del_movimiento, mensaje_del_envio, solo_digitos, subir_numero, posicion_del_panel } from '@/utils/whatsapp_numeros_del_cliente'

import WhatsappNumbersPanel from '@/common-vue/sale-print-buttons/WhatsappNumbersPanel'

/* Opciones de los pedidos del panel: un 404 de una API vieja o un corte de red no son errores globales
 * que el usuario tenga que ver, y si cambia de pantalla el pedido se termina igual. */
const API_OPTIONS = {

	timeout: 8000,

	skip_global_error_event: true,

	skip_global_validation_toast: true,

	skip_navigation_cancel: true,

}

/* Medidas del panel (px): ancho máximo y alto estimado hasta medirlo; demora de apertura y de cierre del hover. */
const PANEL_WIDTH = 280

const PANEL_HEIGHT_GUESS = 240

/* No se pudo conseguir el token del PDF del comprobante (sólo importa en el panel). */
function TokenError() {

	this.token_failed = true

}

const TOKEN_ERROR_MESSAGE = 'No se pudo generar el enlace del comprobante. Probá de nuevo.'

const OPEN_DELAY_MS = 150

const CLOSE_DELAY_MS = 300

export default {

	components: {

		WhatsappNumbersPanel,

	},

	directives: {

		/* Mueve el panel fuera de los ancestros que lo recortan: al .modal-content más cercano o a <body>.
		 * Al destruirse (o cerrarse) el panel se retira el nodo, esté donde esté. */
		'whatsapp-portal': {

			inserted(el, binding, vnode) {
				const root = vnode.context && vnode.context.$el
				const modal = root && typeof root.closest === 'function' ? root.closest('.modal-content') : null
				;(modal || document.body).appendChild(el)
			},

			unbind(el) {
				if (el.parentNode) {
					el.parentNode.removeChild(el)
				}
			},

		},

	},

	props: {

		/* Venta del comprobante. Puede ser null cuando viene `current_acount` (movimiento sin venta). */
		sale: Object,

		from_budget: {

			type: Boolean,

			default: false

		},

		/**

		 * Modelo de perfiles PDF (mismo criterio que sale-print-buttons).

		 */

		model_name: {

			type: String,

			default: 'sale',

		},

		/**

		 * Override del telefono a usar. Si no se pasa (null), se usa sale.client.phone

		 * como siempre. Lo usa Vender para permitir un numero editado a mano.

		 *

		 * NO renombrar a `phone`: `common-vue/mixins/dates.js` es un mixin GLOBAL

		 * (main.js -> Vue.mixin(app) -> app.js -> mixins: [dates]) y declaraba un metodo

		 * `phone()`. En Vue 2, initState corre initProps() y despues initMethods(), y

		 * initMethods hace vm[key] = bind(methods[key], vm): el metodo pisa la prop y

		 * this.phone pasa a valer la funcion bindeada, que concatenada da

		 * "function () { [native code] }". Eso es lo que se colaba en el link de WhatsApp

		 * hasta el 7/8/2026. Vue solo avisa con un warning de desarrollo en consola.

		 */

		phone_override: {

			type: String,

			default: null,

		},

		/**

		 * Si es true, el componente se muestra SIEMPRE (ignora el chequeo historico de

		 * sale.client && sale.client.phone). Default false: mantiene el comportamiento

		 * historico en los demas usos (ClientBtn.vue, SaleInfo.vue, sale-print-buttons

		 * interno, etc.)

		 */

		force_show: {

			type: Boolean,

			default: false,

		},

		/**

		 * Deshabilita el boton de envio (lo usa Vender mientras el input de telefono

		 * esta vacio).

		 */

		disabled: {

			type: Boolean,

			default: false,

		},

		/**
		 * Opt-in al panel de números (misión whatsapp-numeros-del-cliente): al pasar el mouse por el botón
		 * se despliega el input con el número y la lista de números usados. Default false: los demás
		 * consumidores (SaleInfo, Vender, modal de presupuesto) quedan como siempre. Tampoco se activa en
		 * Presupuestos (`from_budget`).
		 */

		with_numbers_panel: {
			type: Boolean,
			default: false,

		},

		/**
		 * Cliente al que se le manda, cuando la venta no lo trae (cuenta corriente: el movimiento no
		 * incluye `sale.client`). Default null: se usa `sale.client` como siempre.
		 */

		account_client: {
			type: Object,
			default: null,

		},

		/**
		 * Movimiento de cuenta corriente que no es una venta (nota de crédito, nota de débito, pago): se
		 * manda el PDF del propio movimiento. Default null: se manda el de la venta/presupuesto de siempre.
		 */

		current_acount: {
			type: Object,
			default: null,

		},

	},

	data() {

		return {

			/* Panel abierto y dónde se dibuja (`lado`: derecha, abajo o arriba del botón). */
			panel_open: false,
			panel_position: { top: 0, left: 0, lado: 'derecha' },

			/* Números extra del cliente (último uso primero) y si se están pidiendo a la API. */
			numbers_list: [],
			is_loading_numbers: false,

			/* Hay un guardado de número en curso: no se aceptan envíos duplicados. */
			is_sending: false,

			/* Último texto que no se pudo guardar: el input lo conserva al reabrir el panel. */
			pending_text: null,

			/* El mouse está sobre el botón o el panel / el foco está dentro del panel. */
			mouse_inside: false,
			panel_has_focus: false,

			/* Timers de apertura y cierre del hover. */
			open_timer: null,
			close_timer: null,

			/* Número de pedido de la lista (una respuesta vieja se descarta) y los números usados mientras
			 * esa lista se cargaba (se vuelven a aplicar sobre la que llegue del servidor). */
			list_request: 0,
			local_uses: [],

			/* Cambia con cada cliente: los callbacks de un envío de otro cliente no tocan el panel. */
			send_session: 0,

			/* Hay listeners de scroll/resize puestos en window. */
			listening_to_window: false,

		}

	},

	watch: {

		target_client_id() {
			this.close_panel()
			this.numbers_list = []
			this.local_uses = []
			this.pending_text = null
			this.is_loading_numbers = false
			this.list_request++
			this.is_sending = false
			this.send_session++

		},

	},

	beforeDestroy() {

		clearTimeout(this.open_timer)

		clearTimeout(this.close_timer)

		this.listen_to_window(false)

	},

	computed: {

		/**

		 * Telefono efectivo para el link de WhatsApp: el prop `phone_override` tiene

		 * prioridad; si no vino, cae al telefono del cliente de la venta, igual que el

		 * comportamiento historico.

		 *

		 * Se devuelve solo con digitos porque api.whatsapp.com no acepta espacios,

		 * guiones, parentesis ni el simbolo +. Es el mismo criterio que ya aplica el

		 * backend en WhatsappPhoneHelper::normalize() (empresa-api), para que los dos

		 * caminos de envio interpreten igual un mismo `clients.phone`.

		 */

		effective_phone() {

			const raw = this.phone_override || (this.target_client && this.target_client.phone) || ''

			return String(raw).replace(/\D/g, '')

		},

		/**
		 * Cliente destinatario: el de la venta o, si la venta no lo trae, el de la cuenta corriente.
		 *
		 * @returns {Object|null}
		 */

		target_client() {
			return (this.sale && this.sale.client) || this.account_client

		},

		/* Id del cliente: si la fila se reutiliza con otro cliente, el panel y la lista se reinician. */
		target_client_id() {
			return this.target_client ? this.target_client.id : null

		},

		/* El panel se usa sólo si el consumidor lo pidió y no es Presupuestos. */
		panel_enabled() {
			return this.with_numbers_panel && !this.from_budget

		},

		/* Texto inicial del input: el que falló la última vez o el teléfono del cliente. */
		panel_initial_phone() {
			if (this.pending_text !== null) {
				return this.pending_text
			}
			return String((this.target_client && this.target_client.phone) || '')

		},

	},

	methods: {

		/**

		 * Abre WhatsApp con el mensaje y el enlace al PDF del comprobante.

		 *

		 * El enlace lleva el token del link (?t=, misión pdf-de-venta-publico, 10/10/2026): desde

		 * esa versión de la API el PDF ya no es público, y el cliente que lo abre no tiene sesión.

		 * El token lo da GET api/pdf-link/{tipo}/{id} (ver pedir_token_del_link()).

		 *

		 * 🔴 POR QUÉ LA PESTAÑA SE ABRE ANTES DE TENER EL TOKEN. Chrome (y Safari) solo dejan abrir

		 * una ventana nueva DENTRO del click: un window.open() que corre después de esperar una

		 * respuesta de la API ya no cuenta como gesto del usuario y lo frena el bloqueador de

		 * popups. Pedir el token al montar el componente tampoco sirve: este botón se monta una vez

		 * por FILA en los listados (ClientBtn.vue), y eso sería un pedido —y un token emitido— por

		 * cada venta de la pantalla, aunque nadie la comparta. Así que se elige lo otro: la pestaña

		 * se abre vacía acá, sincrónica en el click, y recibe la URL de WhatsApp cuando llega el

		 * token (o cuando falla: ver abrir_link_de_whatsapp()).

		 */

		whatsapp() {

			/* Sin digitos no hay chat posible: mejor avisar que abrir una pestaña que no lleva a ningun lado */

			if (!this.effective_phone) {

				this.$toast.error('El telefono no tiene un numero valido para WhatsApp')

				return

			}

			/* La pestaña se abre y el link se arma en send_document() (un solo armado para ventas,
			 * presupuestos y comprobantes de cuenta corriente). */
			let phone = this.effective_phone
			this.send_document(function () {
				return Promise.resolve(phone)
			})

			/* Avisa al padre el telefono usado -- VenderActionsBar lo escucha para ofrecer actualizar el telefono del cliente */
			this.$emit('sent', this.effective_phone)

		},

		/**
		 * Qué se manda: tipo de link (`sale`, `budget`, `current_acount`), id del recurso, URL del PDF y el texto
		 * que antecede al link. null si no hay nada para mandar.
		 *
		 * Venta y presupuesto conservan el mensaje de siempre; un movimiento de cuenta corriente nombra el
		 * comprobante («te envío la nota de crédito N° 12»).
		 *
		 * @returns {Object|null}
		 */

		get_document() {

			/* Saludo generico si no hay cliente asignado (Vender permite enviar sin cliente) */

			const name = this.client_name()
			if (this.current_acount) {
				const shipping = envio_del_movimiento(this.current_acount, this.owner.api_url)
				if (shipping && shipping.tipo === 'current_acount') {
					return { type: 'current_acount', id: shipping.id, url: shipping.url, text: mensaje_del_envio(name, shipping.etiqueta, '') }
				}
			}
			if (!this.sale) {

				return null

			}

			const text = (name ? ('Hola ' + name + ', ') : 'Hola, ') + 'te acercamos el comprobante de tu compra N° ' + this.sale.num + ': '

			if (this.from_budget) {

				/* La ruta de empresa-api es budget/pdf/{id}/{with_prices}/{with_images}: los tres

				 * segmentos son obligatorios. Con dos, Laravel devuelve 404. El /1/0 es el mismo

				 * que arma el dropdown de impresion de ModalButtons.vue. Si el dueño tiene un diseño

				 * de presupuesto por defecto, el link lo lleva (build_budget_pdf_url). */

				return { type: 'budget', id: this.sale.id, url: this.build_budget_pdf_url(), text: text }

			}

			return { type: 'sale', id: this.sale.id, url: this.build_sale_pdf_url(), text: text }

		},

		/**
		 * Abre la pestaña de WhatsApp con el comprobante. La pestaña se abre YA, sincrónica en el gesto del
		 * usuario (ver el docblock de whatsapp()), y recibe el link cuando llegan el token y el teléfono.
		 * Sin opener, para que la página que se cargue ahí no pueda tocar esta pestaña del sistema.
		 *
		 * @param {Function} get_phone_promise Se llama una vez abierta la pestaña; devuelve una Promise con el
		 *        teléfono (sólo dígitos). Si rechaza, la pestaña se cierra y no se abre ningún chat.
		 * @param {Function} [on_error] Recibe el error si no se pudo armar el envío.
		 * @param {boolean} [require_token] Con el panel: si no hay token del PDF no se abre ningún link (el
		 *        destinatario no podría verlo), se cierra la pestaña y se avisa. Sin esto, el link histórico.
		 * @returns {Promise<boolean>} true si se abrió el chat. Nunca rechaza.
		 */

		send_document(get_phone_promise, on_error, require_token) {

			let self = this

			const document = this.get_document()

			if (!document) {

				this.$toast.error('No hay un comprobante para enviar')

				return Promise.resolve(false)

			}

			const tab = window.open('', '_blank')
			if (tab) {
				tab.opener = null
			}

			return Promise.all([this.pedir_token_del_link(document.type, document.id), get_phone_promise()])

			.then(function (results) {

				if (require_token && !results[0]) {
					throw new TokenError()
				}
				self.abrir_link_de_whatsapp(tab, document.text + self.agregar_token(document.url, results[0]), results[1])
				return true

			})

			.catch(function (error) {

				if (tab && !tab.closed) {
					tab.close()
				}
				if (on_error) {
					on_error(error)
				}
				return false
			})

		},

		/**

		 * Pide el token del link del PDF a la API. Nunca falla: resuelve con el token, o con null si

		 * no se pudo conseguir.

		 *

		 * null cubre la API vieja (un cliente con la SPA nueva y la API de antes de esta misión: el

		 * endpoint no existe y da 404), un corte de red, un timeout y un recurso que la API no

		 * reconoce. En todos esos casos se manda el link de siempre, sin token: compartir por

		 * WhatsApp no puede romperse por esto, y con la API vieja ese link sigue abriendo porque

		 * ahí la ruta es pública.

		 *

		 * skip_global_error_event / skip_global_validation_toast: un 404 de una API vieja no es un

		 * error que el usuario tenga que ver. skip_navigation_cancel: si el usuario cambia de

		 * pantalla apenas apretó, el pedido se termina igual y la pestaña recibe su link con token.

		 *

		 * @param {string} tipo 'sale', 'budget' o 'current_acount'.
		 * @param {number} id Id del recurso (la venta, el presupuesto o el movimiento).

		 * @returns {Promise<string|null>}

		 */

		pedir_token_del_link(tipo, id) {

			return this.$api.get('pdf-link/' + tipo + '/' + id, {

				timeout: 8000,

				skip_global_error_event: true,

				skip_global_validation_toast: true,

				skip_navigation_cancel: true,

			})

			.then(function (res) {

				return res && res.data && res.data.token ? res.data.token : null

			})

			.catch(function () {

				return null

			})

		},

		/**

		 * Suma t=<token> a la URL del PDF, con ? o & según si ya trae query (los ?pdf_column_profile_id=

		 * y &afip_ticket_id= de build_sale_pdf_url / build_budget_pdf_url). Sin token, la URL queda

		 * como estaba.

		 *

		 * @param {string} pdf_url

		 * @param {string|null} token

		 * @returns {string}

		 */

		agregar_token(pdf_url, token) {

			if (!token) {

				return pdf_url

			}

			const separador = pdf_url.indexOf('?') === -1 ? '?' : '&'

			return pdf_url + separador + 't=' + encodeURIComponent(token)

		},

		/**

		 * Lleva la pestaña que se abrió en el click a WhatsApp con el mensaje.

		 *

		 * encodeURIComponent NO es defensivo: el mensaje termina con la URL del PDF, que trae

		 * ?pdf_column_profile_id=..&afip_ticket_id=..&t=.. Sin codificar, ese & lo lee api.whatsapp.com

		 * como separador de SUS parametros y el texto compartido se corta ahi, dejando al cliente

		 * un link sin afip_ticket_id ni token. El telefono ya es solo digitos, asi que no necesita

		 * codificarse.

		 *

		 * Si la pestaña no existe (el navegador la bloqueó igual) o el usuario la cerró mientras se

		 * esperaba el token, se intenta abrir una nueva: es lo mismo que hacía este botón antes, y

		 * si el navegador la bloquea, avisa como siempre con su ícono de popup bloqueado.

		 *

		 * @param {Window|null} ventana La pestaña abierta en el click.

		 * @param {string} mensaje Texto completo, con el link del PDF al final.

		 * @param {string} [telefono] Teléfono (sólo dígitos); por defecto el efectivo del botón.
		 */

		abrir_link_de_whatsapp(ventana, mensaje, telefono) {

			const link = 'https://api.whatsapp.com/send?phone=' + (telefono || this.effective_phone) +

				'&text=' + encodeURIComponent(mensaje)

			if (ventana && !ventana.closed) {

				ventana.location.href = link

				return

			}

			window.open(link)

		},

		/**

		 * Arma la URL del PDF del presupuesto: la de siempre (/budget/pdf/{id}/1/0) y, si el dueño

		 * tiene un diseño de presupuesto marcado por defecto, con ?pdf_column_profile_id=<id>.

		 * Sin diseño en el store (API vieja, dueño sin el seeder) queda el link de siempre, que la

		 * API atiende con el PDF de antes. Los links ya enviados a clientes tampoco cambian.

		 *

		 * @returns {string}

		 */

		build_budget_pdf_url() {

			let pdf_url = this.owner.api_url + '/budget/pdf/' + this.sale.id + '/1/0'

			const profile_id = this.get_budget_default_pdf_profile_id()

			if (profile_id) {

				pdf_url += '?pdf_column_profile_id=' + profile_id

			}

			return pdf_url

		},

		/**

		 * Id del diseño de presupuesto marcado por defecto (is_default) del dueño, o null.

		 * Se filtra por model_name 'budget' a propósito y no con get_model_profiles(): este boton

		 * se monta con model_name 'sale' por defecto, y un diseño de venta jamás debe salir

		 * como PDF de un presupuesto.

		 *

		 * @returns {number|null}

		 */

		get_budget_default_pdf_profile_id() {

			const models = this.$store.state.pdf_column_profile.models || []

			const budget_profiles = models.filter(profile => profile.model_name === 'budget')

			const default_profile = budget_profiles.find(profile => this.normalize_boolean(profile.is_default))

			return default_profile ? default_profile.id : null

		},

		/**

		 * Arma URL de PDF: perfil de factura si hay ticket AFIP; si no, perfil de venta/remito.

		 *

		 * @returns {string}

		 */

		build_sale_pdf_url() {

			let pdf_url = this.owner.api_url + '/sale/pdf/' + this.sale.id

			const query_params = []

			const has_afip_invoice = this.sale_has_afip_invoice()



			if (has_afip_invoice) {

				const afip_ticket_id = this.get_afip_ticket_id_for_pdf()

				const profile_id = this.get_whatsapp_afip_pdf_profile_id()

				if (profile_id) {

					query_params.push('pdf_column_profile_id=' + profile_id)

				}

				if (afip_ticket_id) {

					query_params.push('afip_ticket_id=' + afip_ticket_id)

				}

			} else {

				const profile_id = this.get_whatsapp_remito_pdf_profile_id()

				if (profile_id) {

					query_params.push('pdf_column_profile_id=' + profile_id)

				}

			}



			if (query_params.length) {

				pdf_url += '?' + query_params.join('&')

			}

			return pdf_url

		},

		/**

		 * Indica si la venta tiene factura ARCA con CAE (mismo criterio que impresión A4 fiscal).

		 *

		 * @returns {boolean}

		 */

		sale_has_afip_invoice() {

			return !!this.get_afip_ticket_id_for_pdf()

		},

		/**

		 * Id del perfil fiscal predeterminado para WhatsApp (nunca perfiles de remito/venta).

		 *

		 * @returns {number|null}

		 */

		get_whatsapp_afip_pdf_profile_id() {

			const afip_profiles = this.get_model_profiles().filter(profile => this.normalize_boolean(profile.is_afip_ticket))

			const whatsapp_afip_profile = afip_profiles.find(profile => this.normalize_boolean(profile.is_default_whatsapp_afip))

			if (whatsapp_afip_profile) {

				return whatsapp_afip_profile.id

			}

			const print_default_afip = afip_profiles.find(profile => this.normalize_boolean(profile.is_default))

			return print_default_afip ? print_default_afip.id : null

		},

		/**

		 * Id del perfil remito/venta predeterminado para WhatsApp (solo sin factura ARCA).

		 *

		 * @returns {number|null}

		 */

		get_whatsapp_remito_pdf_profile_id() {

			const remito_profiles = this.get_model_profiles().filter(profile => !this.normalize_boolean(profile.is_afip_ticket))

			const whatsapp_remito_profile = remito_profiles.find(profile => this.normalize_boolean(profile.is_default_whatsapp))

			if (whatsapp_remito_profile) {

				return whatsapp_remito_profile.id

			}

			const print_default_remito = remito_profiles.find(profile => this.normalize_boolean(profile.is_default))

			return print_default_remito ? print_default_remito.id : null

		},

		/**

		 * Perfiles PDF del model_name activo en store.

		 *

		 * @returns {Array}

		 */

		get_model_profiles() {

			const models = this.$store.state.pdf_column_profile.models || []

			/*
				Solo diseños de HOJA (misión diseno-ticket-comandera, D4/D5): por WhatsApp se manda un
				PDF, y un ticket de comandera nunca se dibuja como PDF. Sin este filtro, el respaldo
				"el por defecto" de get_whatsapp_remito_pdf_profile_id() y del fiscal podía elegir el
				ticket por defecto (el "por defecto" es por clase: hay uno de hoja y uno de ticket), y
				la API caía al de hoja sin decir nada.
			*/
			return models.filter(profile => profile.model_name == this.model_name && is_vender_print_profile_a4(profile))

		},

		/**

		 * Primer ticket AFIP con CAE para PDF fiscal A4.

		 *

		 * @returns {number|null}

		 */

		get_afip_ticket_id_for_pdf() {

			const afip_tickets = this.sale && this.sale.afip_tickets ? this.sale.afip_tickets : []

			const with_cae = afip_tickets.filter(afip_ticket => !!afip_ticket.cae)

			if (!with_cae.length) {

				return null

			}

			return with_cae[0].id

		},

		/**

		 * Normaliza booleanos provenientes de API/store.

		 *

		 * @param {any} value

		 * @returns {boolean}

		 */

		normalize_boolean(value) {

			if (value === true || value === 1 || value === '1') {

				return true

			}

			if (value === false || value === 0 || value === '0' || value === '' || value == null) {

				return false

			}

			return Boolean(value)

		},

		/**

		 * Primer nombre del cliente en mayúsculas para el saludo.

		 *

		 * @returns {string}

		 */

		client_name() {

			/* Sin cliente asignado (o sin nombre), no hay saludo personalizado */

			if (this.target_client && this.target_client.name) {

				return this.target_client.name.split(' ')[0].toUpperCase()

			}

			return ''

		},

		/**
		 * Clic en el botón verde. Sin panel: envía como siempre. Con panel y mouse: envía al teléfono
		 * principal (si no tiene, abre el panel para cargar uno). Sin hover (tablet/teléfono): abre o cierra
		 * el panel, no envía.
		 */

		on_button_click(event) {
			if (!this.panel_enabled) {
				this.whatsapp()
				return
			}
			/* Modo con panel: el clic no debe seleccionar la fila (abrir el modal de la venta) que lo contiene. */
			if (event && event.stopPropagation) {
				event.stopPropagation()
			}
			if (!hay_hover()) {
				this.panel_open ? this.close_panel() : this.open_panel()
				return
			}
			if (this.effective_phone) {
				this.whatsapp()
			} else if (this.panel_open) {
				this.focus_panel_input()
			} else {
				this.open_panel()
			}

		},

		/* El mouse entra al botón o al panel (descendiente del botón): abre a los 150 ms y cancela un cierre. */
		on_mouse_enter() {
			this.mouse_inside = true
			clearTimeout(this.close_timer)
			if (!this.panel_enabled || this.panel_open || this.open_timer || !hay_hover()) {
				return
			}
			let self = this
			this.open_timer = setTimeout(function () {
				self.open_timer = null
				if (self.mouse_inside) {
					self.open_panel()
				}
			}, OPEN_DELAY_MS)

		},

		/* El mouse sale de todo: cierra a los 300 ms, salvo que el foco esté escribiendo en el panel. */
		on_mouse_leave() {
			this.mouse_inside = false
			clearTimeout(this.open_timer)
			this.open_timer = null
			if (this.panel_open && !this.panel_has_focus) {
				this.schedule_close()
			}

		},

		/* Teclado: llegar al botón con Tab abre el panel (el foco por mouse o toque no lo abre acá). */
		on_focus_in(event) {
			if (!this.panel_enabled || this.panel_open) {
				return
			}
			let by_keyboard = false
			try {
				by_keyboard = !!event.target.matches(':focus-visible')
			} catch (e) {
				by_keyboard = false
			}
			if (by_keyboard) {
				this.open_panel(true)
			}

		},

		/* El foco sale de todo el componente (no pasa del botón al panel): se cierra si el mouse tampoco está. */
		on_focus_out(event) {
			const next = event.relatedTarget
			if (next && this.$el && this.$el.contains && this.$el.contains(next)) {
				return
			}
			const box = this.$refs.panel_box
			if (next && box && box.contains(next)) {
				return
			}
			if (this.panel_open && !this.mouse_inside) {
				this.schedule_close()
			}

		},

		on_panel_focus_out(event) {
			const box = this.$refs.panel_box
			const next = event.relatedTarget
			if (box && next && box.contains(next)) {
				return
			}
			this.panel_has_focus = false
			const in_button = next && this.$el && this.$el.contains && this.$el.contains(next)
			if (this.panel_open && !this.mouse_inside && !in_button) {
				this.schedule_close()
			}

		},

		/* El panel está portado fuera del DOM del botón: Tab desde el botón abierto lleva el foco al panel. */
		on_button_tab(event) {
			if (!this.panel_open || event.shiftKey) {
				return
			}
			const box = this.$refs.panel_box
			if (box && event.target && box.contains(event.target)) {
				return
			}
			event.preventDefault()
			this.focus_panel_input()

		},

		/* Esc cierra el panel (sin cerrar el modal que lo contiene) y devuelve el foco al botón. */
		on_escape(event) {
			if (this.panel_open) {
				event.stopPropagation()
				this.close_panel(true)
			}

		},

		/* Un toque o clic fuera del botón y del panel lo cierra (tablet y teléfono no tienen mouseleave). */
		on_outside_pointer(event) {
			const box = this.$refs.panel_box
			if (box && box.contains(event.target)) {
				return
			}
			if (this.$el && this.$el.contains && !this.$el.contains(event.target)) {
				this.close_panel()
			}

		},

		schedule_close() {
			let self = this
			clearTimeout(this.close_timer)
			this.close_timer = setTimeout(function () {
				self.close_timer = null
				if (!self.mouse_inside && !self.panel_has_focus) {
					self.close_panel()
				}
			}, CLOSE_DELAY_MS)

		},

		/* Abre el panel junto al botón y pide la lista de números del cliente.
		   @param {boolean} [focus_input] Abrió por foco de teclado: el foco pasa al input cuando monta. */
		open_panel(focus_input) {
			if (!this.panel_enabled || this.panel_open || !this.target_client) {
				return
			}
			let self = this
			this.panel_open = true
			this.update_position()
			this.listen_to_window(true)
			this.load_numbers()

			/* Ya dibujado se mide el alto real. Sin teléfono, el foco va al input para cargar uno. */
			this.$nextTick(function () {
				self.update_position()
				if (self.panel_open && (focus_input === true || !self.effective_phone)) {
					self.focus_panel_input()
				}
			})

		},

		/* @param {boolean} [return_focus] Devuelve el foco al botón (Esc). */
		close_panel(return_focus) {
			clearTimeout(this.open_timer)
			clearTimeout(this.close_timer)
			this.open_timer = null
			this.close_timer = null
			if (!this.panel_open) {
				return
			}
			/* El foco vuelve al botón con el panel todavía abierto: on_focus_in no reabre. */
			const button = this.$el && this.$el.querySelector ? this.$el.querySelector('button') : null
			if (return_focus && button) {
				button.focus()
			}
			this.panel_open = false
			this.panel_has_focus = false
			this.listen_to_window(false)

		},

		focus_panel_input() {
			const panel = this.$refs.panel
			if (panel && typeof panel.focus_input === 'function') {
				panel.focus_input()
			}

		},

		/* Pone o saca los listeners de scroll (en captura: cualquier contenedor), resize y toque fuera. */
		listen_to_window(on) {
			if (on === this.listening_to_window) {
				return
			}
			const method = on ? 'addEventListener' : 'removeEventListener'
			window[method]('scroll', this.update_position, true)
			window[method]('resize', this.update_position)
			window[method]('pointerdown', this.on_outside_pointer, true)
			this.listening_to_window = on

		},

		/* Recalcula dónde va el panel; si el botón salió de la ventana, lo cierra. */
		update_position() {
			if (!this.panel_open || !this.$el || typeof this.$el.getBoundingClientRect !== 'function') {
				return
			}
			/* Se ubica junto al botón, no junto a la celda que lo contiene (el $el es un bloque de todo su ancho). */
			const boton = this.$refs.boton && this.$refs.boton.$el
			const medido = boton && typeof boton.getBoundingClientRect === 'function' ? boton : this.$el
			const rect = medido.getBoundingClientRect()
			const view_width = window.innerWidth
			const view_height = window.innerHeight
			if (rect.bottom < 0 || rect.top > view_height || rect.right < 0 || rect.left > view_width) {
				this.close_panel()
				return
			}
			const box = this.$refs.panel_box
			const height = box && box.offsetHeight ? box.offsetHeight : PANEL_HEIGHT_GUESS
			this.panel_position = posicion_del_panel(rect, Math.min(PANEL_WIDTH, view_width - 16), height, view_width, view_height)

		},

		/* Pide los números extra del cliente. Una respuesta tardía (otro cliente u otra apertura) se descarta, y
		 * los números usados mientras tanto se vuelven a subir: no se pisa lo que ya se guardó. Error o 404 (API
		 * vieja): queda la lista local, sin aviso. */
		load_numbers() {
			let self = this
			const request = ++this.list_request
			this.is_loading_numbers = true
			this.$api.get('client/' + this.target_client.id + '/whatsapp-numbers', API_OPTIONS)
			.then(function (res) {
				if (request !== self.list_request) {
					return
				}
				let list = (res && res.data && res.data.models) || []
				self.local_uses.forEach(function (number) {
					list = subir_numero(list, number)
				})
				self.numbers_list = list
			})
			.catch(function () {})
			.then(function () {
				if (request === self.list_request) {
					self.is_loading_numbers = false
					self.local_uses = []
				}
			})

		},

		/* Sube un número usado al primer lugar de la lista local (si el cliente sigue siendo el mismo). Sólo
		 * se superpone a un GET que está en curso: uno posterior ya trae el orden del servidor. */
		remember_use(client_id, number) {
			if (this.target_client_id !== client_id) {
				return
			}
			if (this.is_loading_numbers) {
				this.local_uses.push(number)
			}
			this.numbers_list = subir_numero(this.numbers_list, number)

		},

		/**
		 * Enter o ícono con el texto del input. El principal se manda como siempre y no se guarda. Cualquier
		 * otro se manda recién cuando la API lo valida y guarda: si falla (número inválido, API vieja, red) se
		 * cierra la pestaña, se avisa y el texto queda escrito en el input.
		 *
		 * @param {string} text Lo que escribió el usuario.
		 */

		send_to_typed_number(text) {
			let self = this
			const typed = String(text || '').trim()
			const digits = solo_digitos(typed)
			if (this.is_sending) {
				return
			}
			if (digits.length < 8) {
				this.$toast.error('Escribí un número de WhatsApp válido')
				return
			}
			if (digits === solo_digitos(this.target_client.phone)) {
				this.close_panel()
				this.whatsapp()
				return
			}
			const client_id = this.target_client.id
			const session = this.send_session

			/* El principal se lee ahora: al volver la respuesta la fila puede ser de otro cliente. */
			const main_phone = this.effective_phone
			this.is_sending = true
			this.send_document(function () {
				return self.$api.post('client/' + client_id + '/whatsapp-numbers', { phone: typed }, API_OPTIONS)
				.then(function (res) {
					const data = res && res.data
					if (data && data.is_main_phone) {
						return main_phone
					}
					if (data && data.model && data.model.phone) {
						self.remember_use(client_id, data.model)
						return data.model.phone
					}
					throw new Error('La API no devolvió el número guardado')
				})
			}, function (error) {
				if (error && error.token_failed) {
					self.$toast.error(TOKEN_ERROR_MESSAGE)
					return
				}
				const status = error && error.response ? error.response.status : null
				const message = status === 422 && error.response.data && error.response.data.message
				self.$toast.error(message || 'No se pudo guardar el número. Probá de nuevo.')
				if (session === self.send_session) {
					self.pending_text = typed
					self.focus_panel_input()
				}
			}, true)
			.then(function (sent) {
				if (session !== self.send_session) {
					return
				}
				self.is_sending = false
				if (sent) {
					self.pending_text = null
					self.close_panel()
				}
			})

		},

		/**
		 * Clic en un número de la lista: abre WhatsApp a ese número sin esperar al registro del último uso
		 * (ya estaba guardado), que se avisa a la API por separado y sube el número en la lista local.
		 *
		 * @param {Object} number `{id, phone}` del número elegido.
		 */

		send_to_listed_number(number) {
			let self = this
			const client_id = this.target_client.id
			this.remember_use(client_id, number)
			this.send_document(function () {
				return Promise.resolve(number.phone)
			}, function (error) {
				if (error && error.token_failed) {
					self.$toast.error(TOKEN_ERROR_MESSAGE)
				}
			}, true)
			this.$api.post('client/' + client_id + '/whatsapp-numbers', { phone: number.phone }, API_OPTIONS)
			.catch(function () {})
			this.close_panel()

		},

	}

}

</script>

<style scoped lang="sass">
.whatsapp-panel-box
	position: fixed
	z-index: 1070
	// Puente transparente entre el botón y el panel: el mouse lo cruza sin salir de la zona.
	&--derecha
		padding-left: 4px
		margin-left: -4px
	&--abajo
		padding-top: 4px
		margin-top: -4px
	&--arriba
		padding-bottom: 4px
</style>
