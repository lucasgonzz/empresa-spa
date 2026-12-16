import { problema_de_fecha_de_venta } from '@/utils/fecha_automatica_de_venta'
import chequeos from '@/mixins/vender/guardar_venta/chequeos/index'
import limpiar_vender from '@/mixins/vender/limpiar_vender'
import default_payment_method from '@/mixins/vender/default_payment_method'
import omitir_en_cuenta_corriente from '@/mixins/vender/omitir_en_cuenta_corriente'
import default_articles from '@/mixins/vender/default_articles'
import facturar from '@/mixins/vender/guardar_venta/facturar'
import sonido_error from '@/mixins/sonido_error' 
import vender_set_total from '@/mixins/vender_set_total' 
import axios from 'axios'

import sync_sales, { generar_offline_uuid } from '@/offline/sync_sales'
import { decide_after_save_error, save_on_device_toast, short_error_detail } from '@/offline/sale_save_errors'
import { env } from '@/runtime_config'

/**
 * true mientras una venta sin conexion se esta escribiendo en el equipo. Ver el comentario en
 * guardar_venta_offline().
 */
let guardado_offline_en_curso = false

/**
 * Si hay una venta sin conexión escribiéndose en el equipo en este momento. La usa el modal del
 * cobro por QR (components/vender/modals/CobroQrMercadoPago.vue) para no decir "la venta no se
 * guardó" mientras IndexedDB todavía está escribiendo.
 *
 * @returns {Boolean}
 */
export function hay_guardado_offline_en_curso() {
	return guardado_offline_en_curso
}

function preparar_fecha_de_venta(vista, fecha_del_intento) {
	if (!fecha_del_intento) vista.$store.commit('vender/refrescar_fecha_automatica')
	let fecha = fecha_del_intento ? fecha_del_intento.created_at_elegido : vista.$store.state.vender.created_at
	let problema = problema_de_fecha_de_venta(fecha)
	if (problema) {
		vista.$toast.error(problema, { duration: 7000 })
		return false
	}
	return true
}

