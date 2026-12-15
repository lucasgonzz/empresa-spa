// Aceptación de la misión soporte-t205-m75 (ticket #205, Doblep Herrajes), lado SPA, parte COMPONENTE:
// src/components/vender/components/stage-2/ResumenFiscalFacturaA.vue (PLAN §2.3).
//
// Qué cubre:
//  CA15  con la opción apagada (o sin Factura A, sin facturación o editando una venta previa) el componente no dibuja
//        nada y no hace peticiones, aunque cambie la venta.
//  CA17  debounce de 400 ms (tres cambios, una consulta); respuesta vieja que llega después de la nueva se descarta;
//        mientras hay consulta pendiente los importes previos no son vigentes; una respuesta con la firma ya cambiada
//        se descarta.
//  CA18  pasar a otro comprobante o a sin facturación con una consulta en vuelo oculta el resumen y la respuesta que
//        llega después no se muestra; volver a Factura A dispara una consulta nueva.
//  CA19  estados calculando / actualizando / ok / vacio / faltan_datos / no_disponible / error y renglones a mostrar.
//
// El componente se carga REAL con el mismo mecanismo de los otros tests node (tests/helpers/cargar_modulo_esm.cjs),
// con un axios falso de promesas controladas y un store falso reactivo. El render se inspecciona como árbol de vnodes
// (sin DOM), igual que tests/aviso-precio-compras.test.cjs. Los timers (debounce) se controlan con mock.timers.
//
// Estado esperado ANTES de implementar: todo falla porque ResumenFiscalFacturaA.vue y utils/vista_fiscal_factura_a.js
// todavía no existen.
//
// Ejecutar con: node --test tests/vista-fiscal-factura-a-componente.test.cjs
const { test, mock } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
// Rutas (relativas a src/) del componente bajo prueba y del util puro del que depende.
const RUTA_COMPONENTE = 'components/vender/components/stage-2/ResumenFiscalFacturaA.vue'
const RUTA_UTIL = 'utils/vista_fiscal_factura_a.js'
// Endpoint del PLAN §2.4.
const URL_ENDPOINT = '/api/sale-fiscal-preview'
// Debounce del PLAN §2.3.
const DEBOUNCE_MS = 400

// ---------------------------------------------------------------- entorno de Vue sin DOM

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.ignoredElements = [/^b-/]
Vue.config.warnHandler = function() {}

// Errores que Vue atrapa dentro de render, watchers y hooks: cada test verifica que no hubo ninguno.
let errores_de_vue = []
Vue.config.errorHandler = function(error) { errores_de_vue.push(error) }

// Mixin global equivalente al de common-vue/mixins/generals.js: el componente puede resolver los modelos elegidos
// (descuentos y recargos) como lo hace el resto de Vender.
Vue.mixin({
	methods: {
		can() { return true },
		get_models_by_id(model_name, models_id) {
			const models = []
			;(models_id || []).forEach(model_id => {
				const encontrado = this.$store.state[model_name].models.find(model => model.id == model_id)
				if (typeof encontrado !== 'undefined') models.push(encontrado)
			})
			return models
		},
	},
})

// ---------------------------------------------------------------- fixtures

/** Espera a que corran los microtasks pendientes (promesas del axios falso y el nextTick de Vue). */
function liberar() {
	return new Promise(resolver => setImmediate(resolver)).then(() => Vue.nextTick())
}

/** Un artículo con IVA 21 como el que deja Vender en state.items. */
function articulo(cambios) {
	return Object.assign({
		id: 10, name: 'Martillo 21', is_article: true, amount: 2, price_vender: 1210, discount: null,
		iva_id: 2, iva: { id: 2, percentage: '21' }, article_variant_id: 0,
	}, cambios || {})
}

/** Importes de E1 del PLAN §6 (varias alícuotas, exento y no gravado). */
function importes_e1() {
	return {
		neto_gravado: 2800, no_gravado: 300, exento: 500, subtotal_sin_iva: 3600,
		alicuotas: [
			{ clave: '21', porcentaje: 21, etiqueta: '21', base_imponible: 2000, iva: 420 },
			{ clave: '10.5', porcentaje: 10.5, etiqueta: '10,5', base_imponible: 800, iva: 84 },
		],
		iva_total: 504, total: 4104,
	}
}

/** Importes distintos de E1 (CA5: Martillo x3 sin Tornillo) para distinguir una respuesta de otra. */
function importes_ca5() {
	return {
		neto_gravado: 3000, no_gravado: 300, exento: 500, subtotal_sin_iva: 3800,
		alicuotas: [{ clave: '21', porcentaje: 21, etiqueta: '21', base_imponible: 3000, iva: 630 }],
		iva_total: 630, total: 4430,
	}
}

