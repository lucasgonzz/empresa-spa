// Ronda 3 de la misión soporte-t251-m83 (ticket #251): hallazgo H4 de .mision/REVISION-2.md.
//
//  H4  Presupuesto reabierto que se guardó con «Precios con IVA» apagado (budget.iva_aplicado 0): si el vendedor prende el
//      switch, el motor (getPriceVender, rama del personalizado) ajusta el personalizado desde el estado de partida del
//      presupuesto (x1,21). Si además la vista neta ofrece «Neto personalizado» y convierte 1000 -> 1210, el motor lo vuelve a
//      multiplicar (1.464,10). Regla: la edición neta sólo se ofrece si el ajuste de IVA que el motor le aplica al
//      personalizado de ese renglón es neutro; y la evidencia del presupuesto (pdf_iva_rate) sólo acredita la alícuota del
//      buffer si ese mismo ajuste es neutro al guardar.
//
// Harness: el de la ronda 2 (ArticlesTable REAL con el store real de Vender, sin inyectar propiedades que el componente no declara).
// Ejecutar con: node --test tests/precios-sin-iva-en-vender-ronda-3.test.cjs
// Ejecutar con: node --test tests/precios-sin-iva-en-vender-ronda-2.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const Vuex = require('vuex')
const moment = require('moment')
const numeral = require('numeral')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.use(Vuex)
Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.ignoredElements = [/^b-/]
Vue.config.warnHandler = function() {}

let errores_de_vue = []
Vue.config.errorHandler = function(error) { errores_de_vue.push(error) }


const runtime_config = { env: () => '' }
const axios = { defaults: {} }
const general = cargar('mixins/generals.js', { moment, '@/runtime_config': runtime_config }).default
const totals = cargar('mixins/vender_set_total.js').default
const payment_rules = cargar('mixins/vender/select_payment_methods.js').default
const model_functions = cargar('mixins/model_functions.js', {
	moment, '@/common-vue/mixins/dates': {}, '@/offline/db': {},
}).default
const dates = cargar('common-vue/mixins/dates.js', { moment, numeral }).default

const payment_module_mocks = { axios, '@/runtime_config': runtime_config }
const vendedor = cargar('store/vender/vender.js', {
	...payment_module_mocks,
	moment,
	'@/utils/fecha_automatica_de_venta': cargar('utils/fecha_automatica_de_venta.js', { moment }),
	'@/utils/guardia_cotizaciones_articulos': { instalar_guardia_cotizaciones() {} },
	'@/store/vender/previus_sales': {
		namespaced: true,
		state: () => ({ previus_sale: null }),
		getters: { editando_venta_previa: state => Boolean(state.previus_sale) },
	},
	'@/store/vender/current_acount_payment_methods': cargar('store/vender/current_acount_payment_methods.js', payment_module_mocks).default,
	'@/store/vender/current_acount_payment_methods_with_discounts': cargar('store/vender/current_acount_payment_methods_with_discounts.js', payment_module_mocks).default,
	'@/mixins/model_functions': model_functions,
}).default

const tabla = cargar('components/vender/components/remito/ArticlesTable.vue', {
	'@/mixins/vender/index': {},
	'@/mixins/vender/cotizacion_por_articulo': {},
	'@/mixins/vender/previus_sale/index': {},
	'@/mixins/vender/check_stock': {},
	'@/mixins/vender/varios_precios': { default: {}, tiene_varios_precios: cargar('mixins/vender/varios_precios.js').tiene_varios_precios },
	'@/components/vender/layout/foco': { enfocar_primera_entrada_de_articulos() {} },
}).default


const CONDICIONES = [
	{ id: 1, name: 'Responsable inscripto' },
	{ id: 2, name: 'Consumidor final' },
	{ id: 3, name: 'Monotributista' },
]
const FACTURA_A = 1
const FACTURA_B = 2

