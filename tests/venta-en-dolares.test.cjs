// Misión venta-en-dolares — lado SPA (empresa-spa). Criterios de aceptación CA10 a CA14 del PLAN.md §6.
//
// La configuración «Vendo en dólares» (columna `users.vende_en_dolares`, 0/1/null) vuelve a gobernar la
// presentación de lo que tiene que ver con dólares: cuenta corriente en USD, moneda y cotización en Ventas,
// selector de moneda en Vender y precios por lista. Estos tests fijan el contrato SIN navegador:
//
//  - CA10  utils/vende_en_dolares.js y el intercept de `hasExtencion('ventas_en_dolares')` en mixins/generals.js
//          (también llamado con el contexto «sin computeds» de column_preferences_helper).
//  - CA11  cuenta corriente en USD: BtnCurrentAcounts.show, LimitesDeCredito.mostrar / filas,
//          abrir_cuenta_corriente_del_proveedor.cuenta_corriente_a_abrir, chip de saldos en dólares.
//  - CA12  props de models/sale.js, client.js y provider.js con `if_has_extencion`, chips USD de Total.vue.
//  - CA13  Moneda.vue: el select de moneda sólo con flag (o venta ya en USD); el input USD queda siempre.
//  - CA14  precio sin filas por moneda: aplicar_tipos_de_precio, buscador y listado leen la pivot.
//  - Además: interruptor «Vendo en dólares» en models/user.js y texto de precondiciones del tour s1-listado.
//
// Contrato de nombres que estos tests le piden a la implementación (sale del PLAN.md §2 D7):
//  utils/vende_en_dolares.js exporta vende_en_dolares(owner, owner_extencions),
//    mostrar_cuenta_en_moneda(credit_account, vende) y mostrar_selector_de_moneda(vende, moneda_id).
//  Moneda.vue expone el método/computed `mostrar_selector_de_moneda(...)` y lo usa en el v-if del select.
//
// Ejecutar con: node --test tests/venta-en-dolares.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const babel = require('@babel/core')
const compiler = require('vue-template-compiler')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.silent = true

const raiz_src = path.resolve(__dirname, '..', 'src')

// ---------------------------------------------------------------------------------------------------------
// Utilidades de los tests
// ---------------------------------------------------------------------------------------------------------

/**
 * Carga un módulo de src/ resolviendo CUALQUIER import de paquete (axios, moment, dexie...) con un falso
 * inerte. El cargar() del helper sólo deja mockear el módulo pedido, no los que éste importa; los
 * componentes de acá arrastran mixins con axios, y lo que se prueba es su lógica propia.
 *
 * @param {string} ruta Ruta relativa a src/ con extensión.
 * @param {Object} [reemplazos] Módulos reemplazados por nombre de import (el mismo texto del `import`).
 * @returns {Object} Los exports del módulo.
 */
function cargar_tolerante(ruta, reemplazos = {}) {
	const cache = new Map()
	function falso() {
		const base = function () { return undefined }
		return new Proxy(base, {
			get: (t, k) => (k === '__esModule' ? true : typeof k === 'symbol' || k === 'then' ? undefined : falso()),
			apply: () => falso(),
		})
	}
	function con_extension(r) {
		if (/\.(js|vue|json)$/.test(r)) return r
		return fs.existsSync(path.join(raiz_src, r + '.js')) ? r + '.js' : r + '.vue'
	}
	function cargar_uno(r) {
		if (cache.has(r)) return cache.get(r)
		const archivo = path.join(raiz_src, r)
		if (r.endsWith('.json')) {
			const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'))
			cache.set(r, datos)
			return datos
		}
		let fuente = fs.readFileSync(archivo, 'utf8')
		let plantilla = null
		if (r.endsWith('.vue')) {
			const sfc = compiler.parseComponent(fuente)
			fuente = sfc.script ? sfc.script.content : 'export default {}'
			plantilla = sfc.template ? sfc.template.content : null
		}
		const codigo = babel.transformSync(fuente, {
			babelrc: false,
			configFile: false,
			plugins: ['@babel/plugin-transform-modules-commonjs'],
		}).code
		const exports = {}
		cache.set(r, exports)
		const envoltura = vm.runInThisContext('(function (exports, require) {' + codigo + '\n})', { filename: archivo })
		envoltura(exports, nombre => {
			if (Object.prototype.hasOwnProperty.call(reemplazos, nombre)) return reemplazos[nombre]
			if (nombre.startsWith('@/')) return cargar_uno(con_extension(nombre.slice(2)))
			if (nombre.startsWith('./') || nombre.startsWith('../')) {
				return cargar_uno(con_extension(path.posix.normalize(path.posix.join(path.posix.dirname(r), nombre))))
			}
			return falso()
		})
		if (plantilla !== null && exports.default) {
			const compilado = compiler.compile(plantilla, { whitespace: 'condense' })
			if (compilado.errors.length) {
				throw new Error('El template de ' + r + ' no compila: ' + compilado.errors.join(' | '))
			}
			exports.default.render = new Function(compilado.render)
			exports.default.staticRenderFns = compilado.staticRenderFns.map(c => new Function(c))
		}
		return exports
	}
	return cargar_uno(ruta)
}

