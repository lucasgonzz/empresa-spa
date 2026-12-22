// Aceptación de la misión soporte-t251-m83 (ticket #251, Doblep Herrajes), lado SPA, parte COMPONENTE:
// celda de precio de src/components/vender/components/remito/ArticlesTable.vue, componente nuevo
// src/components/vender/components/remito/table-slots/DesgloseIvaRenglon.vue y computed `opcion` de
// src/components/vender/components/stage-2/ResumenFiscalFacturaA.vue (PLAN §2 y §6).
//
// Qué cubre:
//  CA14  con la opción y Factura A la celda renderiza el input «Neto personalizado» y las tres líneas con data-testid
//        venta-item-neto-*, venta-item-iva-*, venta-item-final-*; con alícuota 50 muestra venta-item-sin-alicuota-*,
//        sin neto ni IVA y con el input de hoy («Personalizado»); un renglón con varios precios muestra el desglose
//        pero no ofrece el input neto.
//  CA15  con la opción apagada (o Factura B, o venta sin facturar, o presupuesto a Consumidor final) la celda es la de
//        hoy: ningún data-testid nuevo, input con v-model sobre price_vender_personalizado y placeholder «Personalizado».
//  CA16  ResumenFiscalFacturaA computa `opcion` = 1 con sólo vender_net_unit_prices, con sólo
//        vender_factura_a_iva_summary, y 0 con las dos apagadas.
//
// Los componentes se cargan REALES con tests/helpers/cargar_modulo_esm.cjs; el render se inspecciona como árbol de
// vnodes (sin DOM) como tests/vista-fiscal-factura-a-componente.test.cjs. DesgloseIvaRenglon se monta con las props que
// le pasa la celda de ArticlesTable (PLAN §2: item, desglose, alicuota), así se prueba el cableado y el dibujo.
//
// Estado esperado ANTES de implementar: CA14 y la parte «sólo la opción nueva» de CA16 fallan; CA15 pasa (guardia de lo
// que hay hoy, la opción apagada no cambia nada); la rama de CA16 de m75 también pasa.
//
// Ejecutar con: node --test tests/precios-sin-iva-en-vender-componente.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const moment = require('moment')
const numeral = require('numeral')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
// Rutas (relativas a src/) de los componentes bajo prueba.
const RUTA_TABLA = 'components/vender/components/remito/ArticlesTable.vue'
const RUTA_DESGLOSE = 'components/vender/components/remito/table-slots/DesgloseIvaRenglon.vue'
const RUTA_RESUMEN = 'components/vender/components/stage-2/ResumenFiscalFacturaA.vue'

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.ignoredElements = [/^b-/]
Vue.config.warnHandler = function() {}

// Errores que Vue atrapa dentro de render y watchers: cada test verifica que no hubo ninguno.
let errores_de_vue = []
Vue.config.errorHandler = function(error) { errores_de_vue.push(error) }

// price() de la app (formato $1.234,56): el de common-vue/mixins/dates.js, el que gana en un componente normal.
const dates = cargar('common-vue/mixins/dates.js', { moment, numeral }).default
const iva_en_vender = cargar('utils/iva_en_vender.js')

// ---------------------------------------------------------------- carga de lo real

/** Componente real de la tabla; sólo se reemplazan los mixins que arrastran red o DOM. */
function cargar_tabla() {
	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_TABLA)), 'no existe src/' + RUTA_TABLA)
	return cargar(RUTA_TABLA, {
		'@/mixins/vender/index': {},
		'@/mixins/vender_set_total': {},
		'@/mixins/vender/cotizacion_por_articulo': {},
		'@/mixins/vender/previus_sale/index': {},
		'@/mixins/vender/check_stock': {},
		'@/mixins/vender/varios_precios': { default: {}, tiene_varios_precios: cargar('mixins/vender/varios_precios.js').tiene_varios_precios },
		'@/components/vender/layout/foco': { enfocar_primera_entrada_de_articulos() {} },
	}).default
}

// ---------------------------------------------------------------- fixtures

// Ids de afip_tipo_comprobantes: Factura A y Factura B.
const FACTURA_A = 1
const FACTURA_B = 2
// Condiciones de IVA del catálogo.
const CONDICIONES = [{ id: 1, name: 'Responsable inscripto' }, { id: 2, name: 'Consumidor final' }]

