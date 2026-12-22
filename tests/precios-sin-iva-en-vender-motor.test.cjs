// Aceptación de la misión soporte-t251-m83 (ticket #251, Doblep Herrajes), lado SPA, parte MOTOR REAL DE VENDER:
// edición del precio unitario NETO en la celda de precio de ArticlesTable.vue, con los mixins y el store REALES
// (generals.js::getPriceVender, vender_set_total.js, model_functions.js, store/vender/vender.js) (PLAN §2 y §6).
//
// Qué cubre:
//  CA9   opción prendida + Factura A: sin tocar nada el precio es el de lista y el desglose es 1444,59 / 303,36 /
//        1747,95; escribir neto 1000 deja price_vender_personalizado '1210', price_vender 1210 y total 1210.
//  CA10  sin IVA duplicado: cantidad, lista de precios y alternar A->B->A no mueven el precio ni vuelven a sumar IVA.
//  CA11  descuento y recargo de venta aplicados directo a los items: el efectivo y el desglose los incluyen y el
//        input sigue mostrando lo tipeado.
//  CA12  venta en dólares: el desglose se muestra en la moneda de la venta.
//  CA13  opción apagada: Vender se comporta como hoy (el input tipea el precio final, sin buffer neto).
//  CA22  presupuesto: cambiar el cliente RI por Consumidor final deja el precio final intacto y apaga la vista neta.
//  CA5   (variante por id) la condición de IVA del cliente puede venir sólo como iva_condition_id.
//
// Cómo «tipea» el test: renderiza la celda `cell(price_vender)` del template REAL de ArticlesTable.vue, toma el
// <b-form-input> de precio y le ejecuta lo que ejecutaría Bootstrap-Vue (primero el v-model, si lo hay, y después los
// listeners de `input`), igual que tests/total-antes-de-guardar.test.cjs. Así se prueba el cableado real y no un nombre
// de método interno: lo único que se fija del componente es lo del PLAN §2 (computed `vista_neta` con { aplica } y el
// componente DesgloseIvaRenglon con props `item`, `desglose` y `alicuota`).
//
// Estado esperado ANTES de implementar: CA13 pasa (guardia de hoy); el resto falla porque el input todavía no tiene
// modo neto, la celda no monta DesgloseIvaRenglon y ArticlesTable no tiene el computed vista_neta.
//
// Ejecutar con: node --test tests/precios-sin-iva-en-vender-motor.test.cjs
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

// Errores que Vue atrapa dentro de render y watchers: cada test verifica que no hubo ninguno.
let errores_de_vue = []
Vue.config.errorHandler = function(error) { errores_de_vue.push(error) }

// ---------------------------------------------------------------- carga de lo real (mismo harness que vender-descuento-pago-en-personalizado)

const runtime_config = { env: () => '' }
const axios = { defaults: {} }
const general = cargar('mixins/generals.js', { moment, '@/runtime_config': runtime_config }).default
const totals = cargar('mixins/vender_set_total.js').default
const payment_rules = cargar('mixins/vender/select_payment_methods.js').default
const model_functions = cargar('mixins/model_functions.js', {
	moment, '@/common-vue/mixins/dates': {}, '@/offline/db': {},
}).default
// price() de la app (formato $1.234,56): el de common-vue/mixins/dates.js, el que gana en un componente normal.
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

// Componente REAL de la tabla de artículos; sólo se reemplazan los mixins que arrastran red o DOM. Lo que traían se
// provee desde el test (ver `datos_de_pantalla` más abajo) porque la prueba es del cálculo y de la celda, no de ellos.
const tabla = cargar('components/vender/components/remito/ArticlesTable.vue', {
	'@/mixins/vender/index': {},
	'@/mixins/vender/cotizacion_por_articulo': {},
	'@/mixins/vender/previus_sale/index': {},
	'@/mixins/vender/check_stock': {},
	'@/mixins/vender/varios_precios': { default: {}, tiene_varios_precios: cargar('mixins/vender/varios_precios.js').tiene_varios_precios },
	'@/components/vender/layout/foco': { enfocar_primera_entrada_de_articulos() {} },
}).default