/** Respuesta 200 `ok` del endpoint para una consulta dada. */
function respuesta_ok(consulta, importes, diferencia) {
	return { data: { estado: 'ok', secuencia: consulta.payload.secuencia, motivos: [], importes: importes, diferencia_con_la_venta: diferencia || 0 } }
}

/** Respuesta 200 con un estado sin importes (vacio, faltan_datos, no_disponible). */
function respuesta_sin_importes(consulta, estado, motivos) {
	return { data: { estado: estado, secuencia: consulta.payload.secuencia, motivos: motivos || [], importes: null } }
}

// ---------------------------------------------------------------- armado del componente

/**
 * Monta el componente real con un store falso reactivo y un axios falso de promesas controladas.
 *
 * @param {object} [opciones] opcion (valor de owner.vender_factura_a_iva_summary), tipo, punto_de_venta, items, editando.
 * @returns {object} vm, consultas (pedidos hechos al axios falso), setters del estado y utilidades de render.
 */
function montar(opciones) {
	const config = Object.assign({ opcion: 1, tipo: 1, punto_de_venta: 3, items: [articulo()], editando: false }, opciones || {})

	// Axios falso: cada post queda pendiente hasta que el test lo resuelva o rechace, en el orden que quiera.
	const consultas = []
	const axios_falso = {
		post(url, payload) {
			const consulta = { url: url, payload: JSON.parse(JSON.stringify(payload)) }
			consulta.promesa = new Promise((resolver, rechazar) => {
				consulta.resolver = resolver
				consulta.rechazar = rechazar
			})
			consultas.push(consulta)
			return consulta.promesa
		},
	}
	const axios_modulo = { __esModule: true, default: axios_falso }

	// Estado reactivo de Vender (state.vender) más las listas de descuentos y recargos.
	const estado = Vue.observable({
		vender: {
			items: config.items,
			client: { id: 45, name: 'Cliente RI' },
			afip_information_id: config.punto_de_venta,
			afip_tipo_comprobante_id: config.tipo,
			discounts_id: [], surchages_id: [],
			discounts_in_services: 1, surchages_in_services: 1,
			aplicar_descuentos_directo_a_items: 0, aplicar_recargos_directo_a_items: 0,
			descuento: 0, moneda_id: 1, valor_dolar: null, total: 4104,
			forzar_total_monto: null, puntos_canjeados: null, to_check: 0,
		},
		discount: { models: [] },
		surchage: { models: [] },
		auth: { user: { id: 1 } },
	})
	// Datos sueltos que el componente lee de afuera: la opción del dueño y si se edita una venta previa.
	const afuera = Vue.observable({ owner: { vender_factura_a_iva_summary: config.opcion }, editando: config.editando })

	// Getters del store de Vender, con los nombres reales (store/vender/vender.js y previus_sales.js).
	const getters = {}
	Object.defineProperty(getters, 'vender/previus_sales/editando_venta_previa', { enumerable: true, get() { return afuera.editando } })
	Object.defineProperty(getters, 'vender/recargos_en_precios_efectivos', { enumerable: true, get() { return estado.vender.aplicar_recargos_directo_a_items } })
	Object.defineProperty(getters, 'vender/descuentos_en_precios_efectivos', { enumerable: true, get() { return !!estado.vender.aplicar_descuentos_directo_a_items } })
	// Commits registrados: el resumen NO usa el indicador global de carga (PLAN §2.1 punto 6).
	const commits = []
	const store_falso = { state: estado, getters: getters, commit(tipo, valor) { commits.push({ tipo: tipo, valor: valor }) }, dispatch() { return Promise.resolve() } }

	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_COMPONENTE)), 'no existe el archivo src/' + RUTA_COMPONENTE)
	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_UTIL)), 'no existe el archivo src/' + RUTA_UTIL)
	const componente = cargar(RUTA_COMPONENTE, { axios: axios_modulo }).default
	const Constructor = Vue.extend(componente)
	const vm = new Constructor({
		beforeCreate() { this.$store = store_falso },
		computed: { owner() { return afuera.owner } },
	})
	vm.$mount()

	return {
		vm: vm,
		consultas: consultas,
		commits: commits,
		// Setters del estado de Vender que tocan los tests.
		set_tipo(valor) { estado.vender.afip_tipo_comprobante_id = valor },
		set_punto_de_venta(valor) { estado.vender.afip_information_id = valor },
		set_items(valor) { estado.vender.items = valor },
		set_opcion(valor) { afuera.owner = { vender_factura_a_iva_summary: valor } },
		set_editando(valor) { afuera.editando = valor },
		// Árbol de vnodes actual del componente.
		arbol() { return vm._render() },
	}
}