/**
 * Aplana computeds y métodos de un componente junto con los de sus mixins (los del propio componente
 * pisan a los de los mixins, como en Vue).
 *
 * @param {Object} definicion Opciones del componente.
 * @returns {{computed: Object, methods: Object}}
 */
function aplanar(definicion) {
	const computed = {}
	const methods = {}
	;(definicion.mixins || []).forEach(mixin => {
		const hijo = aplanar(mixin)
		Object.assign(computed, hijo.computed)
		Object.assign(methods, hijo.methods)
	})
	Object.assign(computed, definicion.computed || {})
	Object.assign(methods, definicion.methods || {})
	return { computed, methods }
}

/**
 * Renderiza la plantilla REAL de un componente sin montarlo: el `this` del render es un Proxy que resuelve
 * cada nombre primero con los stubs del test, después con los computed y métodos reales del componente
 * (y sus mixins) y, si no existe, como undefined. Así se prueba el cableado real (v-if + helpers) sin red
 * ni store.
 *
 * @param {Object} definicion Opciones del componente (con render ya compilado).
 * @param {Object} stubs Valores que reemplazan a lo que depende del store o de mixins globales.
 * @returns {Object} El vnode raíz.
 */
function renderizar(definicion, stubs) {
	const instancia = new Vue({ render: h => h('div') })
	instancia.$options.staticRenderFns = definicion.staticRenderFns || []
	const { computed, methods } = aplanar(definicion)
	const proxy = new Proxy({}, {
		has: () => true,
		get(_, nombre) {
			if (typeof nombre === 'symbol') return undefined
			if (Object.prototype.hasOwnProperty.call(stubs, nombre)) return stubs[nombre]
			if (nombre.charAt(0) === '_' && typeof instancia[nombre] === 'function') return instancia[nombre].bind(instancia)
			if (computed[nombre]) {
				const getter = typeof computed[nombre] === 'function' ? computed[nombre] : computed[nombre].get
				return getter.call(proxy)
			}
			if (methods[nombre]) return methods[nombre].bind(proxy)
			if (nombre in globalThis) return globalThis[nombre]
			return undefined
		},
	})
	return definicion.render.call(proxy, instancia.$createElement.bind(instancia))
}

/**
 * Junta en un solo texto las etiquetas, clases y textos de un árbol de vnodes (para buscar con includes).
 *
 * @param {Object} vnode
 * @returns {string}
 */
function volcar(vnode) {
	if (!vnode) return ''
	if (Array.isArray(vnode)) return vnode.map(volcar).join(' ')
	let texto = ''
	if (vnode.tag) texto += ' <' + vnode.tag + '> '
	if (vnode.data) {
		if (vnode.data.staticClass) texto += ' ' + vnode.data.staticClass
		if (vnode.data.class) texto += ' ' + JSON.stringify(vnode.data.class)
	}
	if (vnode.text) texto += ' ' + vnode.text
	if (vnode.children) texto += ' ' + volcar(vnode.children)
	return texto
}

/**
 * El `this` mínimo con el que se prueban métodos: hasExtencion contesta el flag y los métodos del
 * componente quedan atados a ese mismo contexto (como en una instancia).
 *
 * @param {Object} metodos Métodos del componente.
 * @param {boolean} flag Respuesta de hasExtencion('ventas_en_dolares').
 * @returns {Object}
 */
function contexto_con_flag(metodos, flag) {
	const ctx = {
		hasExtencion: slug => (slug === 'ventas_en_dolares' ? flag : false),
	}
	Object.keys(metodos).forEach(nombre => {
		ctx[nombre] = metodos[nombre].bind(ctx)
	})
	return ctx
}

