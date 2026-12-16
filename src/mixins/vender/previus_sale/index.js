import { inicializar_cotizacion } from '@/utils/cotizacion_por_articulo'
// import set_employee_vender from '@/mixins/set_employee_vender'
// import vender from '@/mixins/vender'


import moment from 'moment'
import vender_set_total from '@/mixins/vender_set_total'
import limpiar_vender from '@/mixins/vender/limpiar_vender'
import limpiar_actualizandose_por from '@/mixins/vender/previus_sale/limpiar_actualizandose_por'
import price_types from '@/mixins/vender/price_types'
import default_payment_method from '@/mixins/vender/default_payment_method'
import price_ranges from '@/mixins/vender/price_ranges'
import axios from 'axios'
import payment_methods from '@/mixins/vender/guardar_venta/chequeos/payment_methods'
/*
	Por limpiar_afip(), que cancelPreviusSale() necesita (ver el comentario ahi). El mixin no
	tiene data() ni hooks: solo computed y metodos, y ninguno choca con los componentes que
	mezclan este mixin.
*/
import facturar from '@/mixins/vender/guardar_venta/facturar'
import { env } from '@/runtime_config'
import { comprobante_con_recargos_en_precios_sin_registro } from '@/utils/recargos_en_precios'
import { comprobante_con_descuentos_en_precios_sin_registro } from '@/utils/descuentos_en_precios'
/*
	Junta en UN renglon con varios precios las filas que guardo un renglon de varios precios (ver
	getItemsPreviusSale(), al final).
*/
import { reagrupar_renglones_con_varios_precios } from '@/utils/varios_precios_guardados'
/*
	El aviso de que la venta cambio de cuenta corriente, que updateSale() muestra cuando el PUT sale
	bien (mision edicion-completa-ventas-presupuestos, 8/10/2026). Solo metodos, con prefijo
	`cambio_de_cuenta_` y sin data(): este mixin lo mezclan una docena de componentes.
*/
import aviso_cambio_de_cuenta, { moneda_de_cuenta_normalizada } from '@/mixins/vender/previus_sale/aviso_cambio_de_cuenta'
// La moneda y la cotizacion que viajan en el PUT de la venta (updateSale). Ver el archivo.
import { moneda_para_el_put_de_la_venta, cotizacion_para_el_put_de_la_venta } from '@/mixins/vender/previus_sale/moneda_y_cotizacion_del_put'

/**
 * Reconstruye `modal_payment_methods` --los metodos de pago con su descuento / recargo-- a partir
 * de las filas FINALES de un reparto, con la misma forma que le arma Buttons.vue::calcular() y de
 * la que lee vender_set_total.js. Solo entran las filas que tienen un ajuste: las demas no mueven
 * el total.
 *
 * Es una funcion pura y exportada porque la usan DOS caminos que tienen que dar lo mismo:
 * reabrir un presupuesto de contado (ajustes_del_cobro_del_presupuesto, mas abajo) y el "Listo"
 * del reparto que abre el cartel de guardar un presupuesto (payment-methods/Buttons.vue). En los
 * dos la API calcula el ajuste del total desde estas mismas filas (BudgetCobroHelper::
 * ajuste_por_metodos_de_pago), asi que la SPA tiene que calcularlo desde ellas tambien.
 *
 * @param {Array} filas Filas del reparto (con discount_amount / surchage_amount).
 * @param {Array} metodos_de_pago Catalogo de metodos de pago del store.
 * @returns {Array}
 */
export function ajustes_del_cobro_de_filas(filas, metodos_de_pago) {
	let ajustes = []

	filas.forEach(fila => {
		if (!Number(fila.discount_amount) && !Number(fila.surchage_amount)) {
			return
		}

		let metodo = metodos_de_pago.find(pay => {
			return pay.id == fila.current_acount_payment_method_id
		})

		ajustes.push({
			...metodo,
			amount: '',
			discount_amount: fila.discount_amount,
			surchage_amount: fila.surchage_amount,
			caja_id: fila.caja_id,
		})
	})

	return ajustes
}

