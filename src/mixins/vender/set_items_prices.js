import { redondear_a_centavos } from '@/utils/recargos_en_precios'
import {
	permitir_ajustes_en_precio_personalizado,
	descuento_de_pago_en_personalizado_habilitado,
	precio_con_descuento_de_pago,
} from '@/utils/descuentos_en_precios'
export default {
	computed: {
		vender_items() {
			return this.$store.state.vender.items 
		},
	},
	methods: {
		setItemsPrices(only_the_last = false, from_pivot = false) {
			if (only_the_last) {
				console.log('setenado precio el ultimo')
				let last_item = this.vender_items[0] 
				last_item.price_vender = this.getPriceVender(last_item)
				this.set_varios_precios_con_recargos(last_item)
			} else {
				console.log('seteando todos los precios. from_pivot: '+from_pivot)
				console.log(this.vender_items)
				this.vender_items.forEach(item => {
					// if (!item.default_in_vender) {
						item.price_vender = this.getPriceVender(item, from_pivot)
						this.set_varios_precios_con_recargos(item)
					// }
				})
			}
		},
		/**
		 * Recargos de venta en los `varios_precios` de un articulo (extension varios_precios).
		 *
		 * Esos precios los escribe el vendedor a mano en el remito (ArticlesTable.vue) y NO pasan
		 * por getPriceVender(): la API guarda un renglon por cada uno, con su propio precio. Hasta la
		 * mision recargos-en-precios-editable (28/9/2026), con la opcion "Aplicar los recargos de
		 * esta venta directamente a los precios" prendida, el recargo de esos renglones no se
		 * cobraba en ningun lado (el pie se lo salteaba). Ahora va adentro, como en cualquier otro
		 * precio escrito a mano (decision 2 de Lucas).
		 *
		 * 🔴 `otro_precio.price_vender` es el INPUT del vendedor y NO se pisa: es el precio SIN
		 * recargos. Si se le multiplicara el factor, cada setTotal() lo volveria a recargar (lo
		 * llaman cada tecla, cada cantidad y cada cambio de recargo) y el precio creceria solo. El
		 * precio con recargos va en su propia clave, `price_vender_con_recargos`, que es la que la
		 * API guarda como `price` (si falta, la API usa `price_vender` como antes), y
		 * `price_vender_sin_recargos` le lleva la base para pivot.price_sin_recargos_de_venta.
		 *
		 * `calculated_price_vender` se recalcula ACA, con el factor, porque es lo que getTotalItem()
		 * suma en lugar de price_vender × amount: si quedara sin el factor, prender la opcion le
		 * sacaria el recargo al total en vez de moverlo del pie al precio. Se replica la cuenta de
		 * ArticlesTable.vue::calculate_price_vender() -cantidad vacia cuenta como 1- para que los
		 * dos numeros coincidan con la opcion apagada.
		 *
		 * 🔴 El precio con recargos se redondea a centavos y calculated_price_vender suma esos
		 * redondeados, por lo mismo que en getPriceVender() (generals.js, ahi esta el detalle con
		 * los numeros medidos): la API guarda cada renglon con 2 decimales y recalcula el total, la
		 * factura y el presupuesto sumando renglones. La base (`price_vender_sin_recargos`) es el
		 * input del vendedor, sin redondear.
		 *
		 * 🔴 COMPROBANTE LEGADO (mision varios-precios-descuento-renglon, 3/10/2026). Las filas que
		 * vienen de un comprobante guardado (`desde_comprobante_guardado`, las arma
		 * utils/varios_precios_guardados.js al abrirlo) NO se recargan si el comprobante es legado
		 * (vender.recargos_en_precios_sin_registro): su precio va tal cual y la base en null, lo mismo
		 * que hace getPriceVender() en la rama del pivot del legado. NO SACAR ESTA EXCEPCION "PARA QUE
		 * TODAS LAS FILAS SE RECARGUEN IGUAL": en un legado el precio guardado ya es el que se cobro
		 * -con el recargo adentro, o sin el en las filas de varios precios de antes del 28/9/2026, que
		 * no lo llevaban (decision 2 de esa mision)- y el sistema no sabe cuanto valia sin el.
		 * Recargarlo le subiria el total solo a una venta vieja con la opcion prendida, nada mas que
		 * por abrirla. Y Surchages.vue le bloquea los recargos y la opcion a un legado, asi que el
		 * factor no puede cambiar mientras se edita.
		 *
		 * 🔴 DESCUENTOS DE VENTA ADENTRO (mision descuentos-aplicar-al-precio-del-articulo,
		 * 8/10/2026). Con la opcion "Aplicar los descuentos de esta venta directamente a los precios"
		 * EFECTIVA, cada fila lleva tambien el factor de los descuentos, DEBAJO del de los recargos
		 * (la pila de capas esta en utils/descuentos_en_precios.js):
		 *
		 *     price_vender (input)  ──► × fd ──► × fr ──► redondeo a centavos ──► price_vender_con_recargos
		 *
		 * `price_vender_con_recargos` pasa a ser entonces "el precio FINAL de la fila", con los
		 * descuentos y/o los recargos adentro. El nombre queda por compatibilidad con la API (que lo
		 * lee con ese nombre desde el 28/9/2026 y se despliega por separado): renombrarlo romperia
		 * la combinacion SPA nueva + API vieja y la inversa. Las bases viajan en
		 * `price_vender_sin_recargos` (= input × fd, el precio justo debajo de los recargos) y en
		 * `price_vender_sin_descuentos` (= input, el original). La que no se aplico viaja null.
		 *
		 * El input del vendedor sigue siendo el precio ORIGINAL y NO se pisa, por lo mismo que con
		 * los recargos: setTotal() corre en cada tecla y el precio creceria (o bajaria) solo.
		 *
		 * Las filas NUEVAS que el vendedor tipee en un legado (sin la marca) se recargan como
		 * cualquier precio escrito a mano, igual que el precio personalizado en getPriceVender(). Una
		 * fila cargada que el vendedor edite conserva la marca: lo que tipea reemplaza un precio que
		 * ya era el final (se le mostraba con el recargo adentro), y queda como precio final.
		 *
		 * La marca es un booleano y el precio sigue viviendo en `price_vender`, a proposito:
		 * reexpresar_comprobante.js convierte `price_vender` de cada fila al cambiar de moneda, y un
		 * precio guardado en otra clave quedaria en la moneda vieja.
		 *
		 * A esas mismas filas guardadas se les aplica tambien el ajuste de los checks de IVA, como a
		 * un renglon suelto del pivot (ver el bloque del IVA, adentro del forEach).
		 *
		 * @param {Object} item
		 */
		set_varios_precios_con_recargos(item) {

			if (
				!item
				|| !Array.isArray(item.varios_precios)
				|| !item.varios_precios.length
			) {
				return
			}

			let factor = this.factor_recargos_de_venta(item)

			// El factor de los descuentos de venta de este renglon (null si no lleva ninguno adentro).
			let factor_descuentos_del_renglon = this.factor_descuentos_de_venta(item)

			/*
				Comprobante legado: lo calcula set_datos_para_actualizar_en_vender() al abrirlo, con lo
				que tiene guardado, y lo limpia limpiar_vender(). En una venta nueva es false.
			*/
			let comprobante_legado = Boolean(this.$store.state.vender.recargos_en_precios_sin_registro)

			/*
				Y el legado de DESCUENTOS (vender.descuentos_en_precios_sin_registro): la fila cargada de ese
				comprobante tiene el descuento adentro de una base que no se conoce, asi que se usa tal cual y
				no se vuelve a descontar. Es independiente del legado de recargos.
			*/
			let comprobante_legado_descuentos = Boolean(this.$store.state.vender.descuentos_en_precios_sin_registro)

			let calculated_price_vender = 0

			// Las subfilas de catálogo, balanza o comprobante ya traen su importe.
			const admite_ajustes_de_pago = permitir_ajustes_en_precio_personalizado(this.$store.state.vender, this.owner)

			// Opcion estrecha: sólo el descuento del medio de pago, en el artículo elegido. Si la amplia
			// está activa gana ella (ya incluye ese descuento) y esta no se aplica: un solo descuento.
			const admite_descuento_de_pago_en_personalizado = !admite_ajustes_de_pago
				&& descuento_de_pago_en_personalizado_habilitado(this.$store.state.vender, this.owner, item)

			item.varios_precios.forEach(otro_precio => {

				let amount = 1

				if (otro_precio.amount != '') {
					amount = Number(otro_precio.amount)
				}

				// Lo que tipeo el vendedor: el precio ORIGINAL, sin descuentos ni recargos de venta.
				let precio_original = Number(otro_precio.price_vender)

				/*
					El factor de recargos de ESTA fila: el del renglon, salvo la fila cargada de un
					comprobante legado, que va sin recargar (ver el bloque de arriba). Ahi
					`precio_original` es en realidad el precio guardado tal cual, y por eso viaja sin
					base. El factor de descuentos tiene su propia excepcion, en el bloque de abajo.
				*/
				let factor_de_la_fila = factor

				/*
					El factor de descuentos de la fila: el del renglon, salvo la fila cargada de un
					comprobante legado. En un legado de descuentos el precio guardado ya tiene el descuento
					adentro; en un legado de recargos el precio va tal cual y, si el flag de descuentos viene
					en 1 (los dos flags en 1), tambien trae el descuento. En los dos casos NO se vuelve a
					descontar. Las filas NUEVAS que tipee el vendedor si llevan el descuento, como cualquier
					precio escrito a mano.
				*/
				let factor_descuentos = factor_descuentos_del_renglon

				if (otro_precio.desde_comprobante_guardado && (comprobante_legado || comprobante_legado_descuentos)) {
					factor_descuentos = null
				}

				if (comprobante_legado && otro_precio.desde_comprobante_guardado) {
					factor_de_la_fila = null
				}

				/*
					El precio de la fila con los ajustes de venta adentro: primero los descuentos (la
					capa de abajo) y despues los recargos (la de arriba), o tal cual si no hay factor.
					Con recargos solos la cuenta es la de siempre: original × fr.
				*/
				// El precio ingresado sigue siendo la base editable. Los ajustes viven en el importe final.
				const aplicar_ajustes_de_pago = admite_ajustes_de_pago
					&& otro_precio.es_precio_personalizado && !otro_precio.desde_comprobante_guardado
				// La fila escrita en Personalizado (no balanza ni comprobante guardado) del artículo elegido.
				const aplicar_descuento_de_pago_estrecho = admite_descuento_de_pago_en_personalizado
					&& otro_precio.es_precio_personalizado && !otro_precio.desde_comprobante_guardado
				let precio_base = precio_original
				if (aplicar_ajustes_de_pago) {
					precio_base = this.aplicar_descuento_metodo_de_pago(item, precio_original)
				} else if (aplicar_descuento_de_pago_estrecho) {
					// Sin recargos ni cuotas: sólo el descuento positivo del medio único.
					precio_base = precio_con_descuento_de_pago(
						precio_original,
						this.current_acount_payment_method_discounts,
						this.current_acount_payment_method_id
					)
				}
				let precio = precio_base

				if (factor_descuentos !== null) {
					precio = precio * factor_descuentos
				}

				if (factor_de_la_fila !== null) {
					precio = precio * factor_de_la_fila
				}

				/*
					Las bases que viajan, solo de las capas que se aplicaron (ver la invariante de
					utils/descuentos_en_precios.js):
					  - sin recargos: el precio justo debajo de los recargos, o sea el original por el
					    factor de los descuentos si los hay (los descuentos quedan adentro);
					  - sin descuentos: el original.
				*/
				let base_sin_recargos = null

				if (factor_de_la_fila !== null) {
					base_sin_recargos = factor_descuentos === null ? precio_base : precio_base * factor_descuentos
				}

				let base_sin_descuentos = factor_descuentos === null ? null : precio_base

				// Las cuotas actúan por encima de ambos ajustes generales, como en un renglón suelto.
				let hubo_ajuste_de_pago = Number(precio_base) !== precio_original
				if (aplicar_ajustes_de_pago) {
					const precio_con_cuotas = this.ajustar_cuotas_en_precio_personalizado(precio)
					if (precio_con_cuotas !== precio) {
						precio = precio_con_cuotas
						hubo_ajuste_de_pago = true
						if (factor_de_la_fila !== null) {
							base_sin_recargos = precio / factor_de_la_fila
						}
						if (factor_descuentos !== null) {
							base_sin_descuentos = precio / (factor_descuentos * (factor_de_la_fila === null ? 1 : factor_de_la_fila))
						}
					}
				}

				/*
					🔴 IVA DE LA FILA QUE VIENE DEL COMPROBANTE GUARDADO (mision
					varios-precios-descuento-renglon, 3/10/2026). NO SACAR "PORQUE LAS FILAS TIPEADAS NO
					LO HACEN".

					Hasta que una venta o un presupuesto reabierto junto sus filas en un renglon
					(utils/varios_precios_guardados.js), cada fila era un renglon suelto y pasaba por la
					rama del pivot de getPriceVender() (generals.js), que despues del factor de recargos
					-o del precio tal cual, en el legado- le aplica
					ajustar_precio_segun_iva_aplicado(item, precio, true). Sin esto, si el vendedor
					apaga "Precios con IVA" (o prende "Sumar IVA a los articulos sin IVA") editando, los
					renglones sueltos se ajustan y las filas no, y se guardan con el IVA adentro en un
					comprobante que dice que no lo tiene. Mismo orden que esa rama: precio guardado ->
					factores (o tal cual) -> ajuste de IVA -> bases = precio / factores -> redondeo a
					centavos solo si hubo algun factor. Asi la fila sale exactamente como saldria ese mismo
					precio en un renglon suelto.

					- Sin tocar los checks, el ajuste devuelve el precio TAL CUAL
					  (utils/iva_en_vender.js) y la fila sale identica a como salia antes: por eso la base
					  se recalcula SOLO si el IVA cambio el precio. Dividir siempre (p x f / f) le
					  agregaria ruido de coma flotante en el ultimo decimal a una base que no cambio.
					- Las filas TIPEADAS (sin la marca) no se ajustan, como hasta ahora: que una fila
					  tipeada siga los checks de IVA es otro tema (queda anotado en el informe).
				*/
				if (otro_precio.desde_comprobante_guardado) {

					let precio_con_iva = this.ajustar_precio_segun_iva_aplicado(item, precio, true)

					if (precio_con_iva !== precio) {

						precio = Number(precio_con_iva)

						// El IVA cambio el precio: las bases se rehacen dividiendo, como en getPriceVender().
						if (factor_de_la_fila !== null) {
							base_sin_recargos = precio / factor_de_la_fila
						}

						if (factor_descuentos !== null) {
							base_sin_descuentos = precio / (factor_descuentos * (factor_de_la_fila === null ? 1 : factor_de_la_fila))
						}
					}
				}

				/*
					`price_vender_con_recargos` es el precio FINAL de la fila, con los descuentos y/o los
					recargos adentro (el nombre queda por compatibilidad con la API, ver arriba). Se
					redondea a centavos si hubo CUALQUIERA de los dos factores, por lo mismo que en
					getPriceVender(): la API guarda cada renglon con 2 decimales.
				*/
				if (factor_de_la_fila === null && factor_descuentos === null && !hubo_ajuste_de_pago) {
					otro_precio.price_vender_con_recargos = precio
				} else {
					otro_precio.price_vender_con_recargos = redondear_a_centavos(precio)
				}

				otro_precio.price_vender_sin_recargos = base_sin_recargos
				otro_precio.price_vender_sin_descuentos = base_sin_descuentos

				calculated_price_vender += otro_precio.price_vender_con_recargos * amount
			})

			item.calculated_price_vender = calculated_price_vender
		},
	}
}