/** Artículo gravado al 21 % con el precio de lista del ticket (1.747,95). */
function articulo(cambios) {
	return Object.assign({
		id: 10, name: 'Martillo 21', is_article: true, aplicar_iva: 1, amount: 1,
		final_price: 1747.95, price_vender: 1747.95, article_variant_id: 0,
		iva_id: 2, iva: { id: 2, percentage: '21' },
	}, cambios || {})
}

/**
 * Monta la vista con la tabla REAL (template + computed + methods) sobre un store falso reactivo.
 *
 * @param {object} [opciones] opcion, tipo, punto, presupuesto, client e items.
 * @returns {object} vm y utilidades de celda.
 */
function montar(opciones) {
	const config = Object.assign({
		opcion: 1, tipo: FACTURA_A, punto: 3, presupuesto: false, items: [articulo()],
		client: { id: 45, name: 'Cliente RI', iva_condition: { id: 1, name: 'Responsable inscripto' }, iva_condition_id: 1 },
	}, opciones || {})
	const owner = { vender_net_unit_prices: config.opcion }
	const estado = Vue.observable({
		vender: {
			items: config.items, client: config.client, afip_tipo_comprobante_id: config.tipo, afip_information_id: config.punto,
			guardar_como_presupuesto: config.presupuesto ? 1 : 0, budget: null, iva_aplicado: 1, iva_en_articulos_sin_iva: 0,
			moneda_id: 1, valor_dolar: null, discounts_id: [], surchages_id: [],
			aplicar_descuentos_directo_a_items: 0, aplicar_recargos_directo_a_items: 0,
		},
		iva: { models: [{ id: 2, percentage: '21' }] },
		iva_condition: { models: CONDICIONES },
		discount: { models: [] },
		surchage: { models: [] },
		auth: { owner: owner, user: owner },
	})
	const getters = {}
	Object.defineProperty(getters, 'vender/previus_sales/editando_venta_previa', { enumerable: true, get() { return false } })
	Object.defineProperty(getters, 'vender/en_modo_presupuesto', { enumerable: true, get() { return !!estado.vender.guardar_como_presupuesto } })
	const store_falso = { state: estado, getters: getters, commit() {}, dispatch() { return Promise.resolve() } }

	const tabla = cargar_tabla()
	const vm = new Vue({
		beforeCreate() { this.$store = store_falso },
		computed: Object.assign({}, tabla.computed, {
			owner: () => owner,
			iva_aplicado() { return this.$store.state.vender.iva_aplicado },
			iva_en_articulos_sin_iva() { return this.$store.state.vender.iva_en_articulos_sin_iva },
			editando_venta_previa: () => false,
			en_modo_presupuesto() { return !!this.$store.state.vender.guardar_como_presupuesto },
			client() { return this.$store.state.vender.client },
			previus_sale: () => null,
			muestra_listas: () => true,
			cotizaciones_por_articulo_habilitadas: () => false,
			fields: () => [],
			table_items: () => [],
			fields_signature: () => 'firma',
		}),
		methods: Object.assign({
			price: dates.methods.price,
			hasExtencion: () => false,
			can: () => true,
			es_monotributista_del_negocio: () => false,
			permite_ajustes_en_precio_personalizado: () => false,
		}, tabla.methods),
		components: tabla.components,
		render: tabla.render,
	})
	return { vm: vm, estado: estado, items: config.items }
}

/** Todos los vnodes de un árbol (arreglo o vnode), incluida la raíz. */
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

/** Texto visible de un vnode y de todo lo que tiene adentro, con espacios colapsados. */
function texto(vnode) {
	function recorrer(actual) {
		if (!actual) return ''
		if (typeof actual === 'string') return actual
		if (Array.isArray(actual)) return actual.map(recorrer).join(' ')
		if (actual.text !== undefined) return actual.text
		let acumulado = ''
		;[].concat(actual.children || []).forEach(hijo => { acumulado += ' ' + recorrer(hijo) })
		return acumulado
	}
	return recorrer(vnode).replace(/\s+/g, ' ').trim()
}

/** Renderiza la celda de precio del renglón `indice` con el template real y devuelve sus vnodes. */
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

/** Props que la celda le pasa a DesgloseIvaRenglon, o null si no lo monta (registrado directo o asíncrono). */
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

