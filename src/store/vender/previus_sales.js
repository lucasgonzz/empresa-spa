import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')
import previus_sales from '@/store/vender/previus_sales'
import mixin_vender from '@/mixins/vender'
export default {
	namespaced: true,
	state: {
		previus_sale: {},
		previus_returned_articles: [],
		previus_returned_services: [],
		/*
			Se esta abriendo una venta guardada para editarla, pero la venta todavia no llego.
			Hace falta porque la intencion se conoce ANTES que el modelo: setPreviusSale() lo
			commitea de forma sincrona y despues navega a VENDER, y el created() de Vender.vue
			corre con previus_sale todavia en {}. Sin este flag, set_default_articles() no sabria
			que hay una venta en camino y le agregaria a esa venta los articulos por defecto del
			comercio. Lo apaga limpiar_vender(), junto con previus_sale.
		*/
		abriendo_venta_previa: false,
		updating: false,
		/*
			El vendedor escribio en el campo USD de Moneda.vue (su @input, que bootstrap-vue emite
			solo cuando lo tipea una persona). La prenden SOLO ese camino: iniciar_dolar(),
			cargar_dolar_por_defecto() y restaurar_dolar_si_falta() ponen el dolar del sistema por su
			cuenta y no cuentan como "la toco el vendedor".

			Para que sirve: una venta que se abrio SIN cotizacion recibe el dolar del sistema en el
			campo (iniciar_dolar), y si el PUT lo mandara, la API le grabaria el dolar del dia a una
			venta que nadie quiso recotizar (ver cotizacion_para_el_put_de_la_venta, en
			mixins/vender/previus_sale/moneda_y_cotizacion_del_put.js).

			Vuelve a false con cada setPreviusSale: al abrir otra venta y al limpiar VENDER
			(limpiar_vender commitea setPreviusSale({})).
		*/
		cotizacion_editada_a_mano: false,
		/*
			La acción «Recalcular precios» pasó esta venta de un pedido web a otra lista (misión
			soporte-t205-m68). Con la bandera prendida el PUT declara `cambio_de_lista_de_precios: true`
			y el servidor valida permiso y precio en la lista de cada renglón antes de guardar. Sin ella la
			clave no viaja y la edición es la de siempre.

			Vuelve a false con cada setPreviusSale: al abrir otra venta y al limpiar VENDER.
		*/
		list_changed_in_bulk: false,
	},
	getters: {
		/*
			Reemplaza al indice posicional de previus_sales, que era lo que sostenia el modo
			"estoy editando una venta previa". Ese indice no era un id sino la posicion de la
			venta en el listado ordenado por id DESC, y quedo de la navegacion anterior/siguiente
			por ventas dentro de VENDER que ya no existe.
		*/
		editando_venta_previa(state) {
			return !!(state.previus_sale && state.previus_sale.id) || state.abriendo_venta_previa
		},
	},
	mutations: {
		set_abriendo_venta_previa(state, value) {
			state.abriendo_venta_previa = value
		},
		setPreviusSale(state, value) {
			state.previus_sale = value
			// Otra venta (o ninguna): lo que el vendedor tipeo en el campo USD era de la anterior.
			state.cotizacion_editada_a_mano = false
			// Lo mismo con el cambio de lista en bloque: era de la venta anterior.
			state.list_changed_in_bulk = false
			console.log('store/setPreviusSale')
			console.log(state.previus_sale)
		},
		set_cotizacion_editada_a_mano(state, value) {
			state.cotizacion_editada_a_mano = value
		},
		/**
		 * Prende o apaga la bandera del cambio de lista en bloque (acción «Recalcular precios» de una venta).
		 */
		set_list_changed_in_bulk(state, value) {
			state.list_changed_in_bulk = Boolean(value)
		},
		setPreviusReturnedArticles(state, value) {
			state.previus_returned_articles = value
		},
		setPreviusReturnedServices(state, value) {
			state.previus_returned_services = value
		},
		setUpdating(state, value) {
			state.updating = value
		},
		incrementFilterPage(state) {
			state.filter_page++
		},
		setFilterPage(state, value) {
			state.filter_page = value 
		},
		setTotalFilterPages(state, value) {
			state.total_filter_pages = value 
		},
		setTotalFilterResults(state, value) {
			state.total_filter_results = value 
		},
		addFiltered(state, value) {
			state.filtered = state.filtered.concat(value)
		},
		setLoadingFiltered(state, value) {
			state.loading_filtered = value 
		},
	},
	actions: {
		/*
			Trae la venta por id, en una sola request. Antes eran dos y ninguna usaba el id: se
			pedia la posicion de la venta en el listado y despues la venta en esa posicion, con un
			take($index)->get() que con 35 mil ventas hidrataba miles de ventas completas para
			llegar a una que ya se conocia.

			Y rechaza la promesa cuando falla o cuando no hay modelo. Antes se tragaba el error con
			un console.log y previus_sale quedaba en {}: VENDER se abria sin items y sin barra de
			datos, sin un solo aviso. Ese es el "a veces tampoco aparece la barra" del reporte.
		*/
		getSaleById({ commit }, sale_id) {
			return axios.get('/api/previus-next-by-id/sale/'+sale_id)
			.then(res => {
				if (!res.data.model) {
					return Promise.reject(new Error('La venta '+sale_id+' no existe o no es de este comercio'))
				}
				commit('setPreviusSale', res.data.model)
			})
		},
		updateSale({ commit, state, rootState }, info) {
			// Registra intento de actualización y envía el log acumulado de la sesión de edición.
			commit('vender/append_sale_log', {
				event_key: 'sale_update_attempt',
				source_component: 'vender/previus_sales/updateSale',
				before: null,
				after: {
					sale_id: state.previus_sale.id,
					items_count: rootState.vender.items.length,
					client_id: rootState.vender.client ? rootState.vender.client.id : null,
					total: rootState.vender.total,
				},
				diff: null,
			}, { root: true })
			commit('setUpdating', true)
			console.log('observations:')
			console.log(info.observations)
			// Cuerpo del PUT en una variable: la clave del cambio de lista en bloque se suma sólo si hace falta.
			let sale_body = {
				selected_payment_methods: info.selected_payment_methods,
				client_id: info.client_id,
				items: info.items,
				discounts: info.discounts,
				surchages: info.surchages,
				save_nota_credito: info.save_nota_credito,
				returned_items: info.returned_items,
				nota_credito_description: info.nota_credito_description,
				discounts_in_services: info.discounts_in_services,
				surchages_in_services: info.surchages_in_services,
				current_acount_payment_method_id: info.current_acount_payment_method_id,
				afip_information_id: info.afip_information_id,
				sale_type_id: info.sale_type_id,
				address_id: info.address_id,
				employee_id: info.employee_id,
				to_check: info.to_check,
				checked: info.checked,
				confirmed: info.confirmed,
				observations: info.observations,
				numero_orden_de_compra: info.numero_orden_de_compra,
				omitir_en_cuenta_corriente: info.omitir_en_cuenta_corriente,
				sub_total: info.sub_total,
				total: info.total,
				/*
					🔴 EL TOTAL FORZADO TIENE QUE VIAJAR EN EL PUT, Y TAMBIEN EN NULL.

					`total` de aca arriba ya viaja CON el ajuste aplicado --lo hace
					mixins/vender_set_total.js al final de setTotal()-- y `sub_total` viaja sin el.
					Pero el monto es su propia columna, y SaleController@update la reescribe con lo
					que venga en el request: si el campo no llega, la venta se guarda con el total
					correcto y el ajuste en null, o sea que el comprobante pierde el renglon que lo
					explica y AfipItemCalculator se queda sin la base contra la cual prorratear.

					Va tambien en null cuando no hay forzado --no es un campo opcional que se pueda
					omitir--: es lo que le dice al servidor que esta edicion saco el ajuste.
				*/
				forzar_total_monto: info.forzar_total_monto,
				/*
					🔴 LA LISTA DE PRECIOS VIAJA EN EL PUT, Y TAMBIEN EN NULL.

					Se lee del store y no de `info` para que ningun llamador pueda olvidarla: es
					lo que quedo en vender/price_type despues de abrir la venta (la guardada, la
					del cliente o la por defecto, ver previus_sale/index.js) o de lo que el
					vendedor eligio si pudo cambiarla.

					Va tambien en null a proposito. SaleController@update mira si la clave EXISTE:
					ausente, preserva lo guardado (es lo que manda una SPA vieja); presente y en
					null en una cuenta que vende con listas, contesta 422 y la venta queda como
					estaba. Omitirla "porque es null" seria justamente esconderle al back que esta
					edicion no tiene lista.
				*/
				price_type_id: rootState.vender.price_type ? rootState.vender.price_type.id : null,
				seller_id: info.seller_id,
				fecha_entrega: info.fecha_entrega,
				/*
					🔴 LA FECHA DE LA VENTA VIAJA SIEMPRE EN EL PUT (mision fecha-creacion-editable,
					22/9/2026).

					Es un campo INDEPENDIENTE, de los que SaleController@update lee con
					$request->exists('created_at'): ausente, preserva lo guardado --que es lo que manda
					una SPA vieja, y por eso el cambio es compatible hacia atras--; presente, el back
					compara el DIA contra el guardado y, si cambio, reescribe created_at conservando la
					hora original de la venta.

					Por eso mandarla siempre que se este editando no pisa nada: si el vendedor no toco el
					campo, el dia es el mismo que ya tenia la venta y el back no la toca.
				*/
				created_at: info.created_at,
				/*
					🔴 LA MONEDA VIAJA EN EL PUT Y ES LA SEÑAL DE LA COTIZACION (mision
					edicion-completa-ventas-presupuestos, 8/10/2026).

					`valor_dolar` viaja en TODOS los PUT de venta desde hace meses, y si la venta tenia
					la cotizacion en null viaja con el dolar del sistema que Moneda.vue carga al
					abrirla. Por eso la API no lo puede honrar solo: cualquier edicion comun pisaria la
					cotizacion. La señal es `moneda_id` (SaleController@update):
					  - ausente o null -> ni la moneda ni la cotizacion se tocan (es lo que manda una
					    SPA vieja, y por eso el cambio es compatible hacia atras);
					  - presente -> se guarda la moneda, y la cotizacion si es mayor que cero (null o
					    0 conservan la guardada). Pasar a dolares sin ninguna cotizacion valida es 422
					    `sin_cotizacion_dolar`, y si la venta va a la cuenta corriente el debito pasa a
					    la cuenta de la moneda nueva.
					Esta SPA la manda siempre y NORMALIZADA (nunca null: una venta vieja con moneda
					NULL viaja con 1, si no la API descartaria la cotizacion que el vendedor corrigio).
					No sacarla "porque casi nunca cambia": sin ella la cotizacion editada en el campo
					USD no se guarda.

					Y `valor_dolar` viaja en null cuando es el dolar del sistema que Moneda.vue puso
					solo en una venta que no tenia cotizacion, sin cambio de moneda y sin que el
					vendedor tocara el campo: asi la API no le graba el dolar del dia. Las dos reglas
					estan en mixins/vender/previus_sale/moneda_y_cotizacion_del_put.js.
				*/
				moneda_id: info.moneda_id,
				valor_dolar: info.valor_dolar,
				observations_ocultas: info.observations_ocultas,
				aplicar_recargos_directo_a_items: info.aplicar_recargos_directo_a_items,
				/*
					Flag EFECTIVO de los descuentos adentro del precio (ver el POST en store/vender/vender.js).
					Viaja siempre, tambien en 0: editando se puede APAGAR la opcion, y el 0 es lo que le
					dice a la API que los precios de esta edicion ya no llevan el descuento adentro.
				*/
				aplicar_descuentos_directo_a_items: info.aplicar_descuentos_directo_a_items,
				sale_status_id: info.sale_status_id,
			// Indica si la venta debe descontar stock al actualizarse
			discount_stock: info.discount_stock,
			// Indica si los precios enviados en la actualización incluyen IVA
			iva_aplicado: info.iva_aplicado,
			// Indica si a los artículos sin IVA aplicado se les sumó el IVA (solo con iva_aplicado en 1)
			iva_en_articulos_sin_iva: info.iva_en_articulos_sin_iva,
			// Array de descripciones del cálculo del precio final, serializado como JSON
			price_description: info.price_description,
			// Indica si se debe enviar correo al cliente
			send_mail: info.send_mail,
			// Días opcionales para alerta de cobro (null = reglas globales en backend).
			dias_alerta_venta_no_cobrada_personalizado: info.dias_alerta_venta_no_cobrada_personalizado,
			/*
				🔴 EL CANJE DE PUNTOS TIENE QUE VIAJAR EN EL PUT. NO SACAR ESTOS DOS CAMPOS.

				SaleController@update llama a PuntosCanjeHelper::deshacer($model) SIEMPRE, antes
				de validar y de aplicar. Deshacer devuelve los puntos al cliente y pone las dos
				columnas de la venta en null; despues, aplicar() reescribe el canje leyendolo del
				REQUEST. Si estos campos no llegan, aplicar() no reescribe nada y la venta queda
				sin canje: editar y guardar una venta con canje lo deshacia entero y el total
				subia solo --de $58.600 a $73.000-- contra el comprobante ya impreso.

				🔴 Y VIAJAN CON `total` YA NETEADO, que es como lo deja setTotal() en el store.
				Mandar estos dos campos con el total BRUTO es peor que el bug: se guardaria
				total = $73.000 CON el canje de $14.400 aplicado igual, o sea el cliente paga la
				venta entera y ademas pierde los puntos. El servidor recompone el bruto como
				`total + descuento_puntos` para medir el tope, asi que el total neteado no es un
				detalle de presentacion: es parte del contrato.

				Van tambien en null cuando no hay canje --no es un campo opcional que se pueda
				omitir--: es lo que le dice al servidor que la venta se edito sacando el canje.
			*/
			puntos_canjeados: info.puntos_canjeados,
			descuento_puntos: info.descuento_puntos,
			// Auditoría de acciones realizadas en vender durante la edición de la venta.
			log: rootState.vender.sale_log,
			}

			/*
				Cambio de lista en bloque (misión soporte-t205-m68): la clave se manda SÓLO si el vendedor
				aplicó «Recalcular precios» en esta edición. Sin ella la clave NO existe en el cuerpo y el
				servidor se comporta exactamente como siempre (no valida nada nuevo).
			*/
			if (state.list_changed_in_bulk) {
				sale_body.cambio_de_lista_de_precios = true
			}

			return axios.put('/api/sale/'+state.previus_sale.id, sale_body, {
			/*
				El aviso global del interceptor de main.js se apaga para este PUT: el rechazo
				(409 de venta facturada o cerrada, 422 sin lista de precios, sin cotizacion o con
				un cambio de cuenta corriente que no se puede hacer) lo muestra el catch de
				updateSale() en previus_sale/index.js, con el mensaje del back. Sin esto el
				mismo mensaje salia dos veces.
			*/
			skip_global_error_event: true,
		})
			.then(res => {
				commit('sale/add', res.data.model, {root: true})
				// Si la venta actualizada es la ultima_venta_sesion (mismo ID), refrescarla.
				if (rootState.vender.ultima_venta_sesion && rootState.vender.ultima_venta_sesion.id === res.data.model.id) {
					commit('vender/set_ultima_venta_sesion', res.data.model, {root: true})
				}
				commit('setUpdating', false)
				commit('vender/append_sale_log', {
					event_key: 'sale_update_success',
					source_component: 'vender/previus_sales/updateSale',
					before: null,
					after: {
						sale_id: res.data.model.id,
						sale_num: res.data.model.num,
					},
					diff: null,
				}, { root: true })

				/*
					Se devuelve la respuesta: updateSale() (previus_sale/index.js) compara la venta que
					guardo el servidor con la original para avisar el cambio de cuenta corriente y para
					detectar una API que no guardo la moneda. Hasta esta mision la promesa resolvia en
					undefined y nadie la leia.
				*/
				return res
			})
			.catch(err => {
				commit('setUpdating', false)
				commit('vender/append_sale_log', {
					event_key: 'sale_update_error',
					source_component: 'vender/previus_sales/updateSale',
					before: null,
					after: {
						message: err && err.message ? err.message : 'unknown_error',
					},
					diff: null,
				}, { root: true })

				/*
					🔴 SE RELANZA. Hasta esta mision este catch se tragaba el error con un alert: la
					promesa RESOLVIA, y en previus_sale/index.js corria el .then de updateSale()
					--toast "Venta actualizada", subida de adjuntos y cancelPreviusSale()-- encima
					de un 409 (venta facturada o cerrada) o del 422 nuevo de la lista de precios. O
					sea: el back rechazaba, el vendedor leia que se actualizo, y la edicion se
					limpiaba con lo que habia corregido adentro. El catch del mixin, que muestra el
					mensaje del back y deja la edicion abierta, nunca llegaba a correr.
				*/
				return Promise.reject(err)
			})
		},
	},
	modules: {
	}
}