export default {
	mixins: [price_ranges, limpiar_vender, limpiar_actualizandose_por, price_types, vender_set_total, default_payment_method, payment_methods, facturar, aviso_cambio_de_cuenta],
	// mixins: [vender, set_employee_vender, vender_set_total],
	data() {
		return {
			loading_index: false,
		}
	},
	computed: {
		fecha_entrega() {
			return this.$store.state.vender.fecha_entrega
		},
		valor_dolar() {
			return this.$store.state.vender.valor_dolar
		},
		seller_id() {
			return this.$store.state.vender.seller_id
		},
		total() {
			return this.$store.state.vender.total
		},
		sub_total() {
			return this.$store.state.vender.sub_total
		},
	},
	methods: {
		/*
			Abre una venta guardada para actualizarla.

			Ya no hay round-trip por la posicion de la venta: se llama derecho a la carga por id.
			El chequeo de `actualizandose_por` que habia aca estaba inerte —el endpoint nunca
			devolvio ese campo, el codigo que lo devolvia esta comentado en el controlador— y se
			deja inerte a proposito: hay valores viejos de actualizandose_por_id en produccion y
			activarlo empezaria a bloquear ventas que no esta editando nadie.

			El flag va ANTES de navegar y de forma sincrona: es lo que le dice a
			set_default_articles() que hay una venta en camino, y ese guard corre en el created()
			de Vender.vue, medio segundo antes de que la venta llegue.
		*/
		setPreviusSale(sale) {
			this.$store.commit('vender/previus_sales/set_abriendo_venta_previa', true)
			this.callGetSale(sale.id)
			console.log('redirigiendo a vender')
			this.$router.push({name: 'vender', params: {view: 'remito'}})
		},
		callGetSale(sale_id) {

			/*
				🔴 Lo que la venta EN CURSO tenia y no puede pasarle a la que se abre. Abrir una
				venta guardada no pasa por limpiar_vender (setPreviusSale solo prende el flag y
				navega), asi que estos dos sobrevivian:

				- guardar_como_presupuesto: con el toggle prendido en la venta en curso, el boton
				  pasaba a decir "Guardar Presupuesto" y BtnGuardar.saveSale() creaba un presupuesto
				  NUEVO con las lineas de la venta abierta, y la venta quedaba sin actualizar. Una
				  venta guardada es una venta: se apaga siempre. Un presupuesto no entra por aca
				  (BtnActualizarEnVender lo abre por su cuenta y lo prende despues).
				- pending_attachments: los adjuntos que el vendedor habia cargado en la venta en
				  curso se subian, al guardar, a la venta editada (updateSale los toma del store).

				Van ACA y no en set_datos_para_actualizar_en_vender, que comparte con el presupuesto.
			*/
			this.$store.commit('vender/setGuardarComoPresupuesto', 0)
			this.$store.commit('vender/clearPendingAttachments')

			this.$store.commit('auth/setMessage', 'Cargando venta')
			this.$store.commit('auth/setLoading', true)
			this.$store.dispatch('vender/previus_sales/getSaleById', sale_id)
			.then(() => {

				setTimeout(() => {
					this.$store.commit('auth/setLoading', false)
					
					// Cuando cambia el total, seteo los metodos de pago desde el modal

					this.$store.commit('vender/setToCheck', this.previus_sale.to_check)
					this.$store.commit('vender/setChecked', this.previus_sale.checked)
					this.$store.commit('vender/setConfirmed', this.previus_sale.confirmed)

					this.set_datos_para_actualizar_en_vender(this.previus_sale)
					
					this.setPreviusReturnedArticles()
					this.setPreviusReturnedServices()

					// Precargar adjuntos de la venta
					if (this.previus_sale && this.previus_sale.id) {
						this.load_previus_sale_attachments(this.previus_sale.id)
					}
				}, 500)
			})
			.catch(err => {
				/*
					Antes esto era un console.log y nada mas: la venta no cargaba, VENDER quedaba
					vacio y el usuario no se enteraba de que habia fallado algo.
				*/
				console.log(err)
				this.$toast.error('No se pudo cargar la venta')
				this.$store.commit('auth/setLoading', false)

				/*
					🔴 limpiar_vender() y no solo apagar el flag: al llegar aca el created() de
					Vender.vue YA corrio y ya se salteo los cinco defaults del comercio -porque
					para el se estaba abriendo una venta guardada- y ya dejo marcada la venta como
					inicializada. Si solo se apagara el flag, el operador quedaria en una venta
					nueva sin lista de precios, sin metodo de pago, sin caja, sin articulos por
					defecto y sin siempre_omitir_en_cuenta_corriente, y salir del modulo y volver
					no lo arreglaria: la marca de inicializada ya esta puesta. El caso mas caro es
					justo el ultimo, porque el comercio terminaria registrando la venta en la
					cuenta corriente del cliente contra su propia configuracion.

					limpiar_vender() apaga el flag, apaga esa marca y vuelve a aplicar los
					defaults, que es exactamente el estado al que hay que volver cuando la venta
					que se pidio abrir no se pudo abrir.
				*/
				this.limpiar_vender()
			})
		},
		load_previus_sale_attachments(sale_id) {
			axios.get(env('VUE_APP_API_URL') + '/api/sale-article-attachment/by-sale/' + sale_id)
				.then(res => {
					this.$store.commit('vender/setSaleAttachments', res.data.models)
				})
				.catch(err => {
					console.log('Error al cargar adjuntos:', err)
				})
		},
		set_discounts_store_with_pivot_percetage(previus_discounts) {

			previus_discounts.forEach(previus_discount => {

				let store_discount = this.$store.state.discount.models.find(discount => {
					return discount.id == previus_discount.id 
				})

				if (typeof store_discount == 'undefined') {
					previus_discount.percentage = previus_discount.pivot.percentage
					this.$store.commit('discount/add', previus_discount)
				} else {

					if (previus_discount.pivot.percentage != store_discount.percentage) {

						/*
							🔴 El porcentaje VIGENTE del catalogo se guarda en updated_percentage UNA sola
							vez. Si ya tiene valor es porque otro comprobante abierto antes --sin pasar
							por limpiar_vender, que es lo unico que lo anula (limpiar_descuentos)-- ya lo
							guardo, y lo que hay ahora en `percentage` es el porcentaje HISTORICO de ese
							otro comprobante, no el vigente.

							La secuencia que lo rompia: catalogo al 10 %; abrir la venta A (pivote 8 %)
							dejaba updated 10 y percentage 8; ir a Ventas y abrir la venta B (pivote 5 %)
							sin cancelar la A --setPreviusSale no limpia-- daba 5 != 8, y entonces
							updated pasaba a 8 y percentage a 5; cancelar restauraba el 8, y el catalogo
							quedaba al 8 % HASTA RECARGAR LA PAGINA: toda venta nueva que tildara ese
							descuento lo aplicaba al 8 % y lo mandaba al back como vigente, y el panel
							mostraba "8 %" como si fuera el configurado. Es la clase "estado derivado
							guardado en su propio slot" (APRENDER_NO_PARCHEAR): el guard va sobre la
							fuente, no sobre el que restaura.
						*/
						if (
							store_discount.updated_percentage === null
							|| typeof store_discount.updated_percentage == 'undefined'
						) {
							store_discount.updated_percentage = store_discount.percentage
						}

						store_discount.percentage = previus_discount.pivot.percentage

					}
				}
			})
		},
		set_surchages_store_with_pivot_percetage(previus_surchages) {

			previus_surchages.forEach(previus_surchage => {

				let store_surchage = this.$store.state.surchage.models.find(surchage => {
					return surchage.id == previus_surchage.id 
				})

				if (typeof store_surchage == 'undefined') {
					previus_surchage.percentage = previus_surchage.pivot.percentage
					this.$store.commit('surchage/add', previus_surchage)
				} else {

					if (previus_surchage.pivot.percentage != store_surchage.percentage) {

						/*
							Mismo guard, mismo motivo que en set_discounts_store_with_pivot_percetage:
							el porcentaje vigente se guarda una sola vez, o abrir dos comprobantes
							seguidos deja el catalogo de recargos con el porcentaje historico del
							primero hasta recargar la pagina.
						*/
						if (
							store_surchage.updated_percentage === null
							|| typeof store_surchage.updated_percentage == 'undefined'
						) {
							store_surchage.updated_percentage = store_surchage.percentage
						}

						store_surchage.percentage = previus_surchage.pivot.percentage

					}

				}

			})

		},
		set_datos_para_actualizar_en_vender(model) {
			// Evita que la hidratación del store genere entradas falsas en sale_log.
			this.$store.commit('vender/set_sale_log_paused', true)
			console.log('set_datos_para_actualizar_en_vender model')
			console.log(model)
			let items = this.getItemsPreviusSale(model)
			this.$store.commit('vender/setItems', items)
			console.log('quedaron estos items:')
			console.log(items)



			this.$store.commit('vender/setDiscountsInServices', model.discounts_in_services)
			this.$store.commit('vender/setSurchagesInServices', model.surchages_in_services)

			/*
				El flag de aplicar los recargos directo a los precios se restaura igual que los dos
				de arriba. Sin esto quedaba siempre en 0 al abrir una venta o un presupuesto para
				editarlo, y aplicar_surchages() volvia a sumar al total un recargo que el precio del
				renglon ya traia adentro: el presupuesto se re-guardaba inflado.

				Desde la mision recargos-en-precios-editable (28/9/2026) el vendedor lo puede prender
				y apagar editando: getPriceVender() rearma el precio de cada renglon desde su precio
				SIN recargos (pivot.price_sin_recargos_de_venta, o el price si esa base es null) y le
				vuelve a meter los recargos solo si la opcion esta prendida. Restaurarlo sigue siendo
				obligatorio: es lo que hace que, sin tocar nada, el precio y el total salgan iguales a
				los guardados.

				Number() y no la verdad del valor a secas: la columna es nullable, asi que un modelo
				viejo lo trae en null --queda en 0, el default del store-- y un "0" serializado como
				string seria truthy.
			*/
			this.$store.commit('vender/set_aplicar_recargos_directo_a_items', Number(model.aplicar_recargos_directo_a_items) ? 1 : 0)

			/*
				🔴 Comprobante LEGADO (decision 1 de Lucas): guardado con la opcion prendida antes de
				que los renglones registraran su precio sin recargos. Queda bloqueado como antes
				(Surchages.vue) y getPriceVender() usa sus precios tal cual. La regla, y por que no se
				adivina la base dividiendo por el factor, esta en utils/recargos_en_precios.js.

				Se calcula UNA vez, aca, con lo que el comprobante tiene GUARDADO (su flag, sus
				recargos, su surchages_in_services y sus pivots), y no con el store: lo que el
				vendedor toque despues no puede des-bloquear un precio del que no se sabe la base.
				Va ANTES del setTotal() del final de este metodo, que es el primero en leerlo.

				Lo resetea limpiar_vender(), que es por donde salen todos los caminos (guardar,
				cancelar, limpiar, guardar el presupuesto).
			*/
			this.$store.commit('vender/set_recargos_en_precios_sin_registro', comprobante_con_recargos_en_precios_sin_registro(model))

			/*
				🔴 El flag de los DESCUENTOS adentro del precio (mision
				descuentos-aplicar-al-precio-del-articulo, 8/10/2026) se restaura igual que el de recargos, y
				por lo mismo: sin esto quedaba en 0 al abrir una venta o un presupuesto para editarlo, y
				aplicar_discounts() volvia a restar al total un descuento que el precio del renglon ya
				traia adentro (el comprobante se re-guardaba con el descuento DOS veces).

				Se restaura el flag que el comprobante tiene guardado; que sea EFECTIVO lo decide
				factor_de_descuentos_de_venta() con los descuentos que carga mas abajo, y es lo que viaja
				al guardar. Number() y no la verdad del valor a secas: la columna es nullable (un
				comprobante viejo lo trae en null y queda en 0) y un "0" serializado seria truthy.

				Un legado de recargos NO apaga este flag: puede venir en 1 (los dos flags guardados en 1 con
				las bases en NULL), y entonces los precios ya traen el descuento adentro. Apagarlo hacia que
				el pie lo restara de nuevo y que se guardara con el flag en 0.
			*/
			this.$store.commit('vender/set_aplicar_descuentos_directo_a_items', Number(model.aplicar_descuentos_directo_a_items) ? 1 : 0)

			/*
				🔴 Comprobante LEGADO DE DESCUENTOS: guardado con la opcion en 1 pero sin el precio original
				de algun renglon elegible. Puede pasar porque un presupuesto con el descuento adentro se
				edito en el ABM generico de Presupuestos (la API pone las bases en NULL y preserva el flag) o
				porque una SPA vieja cacheada lo reescribio. Sus precios YA tienen el descuento adentro: sin
				este chequeo, getPriceVender() tomaba el price como si estuviera limpio y le metia el
				descuento otra vez (95 -> 85,50 al abrirlo, sin tocar nada), y de ahi se guardaba.

				Queda bloqueado como el legado de recargos: los precios guardados se usan tal cual, el pie
				no resta los descuentos, el flag sigue en 1 y Discounts.vue bloquea los controles. La regla,
				y por que no se adivina la base, esta en utils/descuentos_en_precios.js.

				Se calcula UNA vez, aca, con lo que el comprobante tiene GUARDADO (su flag, sus descuentos,
				su discounts_in_services y sus pivots) y no con el store, y va ANTES del setTotal() del final
				de este metodo, que es el primero en leerlo. Lo resetea limpiar_vender().
			*/
			this.$store.commit('vender/set_descuentos_en_precios_sin_registro', comprobante_con_descuentos_en_precios_sin_registro(model))

			if (model.discounts.length) {
				
				this.set_discounts_store_with_pivot_percetage(model.discounts)

				let discounts = model.discounts.map(discount => discount.id)

				this.$store.commit('vender/setDiscountsId', discounts)

			} else {
				this.$store.commit('vender/setDiscountsId', [])
			}
			if (model.surchages.length) {

				this.set_surchages_store_with_pivot_percetage(model.surchages)

				let surchages = model.surchages.map(discount => discount.id)

				this.$store.commit('vender/setSurchagesId', surchages)

			} else {
				this.$store.commit('vender/setSurchagesId', [])
			}
			if (model.client) {
				this.$store.commit('vender/setClient', model.client)
			} else {
				this.$store.commit('vender/setClient', null)
			}

			/*
				🔴 LA LISTA DE PRECIOS DEL COMPROBANTE QUE SE ESTA EDITANDO, SIEMPRE COMO OBJETO.

				La que quedo guardada en el comprobante manda. Si no tiene, la del cliente: pero el
				OBJETO del catalogo, no `client.price_type_id` pelado como se hacia hasta esta
				mision --ese id en vender/price_type dejaba `price_type_vender.id` en undefined, y
				un articulo agregado durante la edicion se preciaba con su final_price base--.

				Y si tampoco el cliente tiene y la cuenta vende con listas, la lista por defecto del
				comercio (mayor position, mismo criterio que el back), en vez de null: con null el
				PUT viajaba sin lista y el articulo nuevo salia a precio base.

				Lo que esta lista NO hace es re-preciar lo que ya estaba: las lineas existentes
				conservan su pivot.price (from_pivot en vender_set_total.js), asi que resolverla
				aca no cambia ningun importe del comprobante. Solo un articulo que se agregue en
				esta edicion se precia con ella, y es lo que viaja en price_type_id del PUT.

				Y antes de caer a la del cliente, el propio price_type_id del comprobante resuelto
				contra el catalogo: un endpoint que no embeba la relacion `price_type` no puede
				hacer que una venta que TENIA lista la pierda en el PUT (o la cambie por la del
				cliente, que puede ser otra). Si el id no esta en el catalogo --la lista se borro--,
				la venta no tiene lista, y se sigue con el cliente y el default.

				El criterio vive en price_types.js (resolver_lista_de_comprobante_guardado) porque
				lo usa tambien setPriceType() cuando el catalogo llega DESPUES de abrir el
				comprobante: ahi se propone la misma lista que aca. Si el catalogo esta vacio en
				este momento, queda null y ese camino la resuelve cuando llega.
			*/
			let lista_del_comprobante = this.resolver_lista_de_comprobante_guardado(model)

			this.$store.commit('vender/setPriceType', lista_del_comprobante ? lista_del_comprobante : null)

			this.$store.commit('vender/setSellerId', model.seller_id)

			/*
				El cobro al vender (misión masquito-puntos-por-metodo-de-pago) se decide sólo en el alta: el PUT
				de la edición nunca lo manda. Se vacía el renglón para que no pase de la venta anterior a esta;
				corregir un cobro ya hecho se hace desde la cuenta corriente del cliente.
			*/
			this.$store.commit('vender/reset_cobro_al_vender')

			if (model.current_acount_payment_method_id) {
				this.$store.commit('vender/setCurrentAcountPaymentMethodId', model.current_acount_payment_method_id)
			} else {
				this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)
			}

			/*
				La venta que se esta cargando trae su propio reparto (o ninguno): los montos de
				descuento/recargo que hayan quedado del reparto anterior no tienen nada que ver
				con ella. Se limpian antes de setear el reparto nuevo, no dentro de cada rama.
			*/
			this.$store.commit('vender/set_modal_payment_methods', [])

			/*
				🔴 PRESUPUESTO DE CONTADO (mision presupuesto-contado-o-cuenta-corriente, 1/10/2026).

				Un presupuesto que el vendedor guardo con "No, se cobra al confirmar" trae su reparto de
				metodos de pago en `selected_payment_methods`. Al reabrirlo se cargan las filas en el
				store y se reconstruye `modal_payment_methods` con los descuentos / recargos de esas
				filas: es lo que le permite a setTotal() --el del final de este metodo-- reproducir el
				total NETO guardado. Sin eso la pantalla mostraria el bruto, un numero distinto del que
				muestra el listado de presupuestos, y al volver a guardar el total que viaja no
				coincidiria con el que el vendedor vio.

				El metodo unico va en 0 a proposito: setTotal() solo aplica el ajuste del reparto sin
				un metodo unico elegido (ver aplicar_payment_method_discounts_a_total_repartido_del_modal).

				Al volver a guardar, el cartel arranca el reparto de cero (no se precarga el modal): asi
				el reparto siempre suma el total vigente.
			*/
			let cobro_del_presupuesto = this.filas_de_cobro_del_presupuesto(model)

			if (cobro_del_presupuesto.length) {
				this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)
				this.$store.commit('vender/setSelectedPaymentMethods', cobro_del_presupuesto)
				this.$store.commit('vender/set_modal_payment_methods', this.ajustes_del_cobro_del_presupuesto(cobro_del_presupuesto))
			} else if (model.current_acount_payment_methods
				&& model.current_acount_payment_methods.length == 1) {
				// Venta con un único método de pago: se setea el id y se limpia el reparto múltiple.
				this.$store.commit('vender/setCurrentAcountPaymentMethodId', model.current_acount_payment_methods[0].id)
				this.$store.commit('vender/setSelectedPaymentMethods', [])
			} else if (model.current_acount_payment_methods
				&& model.current_acount_payment_methods.length > 1) {
				// Venta con múltiples métodos de pago: no hay un único método, se precarga
				// el reparto (selected_payment_methods) reconstruyendo cada entrada desde el
				// pivot de current_acount_payment_methods, con las mismas llaves que espera
				// el backend (PaymentMethodHelper::attach_payment_methods) para poder
				// actualizar la venta sin re-ingresar los métodos.
				this.$store.commit('vender/setCurrentAcountPaymentMethodId', 0)
				// Array donde se arma el reparto de métodos de pago precargado.
				let selected_payment_methods = []
				model.current_acount_payment_methods.forEach(pm => {
					selected_payment_methods.push({
						current_acount_payment_method_id: pm.id,
						amount: pm.pivot.amount,
						amount_cotizado: pm.pivot.amount_cotizado,
						cotizacion: pm.pivot.cotizacion,
						moneda_id: pm.pivot.moneda_id,
						cuota_id: pm.pivot.cuota_id ? pm.pivot.cuota_id : 0,
						caja_id: pm.pivot.caja_id ? pm.pivot.caja_id : 0,
						discount_amount: pm.pivot.discount_amount,
					})
				})
				this.$store.commit('vender/setSelectedPaymentMethods', selected_payment_methods)
			} else {
				// Sin métodos de pago (o venta a cuenta corriente): se limpia el reparto
				// para que no herede el de una venta previa cargada anteriormente.
				this.$store.commit('vender/setSelectedPaymentMethods', [])
			}

			/*
				🔴 INCONDICIONALES, no `if (model.x)`: lo que el comprobante guardado NO tiene vuelve
				a 0 / vacio / null, en vez de heredar lo que tuviera la venta EN CURSO en el momento
				de abrirlo (setPreviusSale no pasa por limpiar_vender, y beforeRouteLeave de
				Vender.vue ya no cancela nada).

				Con el `if`, una venta en curso con punto de venta elegido contaminaba a la que se
				abria: el PUT manda afip_information_id y SaleController@update lo asigna pelado, asi
				que la venta editada quedaba marcada para facturar con un punto de venta que nadie
				eligio para ella. Lo mismo con el tipo de venta, el numero de orden de compra y la
				fecha de entrega, que ademas mete la venta editada en "por entregar".

			*/
			this.$store.commit('vender/setAfipInformationId', model.afip_information_id ? model.afip_information_id : 0)

			/*
				🔴 El empleado de la venta se restaura SIEMPRE, tambien cuando es null (venta del
				dueño). Hasta la tanda 2 de vender-lista-obligatoria iba con `if (model.employee_id)`:
				una venta del dueño abierta por un empleado dejaba en el store el id del empleado
				logueado (lo pone setEmployeeVender), el PUT lo mandaba, y SaleController@update se
				lo asignaba: la venta del dueño quedaba a nombre del empleado que la edito. Con el
				null en el store, el PUT manda employee_id null y el back (que ahora preserva el
				empleado de la venta cuando no le llega uno > 0) la deja como estaba.

				El select de empleado (header-2/.../Employee.vue) esta deshabilitado en edicion y
				tolera el null (queda sin opcion marcada, no revienta); cancelPreviusSale() vuelve a
				poner el del usuario logueado con setEmployeeVender() para la venta siguiente. Un
				presupuesto tambien trae employee_id (el back lo escribe al crearlo) y su PUT no lo
				manda, asi que ahi no cambia nada.
			*/
			this.$store.commit('vender/setEmployeeId', model.employee_id)

			if (model.address_id) {
				this.$store.commit('vender/setAddressId', model.address_id)
			} else {
				this.$store.commit('vender/setAddressId', 0)
			}
			this.$store.commit('vender/setSaleTypeId', model.sale_type_id ? model.sale_type_id : 0)
			this.$store.commit('vender/set_numero_orden_de_compra', model.numero_orden_de_compra ? model.numero_orden_de_compra : '')
			this.$store.commit('vender/set_fecha_entrega', model.fecha_entrega ? model.fecha_entrega.split('T')[0] : null)
			/*
				Fecha de la venta. Viene del back como ISO en UTC ('2026-09-23T01:30:00.000000Z'), y
				al campo de la etapa 1 --un <input type="date">-- hay que darle solo el 'YYYY-MM-DD':
				si le llega el ISO entero no muestra nada.

				🔴 Se parsea con moment y NO se corta por la T, y esto es exactamente al reves de lo
				que decia este comentario hasta el 22/9/2026. La memoria de "no lo parsees, corre la
				fecha tres horas" es del lado PHP: alla, reasignarle a un `created_at` de Eloquent un
				ISO con Z lo corre +3 h (ver SaleHelper::resolver_created_at()). Del lado JS pasa lo
				contrario: `moment(iso)` convierte el instante a la zona del navegador --que es la
				del comercio-- y devuelve el dia que el vendedor vio, mientras que `.split('T')[0]`
				se queda con el dia UTC, que entre las 21:00 y la medianoche es el dia SIGUIENTE.

				El daño de cortar por la T era acumulativo: el campo mostraba el 23, el vendedor
				guardaba sin tocar nada, el back veia que el dia cambio y reescribia la venta al 23,
				y en la siguiente edicion se corria de nuevo. Un dia por guardado.

				Si la venta no trajera created_at se manda null --o sea "no toques la fecha"-- y no
				hoy: no saber la fecha no puede traducirse en reescribirla con la de hoy.
			*/
			this.$store.commit('vender/set_created_at', model.created_at ? moment(model.created_at).format('YYYY-MM-DD') : null)

			/*
				Un presupuesto es de contado SOLO con "omitir" en 1 Y un reparto (la regla de la API). Si
				la API nueva lo devuelve --la clave `selected_payment_methods` viene aunque sea en
				null--, "omitir" se restaura segun esa regla y no pelado: un presupuesto viejo con
				omitir en 1 y sin reparto (de antes del 18/9/2026) es cuenta corriente para la API, y
				mostrarlo como de contado preseleccionaria "No" en el cartel por nada. Una venta, o un
				presupuesto de una API anterior, no trae la clave y conserva su valor.
			*/
			let omitir_a_restaurar = model.omitir_en_cuenta_corriente

			if (typeof model.selected_payment_methods != 'undefined') {
				omitir_a_restaurar = cobro_del_presupuesto.length ? 1 : 0
			}

			this.$store.commit('vender/set_omitir_en_cuenta_corriente', omitir_a_restaurar)

			this.$store.commit('vender/setObservations', model.observations)
			this.$store.commit('vender/setObservationsOcultas', model.observations_ocultas)
			this.$store.commit('vender/set_omitir_en_cuenta_corriente', omitir_a_restaurar)
			this.$store.commit('vender/set_moneda_id', model.moneda_id)
			this.$store.commit('vender/set_valor_dolar', model.valor_dolar)
			this.$store.commit('vender/set_sale_status_id', model.sale_status_id)
			// Seteamos discount_stock desde la venta que se está actualizando
			this.$store.commit('vender/set_discount_stock', model.discount_stock)
			// "Entregar por remitos": una venta por remitos se edita siempre por remitos (el interruptor queda bloqueado)
			this.$store.commit('vender/set_uses_delivery_notes', model.uses_delivery_notes)
			// Seteamos iva_aplicado desde la venta que se está actualizando
			this.$store.commit('vender/set_iva_aplicado', model.iva_aplicado)
			/*
				"Sumar IVA a los artículos sin IVA" (mision iva-a-articulos-sin-iva-en-vender, 1/10/2026).
				Esta funcion la comparten la venta y el presupuesto ("Actualizar en VENDER"), asi que
				los dos lo restauran por aca, igual que iva_aplicado. Normalizado a 0/1: una venta o un
				presupuesto guardado antes de esta mision (o una API vieja) no lo trae y queda en 0; y
				con "Precios con IVA" apagado no tiene efecto, asi que tambien queda en 0. Restaurarlo es
				lo que hace que, sin tocar nada, cada renglon salga igual al guardado (getPriceVender()
				compara contra los flags del comprobante, ver utils/iva_en_vender.js).
			*/
			this.$store.commit('vender/set_iva_en_articulos_sin_iva', (Number(model.iva_aplicado) == 1 && Number(model.iva_en_articulos_sin_iva) == 1) ? 1 : 0)
			this.$store.commit('vender/set_send_mail', Number(model.send_mail))

			// Umbral opcional de alerta de cobro persistido en la venta (null = usar reglas globales).
			if (model.dias_alerta_venta_no_cobrada_personalizado !== undefined && model.dias_alerta_venta_no_cobrada_personalizado !== null) {
				this.$store.commit('vender/set_dias_alerta_venta_no_cobrada_personalizado', model.dias_alerta_venta_no_cobrada_personalizado)
			} else {
				this.$store.commit('vender/set_dias_alerta_venta_no_cobrada_personalizado', null)
			}

			// alert('valor_dolar: '+this.$store.state.vender.valor_dolar)

			// this.setItemsPrices(false, true)

			/*
				🔴 EL CANJE DE PUNTOS DE LA VENTA QUE SE ESTA EDITANDO. VA ANTES DEL setTotal()
				DE ABAJO, NO DESPUES.

				setTotal() sin argumento recalcula el total desde los items, y adentro de esa
				cuenta aplicar_canje_de_puntos() (mixins/vender_set_total.js) lee
				`vender.descuento_puntos` del store. Si el canje no esta commiteado todavia, ese
				metodo sale por su early return y EL TOTAL QUEDA BRUTO: abrir una venta con canje
				para editarla la subia sola --de $58.600 a $73.000-- sin que nadie tocara nada, y
				el comprobante ya impreso dejaba de coincidir con lo guardado.

				Se commitea siempre, tambien la rama sin canje: limpiar_vender() deja estos dos
				campos en null, pero cargar una venta sin canje despues de una con canje tiene que
				limpiarlos igual, y depender de que alguien mas lo haya hecho es como aparecio
				este bug.

				Number() y no la verdad del valor a secas: son decimal(20,2) de la base y Laravel
				los serializa como string, asi que un "0.00" seria truthy.
			*/
			if (Number(model.puntos_canjeados) > 0) {
				this.$store.commit('vender/set_puntos_canjeados', Number(model.puntos_canjeados))
				this.$store.commit('vender/set_descuento_puntos', Number(model.descuento_puntos))
			} else {
				this.$store.commit('vender/set_puntos_canjeados', null)
				this.$store.commit('vender/set_descuento_puntos', null)
			}

			/*
				🔴 EL TOTAL FORZADO DE LA VENTA O DEL PRESUPUESTO QUE SE ESTA EDITANDO. VA ANTES
				DEL setTotal() DE ABAJO, POR EL MISMO MOTIVO QUE EL CANJE DE PUNTOS.

				setTotal() recalcula el total desde los items y aplica el ajuste al final leyendo
				`vender.forzar_total_monto` del store. Si el monto no esta commiteado todavia, el
				total vuelve al bruto: abrir para editar una venta que se habia forzado en 4.000 la
				mostraba en 4.012, y guardar asi le cobraba al cliente 12 pesos que nadie le
				aviso que iba a pagar. Es exactamente el agujero que tenia la version vieja de esta
				extension, que no restauraba nada.

				Se commitea siempre, tambien la rama sin forzado: abrir una venta sin ajuste
				despues de una con ajuste tiene que dejar el campo limpio, y depender de que
				limpiar_vender() haya pasado antes es como aparecen estos bugs.

				Number() y no la verdad del valor a secas: es decimal(22,2) y Laravel lo serializa
				como string, asi que un "0.00" seria truthy.
			*/
			if (Number(model.forzar_total_monto)) {
				this.$store.commit('vender/set_forzar_total_monto', Number(model.forzar_total_monto))
			} else {
				this.$store.commit('vender/set_forzar_total_monto', null)
			}

			// Una venta guardada a cuenta nunca hereda datos de cobros directos de la edición anterior.
			if (this.$store.getters['vender/cuenta_corriente_elegida']) {
				this.elegir_cuenta_corriente_como_medio()
			}
			this.setTotal()
			// Log limpio solo para cambios posteriores a la carga de la venta a editar.
			this.$store.commit('vender/init_sale_log')
			this.$store.commit('vender/set_sale_log_paused', false)
		},
		/**
		 * Las filas del reparto de metodos de pago de un presupuesto GUARDADO de contado, o [] si va a
		 * la cuenta corriente (o si el modelo es una venta, que no trae `selected_payment_methods`).
		 *
		 * Misma regla que aplica la API para decidir que un presupuesto es de contado: "omitir en
		 * cuenta corriente" prendido Y al menos una fila con un metodo de pago. Una fila sin metodo
		 * no cuenta: no hay nada que cobrar con ella.
		 *
		 * @param {Object} model Presupuesto o venta que se abre en VENDER.
		 * @returns {Array}
		 */
		filas_de_cobro_del_presupuesto(model) {
			if (!Number(model.omitir_en_cuenta_corriente)) {
				return []
			}

			if (!Array.isArray(model.selected_payment_methods)) {
				return []
			}

			return model.selected_payment_methods.filter(fila => {
				return fila && Number(fila.current_acount_payment_method_id)
			})
		},
		/**
		 * Reconstruye `modal_payment_methods` a partir de las filas guardadas de un presupuesto. Ver
		 * `ajustes_del_cobro_de_filas`, que es la que lo hace.
		 *
		 * @param {Array} filas Lo que devolvio filas_de_cobro_del_presupuesto().
		 * @returns {Array}
		 */
		ajustes_del_cobro_del_presupuesto(filas) {
			return ajustes_del_cobro_de_filas(filas, this.$store.state.current_acount_payment_method.models)
		},
		setPreviusReturnedArticles() {
			let returned_articles = []
			this.previus_sale.articles.forEach(article => {
				if (article.pivot.returned_amount) {
					returned_articles.push(article)
				}
			})
			this.$store.commit('vender/previus_sales/setPreviusReturnedArticles', returned_articles)
		},
		setPreviusReturnedServices() {
			let returned_services = []
			this.previus_sale.services.forEach(service => {
				if (service.pivot.returned_amount) {
					returned_services.push(service)
				}
			})
			this.$store.commit('vender/previus_sales/setPreviusReturnedServices', returned_services)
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
		updateSale() {
			// v-model puede cambiar sin keyup (pegar, teclado móvil). El PUT debe llevar el
			// total y los renglones calculados juntos, igual que el alta de una venta.
			this.setTotal()
			const sale_id = this.previus_sale ? this.previus_sale.id : null
			const pending = [...this.$store.state.vender.pending_attachments]
			/*
				La venta tal como estaba GUARDADA, para comparar con la que devuelve el PUT (aviso de
				cambio de cuenta corriente). Se toma aca y no en el .then: cancelPreviusSale() la limpia.
			*/
			const venta_original = this.previus_sale
			/*
				La moneda que viaja en el PUT, del store --la que set_datos_para_actualizar_en_vender()
				restauro de la venta, o la que el vendedor eligio en Moneda.vue-- y NORMALIZADA, nunca
				null (ver moneda_para_el_put_de_la_venta). Se guarda aparte para comparar con la que
				devuelve el servidor (ver el .then).
			*/
			const moneda_enviada = moneda_para_el_put_de_la_venta(this.$store.state.vender.moneda_id)
			/*
				La cotizacion que viaja: la del campo USD, o null si es el dolar del sistema que
				Moneda.vue puso solo en una venta que no tenia cotizacion y nadie la toco (la API
				conserva la guardada). La regla entera en cotizacion_para_el_put_de_la_venta.
			*/
			const valor_dolar_enviado = cotizacion_para_el_put_de_la_venta(
				venta_original,
				this.$store.state.vender.moneda_id,
				this.valor_dolar,
				this.$store.state.vender.previus_sales.cotizacion_editada_a_mano
			)

			this.$store.dispatch('vender/previus_sales/updateSale', {
				client_id: this.client ? this.client.id : null, 
				discounts: this.get_discounts(), 
				surchages: this.get_surchages(), 
				items: this.items, 
				save_nota_credito: this.save_nota_credito,
				returned_items: this.returned_items,
				nota_credito_description: this.nota_credito_description,
				discounts_in_services: this.discounts_in_services,
				surchages_in_services: this.surchages_in_services,
				current_acount_payment_method_id: this.current_acount_payment_method_id,
				afip_information_id: this.afip_information_id,
				sale_type_id: this.sale_type_id,
				address_id: this.address_id,
				/*
					Del store y no del computed, como la lista de precios en el PUT: es lo que
					set_datos_para_actualizar_en_vender() restauro de la venta (null incluido, ver
					el comentario ahi), y asi viaja aunque quien llame no tenga el computed
					employee_id de mixins/vender.js.
				*/
				employee_id: this.$store.state.vender.employee_id,
				to_check: this.to_check,
				checked: this.checked,
				confirmed: this.confirmed,
				observations: this.observations,
				numero_orden_de_compra: this.numero_orden_de_compra,
				omitir_en_cuenta_corriente: this.omitir_en_cuenta_corriente,
				selected_payment_methods: this.selected_payment_methods,
				seller_id: this.seller_id,
				sub_total: this.sub_total,
				total: this.total,
				/*
					Total forzado. Viaja siempre, con valor o en null: el motivo completo esta en el
					PUT de store/vender/previus_sales.js, que es donde alguien lo va a querer sacar
					por "limpieza".
				*/
				forzar_total_monto: this.$store.state.vender.forzar_total_monto,
				fecha_entrega: this.fecha_entrega,
				/*
					Fecha de la venta ('YYYY-MM-DD'). Del store y no de un computed, igual que el total
					forzado y el canje de puntos: es lo que dejo set_datos_para_actualizar_en_vender() al
					abrir la venta, o lo que el vendedor eligio si la cambio.
				*/
				created_at: this.$store.state.vender.created_at,
				/*
					Moneda de la venta (mision edicion-completa-ventas-presupuestos, 8/10/2026). Es la
					SEÑAL para la API: con `moneda_id` en el PUT guarda la moneda y, si es mayor que
					cero, la cotizacion de abajo (null la conserva). El motivo completo esta en el PUT
					de store/vender/previus_sales.js.
				*/
				moneda_id: moneda_enviada,
				valor_dolar: valor_dolar_enviado,
				observations_ocultas: this.$store.state.vender.observations_ocultas,
				aplicar_recargos_directo_a_items: this.$store.getters['vender/recargos_en_precios_efectivos'] ?? this.$store.state.vender.aplicar_recargos_directo_a_items,
				/*
					El flag EFECTIVO de los descuentos adentro del precio, no el crudo: el porque esta en el
					POST de store/vender/vender.js. Viaja siempre, tambien en 0.
				*/
				aplicar_descuentos_directo_a_items: this.$store.getters['vender/descuentos_en_precios_efectivos'] ? 1 : 0,
				sale_status_id: this.$store.state.vender.sale_status_id,
				// Enviamos el valor actual de discount_stock al actualizar la venta
				discount_stock: this.$store.state.vender.discount_stock,
				// Enviamos el valor actual de iva_aplicado al actualizar la venta
				iva_aplicado: this.$store.state.vender.iva_aplicado,
				// Enviamos el valor actual de "Sumar IVA a los artículos sin IVA" (0/1)
				iva_en_articulos_sin_iva: this.$store.state.vender.iva_en_articulos_sin_iva,
				// Array de descripciones del cálculo del precio final, serializado como JSON
				price_description: JSON.stringify(this.$store.state.vender.total_description),
				// Indica si se debe enviar correo al cliente
				send_mail: this.$store.state.vender.send_mail,
				dias_alerta_venta_no_cobrada_personalizado: this.$store.state.vender.dias_alerta_venta_no_cobrada_personalizado,
				/*
					Canje de puntos. Tienen que viajar SIEMPRE, con valor o en null: el motivo
					completo esta en el PUT de store/vender/previus_sales.js, que es donde alguien
					los va a querer sacar por "limpieza".
				*/
				puntos_canjeados: this.$store.state.vender.puntos_canjeados,
				descuento_puntos: this.$store.state.vender.descuento_puntos,
			})
			.then(res => {
				if (sale_id && pending.length) {
					this.upload_pending_attachments(sale_id, pending)
				}
				this.$toast.success('Venta actualizada')

				// La respuesta la devuelve la action del store (res.data.model es la venta guardada).
				let venta_guardada = res && res.data ? res.data.model : null

				// Si la venta paso de una cuenta corriente a otra, se dice de cual a cual (decision 1 de Lucas).
				this.cambio_de_cuenta_avisar_al_guardar(venta_original, venta_guardada)

				/*
					🔴 Una API anterior a esta mision IGNORA `moneda_id` en el PUT de venta (no lo
					asignaba). Si el vendedor cambio la moneda, los renglones ya viajaron convertidos
					(Moneda.vue) y la venta quedaria guardada con precios en la moneda nueva y la
					moneda vieja, sin ningun error. Pasa solo si la SPA llega a un cliente antes que
					la API (las dos salen en el mismo release): se avisa fuerte para que lo revisen.
					Se compara normalizado (null/0 es pesos, como en la API): `moneda_enviada` ya lo
					esta, y una venta vieja con moneda NULL a la que se le mando 1 no salta.
				*/
				if (
					venta_guardada
					&& moneda_de_cuenta_normalizada(venta_guardada.moneda_id) !== moneda_enviada
				) {
					this.$toast.error('El servidor no guardó la moneda de la venta: revisala.', {
						duration: 20000,
					})
				}

				this.cancelPreviusSale()
			})
			.catch(err => {
				console.log(err)

				/*
					El backend rechaza con 409 y un motivo legible (venta facturada, cerrada o con
					varios metodos de pago), o con 422 (sin lista de precios en una cuenta que vende
					con listas). Se muestra el mensaje y la edicion QUEDA ABIERTA, con lo que el
					vendedor corrigio adentro: nada de cancelPreviusSale() aca. Este catch corre
					desde que la action del store relanza el error (antes lo tragaba con un alert y
					el .then de arriba daba la venta por actualizada).

					Desde la mision edicion-completa-ventas-presupuestos (8/10/2026) llegan por aca,
					con el mismo `message`, mas 422: el cambio de cliente o de moneda de una venta a
					cuenta corriente que la API no puede mover (`cambio_de_cuenta_rechazado` con su
					`motivo`: nota de credito en la cuenta corriente, facturacion consolidada, cliente
					de otro comercio o inexistente, plan de pago en cuotas, combos), el paso a dolares
					sin cotizacion (`sin_cotizacion_dolar`) y el limite de credito del cliente nuevo. En
					todos la venta quedo como estaba y la edicion sigue abierta.

					Esos mensajes son largos (dicen que paso y que hacer): duran 12 s y no 6, que no
					alcanzaban para leerlos. Los demas rechazos siguen como estaban.
				*/
				if (
					err.response
					&& err.response.data
					&& err.response.data.message
				) {
					let datos = err.response.data

					let es_rechazo_de_la_edicion = Boolean(
						datos.cambio_de_cuenta_rechazado
						|| datos.sin_cotizacion_dolar
						|| datos.motivo
					)

					this.$toast.error(datos.message, {
						duration: es_rechazo_de_la_edicion ? 12000 : 6000
					})
				} else {
					this.$toast.error('Error al actualizar venta')
				}
			})
		},
		cancelPreviusSale() {

			this._limpiar_actualizandose_por()

			this.$store.commit('vender/clear_sale_log')

			this.limpiar_vender()
			// this.resetear_vender()

			/*
				🔴 Igual que resetear_vender, y por lo mismo. limpiar_vender no toca AFIP, y hasta
				esta mision cancelar la edicion (que corre tambien despues de un PUT exitoso)
				dejaba el punto de venta y el tipo de comprobante de la venta editada para la venta
				SIGUIENTE. Como set_afip_tipo_comprobante le pone el tipo al elegir cliente y
				check_afip pasa, resetear_vender la FACTURABA sola al guardar, con un punto de venta
				que nadie eligio: el select se veia verde, pero nadie lo toco.
			*/
			this.limpiar_afip()

			this.setDefaultPaymentMethod(true)

			this.setPriceType()
			if (this.view != 'remito') {
				this.$router.push({name: 'vender', params: {view: 'remito'}})
			}
			this.setEmployeeVender()

			// this.limpiar_methodos_de_pago_seleccionados()

		},
		// limpiar_methodos_de_pago_seleccionados() {
		// 	return
		// 	this.$store.commit('vender/current_acount_payment_methods/set_metodos_de_pago_seleccionados', [])
		// 	this.$store.commit('vender/current_acount_payment_methods/set_total_a_repartir', 0)
		// 	this.$store.commit('vender/current_acount_payment_methods/set_total_repartido', 0)
		// },
		/**
		 * Los renglones de VENDER de una venta o de un presupuesto guardado que se abre para editarlo
		 * (lo llama set_datos_para_actualizar_en_vender(), que comparten los dos).
		 *
		 * Arma un renglon por fila del pivot (articulos, combos, promociones y servicios) y, al final,
		 * junta en UN renglon con `varios_precios` las filas de articulo que salieron de un mismo
		 * renglon de varios precios (reagrupar_renglones_con_varios_precios, en
		 * utils/varios_precios_guardados.js, donde esta la regla completa y el porque).
		 *
		 * @param {Object} model Venta o presupuesto tal cual lo devuelve la API, con sus relaciones.
		 * @returns {Array}
		 */
		getItemsPreviusSale(model) {
			let items = []
			let item = {}
			let item_to_add 
			model.articles.forEach(article => {
				item.id = article.id
				item.bar_code = article.bar_code
				item.name = article.name
				// Se recarga el nombre personalizado por línea (guardado en pivot.name) para
				// que reaparezca en el input de ArticlesTable.vue al reabrir una venta o
				// presupuesto para editar. Si no hay pivot.name, queda en null.
				item.name_vender_personalizado = (article.pivot && article.pivot.name) ? article.pivot.name : null
				item.status = article.status
				item.article_variants = article.article_variants
				item.cost_in_dollars = article.cost_in_dollars
				item.provider = article.provider
				item.provider_id = article.provider_id
				item.pivot = article.pivot
				item.cost = Number(article.pivot.cost)
				item.price = Number(article.price)
				// getPriceVender usa final_price cuando corresponde el precio actual del articulo en vez del
				// guardado (extension lista_de_precios_por_rango_de_cantidad_vendida). Si no se copia aca queda
				// undefined y la linea se pinta en $0. Es la causa del bug de precios en 0 de San Cayetano.
				item.final_price = article.final_price
				item.final_price_blanco = article.final_price_blanco
				// Sin esto, si el back tiene que recalcular el costo desde cero (pivot de origen sin
				// costo guardado), no tiene por cuanto dividirlo y guarda el costo del bulto entero
				// como si fuera el de la unidad individual (venta con ganancia negativa).
				item.unidades_individuales = article.unidades_individuales
				item.amount = Number(article.pivot.amount)
				item.article_variant_id = Number(article.pivot.article_variant_id)
				// Se conserva iva_id para recalcular precio segun iva_aplicado al editar.
				item.iva_id = article.iva_id
				// Se conserva la relacion iva para disponer del porcentaje en frontend.
				item.iva = article.iva
				/*
					Si el articulo tiene el IVA aplicado en el listado. Sin esto el renglon llega sin el
					campo y precio_del_item_incluye_iva() (utils/iva_en_vender.js) lo trata como si lo
					tuviera: "Precios con IVA" apagado le sacaria un IVA que el precio no trae, y "Sumar IVA
					a los artículos sin IVA" no se lo sumaria.
				*/
				item.aplicar_iva = article.aplicar_iva
				item.discount = this.get_pivot_amount(article.pivot.discount ? article.pivot.discount : article.pivot.bonus)
				item.checked_amount = this.get_pivot_amount(article.pivot.checked_amount)
				item.returned_amount = this.get_pivot_amount(article.pivot.returned_amount)
				item.delivered_amount = this.get_pivot_amount(article.pivot.delivered_amount)
				item.price_type_personalizado_id = this.get_price_type_personalizado_id(article)
				item.addresses = article.addresses
				item.price_types = article.price_types
				item.category_id = article.category_id
				item.sub_category_id = article.sub_category_id
				// Relaciones has_many del articulo (usadas por columnas configurables de props-to-show).
				// El backend hoy NO las manda embebidas en Sale.articles ni en Budget.articles (solo en
				// la busqueda de articulos), asi que estas quedan undefined al reabrir una venta o
				// presupuesto guardado. Se copian igual para cuando el backend las agregue, y porque
				// propertyText() (generals.js) ya esta blindado para el caso undefined.
				item.descriptions = article.descriptions
				item.article_price_ranges = article.article_price_ranges
				item.article_discounts = article.article_discounts
				item.article_discounts_blanco = article.article_discounts_blanco
				item.article_surchages = article.article_surchages
				item.article_surchages_blanco = article.article_surchages_blanco
				item_to_add = {
					...item,
					is_article: true,
				}

				if (!item_to_add.price_type_personalizado_id) {
					item_to_add = this.check_price_type_ranges(item_to_add)
				}

				/*
					La variante del renglon (mision variantes-mismo-articulo-en-vender, 8/10/2026).
					Hasta aca el renglon reabierto solo traia article_variant_id: sin
					variant_description la columna "Variante" quedaba vacia y el nombre salia pelado,
					asi que una venta con el mismo articulo en dos variantes se reabria con dos
					renglones identicos a la vista. Y sin is_variant / variant_id el renglon no
					hablaba el mismo idioma que uno recien agregado (add_item_to_sale arma
					article_variant_id = is_variant ? variant_id : 0).

					🔴 Se marca DESPUES de check_price_type_ranges, a proposito: ese metodo saltea
					los renglones con is_variant, y al reabrir el renglon tiene que quedar con la misma
					lista de precios por rango que tenia antes de esta mision (con la extension
					lista_de_precios_por_rango_de_cantidad_vendida el precio NO sale del pivot y la
					lista decide el precio). El precio guardado de la venta no depende de is_variant:
					getPriceVender toma el del pivot y varios_precios_guardados agrupa por id +
					article_variant_id, que no cambian.

					Desde la mision presupuestos-con-variantes (8/10/2026) el presupuesto TAMBIEN guarda
					la variante por renglon (article_budget.article_variant_id), asi que un presupuesto
					reabierto vuelve con cada renglon en su variante, igual que una venta. Un presupuesto
					guardado antes de esa mision (o con una API sin la columna) no trae la clave en el
					pivot (Number(undefined) = NaN, falsy) y vuelve sin variante, como siempre.
				*/
				let variante_del_renglon = Number(article.pivot.article_variant_id || 0)

				if (variante_del_renglon) {
					item_to_add.is_variant = true
					item_to_add.variant_id = variante_del_renglon
					item_to_add.variant_description = this.descripcion_de_variante_del_pivot(article, variante_del_renglon)
				}

				inicializar_cotizacion(item_to_add, this.$store.state.vender, this.owner, model)
				items.push(item_to_add)
			})
			if (model.combos) {
				item = {}
				model.combos.forEach(combo => {
					item.id = combo.id
					item.name = combo.name
					item.articles = combo.articles
					item.pivot = combo.pivot
					item.price = Number(combo.pivot.price)
					item.amount = Number(combo.pivot.amount)
					item_to_add = {
						...item,
						is_combo: true,
					}
					console.log('agregando comobo de previus_sale:')
					console.log(item_to_add)
					items.push(item_to_add)
				})
			}
			if (model.promocion_vinotecas) {
				item = {}
				model.promocion_vinotecas.forEach(promo => {
					item.id = promo.id
					item.name = promo.name
					item.articles = promo.articles
					item.pivot = promo.pivot
					// item.price = Number(promo.pivot.price)
					item.amount = Number(promo.pivot.amount)
					item_to_add = {
						...item,
						is_promocion_vinoteca: true,
					}
					items.push(item_to_add)
				})
			}
			if (model.services) {
				item = {}
				model.services.forEach(service => {
					item.id = service.id
					item.name = service.name
					item.pivot = service.pivot
					// item.price = Number(service.pivot.price)
					item.discount = Number(service.pivot.discount)
					item.amount = Number(service.pivot.amount)
					item.returned_amount = Number(service.pivot.returned_amount)
					item_to_add = {
						...item,
						is_service: true,
					}
					items.push(item_to_add)
				})
			}

			/*
				🔴 Las filas de un renglon de varios precios vuelven a ser UN renglon (mision
				varios-precios-descuento-renglon, 3/10/2026). Hasta esta mision cada fila del pivot era
				un renglon aparte: dos renglones con el mismo id y la misma variante, que para el store
				son la misma linea (es_la_misma_linea), y al guardar la API contaba dos veces la
				diferencia de stock. NO VOLVER A DEVOLVER `items` A SECAS.

				Sirve igual para la venta y para el presupuesto ("Actualizar en VENDER"): en el
				presupuesto el descuento de cada fila llega en `pivot.bonus` y ya quedo en item.discount
				mas arriba, asi que la clave de agrupacion lo ve igual que en una venta.

				- to_check / checked: se leen del MODELO y no del store. En la venta callGetSale() los
				  commitea antes de llegar aca, pero el presupuesto (BtnActualizarEnVender) los pone en 0
				  DESPUES; el modelo dice lo que el comprobante tiene guardado en los dos casos (un
				  presupuesto no tiene esas columnas, y queda en "no esta en deposito").
				- legado: la misma regla y con el mismo modelo que commitea
				  set_datos_para_actualizar_en_vender() en vender/recargos_en_precios_sin_registro, pero
				  calculada aca porque ese commit va DESPUES de armar los renglones. Con ella la fila de un
				  comprobante legado toma el precio guardado tal cual (ver precio_de_la_fila en
				  utils/varios_precios_guardados.js); el "no recargarla" lo resuelve
				  set_varios_precios_con_recargos() (set_items_prices.js), que lee el store.
				- legado_descuentos: lo mismo para el legado de descuentos (comprobante_con_descuentos_en_precios_sin_registro):
				  la fila toma el precio guardado SIN volver a descontarlo, y set_varios_precios_con_recargos()
				  no la descuenta.
				- con_acopios: con la extension acopios NO se reagrupa nada y queda un renglon por fila,
				  como antes. Al editar, la columna "U. Entregadas" de ArticlesTable.vue es un input por
				  renglon, y en un renglon reagrupado la entrega quedaria en el padre, que la API no
				  reparte entre las filas: se perderia al guardar (el porque completo esta en la regla).
				  `!!` porque hasExtencion() devuelve undefined sin usuario autenticado. hasExtencion es
				  del mixin global (generals.js, Vue.mixin en main.js), asi que la tienen todos los
				  componentes que mezclan este mixin, tambien BtnActualizarEnVender.vue (presupuesto).
			*/
			return reagrupar_renglones_con_varios_precios(items, {
				to_check: model.to_check,
				checked: model.checked,
				legado: comprobante_con_recargos_en_precios_sin_registro(model),
				legado_descuentos: comprobante_con_descuentos_en_precios_sin_registro(model),
				con_acopios: !!this.hasExtencion('acopios'),
			})
		},
		get_pivot_amount(amount) {
			if (amount === null) {
				return ''
			}
			return Number(amount)
		},
		/**
		 * La descripcion de la variante de un renglon guardado ("Azul 36"), para la columna
		 * "Variante" y el nombre del renglon al reabrir una venta.
		 *
		 * Primero la del pivot (article_sale.variant_description, que la API guarda al vender con
		 * SaleHelper::getVariantDescription). Si el pivot no la trae (una fila vieja o escrita por
		 * otro camino), se busca en las variantes del articulo por id, que es lo mismo que hace
		 * ArticulosSoloLectura.vue con los movimientos de deposito. Si tampoco esta (variante
		 * borrada), null: el renglon conserva su article_variant_id y se guarda igual.
		 *
		 * @param {Object} article Articulo de model.articles, con su pivot.
		 * @param {Number} article_variant_id Variante del renglon (ya normalizada, distinta de 0).
		 * @returns {String|null}
		 */
		descripcion_de_variante_del_pivot(article, article_variant_id) {

			if (article.pivot && article.pivot.variant_description) {
				return article.pivot.variant_description
			}

			if (!Array.isArray(article.article_variants)) {
				return null
			}

			let variante = article.article_variants.find(variant => variant.id == article_variant_id)

			if (variante) {
				return variante.variant_description
			}

			return null
		},
		get_price_type_personalizado_id(item) {
			if (!item.pivot.price_type_personalizado_id) {
				return 0
			}
			return item.pivot.price_type_personalizado_id
		},
		/**
		 * Valida el cobro de la edición. El selector nuevo permite cambiar entre cuenta corriente y contado.
		 *
		 * @returns {Boolean} Si la edición puede guardarse con la selección actual.
		 */
		checkear_metodos_de_pago_en_previus_sale() {
			// En el modo nuevo importa lo que se va a guardar, incluso si se quitó el cliente.
			const usa_selector_nuevo = this.$store.getters['vender/cuenta_corriente_habilitada_como_medio']
			const venta_en_edicion = this.$store.state.vender
			const queda_a_cuenta = usa_selector_nuevo
				? venta_en_edicion.client && !Number(venta_en_edicion.omitir_en_cuenta_corriente)
				: this.previus_sale.client_id && !this.previus_sale.omitir_en_cuenta_corriente
			if (queda_a_cuenta) {
				return true
			}
			// Método de pago único seleccionado
			if (this.current_acount_payment_method_id) {
				return true
			}
			// Múltiples métodos de pago: el modal ya validó que el total quede repartido
			if (this.selected_payment_methods.length) {
				return true
			}
			// No hay ningún método de pago definido
			this.$toast.error('Seleccione un método de pago', { duration: 5000 })
			return false
		}
	}
}