/**
 * Dibuja DesgloseIvaRenglon REAL con las props que le pasa la celda y devuelve sus vnodes.
 *
 * @param {object} entorno Lo que devuelve montar().
 * @param {number} [indice=0] Posición del renglón.
 * @returns {Array} vnodes del componente de desglose.
 */
function dibujar_desglose(entorno, indice) {
	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_DESGLOSE)), 'no existe src/' + RUTA_DESGLOSE)
	const props = props_del_desglose(entorno, indice)
	assert.ok(props, 'la celda debe montar DesgloseIvaRenglon')
	const componente = cargar(RUTA_DESGLOSE).default
	const Constructor = Vue.extend(componente)
	const hijo = new Constructor({
		propsData: { item: props.item, desglose: props.desglose, alicuota: props.alicuota },
		methods: { price: dates.methods.price },
	})
	const vnodes_del_hijo = hijo._render()
	hijo.$destroy()
	return [].concat(vnodes_del_hijo || [])
}

/** Atributo data-testid -> vnode, de todo lo que dibuja el desglose. */
function por_testid(vnodes_del_desglose, testid) {
	return vnodes(vnodes_del_desglose).find(vnode => atributos(vnode)['data-testid'] === testid)
}

/** Texto de un vnode sin ningún espacio (el formato es «$1.444,59»; el plan lo escribe a veces con espacio). */
function compacto(vnode) {
	return texto(vnode).replace(/\s+/g, '')
}

/** data-testid de todo lo que dibuja la celda de precio (sin entrar en componentes hijos). */
function testids_de_la_celda(entorno, indice) {
	return vnodes(celda(entorno, indice)).map(vnode => atributos(vnode)['data-testid']).filter(testid => !!testid)
}

/** Serialización estable de la celda (etiquetas, atributos, v-model y texto) para compararla entre casos. */
function firma_de_la_celda(entorno, indice) {
	function firmar(vnode) {
		if (vnode === null || vnode === undefined) return ''
		if (typeof vnode === 'string') return vnode
		if (vnode.text !== undefined) return 'T(' + vnode.text.replace(/\s+/g, ' ') + ')'
		const modelo = vnode.data && vnode.data.model ? ' model=' + vnode.data.model.expression : ''
		const atributos_firmados = JSON.stringify(atributos(vnode))
		const escuchas = vnode.data && vnode.data.on ? ' on=' + Object.keys(vnode.data.on).sort().join(',') : ''
		return '<' + (vnode.tag || '#') + ' ' + atributos_firmados + modelo + escuchas + '>' + [].concat(vnode.children || []).map(firmar).join('') + '</>'
	}
	return [].concat(celda(entorno, indice)).map(firmar).join('')
}

/** Cierra un test: destruye la vista y verifica que Vue no atrapó errores. */
function cerrar(entorno) {
	entorno.vm.$destroy()
	const errores = errores_de_vue
	errores_de_vue = []
	assert.deepEqual(errores.map(error => String(error && error.message)), [], 'Vue no debe atrapar errores')
}

// ---------------------------------------------------------------- CA14

test('CA14 con la opción y Factura A la celda ofrece «Neto personalizado» y monta el desglose', () => {
	const entorno = montar()
	const input = input_de_precio(entorno)
	assert.equal(atributos(input).placeholder, 'Neto personalizado')
	const props = props_del_desglose(entorno)
	assert.ok(props, 'la celda monta DesgloseIvaRenglon')
	assert.deepEqual([props.desglose.neto, props.desglose.iva, props.desglose.final], [1444.59, 303.36, 1747.95])
	cerrar(entorno)
})

test('CA14 DesgloseIvaRenglon dibuja Sin IVA, IVA 21 % y Con IVA con el formato de price()', () => {
	const entorno = montar()
	const dibujo = dibujar_desglose(entorno)

	const neto = por_testid(dibujo, 'venta-item-neto-10')
	const iva = por_testid(dibujo, 'venta-item-iva-10')
	const final = por_testid(dibujo, 'venta-item-final-10')
	assert.ok(neto, 'falta data-testid venta-item-neto-10')
	assert.ok(iva, 'falta data-testid venta-item-iva-10')
	assert.ok(final, 'falta data-testid venta-item-final-10')
	assert.match(texto(neto), /Sin IVA/)
	assert.ok(compacto(neto).includes('$1.444,59'), 'neto: ' + texto(neto))
	assert.match(texto(iva), /IVA\s*21/)
	assert.ok(compacto(iva).includes('$303,36'), 'iva: ' + texto(iva))
	assert.match(texto(final), /Con IVA/)
	assert.ok(compacto(final).includes('$1.747,95'), 'final: ' + texto(final))
	assert.equal(por_testid(dibujo, 'venta-item-sin-alicuota-10'), undefined, 'con alícuota válida no hay aviso')
	cerrar(entorno)
})