/** Carga el util nuevo; si todavía no existe, el test falla acá con el motivo claro. */
function util_vende_en_dolares() {
	return cargar('utils/vende_en_dolares.js')
}

// ---------------------------------------------------------------------------------------------------------
// CA10 — la lectura del flag
// ---------------------------------------------------------------------------------------------------------

test('CA10 vende_en_dolares(): 1 prende, 0 apaga aunque haya extensión, undefined/null leen la extensión', () => {
	const { vende_en_dolares } = util_vende_en_dolares()
	const con_extension = [{ slug: 'ventas_en_dolares' }]
	assert.equal(vende_en_dolares({ vende_en_dolares: 1 }, []), true)
	assert.equal(vende_en_dolares({ vende_en_dolares: true }, []), true)
	assert.equal(vende_en_dolares({ vende_en_dolares: '1' }, []), true)
	assert.equal(vende_en_dolares({ vende_en_dolares: 0 }, con_extension), false, 'El 0 elegido manda sobre la extensión.')
	assert.equal(vende_en_dolares({ vende_en_dolares: undefined }, con_extension), true, 'API vieja: se lee la extensión.')
	assert.equal(vende_en_dolares({}, con_extension), true)
	assert.equal(vende_en_dolares({ vende_en_dolares: null }, con_extension), true, 'NULL = todavía no migrado: la extensión.')
	assert.equal(vende_en_dolares({ vende_en_dolares: null }, []), false)
	assert.equal(vende_en_dolares(null, []), false)
	assert.equal(vende_en_dolares(undefined, undefined), false)
})

test('CA10 hasExtencion(ventas_en_dolares) del mixin contesta el flag, con el contexto sin computeds de column_preferences_helper', () => {
	const generals = cargar('mixins/generals.js', { moment: () => ({}) }).default
	// El contexto de column_preferences_helper: sólo trae authenticated, owner y owner_extencions.
	const contexto = (owner, extencions) => ({ authenticated: true, owner, owner_extencions: extencions })
	const con_extension = [{ slug: 'ventas_en_dolares' }, { slug: 'otra' }]
	const preguntar = (ctx, slug = 'ventas_en_dolares') => generals.methods.hasExtencion.call(ctx, slug)

	assert.equal(preguntar(contexto({ vende_en_dolares: 1 }, [])), true, 'Flag 1 sin extensión: true.')
	assert.equal(preguntar(contexto({ vende_en_dolares: 0 }, con_extension)), false, 'Flag 0 con extensión: false.')
	assert.equal(preguntar(contexto({ vende_en_dolares: null }, con_extension)), true, 'NULL con extensión: true.')
	assert.equal(preguntar(contexto({}, con_extension)), true, 'API vieja (sin la clave) con extensión: true.')
	assert.equal(preguntar(contexto({ vende_en_dolares: null }, [])), false, 'NULL sin extensión: false.')
	// El resto de los slugs sigue leyendo la lista de extensiones tal cual.
	assert.equal(preguntar(contexto({ vende_en_dolares: 0 }, con_extension), 'otra'), true)
	assert.equal(preguntar(contexto({ vende_en_dolares: 1 }, con_extension), 'inexistente'), false)
})

test('CA10 el flag también se lee en el modelo user: interruptor «Vendo en dólares» sólo para el dueño', () => {
	const user = cargar('models/user.js').default
	const indice_grupo = user.properties.findIndex(p => p.group_title === 'Configuracion de precios')
	assert.notEqual(indice_grupo, -1, 'El grupo Configuracion de precios tiene que seguir existiendo.')
	const interruptor = user.properties.find(p => p.key === 'vende_en_dolares')
	assert.ok(interruptor, 'Falta la propiedad vende_en_dolares en models/user.js.')
	assert.equal(interruptor.text, 'Vendo en dólares')
	assert.equal(interruptor.type, 'checkbox')
	assert.equal(interruptor.v_if_function, 'is_owner_v_if_function', 'Sólo el dueño lo cambia.')
	assert.equal(user.properties.indexOf(interruptor), indice_grupo + 1, 'Va al principio del grupo de precios.')
})

// ---------------------------------------------------------------------------------------------------------
// CA11 — cuenta corriente en dólares
// ---------------------------------------------------------------------------------------------------------

