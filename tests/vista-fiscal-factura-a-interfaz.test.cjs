// Ajuste de interfaz del resumen de IVA de Factura A (misión soporte-t205-m75, ticket #205), lado SPA.
//
//  UI-1  el componente tiene su bloque <style> cerrado y con contenido: sin `</style>` el parser de
//        Vue lo ve vacío y el resumen se dibuja sin estilos (rótulo e importe pegados, 404 px de ancho).
//  UI-2  cada fila es una tablita: rótulo a la izquierda, importe a la derecha (flex + space-between).
//  UI-3  en pantallas chicas (<= 767 px) el bloque se acota para leerse entero dentro del scroll de la barra.
//  UI-4  la fila «La factura sale por…» sólo aparece si la diferencia supera $0,01, con tolerancia de
//        punto flotante (5316,07 - 5316,06 da 0,010000000000218 y NO debe mostrarse).
//
// No modifica los tests de aceptación (c6ee70c5, 4165fcbd): tiene su propio armado mínimo del componente.
// Ejecutar con: node --test tests/vista-fiscal-factura-a-interfaz.test.cjs
const { test, mock } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const compilador = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_COMPONENTE = 'components/vender/components/stage-2/ResumenFiscalFacturaA.vue'
const ARCHIVO_COMPONENTE = path.join(__dirname, '..', 'src', RUTA_COMPONENTE)
const DEBOUNCE_MS = 400

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.ignoredElements = [/^b-/]
Vue.config.warnHandler = function() {}

Vue.mixin({
	methods: {
		can() { return true },
		get_models_by_id() { return [] },
	},
})

/** Espera microtasks pendientes y el nextTick de Vue. */
function liberar() {
	return new Promise(resolver => setImmediate(resolver)).then(() => Vue.nextTick())
}

/** Avanza el reloj falso (debounce) después de dejar correr los watchers. */
function avanzar(ms) {
	return liberar().then(() => {
		mock.timers.tick(ms)
		return liberar()
	})
}

/** Devuelve el contenido del bloque <style> del componente tal como lo ve el compilador de Vue. */
function estilo_del_componente() {
	const partes = compilador.parseComponent(fs.readFileSync(ARCHIVO_COMPONENTE, 'utf8'))
	assert.equal(partes.styles.length, 1, 'el componente debe tener un bloque <style>')
	return partes.styles[0]
}

test('UI-1 el bloque <style> está cerrado y no queda vacío para el compilador de Vue', () => {
	const estilo = estilo_del_componente()
	assert.ok(estilo.content.trim().length > 0, 'el <style> llegó vacío: falta el </style> de cierre')
	assert.match(estilo.content, /\.resumen-fiscal__fila/)
})