test('CA14 exento y no gravado muestran su etiqueta con IVA $0 y 10,5 % muestra su alícuota', () => {
	const exento = montar({ items: [articulo({ iva: { id: 3, percentage: 'Exento' }, iva_id: 3, final_price: 500, price_vender: 500 })] })
	const dibujo_exento = dibujar_desglose(exento)
	assert.ok(por_testid(dibujo_exento, 'venta-item-neto-10'), 'el exento también muestra el neto')
	assert.match(texto(dibujo_exento), /Exento/)
	cerrar(exento)

	const diez_y_medio = montar({ items: [articulo({ iva: { id: 12, percentage: '10,5' }, iva_id: 12, final_price: 1105, price_vender: 1105 })] })
	const dibujo = dibujar_desglose(diez_y_medio)
	assert.ok(compacto(por_testid(dibujo, 'venta-item-iva-10')).includes('$105'), 'IVA 10,5 de 1105 = 105')
	assert.match(texto(por_testid(dibujo, 'venta-item-iva-10')), /10,5/)
	cerrar(diez_y_medio)
})

test('CA14 con alícuota 50 muestra el aviso, no el neto ni el IVA, y el input es el de hoy', () => {
	const entorno = montar({ items: [articulo({ iva: { id: 9, percentage: '50' }, iva_id: 9 })] })
	assert.equal(atributos(input_de_precio(entorno)).placeholder, 'Personalizado')
	const dibujo = dibujar_desglose(entorno)
	assert.ok(por_testid(dibujo, 'venta-item-sin-alicuota-10'), 'falta data-testid venta-item-sin-alicuota-10')
	assert.equal(por_testid(dibujo, 'venta-item-neto-10'), undefined)
	assert.equal(por_testid(dibujo, 'venta-item-iva-10'), undefined)
	assert.equal(por_testid(dibujo, 'venta-item-final-10'), undefined)
	cerrar(entorno)
})

test('CA14 artículo cuyo precio no lleva IVA (Aplicar IVA apagado) avisa y no inventa el neto', () => {
	const entorno = montar({ items: [articulo({ aplicar_iva: 0 })] })
	assert.equal(atributos(input_de_precio(entorno)).placeholder, 'Personalizado')
	const dibujo = dibujar_desglose(entorno)
	assert.ok(por_testid(dibujo, 'venta-item-sin-alicuota-10'))
	assert.equal(por_testid(dibujo, 'venta-item-neto-10'), undefined)
	cerrar(entorno)
})

test('CA14 renglón con varios precios: muestra el desglose pero no ofrece el input neto', () => {
	const item = articulo({ calculated_price_vender: 1747.95, varios_precios: [{ price_vender: 1747.95, amount: 1 }] })
	const entorno = montar({ items: [item] })
	assert.equal(atributos(input_de_precio(entorno)).placeholder, 'Personalizado', 'las filas siguen en final')
	const props = props_del_desglose(entorno)
	assert.ok(props, 'el desglose del importe mostrado sí se monta')
	assert.deepEqual([props.desglose.neto, props.desglose.iva, props.desglose.final], [1444.59, 303.36, 1747.95])
	cerrar(entorno)
})