test('CA11 mostrar_cuenta_en_moneda(): pesos siempre; USD con flag, o sin flag sólo si hay saldo', () => {
	const { mostrar_cuenta_en_moneda } = util_vende_en_dolares()
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 1, saldo: 0 }, false), true)
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 0, saldo: 0 }, false), true, 'El 0 cuenta como pesos.')
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: null, saldo: 0 }, false), true, 'null cuenta como pesos.')
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 2, saldo: 0 }, true), true)
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 2, saldo: 0 }, false), false)
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 2, saldo: -150 }, false), true, 'Apagar nunca esconde plata.')
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 2, saldo: '200.5' }, false), true)
	assert.equal(mostrar_cuenta_en_moneda({ moneda_id: 2 }, false), false, 'Sin saldo informado no hay nada que esconder.')
})

test('CA11 BtnCurrentAcounts.show() usa esa regla (pesos siempre, USD según flag o saldo)', () => {
	const { methods } = cargar('components/common/BtnCurrentAcounts.vue').default
	const sin_flag = contexto_con_flag(methods, false)
	const con_flag = contexto_con_flag(methods, true)
	assert.equal(sin_flag.show({ moneda_id: 1, saldo: 0 }), true)
	assert.equal(sin_flag.show({ moneda_id: 2, saldo: 0 }), false, 'Sin flag y saldo 0, no hay botón en dólares.')
	assert.equal(sin_flag.show({ moneda_id: 2, saldo: -150 }), true, 'Con saldo en dólares el botón sigue.')
	assert.equal(con_flag.show({ moneda_id: 2, saldo: 0 }), true)
	assert.equal(con_flag.show({ moneda_id: 1, saldo: 0 }), true)
})

test('CA11 LimitesDeCredito: mostrar() y filas() siguen la regla; sin flag una sola fila (Peso)', () => {
	const { methods, computed } = cargar('components/client/components/clients/LimitesDeCredito.vue').default
	const model = {
		credit_accounts: [
			{ moneda_id: 1, saldo: 0, limite_credito: 100, moneda: { name: 'Peso' } },
			{ moneda_id: 2, saldo: 0, limite_credito: null, moneda: { name: 'Dolar' } },
		],
	}
	const sin_flag = Object.assign(contexto_con_flag(methods, false), { model })
	const con_flag = Object.assign(contexto_con_flag(methods, true), { model })
	assert.equal(sin_flag.mostrar({ moneda_id: 2, saldo: 0 }), false)
	assert.equal(sin_flag.mostrar({ moneda_id: 2, saldo: -50 }), true)
	assert.equal(con_flag.mostrar({ moneda_id: 2, saldo: 0 }), true)
	assert.deepEqual(computed.filas.call(sin_flag).map(f => f.moneda_id), [1], 'Sin flag: sólo la fila en pesos.')
	assert.deepEqual(computed.filas.call(con_flag).map(f => f.moneda_id), [1, 2], 'Con flag: las dos filas.')
})

test('CA11 proveedor sin flag y con compra en USD abre la cuenta de pesos; con saldo USD o con flag abre la de dólares', () => {
	const { methods } = cargar('mixins/provider_order/abrir_cuenta_corriente_del_proveedor.js').default
	const proveedor = saldo_usd => ({
		credit_accounts: [
			{ id: 10, moneda_id: 1, saldo: 0 },
			{ id: 11, moneda_id: 2, saldo: saldo_usd },
		],
	})
	const sin_flag = contexto_con_flag(methods, false)
	const con_flag = contexto_con_flag(methods, true)
	assert.equal(sin_flag.cuenta_corriente_a_abrir(proveedor(0), 2).id, 10, 'Sin flag y sin saldo USD: la de pesos.')
	assert.equal(sin_flag.cuenta_corriente_a_abrir(proveedor(-300), 2).id, 11, 'Con saldo USD se puede abrir.')
	assert.equal(con_flag.cuenta_corriente_a_abrir(proveedor(0), 2).id, 11, 'Con flag: la de la moneda de la compra.')
	assert.equal(con_flag.cuenta_corriente_a_abrir(proveedor(0), 1).id, 10)
	assert.equal(sin_flag.cuenta_corriente_a_abrir(proveedor(0), 1).id, 10)
})

