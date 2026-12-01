import set_items_prices from '@/mixins/vender/set_items_prices'
export default {
	mixins: [set_items_prices],
	computed: {
		vender_items() {
			return this.$store.state.vender.items 
		},
		discounts_id() {
			return this.$store.state.vender.discounts_id 
		},
		surchages_id() {
			return this.$store.state.vender.surchages_id 
		},
		discounts_in_services: {
			get() {
				return this.$store.state.vender.discounts_in_services
			}, 
			set(value) {
				/*
					En un comprobante LEGADO DE DESCUENTOS no se cambia: decide a que renglones les toca el
					descuento, y los renglones guardados ya lo tienen (o no) adentro de su precio, de una base
					que no se conoce. Discounts.vue deshabilita el control; esta guarda cubre cualquier otro
					camino que escriba aca.
				*/
				if (this.$store.state.vender.descuentos_en_precios_sin_registro) {
					return
				}

				this.$store.commit('vender/setDiscountsInServices', value)
				this.setTotal()
			},
		},
		budget() {
			return this.$store.state.vender.budget 
		},
		surchages_in_services: {
			get() {
				return this.$store.state.vender.surchages_in_services
			}, 
			set(value) {
				this.$store.commit('vender/setSurchagesInServices', value)
				this.setTotal()
			},
		},
		aplicar_recargos_directo_a_items: {
			get() {
				return this.$store.state.vender.aplicar_recargos_directo_a_items
			}, 
			set(value) {
				this.$store.commit('vender/set_aplicar_recargos_directo_a_items', value)
				this.setTotal()
			},
		},
		/*
			La opcion "Aplicar los descuentos de esta venta directamente a los precios de los
			articulos" (mision descuentos-aplicar-al-precio-del-articulo, 8/10/2026), gemela de la
			de recargos. OJO: este es el flag CRUDO, lo que el vendedor prendio. Lo que decide si los
			descuentos van adentro del precio es `descuentos_en_precios_efectivos` (generals.js).
		*/
		aplicar_descuentos_directo_a_items: {
			get() {
				return this.$store.state.vender.aplicar_descuentos_directo_a_items
			},
			set(value) {
				/*
					En un comprobante LEGADO DE DESCUENTOS la opcion no se puede apagar: sus precios ya
					tienen el descuento adentro, y el flag guardado en 0 haria que el pie lo restara de
					nuevo (doble descuento permanente).
				*/
				if (this.$store.state.vender.descuentos_en_precios_sin_registro) {
					return
				}

				this.$store.commit('vender/set_aplicar_descuentos_directo_a_items', value)
				this.setTotal()
			},
		},
		discounts_store() {
			return this.$store.state.discount.models 
		},
		surchages_store() {
			return this.$store.state.surchage.models 
		},
		from_pivot() {
			/* El || budget no sobra: actualizar un presupuesto en VENDER entra por aca. */
			return this.$store.getters['vender/previus_sales/editando_venta_previa'] || !!this.budget
		},
		cuota_descuento() {
			return this.$store.state.vender.cuota_descuento 
		},
		cuota_recargo() {
			return this.$store.state.vender.cuota_recargo 
		},
		cantidad_cuotas() {
			return this.$store.state.vender.cantidad_cuotas 
		},
		monto_credito() {
			return this.$store.state.vender.monto_credito 
		},
		selected_payment_methods() {
			return this.$store.state.vender.selected_payment_methods 
		},
		descuento() {
			return this.$store.state.vender.descuento
		},
		/* Puntos que el cliente gasta en esta venta (extension puntos_clientes) */
		puntos_canjeados() {
			return this.$store.state.vender.puntos_canjeados
		},
		/* Los pesos que esos puntos descuentan, ya calculados con el valor_punto del programa */
		descuento_puntos() {
			return this.$store.state.vender.descuento_puntos
		},
		/* Monto con signo del total forzado (extension forzar_total). Negativo descuenta, positivo recarga. */
		forzar_total_monto() {
			return this.$store.state.vender.forzar_total_monto
		},
		// moneda_id() {
		// 	return this.$store.state.vender.moneda_id 
		// },
		// valor_dolar() {
		// 	return this.$store.state.vender.valor_dolar
		// }
		modal_payment_metohds() {
			return this.$store.state.vender.modal_payment_methods
		},
	},
	data() {
		return {
			total_articles: 0,
			total_services: 0,
			total_combos: 0,
			total_promocion_vinoteca: 0,
			des: '',
		}
	},
	methods: {
		setTotal(total = null) {

			let sub_total = 0  

			this.des = []

			if (!total) {

				total = 0
				
				this.total_articles = 0
				this.total_services = 0
				this.total_combos = 0
				this.total_promocion_vinoteca = 0
				
				let new_items = []

				this.setItemsPrices(false, this.from_pivot)
				
				// total = this.check_moneda(total)


				// en getTotalItem aplico descuentos individuales y multiplico por la cantidad
				this.vender_items.forEach(item => {
					if (item.is_service) {

						this.total_services += this.getTotalItem(item, false)

					} else if (item.is_article) {

						// console.log(this.getTotalItem(item, false))

						this.total_articles += this.getTotalItem(item, false)

					} else if (item.is_combo) {

						this.total_combos += this.getTotalItem(item, false)

					} else if (item.is_promocion_vinoteca) {

						this.total_promocion_vinoteca += this.getTotalItem(item, false)

					}
					// total += this.getTotalItem(item, false)

					// Agregar al des de la venta la descripción del precio calculado para este item
					if (item.price_vender_description && item.price_vender_description.length) {
						this.des.push('ITEM: ' + item.name)
						item.price_vender_description.forEach(line => {
							this.des.push(line)
						})
					}

					new_items.push(item)
				})

				this.chequear_descuentos_por_metodo_de_pago_y_agregar_info_a_descripcion()

				sub_total = this.total_articles + this.total_services + this.total_combos + this.total_promocion_vinoteca

				this.des.push('SubTotal: '+this.price(sub_total)+' (sumatoria de todos los items con descuentos individuales y descuentos/recargos de metodos de pago aplicados)')

				this.aplicar_descuento()

				this.aplicar_discounts()

				this.aplicar_surchages()

				this.$store.commit('vender/setItems', new_items)
				
				// sub_total = this.total_articles + this.total_services + this.total_combos + this.total_promocion_vinoteca
				total = this.total_articles + this.total_services + this.total_combos + this.total_promocion_vinoteca

				total = this.aplicar_canje_de_puntos(total)

				this.des.push('Total venta: '+this.price(total))

				total = this.aplicar_payment_method_discounts_a_total_repartido_del_modal(total)

				/*
					🔴 EL TOTAL FORZADO VA ULTIMO, DESPUES DE TODO LO DEMAS. NO SUBIRLO.

					La version vieja de esta extension convertia el total tipeado en un PORCENTAJE
					y lo restaba adentro de aplicar_descuento(), o sea sobre `total_articles` y
					nada mas. Con eso, una venta con servicios, combos o promociones NO terminaba
					en el total que el vendedor habia forzado: despues venia la suma de los otros
					tres buckets y el numero se iba. Lo mismo pasaba con el canje de puntos y con
					el reparto por metodo de pago, que se aplican mas abajo.

					Acá, al final de la cadena, el monto cae sobre el total completo (articulos +
					servicios + combos + promociones + puntos + metodos de pago) y el total final
					es exactamente el que se tipeo.
				*/
				total = this.aplicar_forzar_total_monto(total)

				// this.set_monto_credito(total)

				// total = this.aplicar_cuotas(total)

			}
			this.$store.commit('vender/setSubTotal', sub_total)
			this.$store.commit('vender/setTotal', total)

			this.des.push('TOTAL FINAL')
			this.des.push('Total venta: '+this.price(total))

			console.log('setTotal: '+total)

			this.$store.commit('vender/set_total_description', this.des)
			
			// console.log('se puso el sub_total en '+sub_total)
			// console.log('se puso el total en '+total)
		},
		// check_moneda(total) {
		// 	if (this.moneda_id == 2) {
		// 		total = Number(total) / Number(this.valor_dolar) 
		// 	}
		// 	return total
		// },

		chequear_descuentos_por_metodo_de_pago_y_agregar_info_a_descripcion() {
			let descuentos = this.$store.state.current_acount_payment_method_discount.models 

			let metodo_seleccionado_id = this.$store.state.vender.current_acount_payment_method_id
			let metodos_seleccionados = this.$store.state.vender.selected_payment_methods

			if (descuentos.length) {
				console.log('hay descuentos de payment_methods')
				if (metodo_seleccionado_id) {
					console.log('Hay metodo_seleccionado_id: '+metodo_seleccionado_id)

					let descuento = descuentos.find(des => des.current_acount_payment_method_id == metodo_seleccionado_id)
					console.log('Descuento econtroado:')
					console.log(descuento)

					if (typeof descuento != 'undefined') {
						let percentage = Number(descuento.discount_percentage)
						if (percentage > 0) {
							this.des.push('Se aplico descuento del '+this.porcentaje_es(percentage)+'% del metodo de pago '+descuento.current_acount_payment_method.name)
						} else {
							this.des.push('Se aplico recargo del '+this.porcentaje_es(percentage*-1)+'% del metodo de pago '+descuento.current_acount_payment_method.name)
						}
					}
				}
			}
		},

		aplicar_payment_method_discounts_a_total_repartido_del_modal(total) {

			/*
				En modal_payment_metohds tengo guardado los metodos de pago elegidos en la primer instancia de repartir el total,
				tienen seteada la propiedad discount_amount, calculada en vender/modals/payment-methods/buttons.calcular()

			*/

			/*
				Si hay un metodo de pago UNICO elegido en el select del remito
				(current_acount_payment_method_id distinto de 0) entonces NO hay reparto en
				multiples metodos de pago activo, y lo que haya quedado en modal_payment_methods
				es el sobrante de un reparto anterior: sus discount_amount / surchage_amount ya
				no corresponden a nada y no tienen que tocar el total.

				POR QUE ESTE GUARD Y NO ALCANZA CON LIMPIAR EL STORE (no simplificar sacandolo):
				modal_payment_methods es estado DERIVADO del reparto -- lo escribe calcular() en
				vender/modals/payment-methods/Buttons.vue -- pero vive en su propio slot del
				store, separado de selected_payment_methods. Eso obliga a que CADA camino que
				sale del reparto se acuerde de limpiarlo, y el que se olvida deja el recargo
				viejo sumandose al total para siempre, sin ningun error visible. Es exactamente
				lo que paso en produccion el 3/8/2026: con un metodo de pago con recargo
				(discount_percentage negativo), repartir 1000 y despues volver a elegir un
				metodo unico en el select dejaba el total clavado en 1050. Las limpiezas van
				puestas igual (mas abajo en este mismo prompt), pero este guard es la red que no
				depende de que un camino futuro se acuerde.

				NO usar selected_payment_methods.length como condicion: durante el paso de
				Calcular el store todavia lo tiene vacio (las filas viven en el data local del
				modal) y ahi el recargo SI se tiene que aplicar, que es justamente como el
				usuario ve el total actualizado que tiene que volver a repartir.
			*/
			if (this.$store.state.vender.current_acount_payment_method_id) {

				return total
			}

			if (this.current_acount_payment_method_discounts.length) {

				let descuento = 0

				if (this.modal_payment_metohds.length) {
					
					this.modal_payment_metohds.forEach(modal_payment_method => {
						
						if (modal_payment_method.discount_amount) {
							
							let descuento = Number(modal_payment_method.discount_amount)
							console.log('descontando '+descuento+' de '+modal_payment_method.name)

							total -= descuento
						}
						
						if (modal_payment_method.surchage_amount) {
							
							let recargo = Number(modal_payment_method.surchage_amount)
							console.log('recargo '+recargo+' de '+modal_payment_method.name)

							total += recargo
						}

					})
				}

			}

			return total
		},

		aplicar_cuotas(total) { 


			if (this.monto_credito) {

				this.des.push('APLICANDO RECARGOS/DESCUENTOS POR CUOTAS')

				/* 
					monto_credito_real: 
						Hace referencia al monto de credito con
							el descuento
							o el recargo
						Aplicados

					cuota_descuento se calcula en vender/remito/hader2/cuotas cuando selecciono la cantidad de cuotas
					cuota_recargo se calcula en vender/remito/hader2/cuotas cuando selecciono la cantidad de cuotas
				*/

				let monto_credito_real = null

				if (this.cuota_descuento) {

					this.des.push('Aplicando descuento de '+this.porcentaje_es(this.cuota_descuento)+'% por pago en '+this.cantidad_cuotas+' cuotas')

					let monto_descuento = this.monto_credito * Number(this.cuota_descuento) / 100
					this.des.push('Monto descuento: '+this.price(monto_descuento))

					monto_credito_real = this.monto_credito - monto_descuento

					this.$store.commit('vender/set_cuota_monto_descuento', monto_descuento)

					total -= monto_descuento
					this.des.push('Total con descuento: '+this.price(total))
				
				} else if (this.cuota_recargo) {

					this.des.push('Aplicando recargo de '+this.porcentaje_es(this.cuota_recargo)+'% por pago en '+this.cantidad_cuotas+' cuotas')

					let monto_recargo = this.monto_credito * Number(this.cuota_recargo) / 100
					this.des.push('Monto recargo: '+this.price(monto_recargo))

					monto_credito_real = this.monto_credito + monto_recargo
				
					this.$store.commit('vender/set_cuota_monto_recargo', monto_recargo)

					total += monto_recargo
					this.des.push('Total con recargo: '+this.price(total))
				}

				this.$store.commit('vender/set_monto_credito_real', monto_credito_real)
			}

			return total
		},
		set_monto_credito(total) {

			let monto_credito = 0

			if (this.vender_current_acount_payment_method_id) {

				if (this.es_credito(this.vender_current_acount_payment_method_id)) {

					monto_credito = total  
				}

			} else if (this.selected_payment_methods.length) {

				this.selected_payment_methods.forEach(payment_method => {

					if (this.es_credito(payment_method.id)) {
						monto_credito += payment_method.amount
					}
				})

			} 


			this.$store.commit('vender/set_monto_credito', monto_credito)

		},
		es_credito(payment_method_id) {

			console.log('es_credito para id '+payment_method_id)
			
			let payment_method = this.$store.state.current_acount_payment_method.models.find(p => p.id == payment_method_id)
			
			console.log(payment_method)
			if (
				typeof payment_method != 'undefined'
				&& payment_method.type 
				&& payment_method.type.slug == 'tarjeta_de_credito'
			) {
				return true
			}
			return false

		},
		/**
		 * Resta del total el canje de puntos del cliente (extension puntos_clientes).
		 *
		 * 🔴 DONDE ENTRA EN LA CUENTA, Y POR QUE JUSTO AHI.
		 *
		 * Se llama en setTotal() despues de que aplicar_descuento(), aplicar_discounts() y
		 * aplicar_surchages() ya movieron total_articles/combos/servicios, y ANTES de
		 * aplicar_payment_method_discounts_a_total_repartido_del_modal(). O sea:
		 *
		 *     bruto = (articulos + servicios + combos + promos), ya con descuentos y recargos de venta
		 *     total = bruto - descuento_puntos - (descuentos/recargos del reparto por medio de pago)
		 *
		 * Y el servidor, en PuntosCanjeHelper::validar(), reconstruye el bruto que mide contra
		 * el tope como `total + descuento_puntos`. Esa igualdad se cumple exactamente con este
		 * orden porque los montos del reparto por medio de pago son importes fijos, no
		 * porcentajes: restarlos antes o despues del canje da el mismo numero.
		 *
		 * Si el canje se aplicara ANTES de los descuentos y recargos de venta, en cambio, el
		 * porcentaje de esos descuentos caeria tambien sobre el canje, el bruto que reconstruye
		 * el servidor dejaria de coincidir y TODA venta con canje rebotaria con 422.
		 *
		 * 🔴 EL MONTO NO SE RECALCULA ACA. Se usa el descuento_puntos que ya dejo el panel de
		 * canje (stage-3/Puntos.vue), que salio del valor_punto que devolvio
		 * /api/puntos/disponible. El servidor lo recalcula con round(puntos * valor_punto, 2) y
		 * lo compara con tolerancia de un centavo: un redondeo propio distinto del suyo es un
		 * 422, no una diferencia que se corrija sola.
		 *
		 * @param {Number} total Total de la venta antes del canje.
		 * @returns {Number} Total ya neteado.
		 */
		aplicar_canje_de_puntos(total) {

			let descuento_puntos = Number(this.descuento_puntos)

			if (!descuento_puntos || descuento_puntos <= 0) {
				return total
			}

			this.des.push('APLICANDO CANJE DE PUNTOS')
			this.des.push('Canje de '+this.puntos_canjeados+' puntos: -'+this.price(descuento_puntos))

			total -= descuento_puntos

			/*
				Piso en cero. Con el tope del programa (20% por defecto) no se llega nunca, pero
				un comercio puede configurarlo en 100 y, con descuentos de venta encima, el total
				daria negativo: una venta con total negativo se imputa al reves en la cuenta
				corriente y en la caja. Se prefiere que el servidor rechace el canje por exceder
				el tope --con su mensaje, que el vendedor entiende-- antes que guardar plata en
				contra.
			*/
			if (total < 0) {
				total = 0
			}

			this.des.push('Total con canje de puntos: '+this.price(total))

			return total
		},
		/**
		 * Aplica el total forzado por monto (extension forzar_total).
		 *
		 * El monto es CON SIGNO: negativo descuenta, positivo recarga. Se lo suma al total ya
		 * terminado, asi que el resultado es exactamente el numero que el vendedor tipeo en el
		 * lapiz de la caja del total.
		 *
		 * 🔴 EL MONTO QUEDA FIJO, NO SE RECALCULA CUANDO CAMBIAN LOS ITEMS. Es a proposito y es
		 * coherente con el resto de VENDER: si se fuerza 4.000 sobre 4.012 y despues se agrega un
		 * articulo, el total pasa a ser el nuevo menos 12, con el renglon del ajuste a la vista.
		 * Lo que NO se hace es volver a forzar el total viejo, porque eso convertiria un ajuste de
		 * 12 pesos en un descuento de cualquier tamaño sin que nadie lo pida.
		 *
		 * @param {Number} total Total de la venta ya terminado (items, descuentos, recargos,
		 *                       canje de puntos y reparto por metodo de pago incluidos).
		 * @returns {Number} Total con el ajuste aplicado, o el mismo total si se descarto.
		 */
		aplicar_forzar_total_monto(total) {

			/* Number() porque la columna es decimal y Laravel la serializa como string: "0.00" seria truthy. */
			let monto = Number(this.forzar_total_monto)

			if (!monto) {
				return total
			}

			this.des.push('APLICANDO TOTAL FORZADO')

			/*
				🔴 LA GUARDA DEL TOTAL NEGATIVO. NO CONVERTIR ESTO EN UN `Math.max(0, total)`.
				(y tampoco en un `if (total < 0) total = 0`, que es lo mismo escrito distinto)

				El caso es real: el vendedor fuerza el total en 4.000 sobre una venta de 4.012
				--o sea, un ajuste de -12-- y despues saca items hasta que quedan 10 pesos de
				mercaderia. Con un clamp a cero, la venta se guardaria en 0 y a nadie le avisaria
				nada: la cuenta corriente, la caja y el comprobante mostrarian una venta regalada,
				y el vendedor solo veria un total redondo que "parecia bien".

				Un total pisado a cero en silencio es plata que desaparece sin dejar rastro. Por
				eso el ajuste se DESCARTA --el total vuelve a ser el que sale de los items-- y se
				deja dicho en la descripcion del precio, que es donde el vendedor va a buscar por
				que el numero no es el que esperaba.

				Y se limpia tambien del store: si quedara puesto, el payload viajaria con un monto
				que no se aplico al total, y del otro lado el prorrateo de AFIP y el renglon del
				comprobante escalarian contra una base que no existe.
			*/
			/*
				🔴 LA COMPARACION QUEDA CRUDA A PROPOSITO. NO AGREGARLE TOLERANCIA SOLO DE ESTE LADO.

				Tiene un caso borde conocido: ContextBar.vue redondea el monto a centavos, pero el
				total trae fracciones (un precio por el 10% del metodo de pago tiene tres decimales).
				Forzando a $0 una venta de $1.865,286 el monto queda en -1.865,29, la suma da -0,004
				y el ajuste se descarta: el vendedor tipea 0 y el total no se mueve (desde el
				4/10/2026 por lo menos le sale el aviso de abajo).

				Se probo tolerar medio centavo aca y se volvio atras el mismo dia: el back
				(SaleHelper::aplicar_forzar_total_monto) recalcula el total sobre los renglones ya
				redondeados a centavos y descarta en crudo, asi que lo que la SPA dejaba pasar el
				back lo rechazaba. Un presupuesto forzado a $0 reventaba con 500 al guardarse (el
				control de total de BudgetController) y una venta chequeada se revertia sola al
				confirmarse (update_total_sale). El arreglo de ese borde es de las dos puntas a la
				vez, con la misma regla de redondeo en las dos.
			*/
			if (total + monto < 0) {

				this.des.push('El ajuste de '+this.price(monto)+' se descarto: con los items que quedan el total daria negativo')
				this.des.push('Volve a forzar el total si todavia lo necesitas')

				this.$store.commit('vender/set_forzar_total_monto', null)

				/*
					🔴 EL AVISO VA ACA, EN EL DESCARTE, Y NO SOLO EN LA DESCRIPCION DEL PRECIO.

					`total_description` solo se ve en el modal "Ver como se calculo este total", y en
					el Vender por etapas ese modal no tiene boton (lo abria el Total.vue del diseño
					viejo). Sin este toast el vendedor ve desaparecer el renglon "- Total forzado"
					sin ninguna explicacion. Medido el 3/10/2026 en demo 4.3.5.

					Sale UNA sola vez sin bandera propia: el commit de arriba deja el monto en null,
					asi que el proximo setTotal() --de este componente o de cualquier otro que tenga
					el mixin-- corta en el `if (!monto)` del principio y no vuelve a entrar.

					Va aca y no en un watcher de ContextBar.vue porque desde afuera el monto pasando
					a null se ve igual en un descarte, en "limpiar venta" y al reforzar el total.

					El texto no dice "con los articulos que quedan" a proposito: al descarte tambien se
					llega sin tocar los items, con un descuento de venta de la etapa 3 que baja el total
					por debajo del ajuste.
				*/
				this.$toast.warning('Se descartó el total forzado (ajuste de '+this.price(Math.abs(monto))+'): con la venta como quedó, el total daba negativo. Volvé a forzarlo si todavía lo necesitás.', {
					duration: 8000,
				})

				return total
			}

			if (monto < 0) {
				this.des.push('Total forzado: descuento de '+this.price(monto * -1))
			} else {
				this.des.push('Total forzado: recargo de '+this.price(monto))
			}

			total += monto

			this.des.push('Total con el total forzado: '+this.price(total))

			return total
		},
		aplicar_descuento() {
			if (this.descuento) {

				this.des.push('Aplicando descuento del '+this.porcentaje_es(this.descuento)+'% solo al total de los articulos de '+this.price(this.total_articles))
				this.total_articles -= this.total_articles * Number(this.descuento) / 100 
				this.des.push('Total articulos queda en '+this.price(this.total_articles))

				
				// if (this.discounts_in_services) {
				// 	this.total_services -= this.total_services * Number(discount.percentage) / 100 
				// }
			}
		},
		aplicar_discounts() {
			/*
				🔴 Con la opcion de descuentos adentro del precio EFECTIVA el descuento ya esta metido en
				el precio de cada renglon elegible (getPriceVender -> descontar()), y por lo tanto en
				total_articles / total_combos / total_promocion_vinoteca / total_services: aplicarlo de
				nuevo lo descontaria DOS VECES. Es el gemelo de `!this.aplicar_recargos_directo_a_items`
				de aplicar_surchages().

				Y se pregunta por el predicado EFECTIVO y no por el flag crudo: con un descuento del
				100% el flag sigue prendido pero getPriceVender() no mete el factor (el precio quedaria
				en 0 y el original seria irrecuperable), asi que el descuento TIENE que seguir
				cobrandose aca, al pie. Con el flag crudo ese 100% no se cobraria nunca. NO CAMBIAR.

				Y el predicado EFECTIVO incluye al comprobante LEGADO DE DESCUENTOS (la opcion guardada en 1
				sin el precio original de algun renglon): ahi los precios ya traen el descuento y este metodo
				tampoco lo resta, aunque el factor no sirviera. Si no, el descuento se cobra dos veces.

				Un servicio sin "Aplicar descuentos en los servicios" no lleva descuento adentro ni
				recibe el del pie (el `if (this.discounts_in_services)` de abajo): es lo que hacia antes.
			*/
			if (this.discounts_id.length && !this.descuentos_en_precios_efectivos) {

				this.des.push('APLICANDO DESCUENTOS DE VENTA')

				let discounts_store_ = this.discounts_store 

				let sale_discounts = []

				this.discounts_id.forEach(discount_id => {

					let discount_to_add = discounts_store_.find(_discount => _discount.id == discount_id)

					sale_discounts.push(discount_to_add)

				}) 

				sale_discounts.forEach(discount => {

					this.des.push('Aplicando descuento del '+this.porcentaje_es(discount.percentage)+'%')

					let monto_descuento = this.total_articles * Number(discount.percentage) / 100 
					this.total_articles -= monto_descuento
					if (this.total_articles > 0) {
						this.des.push('Descuento para articulos: '+this.price(monto_descuento))
						this.des.push('Total articulos queda en '+this.price(this.total_articles))
					}

					this.total_combos -= this.total_combos * Number(discount.percentage) / 100 
					if (this.total_combos > 0) {
						this.des.push('Total combos queda en '+this.price(this.total_combos))
					}

					this.total_promocion_vinoteca -= this.total_promocion_vinoteca * Number(discount.percentage) / 100 
					if (this.total_promocion_vinoteca > 0) {
						this.des.push('Total promociones queda en '+this.price(this.total_promocion_vinoteca))
					}

					if (this.discounts_in_services) {
						monto_descuento = this.total_services * Number(discount.percentage) / 100 
						this.total_services -= monto_descuento

						if (this.total_services > 0) {
							this.des.push('Descuento para servicios: '+this.price(monto_descuento))
							this.des.push('Total servicios queda en '+this.price(this.total_services))
						}
					}
				})
			}

		},
		aplicar_surchages() {
			if (
				this.surcahges_models_vender.length
				&& !this.aplicar_recargos_directo_a_items
				&& !this.ajustes_directos_por_precio_personalizado
			) {

				this.des.push('APLICANDO RECARGOS DE VENTA')

				this.surcahges_models_vender.forEach(_surchage => {
					
					this.des.push('Aplicando recargo del '+this.porcentaje_es(_surchage.percentage)+'%')
					
					let monto_recargo = this.total_articles * Number(_surchage.percentage) / 100 
					this.total_articles += monto_recargo
					if (this.total_articles > 0) {
						this.des.push('Recargo para articulos: '+this.price(monto_recargo))
						this.des.push('Total articulos queda en '+this.price(this.total_articles))
					}

					this.total_combos += this.total_combos * Number(_surchage.percentage) / 100 
					if (this.total_combos > 0) {
						this.des.push('Total combos queda en '+this.price(this.total_combos))
					}

					this.total_promocion_vinoteca += this.total_promocion_vinoteca * Number(_surchage.percentage) / 100 
					if (this.total_promocion_vinoteca > 0) {
						this.des.push('Total promociones queda en '+this.price(this.total_promocion_vinoteca))
					}

					if (this.surchages_in_services) {
						monto_recargo = this.total_services * Number(_surchage.percentage) / 100 
						this.total_services += monto_recargo
						if (this.total_services > 0) {
							this.des.push('Recargo para servicios: '+this.price(monto_recargo))
							this.des.push('Total servicios queda en '+this.price(this.total_services))
						}
					}
				})
			}
		}
	}
}