/** Cliente Responsable inscripto con la condición ya cargada (como la trae scopeWithAll). */
function cliente_ri() {
	return { id: 45, name: 'Cliente RI', iva_condition_id: 1, iva_condition: { id: 1, name: 'Responsable inscripto' } }
}

/** Cliente Consumidor final con la condición ya cargada. */
function cliente_cf() {
	return { id: 46, name: 'Consumidor', iva_condition_id: 2, iva_condition: { id: 2, name: 'Consumidor final' } }
}

/** Artículo gravado al 21 % con el precio de lista del ticket (1.747,95), como lo deja Vender en state.items. */
function articulo(cambios) {
	return Object.assign({
		id: 10, name: 'Martillo 21', is_article: true, aplicar_iva: 1, amount: 1,
		final_price: 1747.95, price_vender: 1747.95, article_variant_id: 0,
		iva_id: 2, iva: { id: 2, percentage: '21' },
	}, cambios || {})
}

/** Segundo artículo del ticket (695,10 al 21 %). */
function segundo_articulo() {
	return articulo({ id: 11, name: 'Tornillo 21', final_price: 695.10, price_vender: 695.10 })
}

/**
 * Arma el store real de Vender y la vista (la tabla de artículos con su template y sus métodos reales).
 *
 * @param {object} [opciones] opcion (users.vender_net_unit_prices), tipo, punto, presupuesto, client, items, sale,
 *        descuentos / recargos (porcentajes) y moneda.
 * @returns {object} vm, store, state, items y utilidades de celda.
 */
function montar(opciones) {
	const config = Object.assign({
		opcion: 1, tipo: FACTURA_A, punto: 3, presupuesto: false, client: cliente_ri(), items: [articulo()], sale: {},
	}, opciones || {})
	const owner = { vender_net_unit_prices: config.opcion, recargos_en_precios_personalizados: false, custom_price_payment_discount_article_id: null }
	const store = new Vuex.Store({
		state: {
			auth: { owner: owner, user: owner },
			address: { models: [] },
			current_acount_payment_method: { models: [] },
			current_acount_payment_method_discount: { models: [] },
			discount: { models: config.descuentos ? [{ id: 1, percentage: config.descuentos }] : [] },
			surchage: { models: config.recargos ? [{ id: 1, percentage: config.recargos }] : [] },
			iva: { models: [{ id: 2, percentage: '21' }, { id: 12, percentage: '10,5' }] },
			iva_condition: { models: CONDICIONES },
		},
		modules: {
			price_type: { namespaced: true, state: { models: [] }, getters: { solo_precio_final: () => false } },
			vender: {
				...vendedor,
				state: {
					...structuredClone(vendedor.state),
					items: config.items,
					client: config.client,
					afip_tipo_comprobante_id: config.tipo,
					afip_information_id: config.punto,
					guardar_como_presupuesto: config.presupuesto ? 1 : 0,
					discounts_id: config.descuentos ? [1] : [],
					aplicar_descuentos_directo_a_items: config.descuentos ? 1 : 0,
					surchages_id: config.recargos ? [1] : [],
					aplicar_recargos_directo_a_items: config.recargos ? 1 : 0,
					...config.sale,
				},
				modules: {
					...vendedor.modules,
					previus_sales: { ...vendedor.modules.previus_sales, state: () => ({ previus_sale: null }) },
				},
			},
		},
	})
	const state = store.state.vender

	// Lo que el componente real recibe de los mixins que acá se reemplazan por {} (vender, previus_sales, etc.).
	const datos_de_pantalla = {
		computed: {
			owner: () => owner,
			editando_venta_previa() { return this.$store.getters['vender/previus_sales/editando_venta_previa'] },
			client() { return this.$store.state.vender.client },
			previus_sale: () => null,
			muestra_listas: () => true,
			cotizaciones_por_articulo_habilitadas: () => false,
			current_acount_payment_method_id() { return this.$store.state.vender.current_acount_payment_method_id },
		},
		methods: {
			price: dates.methods.price,
			porcentaje_es: String,
			hasExtencion: () => false,
			can: () => true,
			getTotalItem: model_functions.methods.getTotalItem,
			aplicar_monto_descuento: payment_rules.methods.aplicar_monto_descuento,
			get_payment_method_discount: payment_rules.methods.get_payment_method_discount,
			aplicar_cuotas: payment_rules.methods.aplicar_cuotas,
			programar_deteccion_de_combos() {},
		},
	}

	// La vista: mixins reales de cálculo + opciones REALES de ArticlesTable (computed, methods y render del template).
	const vm = new Vue({
		store: store,
		mixins: [general, totals, datos_de_pantalla],
		computed: Object.assign({}, tabla.computed, {
			// Sólo se evalúa la celda de precio: las columnas configurables no son parte de esta prueba.
			fields: () => [],
			table_items: () => [],
			fields_signature: () => 'firma',
		}),
		methods: tabla.methods,
		components: tabla.components,
		render: tabla.render,
	})
	return { vm: vm, store: store, state: state, items: config.items, owner: owner }
}