test('CA11 SaldosFiltrados: el chip «Saldos en dólares» sólo con flag o con suma en dólares distinta de cero', () => {
	const definicion = cargar_tolerante('components/common/SaldosFiltrados.vue').default
	const dibujar = (flag, saldo_dolares) => volcar(renderizar(definicion, {
		hasExtencion: slug => (slug === 'ventas_en_dolares' ? flag : false),
		model_name: 'client',
		saldos_filtrados: { saldo_pesos: 1000, saldo_dolares },
		filtered_count_label: '3 clientes filtrados',
		filtered_count: 3,
		$store: { state: { client: { saldos_filtrados: { saldo_pesos: 1000, saldo_dolares }, total_filter_results: 3 } } },
		suma_saldos_pesos: '$1000',
		suma_saldos_dolares: 'USD ' + saldo_dolares,
	}))
	assert.ok(dibujar(true, 0).includes('Saldos en dólares'), 'Con flag el chip se ve aunque la suma sea 0.')
	assert.ok(!dibujar(false, 0).includes('Saldos en dólares'), 'Sin flag y suma 0 no se ve.')
	assert.ok(dibujar(false, 250).includes('Saldos en dólares'), 'Sin flag pero con plata en dólares se ve.')
	assert.ok(dibujar(false, 0).includes('saldos-filtrados__chip'), 'El chip en pesos queda.')
})

// ---------------------------------------------------------------------------------------------------------
// CA12 — Ventas y listados
// ---------------------------------------------------------------------------------------------------------

test('CA12 las props moneda_id y valor_dolar de Ventas y saldo_dolares de clientes/proveedores cuelgan del flag', () => {
	const sale = cargar('models/sale.js').default
	const client = cargar('models/client.js').default
	const provider = cargar('models/provider.js').default
	const prop = (modelo, key) => modelo.properties.find(p => p.key === key && !p.group_title)
	assert.equal(prop(sale, 'moneda_id').if_has_extencion, 'ventas_en_dolares', 'sale.moneda_id')
	assert.equal(prop(sale, 'valor_dolar').if_has_extencion, 'ventas_en_dolares', 'sale.valor_dolar')
	assert.equal(prop(client, 'saldo_dolares').if_has_extencion, 'ventas_en_dolares', 'client.saldo_dolares')
	assert.equal(prop(provider, 'saldo_dolares').if_has_extencion, 'ventas_en_dolares', 'provider.saldo_dolares')
})

/**
 * Dibuja los chips de Total.vue de Ventas con totales dados y devuelve el volcado del árbol; también
 * devuelve el `tiene_dolares` que el componente le pasa a las explicaciones.
 */
function dibujar_total(flag, totales_usd) {
	let tiene_dolares_enviado = null
	const definicion = cargar_tolerante('components/ventas/components/Total.vue', {
		'@/components/ventas/components/explicaciones_totales': {
			__esModule: true,
			default: (tarjeta, contexto) => {
				tiene_dolares_enviado = contexto.tiene_dolares
				return {}
			},
		},
	}).default
	const stubs = {
		hasExtencion: slug => (slug === 'ventas_en_dolares' ? flag : false),
		loading: false,
		is_admin: true,
		can: () => true,
		price: valor => String(valor),
		numero_es: valor => String(valor),
		mostrar_total_ventas: true,
		mostrar_total_sin_iva: false,
		mostrar_costos_sin_iva: false,
		total_selected_payment_method: 0,
		selected_payment_method: '',
		total: 0,
		total_cost: 0,
		total_ganancia: 0,
		total_sin_iva: 0,
		costos_sin_iva: null,
		total_cuenta_corriente_pesos: 0,
		cantidad_ventas: 0,
		total_usd: totales_usd.total,
		total_cost_usd: totales_usd.costos || 0,
		total_ganancia_usd: totales_usd.ganancia || 0,
		total_cuenta_corriente_dolar: totales_usd.cuenta_corriente || 0,
		totales_del_dia: null,
		totales_son_de_busqueda: false,
		ventas_con_iva_sin_medir: 0,
		from_date: '2026-12-14',
		$store: { state: { sale: { mostrar_consolidadas: false } } },
	}
	// `explicaciones` es el computed real (arma el contexto que recibe explicacion_de_tarjeta); el
	// objeto que devuelve el falso no importa para el render.
	const raiz = renderizar(definicion, Object.assign({}, stubs, { explicaciones: new Proxy({}, { get: () => ({}) }) }))
	// Corre también el computed real para capturar el tiene_dolares que viaja a las explicaciones.
	const { computed } = aplanar(definicion)
	computed.explicaciones.call(new Proxy({}, {
		get: (_, nombre) => (Object.prototype.hasOwnProperty.call(stubs, nombre) ? stubs[nombre] : undefined),
	}))
	return { volcado: volcar(raiz), tiene_dolares: tiene_dolares_enviado }
}

