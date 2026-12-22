import { instalar_guardia_cotizaciones } from '@/utils/guardia_cotizaciones_articulos'
import { copiar_cotizacion } from '@/utils/cotizacion_por_articulo'
import { estado_de_iva, flag, precio_del_item_incluye_iva } from '@/utils/iva_en_vender'
import { tasa_de_neto_tipeado } from '@/utils/precios_sin_iva_en_vender'
import vender_mixin from '@/mixins/vender'
import limpiar_vender from '@/mixins/vender/limpiar_vender'

/*
	Id del cartel "¿Pasar a la cuenta corriente?" (components/vender/modals/budget-cobro/Index.vue).
	Se exporta para que el cartel y quien lo abre usen el mismo y no se desfasen.
*/
export const ID_MODAL_COBRO_DEL_PRESUPUESTO = 'budget-cobro-modal'

/*
	Id del modal de reparto de metodos de pago de Vender, el mismo que abre el boton verde de una
	venta (components/vender/modals/payment-methods/Index.vue).
*/
export const ID_MODAL_REPARTO_DE_PAGOS = 'payment-method-modal'

export default {
	mixins: [vender_mixin, limpiar_vender],
	data() {
		return {
			/*
				Lo que tenia la venta en curso en el instante en que el vendedor contesto el cartel
				"¿Pasar a la cuenta corriente?", antes de que la respuesta lo cambie. null = no hay
				ninguna pregunta en curso.

				Sirve para dos cosas: volver la pantalla a como estaba si el vendedor cancela el
				reparto o si el guardado falla (deshacer_cobro_del_presupuesto), y devolverle la caja
				a la venta siguiente cuando el guardado sale bien (cerrar_cobro_del_presupuesto).

				Vive en la instancia que guarda --el cartel, que se monta UNA sola vez--, no en el
				store: BtnGuardar se monta en mas de un lugar y cada copia de este mixin tiene su
				propio data, pero solo el cartel llega a llenarlo.
			*/
			cobro_previo_al_presupuesto: null,
		}
	},
	computed: {
		client() {
			return this.$store.state.vender.client
		},
		budget() {
			return this.$store.state.vender.budget
		},
		total() {
			return this.$store.state.vender.total
		},
		address_id() {
			return this.$store.state.vender.address_id
		},
		moneda_id() {
			return this.$store.state.vender.moneda_id
		},
		observations() {
			return this.$store.state.vender.observations
		},
		discounts_id() {
			return this.$store.state.vender.discounts_id
		},
		discounts() {
			return this.$store.state.discount.models
		},
		surchages_id() {
			return this.$store.state.vender.surchages_id
		},
		omitir_en_cuenta_corriente() {
			return this.$store.state.vender.omitir_en_cuenta_corriente
		},
		surchages() {
			return this.$store.state.surchage.models
		},
		items() {
			return this.$store.state.vender.items 
		},
		price_type() {
			return this.$store.state.vender.price_type
		},
		valor_dolar() {
			return this.$store.state.vender.valor_dolar
		},
		/* Monto con signo del total forzado (extension forzar_total) */
		forzar_total_monto() {
			return this.$store.state.vender.forzar_total_monto
		},
		articles() {
			return this.items.filter(item => item.is_article)
		},
		services() {
			return this.items.filter(item => item.is_service)
		},
		promocion_vinotecas() {
			return this.items.filter(item => item.is_promocion_vinoteca)
		},
		/*
			🔴 Sin este computed, un combo cargado en VENDER con "Guardar como presupuesto" tildado
			rompia el guardado con un 500. El combo entra igual al remito (el unico chequeo que mira
			guardar_como_presupuesto es el de stock) y SI suma a this.total, que viaja en el payload
			(vender_set_total.js, bucket total_combos). Pero la clave `combos` no se mandaba, asi que
			BudgetHelper::getTotal() recalculaba sin el combo, le daba una diferencia mayor a 3 y
			rechazaba con "El total del presupuesto no corresponde con los productos ingresados".
			O sea que el vendedor no veia "el combo no se guardo": veia un total descuadrado que no
			explicaba nada.
		*/
		combos() {
			return this.items.filter(item => item.is_combo)
		},
	},
	methods: {
		/**
		 * Punto de entrada de "Guardar presupuesto": el boton de la barra inferior y el atajo de
		 * teclado (que hace click sobre ese mismo boton) terminan aca.
		 *
		 * 🔴 YA NO GUARDA: abre el cartel "¿Pasar a la cuenta corriente?" y el guardado de verdad
		 * (guardar_presupuesto_ahora) lo dispara la respuesta. Va aca y no en el boton para que
		 * ningun camino --click, atajo, un llamador futuro-- se salte la pregunta.
		 *
		 * El cartel se monta UNA sola vez, en views/Vender.vue: BtnGuardar se monta en mas de un
		 * lugar (la barra inferior y el bloque del total) y un id de modal repetido rompe.
		 * Este metodo solo le pide que se abra, por id.
		 *
		 * 🔴 No hace nada mientras el reparto de metodos de pago de ESTE presupuesto esta abierto
		 * (la marca `budget_cobro_pendiente` prendida). El atajo de teclado de guardar es un listener
		 * global (views/Vender.vue, fase de captura) que hace click sobre el boton sin mirar que
		 * modales hay abiertos: con el reparto en pantalla abria el cartel ENCIMA, y contestarlo
		 * pisaba el reparto a medias. El guard esta aca, en el unico embudo, y no en el handler del
		 * atajo (mixins/vender/keyboard_shortcuts.js), para que lo cubra tambien el click de otros
		 * llamadores. Con el cartel ya abierto no hace falta nada: `show` de un modal visible es un
		 * no-op.
		 *
		 * La marca sola no alcanza como prueba de que el reparto esta a la vista: si alguna vez
		 * quedara prendida sin modal, "Guardar presupuesto" no haria nada y sin ningun aviso. Por eso
		 * se mira ademas que `payment-method-modal` exista en el DOM (un b-modal no estatico solo
		 * existe mientras esta visible o animandose); si no esta, la marca se descarta y se sigue.
		 */
		guardar_presupuesto() {
			if (this.$store.state.vender.budget_cobro_pendiente) {
				if (document.getElementById(ID_MODAL_REPARTO_DE_PAGOS)) {
					return
				}

				this.$store.commit('vender/set_budget_cobro_pendiente', false)
			}

			this.$bvModal.show(ID_MODAL_COBRO_DEL_PRESUPUESTO)
		},
		/**
		 * Guarda el presupuesto con lo que ya quedo en el store despues de la respuesta del cartel
		 * (omitir en cuenta corriente, reparto de metodos de pago y total). Lo llama el cartel:
		 * directo con "Sí", y con "No" cuando el vendedor termina el reparto ("Listo").
		 */
		guardar_presupuesto_ahora() {
			this.$store.commit('auth/setMessage', 'Guardando Presupuesto')
			this.$store.commit('auth/setLoading', true)
			if (this.budget) {
				this.actualizar()
			} else {
				this.crear()
			}
		},

		/**
		 * Foto de lo que tiene la venta en curso, tomada ANTES de aplicar la respuesta del cartel.
		 * Las referencias se guardan tal cual: el store reemplaza estos arreglos, no los muta.
		 */
		recordar_cobro_previo_al_presupuesto() {
			let vender = this.$store.state.vender

			this.cobro_previo_al_presupuesto = {
				omitir_en_cuenta_corriente: vender.omitir_en_cuenta_corriente,
				current_acount_payment_method_id: vender.current_acount_payment_method_id,
				caja_id: vender.caja_id,
				selected_payment_methods: vender.selected_payment_methods,
				modal_payment_methods: vender.modal_payment_methods,
			}
		},
		/**
		 * Deja la pantalla exactamente como estaba antes de preguntar. Se usa cuando el vendedor
		 * cancela el reparto de metodos de pago (el boton Cancelar o cerrarlo con Esc) y cuando el
		 * guardado falla.
		 *
		 * 🔴 Si no se deshace, lo que la respuesta toco se queda: "omitir en cuenta corriente" en
		 * 1, un reparto a medias y el total con el ajuste de ese reparto. Alcanza con que el
		 * vendedor destilde "Guardar como presupuesto" para que eso se convierta en una VENTA
		 * comun con el cobro de un presupuesto que nunca se guardo.
		 *
		 * Es idempotente: sin foto (no hay pregunta en curso) solo apaga la marca.
		 */
		deshacer_cobro_del_presupuesto() {
			let previo = this.cobro_previo_al_presupuesto

			this.cobro_previo_al_presupuesto = null
			this.$store.commit('vender/set_budget_cobro_pendiente', false)

			if (!previo) {
				return
			}

			this.$store.commit('vender/set_omitir_en_cuenta_corriente', previo.omitir_en_cuenta_corriente)
			this.$store.commit('vender/setCurrentAcountPaymentMethodId', previo.current_acount_payment_method_id)
			this.$store.commit('vender/set_caja_id', previo.caja_id)
			this.$store.commit('vender/setSelectedPaymentMethods', previo.selected_payment_methods)
			this.$store.commit('vender/set_modal_payment_methods', previo.modal_payment_methods)

			// El total vuelve a ser el que se veia: con el ajuste del reparto anterior, si lo habia.
			this.setTotal()
		},
		/**
		 * Cierra la pregunta cuando el guardado salio bien. Va ANTES de limpiar_vender().
		 *
		 * La caja de la venta en curso se devuelve a lo que tenia: la rama "No" la puso en 0 para
		 * que el reparto no heredara una caja del metodo unico, y limpiar_vender() --a proposito--
		 * no toca la caja. Sin esto la venta SIGUIENTE arrancaba sin caja. Tiene que ir antes y no
		 * despues porque set_caja_id marca la venta como inicializada, y la ultima linea de
		 * limpiar_vender() es la que apaga esa marca.
		 *
		 * Todo lo demas (reparto, omitir, metodo de pago, marca) lo deja limpiar_vender().
		 */
		cerrar_cobro_del_presupuesto() {
			let previo = this.cobro_previo_al_presupuesto

			this.cobro_previo_al_presupuesto = null
			this.$store.commit('vender/set_budget_cobro_pendiente', false)

			if (previo) {
				this.$store.commit('vender/set_caja_id', previo.caja_id)
			}
		},

		/**
		 * Las filas del reparto de metodos de pago que viajan con el presupuesto, o [] si va a la
		 * cuenta corriente.
		 *
		 * Las filas conservan TODO lo que traen --incluidos discount_amount y surchage_amount--: la
		 * API deriva de ahi el ajuste del total por metodo de pago y no tiene otra fuente. Solo se
		 * saca el __row_id, que es la identidad de la fila en el modal y no le sirve a nadie mas.
		 *
		 * @returns {Array}
		 */
		get_selected_payment_methods() {
			if (!this.omitir_en_cuenta_corriente) {
				return []
			}

			let filas = []

			this.$store.state.vender.selected_payment_methods.forEach(fila => {
				let copia = Object.assign({}, fila)
				delete copia.__row_id
				filas.push(copia)
			})

			return filas
		},
		/**
		 * ¿Este presupuesto viaja de contado? Es la misma regla que aplica la API: "omitir en
		 * cuenta corriente" prendido Y al menos una fila de reparto. Un omitir en 1 sin reparto es
		 * cuenta corriente para la API, y mandarlo asi dispararia el aviso de "API vieja" de
		 * avisar_si_la_api_no_guardo_el_cobro() por nada.
		 *
		 * @param {Array} filas Lo que devolvio get_selected_payment_methods().
		 * @returns {boolean}
		 */
		viaja_de_contado(filas) {
			return !!this.omitir_en_cuenta_corriente && filas.length > 0
		},
		/**
		 * Avisa cuando se pidio un cobro de contado y el servidor lo guardo a la cuenta corriente.
		 *
		 * Pasa con una API anterior a esta funcion (ignora las claves nuevas y guarda
		 * omitir_en_cuenta_corriente en 0) o con la columna sin migrar. Sin el aviso el vendedor
		 * creeria que el presupuesto quedo para cobrar al confirmar, y al confirmarlo la deuda
		 * aparecería en la cuenta corriente del cliente.
		 *
		 * @param {Object} model El presupuesto que devolvio la API.
		 * @param {boolean} se_pidio_de_contado Si el payload iba de contado.
		 */
		avisar_si_la_api_no_guardo_el_cobro(model, se_pidio_de_contado) {
			if (!se_pidio_de_contado) {
				return
			}

			if (model && Number(model.omitir_en_cuenta_corriente)) {
				return
			}

			this.$toast.warning('El presupuesto se guardó a la cuenta corriente: el servidor todavía no soporta cobrar presupuestos. Al confirmarlo se va a generar la deuda del cliente.', {
				duration: 20000,
			})
		},

		actualizar() {
			instalar_guardia_cotizaciones(this.$api, '')
			// Se calculan una vez y se usan en el payload y en la respuesta: lo que se mando es lo que se compara.
			let selected_payment_methods = this.get_selected_payment_methods()
			let de_contado = this.viaja_de_contado(selected_payment_methods)

			this.$api.put('budget/'+this.budget.id, {
				// Cliente actualmente seleccionado en VENDER (refleja un cambio de cliente hecho
				// en la edición); si por algún motivo no hay cliente en store, se usa el original
				// del presupuesto como resguardo.
				'client_id'                 : this.client ? this.client.id : this.budget.client_id,

				/*
					Viaja tambien al actualizar, no solo al crear. Hasta esta mision el PUT no lo
					mandaba y BudgetController::update() no tocaba price_type_id, asi que un
					presupuesto guardado sin lista (o con una que ya no corresponde) se quedaba asi
					para siempre, y la venta que nace al confirmarlo heredaba ese null. En el back
					la clave ausente preserva lo guardado (SPA vieja) y null explicito en una
					cuenta con listas contesta 422.
				*/
				'price_type_id'				: this.get_price_type_id(),

				'start_at'                  : this.budget.start_at,
				'finish_at'                 : this.budget.finish_at,
				'observations'              : this.observations,
				'total'              		: this.total,
				'address_id'              	: this.address_id,
				'surchages_in_services'		: this.surchages_in_services,
				'discounts_in_services'		: this.discounts_in_services,

				/*
					El flag tiene que viajar. Con el prendido, generals.js::getPriceVender() ya dejo
					el recargo adentro de cada price_vender y vender_set_total.js::aplicar_surchages()
					se salteo sumarlo al total: los precios y el total que mandamos ya lo contemplan.
					Si el campo no llega, BudgetHelper::getTotal() vuelve a sumar el recargo sobre
					precios que ya lo traen, no le cierra con el total del request y rechaza el guardado
					con "El total del presupuesto no corresponde con los productos ingresados".
				*/
				'aplicar_recargos_directo_a_items'	: this.aplicar_recargos_directo_a_items,

				/*
					Lo mismo para los DESCUENTOS adentro del precio (mision
					descuentos-aplicar-al-precio-del-articulo, 8/10/2026), y por el mismo motivo: con el
					prendido los price_vender ya traen el descuento y aplicar_discounts() se salteo
					restarlo del total; si el campo no llega, BudgetHelper::getTotal() lo vuelve a restar y
					rechaza el guardado.

					🔴 Viaja el flag EFECTIVO, no el crudo (con un descuento del 100% el crudo sigue en 1
					pero los precios no llevan el descuento: mandarlo en 1 haria que el back no lo cobre), y
					viaja siempre, 0 incluido: es lo que le dice al back que este presupuesto ya no lo lleva.
				*/
				'aplicar_descuentos_directo_a_items'	: this.$store.getters['vender/descuentos_en_precios_efectivos'] ? 1 : 0,

				/*
					🔴 El total forzado tiene que viajar, igual que el flag de arriba y por el mismo
					motivo: `total` ya lo trae aplicado (lo suma vender_set_total.js al final de
					setTotal()), pero BudgetHelper::getTotal() recalcula el total desde los items,
					donde el ajuste no esta. Sin este campo la diferencia se pasa de la tolerancia y
					el guardado rebota con "El total del presupuesto no corresponde con los
					productos ingresados" --un mensaje que no nombra al forzado por ningun lado--.

					Y lo necesita ademas para arrastrarlo a la venta cuando el presupuesto se
					convierte, que es donde el forzado tiene que sobrevivir.
				*/
				'forzar_total_monto'		: this.forzar_total_monto,

				'moneda_id'              	: this.moneda_id,

				/*
					La cotizacion viaja tambien al actualizar, no solo al crear: ahora que el presupuesto
					se puede pasar de $ a USD (o al reves) editandolo, los precios de los renglones ya
					estan en la moneda nueva y la API tiene que guardar la cotizacion con la que se
					convirtieron. Sin ella el presupuesto quedaba en USD con la cotizacion vieja (o
					NULL) y al confirmarlo la venta nacia mal cotizada. Es la del campo USD de VENDER:
					la guardada en el presupuesto, o el dolar del sistema si no tenia, y editable.
					Una API vieja ignora la clave: queda la cotizacion anterior, como siempre.
				*/
				'valor_dolar'				: this.valor_dolar,

				/*
					🔴 Cuenta corriente o cobro al confirmar (cambio del 1/10/2026 sobre la decision del
					18/9/2026).

					El 18/9 Lucas decidio que un presupuesto iba SIEMPRE a la cuenta corriente, y este
					campo viajaba 0 fijo: el presupuesto no guardaba ningun dato de cobro, asi que la
					venta que nacia al confirmarlo de contado quedaba sin metodo de pago ni caja. El
					1/10 el presupuesto pasa a guardar el reparto de metodos de pago, y el vendedor
					elige al tocar "Guardar presupuesto" (cartel components/vender/modals/budget-cobro).

					Viaja 1 solo si el reparto trae al menos una fila; el default sigue siendo la
					cuenta corriente (0 y sin reparto), que es lo que entiende una API anterior.
				*/
				'omitir_en_cuenta_corriente'              	: de_contado ? 1 : 0,

				/*
					El reparto tal cual lo armo el modal, con discount_amount / surchage_amount por fila:
					de ahi deriva la API el ajuste del total (descuento por transferencia, recargo por
					cuotas). `total`, mas arriba, ya viaja NETO: es el del store, con ese ajuste adentro.
				*/
				'selected_payment_methods'	: selected_payment_methods,

				// Id 1 es el estado "sin confirmar"
				'budget_status_id'          : this.budget.budget_status_id,

				'discounts'					: this.get_discounts(),
				'surchages'					: this.get_surchages(),
				'articles'					: this.get_articles(true),
				'services'					: this.get_services(),
				'promocion_vinotecas'		: this.get_promocion_vinotecas(),
				'combos'					: this.get_combos(),
				'discount_stock'			: this.discount_stock,
				'sale_status_id'			: this.sale_status_id,
				'iva_aplicado'				: this.iva_aplicado,
				// "Sumar IVA a los artículos sin IVA" (0/1): el presupuesto lo guarda igual que iva_aplicado
				'iva_en_articulos_sin_iva'	: this.iva_en_articulos_sin_iva,
			})
			.then(res => {
				// Primero, antes de cualquier cosa que pueda tirar un error: si algo de abajo falla, el
				// .catch no tiene que "deshacer" un cobro que el servidor ya guardo.
				this.cerrar_cobro_del_presupuesto()

				this.$store.commit('auth/setMessage', '')
				this.$store.commit('auth/setLoading', false)
				this.$toast.success('Presupuesto actualizado')
				this.avisar_si_la_api_no_guardo_el_cobro(res.data.model, de_contado)
				this.$store.commit('budget/add', res.data.model)
				/*
					limpiar_vender() vuelve a poner el metodo de pago por defecto (lo hace adentro
					desde esta mision): abrir un presupuesto para editarlo lo deja en 0, y sin eso
					la venta siguiente arrancaba en "Seleccione metodo de pago". Tambien deja en cero el
					reparto y el "omitir en cuenta corriente" del cobro de este presupuesto.
				*/
				this.limpiar_vender()
			})
			.catch(err => {
				this.$store.commit('auth/setMessage', '')
				this.$store.commit('auth/setLoading', false)

				// El guardado fallo: la pantalla vuelve a como estaba antes del cartel, para que el
				// reparto de este intento no se le pegue a lo que el vendedor haga despues.
				this.deshacer_cobro_del_presupuesto()

				/*
					Si el backend mando un mensaje, ACA NO SE MUESTRA NADA: ya lo mostro el handler
					global. El interceptor de `main.js` despacha `errorEvent` para cualquier 4xx que
					no sea validacion de Laravel, y `common-vue/components/error/Index.vue` —montado
					en `App.vue`— hace `$toast.warning(error.response.data.message)`.

					Antes este catch tiraba dos toasts encima de ese: "Error al guardar Presupuesto"
					y "Codigo: ERR_BAD_REQUEST. Detalle: Request failed with status code 422". O sea
					que el mensaje util estaba, pero sepultado entre dos que no dicen nada.

					Importa desde la mision 161, porque PUT budget/{id} ahora puede devolver un 422
					redactado para el usuario ("El presupuesto esta confirmado. Anulalo antes de
					editarlo."), al que se llega si alguien confirma el presupuesto —desde el listado
					o desde otra pestaña— mientras vos lo estas editando en VENDER.

					El detalle tecnico queda solo para cuando NO hay mensaje del back y el handler
					global no tiene nada que mostrar: respuesta sin cuerpo, o un error que no es de
					axios (un TypeError en el .then de arriba). La caida de red y el timeout tambien
					van por el global (main.js muestra "No pudimos conectarnos..." para todo error de
					axios sin `response`): acá NO se suma nada, que antes eran tres carteles por el
					mismo corte --el del global y estos dos-- y el vendedor no sabia cual leer.
				*/
				let hay_mensaje_del_back = Boolean(err && err.response && err.response.data && err.response.data.message)

				let es_corte_de_red = Boolean(err && err.isAxiosError && !err.response)

				if (!hay_mensaje_del_back && !es_corte_de_red) {
					this.$toast.error('Error al guardar Presupuesto')
					console.log(err)
					this.$toast.error('Codigo: '+(err ? err.code : '')+'. Detalle: '+(err ? err.message : ''), {
						duration: 100000,
					})
				}
			})
		},
		crear() {
			instalar_guardia_cotizaciones(this.$api, '')
			// Se calculan una vez y se usan en el payload y en la respuesta: lo que se mando es lo que se compara.
			let selected_payment_methods = this.get_selected_payment_methods()
			let de_contado = this.viaja_de_contado(selected_payment_methods)

			this.$api.post('budget', {
				'client_id'                 : this.client.id,
				'price_type_id'				: this.get_price_type_id(),	
				'start_at'                  : null,
				'finish_at'                 : null,
				'observations'              : this.observations,
				'total'              		: this.total,
				'address_id'              	: this.address_id,
				'moneda_id'              	: this.moneda_id,
				'surchages_in_services'		: this.surchages_in_services,
				'discounts_in_services'		: this.discounts_in_services,

				// Viaja por el mismo motivo que en actualizar(): con el flag prendido los price_vender
				// ya traen el recargo adentro, y sin este campo el back se lo vuelve a sumar y rechaza
				// el total.
				'aplicar_recargos_directo_a_items'	: this.aplicar_recargos_directo_a_items,

				// Idem para los descuentos adentro del precio, y tambien el flag efectivo (ver actualizar()).
				'aplicar_descuentos_directo_a_items'	: this.$store.getters['vender/descuentos_en_precios_efectivos'] ? 1 : 0,

				// Viaja por el mismo motivo que en actualizar(): sin el, BudgetHelper::getTotal()
				// recalcula el total sin el ajuste y rechaza el guardado.
				'forzar_total_monto'		: this.forzar_total_monto,

				'valor_dolar'				: this.valor_dolar,

				// Cuenta corriente o cobro al confirmar: ver el comentario largo en actualizar() (cambio
				// del 1/10/2026 sobre la decision del 18/9/2026). Viaja 1 solo con un reparto no vacio.
				'omitir_en_cuenta_corriente'              	: de_contado ? 1 : 0,

				// El reparto de metodos de pago, con discount_amount / surchage_amount por fila. `total`
				// (mas arriba) ya viaja NETO.
				'selected_payment_methods'	: selected_payment_methods,

				// Id 1 es el estado "sin confirmar"
				'budget_status_id'          : 1, 

				'discounts'					: this.get_discounts(),
				'surchages'					: this.get_surchages(),
				'articles'					: this.get_articles(),
				'services'					: this.get_services(),
				'promocion_vinotecas'		: this.get_promocion_vinotecas(),
				'combos'					: this.get_combos(),
				'discount_stock'			: this.discount_stock,
				'sale_status_id'			: this.sale_status_id,
				'iva_aplicado'				: this.iva_aplicado,
				// "Sumar IVA a los artículos sin IVA" (0/1): el presupuesto lo guarda igual que iva_aplicado
				'iva_en_articulos_sin_iva'	: this.iva_en_articulos_sin_iva,
			}, {
				/*
					El aviso global del interceptor se apaga: el catch de abajo ya muestra el
					mensaje del back (el 422 de la lista de precios, entre otros), y con el handler
					global el mismo texto salia repetido. actualizar() no lo apaga a proposito:
					confia solo en el global.
				*/
				skip_global_error_event: true,
			})
			.then(res => {
				// Primero, antes de cualquier cosa que pueda tirar un error (ver actualizar()).
				this.cerrar_cobro_del_presupuesto()

				this.$store.commit('auth/setMessage', '')
				this.$store.commit('auth/setLoading', false)
				this.$toast.success('Presupuesto guardado')
				this.avisar_si_la_api_no_guardo_el_cobro(res.data.model, de_contado)
				this.$store.commit('budget/add', res.data.model)
				this.limpiar_vender()
			})
			.catch(err => {
				this.$store.commit('auth/setMessage', '')
				this.$store.commit('auth/setLoading', false)

				// El guardado fallo: la pantalla vuelve a como estaba antes del cartel (ver actualizar()).
				this.deshacer_cobro_del_presupuesto()

				console.log(err)

				/*
					🔴 UN solo aviso por error. Este POST apaga el aviso global del interceptor
					(skip_global_error_event, arriba), que ademas del mensaje del back calla el toast
					de red: este catch es el unico que avisa, asi que tiene que cubrir los tres casos.

					- Con mensaje del back (el 422 de la lista de precios, entre otros): solo ese.
					  Antes salia ademas el generico "Error al guardar Presupuesto" encima.
					- Error de axios sin `response` (servidor caido, red cortada, timeout): un mensaje
					  de conexion, en vez del "Codigo: ERR_NETWORK. Detalle: Network Error" de cien
					  segundos.
					- Con respuesta pero sin mensaje: el generico con el detalle tecnico.
					- Un error que NO es de axios (un TypeError en el .then de arriba, DESPUES de que
					  el POST ya guardo): tampoco tiene `response`, y decirle "lo mas probable es que
					  NO se haya guardado" lo manda a duplicarlo. Se distingue por isAxiosError.
				*/
				let mensaje_del_back = err && err.response && err.response.data && err.response.data.message
					? err.response.data.message
					: null

				let es_error_de_red = Boolean(err && err.isAxiosError && !err.response)

				if (mensaje_del_back) {

					this.$toast.error(mensaje_del_back, {
						duration: 10000
					})

				} else if (!err || !err.isAxiosError) {

					this.$toast.error('Ocurrió un error inesperado al guardar. Fijate en Presupuestos si quedó guardado antes de volver a intentar; si el problema sigue, recargá la página.', {
						duration: 15000,
					})

				} else if (es_error_de_red) {

					this.$toast.error('No pudimos conectarnos con el servidor. Lo más probable es que el presupuesto NO se haya guardado: revisá la conexión, fijate en Presupuestos y volvé a intentar.', {
						duration: 15000,
					})

				} else {

					this.$toast.error('Error al guardar Presupuesto. Codigo: '+err.code+'. Detalle: '+err.message, {
						duration: 15000,
					})
				}
			})
		},
		get_price_type_id() {
			if (this.price_type) {
				return this.price_type.id  
			}
			return null
		},

		get_discounts() {
			let discounts = []
			let discount = null

			this.discounts_id.forEach(discount_id => {
				discount = this.discounts.find(_discount => {
					return _discount.id == discount_id
				})

				if (typeof discount != 'undefined') {
					discounts.push(discount)
				}
			})
			return discounts
		},
		get_surchages() {
			let surchages = []
			let surchage = null

			this.surchages_id.forEach(surchage_id => {
				surchage = this.surchages.find(_surchage => {
					return _surchage.id == surchage_id
				})

				if (typeof surchage != 'undefined') {
					surchages.push(surchage)
				}
			})
			return surchages
		},
		get_articles(for_update = false) {

			console.log('get_articles presupuesto')

			console.log(this.articles)

			let articles = []

			this.articles.forEach(article => {

				/*
					Renglon con "varios precios" (el Enter de "Personalizado" y, desde la mision
					balanzas-configurables del 3/10/2026, cada ticket de balanza con importe): va al
					presupuesto como VARIOS renglones, uno por precio, igual que la API guarda una venta
					(SaleHelper::attachArticles). BudgetHelper::attachArticles acepta el mismo articulo
					varias veces con precios distintos.

					🔴 Sin esto el renglon viajaba con price_vender, que en un renglon con varios precios NO
					es lo que se cobra sino el precio de lista (la "Carniceria" de Panchito va a $0): el
					total que recalcula BudgetHelper::getTotal() desde los renglones no coincidia con el de
					la pantalla, que suma calculated_price_vender, y el presupuesto no se guardaba ("El
					total del presupuesto no corresponde con los productos ingresados").
				*/
				if (Array.isArray(article.varios_precios) && article.varios_precios.length) {

					/*
						for_update viaja hasta cada fila: al actualizar, las filas de un renglon ya cargado
						van bajo `pivot`, como el renglon, para que la API no les vuelva a calcular el
						costo (ver renglon_de_presupuesto_desde_otro_precio).
					*/
					article.varios_precios.forEach(otro_precio => {
						articles.push(this.renglon_de_presupuesto_desde_otro_precio(article, otro_precio, for_update))
					})

					return
				}

				let ya_estaba_cargado = typeof article.pivot != 'undefined'

				// Se agregan 'name' y 'name_vender_personalizado' a nivel raíz de article_to_add
				// para que el backend (SaleHelper::get_custom_name_for_pivot) pueda leerlos:
				// 'name' es el nombre base del articulo (permite comparar sin consulta extra) y
				// 'name_vender_personalizado' es el nombre editado por línea en el input de
				// ArticlesTable.vue. Si no se editó, se manda null. Estas claves quedan
				// preservadas tanto si article_to_add se manda "plano" (crear) como si se
				// anida bajo pivot (actualizar), porque ambas ramas parten de este mismo objeto.
				/*
					article_variant_id va en la RAIZ y no adentro de pivot_info (mision
					presupuestos-con-variantes, 8/10/2026): asi viaja igual en el alta (plano) y en la
					rama for_update (con pivot), y BudgetHelper::attachArticles la lee primero de la raiz.
					Ver variante_del_renglon_de_presupuesto().
				*/
				let article_to_add = {
					id: article.id,
					status: article.status,
					cost_in_dollars: article.cost_in_dollars,
					name: article.name,
					name_vender_personalizado: article.name_vender_personalizado || null,
					article_variant_id: this.variante_del_renglon_de_presupuesto(article),
					pdf_iva_rate: this.tasa_incluida_en_precio_de_presupuesto(article),
				}

				let pivot_info = {
					amount : article.amount,
					price : article.price_vender,
					cost : article.cost,
					costo_real : article.costo_real,
					// Sin esto, SaleHelper::getCost() calcula el costo desde costo_real (el del
					// bulto entero) y no tiene por cuanto dividirlo: la linea del presupuesto queda
					// con el costo del bulto en vez del costo por unidad individual.
					unidades_individuales : article.unidades_individuales,
					presentacion : article.presentacion,
					price_type_personalizado_id : article.price_type_personalizado_id,
					bonus : typeof article.discount != 'undefined' ? article.discount : null,
					location : null,
					/*
						Precio sin los recargos de venta (ver precio_sin_recargos_del_renglon). Va al
						lado de `price`, asi que viaja plano al crear y adentro de `pivot` al
						actualizar un renglon que ya estaba cargado, igual que el precio.
					*/
					price_vender_sin_recargos : this.precio_sin_recargos_del_renglon(article),
					/*
						Y el precio ORIGINAL, sin descuentos ni recargos de venta (la columna nueva
						pivot.price_sin_descuentos_de_venta), con las mismas reglas que la de recargos.
					*/
					price_vender_sin_descuentos : this.precio_sin_descuentos_del_renglon(article),
				}

				copiar_cotizacion(article, pivot_info)

				if (
					for_update
					&& ya_estaba_cargado
				) {
					article_to_add.pivot = pivot_info
				} else {
					article_to_add = {
						...article_to_add,
						...pivot_info,
					}
				}

				articles.push(article_to_add)

				// articles.push({
				// 	id: article.id,
				// 	status: article.status,
				// 	cost_in_dollars: article.cost_in_dollars,

				// 	amount: article.amount,
				// 	price: article.price_vender,
				// 	cost: article.cost,
				// 	costo_real: article.costo_real,
				// 	presentacion: article.presentacion,
				// 	price_type_personalizado_id: article.price_type_personalizado_id,
				// 	bonus: typeof article.discount != 'undefined' ? article.discount : null,
				// 	location: null,
				// 	// pivot: {
				// 	// 	amount: article.amount,
				// 	// 	price: article.price_vender,
				// 	// 	cost: article.cost,
				// 	// 	costo_real: article.costo_real,
				// 	// 	presentacion: article.presentacion,
				// 	// 	price_type_personalizado_id: article.price_type_personalizado_id,
				// 	// 	bonus: typeof article.discount != 'undefined' ? article.discount : null,
				// 	// 	location: null,
				// 	// }
				// })
				console.log(articles)
			})
			return articles
		},
		/**
		 * Evidencia del IVA en el precio que se guarda para el PDF. Una tasa explícita de 0
		 * indica que ese precio no lleva IVA. null identifica un monto sin evidencia. En un
		 * renglón reabierto se omite la clave para que la API pueda conservar la tasa original
		 * cuando coincidan el artículo, la variante, el precio y los flags.
		 *
		 * @param {Object} item Renglón de Vender.
		 * @param {Object} [price_row=item] Origen del precio si salió de «Varios precios».
		 * @returns {number|null|undefined}
		 */
		tasa_incluida_en_precio_de_presupuesto(item, price_row = item) {
			// Los checks determinan si el precio incluye IVA según las mismas reglas de Vender.
			const iva_state = estado_de_iva(this.iva_aplicado, this.iva_en_articulos_sin_iva)
			if (!iva_state.iva_aplicado) {
				return 0
			}

			// El importe personalizado puede reemplazar un precio guardado por otro igual de monto.
			if (price_row === item && item.price_vender_personalizado) {
				// Si el importe salió de un neto tipeado y convertido por Vender (opción de precios sin IVA), el
				// IVA incluido está acreditado: lo sumó el sistema. Sin vista neta o sin buffer vigente, null como siempre.
				// Con la opción apagada (o sin buffer neto) no se mira nada más: es lo de hoy.
				if (!this.owner || Number(this.owner.vender_net_unit_prices) !== 1 || !item.neto_personalizado_tipeado) {
					return null
				}
				const vender_state = this.$store.state.vender || {}
				const getters_de_vender = this.$store.getters || {}
				return tasa_de_neto_tipeado(item, {
					opcion: this.owner.vender_net_unit_prices,
					iva_aplicado: this.iva_aplicado,
					// Esta función arma renglones de un presupuesto: la vista neta se evalúa en ese modo.
					en_modo_presupuesto: true,
					client: vender_state.client,
					iva_conditions: this.$store.state.iva_condition ? this.$store.state.iva_condition.models : [],
					es_monotributista_del_negocio: this.es_monotributista_del_negocio(),
					editando_venta_previa: getters_de_vender['vender/previus_sales/editando_venta_previa'],
					// Estado con el que el motor ajusta el personalizado (presupuesto o venta reabiertos): si no es neutro, no hay evidencia.
					contexto_de_iva: {
						iva_aplicado: this.iva_aplicado,
						iva_en_articulos_sin_iva: this.iva_en_articulos_sin_iva,
						es_monotributista: this.es_monotributista_del_negocio(),
						previus_sale: vender_state.previus_sales ? vender_state.previus_sales.previus_sale : null,
						budget: vender_state.budget,
						from_pivot: !!getters_de_vender['vender/previus_sales/editando_venta_previa'] || !!vender_state.budget,
					},
				})
			}
			if (price_row.pivot) {
				return undefined
			}
			// Una fila nueva de «Varios precios» surge de un importe informado, como el de balanza.
			if (price_row !== item) {
				return null
			}

			// En Monotributo con costeo fiscal activo, el catálogo no suma IVA al precio.
			const es_monotributista = this.es_monotributista_del_negocio()
			if (es_monotributista && this.owner && flag(this.owner.usar_condicion_fiscal_en_costeo)) {
				return 0
			}

			if (item.is_article) {
				// El catálogo conserva el importe fijado a mano en el artículo o la lista.
				// Si puede ser el origen del precio, la alícuota del artículo no prueba su IVA.
				const manual_article_price = item.price != null && item.price !== ''
				const list_id = item.price_type_personalizado_id || (this.price_type && this.price_type.id)
				const manual_list_price = Array.isArray(item.price_types) && item.price_types.some(list =>
					list.id == list_id && list.pivot && flag(list.pivot.setear_precio_final)
				)
				const manual_currency_price = Array.isArray(item.price_type_monedas) && item.price_type_monedas.some(list =>
					list.price_type_id == list_id && list.moneda_id == this.moneda_id && flag(list.setear_precio_final)
				)
				if (manual_article_price || manual_list_price || manual_currency_price) {
					return null
				}
			}

			// Un artículo sin IVA en su precio de lista sólo lo incorpora al activar el segundo check.
			const tax_included = precio_del_item_incluye_iva(item, es_monotributista)
				|| iva_state.iva_en_articulos_sin_iva
			if (!tax_included) {
				return 0
			}

			// Se lee la alícuota del catálogo usada al confeccionar este presupuesto nuevo.
			const iva_models = this.$store.state.iva ? this.$store.state.iva.models : []
			const catalog_tax = item.iva && typeof item.iva.percentage !== 'undefined'
				? item.iva
				: iva_models.find(model => model.id == item.iva_id)
			// Un campo ausente o inválido no prueba una alícuota cero.
			const percentage = catalog_tax ? catalog_tax.percentage : null
			if (['Exento', 'Extento', 'No Gravado'].includes(percentage)) {
				return 0
			}
			// Vender admite números y texto con coma decimal para las alícuotas.
			const numeric_rate = typeof percentage === 'number' || (typeof percentage === 'string' && percentage.trim() !== '')
				? Number(String(percentage).replace(',', '.'))
				: NaN
			return Number.isFinite(numeric_rate) && numeric_rate >= 0 && numeric_rate <= 100 ? numeric_rate : null
		},
		/**
		 * La variante con la que un renglon de VENDER viaja al presupuesto (mision
		 * presupuestos-con-variantes, 8/10/2026): un entero, 0 = sin variante.
		 *
		 * Se lee article_variant_id del renglon, que es EXACTAMENTE lo que manda la VENTA: el
		 * payload de guardar_venta (mixins/vender/guardar_venta/index.js) viaja con los items del
		 * store tal cual, y ese campo lo fija add_item_to_sale (mixins/vender/index.js) como
		 * `is_variant ? variant_id : 0` para todo renglon nuevo, venga del escaneo (variant_row), de
		 * la busqueda por nombre, del selector de variantes o de la cache sin conexion: todos
		 * terminan en add_item_to_sale. Un renglon reabierto de un presupuesto o una venta lo trae
		 * de getItemsPreviusSale (`Number(article.pivot.article_variant_id)`). No se recalcula desde
		 * is_variant/variant_id para que presupuesto y venta nunca puedan mandar variantes
		 * distintas del mismo renglon.
		 *
		 * 🔴 El `|| 0` del final no sobra: un presupuesto guardado antes de esta mision se reabre con
		 * article_variant_id = Number(undefined) = NaN, y `NaN || 0` lo vuelve 0. NaN ni null
		 * tienen que llegar a la API.
		 *
		 * @param {Object} article Renglon de articulo de VENDER.
		 * @returns {Number} Id de la variante, o 0 si el renglon no tiene.
		 */
		variante_del_renglon_de_presupuesto(article) {
			return Number(article.article_variant_id || 0) || 0
		},
		/**
		 * Un renglon del presupuesto para UNA fila de "varios precios" de un articulo de VENDER.
		 *
		 * Replica lo que hace la API con una venta (SaleHelper::attachArticles +
		 * precio_y_base_de_varios_precios): el precio que se guarda es price_vender_con_recargos si
		 * vino (con "aplicar los recargos de esta venta a los precios" prendida trae el recargo
		 * adentro; apagada, vale lo mismo que el precio tipeado), con su base en
		 * price_vender_sin_recargos. Sin esa clave (una fila que no paso por
		 * set_items_prices.js::set_varios_precios_con_recargos) se guarda el precio tipeado y la base
		 * va vacia, igual que hace la API.
		 *
		 * 🔴 La cantidad se lee con LA MISMA expresion que set_varios_precios_con_recargos(): vacia es
		 * 1, cualquier otra cosa es Number(). Si se leyera distinto, el total que recalcula la API no
		 * coincidiria con el de la pantalla y el presupuesto no se guardaria.
		 *
		 * El descuento del renglon (bonus) va en CADA fila: BudgetHelper::totalArticle() lo aplica
		 * renglon por renglon, y la suma de las filas descontadas es exactamente el total que muestra
		 * VENDER (getTotalItem aplica el descuento sobre calculated_price_vender).
		 *
		 * Al ACTUALIZAR, cada fila de un renglon ya cargado (con `pivot`: un renglon reabierto, o el
		 * que reagrupo utils/varios_precios_guardados.js) viaja bajo `pivot`, con la misma forma que
		 * el renglon ya cargado, sea guardada o nueva: ver el bloque de abajo. El alta y los
		 * renglones que se agregaron en la edicion (sin pivot), planos como siempre.
		 *
		 * @param {Object} article Renglon de articulo de VENDER, con varios_precios.
		 * @param {Object} otro_precio Una fila de article.varios_precios.
		 * @param {Boolean} [for_update=false] El de get_articles(): true al actualizar un presupuesto.
		 * @returns {Object} Renglon para BudgetHelper::attachArticles(): plano, o con `pivot` si el
		 *          renglon ya estaba cargado y se esta actualizando el presupuesto.
		 */
		renglon_de_presupuesto_desde_otro_precio(article, otro_precio, for_update = false) {

			let precio = otro_precio.price_vender
			let base = null
			let base_descuentos = null
			// La procedencia del precio se decide por la fila, no por el artículo que las agrupa.
			const pdf_iva_rate = this.tasa_incluida_en_precio_de_presupuesto(article, otro_precio)

			/*
				`price_vender_con_recargos` es el precio FINAL de la fila, con los descuentos y/o los
				recargos de venta adentro: el nombre quedo por compatibilidad con la API (mision
				descuentos-aplicar-al-precio-del-articulo, 8/10/2026). Si vino, trae tambien las dos
				bases, cada una null cuando su capa no se aplico.
			*/
			let con_recargos = otro_precio.price_vender_con_recargos

			if (
				con_recargos !== null
				&& typeof con_recargos != 'undefined'
				&& con_recargos !== ''
				&& !isNaN(Number(con_recargos))
			) {
				precio = con_recargos
				base = typeof otro_precio.price_vender_sin_recargos != 'undefined' ? otro_precio.price_vender_sin_recargos : null
				base_descuentos = typeof otro_precio.price_vender_sin_descuentos != 'undefined' ? otro_precio.price_vender_sin_descuentos : null
			}

			let cantidad = 1

			if (otro_precio.amount != '') {
				cantidad = Number(otro_precio.amount)
			}

			/*
				🔴 AL ACTUALIZAR, TODA FILA DE UN RENGLON YA CARGADO (con `pivot`) VA BAJO `pivot`, NO
				PLANA: la que vino del presupuesto guardado Y la que se tipeo en esta edicion (mision
				varios-precios-descuento-renglon, 3/10/2026). NO "UNIFICAR" CON EL RETURN PLANO DE ABAJO.

				Espeja lo que hace la API con una VENTA: SaleHelper::fila_de_varios_precios() le copia a
				cada fila el `pivot` del renglon padre, asi que al editar una venta el costo queda
				congelado en todas las filas del renglon, nuevas incluidas. El presupuesto tiene que
				comportarse igual, y aca, a diferencia de la venta, las filas se arman a mano.

				Por que una fila PLANA de un renglon reabierto es un error: su costo (article.cost) es el
				del pivot guardado (getItemsPreviusSale(): `item.cost = Number(article.pivot.cost)`), o sea
				que YA es el costo unitario y YA esta cotizado. SaleHelper::getCost() devuelve tal cual el
				`pivot.cost` de un renglon (lo congela), pero a un renglon PLANO lo trata como costo de
				catalogo: lo vuelve a dividir por unidades_individuales, lo vuelve a cotizar si el
				articulo esta en dolares, y le vuelve a aplicar los descuentos y recargos del comprobante
				si el comercio tiene aplicar_descuentos_de_venta_a_costos. Con 10 unidades individuales y
				costo unitario 100, cada "Actualizar en VENDER" + guardar dividia el costo por 10
				(100 -> 10 -> 1) y la ganancia del presupuesto quedaba inflada. Pasaba con las filas que
				arma el reagrupado al abrir el presupuesto (utils/varios_precios_guardados.js), y pasaba
				desde antes con cualquier precio que se tipeara en "Personalizado" sobre un renglon
				reabierto: el costo de esa fila nueva tambien es el del pivot.

				Es la misma forma que la rama `for_update && ya_estaba_cargado` de get_articles(), con el
				precio, la cantidad y la base de la fila: BudgetHelper::attachArticles() lee amount,
				price, bonus y location del pivot, y la base primero en el pivot y despues en la raiz.

				- En el alta (for_update false) no hay nada cargado, y un renglon que se agrego en esta
				  edicion no tiene pivot: su costo es el del catalogo y la API lo tiene que calcular. Los
				  dos siguen planos, como siempre.
				- `cost: article.cost` y no un costo por fila guardado aparte: article.cost es lo que
				  reexpresar_comprobante.js convierte cuando el vendedor cambia la moneda del
				  presupuesto, y un costo guardado en otra clave quedaria en la moneda vieja.
			*/
			if (
				for_update
				&& typeof article.pivot != 'undefined'
			) {
				return {
					...copiar_cotizacion(otro_precio.cotizacion_origen ? otro_precio : article, {}),
					id: article.id,
					status: article.status,
					cost_in_dollars: article.cost_in_dollars,
					name: article.name,
					name_vender_personalizado: article.name_vender_personalizado || null,
					// La variante es la del renglon padre: todas sus filas de varios precios la comparten.
					article_variant_id: this.variante_del_renglon_de_presupuesto(article),
					pdf_iva_rate,
					pivot: {
						amount: cantidad,
						price: precio,
						cost: otro_precio.pivot ? otro_precio.pivot.cost : article.cost,
						costo_real: article.costo_real,
						unidades_individuales: article.unidades_individuales,
						presentacion: article.presentacion,
						price_type_personalizado_id: article.price_type_personalizado_id,
						bonus: typeof article.discount != 'undefined' ? article.discount : null,
						location: null,
						price_vender_sin_recargos: base,
						price_vender_sin_descuentos: base_descuentos,
					},
				}
			}

			return {
					...copiar_cotizacion(otro_precio.cotizacion_origen ? otro_precio : article, {}),
				id: article.id,
				status: article.status,
				cost_in_dollars: article.cost_in_dollars,
				name: article.name,
				name_vender_personalizado: article.name_vender_personalizado || null,
				// Igual que en la rama de arriba: la variante del renglon padre, en la raiz.
				article_variant_id: this.variante_del_renglon_de_presupuesto(article),
				pdf_iva_rate,
				amount: cantidad,
				price: precio,
				cost: otro_precio.pivot ? otro_precio.pivot.cost : article.cost,
				costo_real: article.costo_real,
				unidades_individuales: article.unidades_individuales,
				presentacion: article.presentacion,
				price_type_personalizado_id: article.price_type_personalizado_id,
				bonus: typeof article.discount != 'undefined' ? article.discount : null,
				location: null,
				price_vender_sin_recargos: base,
				price_vender_sin_descuentos: base_descuentos,
			}
		},
		get_services() {
			console.log('get_services presupuesto')
			let services = []
			this.services.forEach(service => {
				services.push({
					id: service.id,
					pdf_iva_rate: this.tasa_incluida_en_precio_de_presupuesto(service),
					pivot: {
						amount: service.amount,
						price: service.price_vender,
						price_vender_sin_recargos: this.precio_sin_recargos_del_renglon(service),
						price_vender_sin_descuentos: this.precio_sin_descuentos_del_renglon(service),
					}
				})
				console.log(services)
			})
			return services
		},
		get_promocion_vinotecas() {
			console.log('get_promocion_vinotecas presupuesto')
			let promocion_vinotecas = []
			this.promocion_vinotecas.forEach(promo => {
				promocion_vinotecas.push({
					id: promo.id,
					pdf_iva_rate: this.tasa_incluida_en_precio_de_presupuesto(promo),
					pivot: {
						amount: promo.amount,
						price: promo.price_vender,
						price_vender_sin_recargos: this.precio_sin_recargos_del_renglon(promo),
						price_vender_sin_descuentos: this.precio_sin_descuentos_del_renglon(promo),
					}
				})
				console.log(promocion_vinotecas)
			})
			return promocion_vinotecas
		},
		/*
			Mismo contrato que get_promocion_vinotecas(): el pivot viaja con la cantidad y el precio
			que quedo en el remito (price_vender, no combo.price, para que el presupuesto guarde el
			precio que el vendedor vio). BudgetHelper del lado API lo lee de esta misma forma.
		*/
		get_combos() {
			let combos = []
			this.combos.forEach(combo => {
				combos.push({
					id: combo.id,
					pdf_iva_rate: this.tasa_incluida_en_precio_de_presupuesto(combo),
					pivot: {
						amount: combo.amount,
						price: combo.price_vender,
						price_vender_sin_recargos: this.precio_sin_recargos_del_renglon(combo),
						price_vender_sin_descuentos: this.precio_sin_descuentos_del_renglon(combo),
					}
				})
			})
			return combos
		},
		/**
		 * El precio SIN los recargos de venta de un renglon del remito, para el payload del
		 * presupuesto (mision recargos-en-precios-editable, 28/9/2026). Lo deja
		 * generals.js::getPriceVender() en item.price_vender_sin_recargos cada vez que calcula el
		 * precio; null si el precio no tiene recargos adentro.
		 *
		 * 🔴 Viaja SIEMPRE, tambien en null, y no se omite "porque es null". En el presupuesto la
		 * API trata distinto la clave ausente y la clave en null: ausente PRESERVA la base guardada
		 * del renglon si el precio no cambio (es lo que manda el formulario generico del modulo
		 * Presupuestos, que no conoce la clave), y null la BORRA. Con la opcion apagada el renglon
		 * tiene que quedar sin base, y solo el null lo dice.
		 *
		 * A diferencia de la venta -donde el item viaja entero- aca los renglones se arman a mano,
		 * asi que cada get_* tiene que sumar la clave: el que se olvide deja el presupuesto con la
		 * opcion prendida bloqueado al reabrirlo.
		 *
		 * @param {Object} item
		 * @returns {Number|null}
		 */
		precio_sin_recargos_del_renglon(item) {
			let precio_sin_recargos = item ? item.price_vender_sin_recargos : null

			if (
				typeof precio_sin_recargos != 'number'
				|| isNaN(precio_sin_recargos)
				|| !isFinite(precio_sin_recargos)
			) {
				return null
			}

			return precio_sin_recargos
		},
		/**
		 * El precio ORIGINAL -sin descuentos ni recargos de venta- de un renglon del remito, para el
		 * payload del presupuesto (mision descuentos-aplicar-al-precio-del-articulo, 8/10/2026). Lo
		 * deja generals.js::getPriceVender() en item.price_vender_sin_descuentos cada vez que calcula
		 * el precio; null si el precio no tiene descuentos adentro. Es el gemelo exacto de
		 * precio_sin_recargos_del_renglon().
		 *
		 * 🔴 Viaja SIEMPRE, tambien en null, por el mismo motivo que la base de recargos: en el
		 * presupuesto la API trata distinto la clave ausente (preserva la base guardada si el precio no
		 * cambio: el formulario generico de Presupuestos no conoce la clave) y el null (la borra). Con
		 * la opcion apagada el renglon tiene que quedar sin base, y solo el null lo dice. Cada get_*
		 * tiene que sumar la clave: el que se olvide deja el presupuesto con el descuento adentro sin
		 * poder apagarlo al reabrirlo.
		 *
		 * @param {Object} item
		 * @returns {Number|null}
		 */
		precio_sin_descuentos_del_renglon(item) {
			let precio_sin_descuentos = item ? item.price_vender_sin_descuentos : null

			if (
				typeof precio_sin_descuentos != 'number'
				|| isNaN(precio_sin_descuentos)
				|| !isFinite(precio_sin_descuentos)
			) {
				return null
			}

			return precio_sin_descuentos
		},

	}
}