/** Todos los vnodes de un árbol (arreglo de vnodes o un vnode), incluida la raíz. */
function vnodes(arbol, acumulado) {
	acumulado = acumulado || []
	;[].concat(arbol || []).forEach(vnode => {
		if (vnode && typeof vnode === 'object') {
			acumulado.push(vnode)
			vnodes(vnode.children || [], acumulado)
		}
	})
	return acumulado
}

/** Atributos de un vnode (data.attrs) o {}. */
function atributos(vnode) {
	return (vnode && vnode.data && vnode.data.attrs) || {}
}

/**
 * Renderiza la celda de precio del renglón `indice` con el template real y devuelve sus vnodes.
 *
 * @param {object} entorno Lo que devuelve montar().
 * @param {number} [indice=0] Posición del renglón en state.items.
 * @returns {Array} vnodes de la celda.
 */
function celda(entorno, indice) {
	const arbol = entorno.vm._render()
	const b_table = vnodes(arbol).find(vnode => vnode.tag === 'b-table')
	assert.ok(b_table, 'el template de ArticlesTable debe renderizar la tabla de renglones')
	return b_table.data.scopedSlots['cell(price_vender)']({ index: indice || 0 })
}

/** El <b-form-input> de precio del renglón (el de «Personalizado» o «Neto personalizado»). */
function input_de_precio(entorno, indice) {
	const input = vnodes(celda(entorno, indice)).find(vnode => {
		const attrs = atributos(vnode)
		return vnode.tag === 'b-form-input'
			&& (String(attrs['data-testid'] || '').indexOf('venta-item-precio-') === 0 || /personalizado/i.test(String(attrs.placeholder || '')))
	})
	assert.ok(input, 'la celda de precio debe tener el input de precio del renglón')
	return input
}

/**
 * Escribe en el input de precio como lo hace Bootstrap-Vue: primero el v-model (si lo hay) y después los
 * listeners de `input`.
 *
 * @param {object} entorno Lo que devuelve montar().
 * @param {string} texto Lo que escribe el vendedor.
 * @param {number} [indice=0] Posición del renglón.
 */
function tipear(entorno, texto, indice) {
	const input = input_de_precio(entorno, indice)
	if (input.data.model) input.data.model.callback(texto)
	;[].concat((input.data.on && input.data.on.input) || []).forEach(manejador => manejador(texto))
}

/** Lo que muestra hoy el input de precio (su valor), como string. */
function valor_del_input(entorno, indice) {
	const input = input_de_precio(entorno, indice)
	const valor = input.data.model ? input.data.model.value : atributos(input).value
	return valor === undefined || valor === null ? '' : String(valor)
}

/**
 * Props que la celda le pasa al componente DesgloseIvaRenglon (PLAN §2: item, desglose, alicuota), o null si la
 * celda no lo monta. Soporta el componente registrado directo o como componente asíncrono.
 */