test('CA12 Total.vue: sin flag y total USD 0 los chips USD no se ven; con flag o con total USD sí', () => {
	const sin_flag_en_cero = dibujar_total(false, { total: 0 })
	assert.ok(!sin_flag_en_cero.volcado.includes('Total USD'), 'Sin flag y total USD 0: sin chip Total USD.')
	assert.ok(!sin_flag_en_cero.volcado.includes('Cuenta corriente USD'), 'Sin flag y total USD 0: sin chip C/C USD.')
	assert.ok(!sin_flag_en_cero.volcado.includes('Ganancia USD'), 'Sin flag y total USD 0: sin chip Ganancia USD.')
	assert.ok(sin_flag_en_cero.volcado.includes('Total'), 'Los chips en pesos quedan.')

	const sin_flag_con_dolares = dibujar_total(false, { total: 1500 })
	assert.ok(sin_flag_con_dolares.volcado.includes('Total USD'), 'Sin flag pero con ventas en USD se ven (no se esconde plata).')

	const con_flag = dibujar_total(true, { total: 0 })
	assert.ok(con_flag.volcado.includes('Total USD'), 'Con flag se ven aunque el total sea 0.')
	assert.ok(con_flag.volcado.includes('Cuenta corriente USD'))
})

test('CA12 Total.vue: tiene_dolares de las explicaciones sigue la misma regla (ya no es true fijo)', () => {
	assert.equal(dibujar_total(false, { total: 0 }).tiene_dolares, false)
	assert.equal(dibujar_total(false, { total: 1500 }).tiene_dolares, true)
	assert.equal(dibujar_total(true, { total: 0 }).tiene_dolares, true)
})

// ---------------------------------------------------------------------------------------------------------
// CA13 — Vender: selector de moneda
// ---------------------------------------------------------------------------------------------------------

test('CA13 mostrar_selector_de_moneda(): sin flag sólo si la venta ya está en USD (editar una venta vieja)', () => {
	const { mostrar_selector_de_moneda } = util_vende_en_dolares()
	assert.equal(mostrar_selector_de_moneda(false, 1), false)
	assert.equal(mostrar_selector_de_moneda(false, 2), true, 'Editar una venta en USD vieja no la deja sin selector.')
	assert.equal(mostrar_selector_de_moneda(true, 1), true)
	assert.equal(mostrar_selector_de_moneda(true, 2), true)
})

test('CA13 Moneda.vue: el select de moneda se oculta sin flag pero el input USD queda siempre', () => {
	const definicion = cargar_tolerante('components/vender/components/remito/total-previus-sales/Moneda.vue').default
	const dibujar = (flag, moneda_id) => volcar(renderizar(definicion, {
		hasExtencion: slug => (slug === 'ventas_en_dolares' ? flag : false),
		show: true,
		user: { id: 1 },
		moneda_id,
		disabled: false,
		select_moneda_key: 0,
		input_dolar_valor: 1000,
		cotizaciones_por_articulo_habilitadas: false,
		comprobante_en_edicion: false,
		resumen_cotizaciones_articulos: {},
		getOptions: () => [],
		$store: { state: { vender: { moneda_id, valor_dolar: 1000 } } },
	}))
	const sin_flag_pesos = dibujar(false, 1)
	assert.ok(!sin_flag_pesos.includes('select-moneda'), 'Sin flag y en pesos no hay select de moneda.')
	assert.ok(sin_flag_pesos.includes('cotizacion-vender'), 'El input USD queda (decisión del 16/10).')
	assert.ok(dibujar(false, 2).includes('select-moneda'), 'Sin flag pero con la venta en USD, el select se ve.')
	assert.ok(dibujar(true, 1).includes('select-moneda'), 'Con flag el select se ve.')
	assert.ok(dibujar(true, 1).includes('cotizacion-vender'))
})

// ---------------------------------------------------------------------------------------------------------
// CA14 — precio sin filas por moneda
// ---------------------------------------------------------------------------------------------------------

const LISTA = 5

