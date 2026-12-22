// import Vue from 'vue'
import axios from 'axios'
import moment from 'moment'
import { refrescar_fecha_automatica, problema_de_fecha_de_venta } from '@/utils/fecha_automatica_de_venta'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

import { instalar_guardia_cotizaciones } from '@/utils/guardia_cotizaciones_articulos'
instalar_guardia_cotizaciones(axios)

import previus_sales from '@/store/vender/previus_sales'
import current_acount_payment_methods from '@/store/vender/current_acount_payment_methods'
import current_acount_payment_methods_with_discounts from '@/store/vender/current_acount_payment_methods_with_discounts'
import {
	VENDER_KEYBOARD_SHORTCUT_DEFAULTS,
	normalize_vender_keyboard_shortcuts,
	vender_keyboard_shortcuts_have_duplicates,
} from '@/constants/vender_keyboard_shortcuts'
import {
	VENDER_PRINT_OPTIONS_DEFAULTS,
	normalize_vender_print_options,
} from '@/constants/vender_print_shortcut_options'

// import mixin_vender from '@/mixins/vender'
import model_functions from '@/mixins/model_functions'
import { ajustes_directos_por_precio_personalizado, descuentos_en_precios_efectivos } from '@/utils/descuentos_en_precios'
import { armar_cobro_al_vender, tiene_datos_de_cobro } from '@/utils/cobro_al_vender'
import { opcion_activa as cobros_por_entregar_activa } from '@/utils/cobros_por_entregar'

/**
 * Obtiene una copia segura en JSON para evitar referencias reactivas.
 * Si el valor no se puede serializar, retorna null para no romper el flujo.
 */
function get_safe_clone(value) {
	try {
		return JSON.parse(JSON.stringify(value))
	} catch (error) {
		return null
	}
}

/**
 * ¿Son la MISMA linea del remito?
 *
 * 🔴 El id solo no alcanza. Los items del remito salen de tablas distintas --articles, combos,
 * services, promocion_vinotecas-- y cada una tiene su propia secuencia de ids: el combo 12 y el
 * articulo 12 existen los dos y son cosas distintas. `removeItem` y `updateItem` matcheaban solo
 * por `id`, asi que una colision borraba o pisaba la linea equivocada. `replceItem` ya discriminaba
 * y este helper es ese mismo criterio, extraido para que las tres mutaciones no vuelvan a divergir.
 *
 * Tambien discrimina la variante: dos lineas del mismo articulo con variantes distintas son dos
 * renglones (repetidos.js nunca las fusiona) y hasta ahora se pisaban entre ellas. Sin variante el
 * campo vale 0, asi que el `|| 0` deja el caso normal exactamente como estaba.
 *
 * Es prerequisito de la deteccion automatica de combos, que justamente borra lineas de articulo y
 * agrega una de combo en la misma pasada.
 */
function es_la_misma_linea(a, b) {
	if (!a || !b) {
		return false
	}
	if (a.id != b.id) {
		return false
	}
	/* Cada bandera tiene que coincidir en los dos: un item sin ninguna es "suelto" y solo matchea con otro suelto */
	if (!!a.is_article != !!b.is_article) {
		return false
	}
	if (!!a.is_combo != !!b.is_combo) {
		return false
	}
	if (!!a.is_service != !!b.is_service) {
		return false
	}
	if (!!a.is_promocion_vinoteca != !!b.is_promocion_vinoteca) {
		return false
	}
	return Number(a.article_variant_id || 0) == Number(b.article_variant_id || 0)
}

/**
 * Construye una clave corta para deduplicar eventos muy cercanos en el tiempo.
 * Se usa principalmente para evitar ruido de recálculos consecutivos.
 */
function get_log_dedupe_key(event_key, source_component, after) {
	let after_signature = ''
	if (after && typeof after === 'object') {
		after_signature = JSON.stringify(after)
	}
	return `${event_key}|${source_component}|${after_signature}`
}

/**
 * Devuelve la descripción del evento en español para persistir en `event_key`.
 */
function get_event_key_es(event_key) {
	// Mapa centralizado para mantener naming consistente del log de auditoría.
	const event_map = {
		item_selected: 'Se seleccionó un artículo para vender',
		item_added: 'Se agregó un artículo al remito',
		item_updated: 'Se modificó un artículo del remito',
		item_removed: 'Se eliminó un artículo del remito',
		client_changed: 'Se cambió el cliente de la venta',
		discounts_changed: 'Se modificaron los descuentos de la venta',
		surchages_changed: 'Se modificaron los recargos de la venta',
		price_list_changed: 'Se cambió la lista de precios de la venta',
		payment_method_changed: 'Se cambió el método de pago principal',
		selected_payment_methods_changed: 'Se modificaron los métodos de pago seleccionados',
		caja_changed: 'Se cambió la caja de la venta',
		sale_sub_total_changed: 'Se actualizó el subtotal de la venta',
		sale_total_changed: 'Se actualizó el total de la venta',
		apply_surchages_direct_to_items_changed: 'Se cambió la aplicación de recargos directos a ítems',
		apply_discounts_direct_to_items_changed: 'Se cambió la aplicación de descuentos directos a ítems',
		sale_submit_attempt: 'Se intentó guardar la venta',
		sale_submit_success: 'La venta se guardó correctamente',
		sale_submit_error: 'Ocurrió un error al guardar la venta',
		sale_update_attempt: 'Se intentó actualizar la venta',
		sale_update_success: 'La venta se actualizó correctamente',
		sale_update_error: 'Ocurrió un error al actualizar la venta',
	}
	return event_map[event_key] || event_key
}

/**
 * Extrae un subconjunto del modelo artículo con propiedades relevantes para auditoría.
 */
function get_article_log_model(article) {
	if (!article || typeof article !== 'object') {
		return null
	}
	// Campos solicitados para trazabilidad del item implicado.
	return {
		name: article.name || null,
		name_vender_personalizado: article.name_vender_personalizado || null,
		amount: article.amount || null,
		price_vender: article.price_vender || null,
		price_vender_personalizado: article.price_vender_personalizado || null,
		// La otra mitad de la oferta por cantidad: el modo porcentaje no escribe un precio
		// absoluto, deja marcado el porcentaje y lo aplica getPriceVender() al final.
		porcentaje_oferta_por_cantidad: article.porcentaje_oferta_por_cantidad || null,
		discount: article.discount || null,
		price_type_id: article.price_type_id || null,
		total: article.total || null,
	}
}

/**
 * Selecciona el objeto de dominio implicado en la acción para guardarlo en `model`.
 */
function get_event_model(state, log_data) {
	if (log_data.model) {
		return get_safe_clone(log_data.model)
	}

	if (log_data.event_key === 'item_added' || log_data.event_key === 'item_updated' || log_data.event_key === 'item_selected') {
		return get_article_log_model(log_data.after)
	}

	if (log_data.event_key === 'item_removed') {
		return get_article_log_model(log_data.item)
	}

	if (log_data.event_key === 'payment_method_changed') {
		// Para método principal guardamos id y, si existe, objeto encontrado en selección múltiple.
		const selected_method = state.selected_payment_methods.find(method => {
			return method.current_acount_payment_method_id == state.current_acount_payment_method_id
				|| method.id == state.current_acount_payment_method_id
		})
		return selected_method ? get_safe_clone(selected_method) : { current_acount_payment_method_id: state.current_acount_payment_method_id }
	}

	if (log_data.event_key === 'selected_payment_methods_changed') {
		return get_safe_clone(log_data.after)
	}

	if (log_data.event_key === 'client_changed') {
		const client = log_data.after
		if (!client || typeof client !== 'object') {
			return null
		}
		// Para cliente solo persistimos campos clave solicitados para auditoría.
		return {
			id: client.id || null,
			name: client.name || null,
			price_type_id: client.price_type_id || null,
		}
	}

	if (log_data.event_key === 'caja_changed') {
		return { caja_id: state.caja_id }
	}

	return get_safe_clone(log_data.after)
}

/**
 * Agrega una entrada de auditoría en la venta con estructura detallada.
 * Incluye before/after/diff y snapshot de totales del momento.
 */
function append_sale_log_entry(state, log_data) {
	// No registrar eventos mientras se hidrata el store al abrir una venta existente.
	if (state.sale_log_paused) {
		return
	}
	/* 
		La ventana corta evita duplicación de logs técnicos repetidos
		(350 ms cubre varios commits encadenados de la misma interacción).
	*/
	const dedupe_window_ms = 350
	const now_ms = Date.now()
	const dedupe_key = get_log_dedupe_key(log_data.event_key, log_data.source_component, log_data.after)

	if (
		state.last_sale_log_dedupe_key === dedupe_key
		&& (now_ms - state.last_sale_log_dedupe_ms) <= dedupe_window_ms
	) {
		return
	}

	// Snapshot acotado de totales para auditoría financiera.
	const totals_snapshot = {
		sub_total: state.sub_total,
		total: state.total,
		items_count: state.items.length,
	}

	// Entrada normalizada consumible por frontend y backend.
	const log_entry = {
		event_key: get_event_key_es(log_data.event_key),
		source_component: log_data.source_component,
		model: get_event_model(state, log_data),
		created_at: new Date(now_ms).toISOString(),
		// user_id: null,
		// before: get_safe_clone(log_data.before),
		// after: get_safe_clone(log_data.after),
		// diff: get_safe_clone(log_data.diff),
		// totals_snapshot: totals_snapshot,
	}

	state.sale_log.push(log_entry)
	state.last_sale_log_dedupe_key = dedupe_key
	state.last_sale_log_dedupe_ms = now_ms
}