/** Todos los vnodes del árbol, incluida la raíz. */
function vnodes(raiz_del_arbol, acumulado) {
	acumulado = acumulado || []
	if (raiz_del_arbol && typeof raiz_del_arbol === 'object') {
		acumulado.push(raiz_del_arbol)
		;(raiz_del_arbol.children || []).forEach(hijo => vnodes(hijo, acumulado))
	}
	return acumulado
}

/** Texto visible de un vnode y de todo lo que tiene adentro, con espacios colapsados. */
function texto(vnode) {
	function recorrer(actual) {
		if (!actual) return ''
		if (typeof actual === 'string') return actual
		if (actual.text !== undefined) return actual.text
		let acumulado = ''
		;(actual.children || []).forEach(hijo => { acumulado += ' ' + recorrer(hijo) })
		return acumulado
	}
	return recorrer(vnode).replace(/\s+/g, ' ').trim()
}

/** Atributos de un vnode (data.attrs) o {}. */
function atributos(vnode) {
	return (vnode && vnode.data && vnode.data.attrs) || {}
}

/** El vnode con ese data-testid (o undefined). */
function por_testid(entorno, testid) {
	return vnodes(entorno.arbol()).find(vnode => atributos(vnode)['data-testid'] === testid)
}

/** True si el componente dibuja algo (la raíz no es un comentario vacío de v-if). */
function dibuja_algo(entorno) {
	const arbol = entorno.arbol()
	return !!(arbol && arbol.tag)
}

/** data-estado de la raíz (calculando, actualizando, ok, vacio, faltan_datos, no_disponible, error) o null si no dibuja. */
function estado_de(entorno) {
	const raiz_del_resumen = por_testid(entorno, 'resumen-fiscal-factura-a')
	return raiz_del_resumen ? String(atributos(raiz_del_resumen)['data-estado']) : null
}

/** Texto visible del resumen entero (cadena vacía si no dibuja). */
function texto_del_resumen(entorno) {
	return dibuja_algo(entorno) ? texto(entorno.arbol()) : ''
}

/**
 * Avanza los timers falsos y deja correr las promesas. Primero libera los microtasks pendientes: los watchers de Vue
 * corren en el nextTick y son los que programan el debounce, así que el reloj tiene que avanzar DESPUÉS de eso.
 */
function avanzar(ms) {
	return liberar().then(() => {
		mock.timers.tick(ms)
		return liberar()
	})
}

/** Prende los timers falsos (debounce) y la fecha falsa; devuelve la función que los apaga. */
function relojes_falsos() {
	// Si un test anterior falló antes de cerrar, los timers podrían seguir prendidos: se parte siempre de cero.
	mock.timers.reset()
	mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 })
	return function apagar() { mock.timers.reset() }
}

/** Cierra un test: destruye el componente, apaga los timers y verifica que Vue no atrapó errores. */
function cerrar(entorno, apagar) {
	if (entorno) entorno.vm.$destroy()
	if (apagar) apagar()
	const errores = errores_de_vue
	errores_de_vue = []
	assert.deepEqual(errores.map(error => String(error && error.message)), [], 'Vue no debe atrapar errores')
}

/** Monta con Factura A, deja pasar el debounce y devuelve el entorno con la primera consulta ya enviada. */
function montar_con_primera_consulta(opciones) {
	const entorno = montar(opciones)
	return avanzar(DEBOUNCE_MS).then(() => {
		assert.equal(entorno.consultas.length, 1, 'al montar con Factura A se hace una consulta tras el debounce')
		return entorno
	})
}

// ---------------------------------------------------------------- CA15: apagada no dibuja ni consulta

test('CA15 opción apagada: no dibuja nada y no hace peticiones aunque cambie la venta', () => {
	const apagar = relojes_falsos()
	const entorno = montar({ opcion: 0 })
	return liberar().then(() => {
		assert.equal(dibuja_algo(entorno), false, 'apagada no dibuja')
		// Cambios de ítems, de cantidades y de comprobante: tampoco consultan.
		entorno.set_items([articulo({ amount: 3 })])
		return avanzar(DEBOUNCE_MS * 3)
	}).then(() => {
		entorno.set_tipo(5)
		return avanzar(DEBOUNCE_MS * 3)
	}).then(() => {
		assert.equal(entorno.consultas.length, 0, 'ninguna petición con la opción apagada')
		assert.equal(dibuja_algo(entorno), false)
		cerrar(entorno, apagar)
	})
})