/** Un artículo con listas pero SIN filas por moneda (cuenta que prende el flag y todavía no se sembró). */
function articulo_sin_filas(con_arreglo_vacio) {
	const articulo = {
		is_article: true,
		name: 'zz sin filas por moneda',
		final_price: 99,
		price_types: [{ id: LISTA, pivot: { final_price: 200 } }],
	}
	if (con_arreglo_vacio) articulo.price_type_monedas = []
	return articulo
}

test('CA14 aplicar_tipos_de_precio con flag y sin filas por moneda devuelve el precio de la pivot de la lista', () => {
	const generals = cargar('mixins/generals.js', { moment: () => ({}) }).default
	const contexto = {
		...generals.methods,
		$store: { state: { vender: { moneda_id: 1, valor_dolar: 1000, cotizacion_por_articulo_disponible: false } } },
		owner: { cotizar_precios_en_dolares: 0 },
		solo_lista_precio_final: false,
		price_type_vender: { id: LISTA },
		hasExtencion: slug => slug === 'ventas_en_dolares',
	}
	assert.equal(contexto.aplicar_tipos_de_precio(articulo_sin_filas(false), 99), 200, 'Sin la clave price_type_monedas.')
	assert.equal(contexto.aplicar_tipos_de_precio(articulo_sin_filas(true), 99), 200, 'Con price_type_monedas vacío.')
})

test('CA14 con filas por moneda para la lista, esa fila sigue mandando (no cambia lo de hoy)', () => {
	const generals = cargar('mixins/generals.js', { moment: () => ({}) }).default
	const contexto = {
		...generals.methods,
		$store: { state: { vender: { moneda_id: 2, valor_dolar: 1000, cotizacion_por_articulo_disponible: false } } },
		owner: { cotizar_precios_en_dolares: 0 },
		solo_lista_precio_final: false,
		price_type_vender: { id: LISTA },
		hasExtencion: slug => slug === 'ventas_en_dolares',
	}
	const articulo = articulo_sin_filas(false)
	articulo.price_type_monedas = [
		{ price_type_id: LISTA, moneda_id: 1, final_price: 200000 },
		{ price_type_id: LISTA, moneda_id: 2, final_price: 200 },
	]
	assert.equal(contexto.aplicar_tipos_de_precio(articulo, 99), 200)
})

test('CA14 el buscador de Vender muestra el precio de la pivot cuando el artículo no tiene filas por moneda', () => {
	const funciones = cargar_tolerante('mixins/model_functions.js').default
	const metodos = funciones.methods
	const contexto = {
		hasExtencion: slug => slug === 'ventas_en_dolares',
		price: valor => '$' + valor,
	}
	const resultado = metodos.get_price_type_price_in_search_modal.call(contexto, articulo_sin_filas(false), { key: 'price_type_' + LISTA })
	assert.equal(resultado, '$200', 'Con flag y sin filas por moneda cae a la pivot y no a vacío.')
	const resultado_vacio = metodos.get_price_type_price_in_search_modal.call(contexto, articulo_sin_filas(true), { key: 'price_type_' + LISTA })
	assert.equal(resultado_vacio, '$200')
})

test('CA14 el listado (get_price_type_price) no tira con price_type_monedas undefined y muestra la pivot', () => {
	const mixin = cargar_tolerante('mixins/listado/payment_method_discounts_addresses_columns.js').default
	const contexto = {
		hasExtencion: slug => slug === 'ventas_en_dolares',
		price: valor => '$' + valor,
	}
	let resultado
	assert.doesNotThrow(() => {
		resultado = mixin.methods.get_price_type_price.call(contexto, articulo_sin_filas(false), { id: LISTA })
	}, 'price_type_monedas undefined no puede romper el listado.')
	assert.equal(resultado, '$200')
	assert.equal(mixin.methods.get_price_type_price.call(contexto, articulo_sin_filas(true), { id: LISTA }), '$200')
})

// ---------------------------------------------------------------------------------------------------------
// Tour del listado
// ---------------------------------------------------------------------------------------------------------

test('el guion s1-listado nombra la configuración «Vendo en dólares» y no la extensión ventas_en_dolares como precondición', () => {
	const fuente = fs.readFileSync(path.join(raiz_src, 'tours/guiones/s1-listado.js'), 'utf8')
	assert.ok(fuente.includes('Vendo en dólares'), 'Las precondiciones de los clips 1.3 y 1.5 hablan de la configuración.')
	assert.ok(!/Con `ventas_en_dolares` prendida/.test(fuente), 'Ya no es una extensión que se prende.')
})