/**
 * Resuelve el dueño como en la sesión del vendedor, incluso cuando ingresó un empleado.
 *
 * @param {Object} root_state Estado raíz de Vuex.
 * @returns {Object|null}
 */
function business_owner(root_state) {
	// Las preferencias vienen en el usuario dueño o en el dueño asociado al empleado.
	const user = root_state.auth && root_state.auth.user
	return user ? (user.owner_id ? user.owner : user) : null
}

function renglon_cobro_al_vender_vacio(id = 1) {
	return { id, current_acount_payment_method_id: 0, amount: '', caja_id: 0 }
}

function limpiar_cobros_al_vender(state) {
	state.cobro_al_vender = [renglon_cobro_al_vender_vacio()]
	state.cobro_al_vender_cliente_id = null
	state.cobro_al_vender_owner_id = null
}

export default {
	namespaced: true,
	state: {
		items: [],
		item: {bar_code: '', provider_code: '', num: '', name: '', amount: ''},
		new_article: '',
		article_for_sale: {},

		/* 
			sub_total es la suma de la venta 
			sin aplicar descuentos de los metodos de pago
		*/
		sub_total: 0,

		/* 
			total es la suma de la venta 
			aplicando descuentos de los metodos de pago
		*/
		total: 0,

		caja_id: 0,

		moneda_id: 1,
		valor_dolar: null,
		cotizacion_por_articulo_disponible: false,
		

		cuota_id: 0,
		monto_credito: 0, 
		cantidad_cuotas: 0,
		cuota_descuento: null,
		cuota_recargo: null,

		cuota_monto_descuento: null,
		cuota_monto_recargo: null,

		monto_credito_real: null,

		afip_tipo_comprobante_id: 0,

		incoterms: null,
		forma_de_pago: '',
		permiso_existente: '',

		descuento: null,

		/*
			Total forzado de esta venta (extension forzar_total).

			Es un monto CON SIGNO que se le suma al total para llegar al total que el vendedor
			escribio en el lapiz de la caja del total:

				negativo = descuento (4.012 -> 4.000 guarda -12)
				positivo = recargo   (4.012 -> 4.020 guarda +8)
				null     = no se forzo nada

			🔴 NO ES `descuento`. `descuento` es el campo viejo de esta misma extension y guarda
			un PORCENTAJE (asi lo leen AfipItemCalculator y los dos PDF del lado API, y asi
			quedaron las ventas historicas). Redefinirlo como monto corromperia en silencio todo
			ese historico, por eso el forzado por monto viaja en su propia columna.

			Se guarda el MONTO y no el total tipeado: es lo que pidio Lucas ("que cree un
			descuento o un recargo en forma de monto") y es lo que se comporta como cualquier
			otro descuento de venta si despues cambian los items.
		*/
		forzar_total_monto: null,

		/*
			Canje de puntos de esta venta (extension puntos_clientes).

			puntos_canjeados: los puntos que el cliente gasta en esta venta.
			descuento_puntos: los pesos que eso descuenta = puntos_canjeados * valor_punto.

			🔴 Los dos viajan en el POST/PUT de la venta y `total` viaja YA NETEADO, o sea con
			el descuento_puntos restado: el servidor recompone el bruto como
			`total + descuento_puntos` para medir el tope del 20%.

			🔴 Y el servidor RECALCULA descuento_puntos con el valor_punto del programa y lo
			compara con este, con tolerancia de un centavo (PuntosCanjeHelper::validar()). Si no
			coincide rechaza la venta ENTERA con 422; no lo corrige en silencio. Por eso el
			numero tiene que salir siempre del valor_punto que devolvio /api/puntos/disponible
			--que es lo que hace stage-3/Puntos.vue-- y nunca de una constante ni de un redondeo
			propio.
		*/
		puntos_canjeados: null,
		descuento_puntos: null,

		client: null,

		/*
			Datos del último rechazo por límite de crédito (misión 160). Lo escriben las DOS puntas:
			el chequeo local de chequeos/limite_credito.js y el 422 del backend. El modal lee de acá y
			no le importa cuál de las dos lo llenó.
		*/
		limite_credito_excedido: null,

		/*
			Cobro con el QR de Mercado Pago del mostrador (misión cobro-qr-mercado-pago, 26/10/2026).

			- `mercado_pago_qr_cobro_id`: id del cobro YA PAGADO que se guarda con esta venta. Viaja en
			  el POST /api/sale (online y offline) y SaleController::store() lo valida y lo vincula a la
			  venta. Se prende recién cuando Mercado Pago confirma el pago, y lo apaga limpiar_vender():
			  si guardar falla, sigue acá para el reintento con "Guardar venta" (el pago ya se cobró).
			- `mercado_pago_qr_config`: lo que respondió GET /api/mercado-pago/qr al entrar a Vender
			  (`{conectado, current_acount_payment_method_id, qrs}`), o null si la API no lo tiene (404 de
			  una API vieja) o falló. De acá sale si se muestra el botón "Cobrar con QR" y con qué método
			  de pago se cobra.
			- `mercado_pago_qr_cobro_en_curso`: el cobro por QR de ESTA venta, pendiente o ya pagado. Lo
			  escribe el botón al crearlo (o al usar un pago QR sin venta) y el modal al consultarlo o
			  volver a generarlo. 🔴 Mientras haya uno que todavía no esté `pagado`, guardar_venta() no
			  corre (mixins/vender/guardar_venta/index.js): el atajo de Guardar llegaba igual con el modal
			  abierto y guardaba la venta como cobrada sin que nadie hubiera pagado.
			- `mercado_pago_qr_foto_del_pago`: cómo estaba el cobro de la venta (método único, reparto,
			  cuotas y caja) antes de que el QR pusiera su método. Si el cobro no se crea, se cancela o se
			  quita, se vuelve a esto (mixins/vender/cobro_qr.js).
			- `mercado_pago_qr_pagados_sin_venta`: cobros por QR que el cliente pagó y no quedaron en
			  ninguna venta (se cerró el modal sin cancelar, se limpió la venta, falló el guardado), para
			  ofrecerlos en "Usar en esta venta".

			Viven solo en memoria: no se persisten.
		*/
		mercado_pago_qr_cobro_id: null,
		mercado_pago_qr_config: null,
		mercado_pago_qr_cobro_en_curso: null,
		mercado_pago_qr_foto_del_pago: null,
		mercado_pago_qr_pagados_sin_venta: [],

		/*
			Alto en px de la franja de abajo que ocupa la barra fija de acciones de Vender
			(VenderActionsBar.vue). La publica la barra al montarse y la vuelve a 0 al
			desmontarse (salir de Vender). La leen los botones flotantes —el del asistente IA y
			el de soporte— para quedarse POR ENCIMA de la barra: si no, en la esquina derecha
			tapaban el botón de WhatsApp y la punta de "Guardar venta" (medido el 3/10/2026).
			Vive solo en memoria: no se persiste.
		*/
		actions_bar_height_px: 0,

		discounts_id: [],
		surchages_id: [],

		/*
			Qué descuentos y recargos prendió SOLO el cliente elegido (misión
			descuentos-recargos-por-cliente, 23/9/2026), para apagar exactamente esos al cambiar o
			sacar el cliente y dejar los que el vendedor prendió a mano. Lo escribe
			`mixins/vender/ajustes_del_cliente.js` y lo resetea `limpiar_vender`.
		*/
		ajustes_auto_del_cliente: {
			discounts_id: [],
			surchages_id: [],
		},

		/*
			Descuentos y recargos del cliente que no se pudieron prender porque el store de
			`discount` / `surchage` todavía no había cargado: `{ client_id, discounts_id, surchages_id }`
			o null. Los prende el watcher de `mixins/vender/ajustes_del_cliente.js` cuando cargan.
		*/
		ajustes_pendientes_del_cliente: null,

		to_check: 0,
		checked: 0,
		confirmed: 0,
		price_type: null,
		save_current_acount: 1,
		omitir_en_cuenta_corriente: 0,
		make_current_acount_pago: 0,
		save_nota_credito: 0,
		nota_credito_description: '',
		save_afip_ticket: 0,
		discounts_in_services: 0,
		surchages_in_services: 0,
		current_acount_payment_method_id: 0,
		afip_information_id: 0,
		// Quién eligió el punto de venta: '' (nadie), 'auto' (medio de pago), 'qr' (el QR de Mercado Pago) o 'manual' (el cajero).
		afip_information_origen: '',
		// Medio de pago único que el cajero eligió o confirmó expresamente (0 = ninguno): la selección automática del punto por sucursal no toma como gesto un medio precargado.
		medio_de_pago_expreso_id: 0,
		// Firma (medios e importes) del reparto que el cajero confirmó con «Listo» en el modal de varios medios de pago ('' = ninguno).
		reparto_confirmado_firma: '',
		employee_id: 0,
		address_id: 0,
		sale_type_id: 0,
		observations: '',
		observations_ocultas: '',
		numero_orden_de_compra: '',

		guardar_como_presupuesto: 0,
		budget: null,

		seller_id: 0,

		returned_items: [],

		// Este se usa para guardar los metodos de pago seleccionados sin haber aplicado desceuntos de metodos de pago aun
		modal_payment_methods: [],

		// Aca guardo los metodos de pago con sus cantidades final, es el que se envia finalmente al back
		selected_payment_methods: [],

		cobro_al_vender: [renglon_cobro_al_vender_vacio()],
		cobro_al_vender_cliente_id: null,
		cobro_al_vender_owner_id: null,

		/*
			Marca de que el modal de reparto (`payment-method-modal`) se abrio desde el cartel
			"¿Pasar a la cuenta corriente?" de GUARDAR UN PRESUPUESTO (mision
			presupuesto-contado-o-cuenta-corriente, 1/10/2026), y no desde el boton verde de una venta.

			Es lo unico que le dice a Buttons.vue (el footer de ese modal) que "Listo" tiene que
			terminar guardando el presupuesto y que "Cancelar" tiene que deshacer lo que el cartel
			toco, en vez de limitarse a cerrar. El modal es el mismo para los dos usos.

			Vive en el store y no en el cartel porque el modal y el cartel no se conocen entre si.

			🔴 La apaga quien la prendio apenas termina (Listo, Cancelar o cualquier otro cierre del
			modal, ver budget-cobro/Index.vue) y tambien limpiar_vender(). Una marca que queda
			prendida convertiria el "Listo" de una venta comun en el guardado de un presupuesto.
		*/
		budget_cobro_pendiente: false,

		vendiendo: false,
		sale: null,

		/*
			Ultima venta confirmada en la sesion de navegacion actual.
			Vive solo en memoria a proposito: se mantiene aunque el operador salga
			del modulo Vender y vuelva a entrar, y se pierde al refrescar la pagina.
			No persistir en localStorage ni sessionStorage.
		*/
		ultima_venta_sesion: null,

		/*
			Marca que la venta en curso YA recibio sus valores por defecto.

			Existe porque los defaults se aplican una vez por VENTA y no una vez por VISITA
			al modulo: views/Vender.vue los aplica en su created(), y ese created() corre
			cada vez que se entra a Vender, porque el router-view no tiene keep-alive y la
			vista se destruye al salir. Sin esta bandera, salir un momento a otro modulo y
			volver pisaba lo que el operador ya habia elegido (omitir en cuenta corriente,
			lista de precios, caja, los articulos por defecto que habia quitado) y ademas
			vaciaba el log de auditoria de la venta en curso.

			La apaga limpiar_vender(), en su ultima linea: ahi empieza una venta nueva y
			los defaults tienen que volver.

			Vive solo en memoria a proposito, igual que ultima_venta_sesion: refrescar la
			pagina vuelve a arrancar con los defaults. No persistir en localStorage ni
			sessionStorage.
		*/
		venta_en_curso_inicializada: false,

		afip_results: null,

		discount_percentage: null,
		discount_amount: null,

		fecha_entrega: null,

		/*
			Semilla de la fecha automática. Mientras sea automática sigue al reloj al volver
			a Vender, reanudar la pestaña y guardar. set_created_at marca elección manual o
			precarga: desde ese momento ningún refresco la pisa, aunque se haya elegido HOY.
			Limpiar inicia otra venta con iniciar_fecha_automatica.
		*/
		created_at: moment().format('YYYY-MM-DD'),
		fecha_automatica: true,

		aplicar_recargos_directo_a_items: 0,

		/*
			True mientras se edita un comprobante (venta o presupuesto) LEGADO: guardado con
			aplicar_recargos_directo_a_items prendido ANTES de que los renglones registraran su
			precio sin recargos (pivot.price_sin_recargos_de_venta, mision
			recargos-en-precios-editable, 28/9/2026). Sus precios tienen el recargo adentro y no se
			sabe cuanto valian sin el, asi que getPriceVender() los usa tal cual y
			stage-3/Surchages.vue bloquea los recargos y la opcion (decision 1 de Lucas).

			Lo calcula previus_sale/index.js::set_datos_para_actualizar_en_vender() al abrir el
			comprobante, con la regla de utils/recargos_en_precios.js.

			🔴 Lo resetea limpiar_vender(). Un flag que se restaura al abrir y no se limpia al salir
			se filtra a la venta SIGUIENTE (es exactamente el defecto A del 9/9/2026 con
			aplicar_recargos_directo_a_items): la venta nueva quedaria con los recargos bloqueados.
		*/
		recargos_en_precios_sin_registro: false,

		/*
			La opcion "Aplicar los descuentos de esta venta directamente a los precios de los
			articulos" (mision descuentos-aplicar-al-precio-del-articulo, 8/10/2026), gemela de
			aplicar_recargos_directo_a_items. Es el flag CRUDO: lo que el vendedor prendio. Lo que
			manda en el calculo y lo que viaja al guardar es el predicado EFECTIVO (getter
			descuentos_en_precios_efectivos de este modulo, o el computed global del mismo nombre de
			mixins/generals.js): no cuenta con un descuento del 100%, pero SI cuenta en un comprobante
			legado de descuentos (descuentos_en_precios_sin_registro, mas abajo): ahi el descuento ya esta
			adentro de los precios.

			🔴 Lo resetea limpiar_vender(), por lo mismo que el de recargos: un valor que se restaura
			al abrir un comprobante y no se limpia al salir se hereda a la venta SIGUIENTE (el defecto
			A del 9/9/2026, con aplicar_recargos_directo_a_items).
		*/
		aplicar_descuentos_directo_a_items: 0,

		/*
			True mientras se edita un comprobante (venta o presupuesto) LEGADO DE DESCUENTOS: guardado con
			aplicar_descuentos_directo_a_items en 1, con descuentos, y con algun renglon elegible sin su
			precio sin descuentos (pivot.price_sin_descuentos_de_venta en NULL). Sus precios ya tienen el
			descuento adentro y no se sabe cuanto valian sin el: getPriceVender() los usa tal cual (no
			vuelve a descontar), el pie no resta los descuentos, el flag sigue viajando en 1 y
			stage-3/Discounts.vue bloquea los descuentos y la opcion. Es el espejo de
			recargos_en_precios_sin_registro (mision descuentos-aplicar-al-precio-del-articulo, 8/10/2026).

			Lo calcula previus_sale/index.js::set_datos_para_actualizar_en_vender() al abrir el comprobante,
			con la regla de utils/descuentos_en_precios.js, y es independiente del legado de recargos: un
			comprobante puede ser uno, el otro, los dos o ninguno.

			🔴 Lo resetea limpiar_vender(), por lo mismo que los otros dos: un flag que se restaura al abrir y
			no se limpia al salir se filtra a la venta SIGUIENTE (defecto A del 9/9/2026), que arrancaria con
			los descuentos bloqueados y sin restar al pie.
		*/
		descuentos_en_precios_sin_registro: false,

		total_description: [],

		sale_status_id: 0,

		// Indica si la venta debe descontar stock. Por defecto en true (1).
		discount_stock: 1,
		/*
			Extension `remitos_entregas`: la venta se entrega por remitos (el stock baja con cada remito,
			por lo realmente entregado). Por defecto apagado (0). Prendido, `discount_stock` queda en 0.
		*/
		uses_delivery_notes: 0,
		// Indica si los precios de los items se interpretan con IVA aplicado. Por defecto en true (1).
		iva_aplicado: 1,
		/*
			Sumar el IVA a los artículos que lo tienen apagado en el listado (mision
			iva-a-articulos-sin-iva-en-vender, 1/10/2026). Solo tiene efecto con iva_aplicado en 1: el
			check se deshabilita y vuelve a 0 cuando se apaga "Precios con IVA". Por defecto en 0, que
			deja cada precio tal cual el listado. La regla vive en utils/iva_en_vender.js.
		*/
		iva_en_articulos_sin_iva: 0,
		// Indica si se debe enviar un correo al cliente al crear la venta.
		send_mail: 0,

		// Días personalizados hasta alertar venta no cobrada; null = usar reglas globales del usuario.
		dias_alerta_venta_no_cobrada_personalizado: null,

		// Adjuntos pendientes de subir (para ventas nuevas, antes de que exista sale_id)
		pending_attachments: [],

		// Adjuntos ya guardados de la venta que se está editando (precargados)
		sale_attachments: [],

		// Array de auditoría detallada de acciones realizadas en el módulo vender.
		sale_log: [],

		// Metadatos para deduplicar entradas de log repetidas en pocos milisegundos.
		last_sale_log_dedupe_key: null,
		last_sale_log_dedupe_ms: 0,

		// En true, no se agregan entradas a sale_log (carga inicial al editar venta).
		sale_log_paused: false,

		// Atajos de teclado activos del módulo Vender (mapa action => tecla F1-F10).
		keyboard_shortcuts: Object.assign({}, VENDER_KEYBOARD_SHORTCUT_DEFAULTS),

		// Indica si los atajos ya se cargaron desde la API en esta sesión.
		keyboard_shortcuts_loaded: false,

		// Guardado de atajos en curso (deshabilita botón en topbar).
		keyboard_shortcuts_saving: false,

		// Opciones del atajo Imprimir (remito / facturado / ticket 2.0).
		keyboard_print_options: Object.assign({}, VENDER_PRINT_OPTIONS_DEFAULTS),

		// Preferencia de columnas de la tabla de items (sistema props-to-show)
		props_to_show: [],
	},
	getters: {
		/*
			true cuando lo que se arma en pantalla es un PRESUPUESTO: el toggle "Guardar como
			presupuesto" esta prendido, o hay un presupuesto cargado para editar ("Actualizar en
			VENDER").

			Existe para que los controles de cobro de la pantalla (metodo de pago, caja, cuotas)
			y el titulo del modal de reparto lean UNA sola definicion. En un presupuesto el cobro
			no se elige con esos controles sino al guardar, desde el cartel "¿Pasar a la cuenta
			corriente?" (components/vender/modals/budget-cobro/Index.vue); dejar que cada
			componente repita esta condicion es como uno se olvida de la mitad de los casos.
		*/
		en_modo_presupuesto: state => {
			return !!state.guardar_como_presupuesto || !!state.budget
		},
		cuenta_corriente_habilitada_como_medio: (state, getters, rootState) => {
			// La preferencia organiza el cobro de ventas. Los presupuestos y devoluciones tienen su propio flujo.
			const owner = business_owner(rootState)
			return Boolean(owner && owner.cuenta_corriente_como_medio_de_pago && !getters.en_modo_presupuesto && !Number(state.save_nota_credito))
		},
		/**
		 * Determina si se está usando el selector de cuenta corriente en esta venta.
		 */
		mostrar_cuenta_corriente_como_medio: (state, getters) => {
			return getters.cuenta_corriente_habilitada_como_medio && Boolean(state.client)
		},
		/**
		 * Mantiene el contrato existente sin guardar un ID de pago ficticio.
		 */
		cuenta_corriente_elegida: (state, getters) => {
			return getters.mostrar_cuenta_corriente_como_medio && !Number(state.omitir_en_cuenta_corriente)
		},
		hay_datos_de_cobro_al_vender: state => state.cobro_al_vender.some(tiene_datos_de_cobro),
		motivo_cobro_al_vender_inhabilitado: (state, getters, rootState, rootGetters) => {
			if (!state.client || (state.cobro_al_vender_cliente_id && state.cobro_al_vender_cliente_id != state.client.id)) {
				return 'Elegí el cliente con el que empezaste el cobro o quitá los importes cargados.'
			}
			if (!Number(state.save_current_acount)
				|| Number(state.omitir_en_cuenta_corriente)
				|| Number(state.to_check)
				|| Number(state.checked)
				|| getters.en_modo_presupuesto
				|| Number(state.save_nota_credito)
				|| rootGetters['vender/previus_sales/editando_venta_previa']) {
				return 'Volvé a elegir cuenta corriente para esta venta o quitá los importes cargados.'
			}
			const puntos = rootState.puntos
			const usuario = rootState.auth?.user
			const owner_id = usuario?.owner_id || usuario?.id || null
			if (state.cobro_al_vender_owner_id && state.cobro_al_vender_owner_id != owner_id) {
				return 'Volvé al comercio donde empezaste el cobro o quitá los importes cargados.'
			}
			// Con la opción «contar en la caja del día lo cobrado de las ventas pendientes de entrega» (misión
			// soporte-t211-m85) el cobro al vender es de la cuenta corriente y no depende de ningún programa de
			// puntos: se saltean los dos chequeos de puntos y quedan los demás (cliente, cuenta corriente,
			// presupuesto, edición y comercio). Apagada, el comportamiento es el de siempre.
			if (cobros_por_entregar_activa(business_owner(rootState))) {
				return null
			}
			if (!puntos || puntos.disponible_client_id != state.client.id || puntos.disponible_owner_id != owner_id) {
				return 'Volvé a consultar el programa de puntos o quitá los importes cargados.'
			}
			// La configuración ya verificada sigue siendo válida mientras se actualiza el saldo del mismo cliente.
			if (puntos.filtra_por_medio_de_pago !== true) {
				return 'El programa ya no acumula por medio de pago. Quitá los importes cargados para seguir.'
			}
			return null
		},
		puede_registrar_cobro_al_vender: (state, getters) => !getters.motivo_cobro_al_vender_inhabilitado,
		cobro_al_vender_armado: (state, getters, rootState) => {
			if (!getters.puede_registrar_cobro_al_vender) {
				const error = getters.hay_datos_de_cobro_al_vender ? getters.motivo_cobro_al_vender_inhabilitado : null
				return { filas: [], error }
			}
			return armar_cobro_al_vender({
				renglones: state.cobro_al_vender,
				total: state.total,
				hay_cajas: Boolean(rootState.caja && rootState.caja.models && rootState.caja.models.length),
			})
		},

		/**
		 * Un cobro QR vinculado o en curso debe completarse o desvincularse antes de cambiar el medio.
		 */
		cobro_qr_en_curso_o_vinculado: state => {
			return Boolean(state.mercado_pago_qr_cobro_en_curso || state.mercado_pago_qr_cobro_id)
		},
		/*
			Si los descuentos de venta van EFECTIVAMENTE adentro del precio de los renglones (el flag,
			mas descuentos elegidos con factor positivo, o un comprobante legado de descuentos, cuyos
			precios ya traen el descuento). Es la misma cuenta que el computed global
			`descuentos_en_precios_efectivos` de mixins/generals.js
			(los dos llaman a utils/descuentos_en_precios.js): el store no ve los computeds de los
			componentes, y los payloads de la venta tienen que mandar este valor y no el flag crudo.
		*/
		descuentos_en_precios_efectivos: (state, getters, rootState) => {
			return descuentos_en_precios_efectivos(state, rootState.discount.models, getters.ajustes_directos_por_precio_personalizado)
		},
		/**
		 * Conserva el flag del comprobante y declara los recargos llevados al precio por preferencia.
		 */
		recargos_en_precios_efectivos: (state, getters) => {
			return getters.ajustes_directos_por_precio_personalizado && state.surchages_id.length
				? 1
				: state.aplicar_recargos_directo_a_items
		},
		/**
		 * Aplica el criterio de los ajustes directos al preparar el comprobante para guardar.
		 */
		ajustes_directos_por_precio_personalizado: (state, getters, rootState) => {
			return ajustes_directos_por_precio_personalizado(state, business_owner(rootState))
		},
	},
	mutations: {
		/*
			Marca la venta en curso como ya inicializada (ver el comentario de la propiedad
			en el state). La prenden ademas, por su cuenta, las mutaciones que significan que
			esta venta ya tiene contenido o configuracion decidida, y la apaga limpiar_vender().
		*/
		set_venta_en_curso_inicializada(state, value) {
			state.venta_en_curso_inicializada = !!value
		},
		/**
		 * Activa o desactiva el registro de auditoría (p. ej. durante hidratación al editar).
		 */
		set_sale_log_paused(state, value) {
			state.sale_log_paused = !!value
		},
		/**
		 * Reinicia el log de la venta actual, por ejemplo al entrar en Vender.
		 */
		init_sale_log(state) {
			state.sale_log = []
			state.last_sale_log_dedupe_key = null
			state.last_sale_log_dedupe_ms = 0
		},
		/**
		 * Limpia completamente el log de auditoría de la venta en curso.
		 */
		clear_sale_log(state) {
			state.sale_log = []
			state.last_sale_log_dedupe_key = null
			state.last_sale_log_dedupe_ms = 0
			state.sale_log_paused = false
		},
		/**
		 * Agrega manualmente una entrada de log detallada.
		 */
		append_sale_log(state, value) {
			append_sale_log_entry(state, value)
		},
		set_sale_status_id(state, value) {
			state.sale_status_id = value
		},
		addPendingAttachment(state, attachment) {
			state.pending_attachments.push(attachment)
		},
		removePendingAttachment(state, temp_id) {
			const index = state.pending_attachments.findIndex(a => a.temp_id === temp_id)
			if (index !== -1) {
				state.pending_attachments.splice(index, 1)
			}
		},
		clearPendingAttachments(state) {
			state.pending_attachments = []
		},
		setSaleAttachments(state, attachments) {
			state.sale_attachments = attachments
		},
		addSaleAttachment(state, attachment) {
			state.sale_attachments.push(attachment)
		},
		removeSaleAttachment(state, id) {
			state.sale_attachments = state.sale_attachments.filter(a => a.id !== id)
		},
		// Mutation para controlar si la venta descuenta stock
		set_discount_stock(state, value) {
			state.discount_stock = value
		},
		/*
			Mutation de "Entregar por remitos" (extension `remitos_entregas`). Se normaliza a 0/1.
			El apagado/prendido de `discount_stock` lo hace el interruptor (DiscountStock.vue), que es
			quien sabe que una venta por remitos nunca descuenta stock al venderse.
		*/
		set_uses_delivery_notes(state, value) {
			state.uses_delivery_notes = value ? 1 : 0
		},
		// Mutation para controlar si los precios incluyen IVA
		set_iva_aplicado(state, value) {
			state.iva_aplicado = value
		},
		// Mutation para sumar el IVA a los artículos sin IVA aplicado (0/1)
		set_iva_en_articulos_sin_iva(state, value) {
			state.iva_en_articulos_sin_iva = value
		},
		// Mutation para controlar si se envía correo al cliente
		set_send_mail(state, value) {
			state.send_mail = value
		},
		/**
		 * Días opcionales para alerta de cobro de esta venta; null deja el umbral global del negocio.
		 */
		set_dias_alerta_venta_no_cobrada_personalizado(state, value) {
			if (value === '' || value === undefined) {
				state.dias_alerta_venta_no_cobrada_personalizado = null
			} else if (value === null) {
				state.dias_alerta_venta_no_cobrada_personalizado = null
			} else {
				const parsed = parseInt(value, 10)
				state.dias_alerta_venta_no_cobrada_personalizado = isNaN(parsed) ? null : Math.max(0, parsed)
			}
		},
		set_total_description(state, value) {
			state.total_description = value
		},
		set_aplicar_recargos_directo_a_items(state, value) {
			const previous_value = state.aplicar_recargos_directo_a_items
			state.aplicar_recargos_directo_a_items = value 
			append_sale_log_entry(state, {
				event_key: 'apply_surchages_direct_to_items_changed',
				source_component: 'vender/set_aplicar_recargos_directo_a_items',
				before: { aplicar_recargos_directo_a_items: previous_value },
				after: { aplicar_recargos_directo_a_items: value },
				diff: { changed: previous_value !== value },
			})
		},
		set_recargos_en_precios_sin_registro(state, value) {
			state.recargos_en_precios_sin_registro = Boolean(value)
		},
		set_descuentos_en_precios_sin_registro(state, value) {
			state.descuentos_en_precios_sin_registro = Boolean(value)
		},
		set_aplicar_descuentos_directo_a_items(state, value) {
			const previous_value = state.aplicar_descuentos_directo_a_items
			state.aplicar_descuentos_directo_a_items = value
			append_sale_log_entry(state, {
				event_key: 'apply_discounts_direct_to_items_changed',
				source_component: 'vender/set_aplicar_descuentos_directo_a_items',
				before: { aplicar_descuentos_directo_a_items: previous_value },
				after: { aplicar_descuentos_directo_a_items: value },
				diff: { changed: previous_value !== value },
			})
		},
		set_fecha_entrega(state, value) {
			state.fecha_entrega = value
			console.log('se seteo fecha_entrega con:')
			console.log(state.fecha_entrega)
		},
		/*
			Fecha de la venta (mision fecha-creacion-editable, 22/9/2026). El valor que llega es
			siempre 'YYYY-MM-DD': lo manda el <input type="date"> de FechaVenta.vue, o la precarga
			de una venta que se esta actualizando, que ya le saco la parte horaria del ISO.
		*/
		set_created_at(state, value) {
			state.created_at = value
			state.fecha_automatica = false
		},
		iniciar_fecha_automatica(state) {
			state.fecha_automatica = true
			state.created_at = moment().format('YYYY-MM-DD')
		},
		refrescar_fecha_automatica(state) {
			refrescar_fecha_automatica(state)
		},
		set_payment_method_discount_percentage(state, value) {
			state.discount_percentage = value
		},
		set_payment_method_discount_amount(state, value) {
			state.discount_amount = value
		},

		set_modal_payment_methods(state, value){
			state.modal_payment_methods = value
		},
		/* Ver el comentario de `budget_cobro_pendiente` en el state. */
		set_budget_cobro_pendiente(state, value) {
			state.budget_cobro_pendiente = !!value
		},
		actualizar_cobro_al_vender(state, { id, campo, valor, owner_id }) {
			const renglon = state.cobro_al_vender.find(fila => fila.id === id)
			if (!renglon) return
			renglon[campo] = valor
			if (state.cobro_al_vender.some(tiene_datos_de_cobro)) {
				state.cobro_al_vender_cliente_id = state.cobro_al_vender_cliente_id || state.client?.id
				state.cobro_al_vender_owner_id = state.cobro_al_vender_owner_id || owner_id
			} else {
				state.cobro_al_vender_cliente_id = null
				state.cobro_al_vender_owner_id = null
			}
		},
		agregar_cobro_al_vender(state) {
			const ultima_fila = state.cobro_al_vender[state.cobro_al_vender.length - 1]
			state.cobro_al_vender.push(renglon_cobro_al_vender_vacio(ultima_fila.id + 1))
		},
		quitar_cobro_al_vender(state, id) {
			state.cobro_al_vender = state.cobro_al_vender.filter(fila => fila.id !== id)
			if (!state.cobro_al_vender.length) {
				limpiar_cobros_al_vender(state)
			} else if (!state.cobro_al_vender.some(tiene_datos_de_cobro)) {
				state.cobro_al_vender_cliente_id = null
				state.cobro_al_vender_owner_id = null
			}
		},
		reset_cobro_al_vender(state) {
			limpiar_cobros_al_vender(state)
		},
		setSelectedPaymentMethods(state, value){
			const previous_payment_methods = get_safe_clone(state.selected_payment_methods)
			state.selected_payment_methods = value
			append_sale_log_entry(state, {
				event_key: 'selected_payment_methods_changed',
				source_component: 'vender/setSelectedPaymentMethods',
				before: previous_payment_methods,
				after: value,
				diff: {
					before_count: previous_payment_methods ? previous_payment_methods.length : 0,
					after_count: value ? value.length : 0,
				},
			})
		},
		setGuardarComoPresupuesto(state, value) {
			state.guardar_como_presupuesto = value 
		},
		setBudget(state, value) {
			state.budget = value 
		},
		setSellerId(state, value) {
			state.seller_id = value 
		},
		setItems(state, value) {
			// console.log('vender/setItems')
			state.items = value
			// console.log(state.items)
			/* Esta venta ya tiene contenido: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
		},
		addItem(state, value) {
			state.items.unshift(value)
			/* Esta venta ya tiene contenido: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
		},
		replceItem(state, value) {
			// Guardamos estado anterior para registrar cambios de item editado.
			let previous_item = null
			let index = state.items.findIndex(item => {
				return es_la_misma_linea(item, value)
			})
			if (index != -1) {
				previous_item = get_safe_clone(state.items[index])
				console.log('quitando item')
				state.items.splice(index, 1, value)
				append_sale_log_entry(state, {
					event_key: 'item_updated',
					source_component: 'vender/replceItem',
					before: previous_item,
					after: value,
					diff: {
						item_id: value.id,
						is_article: !!value.is_article,
						is_combo: !!value.is_combo,
					},
				})
			} 
		},
		setItem(state, value) { 
			// Estado previo para detectar selección/limpieza del item activo en cabecera.
			const previous_item = get_safe_clone(state.item)
			if (!value) {
				state.item = {
					bar_code: '',
					name: '',
					amount: '',
				}
			} else {
				state.item = value
				append_sale_log_entry(state, {
					event_key: 'item_selected',
					source_component: 'vender/setItem',
					before: previous_item,
					after: state.item,
					diff: {
						has_selected_item: !!value,
					},
				})
			}
			
			// console.log('setItem:')
			// console.log(value)
		},
		addCombo(state, value) {
			state.items.unshift(value)
			/* Esta venta ya tiene contenido: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
		},
		setNewArticle(state, value) {
			state.new_article = value
		},
		/**
		 * Agrega un renglon al remito.
		 *
		 * Mision soporte-t205-m68 (ronda 2): si el vendedor ya aplico «Recalcular precios» en esta edicion
		 * (bandera previus_sales.list_changed_in_bulk prendida) y el renglon es un combo, se lo marca con
		 * `added_after_list_change: true`. Es el flujo que indica la vista previa para un combo (sacarlo,
		 * aplicar la lista y volver a agregarlo): Vender ya lo precia con la lista vigente, y la marca viaja
		 * en el PUT para que la API no lo bloquee. Sin la bandera (edicion habitual, venta nueva) y para
		 * cualquier renglon que no sea combo no se agrega nada.
		 *
		 * @param {Object} state Estado del modulo vender (trae el submodulo previus_sales).
		 * @param {Object} item Renglon a agregar.
		 */
		addItem(state, item) {
			console.log('addItem:')
			console.log(item)
			if (item && item.is_combo && state.previus_sales && state.previus_sales.list_changed_in_bulk) {
				item = { ...item, added_after_list_change: true }
			}
			state.items.unshift(item)
			/* Esta venta ya tiene contenido: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
			append_sale_log_entry(state, {
				event_key: 'item_added',
				source_component: 'vender/addItem',
				before: null,
				after: item,
				diff: {
					items_count_after: state.items.length,
				},
			})
		},
		setArticleForSale(state, value) {
			state.article_for_sale = value
		},
		setVendiendo(state, value) {
			state.vendiendo = value
		},
		set_descuento(state, value) {
			state.descuento = value
		},
		set_forzar_total_monto(state, value) {
			state.forzar_total_monto = value
		},
		set_puntos_canjeados(state, value) {
			state.puntos_canjeados = value
		},
		set_descuento_puntos(state, value) {
			state.descuento_puntos = value
		},
		setDiscountsId(state, value) {
			const previous_discounts = get_safe_clone(state.discounts_id)
			state.discounts_id = value
			append_sale_log_entry(state, {
				event_key: 'discounts_changed',
				source_component: 'vender/setDiscountsId',
				before: previous_discounts,
				after: value,
				diff: {
					before_count: previous_discounts ? previous_discounts.length : 0,
					after_count: value ? value.length : 0,
				},
			})
		},
		addDiscountId(state, value) {
			state.discounts_id.push(value)
		},
		setSurchagesId(state, value) {
			const previous_surchages = get_safe_clone(state.surchages_id)
			state.surchages_id = value
			append_sale_log_entry(state, {
				event_key: 'surchages_changed',
				source_component: 'vender/setSurchagesId',
				before: previous_surchages,
				after: value,
				diff: {
					before_count: previous_surchages ? previous_surchages.length : 0,
					after_count: value ? value.length : 0,
				},
			})
		},
		addSurchageId(state, value) {
			state.surchages_id.push(value)
		},
		set_ajustes_auto_del_cliente(state, value) {
			state.ajustes_auto_del_cliente = value || { discounts_id: [], surchages_id: [] }
		},
		set_ajustes_pendientes_del_cliente(state, value) {
			state.ajustes_pendientes_del_cliente = value || null
		},
		setToCheck(state, value) {
			state.to_check = value
		},
		setChecked(state, value) {
			state.checked = value
		},
		setConfirmed(state, value) {
			state.confirmed = value
		},
		setPriceType(state, value) {
			const previous_price_type = get_safe_clone(state.price_type)
			state.price_type = value
			/* Configuracion decidida para esta venta: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
			append_sale_log_entry(state, {
				event_key: 'price_list_changed',
				source_component: 'vender/setPriceType',
				before: previous_price_type,
				after: value,
				diff: {
					before_id: previous_price_type ? previous_price_type.id : null,
					after_id: value ? value.id : null,
				},
			})
		},
		setSaveCurrentAcount(state, value) {
			state.save_current_acount = value
		},
		set_omitir_en_cuenta_corriente(state, value) {
			state.omitir_en_cuenta_corriente = value
			/*
				Sin condicion de valor a proposito: destildarlo (0) es una decision del
				operador tanto como tildarlo, y es justamente la que se perdia al volver
				al modulo cuando el dueno tiene siempre_omitir_en_cuenta_corriente.
			*/
			state.venta_en_curso_inicializada = true
		},
		setMakeCurrentAcountPago(state, value) {
			state.make_current_acount_pago = value
		},
		setSaveNotaCredito(state, value) {
			state.save_nota_credito = value
		},
		setNotaCreditoDescription(state, value) {
			state.nota_credito_description = value
		},
		setSaveAfipTicket(state, value) {
			state.save_afip_ticket = value
		},
		setDiscountsInServices(state, value) {
			state.discounts_in_services = value
		},
		setSurchagesInServices(state, value) {
			state.surchages_in_services = value
		},
		setCurrentAcountPaymentMethodId(state, value) {
			const previous_payment_method_id = state.current_acount_payment_method_id
			state.current_acount_payment_method_id = value
			/* Configuracion decidida para esta venta: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
			append_sale_log_entry(state, {
				event_key: 'payment_method_changed',
				source_component: 'vender/setCurrentAcountPaymentMethodId',
				before: { current_acount_payment_method_id: previous_payment_method_id },
				after: { current_acount_payment_method_id: value },
				diff: {
					before_id: previous_payment_method_id,
					after_id: value,
				},
			})
		},
		setAfipInformationId(state, value) {
			state.afip_information_id = value
		},
		// Origen de la elección del punto de venta ('', 'auto' o 'manual').
		set_afip_information_origen(state, value) {
			state.afip_information_origen = value
		},
		// Medio de pago único elegido o confirmado por el cajero (0 lo borra).
		set_medio_de_pago_expreso_id(state, value) {
			state.medio_de_pago_expreso_id = Number(value) || 0
		},
		// Firma del reparto confirmado con «Listo» en el modal ('' lo borra).
		set_reparto_confirmado_firma(state, value) {
			state.reparto_confirmado_firma = value || ''
		},
		setEmployeeId(state, value) {
			state.employee_id = value
		},
		setAddressId(state, value) {
			state.address_id = value
		},
		setReturnedItems(state, value) {
			state.returned_items = value
		},
		addReturnedItem(state, value) {
			let index = state.returned_items.findIndex(item => {
				return item.id == value.id 
			})
			if (index == -1) {
				state.returned_items.push(value)
			} else {
				state.returned_items.splice(index, 1, value)
			}
		},
		setSaleTypeId(state, value) {
			state.sale_type_id = value
		},
		setObservations(state, value) {
			state.observations = value
		},
		setObservationsOcultas(state, value) {
			state.observations_ocultas = value
		},
		set_numero_orden_de_compra(state, value) {
			state.numero_orden_de_compra = value
		},
		setClient(state, value) {
			const previous_client = get_safe_clone(state.client)
			state.client = value

			/*
				El canje de puntos es del cliente que estaba elegido: al cambiarlo, o al sacarlo,
				se cae solo.

				POR QUE VA ACA Y NO EN EL PANEL DE CANJE: setClient es el unico embudo por el que
				pasan TODOS los caminos. stage-1/SelectClient.vue lo commitea en tres lugares
				distintos (las dos ramas de elegir un cliente y el clearSelected del boton de
				quitar) y mixins/vender/limpiar_vender.js en un cuarto. Un canje que le sobrevive
				al cambio de cliente manda un descuento_puntos que el servidor no puede
				reconstruir con el saldo del cliente nuevo, y la venta entera rebota con 422 en
				el mostrador.

				Lo que NO se puede hacer desde aca es pedir el saldo del cliente nuevo: una
				mutation de Vuex recibe (state, value) y no tiene dispatch. De eso se encarga el
				watcher de components/vender/components/stage-3/Puntos.vue, que mira este mismo
				state.client y por lo tanto ve los cuatro caminos igual de bien.

				Ojo: el total de la venta queda con el canje viejo restado hasta que alguien
				llame a setTotal(). limpiar_vender() ya lo hace; en los caminos de SelectClient
				lo dispara el watcher `canje_aplicado` de stage-3/Puntos.vue, que existe
				justamente para cubrir este borrado hecho desde afuera del componente.
			*/
			state.puntos_canjeados = null
			state.descuento_puntos = null

			/*
				Sin condicion de valor: quitar el cliente (null) tambien es una decision del
				operador sobre esta venta.
			*/
			state.venta_en_curso_inicializada = true
			append_sale_log_entry(state, {
				event_key: 'client_changed',
				source_component: 'vender/setClient',
				before: previous_client,
				after: value,
				diff: {
					before_id: previous_client ? previous_client.id : null,
					after_id: value ? value.id : null,
				},
			})
		},
		set_limite_credito_excedido(state, value) {
			state.limite_credito_excedido = value
		},
		/**
		 * Id del cobro por QR de Mercado Pago ya pagado que se guarda con esta venta (null = sin cobro QR).
		 *
		 * @param {Object} state
		 * @param {Number|null} value
		 */
		setMercadoPagoQrCobroId(state, value) {
			state.mercado_pago_qr_cobro_id = value ? value : null
		},
		/**
		 * Configuración del cobro con QR que respondió GET /api/mercado-pago/qr (null si no está disponible).
		 *
		 * @param {Object} state
		 * @param {Object|null} value `{conectado, current_acount_payment_method_id, qrs}`
		 */
		set_mercado_pago_qr_config(state, value) {
			state.mercado_pago_qr_config = value
		},
		/**
		 * Cobro por QR que muestra el modal "Esperando el pago" (null = ninguno).
		 *
		 * @param {Object} state
		 * @param {Object|null} value Cobro con la forma del contrato de la API.
		 */
		set_mercado_pago_qr_cobro_en_curso(state, value) {
			state.mercado_pago_qr_cobro_en_curso = value
		},
		/**
		 * Foto del cobro de la venta antes de poner el método del QR (null = no hay foto).
		 *
		 * @param {Object} state
		 * @param {Object|null} value Ver mixins/vender/cobro_qr.js::qr_sacar_foto_del_pago().
		 */
		set_mercado_pago_qr_foto_del_pago(state, value) {
			state.mercado_pago_qr_foto_del_pago = value
		},
		/**
		 * Cobros por QR pagados que no quedaron en ninguna venta.
		 *
		 * @param {Object} state
		 * @param {Array} value Cobros con la forma del contrato de la API.
		 */
		set_mercado_pago_qr_pagados_sin_venta(state, value) {
			state.mercado_pago_qr_pagados_sin_venta = Array.isArray(value) ? value : []
		},
		/**
		 * Alto de la barra fija de acciones de Vender (0 cuando no está en pantalla).
		 *
		 * @param {Object} state
		 * @param {number} value alto en px
		 */
		set_actions_bar_height_px(state, value) {
			state.actions_bar_height_px = value
		},
		setSale(state, value) {
			state.sale = value
		},
		set_ultima_venta_sesion(state, value) {
			state.ultima_venta_sesion = value
		},
		setSubTotal(state, sub_total = null) {
			const previous_sub_total = state.sub_total
			state.sub_total = sub_total
			// if (previous_sub_total !== sub_total) {
			// 	append_sale_log_entry(state, {
			// 		event_key: 'sale_sub_total_changed',
			// 		source_component: 'vender/setSubTotal',
			// 		before: { sub_total: previous_sub_total },
			// 		after: { sub_total: sub_total },
			// 		diff: { changed: true },
			// 	})
			// }
		},
		setTotal(state, total = null) {
			const previous_total = state.total
			state.total = total
			if (previous_total !== total) {
				append_sale_log_entry(state, {
					event_key: 'sale_total_changed',
					source_component: 'vender/setTotal',
					before: { total: previous_total },
					after: { total: total },
					diff: { changed: true },
				})
			}
		},
		set_caja_id(state, value) {
			const previous_caja_id = state.caja_id
			state.caja_id = value
			/* Configuracion decidida para esta venta: no le corresponden mas los defaults */
			state.venta_en_curso_inicializada = true
			append_sale_log_entry(state, {
				event_key: 'caja_changed',
				source_component: 'vender/set_caja_id',
				before: { caja_id: previous_caja_id },
				after: { caja_id: value },
				diff: {
					before_id: previous_caja_id,
					after_id: value,
				},
			})
		},
		set_moneda_id(state, value) {
			state.moneda_id = value 
		},
		set_cotizacion_por_articulo_disponible(state, value) { state.cotizacion_por_articulo_disponible = value },
		set_valor_dolar(state, value) {
			state.valor_dolar = value 
		},
		set_cuota_id(state, value) {
			state.cuota_id = value 
		},
		set_monto_credito(state, value) {
			state.monto_credito = value 
		},
		set_cantidad_cuotas(state, value) {
			state.cantidad_cuotas = value 
		},
		set_cuota_descuento(state, value) {
			state.cuota_descuento = value 
		},
		set_cuota_recargo(state, value) {
			state.cuota_recargo = value 
		},
		set_cuota_monto_descuento(state, value) {
			state.cuota_monto_descuento = value 
		},
		set_cuota_monto_recargo(state, value) {
			state.cuota_monto_recargo = value 
		},
		set_monto_credito_real(state, value) {
			state.monto_credito_real = value 
		},
		set_afip_tipo_comprobante_id(state, value) {
			state.afip_tipo_comprobante_id = value 
		},
		set_incoterms(state, value) {
			state.incoterms = value 
		},
		set_forma_de_pago(state, value) {
			state.forma_de_pago = value 
		},
		set_permiso_existente(state, value) {
			state.permiso_existente = value 
		},
		removeItem(state, item) {
			// Estado previo para registrar la eliminación del item.
			const previous_items = get_safe_clone(state.items)
			let index = state.items.findIndex(i => {
				return es_la_misma_linea(i, item)
			})
			/*
				Sin esta guarda un item que no esta en la lista borraba EL ULTIMO renglon:
				findIndex devuelve -1 y splice(-1, 1) cuenta desde el final. Antes era casi
				inalcanzable porque el matcheo por id encontraba cualquier cosa; ahora que el
				criterio es estricto, no encontrar nada es un desenlace posible.
			*/
			if (index == -1) {
				return
			}
			state.items.splice(index, 1)
			append_sale_log_entry(state, {
				event_key: 'item_removed',
				source_component: 'vender/removeItem',
				item: item,
				before: previous_items,
				after: state.items,
				diff: {
					removed_item_id: item.id,
					items_count_after: state.items.length,
				},
			})
		},
		updateItem(state, item) {
			let index = state.items.findIndex(art => {
				return es_la_misma_linea(art, item)
			})
			/* Misma guarda que en removeItem: splice(-1, 1, item) pisaba el ultimo renglon */
			if (index == -1) {
				return
			}
			const previous_item = get_safe_clone(state.items[index])
			state.items.splice(index, 1, item)
			append_sale_log_entry(state, {
				event_key: 'item_updated',
				source_component: 'vender/updateItem',
				before: previous_item,
				after: item,
				diff: {
					item_id: item.id,
				},
			})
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
		setAfipResult(state, value) {
			state.afip_results = value 
		},

		/**
		 * Reemplaza el mapa de atajos activos del módulo Vender.
		 *
		 * @param {Object} state
		 * @param {Object|null|undefined} shortcuts
		 */
		set_keyboard_shortcuts(state, shortcuts) {
			state.keyboard_shortcuts = normalize_vender_keyboard_shortcuts(shortcuts)
		},

		/**
		 * Marca si los atajos ya se cargaron desde la API.
		 *
		 * @param {Object} state
		 * @param {boolean} value
		 */
		set_keyboard_shortcuts_loaded(state, value) {
			state.keyboard_shortcuts_loaded = !!value
		},

		/**
		 * Indica si hay un guardado de atajos en curso.
		 *
		 * @param {Object} state
		 * @param {boolean} value
		 */
		set_keyboard_shortcuts_saving(state, value) {
			state.keyboard_shortcuts_saving = !!value
		},

		/**
		 * Reemplaza las opciones del atajo Imprimir.
		 *
		 * @param {Object} state
		 * @param {Object|null|undefined} print_options
		 */
		set_keyboard_print_options(state, print_options) {
			state.keyboard_print_options = normalize_vender_print_options(print_options)
		},

		/**
		 * Reemplaza la preferencia de columnas de la tabla de items (sistema props-to-show).
		 *
		 * @param {Object} state
		 * @param {Array} value
		 */
		set_props_to_show(state, value) {
			state.props_to_show = value
		},
	},
	actions: {
		/**
		 * Carga los atajos de teclado del usuario autenticado desde la API.
		 *
		 * @param {Object} context
		 * @returns {Promise}
		 */
		load_keyboard_shortcuts({ commit }) {
			return axios.get('/api/vender-keyboard-shortcut')
				.then(function (res) {
					const model = res.data ? res.data.model : null
					const shortcuts = model ? model.shortcuts : null
					const print_options = model ? model.print_options : null

					commit('set_keyboard_shortcuts', shortcuts)
					commit('set_keyboard_print_options', print_options)
					commit('set_keyboard_shortcuts_loaded', true)
				})
				.catch(function (err) {
					commit('set_keyboard_shortcuts_loaded', true)
					console.log(err)
				})
		},

		/**
		 * Persiste atajos de teclado y opciones de impresión del usuario.
		 *
		 * @param {Object} context
		 * @param {Object} payload
		 * @param {Object<string, string>} payload.shortcuts
		 * @param {Object} payload.print_options
		 * @returns {Promise}
		 */
		save_keyboard_shortcuts({ commit }, payload) {
			const shortcuts = normalize_vender_keyboard_shortcuts(payload.shortcuts)
			const print_options = normalize_vender_print_options(payload.print_options)

			if (vender_keyboard_shortcuts_have_duplicates(shortcuts)) {
				return Promise.reject(new Error('duplicate_keys'))
			}

			commit('set_keyboard_shortcuts_saving', true)

			return axios.put('/api/vender-keyboard-shortcut', {
				shortcuts: shortcuts,
				print_options: print_options,
			})
				.then(function (res) {
					const model = res.data ? res.data.model : null
					const saved_shortcuts = model ? model.shortcuts : shortcuts
					const saved_print_options = model ? model.print_options : print_options

					commit('set_keyboard_shortcuts', saved_shortcuts)
					commit('set_keyboard_print_options', saved_print_options)
					commit('set_keyboard_shortcuts_saving', false)
					return {
						shortcuts: saved_shortcuts,
						print_options: saved_print_options,
					}
				})
				.catch(function (err) {
					commit('set_keyboard_shortcuts_saving', false)
					throw err
				})
		},

		vender({ commit, state, getters }, info) {
			let fecha_del_intento = info && info.fecha_del_intento
			if (!fecha_del_intento) commit('refrescar_fecha_automatica')
			let fecha = fecha_del_intento ? fecha_del_intento.created_at_elegido : state.created_at
			let problema_fecha = problema_de_fecha_de_venta(fecha)
			if (problema_fecha) {
				return Promise.reject({ response: { status: 422, data: { message: problema_fecha } } })
			}
			const armado_cobro = getters.cobro_al_vender_armado
			if (armado_cobro?.error) {
				return Promise.reject({ response: { status: 422, data: { message: armado_cobro.error } } })
			}
			// Log previo al envío para auditar el estado final con el que se intenta guardar.
			commit('append_sale_log', {
				event_key: 'sale_submit_attempt',
				source_component: 'vender/action_vender',
				before: null,
				after: {
					items_count: state.items.length,
					client_id: state.client ? state.client.id : null,
					total: state.total,
				},
				diff: null,
			})
			commit('setVendiendo', true)
			const cobro_al_vender = info.cobro_al_vender || armado_cobro?.filas || []
			return axios.post('/api/sale', {
				save_afip_ticket: state.save_afip_ticket,
				items: state.items,
				client_id: state.client ? state.client.id : null ,
				discounts: info.discounts,
				surchages: info.surchages,
				save_current_acount: state.save_current_acount,
				make_current_acount_pago: state.make_current_acount_pago,
				sale_type_id: state.sale_type_id,
				discounts_in_services: state.discounts_in_services,
				surchages_in_services: state.surchages_in_services,
				current_acount_payment_method_id: state.current_acount_payment_method_id,
				afip_information_id: state.afip_information_id,
				employee_id: state.employee_id,
				address_id: state.address_id,
				to_check: state.to_check,
				checked: state.checked,
				confirmed: state.confirmed,
				observations: state.observations,
				omitir_en_cuenta_corriente: state.omitir_en_cuenta_corriente,
				numero_orden_de_compra: state.numero_orden_de_compra,
				selected_payment_methods: state.selected_payment_methods,
				...(cobro_al_vender.length ? { cobro_al_vender } : {}),
				discount_percentage: state.discount_percentage,
				discount_amount: state.discount_amount,
				sub_total: state.sub_total,
				price_type_id: state.price_type ? state.price_type.id : null,
				total: state.total,
				seller_id: state.seller_id,
				cuota_id: state.cuota_id,
				cantidad_cuotas: state.cantidad_cuotas,
				cuota_descuento: state.cuota_descuento,
				cuota_recargo: state.cuota_recargo,
				monto_credito_real: state.monto_credito_real,
				caja_id: state.caja_id,
				moneda_id: state.moneda_id,
				valor_dolar: state.valor_dolar,
				afip_tipo_comprobante_id: state.afip_tipo_comprobante_id,
				descuento: state.descuento,
				/*
					Total forzado por monto (extension forzar_total). `total` (mas arriba en este
					mismo payload) ya viaja CON el monto aplicado --lo aplica
					mixins/vender_set_total.js al final de setTotal()-- y `sub_total` viaja SIN el,
					que es justo lo que pidio Lucas: el subtotal muestra los 4.012 y el total los
					4.000.

					Viaja tambien en null cuando no hay forzado: es lo que le dice al servidor que
					esta venta no lleva ajuste, y sin el la columna quedaria con el valor de otra.
				*/
				forzar_total_monto: state.forzar_total_monto,
				/*
					Canje de puntos. `total` (mas arriba en este mismo payload) ya viaja neteado
					con descuento_puntos restado: lo aplica mixins/vender_set_total.js dentro de
					setTotal(). El servidor recompone el bruto sumandole descuento_puntos y con
					eso mide el tope; si se mandara el total sin netear, el tope se mediria mal.
				*/
				puntos_canjeados: state.puntos_canjeados,
				descuento_puntos: state.descuento_puntos,
				fecha_entrega: state.fecha_entrega,
				/*
					Fecha elegida para la venta, 'YYYY-MM-DD'. El back la resuelve con
					SaleHelper::resolver_created_at(): el dia elegido + la hora actual. Si no viaja
					--una SPA vieja-- el back cae a now(), que es el comportamiento de siempre.
				*/
				created_at: fecha,
				incoterms: state.incoterms,
				observations_ocultas: state.observations_ocultas,
				aplicar_recargos_directo_a_items: getters.recargos_en_precios_efectivos,
				/*
					🔴 Viaja el flag EFECTIVO y no state.aplicar_descuentos_directo_a_items a secas: con un
					descuento del 100% (o sin descuentos elegidos) el flag crudo sigue prendido pero los
					precios NO llevan el descuento adentro, y mandarlo en 1 le diria a la API que se
					saltee el descuento (SaleHelper::getTotalSale) -> el 100% no se cobraria. Siempre
					viaja, 0 incluido: es lo que le dice al servidor que esta venta no lo lleva.
				*/
				aplicar_descuentos_directo_a_items: getters.descuentos_en_precios_efectivos ? 1 : 0,
				sale_type_id: state.sale_type_id,
				sale_status_id: state.sale_status_id,
			// Indica si la venta debe descontar stock al crearse
			discount_stock: state.discount_stock,
			/*
				"Entregar por remitos": viaja SOLO prendido. Apagado queda `undefined` y axios no lo
				manda: el POST de un comercio sin la extension es byte a byte el de siempre.
			*/
			uses_delivery_notes: state.uses_delivery_notes ? 1 : undefined,
			// Indica si los precios enviados en la venta incluyen IVA
			iva_aplicado: state.iva_aplicado,
			// Indica si a los artículos sin IVA aplicado se les sumó el IVA (solo con iva_aplicado en 1)
			iva_en_articulos_sin_iva: state.iva_en_articulos_sin_iva,
			// Array de descripciones del cálculo del precio final, serializado como JSON
			price_description: JSON.stringify(state.total_description),
			// Indica si se debe enviar correo al cliente al crear la venta
			send_mail: state.send_mail,
			// Días opcionales para alerta de cobro (null = reglas globales en backend).
			dias_alerta_venta_no_cobrada_personalizado: state.dias_alerta_venta_no_cobrada_personalizado,
			// Array de auditoría completo de acciones realizadas durante la venta.
			log: state.sale_log,
			/*
				Identificador de este intento de guardado (misión ingreso-sin-internet,
				23/10/2026). Si este POST se queda sin respuesta, guardar_venta_online() guarda la
				venta en el equipo con el MISMO identificador, y SaleController::store() devuelve la
				que ya existe en vez de crear otra si este POST sí había llegado. Sin `venta_offline`
				en el cuerpo, la guarda anti doble clic de 5 segundos del backend sigue corriendo
				igual que siempre.
			*/
			offline_uuid: info && info.offline_uuid ? info.offline_uuid : undefined,
			/*
				Cobro con el QR de Mercado Pago ya pagado (misión cobro-qr-mercado-pago, 26/10/2026).
				Con un id, SaleController::store() exige que el cobro sea del comercio, esté pagado, no
				tenga venta y sea por este mismo total, y lo vincula a la venta; si no cumple, responde
				422 sin crear nada. En null, la venta se guarda como siempre. Va también en el payload
				offline (mixins/vender/guardar_venta/index.js).
			*/
			mercado_pago_qr_cobro_id: state.mercado_pago_qr_cobro_id,
		}, {
			/*
				El aviso global del interceptor de main.js se apaga para este POST: el catch de
				guardar_venta_online() ya muestra el mensaje del back (o abre el modal del limite
				de credito). Sin esto, un 422 --el de la lista de precios, por ejemplo-- salia
				tres veces: el generico, el del back y el del handler global.
			*/
			skip_global_error_event: true,
		})
			.then(res => {
				console.log('vendido')
				let sale = res.data.model
				console.log(sale)
				commit('setSale', sale)
				commit('set_ultima_venta_sesion', sale)
				commit('setVendiendo', false)
				// La parte cobrada al vender ya quedó registrada: el renglón no pasa a la venta siguiente.
				commit('reset_cobro_al_vender')
				commit('append_sale_log', {
					event_key: 'sale_submit_success',
					source_component: 'vender/action_vender',
					before: null,
					after: {
						sale_id: sale.id,
						sale_num: sale.num,
					},
					diff: null,
				})
				// commit('setItems', [])
				// commit('setDiscountsId', [])
				// commit('setSurchagesId', [])
				// // commit('setSaleTypeId', 1)
				// commit('setClient', null)
				// commit('setObservations', '')
				// commit('setTotal', 0)
				commit('sale/add', sale, {root: true})
			})
			.catch(err => {
				commit('setVendiendo', false)
				commit('append_sale_log', {
					event_key: 'sale_submit_error',
					source_component: 'vender/action_vender',
					before: null,
					after: {
						message: err && err.message ? err.message : 'unknown_error',
					},
					diff: null,
				})
				console.log(err)
				throw err
			})
		}
	},
	modules: {
		previus_sales,
		current_acount_payment_methods,
		current_acount_payment_methods_with_discounts,
	}
}