test('CA15 opción ausente (dueño sin la columna) se comporta como apagada', () => {
	const apagar = relojes_falsos()
	const entorno = montar({ opcion: undefined })
	return avanzar(DEBOUNCE_MS * 2).then(() => {
		assert.equal(dibuja_algo(entorno), false)
		assert.equal(entorno.consultas.length, 0)
		cerrar(entorno, apagar)
	})
})

test('CA15 con opción activa pero otro comprobante (B, C, M) no dibuja ni consulta', () => {
	const apagar = relojes_falsos()
	const entorno = montar({ tipo: 2 })
	let tipos_pendientes = [3, 4, 6]
	function siguiente() {
		if (!tipos_pendientes.length) return Promise.resolve()
		entorno.set_tipo(tipos_pendientes.shift())
		return avanzar(DEBOUNCE_MS * 2).then(() => {
			assert.equal(dibuja_algo(entorno), false)
			return siguiente()
		})
	}
	return avanzar(DEBOUNCE_MS * 2).then(siguiente).then(() => {
		assert.equal(dibuja_algo(entorno), false)
		assert.equal(entorno.consultas.length, 0)
		cerrar(entorno, apagar)
	})
})

test('CA15 sin facturación (punto de venta 0) no dibuja ni consulta', () => {
	const apagar = relojes_falsos()
	const entorno = montar({ punto_de_venta: 0 })
	return avanzar(DEBOUNCE_MS * 2).then(() => {
		assert.equal(dibuja_algo(entorno), false)
		assert.equal(entorno.consultas.length, 0)
		cerrar(entorno, apagar)
	})
})

test('CA15 editando una venta previa no dibuja ni consulta', () => {
	const apagar = relojes_falsos()
	const entorno = montar({ editando: true })
	return avanzar(DEBOUNCE_MS * 2).then(() => {
		assert.equal(dibuja_algo(entorno), false)
		assert.equal(entorno.consultas.length, 0)
		cerrar(entorno, apagar)
	})
})

test('CA15 opción activa + Factura A: dibuja el resumen con su data-testid y pide a /api/sale-fiscal-preview', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		assert.equal(dibuja_algo(entorno), true)
		assert.ok(por_testid(entorno, 'resumen-fiscal-factura-a'), 'raíz con data-testid="resumen-fiscal-factura-a"')
		assert.equal(entorno.consultas[0].url, URL_ENDPOINT)
		cerrar(entorno, apagar)
	})
})

test('CA15 la consulta lleva secuencia, el tipo de comprobante, el punto de venta y los ítems en lista blanca', () => {
	const apagar = relojes_falsos()
	const item = articulo({ images: [{ hosting_url: 'x' }], provider: { id: 1 } })
	return montar_con_primera_consulta({ items: [item], tipo: 5 }).then(entorno => {
		const payload = entorno.consultas[0].payload
		assert.equal(typeof payload.secuencia, 'number')
		assert.equal(payload.afip_tipo_comprobante_id, 5)
		assert.equal(payload.afip_information_id, 3)
		assert.equal(payload.client_id, 45)
		assert.equal(payload.items.length, 1)
		assert.equal(payload.items[0].id, 10)
		assert.equal(payload.items[0].amount, 2)
		assert.equal(Object.prototype.hasOwnProperty.call(payload.items[0], 'images'), false)
		assert.equal(Object.prototype.hasOwnProperty.call(payload.items[0], 'provider'), false)
		cerrar(entorno, apagar)
	})
})

test('CA15 el resumen no usa el indicador global de carga (auth/setLoading)', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
		return liberar().then(() => {
			const usos = entorno.commits.filter(commit => /^auth\/set(Loading|Message)$/.test(commit.tipo))
			assert.deepEqual(usos, [], 'sin overlay global mientras el vendedor tipea')
			cerrar(entorno, apagar)
		})
	})
})

// ---------------------------------------------------------------- CA17: cambios rápidos y respuestas fuera de orden