function props_del_desglose(entorno, indice) {
	const nodo = vnodes(celda(entorno, indice)).find(vnode => {
		const etiqueta = String(vnode.tag || (vnode.componentOptions && vnode.componentOptions.tag) || (vnode.asyncMeta && vnode.asyncMeta.tag) || '')
		return /desglose-?iva-?renglon/i.test(etiqueta)
	})
	if (!nodo) return null
	if (nodo.componentOptions) return nodo.componentOptions.propsData || {}
	// Componente asíncrono (placeholder con asyncMeta) o elemento sin registrar: los props quedan en attrs.
	return atributos(nodo.asyncMeta ? { data: nodo.asyncMeta.data } : nodo)
}

/** El desglose que muestra la celda ({ neto, iva, final }) o null si no hay. */
function desglose_mostrado(entorno, indice) {
	const props = props_del_desglose(entorno, indice)
	assert.ok(props, 'con la vista neta aplicada la celda debe montar DesgloseIvaRenglon')
	return props.desglose
}

/** True si la vista neta aplica según el computed `vista_neta` del componente (objeto { aplica } o booleano). */
function vista_neta_activa(entorno) {
	const vista = entorno.vm.vista_neta
	assert.notEqual(vista, undefined, 'ArticlesTable debe tener el computed vista_neta')
	return !!(vista !== null && typeof vista === 'object' ? vista.aplica : vista)
}

/** Cierra un test: destruye la vista y verifica que Vue no atrapó errores. */
function cerrar(entorno) {
	entorno.vm.$destroy()
	const errores = errores_de_vue
	errores_de_vue = []
	assert.deepEqual(errores.map(error => String(error && error.message)), [], 'Vue no debe atrapar errores')
}

/** Placeholder del input de precio del renglón. */
function placeholder_del_input(entorno, indice) {
	return String(atributos(input_de_precio(entorno, indice)).placeholder || '')
}

/** data-testid de todos los vnodes de la celda de precio del renglón. */
function testids_de_la_celda(entorno, indice) {
	return vnodes(celda(entorno, indice)).map(vnode => String(atributos(vnode)['data-testid'] || '')).filter(Boolean)
}

// ---------------------------------------------------------------- H4: presupuesto reabierto

/** Presupuesto reabierto como lo deja BtnActualizarEnVender en el store: setBudget(budget) con sus flags guardados. */
function presupuesto_reabierto(iva_aplicado, iva_en_articulos_sin_iva) {
	return { id: 77, budget_status_id: 1, iva_aplicado: iva_aplicado, iva_en_articulos_sin_iva: iva_en_articulos_sin_iva || 0 }
}

/** Renglón reabierto: lo que trae el pivot del presupuesto (price guardado). */
function renglon_reabierto() {
	return articulo({ price_vender: 1000, final_price: 1000, pivot: { price: 1000, amount: 1 } })
}

test('H4 (a) presupuesto guardado con Precios con IVA apagado y el switch prendido ahora: no se ofrece neto y tipear 1000 no da 1.464,10', () => {
	const item = renglon_reabierto()
	const entorno = montar({
		presupuesto: true, punto: 0, tipo: 0, items: [item],
		sale: { budget: presupuesto_reabierto(0, 0), iva_aplicado: 1 },
	})
	entorno.vm.setTotal()
	assert.equal(vista_neta_activa(entorno), true, 'la vista (desglose) aplica: cliente RI en presupuesto con el switch prendido')
	assert.equal(placeholder_del_input(entorno), 'Personalizado', 'el motor ya ajusta el personalizado: no se ofrece neto')
	tipear(entorno, '1000')
	assert.notEqual(Number(item.price_vender), 1464.1, 'el IVA no se suma dos veces')
	assert.equal(Number(item.price_vender), 1210, 'comportamiento de hoy: el motor ajusta lo tipeado una sola vez')
	assert.equal(valor_del_input(entorno), '1000')
	const desglose = desglose_mostrado(entorno, 0)
	assert.deepEqual([desglose.neto, desglose.iva, desglose.final], [1000, 210, 1210], 'desglose derivado del precio calculado')
	cerrar(entorno)
})