// ---------------------------------------------------------------- fixtures

// Condiciones de IVA del catálogo (id -> nombre), como las trae el store iva_condition.
const CONDICIONES = [
	{ id: 1, name: 'Responsable inscripto' },
	{ id: 2, name: 'Consumidor final' },
	{ id: 3, name: 'Monotributista' },
]
// Ids de afip_tipo_comprobantes: Factura A y Factura B.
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
			iva_aplicado() { return this.$store.state.vender.iva_aplicado },
			iva_en_articulos_sin_iva() { return this.$store.state.vender.iva_en_articulos_sin_iva },
			editando_venta_previa() { return this.$store.getters['vender/previus_sales/editando_venta_previa'] },
			en_modo_presupuesto() { return this.$store.getters['vender/en_modo_presupuesto'] },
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

/** Redondeo a centavos para comparar sumas con decimales sin ruido de coma flotante. */
function centavos(numero) {
	return Math.round(Number(numero) * 100) / 100
}

// ---------------------------------------------------------------- CA9

test('CA9 Factura A con la opción: sin tocar nada el precio es el de lista y el desglose es el del ticket', () => {
	const entorno = montar({ items: [articulo(), segundo_articulo()] })
	entorno.vm.setTotal()

	assert.equal(entorno.items[0].price_vender, 1747.95)
	assert.equal(vista_neta_activa(entorno), true, 'opción + Factura A + punto 3 + Precios con IVA prendido')
	const primero = desglose_mostrado(entorno, 0)
	assert.deepEqual([primero.neto, primero.iva, primero.final], [1444.59, 303.36, 1747.95])
	const segundo = desglose_mostrado(entorno, 1)
	assert.deepEqual([segundo.neto, segundo.iva, segundo.final], [574.46, 120.64, 695.10])
	// Sin personalizado no se escribió nada en el renglón.
	assert.ok(!entorno.items[0].price_vender_personalizado, 'ver el neto no escribe un precio personalizado')
	assert.equal(centavos(entorno.state.total), 2443.05)
	cerrar(entorno)
})

test('CA9 escribir neto 1000 deja personalizado «1210», precio 1210 y total 1210 (el IVA se suma una vez)', () => {
	const entorno = montar()
	entorno.vm.setTotal()

	tipear(entorno, '1000')
	const item = entorno.items[0]
	assert.equal(item.price_vender_personalizado, '1210')
	assert.equal(item.price_vender, 1210)
	assert.equal(entorno.vm.getTotalItem(item, false), 1210)
	assert.equal(entorno.state.total, 1210)
	const desglose = desglose_mostrado(entorno, 0)
	assert.deepEqual([desglose.neto, desglose.iva, desglose.final], [1000, 210, 1210])
	// El input sigue mostrando lo tipeado (no salta a otro valor mientras se escribe).
	assert.equal(valor_del_input(entorno), '1000')
	cerrar(entorno)
})

