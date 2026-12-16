import start_methods from '@/mixins/start_methods'
import vender_set_total from '@/mixins/vender_set_total'
import set_price_type from '@/mixins/vender/price_types'
import set_employee_vender from '@/mixins/set_employee_vender'
/*
	Los dos defaults que limpiar_vender tiene que volver a aplicar por su cuenta. Se
	importan aca, y no se asume que los tenga el componente que llama, justamente porque
	limpiar_vender lo llaman lugares muy distintos: el boton Limpiar, guardar una venta,
	cancelar la edicion de una venta previa y guardar un presupuesto.
*/
import omitir_en_cuenta_corriente from '@/mixins/vender/omitir_en_cuenta_corriente'
import default_articles from '@/mixins/vender/default_articles'
import deteccion_combos from '@/mixins/vender/deteccion_combos'
/*
	El metodo de pago por defecto tambien se re-aplica ACA (ver el bloque de abajo). El mixin no
	tiene hooks; su unico `data` (el contador de reintentos) ya lo declaran default_articles y
	mixins/vender.js con el mismo nombre y el mismo valor.
*/
import default_payment_method from '@/mixins/vender/default_payment_method'
/*
	limpiar_item() vacia el codigo de barras, el buscador por nombre y la cantidad pendiente, y
	devuelve el foco a la primera entrada de articulos. Se importa aca, y no se asume que lo tenga el
	componente que llama, por la misma razon que los defaults de arriba.
*/
import limpiar_item_vender from '@/mixins/vender/limpiar_item_vender'
export default {
	mixins: [start_methods, vender_set_total, set_price_type, set_employee_vender, omitir_en_cuenta_corriente, default_articles, deteccion_combos, default_payment_method, limpiar_item_vender],
	computed: {
		discounts() {
			return this.$store.state.discount.models
		},
		surchages() {
			return this.$store.state.surchage.models
		},
	},
	methods: {
		/*
			Ojo: limpiar_vender NO debe tocar vender/ultima_venta_sesion.
			Ese campo tiene que sobrevivir a limpiar la venta y a salir del modulo,
			para que el footer siga ofreciendo imprimir o mandar el comprobante de
			la ultima venta hecha en la sesion. Se limpia solo al refrescar la pagina.
		*/
		limpiar_vender() {
			console.log('limpiar_vender')
			
			/*
				Estas dos son ahora la unica senal de que se dejo de editar una venta previa: el
				indice posicional que habia aca era codigo muerto de la navegacion anterior/siguiente.
			*/
			this.$store.commit('vender/previus_sales/set_abriendo_venta_previa', false)
			this.$store.commit('vender/previus_sales/setPreviusSale', {})
			this.$store.commit('vender/setToCheck', 0)
			this.$store.commit('vender/setChecked', 0)
			this.$store.commit('vender/setConfirmed', 0)
			this.$store.commit('vender/setItems', [])

			this.$store.commit('vender/set_descuento', null)

			/*
				🔴 El total forzado se limpia JUNTO al descuento, no aparte.

				Por acá pasan los cuatro caminos que terminan una venta --el boton Limpiar,
				guardar la venta, cancelar la edicion de una venta previa y guardar un
				presupuesto-- y el setTotal() de mas abajo es el que arma el total del remito
				vacio. Un monto que le sobreviva a la venta anterior se le aplica a la venta
				SIGUIENTE, que es de otro cliente y de otro importe: el vendedor veria un total
				12 pesos mas barato sin haber pedido nada.
			*/
			this.$store.commit('vender/set_forzar_total_monto', null)

			this.$store.commit('vender/setDiscountsId', [])
			this.$store.commit('vender/setSurchagesId', [])
			// Los que había prendido solo el cliente: la venta siguiente arranca sin cliente.
			this.$store.commit('vender/set_ajustes_auto_del_cliente', null)
			this.$store.commit('vender/set_ajustes_pendientes_del_cliente', null)

			this.$store.commit('vender/reset_cobro_al_vender')
			this.$store.commit('vender/setClient', null)
			this.$store.commit('vender/setReturnedItems', [])
			this.$store.commit('vender/setSaveNotaCredito', 0)
			this.$store.commit('vender/setNotaCreditoDescription', '')
			// this.$store.commit('vender/setTotal')
			this.$store.commit('vender/setObservations', '')
			this.$store.commit('vender/setObservationsOcultas', '')
			this.$store.commit('vender/setGuardarComoPresupuesto', 0)
			this.$store.commit('vender/setBudget', null)

			/*
				La lista con la que salio la venta que se esta cerrando. Se guarda ANTES de
				limpiarla porque mas abajo, si setPriceType() no puede resolver otra, se vuelve a
				poner esta: ver el bloque de despues de this.setPriceType().
			*/
			let lista_de_precios_anterior = this.$store.state.vender.price_type

			this.$store.commit('vender/setPriceType', null)
			this.$store.commit('vender/set_numero_orden_de_compra', '')
			this.$store.commit('vender/set_omitir_en_cuenta_corriente', 0)

			this.$store.commit('vender/set_dias_alerta_venta_no_cobrada_personalizado', null)
			
			this.$store.commit('vender/setSelectedPaymentMethods', [])

			this.$store.commit('vender/set_modal_payment_methods', [])

			// La nueva venta empieza sin medio ni reparto confirmados por el cajero.
			this.$store.commit('vender/set_medio_de_pago_expreso_id', 0)
			this.$store.commit('vender/set_reparto_confirmado_firma', '')

			/*
				🔴 El cobro de un presupuesto (mision presupuesto-contado-o-cuenta-corriente,
				1/10/2026) tambien se limpia ACA, no solo cuando el guardado sale bien.

				Un presupuesto "de contado" deja en el store cuatro cosas que una venta nunca
				deberia heredar: el reparto de metodos de pago (los dos de arriba), el
				"omitir en cuenta corriente" en 1 (mas abajo se vuelve a poner en 0 y despues en el
				default del comercio) y la marca de que el modal de reparto lo abrio el cartel del
				presupuesto. Si esa marca sobreviviera, el "Listo" del boton verde de la venta
				SIGUIENTE --de otro cliente-- guardaria un presupuesto en vez de cerrar el modal.
				Es la misma clase de fuga entre ventas del defecto A del 9/9/2026
				(aplicar_recargos_directo_a_items): un valor que se prende para un comprobante y
				nadie apaga al salir.
			*/
			this.$store.commit('vender/set_budget_cobro_pendiente', false)

			this.$store.commit('vender/setDiscountsInServices', 0)
			this.$store.commit('vender/setSurchagesInServices', 0)

			/*
				🔴 Va JUNTO a los dos de arriba, y no es opcional desde que
				set_datos_para_actualizar_en_vender() lo restaura al abrir una venta o un
				presupuesto: hasta entonces el flag solo llegaba a 1 si el operador tildaba el
				toggle a mano, asi que no limpiarlo no se notaba.

				Ahora se prende con solo ABRIR una venta guardada con la opcion activa. Si de ahi
				se sale --cancelando o guardando, las dos pasan por aca-- el flag quedaba en 1
				para la venta SIGUIENTE, que es de otro cliente y nadie pidio nada: sus recargos
				se meterian adentro del precio de cada articulo y no saldrian discriminados ni en
				el comprobante ni en la factura de AFIP. El auto-apagado de Surchages.vue no
				alcanza para taparlo, porque limpiar_vender commitea setSurchagesId derecho al
				store y no por el setter del componente.
			*/
			this.$store.commit('vender/set_aplicar_recargos_directo_a_items', 0)

			/*
				🔴 Y el de comprobante LEGADO (mision recargos-en-precios-editable, 28/9/2026) va con
				el, por el mismo motivo: set_datos_para_actualizar_en_vender() lo prende con solo
				ABRIR una venta o un presupuesto guardado con la opcion activa antes de que los
				renglones registraran su precio sin recargos. Si sobreviviera a limpiar_vender, la
				venta SIGUIENTE -nueva, de otro cliente- arrancaria con los recargos y la opcion
				bloqueados en Surchages.vue sin ningun motivo.
			*/
			this.$store.commit('vender/set_recargos_en_precios_sin_registro', false)

			/*
				🔴 Y el de DESCUENTOS adentro del precio (mision descuentos-aplicar-al-precio-del-articulo,
				8/10/2026) va con los dos de arriba, por el mismo motivo: set_datos_para_actualizar_en_vender()
				lo prende con solo ABRIR una venta o un presupuesto guardado con la opcion activa. Si
				sobreviviera a limpiar_vender, la venta SIGUIENTE -nueva, de otro cliente- arrancaria con
				los descuentos metidos en el precio de cada articulo, sin discriminar en el comprobante,
				y sin que nadie lo haya pedido. Mismo defecto A del 9/9/2026.
			*/
			this.$store.commit('vender/set_aplicar_descuentos_directo_a_items', 0)

			/*
				🔴 Y el LEGADO de descuentos, que set_datos_para_actualizar_en_vender() calcula al abrir un
				comprobante: si sobreviviera, la venta SIGUIENTE arrancaria con los descuentos bloqueados, el
				pie sin restarlos y el flag en 1 sin que nadie lo haya pedido.
			*/
			this.$store.commit('vender/set_descuentos_en_precios_sin_registro', false)

			this.$store.commit('vender/set_omitir_en_cuenta_corriente', 0)
			
			// El vendedor vuelve al del empleado logueado (su "Perfil de Vendedor"), o a 0 si no tiene
			this.setSellerVender()

			this.$store.commit('vender/set_fecha_entrega', null)

			// Limpiar inicia otra venta y libera la fecha manual del comprobante anterior.
			this.$store.commit('vender/iniciar_fecha_automatica')

			this.$store.commit('vender/set_moneda_id', 1)

			/*
				🔴 Tres valores que sobrevivian de un comprobante al siguiente porque nadie los
				limpiaba aca (auditoria del modulo, 17/9/2026):

				- valor_dolar: Moneda.vue lo inicializa con owner.dollar SOLO al montarse y SOLO si
				  es null, y abrir una venta para editarla lo pisa con la cotizacion guardada en
				  ESA venta. Despues de editar una venta en dolares a 900, la siguiente cotizaba a
				  900 aunque el dueño tuviera 1.400; y si la editada lo tenia en null, la siguiente
				  cotizaba con null (un articulo con cost_in_dollars salia en $0). El POST lo manda,
				  el back lo guarda pelado y la factura en USD lo usa. Mismo criterio que
				  Moneda.vue::iniciar_dolar(): la cotizacion del dueño, o null si no tiene.
				- address_id: se restaura como al loguearse (user.address_id o la cookie:
				  start_methods::init_vender_address_id) en vez de quedarse con la sucursal del
				  comprobante editado. La caja por defecto sale de la COOKIE (cajas.js,
				  set_caja_por_defecto), asi que sucursal y cookie tienen que volver a coincidir:
				  con la sucursal de otra venta en el store y la cookie en la original, el stock se
				  descontaba de un deposito y la caja era la del otro. Primero 0, para que una
				  cuenta sin sucursal configurada ni cookie no arrastre la anterior.
				- send_mail: tildado en la venta anterior (o restaurado por la edicion), quedaba
				  tildado para la siguiente y el mail al cliente salia sin que nadie lo pidiera.
			*/
			this.$store.commit('vender/set_valor_dolar', this.owner && this.owner.dollar ? Number(this.owner.dollar) : null)

			this.$store.commit('vender/setAddressId', 0)
			if (this.user) {
				this.init_vender_address_id()
			}

			this.$store.commit('vender/set_send_mail', 0)

			this.$store.commit('vender/set_sale_status_id', 0)

			// Al limpiar vender, discount_stock vuelve al valor por defecto (true)
			this.$store.commit('vender/set_discount_stock', 1)
			// Y "Entregar por remitos" (extension remitos_entregas) vuelve a apagado
			this.$store.commit('vender/set_uses_delivery_notes', 0)
			// Al limpiar vender, iva_aplicado vuelve al valor por defecto (true)
			this.$store.commit('vender/set_iva_aplicado', 1)
			// Y "Sumar IVA a los artículos sin IVA" vuelve a apagado (precios tal cual el listado)
			this.$store.commit('vender/set_iva_en_articulos_sin_iva', 0)

			this.$store.commit('vender/clearPendingAttachments')
			this.$store.commit('vender/setSaleAttachments', [])

			/*
				El aviso de "limite de credito excedido" de la venta que se esta cerrando no tiene por
				que sobrevivirle: si quedara en el store, el modal (LimiteCreditoExcedido.vue) se abriria
				con el cliente y el monto de OTRA venta. Vuelve a su valor inicial, null: el modal ya lo
				lee con `|| {}`.
			*/
			this.$store.commit('vender/set_limite_credito_excedido', null)

			/*
				El cobro por QR de Mercado Pago es de ESTA venta (misión cobro-qr-mercado-pago,
				26/10/2026). Se apaga acá, y solo acá: si el guardado falla, el id tiene que seguir en el
				store para que "Guardar venta" lo vuelva a mandar (el pago ya se cobró). Que vuelva a
				null es además la señal con la que el modal "Esperando el pago" sabe que la venta quedó
				guardada (CobroQrMercadoPago.vue).
			*/
			this.$store.commit('vender/setMercadoPagoQrCobroId', null)
			this.$store.commit('vender/set_mercado_pago_qr_cobro_en_curso', null)
			/*
				El punto de venta que puso el QR es de ESTA venta (misión punto-venta-por-qr): se repone el de
				la foto. Sin foto, al menos se saca el origen 'qr', que si no dejaría apagada la elección por
				método de pago en la venta siguiente.
			*/
			if (this.$store.state.vender.afip_information_origen == 'qr') {
				let foto = this.$store.state.vender.mercado_pago_qr_foto_del_pago
				if (foto && typeof foto.afip_information_id != 'undefined') {
					this.$store.commit('vender/setAfipInformationId', foto.afip_information_id)
					this.$store.commit('vender/set_afip_information_origen', foto.afip_information_origen)
					this.$store.commit('vender/set_afip_tipo_comprobante_id', foto.afip_tipo_comprobante_id)
				} else {
					this.$store.commit('vender/set_afip_information_origen', '')
				}
			}
			/* La foto del cobro anterior al QR es de esta venta: la siguiente arranca con sus defaults */
			this.$store.commit('vender/set_mercado_pago_qr_foto_del_pago', null)

			/*
				Remito nuevo, deteccion de combos en cero: se descarta la espera pendiente y se
				olvidan los combos que el vendedor rechazo en la venta anterior.
			*/
			this.limpiar_deteccion_de_combos()

			// this.$store.commit('vender/set_caja_id', 0)
			
			// this.$store.commit('vender/set_afip_tipo_comprobante_id', 0)

			/*
				AFIP (punto de venta, tipo de comprobante, forma de pago, permiso existente e
				incoterms) NO se limpia aca sino en limpiar_afip() (guardar_venta/facturar.js), que
				corre despues de guardar una venta y al cancelar la edicion de una venta previa.
				Los cinco van juntos porque el select de incoterms solo existe con el tipo en 8:
				limpiar uno solo de ellos desde aca dejaria la pantalla y el store desparejos.
			*/

			this.setTotal()

			// this.checkAddressCookie()

			this.limpiar_descuentos()

			this.limpiar_recargos()

			this.limpiar_cuotas()

			this.setEmployeeVender()

			this.setPriceType()

			/*
				🔴 Si la cuenta vende con listas y setPriceType() no pudo resolver ninguna, la venta
				nueva se queda con la lista de la venta anterior, no con null.

				setPriceType() no commitea nada cuando el catalogo de listas esta vacio, y el
				commit de null de mas arriba ya corrio: hasta esta mision, ese par dejaba la venta
				siguiente SIN lista, con el selector oculto (se dibujaba solo si habia una lista) y
				cada articulo preciado con su precio base. En Trama el precio base es costo + IVA
				--todo el margen vive en las listas-- y asi salieron 24 ventas en 60 dias, siete de
				ellas seguidas el 10/9/2026 en la misma sesion de un empleado: el catalogo no habia
				llegado al arrancar y la primera venta que se limpio arrastro el null a todas las
				demas. La lista anterior es la que ese mismo vendedor acababa de usar, asi que es
				lo mas cercano a lo que espera; y si tampoco hay anterior, el chequeo del guardado
				(chequeos/price_type.js) frena la venta con el aviso.
			*/
			if (
				this.requiere_lista_de_precios()
				&& !this.$store.state.vender.price_type
				&& lista_de_precios_anterior
				&& lista_de_precios_anterior.id
			) {
				this.$store.commit('vender/setPriceType', lista_de_precios_anterior)
			}

			/*
				Los defaults se aplican ACA y no solo en el created() de la vista.

				Los commits de arriba dejaron la venta nueva con omitir_en_cuenta_corriente
				en 0 y sin los articulos por defecto. Antes eso se curaba solo: el operador
				salia del modulo, volvia, y el created() re-aplicaba todo. Con la bandera ya
				no: en cuanto el operador toca cualquier cosa (escanear un articulo, elegir
				un cliente) la bandera se prende y el created() no vuelve a aplicar nada.

				El caso que hace que esto importe: un comercio con siempre_omitir_en_cuenta_
				corriente terminaria registrando la venta en la cuenta corriente del cliente
				contra su propia configuracion, sin que nada avise.

				Los dos metodos son idempotentes — set_default_articles chequea
				ya_esta_en_los_articulos_para_vender antes de agregar — asi que no molesta
				que los llamadores que ya los invocan (guardar_venta) los repitan.

				La caja por defecto se resuelve al cambiar el medio de pago.
			*/
			this.set_omitir_en_cuenta_corriente()
			this.set_default_articles()

			/*
				🔴 El metodo de pago por defecto se re-aplica aca, y no solo en resetear_vender y
				cancelPreviusSale (que lo siguen haciendo; es idempotente). Los otros dos caminos
				que terminan un comprobante --guardar un presupuesto y el boton Limpiar-- solo
				llaman a limpiar_vender, y como abrir un presupuesto para editarlo deja el metodo
				en 0 (un presupuesto no lleva metodo), la venta siguiente arrancaba en "Seleccione
				metodo de pago". Con check_payment_methods prendido eso es un freno visible; antes
				era una venta cobrada sin metodo ni movimiento de caja.
			*/
			this.setDefaultPaymentMethod(true)
			if (this.exigir_eleccion_medio_pago) {
				// La próxima venta todavía no tiene método para resolver su caja.
				this.$store.commit('vender/set_caja_id', 0)
			}

			/*
				🔴 Lo que el vendedor dejo TIPEADO en los buscadores tambien se vacia: la venta nueva
				tiene que quedar como entrando al modulo por primera vez. Hasta el 8/10/2026 limpiar
				solo vaciaba el store, y un documento escrito en el buscador de cliente (elegido o no)
				o un codigo a medias en la cabecera de articulos sobrevivian a la venta anterior.

				- limpiar_buscador_de_cliente(): el texto vive en el `query` local del buscador, que no
				  depende del cliente del store; un watcher sobre el cliente no alcanza, porque si el
				  vendedor tipeo un documento y no eligio a nadie el cliente pasa de null a null.
				- limpiar_item(): codigo de barras, buscador por nombre, cantidad pendiente y el item de
				  la cabecera, y deja el foco en la primera entrada de articulos. Idempotente: los
				  llamadores que ya lo invocan (agregar un articulo) pueden repetirlo sin efecto. Necesita
				  el dueño para saber si se pide la cantidad; sin usuario no hay Vender que limpiar.
			*/
			this.limpiar_buscador_de_cliente()

			if (this.owner) {
				this.limpiar_item()
			}

			/*
				Va ultima a proposito: setPriceType() y el resto de los commits de arriba
				prenden la bandera. Si el apagado no fuera lo ultimo, la venta nueva quedaria
				marcada como ya inicializada y no recibiria sus valores por defecto al volver
				a entrar al modulo.
			*/
			this.$store.commit('vender/set_venta_en_curso_inicializada', false)
		},
		limpiar_descuentos() {

			this.discounts.forEach(discount => {
				if (discount.deleted_at) {
					this.$store.commit('discount/setDelete', discount)
					this.$store.commit('discount/delete')
				} else if (discount.updated_percentage) {
					discount.percentage = discount.updated_percentage
					discount.updated_percentage = null
				}
			})

		},
		limpiar_recargos() {

			this.surchages.forEach(surchage => {
				if (surchage.deleted_at) {
					this.$store.commit('surchage/setDelete', surchage)
					this.$store.commit('surchage/delete')
				} else if (surchage.updated_percentage) {
					surchage.percentage = surchage.updated_percentage
					surchage.updated_percentage = null
				}
			})

		},
		limpiar_cuotas() {
			this.$store.commit('vender/set_cuota_id', 0)
			this.$store.commit('vender/set_cantidad_cuotas', null)
			this.$store.commit('vender/set_cuota_descuento', null)
			this.$store.commit('vender/set_cuota_recargo', null)
		},
		/**
		 * Vacia lo tipeado en el buscador de cliente de Vender (`#select_client_vender`).
		 *
		 * Con setInputValueSync y no con un `input.value = ''` suelto: el input es de
		 * common-vue/components/search/Index.vue y esta controlado por v-model sobre su `query`, asi
		 * que sin avisarle a Vue el proximo render lo vuelve a llenar (ver el comentario de ese
		 * template). Elegir un cliente tampoco borra `query`, por eso no alcanza con setClient(null).
		 *
		 * Si el input no esta en el DOM (el cliente no se puede cambiar, o el diseño de Vender no
		 * trae ese campo) no hay nada que vaciar: no reintenta.
		 *
		 * @returns {void}
		 */
		limpiar_buscador_de_cliente() {
			let input = document.getElementById('select_client_vender')

			if (input) {
				this.setInputValueSync(input, '')
			}
		},
	}
}