test('CA14 en un presupuesto a cliente Responsable inscripto, sin punto de venta, también hay desglose', () => {
	const entorno = montar({ presupuesto: true, punto: 0, tipo: 0 })
	assert.equal(atributos(input_de_precio(entorno)).placeholder, 'Neto personalizado')
	assert.ok(props_del_desglose(entorno), 'el presupuesto monta el desglose')
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA15

/** data-testid que tiene hoy la celda de precio de un renglón sin precio original. */
const TESTIDS_DE_HOY = ['venta-item-precio-10']

test('CA15 opción apagada: la celda es la de hoy (v-model sobre price_vender_personalizado, «Personalizado», sin testid nuevo)', () => {
	const entorno = montar({ opcion: 0 })
	const input = input_de_precio(entorno)
	assert.equal(atributos(input).placeholder, 'Personalizado')
	assert.ok(input.data.model, 'el input sigue con v-model')
	assert.match(input.data.model.expression, /price_vender_personalizado/)
	assert.deepEqual(testids_de_la_celda(entorno), TESTIDS_DE_HOY)
	assert.equal(props_del_desglose(entorno), null, 'no se monta el desglose')
	cerrar(entorno)
})

test('CA15 Factura B, venta sin facturar y presupuesto a Consumidor final dibujan la misma celda que con la opción apagada', () => {
	const apagada = montar({ opcion: 0 })
	const firma_de_hoy = firma_de_la_celda(apagada)
	cerrar(apagada)

	const casos = [
		['Factura B', { tipo: FACTURA_B }],
		['venta sin facturar', { punto: 0, tipo: 0 }],
		['presupuesto a Consumidor final', {
			presupuesto: true, punto: 0, tipo: 0,
			client: { id: 46, name: 'Consumidor', iva_condition: { id: 2, name: 'Consumidor final' }, iva_condition_id: 2 },
		}],
		['presupuesto sin cliente', { presupuesto: true, punto: 0, tipo: 0, client: null }],
	]
	casos.forEach(caso => {
		const entorno = montar(caso[1])
		assert.equal(firma_de_la_celda(entorno), firma_de_hoy, caso[0] + ': la celda debe ser idéntica a la de hoy')
		assert.deepEqual(testids_de_la_celda(entorno), TESTIDS_DE_HOY, caso[0])
		assert.equal(props_del_desglose(entorno), null, caso[0] + ': no se monta el desglose')
		cerrar(entorno)
	})
})

test('CA15 con la opción apagada tampoco hay desglose aunque el renglón tenga el precio original', () => {
	const item = articulo({ price_vender_original: 2000 })
	const entorno = montar({ opcion: 0, items: [item] })
	const testids = testids_de_la_celda(entorno)
	testids.forEach(testid => {
		assert.ok(!/^venta-item-(neto|iva|final|sin-alicuota)-/.test(testid), 'testid nuevo inesperado: ' + testid)
	})
	cerrar(entorno)
})

// ---------------------------------------------------------------- CA16

/** True si `opcion` que computa ResumenFiscalFacturaA para ese dueño queda prendida (1); undefined, null y 0 son apagada. */
function opcion_del_resumen(owner) {
	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_RESUMEN)), 'no existe src/' + RUTA_RESUMEN)
	const componente = cargar(RUTA_RESUMEN, { axios: { __esModule: true, default: {} } }).default
	return Number(componente.computed.opcion.call({ owner: owner })) === 1
}

test('CA16 el resumen m75 se prende con sólo vender_net_unit_prices', () => {
	assert.equal(opcion_del_resumen({ vender_net_unit_prices: 1, vender_factura_a_iva_summary: 0 }), true)
	assert.equal(opcion_del_resumen({ vender_net_unit_prices: true }), true)
	assert.equal(opcion_del_resumen({ vender_net_unit_prices: '1', vender_factura_a_iva_summary: undefined }), true)
})

test('CA16 el resumen m75 se prende con sólo vender_factura_a_iva_summary (como hoy)', () => {
	assert.equal(opcion_del_resumen({ vender_net_unit_prices: 0, vender_factura_a_iva_summary: 1 }), true)
	assert.equal(opcion_del_resumen({ vender_factura_a_iva_summary: 1 }), true)
	assert.equal(opcion_del_resumen({ vender_net_unit_prices: 1, vender_factura_a_iva_summary: 1 }), true)
})

test('CA16 con las dos apagadas (o sin dueño) el resumen queda apagado', () => {
	assert.equal(opcion_del_resumen({ vender_net_unit_prices: 0, vender_factura_a_iva_summary: 0 }), false)
	assert.equal(opcion_del_resumen({}), false)
	assert.equal(opcion_del_resumen(null), false)
	assert.equal(opcion_del_resumen(undefined), false)
})
