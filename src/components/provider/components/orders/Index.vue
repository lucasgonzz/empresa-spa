<template>
	<div>
		<!-- <edit-article></edit-article> -->
		<import></import>

		<!--
			Mision cuenta-corriente-proveedor-en-compras (30/9/2026): el modal de la cuenta corriente que
			abren el boton de la columna Proveedor (ProviderBtn) y el del formulario
			(BtnVerCuentaCorriente).

			🔴 `v-if="view == 'compras'"`: Proveedores y Compras son pestañas de la misma vista
			(views/Provider.vue) y Proveedores ya monta el suyo. Con los dos montados habria dos
			`b-modal` con el id `current-acounts` y `$bvModal.show()` abriria los dos juntos.

			🔴 `sin_modal_de_compra`: este modal trae adentro su propia copia del modal de la compra
			(`provider_order`, para abrirla desde un movimiento). Esta pantalla ya tiene el suyo --el del
			`view-component` de abajo, con sus slots de fecha, total y alicuotas--, y con dos modales con
			el mismo id cada clic en una fila abriria los dos a la vez. Con el prop apagado, un
			movimiento de la cuenta corriente abre la compra en el modal de esta pantalla, que es el mismo
			formulario (mismo store).
		-->
		<current-acounts
		v-if="view == 'compras'"
		sin_modal_de_compra></current-acounts>

		<!-- Escaneo de facturas de compra con IA (mision escaneo-factura-compra):
		el modal de subida y el de revision viven aca, al lado del de importacion,
		porque los dos trabajan sobre la compra que dejo seleccionada la fila. -->
		<scan-invoice></scan-invoice>
		<scan-invoice-review></scan-invoice-review>
		<!-- Historial de escaneos de la compra (mision historial-escaneos-compra). -->
		<scan-invoice-history></scan-invoice-history>
		<!--
			Mision asistente-aviso-escaneo-factura (16/10/2026): el link que el asistente manda por
			WhatsApp (/proveedores/compras?compra={id}&escaneo={uuid}) abre la compra en su dia y la
			revision del escaneo. Sin interfaz propia: va al lado de los modales del escaneo porque
			deja la orden de apertura que consume <scan-invoice-review>. Sin v-if, igual que ellos:
			tiene que estar montado cuando se entra por la URL.
		-->
		<abrir-compra-por-link></abrir-compra-por-link>

		<price-description></price-description>

		<view-component 
		v-if="view == 'compras'"
		data-tour="compras.contenedor"
		model_name="provider_order"
		show_btn_pdf
		show_models_if_empty
		order_list_by="provider_order_status"
		change_from_dates_option
		:models_to_show="provider_orders_to_show"
		:mostrar_models_que_vinienen_por_prop_siempre="filtrando_por_facturacion"
		:show_previus_days="show_previus_days"
		:props_to_send_on_save="props_to_send_on_save"
		show_filter_modal>

			<template #display_top>
				<nav-component></nav-component>
			</template>


		<template v-slot:table_left_options="props">
			<btn-export :model="props.model" />	
			<btn-import :model="props.model" />
			<btn-scan-invoice :model="props.model" />
			<btn-view-received-diff :model="props.model" />
			<!-- Mision devoluciones-compras-y-rediseno: nota de credito al proveedor sobre esta compra. -->
			<btn-nota-credito
			:model="props.model"
			en_fila></btn-nota-credito>
		</template>

			<!--
				Mision cuenta-corriente-proveedor-en-compras (30/9/2026): la columna Proveedor es el
				boton que abre la cuenta corriente de ese proveedor. La tabla generica reenvia cada
				`#table-prop-<key>` hasta la celda de esa columna.
			-->
			<template #table-prop-provider_id="slotProps">
				<provider-btn :provider_order="slotProps.model"></provider-btn>
			</template>

			<!--
				Mision cuenta-corriente-proveedor-en-compras (30/9/2026): "Ver cuenta corriente" debajo del
				campo Proveedor del formulario. `prop_extras` es un punto de extension ADITIVO de ModelForm
				(se dibuja debajo de cada campo con `prop` y `model` en el scope): se filtra por la key.

				🔴 No se usa `#provider_id`: ese slot REEMPLAZA el campo entero y se llevaria la precarga de
				descuentos y de `precios_incluyen_iva` que dispara al elegir el proveedor.
			-->
			<template #prop_extras="extras">
				<!--
					Mision devoluciones-compras-y-rediseno (1/10/2026): al lado de "Ver cuenta corriente"
					va "Nota de credito" (solo con la compra ya guardada, ver BtnNotaCredito.vue).
				-->
				<div
				v-if="extras.prop.key == 'provider_id'"
				class="compra-acciones-proveedor">
					<btn-ver-cuenta-corriente
					:model="extras.model"></btn-ver-cuenta-corriente>
					<btn-nota-credito
					:model="extras.model"></btn-nota-credito>
				</div>

				<!--
					Mision aviso-precio-compras: resumen debajo de la tabla de articulos de la compra (cuantos
					cambian de costo mas que el umbral). Solo con la extension; usa el mismo punto aditivo de
					arriba, sin tocar common-vue.
				-->
				<aviso-precios
				v-if="extras.prop.key == 'articles' && hasExtencion('aviso_precio_compras')"
				:avisos="avisos_de_la_compra"
				:articulos="articulos_de_la_compra"
				:umbral="umbral_del_aviso"
				:update_prices="update_prices_de_la_compra"></aviso-precios>
			</template>

			<!--
				Mision aviso-precio-compras: costo anterior y variacion de cada renglon, en la celda de opciones
				de la derecha de la tabla de articulos (`#belongs`, tambien sin tocar common-vue).
			-->
			<template #belongs="belongs_props">
				<renglon-aviso
				v-if="hasExtencion('aviso_precio_compras')"
				:aviso="aviso_del_articulo(belongs_props.model.id)"></renglon-aviso>
			</template>

			<template #total="props">
				<total></total>	
			</template>

			<!-- Centros de costo (extension `centros_de_costo`): reparto del total de la compra. Sin la extension no se dibuja. -->
			<template #cost_center_allocations="slotProps">
				<allocation-field
				tipo="provider_order"
				:model="slotProps.model"
				:base="total_para_centros"></allocation-field>
			</template>

			<template #iva_breakdown="props">
				<iva-breakdown></iva-breakdown>
			</template>

			<!-- Prompt 611: reemplaza el checkbox generico de "precios_incluyen_iva" por un control
			con descripcion permanente debajo (ver PreciosIncluyenIva.vue) -->
			<template #precios_incluyen_iva="props">
				<precios-incluyen-iva></precios-incluyen-iva>
			</template>

			<!--
				Mision fecha-creacion-editable (22/9/2026): la fecha con la que queda registrada la
				compra ("created_at"). Reemplaza el date-picker generico de ModelForm por el mismo
				control pero con el default resuelto ACA, al renderizar.

				🔴 POR QUE NO ALCANZA CON EL `value` DEL MODELO. Un `value` de src/models/*.js se
				evalua una sola vez, cuando `require()` cachea el modelo: al cargar la pestaña.
				Ese "hoy" queda congelado para siempre, y en compras --a diferencia de Vender, que
				recommitea la fecha en cada venta nueva-- no hay nada que lo vuelva a calcular: una
				pestaña abierta tres dias le pone a todas las compras nuevas el dia en que se
				cargo la pagina. Silencioso: la compra existe, con la fecha equivocada.

				Por eso el modelo arranca en null y el dia lo pone este slot al renderizar (alta) o
				el servidor (si el usuario no toca nada, viaja null y `Carbon::now()` decide). El
				label "Fecha" y el popover de descripciones los sigue dibujando ModelForm: quedan
				AFUERA del slot.

				Editando una compra existente el modelo ya trae su `created_at` --el timestamp ISO
				de la API-- y se muestra ese, no hoy. Mismo criterio de parseo que
				common-vue/components/model/form/DatePicker.vue: el ISO se convierte entero a la
				zona del navegador, nunca se corta por la T (entre las 21:00 y la medianoche el dia
				UTC ya es el siguiente).
			-->
			<template #created_at="props">
				<b-form-input
				type="date"
				data-testid="provider_order-created_at"
				:value="created_at_de_la_compra"
				@change="set_created_at_de_la_compra"></b-form-input>
			</template>

			<!--
				Mision `compras-factura-manual-alicuotas` (17/9/2026): las alicuotas de IVA de una
				factura de compra, con los tres importes de calculo en vivo (Neto, Importe IVA,
				Bruto) y el bloqueo del modo de facturacion automatico.

				🔴 EL SLOT SE DECLARA ACA Y NO ADENTRO DEL FORMULARIO DE LA FACTURA, y no es una
				eleccion: un slot solo lo puede llenar un ANCESTRO. Las alicuotas son un has_many
				adentro de otro has_many (compra -> factura -> alicuota), y este es el punto mas
				cercano del arbol desde el que se puede alcanzar la prop de las alicuotas:

					view/Index -> model/Index -> ModelForm(compra) -> HasMany(facturas)
					-> model/Index -> ModelForm(factura) -> este slot

				El nombre (`has-many-prop-` + la key de la prop del hijo) es el que arma
				`has_many_slot_items()` en common-vue/mixins/model_functions.js, y cada eslabon ya
				lo reenvia solo. De ahi para abajo se encarga AlicuotasIva.vue.
			-->
			<template #has-many-prop-provider_order_afip_ticket_ivas>
				<alicuotas-iva></alicuotas-iva>
			</template>

		</view-component>
	</div>
</template>
<script>
import moment from 'moment'
import models_to_show from '@/mixins/provider_order/models_to_show'
import { filas_de_compra, armar_pedido } from '@/components/provider/components/orders/aviso-precios/pedido_de_avisos'
export default {
	mixins: [models_to_show],
	components: {
		// Centros de costo (mision centros-de-costo)
		AllocationField: () => import('@/components/cost-centers/AllocationField'),
		Import: () => import('@/components/provider/modals/orders/Import'),
		// Mision cuenta-corriente-proveedor-en-compras (30/9/2026)
		CurrentAcounts: () => import('@/components/common/current-acounts/Index'),
		ProviderBtn: () => import('@/components/provider/components/orders/ProviderBtn'),
		BtnVerCuentaCorriente: () => import('@/components/provider/components/orders/BtnVerCuentaCorriente'),
		// Mision devoluciones-compras-y-rediseno (1/10/2026)
		BtnNotaCredito: () => import('@/components/provider/components/orders/BtnNotaCredito'),
		ViewComponent: () => import('@/common-vue/components/view/Index'),
		BtnExport: () => import('@/components/provider/components/orders/BtnExport'),
		BtnImport: () => import('@/components/provider/components/orders/BtnImport'),
		BtnViewReceivedDiff: () => import('@/components/provider/components/orders/BtnViewReceivedDiff'),
		// Escaneo de facturas de compra con IA (mision escaneo-factura-compra)
		BtnScanInvoice: () => import('@/components/provider/components/orders/BtnScanInvoice'),
		ScanInvoice: () => import('@/components/provider/modals/orders/ScanInvoice'),
		ScanInvoiceReview: () => import('@/components/provider/modals/orders/ScanInvoiceReview'),
		ScanInvoiceHistory: () => import('@/components/provider/modals/orders/ScanInvoiceHistory'),
		// Mision asistente-aviso-escaneo-factura (16/10/2026): abrir la compra y su escaneo por link
		AbrirCompraPorLink: () => import('@/components/provider/components/orders/AbrirCompraPorLink'),
		IvaBreakdown: () => import('@/components/provider/components/orders/IvaBreakdown'),
		NavComponent: () => import('@/components/provider/components/orders/nav/Index'),
		Total: () => import('@/components/provider/components/orders/Total'),
		PriceDescription: () => import('@/components/provider/modals/orders/PriceDescription'),
		// Prompt 611: control de costos brutos/netos de la compra ("precios_incluyen_iva"), con
		// descripcion permanente
		PreciosIncluyenIva: () => import('@/components/provider/components/orders/PreciosIncluyenIva'),
		// Mision `compras-factura-manual-alicuotas` (17/9/2026): las alicuotas de IVA de una
		// factura de compra (ver el comentario del slot en el template)
		AlicuotasIva: () => import('@/components/provider/components/orders/afip-ticket/AlicuotasIva'),
		// Mision aviso-precio-compras: resumen y aviso por renglon (carpeta aviso-precios)
		AvisoPrecios: () => import('@/components/provider/components/orders/aviso-precios/Index'),
		RenglonAviso: () => import('@/components/provider/components/orders/aviso-precios/RenglonAviso'),
	},
	computed: {
		/**
		 * Mision aviso-precio-compras: cuerpo del pedido de avisos para la compra que se esta cargando.
		 * Es null (no se pide nada) sin la extension, sin proveedor o sin renglones con articulo y costo.
		 *
		 * @returns {Object|null}
		 */
		pedido_de_avisos() {
			let compra = this.$store.state.provider_order.model

			if (!compra) {
				return null
			}

			/*
				El buscador entrega el articulo como objeto ya observado por Vue y ModelForm le asigna `pivot = {}`
				despues, con una asignacion comun: ese pivote NO es reactivo, asi que tipear el costo en el input
				cambia el modelo pero ningun computed se entera (el aviso quedaba con el primer pedido). Sin tocar
				common-vue, aca se lo observa en el lugar (Vue.observable es idempotente y conserva el objeto)
				ANTES de leerlo, para que el computed quede suscripto a `cost` y `cost_in_dollars`.
			*/
			;(compra.articles || []).forEach(articulo => {
				if (articulo && articulo.pivot && !articulo.pivot.__ob__) {
					this.$options._base.observable(articulo.pivot)
				}
			})

			return armar_pedido(compra, filas_de_compra(compra.articles), this.hasExtencion('aviso_precio_compras'))
		},
		/**
		 * Avisos devueltos por el servidor, como lista (para el resumen).
		 *
		 * @returns {Array}
		 */
		avisos_de_la_compra() {
			let por_articulo = this.$store.state.aviso_precios_compra.por_articulo
			let presentes = {}
			let avisos = []

			// Sólo los artículos que están en la compra: lo que quedó en el store de otra compra no se lista.
			this.articulos_de_la_compra.forEach(articulo => {
				presentes[articulo.id] = true
			})

			Object.keys(por_articulo).forEach(article_id => {
				if (presentes[article_id]) {
					avisos.push(por_articulo[article_id])
				}
			})

			return avisos
		},
		/**
		 * Articulos de la compra en edicion (para ponerle nombre a cada aviso del resumen).
		 *
		 * @returns {Array}
		 */
		articulos_de_la_compra() {
			let compra = this.$store.state.provider_order.model

			return compra && compra.articles ? compra.articles : []
		},
		/**
		 * Umbral que contesto el servidor (10 mientras no haya respuesta).
		 *
		 * @returns {Number}
		 */
		umbral_del_aviso() {
			let umbral = Number(this.$store.state.aviso_precios_compra.umbral)

			return umbral > 0 ? umbral : 10
		},
		/**
		 * Si la compra en edicion actualiza precios.
		 *
		 * @returns {Number}
		 */
		update_prices_de_la_compra() {
			let compra = this.$store.state.provider_order.model

			return compra && Number(compra.update_prices) ? 1 : 0
		},
		/**
		 * El select de facturacion (Con y sin factura / Solo CON / Solo SIN) esta filtrando.
		 *
		 * Alimenta `mostrar_models_que_vinienen_por_prop_siempre` del view-component. El display
		 * (common-vue/components/display/Index.vue::models_to_show) con `is_filtered` en true
		 * (Historico o buscador) IGNORA la prop `models_to_show` y dibuja `state.filtered`, o sea
		 * que el filtro del select, que vive en `provider_orders_to_show`, no llegaba a la tabla.
		 * Con esta prop en true se usa la lista del modulo, que arranca de `filtered` cuando
		 * corresponde (ver mixins/provider_order/models_to_show.js).
		 *
		 * 🔴 Es dinamico y NO fijo en true como en views/Ventas.vue, a proposito: con "Con y sin
		 * factura" la lista del mixin ES `filtered` (o la del dia), asi que la tabla se ve igual con
		 * la prop en false; y en false se conserva el "Corte 3" de
		 * view/Index.vue::disparar_listado_por_defecto(), que corta apenas la prop esta en true y es
		 * lo que hoy refresca el listado de Historico al volver a la pestaña Compras. Fija en true
		 * ese refresco se perderia sin que nadie lo pida. Solo cuando el select filtra hace falta que
		 * el display use la lista del modulo en vez de `state.filtered`.
		 *
		 * @returns {Boolean}
		 */
		filtrando_por_facturacion() {
			return this.$store.state.provider_order.afip_ticket_show_option != 'con-y-sin-factura'
		},
		show_previus_days() {
			return this.$store.state.provider_order.from_dates
		},
		total() {
			return this.$store.state.provider_order.total
		},
		/**
		 * Total vivo de la compra (el que muestra "Total Final"), para la leyenda del campo Centros de costo.
		 *
		 * @returns {Number|null} null si todavia no hay total.
		 */
		total_para_centros() {
			let total = Number(this.total)
			return isNaN(total) || !total ? null : total
		},
		props_to_send_on_save() {
			return [
				{
					key: 'total',
					value: this.total
				}
			]
		},
		/*
			El 'YYYY-MM-DD' que muestra el campo Fecha del formulario de la compra.

			Se lee derecho del store --mismo patron que Total.vue y PreciosIncluyenIva.vue de este
			mismo modulo-- en vez de depender del scope del slot de ModelForm.

			🔴 El fallback a hoy se calcula ACA, en el computed, y esa es toda la gracia: es el
			unico punto del camino que corre cuando se ABRE el formulario y no cuando se cargo la
			pestaña. El `value` del modelo (src/models/provider_order.js) lo evalua `require()` una
			sola vez y despues queda congelado en el dia en que se abrio la SPA -- una pestaña
			abierta desde el lunes fecharia el jueves como lunes, y nadie lo mira.

			Que el modelo quede en null mientras el usuario no elija nada NO es una fecha faltante:
			es lo que hace que la fecha real la ponga el servidor con Carbon::now() al guardar
			(SaleHelper::resolver_created_at), o sea el dia de verdad aunque el formulario haya
			quedado abierto desde ayer.
		*/
		created_at_de_la_compra() {
			let compra = this.$store.state.provider_order.model

			if (compra && compra.created_at) {
				/*
					Editando: la API serializa el timestamp como ISO en UTC
					('2026-09-23T01:30:00.000000Z'). Se parsea ENTERO --moment() lo pasa a la zona
					del navegador-- y nunca se corta por la T, que entre las 21:00 y la medianoche
					devuelve el dia SIGUIENTE. Es la misma trampa que ya documenta DatePicker.vue.
				*/
				if (compra.created_at.indexOf('T') != -1) {
					return moment(compra.created_at).format('YYYY-MM-DD')
				}

				return compra.created_at
			}

			return moment().format('YYYY-MM-DD')
		},
	},
	watch: {
		/*
		 * Mision aviso-precio-compras: al abrir otra compra (nueva o existente) se vacian los avisos y se cancela el
		 * temporizador que quedaba, para que nada de la compra anterior se aplique a esta. Va ANTES del watcher del
		 * pedido para que, si los dos disparan juntos, primero se limpie y despues se pida.
		 */
		'$store.state.provider_order.model'() {
			this.$store.dispatch('aviso_precios_compra/limpiar_compra')
		},
		/*
		 * Mision aviso-precio-compras: cada vez que cambia lo que se compara (articulo, costo, moneda del
		 * costo, proveedor, IVA incluido o moneda) se pide el aviso al store, que espera 600 ms y junta los
		 * pedidos seguidos. Sin la extension `pedido_de_avisos` es null: no se pide nada y se limpia.
		 */
		pedido_de_avisos: {
			handler(pedido) {
				if (pedido) {
					this.$store.dispatch('aviso_precios_compra/pedir', pedido)
				} else {
					// Sin proveedor o sin renglones con costo no hay nada que avisar: se borra lo anterior.
					this.$store.dispatch('aviso_precios_compra/limpiar_compra')
				}
			},
			deep: true,
		},
	},
	methods: {
		/**
		 * Aviso de precio de un articulo de la compra (null si el servidor todavia no contesto).
		 *
		 * @param {Number} article_id
		 * @returns {Object|null}
		 */
		aviso_del_articulo(article_id) {
			return this.$store.state.aviso_precios_compra.por_articulo[article_id] || null
		},
		/**
		 * Guarda en la compra en edicion la fecha que el usuario eligio a mano.
		 *
		 * Con $set y no con una asignacion pelada por el mismo motivo que PreciosIncluyenIva.vue:
		 * el modelo del alta se arma con las claves del modelo, pero la reactividad de Vue 2 no
		 * perdona un descuido si alguna vez llega un objeto sin la clave.
		 *
		 * @param {String} value Fecha 'YYYY-MM-DD' que emite el <input type="date">.
		 */
		set_created_at_de_la_compra(value) {
			this.$set(this.$store.state.provider_order.model, 'created_at', value)
		},
	},
}
</script>
<style scoped lang="sass">
// "Ver cuenta corriente" y "Nota de credito" en una fila debajo del campo Proveedor. Cada boton trae
// su propio margen de arriba (el de BtnVerCuentaCorriente es 8px): aca se alinean y se separan, y en
// un ancho angosto el segundo baja de renglon.
.compra-acciones-proveedor
	display: flex
	flex-wrap: wrap
	align-items: flex-end
	gap: 8px
</style>
