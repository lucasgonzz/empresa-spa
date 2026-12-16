<template>
<div>
	<!--
		🔴 El ancla del grupo entero (select + boton verde) es `vender.selector_metodo_pago`. El
		boton verde del append tiene la suya, `vender.boton_cobrar`, que NO cobra: abre el reparto
		en multiples metodos de pago.
	-->
	<b-input-group
	class="cont-payment-methods"
	:class="{ 'cont-payment-methods--account-mode': show_account_option }"
	data-tour="vender.selector_metodo_pago"
	prepend="Mét. pago">
		
		<b-form-select
		ref="payment_method_select"
		:disabled="disabled"
		data-testid="venta-metodo-pago"
		id="vender_payment_method_id"
		v-model="selected_payment_option"
		:select-size="payment_method_select_expanded ? expanded_select_size : 0"
		:class="{
			'cont-payment-methods__select--expanded': payment_method_select_expanded,
			'cont-payment-methods__select--account': paying_to_account,
		}"
		@change="on_payment_method_change"
		@blur="on_payment_method_blur"
		@keydown.native="on_payment_method_keydown"
		:options="options">
		</b-form-select>

		<template #append>

			<!-- Boton para metodoS de pago -->
			<!--
				🔴 Este boton NO cobra: abre el reparto de la venta en VARIOS metodos de pago (lo
				dice el comentario de arriba). Por eso el testid habla de "metodos", en plural, y no
				de cobrar.
			-->
			<b-button
			:disabled="disabled || paying_to_account"
			variant="success"
			data-testid="venta-btn-metodos-pago"
			id="btn_set_payment_methods"
			data-tour="vender.boton_cobrar"
			@click="set_payment_methods">
				<b-badge
				variant="primary"
				v-if="selected_payment_methods.length">
					{{ selected_payment_methods.length }}
				</b-badge>
				<i 
				v-else
				class="icon-plus"></i>
			</b-button>


			<!-- <total-info></total-info> -->

		</template>
		
	</b-input-group>

	<!--
		Recuperacion de metodos de pago (mision resiliencia-recursos-iniciales, 25/9/2026): si el
		pedido individual del arranque fallo (corte de red, ver informe del incidente de Trama del
		25/9), el select de arriba se dibuja igual pero vacio -- esto es lo unico que avisa que
		falta algo, en vez de quedarse asi para siempre sin que nadie lo note hasta que alguien
		recargue la pagina a mano.
	-->
	<p
	v-if="payment_method_recovery_state.reintentando"
	class="metodos-pago-recuperacion text-muted m-t-5"
	data-testid="venta-metodos-pago-reintentando">
		<b-spinner small></b-spinner>
		Cargando formas de pago…
	</p>
	<b-button
	v-else-if="payment_method_recovery_state.agotado"
	size="sm"
	variant="outline-danger"
	class="metodos-pago-recuperacion m-t-5"
	data-testid="venta-metodos-pago-reintentar"
	@click="reintentar_metodos_de_pago_ahora">
		No pudimos traer las formas de pago. Reintentar
	</b-button>

	<!--
		Punto de venta por sucursal (ticket #221): un medio precargado no cuenta como elección del cajero. Con la opción
		activa y el medio configurado para esta sucursal, este botón es el gesto expreso que permite elegir el punto solo.
	-->
	<b-button
	v-if="confirmar_medio_visible"
	size="sm"
	variant="outline-primary"
	class="m-t-5"
	data-testid="venta-confirmar-medio-pago"
	:aria-label="'Confirmar el medio de pago ' + nombre_del_medio_actual + ' para elegir el punto de venta de la sucursal'"
	@click="confirmar_medio_de_pago">
		<i class="icon-check"></i>
		Confirmar {{ nombre_del_medio_actual }}
	</b-button>

	<!--
		Ronda 6 de la prueba gratuita (15/11/2026): con un cliente elegido el metodo de pago y la caja
		quedan grisados (ver `disabled`) y nada decia por que. Solo texto: la logica que los grisa no
		se toca. No sale en un presupuesto, que se cobra al guardar (otro cartel lo explica).
	-->
	<p
	v-if="aviso_cuenta_corriente"
	class="vender-aviso-cuenta-corriente"
	data-testid="venta-aviso-cuenta-corriente">
		<i class="icon-info"></i>
		{{ aviso_cuenta_corriente }}
	</p>

	<!--
		Prompt 266 (Fase 2, Capa 3): con el flag `precio_base_incluye_tarjeta` activo, el precio
		mostrado en el carrito ya es el de etiqueta (incluye la tarjeta mas cara). Al elegir un
		metodo de pago, se muestra el precio final equivalente para ese metodo y su descuento
		respecto de la etiqueta (dato que ya resuelve la API, ver ArticlePricesHelper).
		Con el flag inactivo, o sin reglas configuradas, este bloque no se muestra y nada cambia.
	-->
	<p
	v-if="precio_metodo_pago_seleccionado"
	class="precio-metodo-pago-seleccionado m-t-5">
		Precio con este metodo: <strong>{{ price(precio_metodo_pago_seleccionado.price) }}</strong>
		<span v-if="precio_metodo_pago_seleccionado.discount_percentage_vs_etiqueta > 0">
			(-{{ porcentaje_es(precio_metodo_pago_seleccionado.discount_percentage_vs_etiqueta) }}%)
		</span>
		<span v-else-if="precio_metodo_pago_seleccionado.discount_percentage_vs_etiqueta < 0">
			(+{{ porcentaje_es(precio_metodo_pago_seleccionado.discount_percentage_vs_etiqueta * -1) }}%)
		</span>
	</p>

	<cuotas></cuotas>
	<cobro-al-vender />
</div>

</template>
<script>
// import vender from '@/mixins/vender'
import select_payment_methods from '@/mixins/vender/select_payment_methods'
/* Mapa de puntos de venta por sucursal de cada medio (para el botón de confirmar el medio). */
import { mapa_de_puntos_del_medio } from '@/utils/punto_fiscal_por_sucursal'
/* Estado (y boton manual) de la recuperacion de este catalogo si su pedido del arranque fallo. */
import payment_methods_recovery from '@/mixins/vender/payment_methods_recovery'
import omitir_en_cuenta_corriente from '@/mixins/vender/omitir_en_cuenta_corriente'
import { cobrado_del_debito_de_la_venta, venta_es_a_cuenta_corriente } from '@/mixins/vender/previus_sale/aviso_cambio_de_cuenta'
import { aviso_venta_a_cuenta_corriente } from '@/utils/aviso_cuenta_corriente'
/* La opción virtual sólo existe en este selector, nunca en Vuex ni en el catálogo. */
const ACCOUNT_PAYMENT_OPTION = '__cuenta_corriente__'

export default {
	mixins: [select_payment_methods, payment_methods_recovery, omitir_en_cuenta_corriente],
	components: {
		CobroAlVender: () => import('./CobroAlVender'),
		TotalInfo: () => import('@/components/vender/components/remito/header-2/payment-method-afip-information/total-info/Index'),
		Cuotas: () => import('@/components/vender/components/remito/header-2/payment-method-afip-information/Cuotas'),
	},
	data() {
		return {
			/* Muestra el select como listbox con todas las opciones (atajo de teclado) */
			payment_method_select_expanded: false,

			/* Buffer temporal para tipear números de dos dígitos (p. ej. 10, 11) */
			payment_method_number_buffer: '',

			/* Timeout que reinicia el buffer de dígitos */
			payment_method_number_buffer_timeout: null,
		}
	},
	mounted() {
		/* Atajo de teclado y chips de resumen piden foco en este select */
		this.$root.$on('vender:focus-payment-method', this.focus_payment_method_select)
	},
	beforeDestroy() {
		this.$root.$off('vender:focus-payment-method', this.focus_payment_method_select)

		if (this.payment_method_number_buffer_timeout) {
			clearTimeout(this.payment_method_number_buffer_timeout)
		}
	},
	computed: {
		current_acount_payment_method_id: {
			get(){
				return this.$store.state.vender.current_acount_payment_method_id
			},
			set(value) {
				this.$store.commit('vender/setCurrentAcountPaymentMethodId', value)
			},
		},
		/**
		 * Expone el medio virtual al selector y conserva en Vuex sólo IDs de medios reales.
		 */
		selected_payment_option: {
			get() {
				return this.paying_to_account ? ACCOUNT_PAYMENT_OPTION : this.current_acount_payment_method_id
			},
			set(value) {
				if (this.show_account_option) {
					if (this.disabled) {
						return
					}
					if (value === ACCOUNT_PAYMENT_OPTION) {
						this.elegir_cuenta_corriente_como_medio()
						return
					}
					this.$store.commit('vender/set_omitir_en_cuenta_corriente', 1)
				}
				this.current_acount_payment_method_id = value
			},
		},
		/** El medio virtual aparece sólo en Vender, con la preferencia y el cliente elegidos. */
		show_account_option() {
			return this.$store.getters['vender/mostrar_cuenta_corriente_como_medio']
		},
		/** Cuenta corriente es una elección exclusiva de la venta. */
		paying_to_account() {
			return this.$store.getters['vender/cuenta_corriente_elegida']
		},
		options() {
			let options = [{
				text: 'Seleccione metodo de pago',
				value: 0,
			}]

			if (this.show_account_option) {
				options.unshift({ text: 'Cuenta corriente', value: ACCOUNT_PAYMENT_OPTION })
			}

			/*
				🔴 LA RETENCION NO SE OFRECE EN UNA VENTA, Y ESTE FILTRO VA ACA ADEMAS DE EN
				`payment-methods/Index.vue` (mision `compras-factura-manual-alicuotas`, 17/9/2026).

				Este select arma sus propias opciones iterando el catalogo derecho, asi que el
				filtro del componente comun de multi-metodos NO lo cubre: son dos caminos distintos
				a la misma lista. Medido en pantalla, elegir "Retencion" aca daba las dos cosas que
				la mision vino a evitar — el select de Caja seguia visible ofreciendo cajas (la
				venta impactaria en caja plata que el comercio no tiene) y no se dibujaba ningun
				campo de certificado, asi que la retencion se perdia en silencio y no llegaba nunca
				a la Posicion Fiscal.

				Una retencion se carga al COBRAR una cuenta corriente, que es el unico circuito
				donde `CurrentAcountController::guardar_retenciones_sufridas()` guarda el
				certificado.

				Se filtra por SLUG del tipo, no por nombre: el comercio puede renombrar el metodo
				desde el ABM.
			*/
			let metodos = this.$store.state.current_acount_payment_method.models.filter(pay => {
				return !(pay.type && pay.type.slug == 'retencion')
			})

			metodos.forEach((pay, index) => {
				/* Número ascendente visible para elegir con teclado (1, 2, 3...) */
				let text = (index + 1) + ' - ' + pay.name

				let discount = this.$store.state.current_acount_payment_method_discount.models.find(dis => dis.current_acount_payment_method_id == pay.id)

				if (typeof discount != 'undefined') {

					if (Number(discount.discount_percentage) > 0) {
						text += ' (-'+this.porcentaje_es(discount.discount_percentage)+'%)'
					} else {
						text += ' (+'+this.porcentaje_es(Number(discount.discount_percentage)*-1)+'%)'
					}
				}
				options.push({
					text: text,
					value: pay.id
				})
			})

			return options
		},
		disabled() {
			/*
				En un presupuesto el cobro NO se elige con estos controles: se elige al guardar, desde
				el cartel "¿Pasar a la cuenta corriente?" y su reparto de metodos de pago (mision
				presupuesto-contado-o-cuenta-corriente, 1/10/2026). Quedan deshabilitados SIEMPRE,
				tambien con "omitir en cuenta corriente" en 1: antes se habilitaban en un presupuesto
				nuevo con ese flag, y lo que se elegia aca no viaja con el presupuesto.
			*/
			if (this.en_modo_presupuesto) {
				return true
			}
			if (this.show_account_option) {
				if (this.$store.getters['vender/cobro_qr_en_curso_o_vinculado']) {
					return true
				}

				// Una deuda editada no se convierte a contado si ya tuvo cobros o requeriría una caja.
				const saved_sale = this.previus_sale
				const caja_catalog = this.$store.state.caja
				return venta_es_a_cuenta_corriente(saved_sale) && (
					cobrado_del_debito_de_la_venta(saved_sale.current_acount) > 0
					|| Boolean(caja_catalog && caja_catalog.models.length)
				)
			}
			if (
				this.client 
				&& (
					!this.omitir_en_cuenta_corriente
					|| this.budget
				)
			) {
				return true 
			}
			return false
		},
		/**
		 * Texto del cartelito de «va a la cuenta corriente», o null si no corresponde. Sale cuando
		 * los campos quedan grisados por el cliente: hay cliente, «Omitir cuenta corriente» apagado y
		 * no es un presupuesto. Ver utils/aviso_cuenta_corriente.js.
		 *
		 * @returns {String|null}
		 */
		aviso_cuenta_corriente() {
			if (!this.client || this.omitir_en_cuenta_corriente || this.en_modo_presupuesto || this.budget) {
				return null
			}
			if (this.paying_to_account) {
				// La deuda sigue la política de verificación y facturación del negocio.
				const sale = this.$store.state.vender
				if (sale.to_check && !sale.checked) {
					return 'La venta entrará a la cuenta corriente cuando esté verificada.'
				}
				if (typeof this.hasExtencion == 'function'
					&& this.hasExtencion('guardad_cuenta_corriente_despues_de_facturar')
					&& !this.client.pasar_ventas_a_la_cuenta_corriente_sin_esperar_a_facturar) {
					return 'La venta entrará a la cuenta corriente cuando se facture.'
				}
			}
			const getters = this.$store.getters
			if (getters['vender/puede_registrar_cobro_al_vender'] && getters['vender/hay_datos_de_cobro_al_vender']) {
				return 'El saldo restante queda en la cuenta corriente.'
			}
			return aviso_venta_a_cuenta_corriente(this.client)
		},
		/* true cuando lo que se arma es un presupuesto (toggle prendido o presupuesto cargado). */
		en_modo_presupuesto() {
			return this.$store.getters['vender/en_modo_presupuesto']
		},
		selected_payment_methods() {
			return this.$store.state.vender.selected_payment_methods
		},
		/**
		 * Nombre del medio de pago único elegido (para el botón de confirmar).
		 *
		 * @returns {string}
		 */
		nombre_del_medio_actual() {
			let medio = this.current_acount_payment_methods.find(item => Number(item.id) === Number(this.current_acount_payment_method_id))
			return medio ? medio.name : ''
		},
		/**
		 * Muestra «Confirmar» sólo con la opción del negocio activa, un medio único de contado todavía no
		 * elegido por el cajero y con punto configurado para la sucursal de la venta.
		 *
		 * @returns {boolean}
		 */
		confirmar_medio_visible() {
			let vender = this.$store.state.vender
			if (!this.owner || !Number(this.owner.auto_afip_information_by_payment_method)) {
				return false
			}
			if (this.disabled || this.paying_to_account || this.selected_payment_methods.length) {
				return false
			}
			let id = Number(this.current_acount_payment_method_id)
			if (!(id > 0) || Number(vender.medio_de_pago_expreso_id) === id) {
				return false
			}
			let medio = this.current_acount_payment_methods.find(item => Number(item.id) === id)
			return !!mapa_de_puntos_del_medio(medio)[Number(vender.address_id)]
		},
		budget() {
			return this.$store.state.vender.budget
		},
		payment_methods_seteados() {

			let seteados = false 

			this.selected_payment_methods.forEach(payment_method => {

				if (payment_method.amount) {

					seteados = true 
				}
			})

			return seteados
		},

		/**
		 * Cantidad de filas visibles cuando el select está expandido por atajo.
		 *
		 * @returns {number}
		 */
		expanded_select_size() {
			return Math.max(this.options.length, 2)
		},

		/**
		 * Prompt 266 (Fase 2, Capa 3): total actual de la venta (el que ya calcula setTotal()).
		 */
		vender_total() {
			return this.$store.state.vender.total
		},

		/**
		 * Prompt 266 (Fase 2, Capa 3): desglose de precios por metodo de pago que devuelve la API
		 * (ArticlePricesHelper::calcular_precios_por_metodo_pago_con_tarjeta_incluida), tomado del
		 * primer articulo del carrito que lo tenga. El porcentaje de descuento/recargo vs etiqueta
		 * es el mismo para cualquier articulo (depende de las reglas del negocio, no del precio),
		 * asi que alcanza con tomar el de un solo item para aplicarlo sobre el total de la venta.
		 * Es null si el flag `precio_base_incluye_tarjeta` esta apagado o no hay reglas configuradas.
		 */
		precios_por_metodo_pago() {
			let item_con_precios = this.$store.state.vender.items.find(item => item.precios_por_metodo_pago)
			return item_con_precios ? item_con_precios.precios_por_metodo_pago : null
		},

		/**
		 * Prompt 266 (Fase 2, Capa 3): precio final de la venta y descuento vs etiqueta para el
		 * metodo de pago actualmente seleccionado. Null si el flag esta apagado, no hay reglas
		 * configuradas o todavia no se eligio un metodo de pago.
		 */
		precio_metodo_pago_seleccionado() {
			if (
				!this.owner
				|| !this.owner.precio_base_incluye_tarjeta
				|| !this.precios_por_metodo_pago
				|| !this.current_acount_payment_method_id
			) {
				return null
			}

			let metodo = this.precios_por_metodo_pago.precios_por_metodo.find(m => {
				return m.current_acount_payment_method_id == this.current_acount_payment_method_id
			})

			if (!metodo) {
				return null
			}

			// Se recalcula el precio final sobre el TOTAL de la venta (no sobre el precio unitario
			// del articulo) usando el mismo porcentaje que ya resolvio la API para ese metodo.
			let precio_final = this.vender_total * (1 - (metodo.discount_percentage_vs_etiqueta / 100))

			return {
				price: precio_final,
				discount_percentage_vs_etiqueta: metodo.discount_percentage_vs_etiqueta,
			}
		},
	},
	methods: {
		/**
		 * Devuelve el elemento DOM del select de método de pago.
		 *
		 * @returns {HTMLSelectElement|null}
		 */
		get_payment_method_select_element() {
			if (this.$refs.payment_method_select && this.$refs.payment_method_select.$el) {
				return this.$refs.payment_method_select.$el
			}

			return document.getElementById('vender_payment_method_id')
		},

		/**
		 * Enfoca el select y lo expande como listbox (select-size).
		 * Los select nativos no abren el desplegable con click programático desde un atajo.
		 *
		 * @param {number} retry_count
		 */
		focus_payment_method_select(retry_count) {
			if (this.disabled) {
				return
			}

			let attempts = retry_count || 0

			this.payment_method_select_expanded = true

			this.$nextTick(() => {
				this.$nextTick(() => {
					const select = this.get_payment_method_select_element()

					if (!select) {
						if (attempts < 8) {
							const self = this

							setTimeout(function () {
								self.focus_payment_method_select(attempts + 1)
							}, 80)
						} else {
							this.payment_method_select_expanded = false
						}

						return
					}

					select.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
					select.focus()
				})
			})
		},

		/**
		 * Vuelve al modo desplegable normal del select.
		 */
		collapse_payment_method_select() {
			this.payment_method_select_expanded = false
		},

		/**
		 * Al perder foco, colapsar el listbox (con leve delay para no cortar el change).
		 */
		on_payment_method_blur() {
			const self = this

			setTimeout(function () {
				self.collapse_payment_method_select()
			}, 150)
		},

		/**
		 * Maneja el cambio manual o por teclado numérico del método de pago.
		 */
		on_payment_method_change() {
			this.collapse_payment_method_select()
			if (this.paying_to_account) {
				this.setTotal()
				return
			}
			this.marcar_medio_expreso()
			this.set_payment_methods_null()
		},

		/**
		 * Registra el medio de pago actual como elegido por el cajero (select o teclado). Sólo los gestos del
		 * cajero llaman acá: los cambios automáticos (medio precargado, venta restaurada) no.
		 */
		marcar_medio_expreso() {
			this.$store.commit('vender/set_medio_de_pago_expreso_id', this.current_acount_payment_method_id)
		},

		/**
		 * Gesto del botón «Confirmar»: el cajero acepta el medio precargado (por ejemplo Crédito) como su elección.
		 */
		confirmar_medio_de_pago() {
			this.marcar_medio_expreso()
		},

		/**
		 * Lista de métodos de pago disponibles (sin el placeholder).
		 *
		 * @returns {Array}
		 */
		get_payment_method_models() {
			if (this.show_account_option) {
				return this.options.filter(option => option.value !== ACCOUNT_PAYMENT_OPTION && option.value !== 0)
			}
			return this.$store.state.current_acount_payment_method.models || []
		},

		/**
		 * Selecciona un método de pago por índice (0-based) y aplica la misma lógica que @change.
		 *
		 * @param {number} index
		 */
		select_payment_method_by_index(index) {
			const methods = this.get_payment_method_models()
			const payment_method = methods[index]

			if (!payment_method) {
				return
			}

			if (this.show_account_option) {
				this.selected_payment_option = payment_method.value
				this.on_payment_method_change()
				return
			}
			this.$store.commit('vender/setCurrentAcountPaymentMethodId', payment_method.id)
			this.marcar_medio_expreso()
			this.set_payment_methods_null()
			this.collapse_payment_method_select()
		},

		/**
		 * Reinicia el buffer numérico usado para métodos con índice de dos dígitos.
		 */
		reset_payment_method_number_buffer() {
			this.payment_method_number_buffer = ''

			if (this.payment_method_number_buffer_timeout) {
				clearTimeout(this.payment_method_number_buffer_timeout)
				this.payment_method_number_buffer_timeout = null
			}
		},

		/**
		 * Permite tipear el número del método (1, 2, ... 10, 11) con el select enfocado.
		 *
		 * @param {KeyboardEvent} event
		 */
		on_payment_method_keydown(event) {
			if (this.disabled) {
				return
			}

			const key = event.key

			if (!/^[0-9]$/.test(key)) {
				return
			}

			// El 0 elige cuenta corriente sin renumerar los atajos de contado.
			if (key === '0' && !this.payment_method_number_buffer && this.show_account_option) {
				event.preventDefault()
				this.selected_payment_option = ACCOUNT_PAYMENT_OPTION
				this.on_payment_method_change()
				return
			}

			const methods = this.get_payment_method_models()

			if (!methods.length) {
				return
			}

			event.preventDefault()

			if (this.payment_method_number_buffer_timeout) {
				clearTimeout(this.payment_method_number_buffer_timeout)
			}

			this.payment_method_number_buffer += key

			const selected_number = parseInt(this.payment_method_number_buffer, 10)

			if (selected_number >= 1 && selected_number <= methods.length) {
				this.select_payment_method_by_index(selected_number - 1)
				this.reset_payment_method_number_buffer()
				return
			}

			/* Si el buffer ya no puede formar un índice válido, conservar solo el último dígito */
			if (this.payment_method_number_buffer.length >= 2) {
				this.payment_method_number_buffer = key
			}

			const self = this

			this.payment_method_number_buffer_timeout = setTimeout(function () {
				self.reset_payment_method_number_buffer()
			}, 800)
		},

		set_payment_methods() {

			// El reparto sólo cobra la venta cuando se eligió un medio de contado.
			if (this.paying_to_account) {
				return
			}
			if (this.sobrante_a_repartir != 0) {

				this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)

				this.$store.commit('vender/current_acount_payment_methods/set_payment_methods', [])

				this.$store.commit('vender/current_acount_payment_methods_with_discounts/set_payment_methods', [])

				this.$store.commit('vender/setSelectedPaymentMethods', [])

				this.$store.commit('vender/set_caja_id', 0)

				this.limpiar_cuotas()

				/* Se vuelve a repartir desde cero: los montos del reparto anterior no se heredan */
				this.$store.commit('vender/set_modal_payment_methods', [])

				this.setTotal()
			}


			this.$bvModal.show('payment-method-modal')
		},
		set_payment_methods_null() {
			this.$store.commit('vender/setSelectedPaymentMethods', [])
			this.$store.commit('vender/current_acount_payment_methods/set_payment_methods', [])

			/* El reparto en multiples metodos de pago quedo sin efecto, asi que sus montos de descuento/recargo tambien */
			this.$store.commit('vender/set_modal_payment_methods', [])

			this.limpiar_cuotas()

			this.setTotal()
		},
		limpiar_cuotas() {

			this.$store.commit('vender/set_cuota_id', 0)
			this.$store.commit('vender/set_monto_credito', 0)
			this.$store.commit('vender/set_cantidad_cuotas', 0)

			this.$store.commit('vender/set_cuota_descuento', null)
			this.$store.commit('vender/set_cuota_recargo', null)
			this.$store.commit('vender/set_cuota_monto_descuento', null)
			this.$store.commit('vender/set_cuota_monto_recargo', null)
		},

	}
}
</script>
<style lang="sass">
/* Cartelito de «va a la cuenta corriente» debajo del metodo de pago (ronda 6 de la prueba gratuita). */
.vender-aviso-cuenta-corriente
	display: flex
	align-items: flex-start
	gap: 6px
	margin: 6px 0 10px
	font-size: 0.8rem
	line-height: 1.35
	text-align: left
	color: var(--color-primary, #007bff)

	i
		margin-top: 2px
		flex-shrink: 0

.cont-payment-methods

	/* Listbox expandido por atajo: limitar alto y permitir scroll interno */
	&__select--expanded
		max-height: 220px

	.input-group-append

		button
			border-radius: 0 5px 5px 0 !important

/* El selector supera el peso de .custom-select de Bootstrap, con negrita sólo en Cuenta corriente. */
select#vender_payment_method_id
	&.cont-payment-methods__select--account,
	option[value="__cuenta_corriente__"]
		font-weight: 700

	option:not([value="__cuenta_corriente__"])
		font-weight: 400

/* En tablet la etiqueta queda arriba para darle todo el ancho al selector y al reparto. */
@media (min-width: 768px) and (max-width: 1024px)
	.cont-payment-methods.cont-payment-methods--account-mode
		flex-wrap: wrap

		> .input-group-prepend
			flex: 0 0 100%
			margin-right: 0

			> .input-group-text
				flex: 1
				border-radius: 0.25rem 0.25rem 0 0

		> select#vender_payment_method_id
			border-top-left-radius: 0
			border-bottom-left-radius: 0.25rem

	select#vender_payment_method_id.cont-payment-methods__select--account
		font-size: 0.75rem
		padding-inline-start: 0.375rem
		padding-inline-end: 1.125rem
		background-position: right 0.375rem center

/* Prompt 266 (Fase 2, Capa 3): precio equivalente del metodo de pago elegido cuando el flag precio_base_incluye_tarjeta esta activo */
.precio-metodo-pago-seleccionado
	margin-bottom: 0
	font-size: 0.9em

/* Recuperacion de metodos de pago (mision resiliencia-recursos-iniciales, 25/9/2026) */
.metodos-pago-recuperacion
	margin-bottom: 0
	font-size: 0.9em
</style>