test('UI-1 el SASS del componente compila (un comentario multilínea mal indentado rompe el build)', () => {
	const sass = require('sass')
	const css = sass.renderSync({ data: estilo_del_componente().content, indentedSyntax: true }).css.toString()
	assert.match(css, /\.resumen-fiscal__fila\s*\{/)
	assert.doesNotMatch(estilo_del_componente().content, /^ +\S/m, 'el SASS se indenta sólo con tabs')
})

test('UI-2 cada fila es una tablita: flex con el rótulo a la izquierda y el importe a la derecha', () => {
	const css = estilo_del_componente().content
	const regla = css.match(/^\.resumen-fiscal__fila\s*\n((?:\t[^\n]*\n?)+)/m)
	assert.ok(regla, 'falta la regla de .resumen-fiscal__fila')
	assert.match(regla[1], /display:\s*flex/)
	assert.match(regla[1], /justify-content:\s*space-between/)
	assert.match(regla[1], /gap:\s*\d+px/, 'rótulo e importe llevan separación')
	// El importe se alinea a la derecha entre filas.
	assert.match(css, /\.resumen-fiscal__monto\s*\n(?:\t[^\n]*\n)*?\t(?:text-align:\s*right|margin-left:\s*auto)/)
})

test('UI-3 en pantallas chicas el bloque se acota al ancho disponible para leerse entero', () => {
	const css = estilo_del_componente().content
	assert.match(css, /@media[^\n]*max-width:\s*767px/, 'falta el ajuste para teléfono')
	const media = css.slice(css.search(/@media[^\n]*max-width:\s*767px/))
	assert.match(media, /max-width:\s*calc\(100vw/, 'el bloque no puede ser más ancho que la pantalla')
})

/** Monta el componente real con un axios falso que contesta `ok` con la diferencia indicada. */
function montar(diferencia) {
	const axios_modulo = {
		__esModule: true,
		default: {
			post(url, payload) {
				return Promise.resolve({ data: {
					estado: 'ok', secuencia: payload.secuencia, motivos: [],
					importes: {
						subtotal_sin_iva: 4579.99, iva_total: 736.08, total: 5316.07,
						alicuotas: [{ clave: '21', porcentaje: 21, etiqueta: '21', base_imponible: 3083.1, iva: 647.45 }],
					},
					diferencia_con_la_venta: diferencia,
				} })
			},
		},
	}
	const estado = Vue.observable({
		vender: {
			items: [{ id: 10, name: 'Martillo', is_article: true, amount: 1, price_vender: 1210, iva: { percentage: '21' } }],
			client: { id: 45 }, afip_information_id: 3, afip_tipo_comprobante_id: 1,
			discounts_in_services: 1, surchages_in_services: 1, descuento: 0, moneda_id: 1, valor_dolar: null,
			total: 1210, forzar_total_monto: null, to_check: 0, puntos_canjeados: 0, descuento_puntos: 0,
			discounts_id: [], surchages_id: [],
		},
		discount: { models: [] }, surchage: { models: [] }, auth: { user: { id: 1 } },
	})
	const getters = {}
	Object.defineProperty(getters, 'vender/previus_sales/editando_venta_previa', { enumerable: true, get() { return false } })
	Object.defineProperty(getters, 'vender/recargos_en_precios_efectivos', { enumerable: true, get() { return 0 } })
	Object.defineProperty(getters, 'vender/descuentos_en_precios_efectivos', { enumerable: true, get() { return false } })
	const store_falso = { state: estado, getters: getters, commit() {}, dispatch() { return Promise.resolve() } }
	const componente = cargar(RUTA_COMPONENTE, { axios: axios_modulo }).default
	const vm = new (Vue.extend(componente))({
		beforeCreate() { this.$store = store_falso },
		computed: { owner() { return { vender_factura_a_iva_summary: 1 } } },
	})
	vm.$mount()
	return vm
}

/** Monta, deja correr el debounce y la respuesta, y dice si se dibujó la fila de diferencia. */
function hay_fila_de_diferencia(diferencia) {
	mock.timers.reset()
	mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 })
	const vm = montar(diferencia)
	return avanzar(DEBOUNCE_MS).then(() => liberar()).then(() => {
		// Sin DOM real: se recorre el árbol de vnodes (como en los tests de aceptación).
		const todos = []
		;(function recorrer(vnode) {
			if (!vnode) return
			todos.push(vnode)
			;(vnode.children || []).forEach(recorrer)
		})(vm._vnode)
		const atributos = vnode => (vnode.data && vnode.data.attrs) || {}
		const raiz = todos.find(vnode => atributos(vnode)['data-testid'] === 'resumen-fiscal-factura-a')
		assert.equal(atributos(raiz)['data-estado'], 'ok')
		const hay = todos.some(vnode => atributos(vnode)['data-testid'] === 'resumen-fiscal-diferencia')
		vm.$destroy()
		mock.timers.reset()
		return hay
	}, error => {
		vm.$destroy()
		mock.timers.reset()
		throw error
	})
}

test('UI-4 una diferencia de $0,01 (con ruido de punto flotante) no muestra la fila', () => {
	return hay_fila_de_diferencia(5316.07 - 5316.06).then(hay => {
		assert.equal(hay, false, 'exactamente un centavo no alcanza: tiene que ser MÁS de $0,01')
	})
})

test('UI-4 una diferencia de -$0,01 tampoco muestra la fila', () => {
	return hay_fila_de_diferencia(-0.01).then(hay => assert.equal(hay, false))
})

test('UI-4 una diferencia de $0,02 sí muestra la fila', () => {
	return hay_fila_de_diferencia(0.02).then(hay => assert.equal(hay, true))
})