test('H4 (b) presupuesto guardado con Precios con IVA prendido y el switch prendido: se ofrece neto y 1000 da 1210 exacto', () => {
	const item = renglon_reabierto()
	const entorno = montar({
		presupuesto: true, punto: 0, tipo: 0, items: [item],
		sale: { budget: presupuesto_reabierto(1, 0), iva_aplicado: 1 },
	})
	entorno.vm.setTotal()
	assert.equal(placeholder_del_input(entorno), 'Neto personalizado')
	tipear(entorno, '1000')
	assert.equal(Number(item.price_vender), 1210)
	assert.equal(entorno.state.total, 1210)
	assert.equal(valor_del_input(entorno), '1000')
	cerrar(entorno)
})

// ---------------------------------------------------------------- H4 (c): evidencia del presupuesto

const mixin_presupuestos = cargar('mixins/vender_presupuestos.js', {
	'@/mixins/vender': {},
	'@/mixins/vender/limpiar_vender': {},
}).default

/** Contexto del mixin de presupuestos (patrón de precios-sin-iva-en-vender-presupuesto.test.cjs) con el estado de Vender pedido. */
function contexto_de_presupuesto(estado) {
	const vender = Object.assign({
		client: cliente_ri(), guardar_como_presupuesto: 1, budget: null, afip_information_id: 0, afip_tipo_comprobante_id: 0,
		iva_aplicado: 1, iva_en_articulos_sin_iva: 0,
	}, estado || {})
	return Object.assign({}, mixin_presupuestos.methods, {
		iva_aplicado: vender.iva_aplicado,
		iva_en_articulos_sin_iva: vender.iva_en_articulos_sin_iva,
		es_monotributista_del_negocio: () => false,
		owner: { vender_net_unit_prices: 1 },
		client: vender.client,
		en_modo_presupuesto: true,
		editando_venta_previa: false,
		$store: {
			state: { iva: { models: [] }, iva_condition: { models: CONDICIONES }, vender: vender },
			getters: { 'vender/en_modo_presupuesto': true, 'vender/previus_sales/editando_venta_previa': false },
		},
	})
}

/** Renglón con el neto 1000 tipeado y convertido a 1210 (21 %). */
function convertido(cambios) {
	return articulo(Object.assign({
		price_vender: 1210, price_vender_personalizado: '1210',
		neto_personalizado_tipeado: { tipeado: '1000', final: '1210', porcentaje: 21 },
	}, cambios || {}))
}

test('H4 (c) control: neto tipeado en un presupuesto nuevo con el ajuste neutro acredita la alícuota del buffer', () => {
	assert.equal(contexto_de_presupuesto().tasa_incluida_en_precio_de_presupuesto(convertido()), 21)
})

test('H4 (c) neto tipeado y después se reabre/cambia a un presupuesto guardado sin IVA: el motor ajusta, no se acredita la alícuota del buffer', () => {
	const contexto = contexto_de_presupuesto({ budget: presupuesto_reabierto(0, 0) })
	assert.notEqual(contexto.tasa_incluida_en_precio_de_presupuesto(convertido()), 21)
})

test('H4 (c) neto tipeado en un artículo sin IVA y después se prende «Sumar IVA a los artículos sin IVA»: no se acredita la alícuota del buffer', () => {
	const contexto = contexto_de_presupuesto({ iva_en_articulos_sin_iva: 1 })
	assert.notEqual(contexto.tasa_incluida_en_precio_de_presupuesto(convertido({ aplicar_iva: 0 })), 21)
})

test('H4 (c) presupuesto guardado con IVA prendido (ajuste neutro): sigue acreditando la alícuota', () => {
	const contexto = contexto_de_presupuesto({ budget: presupuesto_reabierto(1, 0) })
	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(convertido()), 21)
})