test('CA9 el neto del ejemplo del ticket 1444,59 vuelve a dar 1747,95 (ida y vuelta)', () => {
	const entorno = montar()
	entorno.vm.setTotal()
	tipear(entorno, '1444.59')
	assert.equal(entorno.items[0].price_vender_personalizado, '1747.95')
	assert.equal(entorno.items[0].price_vender, 1747.95)
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA10

test('CA10 cambiar la cantidad no vuelve a sumar IVA', () => {
	const entorno = montar()
	entorno.vm.setTotal()
	tipear(entorno, '1000')

	const item = entorno.items[0]
	item.amount = 3
	entorno.vm.setTotal()
	assert.equal(item.price_vender, 1210)
	assert.equal(entorno.vm.getTotalItem(item, false), 3630)
	assert.equal(entorno.state.total, 3630)
	assert.equal(item.price_vender_personalizado, '1210')
	cerrar(entorno)
})

test('CA10 cambiar la lista de precios no mueve el precio escrito', () => {
	const item = articulo({ price_types: [{ id: 7, pivot: { final_price: 2000 } }, { id: 8, pivot: { final_price: 900 } }] })
	const entorno = montar({ items: [item] })
	entorno.vm.setTotal()
	tipear(entorno, '1000')

	entorno.state.price_type = { id: 7 }
	entorno.vm.setTotal()
	assert.equal(item.price_vender, 1210)
	entorno.state.price_type = { id: 8 }
	entorno.vm.setTotal()
	assert.equal(item.price_vender, 1210)
	assert.equal(item.price_vender_personalizado, '1210')
	cerrar(entorno)
})

test('CA10 alternar Factura A -> B -> A tres veces no cambia el precio ni el personalizado', () => {
	const entorno = montar()
	entorno.vm.setTotal()
	tipear(entorno, '1000')
	const item = entorno.items[0]

	for (let vuelta = 0; vuelta < 3; vuelta++) {
		entorno.store.commit('vender/set_afip_tipo_comprobante_id', FACTURA_B)
		entorno.vm.setTotal()
		assert.equal(vista_neta_activa(entorno), false, 'Factura B: la vista neta se apaga')
		assert.equal(item.price_vender, 1210, 'vuelta ' + vuelta + ' en B')
		assert.equal(item.price_vender_personalizado, '1210', 'vuelta ' + vuelta + ' en B')
		entorno.store.commit('vender/set_afip_tipo_comprobante_id', FACTURA_A)
		entorno.vm.setTotal()
		assert.equal(vista_neta_activa(entorno), true, 'Factura A: la vista neta vuelve')
		assert.equal(item.price_vender, 1210, 'vuelta ' + vuelta + ' en A')
		assert.equal(item.price_vender_personalizado, '1210', 'vuelta ' + vuelta + ' en A')
	}
	// Y lo que se ve sigue siendo 1000 + 210.
	const desglose = desglose_mostrado(entorno, 0)
	assert.deepEqual([desglose.neto, desglose.iva, desglose.final], [1000, 210, 1210])
	cerrar(entorno)
})

test('CA10 sin personalizado, alternar A -> B -> A deja el precio de lista 1747,95', () => {
	const entorno = montar()
	entorno.vm.setTotal()
	for (let vuelta = 0; vuelta < 3; vuelta++) {
		entorno.store.commit('vender/set_afip_tipo_comprobante_id', FACTURA_B)
		entorno.vm.setTotal()
		entorno.store.commit('vender/set_afip_tipo_comprobante_id', FACTURA_A)
		entorno.vm.setTotal()
	}
	assert.equal(entorno.items[0].price_vender, 1747.95)
	assert.ok(!entorno.items[0].price_vender_personalizado, 'entrar y salir de Factura A no escribe nada en el renglón')
	cerrar(entorno)
})

test('CA10 un personalizado escrito antes en final (reabierto) se muestra derivado como neto', () => {
	const entorno = montar({ items: [articulo({ price_vender_personalizado: '1210' })] })
	entorno.vm.setTotal()
	assert.equal(entorno.items[0].price_vender, 1210)
	assert.equal(valor_del_input(entorno), '1000', 'el input de neto muestra el final dividido la alícuota')
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA11

test('CA11 descuento de venta 10 % directo a los items: efectivo 1089, desglose 900/189/1089 y el input sigue en 1000', () => {
	const entorno = montar({ descuentos: 10 })
	entorno.vm.setTotal()
	tipear(entorno, '1000')

	assert.equal(entorno.items[0].price_vender, 1089)
	const desglose = desglose_mostrado(entorno, 0)
	assert.deepEqual([desglose.neto, desglose.iva, desglose.final], [900, 189, 1089])
	assert.equal(valor_del_input(entorno), '1000')
	// Recalcular de nuevo (cada tecla lo hace) no vuelve a aplicar el descuento ni el IVA.
	entorno.vm.setTotal()
	assert.equal(entorno.items[0].price_vender, 1089)
	cerrar(entorno)
})

test('CA11 recargo de venta 10 % directo a los items: efectivo 1331, desglose 1100/231/1331', () => {
	const entorno = montar({ recargos: 10 })
	entorno.vm.setTotal()
	tipear(entorno, '1000')

	assert.equal(entorno.items[0].price_vender, 1331)
	const desglose = desglose_mostrado(entorno, 0)
	assert.deepEqual([desglose.neto, desglose.iva, desglose.final], [1100, 231, 1331])
	assert.equal(valor_del_input(entorno), '1000')
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA12

test('CA12 venta en dólares: neto 100 al 21 % da 121 y el desglose es 100 / 21 / 121 en la moneda de la venta', () => {
	// Cotización 1: se recorre la rama de dólares sin que el número cambie de escala.
	const entorno = montar({ sale: { moneda_id: 2, valor_dolar: 1 } })
	entorno.vm.setTotal()
	tipear(entorno, '100')

	assert.equal(entorno.items[0].price_vender_personalizado, '121')
	assert.equal(entorno.items[0].price_vender, 121)
	const desglose = desglose_mostrado(entorno, 0)
	assert.deepEqual([desglose.neto, desglose.iva, desglose.final], [100, 21, 121])
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA13

test('CA13 opción apagada: tipear 1000 deja personalizado «1000» y precio 1000, sin buffer neto (como hoy)', () => {
	const entorno = montar({ opcion: 0 })
	entorno.vm.setTotal()

	tipear(entorno, '1000')
	const item = entorno.items[0]
	assert.equal(item.price_vender_personalizado, '1000')
	assert.equal(item.price_vender, 1000)
	assert.equal(entorno.state.total, 1000)
	assert.equal('neto_personalizado_tipeado' in item, false, 'no se crea el buffer neto')
	assert.equal(props_del_desglose(entorno, 0), null, 'no se monta el desglose')
	assert.equal(atributos(input_de_precio(entorno, 0)).placeholder, 'Personalizado')
	cerrar(entorno)
})

test('CA13 opción ausente en el dueño (columna que no existe) se comporta como apagada', () => {
	const entorno = montar({ opcion: undefined })
	entorno.vm.setTotal()
	tipear(entorno, '1000')
	assert.equal(entorno.items[0].price_vender_personalizado, '1000')
	assert.equal(entorno.items[0].price_vender, 1000)
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA22 y CA5 por id

test('CA22 presupuesto: cambiar el cliente RI por Consumidor final deja el precio final y apaga la vista neta', () => {
	// Presupuesto: sin punto de venta ni comprobante.
	const entorno = montar({ presupuesto: true, punto: 0, tipo: 0 })
	entorno.vm.setTotal()
	assert.equal(vista_neta_activa(entorno), true, 'presupuesto a cliente RI')
	tipear(entorno, '1000')
	assert.equal(entorno.items[0].price_vender_personalizado, '1210')

	entorno.store.commit('vender/setClient', cliente_cf())
	entorno.vm.setTotal()
	assert.equal(entorno.items[0].price_vender_personalizado, '1210')
	assert.equal(entorno.items[0].price_vender, 1210)
	assert.equal(vista_neta_activa(entorno), false, 'el cliente ya no discrimina IVA')
	assert.equal(props_del_desglose(entorno, 0), null, 'sin vista neta no se monta el desglose')
	cerrar(entorno)
})

test('CA5 presupuesto: la condición de IVA puede venir sólo como iva_condition_id y se resuelve con la lista', () => {
	const sin_objeto = { id: 47, name: 'Cliente sólo con id', iva_condition_id: 1 }
	const entorno = montar({ presupuesto: true, punto: 0, tipo: 0, client: sin_objeto })
	assert.equal(vista_neta_activa(entorno), true, 'iva_condition_id 1 = Responsable inscripto')

	entorno.store.commit('vender/setClient', { id: 48, name: 'Consumidor por id', iva_condition_id: 2 })
	assert.equal(vista_neta_activa(entorno), false, 'iva_condition_id 2 = Consumidor final')
	entorno.store.commit('vender/setClient', { id: 49, name: 'Monotributista por id', iva_condition_id: 3 })
	assert.equal(vista_neta_activa(entorno), false, 'iva_condition_id 3 = Monotributista')
	cerrar(entorno)
})