test('CA17 debounce: tres cambios en menos de 400 ms producen UNA consulta', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
		return liberar().then(() => {
			entorno.set_items([articulo({ amount: 3 })])
			return avanzar(100)
		}).then(() => {
			entorno.set_items([articulo({ amount: 4 })])
			return avanzar(100)
		}).then(() => {
			entorno.set_items([articulo({ amount: 5 })])
			return avanzar(DEBOUNCE_MS - 50)
		}).then(() => {
			assert.equal(entorno.consultas.length, 1, 'todavía no pasó el debounce desde el último cambio')
			return avanzar(50)
		}).then(() => {
			assert.equal(entorno.consultas.length, 2, 'una sola consulta nueva por los tres cambios')
			assert.equal(entorno.consultas[1].payload.items[0].amount, 5, 'la consulta lleva el último estado')
			cerrar(entorno, apagar)
		})
	})
})

test('CA17 la secuencia crece en cada consulta', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.set_items([articulo({ amount: 3 })])
		return avanzar(DEBOUNCE_MS).then(() => {
			assert.equal(entorno.consultas.length, 2)
			assert.ok(entorno.consultas[1].payload.secuencia > entorno.consultas[0].payload.secuencia)
			cerrar(entorno, apagar)
		})
	})
})

test('CA17 la respuesta vieja que llega DESPUÉS de la nueva se descarta', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.set_items([articulo({ amount: 3 })])
		return avanzar(DEBOUNCE_MS).then(() => {
			assert.equal(entorno.consultas.length, 2)
			// Llega primero la nueva (importes de CA5) y recién después la vieja (importes de E1).
			entorno.consultas[1].resolver(respuesta_ok(entorno.consultas[1], importes_ca5()))
			return liberar()
		}).then(() => {
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(atributos(por_testid(entorno, 'resumen-fiscal-total'))['data-monto'], 4430)
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(atributos(por_testid(entorno, 'resumen-fiscal-total'))['data-monto'], 4430, 'la vieja no pisa a la nueva')
			assert.equal(atributos(por_testid(entorno, 'resumen-fiscal-subtotal'))['data-monto'], 3800)
			cerrar(entorno, apagar)
		})
	})
})

test('CA17 la respuesta vieja que llega ANTES de la nueva no se muestra como vigente', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.set_items([articulo({ amount: 3 })])
		return avanzar(DEBOUNCE_MS).then(() => {
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			// La nueva sigue en vuelo: no hay importes vigentes y la vieja no se presenta como actual.
			assert.notEqual(estado_de(entorno), 'ok')
			assert.equal(por_testid(entorno, 'resumen-fiscal-total') === undefined
				|| atributos(por_testid(entorno, 'resumen-fiscal-factura-a'))['data-vigente'] === '0'
				|| atributos(por_testid(entorno, 'resumen-fiscal-factura-a'))['data-vigente'] === 0, true)
			entorno.consultas[1].resolver(respuesta_ok(entorno.consultas[1], importes_ca5()))
			return liberar()
		}).then(() => {
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(atributos(por_testid(entorno, 'resumen-fiscal-total'))['data-monto'], 4430)
			cerrar(entorno, apagar)
		})
	})
})

test('CA17 pendiente no es vigente: el cambio marca los importes previos como no vigentes al instante', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
		return liberar().then(() => {
			const raiz_ok = por_testid(entorno, 'resumen-fiscal-factura-a')
			assert.equal(atributos(raiz_ok)['data-estado'], 'ok')
			assert.equal(String(atributos(raiz_ok)['data-vigente']), '1')
			// El vendedor cambia una cantidad: aunque falten 400 ms para consultar, lo que se ve ya no es vigente.
			entorno.set_items([articulo({ amount: 3 })])
			return liberar()
		}).then(() => {
			const raiz_actualizando = por_testid(entorno, 'resumen-fiscal-factura-a')
			assert.equal(atributos(raiz_actualizando)['data-estado'], 'actualizando')
			assert.equal(String(atributos(raiz_actualizando)['data-vigente']), '0')
			assert.equal(String(atributos(raiz_actualizando)['aria-busy']), 'true')
			assert.match(texto_del_resumen(entorno), /Actualizando/)
			// Los importes previos siguen a la vista, pero marcados como no vigentes (en gris por estilo).
			assert.equal(atributos(por_testid(entorno, 'resumen-fiscal-total'))['data-monto'], 4104)
			return avanzar(DEBOUNCE_MS)
		}).then(() => {
			// Con la consulta ya enviada y sin responder sigue sin ser vigente.
			assert.equal(entorno.consultas.length, 2)
			assert.equal(estado_de(entorno), 'actualizando')
			assert.equal(String(atributos(por_testid(entorno, 'resumen-fiscal-factura-a'))['data-vigente']), '0')
			cerrar(entorno, apagar)
		})
	})
})