export default {
	mixins: [
		chequeos, 
		limpiar_vender, 
		default_payment_method, 
		omitir_en_cuenta_corriente, 
		default_articles,
		sonido_error,
		facturar,
		sync_sales,
		vender_set_total,
	],
	computed: {
		to_check() {
			return this.$store.state.vender.to_check
		},
		checked() {
			return this.$store.state.vender.checked
		},
		confirmed() {
			return this.$store.state.vender.confirmed
		},

		discounts_id() {
			return this.$store.state.vender.discounts_id
		},
		surchages_id() {
			return this.$store.state.vender.surchages_id
		},
		maked_sale() {
            return this.$store.state.vender.sale
        },
	},
	methods: {
		guardar_venta() {
			if (!preparar_fecha_de_venta(this)) return
			/*
				🔴 Con un cobro por QR de Mercado Pago en curso que todavía no se pagó, la venta NO se
				guarda (misión cobro-qr-mercado-pago, 26/10/2026). El atajo de teclado de Guardar
				(keyboard_shortcuts.js hace click en el botón) llegaba igual con el modal "Esperando el
				pago" abierto: guardaba la venta con el método de Mercado Pago como si estuviera cobrada,
				sin que nadie hubiera pagado, y después el modal quedaba desordenado. El freno va acá y no
				en el atajo porque por acá pasan TODOS los caminos que guardan una venta nueva. El único
				que guarda con el cobro en curso es el modal, cuando Mercado Pago confirma el pago (en ese
				momento el cobro ya está `pagado`).
			*/
			let cobro_qr_en_curso = this.$store.state.vender.mercado_pago_qr_cobro_en_curso
			if (cobro_qr_en_curso && cobro_qr_en_curso.estado !== 'pagado') {
				this.$toast.warning('Esperá a que el cliente pague o cancelá el cobro por QR.')
				return
			}

			// Pegar o editar desde el celular cambia v-model sin keyup. El cobro debe validar
			// la cuenta de los renglones actuales, nunca un total guardado por el evento anterior.
			this.setTotal()

			if (this.checkear_vender()) {

				/*
					Se guarda con el servidor solo si el navegador dice que hay red Y el sistema no
					esta trabajando sin conexion (`auth.online` en false). Lo segundo cubre la sesion
					restaurada desde el equipo (mision ingreso-sin-internet, 23/10/2026): con wifi pero
					sin servidor `navigator.onLine` dice true, y hasta que el servidor confirme la
					sesion la venta tiene que quedar en el equipo, no fallar contra la API. Es el
					mismo dato con el que Vender decide buscar los articulos en el equipo
					(ArticleBarCode.vue).
				*/
				/*
					Un identificador por intento de guardado, el mismo para el camino con servidor y
					para el del equipo: si el POST se queda sin respuesta y la venta cae al equipo,
					al subirla el backend reconoce que es la misma (ver guardar_venta_online()).
				*/
				let offline_uuid = generar_offline_uuid()

				if (navigator.onLine && this.$store.state.auth.online) {
					this.guardar_venta_online(offline_uuid)
				} else {
					// Ya arrancó sin conexión: el historial local anota ese motivo (misión ventas-offline-ante-errores).
					this.guardar_venta_offline(offline_uuid, undefined, {
						motivo: 'sin_conexion',
						cliente_nombre: this.$store.state.vender.client ? this.$store.state.vender.client.name : null,
					})
				}
			}
		},


		actualizar_cliente() {
			console.log('actualizar_cliente')
			if (this.maked_sale.client_id && this.maked_sale.save_current_acount) {
				// En silencio: el aviso de esto es «Venta guardada» (guardar_venta_online). Con el
				// «Cliente actualizado» de siempre, una venta a cuenta corriente parecía haber
				// editado al cliente (ensayo de la prueba, ronda 3, 12/11/2026).
				this.loadModel('client', this.maked_sale.client_id, '/', false)
			}
		},

		redirect_a_remito() {

			if (this.view != 'remito') {
				this.$router.push({name: 'vender', params: {view: 'remito'}})
			}
		},

		focus_bar_code() {

			if (this.view == 'remito') {
				let bar_code_input = document.getElementById('article-bar-code')
				if (bar_code_input) {
					bar_code_input.focus()
				}
			}
		},

		/**
		 * Limpia Vender después de guardar una venta.
		 *
		 * @param {boolean} online true si la venta la confirmó el servidor (actualiza cliente y factura).
		 * @param {boolean} redirigir false para NO volver a la vista de remito (cuando el guardado se
		 *                            cortó porque el usuario cambió de pantalla: no hay que traerlo de vuelta).
		 */
		resetear_vender(online = true, redirigir = true) {

			console.log('resetear_vender')

			this.focus_bar_code()

			/*
				El snapshot se toma antes de limpiar porque el punto de venta se resetea ya mismo, no
				cuando vuelve AFIP, y la factura de la venta que se acaba de guardar todavía necesita
				esos datos.
			*/
			let datos_afip = {
				afip_information_id: this.$store.state.vender.afip_information_id,
				afip_tipo_comprobante_id: this.$store.state.vender.afip_tipo_comprobante_id,
				incoterms: this.$store.state.vender.incoterms,
				forma_de_pago: this.$store.state.vender.forma_de_pago,
				permiso_existente: this.$store.state.vender.permiso_existente,
			}

			this.limpiar_vender()

			// El punto de venta y el tipo de comprobante vuelven a cero siempre, se haya facturado o no.
			this.limpiar_afip()

			this.setDefaultPaymentMethod(true)

			this.set_omitir_en_cuenta_corriente()

			this.set_default_articles()

			if (redirigir) {
				this.redirect_a_remito()
			}

			this.setTotal()

			if (online) {
				this.actualizar_cliente()
				this.facturar_venta(datos_afip)
			}

			this.$store.commit('vender/clear_sale_log')

		},

		/**
		 * @param {string} offline_uuid Identificador de este intento (ver guardar_venta()). Si no
		 *                              viene, se genera uno.
		 */
		guardar_venta_online(offline_uuid) {
			if (!preparar_fecha_de_venta(this)) return
			// También cubre llamados directos y artículos agregados por los chequeos previos.
			this.setTotal()
			const armado_cobro = this.$store.getters['vender/cobro_al_vender_armado']
			if (armado_cobro?.error) {
				this.$toast.error(armado_cobro.error)
				return
			}
			const pending = [...this.$store.state.vender.pending_attachments]
			const cobro_del_intento = armado_cobro?.filas || []
			// El timeout puede terminar otro día: el respaldo offline conserva este intento.
			let fecha_del_intento = {
				created_at_elegido: this.$store.state.vender.created_at,
				capturada_at: new Date().toISOString(),
			}

			if (!offline_uuid) {
				offline_uuid = generar_offline_uuid()
			}

			/*
				Foto de la sesión y del cliente de ESTE intento, tomada antes del POST (misión
				ventas-offline-ante-errores): un 503 de "sistema actualizando" desloguea en el interceptor
				ANTES de que corra el catch, y sin la foto la venta subiría a nombre del empleado que
				entre después. También es lo que ve el historial del modal "Offline".
			*/
			let foto_del_intento = {
				owner_id: this.owner_id,
				es_duenio: this.is_owner,
				cliente_nombre: this.$store.state.vender.client ? this.$store.state.vender.client.name : null,
			}

			this.$store.dispatch('vender/vender', {
				fecha_del_intento: fecha_del_intento,
				discounts: this.get_models_by_id('discount', this.discounts_id),
				surchages: this.get_models_by_id('surchage', this.surchages_id),
				offline_uuid: offline_uuid,
				cobro_al_vender: cobro_del_intento,
			})
			.then(res => {
				console.log('SE GUARDO VENTA')
				console.log(res)
				/*
					Aviso de exito, de contado o a cuenta corriente (ensayo de la prueba, ronda 3,
					12/11/2026): antes la de contado no decia nada --solo cambiaba «Venta N» chico al
					pie-- y la de c/c decia «Cliente actualizado». Va primero, antes de limpiar Vender:
					la venta ya esta guardada aunque lo de abajo falle (y si falla, el catch avisa que
					hay que mirar en Ventas).
				*/
				this.$toast.success('Venta guardada', {
					duration: 2500,
				})
				const sale = this.$store.state.vender.sale
				if (sale && sale.id && pending.length) {
					this.upload_pending_attachments(sale.id, pending)
				}
				this.resetear_vender()
			})
			.catch(err => {
				console.log(err)

				/*
					422 del límite de crédito (misión 160). Es la autoridad -la guarda de
					chequeos/limite_credito.js puede no haber tenido los datos-, así que abre el mismo
					modal con los números que calculó el backend y se corta acá: sin este return
					saldrían además los dos toasts genéricos de error encima del modal.
				*/
				if (err
					&& err.response
					&& err.response.status == 422
					&& err.response.data
					&& err.response.data.error_limite_credito) {

					this.$store.commit('vender/set_limite_credito_excedido', err.response.data.limite_credito)
					this.sonido_error()
					this.$bvModal.show('limite-credito-excedido')
					return
				}

				/*
					422 del cobro por QR de Mercado Pago (misión cobro-qr-mercado-pago): el cobro que viaja
					con la venta no sirve (no está pagado, ya tiene otra venta o es por otro total). La API
					no creó nada y su `message` ya dice qué hacer. El id del cobro queda en el store a
					propósito: el botón "Pago QR recibido" ofrece quitarlo de esta venta
					(CobrarConQr.vue). Se corta acá para no sumar el toast genérico.
				*/
				if (err
					&& err.response
					&& err.response.status == 422
					&& err.response.data
					&& err.response.data.cobro_qr_invalido) {

					this.sonido_error()
					this.$toast.error(err.response.data.message || 'El cobro por QR no corresponde a esta venta. Quitalo desde el botón "Pago QR recibido" y volvé a guardar.', {
						duration: 15000
					})
					return
				}

				/*
					🔴 Qué hacer con el error lo decide la regla pura de offline/sale_save_errors.js
					(decide_after_save_error). Los 422 de límite de crédito y de cobro QR ya se
					resolvieron arriba, con su return: acá llegan el resto.

					- `guardar_en_equipo` (misión ventas-offline-ante-errores, 10/12/2026): cualquier
					  problema que NO sea una decisión del negocio —sin respuesta, un 5xx, 408/425/429,
					  sesión vencida— guarda la venta en el equipo con el MISMO identificador que llevaba
					  este POST, y se sube sola cuando el servidor responda. Si el servidor ya la había
					  guardado (un 500 después del commit, un 504 del proxy), al subirla el backend
					  devuelve la que ya existe y no crea otra. Antes sólo caía acá el caso "sin
					  respuesta": un 500 con mensaje mostraba el texto y la venta se perdía (caso Hypermax).
					- `mensaje_del_back` (422 de la lista de precios, 409, etc.): solo ese mensaje.
					- `error_inesperado`: un error que NO es de axios (un TypeError en el .then de
					  arriba, DESPUES de que el POST ya guardo y el store ya commiteo la venta) no tiene
					  `response`: no se afirma que la venta no se guardó, se manda a mirar Ventas antes
					  de reintentar (un reintento después de los 5 segundos del deduplicado la duplica).
					- `error_generico`: con respuesta pero sin mensaje.
				*/
				let decision = decide_after_save_error(err)

				if (decision.accion === 'guardar_en_equipo') {

					/*
						Sin respuesta del servidor (misión ingreso-sin-internet, 23/10/2026): el sistema pasa
						a trabajar sin conexión y el mixin offline vuelve a preguntar por el servidor cada 30
						segundos. Con un error del servidor o de sesión NO se toca `auth.online`: el sondeo
						toma cualquier respuesta HTTP como "hay servidor" y dispararía a los 30 segundos una
						sincronización completa (re-descarga de artículos); con `auth.online` en true el
						reintento periódico ya sube la venta, respetando la pausa tras cada fallo.
					*/
					if (decision.motivo === 'sin_respuesta') {
						this.$store.commit('auth/set_online', false)
					}
					this.$toast.warning(save_on_device_toast(decision.motivo), {
						duration: 12000
					})
					this.guardar_venta_offline(offline_uuid, fecha_del_intento, {
						motivo: decision.motivo,
						detalle: short_error_detail(err),
						cliente_nombre: foto_del_intento.cliente_nombre,
						owner_id: foto_del_intento.owner_id,
						es_duenio: foto_del_intento.es_duenio,
					}, cobro_del_intento)
					return
				}

				this.sonido_error()

				if (decision.accion === 'mensaje_del_back') {

					this.$toast.error(err.response.data.message, {
						duration: 10000
					})

				} else if (decision.accion === 'error_inesperado') {

					this.$toast.error('Ocurrió un error inesperado al guardar. Fijate en Ventas si la venta quedó guardada antes de volver a intentar; si el problema sigue, recargá la página.', {
						duration: 15000
					})

				} else {

					this.$toast.error('Error al guardar venta', {
						duration: 10000
					})
				}
			})
		},

		/**
		 * Los adjuntos pendientes de Vender, en la forma en que se guardan con una venta sin
		 * conexión: `{article_id, file, observation}`.
		 *
		 * @returns {Array}
		 */
		adjuntos_para_guardar_en_el_equipo() {
			/** Copia de los adjuntos con solo lo que usa upload_pending_attachments(). */
			let adjuntos = []
			let pendientes = this.$store.state.vender.pending_attachments || []
			pendientes.forEach(att => {
				if (att && att.file) {
					adjuntos.push({
						article_id: att.article_id,
						file: att.file,
						observation: att.observation || '',
					})
				}
			})
			return adjuntos
		},

		async upload_pending_attachments(sale_id, pending_attachments) {
			const total = pending_attachments.length
			let uploaded = 0
			let errors = 0

			this.$toast.info(`Guardando ${total} archivo${total !== 1 ? 's' : ''} adjunto${total !== 1 ? 's' : ''}...`, { duration: 4000 })

			for (const att of pending_attachments) {
				const form = new FormData()
				form.append('sale_id', sale_id)
				form.append('article_id', att.article_id)
				form.append('file', att.file)
				form.append('observation', att.observation || '')
				try {
					await axios.post(
						env('VUE_APP_API_URL') + '/api/sale-article-attachment',
						form,
						{ headers: { 'Content-Type': 'multipart/form-data' } }
					)
					uploaded++
					if (total > 1) {
						this.$toast.info(`Adjuntos: ${uploaded}/${total} subidos`, { duration: 2000 })
					}
				} catch {
					errors++
				}
			}

			if (errors === 0) {
				this.$toast.success(`${total} archivo${total !== 1 ? 's' : ''} adjunto${total !== 1 ? 's' : ''} guardado${total !== 1 ? 's' : ''}`)
			} else {
				this.$toast.warning(`Se guardaron ${uploaded} de ${total} archivos adjuntos. ${errors} no se pud${errors !== 1 ? 'ieron' : 'o'} subir.`)
			}
		},

		/**
		 * Guarda la venta en el equipo (IndexedDB) para subirla cuando vuelva la conexión.
		 *
		 * @param {string} offline_uuid Identificador de este intento (ver guardar_venta()); si la
		 *                              venta cae acá después de un POST sin respuesta, es el mismo
		 *                              que llevaba ese POST. Si no viene, save_sale_offline()
		 *                              genera uno.
		 * @param {Object} fecha_del_intento Fechas del intento (ver guardar_venta_online()).
		 * @param {Object} datos_del_historial `{motivo, detalle, cliente_nombre, owner_id, es_duenio}`:
		 *                              por qué la venta quedó en el equipo y la foto de la sesión del
		 *                              intento. Va al historial local (save_sale_offline); no viaja al POST.
		 * @param {Array} [cobro_del_intento] Filas que llevaba el POST, si ya se intentó guardar en línea.
		 */
		guardar_venta_offline(offline_uuid, fecha_del_intento, datos_del_historial, cobro_del_intento) {
			if (!preparar_fecha_de_venta(this, fecha_del_intento)) return Promise.resolve()

			/*
				Doble Enter o doble clic en "Guardar venta" sin conexion: el camino con servidor tiene
				la guarda anti doble clic del backend, este no tiene ninguna, y la segunda pasada
				escribia la MISMA venta otra vez en el equipo (con otro identificador, asi que al
				volver internet subian dos). Se ignora la segunda mientras la primera se esta
				escribiendo. Variable del modulo y no del componente: el boton y el atajo de
				teclado pueden vivir en instancias distintas.

				Se mira aca y se prende recien antes de escribir (mas abajo): armar `sale_data` es
				sincronico, asi que entre las dos lineas no se cuela otra llamada, y si armarlo
				tirara un error la bandera no queda prendida para siempre.
			*/
			if (guardado_offline_en_curso) {
				console.log('Ya se esta guardando una venta sin conexion, se ignora la segunda')
				return Promise.resolve()
			}

			// La venta sin conexión se sube después con esta foto; el total debe corresponder
			// a sus renglones antes de escribirla en el equipo.
			this.setTotal()

			const armado_cobro = this.$store.getters['vender/cobro_al_vender_armado']
			if (!cobro_del_intento && armado_cobro?.error) {
				this.$toast.error(armado_cobro.error)
				return Promise.resolve()
			}
			const cobro_al_vender = cobro_del_intento || armado_cobro?.filas || []
			let sale_data = {
				save_afip_ticket: this.$store.state.vender.save_afip_ticket,
				items: this.$store.state.vender.items,
				client_id: this.$store.state.vender.client ? this.$store.state.vender.client.id : null ,
				discounts: this.get_models_by_id('discount', this.discounts_id),
				surchages: this.get_models_by_id('surchage', this.surchages_id),
				save_current_acount: this.$store.state.vender.save_current_acount,
				make_current_acount_pago: this.$store.state.vender.make_current_acount_pago,
				sale_type_id: this.$store.state.vender.sale_type_id,
				discounts_in_services: this.$store.state.vender.discounts_in_services,
				surchages_in_services: this.$store.state.vender.surchages_in_services,
				current_acount_payment_method_id: this.$store.state.vender.current_acount_payment_method_id,
				afip_information_id: this.$store.state.vender.afip_information_id,
				employee_id: this.$store.state.vender.employee_id,
				address_id: this.$store.state.vender.address_id,
				to_check: this.$store.state.vender.to_check,
				checked: this.$store.state.vender.checked,
				confirmed: this.$store.state.vender.confirmed,
				observations: this.$store.state.vender.observations,
				omitir_en_cuenta_corriente: this.$store.state.vender.omitir_en_cuenta_corriente,
				numero_orden_de_compra: this.$store.state.vender.numero_orden_de_compra,
				selected_payment_methods: this.$store.state.vender.selected_payment_methods,
				...(cobro_al_vender.length ? { cobro_al_vender } : {}),
				discount_percentage: this.$store.state.vender.discount_percentage,
				discount_amount: this.$store.state.vender.discount_amount,
				sub_total: this.$store.state.vender.sub_total,
				price_type_id: this.$store.state.vender.price_type ? this.$store.state.vender.price_type.id : null,
				total: this.$store.state.vender.total,
				seller_id: this.$store.state.vender.seller_id,
				cuota_id: this.$store.state.vender.cuota_id,
				cantidad_cuotas: this.$store.state.vender.cantidad_cuotas,
				// Prompt 266 (Fase 2, Capa 3): mismo valor que cantidad_cuotas, bajo el nombre que
				// espera SaleHelper::resolver_descuento_recargo_metodo_pago() (prompt 263) para poder
				// resolver server-side el descuento/recargo cuando el frontend no lo manda calculado.
				cuotas: this.$store.state.vender.cantidad_cuotas,
				cuota_descuento: this.$store.state.vender.cuota_descuento,
				cuota_recargo: this.$store.state.vender.cuota_recargo,
				monto_credito_real: this.$store.state.vender.monto_credito_real,
				caja_id: this.$store.state.vender.caja_id,
				afip_tipo_comprobante_id: this.$store.state.vender.afip_tipo_comprobante_id,
				/*
					Estos tres no son para POST /sale -- de los tres, el backend solo consume
					`incoterms`. Se guardan igual en IndexedDB porque cuando vuelva la conexion hay
					que emitir la factura de esta venta con EXACTAMENTE los mismos datos que habria
					usado el camino online, y `forma_de_pago` y `permiso_existente` viajan unicamente
					en el POST a afip-ticket: no se persisten en la tabla `sales`, asi que si no
					quedan aca no hay de donde recuperarlos despues. Solo los mira el comprobante
					tipo 8 (exportacion), pero se guardan siempre para que el camino offline y el
					online guarden lo mismo y nadie tenga que acordarse de esta excepcion.
				*/
				incoterms: this.$store.state.vender.incoterms,
				forma_de_pago: this.$store.state.vender.forma_de_pago,
				permiso_existente: this.$store.state.vender.permiso_existente,
				/*
					🔴 La moneda y la cotizacion tienen que viajar SI O SI desde que la venta offline
					se factura sola al volver la conexion.

					Sin estas dos, SaleController::store() cae a `moneda_id = 1` y la venta se
					persiste en pesos. Antes eso era feo pero inofensivo, porque esa venta no se
					facturaba nunca. Ahora termina en un comprobante ante ARCA con el importe
					equivocado, y eso solo se deshace con nota de credito.
				*/
				moneda_id: this.$store.state.vender.moneda_id,
				valor_dolar: this.$store.state.vender.valor_dolar,
				descuento: this.$store.state.vender.descuento,
				/*
					🔴 El total forzado tiene que viajar tambien por el camino offline, y por el
					mismo motivo que la moneda y la cotizacion de aca arriba: esta venta se
					guarda --y eventualmente se factura-- sola cuando vuelve la conexion, con lo
					que haya quedado en IndexedDB y nada mas.

					Si no queda aca, la venta se persiste con `total` forzado pero sin el campo
					que explica de donde sale ese numero: el comprobante pierde el renglon del
					ajuste y el prorrateo de AFIP no tiene por que escalar.
				*/
				forzar_total_monto: this.$store.state.vender.forzar_total_monto,
				fecha_entrega: this.$store.state.vender.fecha_entrega,
				/*
					Fecha elegida para la venta ('YYYY-MM-DD'). Tiene que viajar tambien por el camino
					offline: esta venta se guarda --y eventualmente se factura-- sola cuando vuelve la
					conexion, con lo que haya quedado en IndexedDB y nada mas. Sin esto, una venta
					fechada al mes pasado en un dia sin internet se subiria con la fecha del dia en que
					volvio la conexion.

					🔴 Va con el nombre `created_at_elegido` y NO `created_at` a proposito: la tabla
					`sales` de IndexedDB ya tiene un `created_at` propio --y hasta indexado-- que
					significa otra cosa (cuando se CAPTURO la venta estando sin internet, ver
					offline/sync_sales.js). Si esta fecha viajara como `created_at`, save_sale_offline()
					la pisaria con el momento de la captura y sync_pending_sales() la borraria antes del
					POST. sync_pending_sales() se encarga de mapearla a `created_at` en el cuerpo del
					POST, que es el nombre que espera SaleController::store().
				*/
				created_at_elegido: fecha_del_intento ? fecha_del_intento.created_at_elegido : this.$store.state.vender.created_at,
				capturada_at: fecha_del_intento ? fecha_del_intento.capturada_at : undefined,
				observations_ocultas: this.$store.state.vender.observations_ocultas,
				dias_alerta_venta_no_cobrada_personalizado: this.$store.state.vender.dias_alerta_venta_no_cobrada_personalizado,

				/*
					🔴 Estas diez claves tienen que ser LAS MISMAS que manda el POST online
					(store/vender/vender.js, action vender). La venta offline se guarda con lo que
					quedo en IndexedDB y nada mas, y SaleController::store las lee igual venga de
					donde venga. Faltaban, y el back las defaulteaba: discount_stock e iva_aplicado
					volvian a 1 aunque el vendedor los hubiera apagado; aplicar_recargos_directo_a_
					items quedaba null y getTotalSale volvia a sumar los recargos al recalcular;
					puntos_canjeados no viajaba y PuntosCanjeHelper::aplicar salia sin descontarlos,
					con el total YA neteado por el front --el cliente cobraba el descuento y
					conservaba los puntos--; sale_status_id, price_description, send_mail y el log
					se perdian. Si se agrega una clave al POST online, va tambien aca.

					La fecha elegida para la venta se sumo el 22/9/2026 y esta mas arriba, al lado de
					fecha_entrega, para no separarla de la otra fecha. Viaja como
					`created_at_elegido` y sync_pending_sales() la renombra a `created_at` en el POST:
					el motivo esta explicado alla arriba.
				*/
				aplicar_recargos_directo_a_items: this.$store.getters['vender/recargos_en_precios_efectivos'] ?? this.$store.state.vender.aplicar_recargos_directo_a_items,
				// El flag EFECTIVO, igual que el POST online (store/vender/vender.js): ahi esta el porque.
				aplicar_descuentos_directo_a_items: this.$store.getters['vender/descuentos_en_precios_efectivos'] ? 1 : 0,
				puntos_canjeados: this.$store.state.vender.puntos_canjeados,
				descuento_puntos: this.$store.state.vender.descuento_puntos,
				sale_status_id: this.$store.state.vender.sale_status_id,
				discount_stock: this.$store.state.vender.discount_stock,
				// "Entregar por remitos" (extension remitos_entregas): solo viaja prendido, como en el POST online.
				uses_delivery_notes: this.$store.state.vender.uses_delivery_notes ? 1 : undefined,
				iva_aplicado: this.$store.state.vender.iva_aplicado,
				// "Sumar IVA a los artículos sin IVA": mismo dato que el POST online (store/vender/vender.js)
				iva_en_articulos_sin_iva: this.$store.state.vender.iva_en_articulos_sin_iva,
				price_description: JSON.stringify(this.$store.state.vender.total_description),
				send_mail: this.$store.state.vender.send_mail,
				log: this.$store.state.vender.sale_log,
				offline_uuid: offline_uuid,
				/*
					Cobro con el QR de Mercado Pago ya pagado (misión cobro-qr-mercado-pago, 26/10/2026),
					la misma clave que el POST online (store/vender/vender.js). El caso real: Mercado
					Pago confirmó el pago, el POST de la venta se quedó sin respuesta y la venta cayó acá.
					Sin esta clave, al subirla el cobro quedaría pagado y suelto, sin su venta.
				*/
				mercado_pago_qr_cobro_id: this.$store.state.vender.mercado_pago_qr_cobro_id,
				/*
					Adjuntos de los renglones (misión ingreso-sin-internet, 23/10/2026). El camino con
					servidor los sube DESPUÉS de crear la venta, con el id que devuelve; acá ese id
					todavía no existe, y limpiar Vender los borraba: se perdían sin aviso. Se guardan
					los archivos con la venta (IndexedDB guarda File/Blob tal cual) y
					sync_pending_sales() los sube apenas el servidor confirma la venta. Solo los
					campos que usa la subida: el resto (vistas previas) no sirve después.
				*/
				adjuntos_pendientes: this.adjuntos_para_guardar_en_el_equipo(),
			}

			/*
				🔴 Limpiar Vender SOLO si la venta quedo escrita en el equipo. Antes, si IndexedDB
				fallaba (cuota llena, ventana privada, la base cerrada por una pestaña con una version
				nueva), el error se escapaba sin aviso: no salia el toast de "guardada" pero tampoco
				uno de error, y el vendedor no tenia forma de saber que esa venta no existia en
				ningun lado. Ahora se avisa y la venta queda en pantalla para no perderla.
			*/
			guardado_offline_en_curso = true
			return this.save_sale_offline(sale_data, datos_del_historial)
			.then(() => {
				guardado_offline_en_curso = false
				/*
					"Imprimir" de Vender imprime la ultima venta confirmada por el servidor
					(vender.sale y, si no, ultima_venta_sesion). Despues de una venta sin conexion esa
					es la venta ANTERIOR: el vendedor le daba al cliente el comprobante de otra venta.
					Una venta guardada en el equipo todavia no tiene comprobante, asi que se deja sin
					venta para imprimir hasta la proxima que guarde el servidor.
				*/
				this.$store.commit('vender/setSale', null)
				this.$store.commit('vender/set_ultima_venta_sesion', null)
				/*
					La venta YA esta en el equipo. Si limpiar Vender falla (un catalogo vacio sin
					conexion, por ejemplo), eso no puede caer en el catch de abajo, que le diria al
					vendedor que no se guardo y lo llevaria a cargarla de nuevo: dos ventas.
				*/
				try {
					// Con `cancelada` el usuario ya se fue a otra pantalla: se limpia sin redirigirlo a Vender.
					this.resetear_vender(false, !(datos_del_historial && datos_del_historial.motivo === 'cancelada'))
				} catch (err) {
					console.log('La venta quedo guardada en el equipo pero no se pudo limpiar Vender', err)
					this.$toast.warning('La venta quedó guardada en este equipo, pero la pantalla no se pudo limpiar: tocá "Limpiar" antes de cargar la siguiente. No la vuelvas a guardar.', {
						duration: 15000
					})
				}
			})
			.catch(err => {
				guardado_offline_en_curso = false
				console.log('No se pudo guardar la venta sin conexion', err)
				this.sonido_error()
				this.$toast.error('No se pudo guardar la venta en este equipo. La venta sigue en pantalla: no la limpies y volvé a intentar; si sigue fallando, anotala a mano.', {
					duration: 20000
				})
			})

		}
		
	}
}