test('CA17 firma cambiada: una respuesta de un borrador que ya no es el actual se descarta', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		// Con la consulta 1 en vuelo el vendedor cambia la cantidad, pero todavía no venció el debounce
		// (no hay secuencia nueva): la respuesta llega con la secuencia vigente pero con la firma vieja.
		entorno.set_items([articulo({ amount: 9 })])
		return liberar().then(() => {
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			assert.notEqual(estado_de(entorno), 'ok', 'no se presenta como vigente un importe de otro borrador')
			assert.equal(por_testid(entorno, 'resumen-fiscal-total'), undefined, 'ni se muestran sus importes')
			return avanzar(DEBOUNCE_MS)
		}).then(() => {
			assert.equal(entorno.consultas.length, 2, 'se consulta el borrador actual')
			assert.equal(entorno.consultas[1].payload.items[0].amount, 9)
			cerrar(entorno, apagar)
		})
	})
})

test('CA17 un cambio que no altera la venta (mismo borrador) no dispara otra consulta', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
		return liberar().then(() => {
			// Se reasigna una copia idéntica de los ítems: la firma no cambia.
			entorno.set_items([articulo()])
			return avanzar(DEBOUNCE_MS * 2)
		}).then(() => {
			assert.equal(entorno.consultas.length, 1)
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(String(atributos(por_testid(entorno, 'resumen-fiscal-factura-a'))['data-vigente']), '1')
			cerrar(entorno, apagar)
		})
	})
})

// ---------------------------------------------------------------- CA18: cambio de comprobante o sin facturación

test('CA18 pasar a Factura B con una consulta en vuelo oculta el resumen y la respuesta tardía no se muestra', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		assert.equal(dibuja_algo(entorno), true)
		entorno.set_tipo(2)
		return liberar().then(() => {
			assert.equal(dibuja_algo(entorno), false, 'con Factura B se oculta')
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			assert.equal(dibuja_algo(entorno), false, 'la respuesta tardía no reaparece')
			assert.equal(entorno.consultas.length, 1, 'no se consulta con Factura B')
			cerrar(entorno, apagar)
		})
	})
})

test('CA18 pasar a sin facturación con una consulta en vuelo oculta el resumen', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.set_punto_de_venta(0)
		return liberar().then(() => {
			assert.equal(dibuja_algo(entorno), false)
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			assert.equal(dibuja_algo(entorno), false)
			return avanzar(DEBOUNCE_MS * 2)
		}).then(() => {
			assert.equal(entorno.consultas.length, 1)
			cerrar(entorno, apagar)
		})
	})
})

test('CA18 volver a Factura A dispara una consulta nueva y la respuesta vieja no se muestra', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.set_tipo(2)
		return liberar().then(() => {
			entorno.set_tipo(1)
			return avanzar(DEBOUNCE_MS)
		}).then(() => {
			assert.equal(entorno.consultas.length, 2, 'volver a A consulta de nuevo')
			assert.equal(dibuja_algo(entorno), true)
			// La respuesta de la consulta anterior al cambio llega ahora: se descarta.
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			assert.notEqual(estado_de(entorno), 'ok', 'no se pinta lo viejo como actual')
			assert.equal(estado_de(entorno), 'calculando')
			entorno.consultas[1].resolver(respuesta_ok(entorno.consultas[1], importes_ca5()))
			return liberar()
		}).then(() => {
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(atributos(por_testid(entorno, 'resumen-fiscal-total'))['data-monto'], 4430)
			cerrar(entorno, apagar)
		})
	})
})

test('CA18 si la opción se apaga con una consulta en vuelo, se oculta y la respuesta no reaparece', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.set_opcion(0)
		return liberar().then(() => {
			assert.equal(dibuja_algo(entorno), false)
			entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
			return liberar()
		}).then(() => {
			assert.equal(dibuja_algo(entorno), false)
			cerrar(entorno, apagar)
		})
	})
})

// ---------------------------------------------------------------- CA19: estados visibles

test('CA19 estado calculando: sin importes previos muestra «Calculando IVA…» y ningún importe', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		assert.equal(estado_de(entorno), 'calculando')
		assert.match(texto_del_resumen(entorno), /Calculando IVA/)
		assert.equal(por_testid(entorno, 'resumen-fiscal-total'), undefined)
		assert.equal(por_testid(entorno, 'resumen-fiscal-subtotal'), undefined)
		cerrar(entorno, apagar)
	})
})

test('CA19 estado ok: subtotal sin IVA, una fila por alícuota con IVA y total con IVA, con los montos de la respuesta', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
		return liberar().then(() => {
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(String(atributos(por_testid(entorno, 'resumen-fiscal-factura-a'))['data-vigente']), '1')

			const subtotal = por_testid(entorno, 'resumen-fiscal-subtotal')
			assert.ok(subtotal, 'fila de subtotal')
			assert.equal(atributos(subtotal)['data-monto'], 3600)
			assert.match(texto(subtotal), /Subtotal sin IVA/)
			assert.match(texto(subtotal), /3\.600,00/)

			const iva_21 = por_testid(entorno, 'resumen-fiscal-iva-21')
			assert.ok(iva_21, 'fila de IVA 21')
			assert.equal(atributos(iva_21)['data-monto'], 420)
			assert.match(texto(iva_21), /IVA 21\s?%/)

			const iva_105 = por_testid(entorno, 'resumen-fiscal-iva-10.5')
			assert.ok(iva_105, 'fila de IVA 10,5')
			assert.equal(atributos(iva_105)['data-monto'], 84)
			assert.match(texto(iva_105), /IVA 10,5\s?%/)

			const total = por_testid(entorno, 'resumen-fiscal-total')
			assert.ok(total, 'fila de total con IVA')
			assert.equal(atributos(total)['data-monto'], 4104)
			assert.match(texto(total), /Total con IVA/)
			assert.match(texto(total), /4\.104,00/)

			// El estado ok es un resumen limpio: sin rótulo de actualización ni de error.
			assert.doesNotMatch(texto_del_resumen(entorno), /Actualizando|No se pudo calcular|Calculando/)
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 fila de diferencia: aparece con diferencia_con_la_venta distinta de 0 y no con 0', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1(), 0))
		return liberar().then(() => {
			assert.equal(estado_de(entorno), 'ok')
			assert.equal(por_testid(entorno, 'resumen-fiscal-diferencia'), undefined, 'con 0 no aparece')
			entorno.set_items([articulo({ amount: 3 })])
			return avanzar(DEBOUNCE_MS)
		}).then(() => {
			entorno.consultas[1].resolver(respuesta_ok(entorno.consultas[1], importes_ca5(), 150.5))
			return liberar()
		}).then(() => {
			const diferencia = por_testid(entorno, 'resumen-fiscal-diferencia')
			assert.ok(diferencia, 'con diferencia aparece la fila')
			assert.equal(atributos(diferencia)['data-monto'], 150.5)
			assert.match(texto(diferencia), /La factura sale por/)
			assert.match(texto(diferencia), /4\.430,00/)
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 estado vacio: pide agregar artículos y no muestra importes', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta({ items: [] }).then(entorno => {
		entorno.consultas[0].resolver(respuesta_sin_importes(entorno.consultas[0], 'vacio'))
		return liberar().then(() => {
			assert.equal(estado_de(entorno), 'vacio')
			assert.match(texto_del_resumen(entorno), /Agregá artículos para ver el IVA de la Factura A\./)
			assert.equal(por_testid(entorno, 'resumen-fiscal-total'), undefined)
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 estado faltan_datos: muestra los mensajes de los motivos y ningún importe', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		const mensaje = 'El artículo «Artículo al 50» tiene una alícuota de IVA (50) que ARCA no admite.'
		entorno.consultas[0].resolver(respuesta_sin_importes(entorno.consultas[0], 'faltan_datos', [
			{ codigo: 'alicuota_desconocida', mensaje: mensaje },
		]))
		return liberar().then(() => {
			assert.equal(estado_de(entorno), 'faltan_datos')
			assert.ok(texto_del_resumen(entorno).includes(mensaje), 'muestra el mensaje del motivo')
			assert.doesNotMatch(texto_del_resumen(entorno), /Subtotal sin IVA|Total con IVA/)
			;['resumen-fiscal-subtotal', 'resumen-fiscal-total', 'resumen-fiscal-iva-21'].forEach(testid => {
				assert.equal(por_testid(entorno, testid), undefined, 'sin la fila ' + testid)
			})
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 estado no_disponible: muestra el mensaje y ningún importe', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		const mensaje = 'Este comercio factura sólo algunos métodos de pago: el IVA depende del reparto del cobro.'
		entorno.consultas[0].resolver(respuesta_sin_importes(entorno.consultas[0], 'no_disponible', [
			{ codigo: 'factura_por_metodos_de_pago', mensaje: mensaje },
		]))
		return liberar().then(() => {
			assert.equal(estado_de(entorno), 'no_disponible')
			assert.ok(texto_del_resumen(entorno).includes(mensaje))
			assert.equal(por_testid(entorno, 'resumen-fiscal-total'), undefined)
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 estado error (rechazo de red): muestra el texto del plan, un botón Reintentar y ningún importe', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].rechazar(new Error('Network Error'))
		return liberar().then(() => {
			assert.equal(estado_de(entorno), 'error')
			assert.match(texto_del_resumen(entorno), /No se pudo calcular el IVA\. Se vuelve a intentar cuando cambies la venta\./)
			assert.match(texto_del_resumen(entorno), /Reintentar/)
			assert.equal(por_testid(entorno, 'resumen-fiscal-total'), undefined)
			assert.equal(por_testid(entorno, 'resumen-fiscal-subtotal'), undefined)
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 un error después de un ok no deja los importes viejos a la vista', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].resolver(respuesta_ok(entorno.consultas[0], importes_e1()))
		return liberar().then(() => {
			entorno.set_items([articulo({ amount: 3 })])
			return avanzar(DEBOUNCE_MS)
		}).then(() => {
			entorno.consultas[1].rechazar({ response: { status: 500, data: {} } })
			return liberar()
		}).then(() => {
			assert.equal(estado_de(entorno), 'error')
			assert.equal(por_testid(entorno, 'resumen-fiscal-total'), undefined, 'no se muestran los importes anteriores')
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 «Reintentar» vuelve a consultar el borrador actual', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].rechazar(new Error('Network Error'))
		return liberar().then(() => {
			const boton = vnodes(entorno.arbol()).find(vnode => /Reintentar/.test(texto(vnode)) && vnode.data && vnode.data.on && vnode.data.on.click)
			assert.ok(boton, 'hay un botón con handler de click que dice Reintentar')
			const manejador = boton.data.on.click
			;(Array.isArray(manejador) ? manejador : [manejador]).forEach(funcion => funcion({ preventDefault() {}, stopPropagation() {} }))
			return avanzar(DEBOUNCE_MS)
		}).then(() => {
			assert.equal(entorno.consultas.length, 2, 'Reintentar hace una consulta nueva')
			cerrar(entorno, apagar)
		})
	})
})

test('CA19 403 opcion_apagada del servidor: no se muestra nada', () => {
	const apagar = relojes_falsos()
	return montar_con_primera_consulta().then(entorno => {
		entorno.consultas[0].rechazar({ response: { status: 403, data: { estado: 'opcion_apagada', secuencia: entorno.consultas[0].payload.secuencia } } })
		return liberar().then(() => {
			assert.equal(dibuja_algo(entorno), false)
			cerrar(entorno, apagar)
		})
	})
})

// ---------------------------------------------------------------- fuente del componente (reglas del PLAN §2.3 y de la SPA)

test('CA15 el componente es un solo archivo, sin async/await y con v-if en la raíz', () => {
	const archivo = path.join(raiz, 'src', RUTA_COMPONENTE)
	assert.ok(fs.existsSync(archivo), 'no existe el archivo src/' + RUTA_COMPONENTE)
	const fuente = fs.readFileSync(archivo, 'utf8')
	const sfc = compiler.parseComponent(fuente)
	// Regla de la SPA: nada de async/await, se usa .then/.catch.
	assert.doesNotMatch(sfc.script.content, /\basync\b|\bawait\b/, 'sin async/await')
	// La raíz lleva el testid y el v-if: apagado no dibuja nada.
	assert.match(sfc.template.content, /data-testid="resumen-fiscal-factura-a"/)
	assert.match(sfc.template.content, /v-if="mostrar"/)
	assert.match(sfc.template.content, /data-estado/)
	assert.match(sfc.template.content, /data-vigente/)
	// Sin sub-componentes propios (un solo archivo, PLAN §2.3).
	assert.doesNotMatch(sfc.script.content, /components\s*:\s*\{/, 'sin sub-componentes')
	// Pide al endpoint del plan.
	assert.match(sfc.script.content, /\/api\/sale-fiscal-preview/)
	// El diseño: tabs en SASS y colores por token, sin controles de formulario propios.
	sfc.styles.forEach(estilo => assert.doesNotMatch(estilo.content, /^ +\S/m, 'SASS sólo con tabs'))
	assert.doesNotMatch(sfc.template.content, /<(input|select|textarea)\b/, 'sin controles de formulario propios')
})
