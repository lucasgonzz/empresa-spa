// Misión whatsapp-numeros-del-cliente (pedido de Servian, 26/11/2026, puntos 5 y 6): el botón de WhatsApp de
// Ventas (y de Presupuestos, Por entregar y Acopios) despliega un panel con el número al que se manda el
// comprobante y la lista de números usados; el mismo botón aparece en la columna «Detalle» de la cuenta
// corriente de un CLIENTE, para ventas, notas de crédito, notas de débito y pagos.
//
// TESTS DE ACEPTACIÓN EN ROJO. Ejecutar con: node --test tests/whatsapp-numeros-del-cliente.test.cjs
// No levanta servidores, no abre navegador ni usa Playwright: cargan los .vue/.js reales con el helper de
// `cargar_modulo_esm.cjs`, instancian los componentes SIN montarlos (Vue 2, `_render()`), y reemplazan por dobles
// la red (`$api`), el navegador (`window`) y el store.
//
// Los tests marcados «GUARDIA» fijan comportamiento que ya existe (pasan desde el inicio): son la red de
// seguridad de CA7 (no romper los otros consumidores del botón). Todos los demás tienen que fallar ahora.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.silent = true
Vue.config.ignoredElements = [/^b-/]

const API_URL = 'https://api.test'
const TOKEN = 'TOK123'

/**
 * Carga el módulo de reglas puras recién cuando un test lo necesita: así, mientras no existe, cada test falla
 * por separado en vez de romper todo el archivo al cargarlo.
 *
 * @returns {object} Los exports de `src/utils/whatsapp_numeros_del_cliente.js`.
 */
function util() {
	return cargar('utils/whatsapp_numeros_del_cliente.js')
}

// ───────────────────────── reglas puras (src/utils/whatsapp_numeros_del_cliente.js) ─────────────────────────

/**
 * Movimiento de cuenta corriente de un cliente (lo que devuelve CreditAccountController@index).
 *
 * @param {object} extra Campos que pisan los de base.
 * @returns {object}
 */
function movimiento(extra) {
	return Object.assign({
		id: 77, client_id: 5, status: 'sin_pagar', detalle: 'Saldo inicial', num_receipt: null,
		sale_id: null, sale: null, budget_id: null, provider_order_id: null,
		created_at: '2026-11-20T10:00:00.000000Z',
	}, extra)
}

test('solo_digitos deja únicamente los dígitos y tolera null o indefinido', () => {
	const { solo_digitos } = util()
	assert.equal(solo_digitos('+54 9 (351) 555-1234'), '5493515551234')
	assert.equal(solo_digitos(null), '')
	assert.equal(solo_digitos(undefined), '')
	assert.equal(solo_digitos(1126322965), '1126322965')
})

test('envio_del_movimiento: venta, NC, pago, ND, saldo inicial y proveedor eligen el PDF y la etiqueta correctos', () => {
	const { envio_del_movimiento } = util()

	// Venta: la arma WhatsappBtn con la venta, como hoy.
	assert.deepEqual(
		envio_del_movimiento(movimiento({ status: 'sin_pagar', sale_id: 9, sale: { id: 9, num: 1234 }, detalle: 'Venta N° 1234' }), API_URL),
		{ tipo: 'sale' })

	// Nota de crédito y pago: `current-acount/pdf/{id}` (token current_acount).
	assert.deepEqual(
		envio_del_movimiento(movimiento({ status: 'nota_credito', num_receipt: 12, detalle: 'Nota de credito' }), API_URL),
		{ tipo: 'current_acount', id: 77, url: API_URL + '/current-acount/pdf/77', etiqueta: 'la nota de crédito N° 12' })
	assert.equal(
		envio_del_movimiento(movimiento({ status: 'nota_credito', num_receipt: null }), API_URL).etiqueta,
		'la nota de crédito')
	assert.deepEqual(
		envio_del_movimiento(movimiento({ status: 'pago_from_client', num_receipt: 8, detalle: 'Pago de cliente' }), API_URL),
		{ tipo: 'current_acount', id: 77, url: API_URL + '/current-acount/pdf/77', etiqueta: 'el comprobante de pago N° 8' })

	// Nota de débito manual (cualquier estado de pago, con o sin tilde, sin distinguir mayúsculas): `/{id}/0`.
	;['sin_pagar', 'pagandose', 'pagado'].forEach((status) => {
		;['Nota de debito', 'Nota de débito', 'NOTA DE DEBITO'].forEach((detalle) => {
			assert.deepEqual(
				envio_del_movimiento(movimiento({ status, detalle }), API_URL),
				{ tipo: 'current_acount', id: 77, url: API_URL + '/current-acount/pdf/77/0', etiqueta: 'la nota de débito del 20/11/2026' },
				status + ' / ' + detalle)
		})
	})

	// Saldo inicial y otros sin comprobante propio: el resumen de ese movimiento (`/{id}/0`) con su detalle.
	assert.deepEqual(
		envio_del_movimiento(movimiento({ detalle: 'Saldo inicial' }), API_URL),
		{ tipo: 'current_acount', id: 77, url: API_URL + '/current-acount/pdf/77/0', etiqueta: 'el comprobante «Saldo inicial»' })

	// Proveedor (sin client_id) o sin id: no hay botón.
	assert.equal(envio_del_movimiento(movimiento({ client_id: null, provider_id: 3 }), API_URL), null)
	assert.equal(envio_del_movimiento(movimiento({ id: null }), API_URL), null)
})

test('mensaje_del_envio con y sin nombre', () => {
	const { mensaje_del_envio } = util()
	const url = API_URL + '/current-acount/pdf/77?t=abc'
	assert.equal(
		mensaje_del_envio('ANA', 'la nota de crédito N° 12', url),
		'Hola ANA, te envío la nota de crédito N° 12: ' + url)
	;['', null, undefined].forEach((nombre) => {
		assert.equal(
			mensaje_del_envio(nombre, 'la nota de crédito N° 12', url),
			'Hola, te envío la nota de crédito N° 12: ' + url)
	})
})

test('subir_numero no repite, deja primero el usado y no modifica la lista original', () => {
	const { subir_numero } = util()
	const a = { id: 1, phone: '5493515551234' }
	const b = { id: 2, phone: '5493414445678' }
	const original = [a, b]

	// Uno existente sube al primer lugar sin duplicarse.
	const subido = subir_numero(original, { id: 2, phone: '5493414445678' })
	assert.deepEqual(subido.map(n => n.phone), ['5493414445678', '5493515551234'])

	// Uno nuevo va primero.
	const nuevo = subir_numero(original, { id: 3, phone: '5491155556666' })
	assert.deepEqual(nuevo.map(n => n.phone), ['5491155556666', '5493515551234', '5493414445678'])

	// No muta la lista que recibe y devuelve una nueva.
	assert.deepEqual(original.map(n => n.phone), ['5493515551234', '5493414445678'])
	assert.notEqual(subido, original)
})

test('posicion_del_panel: derecha si entra, abajo recortado si no, arriba si abajo no entra', () => {
	const { posicion_del_panel } = util()
	const ANCHO = 280
	const ALTO = 200

	// Entra a la derecha del botón: 4 px de separación y alineado con su borde superior.
	const derecha = posicion_del_panel({ top: 100, left: 50, right: 90, bottom: 130 }, ANCHO, ALTO, 1366, 768)
	assert.equal(derecha.top, 100)
	assert.equal(derecha.left, 94)

	// Botón en el borde derecho: no entra a la derecha, va abajo con `left` recortado a [8, ancho_ventana - ancho - 8].
	const abajo = posicion_del_panel({ top: 100, left: 1250, right: 1290, bottom: 130 }, ANCHO, ALTO, 1366, 768)
	assert.equal(abajo.top, 134)
	assert.equal(abajo.left, 1366 - ANCHO - 8)
	assert.notEqual(abajo.lado, derecha.lado)

	// Botón pegado al borde izquierdo en una ventana angosta: `left` nunca baja de 8.
	const angosta = posicion_del_panel({ top: 100, left: 2, right: 30, bottom: 130 }, ANCHO, ALTO, 300, 768)
	assert.equal(angosta.left, 8)
	assert.equal(angosta.top, 134)

	// Abajo tampoco entra: arriba del botón.
	const arriba = posicion_del_panel({ top: 700, left: 1250, right: 1290, bottom: 730 }, ANCHO, ALTO, 1366, 768)
	assert.equal(arriba.top, 700 - ALTO - 4)
	assert.equal(arriba.left, 1366 - ANCHO - 8)
	assert.notEqual(arriba.lado, abajo.lado)

	// `top` nunca menor a 8, aunque arriba tampoco entre.
	const chica = posicion_del_panel({ top: 50, left: 1250, right: 1290, bottom: 80 }, ANCHO, ALTO, 1366, 150)
	assert.equal(chica.top, 8)
})

// ───────────────────────── WhatsappBtn montado con dobles ─────────────────────────

/**
 * Doble de `window` con lo que usa el botón: abre pestañas fingidas (guarda cada una), matchMedia con hover y
 * un registro de listeners para verificar que se retiran.
 *
 * @returns {object} El doble, con `abiertas` (pestañas), `listeners` (Map evento -> Set).
 */
function ventana_falsa() {
	const w = {
		abiertas: [],
		listeners: new Map(),
		innerWidth: 1366,
		innerHeight: 768,
		open(url) {
			const pestana = { url, closed: false, location: { href: '' }, close() { this.closed = true } }
			w.abiertas.push(pestana)
			return pestana
		},
		matchMedia() { return { matches: true } },
		addEventListener(nombre, fn) {
			if (!w.listeners.has(nombre)) { w.listeners.set(nombre, new Set()) }
			w.listeners.get(nombre).add(fn)
		},
		removeEventListener(nombre, fn) {
			if (w.listeners.has(nombre)) { w.listeners.get(nombre).delete(fn) }
		},
	}
	return w
}

/**
 * Doble de `$api`: guarda cada pedido y contesta lo que dice el mapa (clave `GET url` / `POST url`). Un valor que
 * es función se evalúa; si lanza o devuelve una promesa rechazada, el pedido falla.
 *
 * @param {object} respuestas
 * @returns {object} `{ get, post, pedidos }`
 */
function api_falsa(respuestas) {
	const pedidos = []
	const atender = (metodo, url, cuerpo, opciones) => {
		pedidos.push({ metodo, url, cuerpo, opciones })
		const hay = Object.prototype.hasOwnProperty.call(respuestas, metodo + ' ' + url)
		if (!hay) {
			return Promise.reject({ response: { status: 404 } })
		}
		const r = respuestas[metodo + ' ' + url]
		return Promise.resolve().then(() => typeof r === 'function' ? r(cuerpo) : r)
	}
	return {
		pedidos,
		get: (url, opciones) => atender('GET', url, null, opciones),
		post: (url, cuerpo, opciones) => atender('POST', url, cuerpo, opciones),
	}
}

/**
 * Instancia WhatsappBtn sin montarlo, con el store, la red, los avisos y el dueño del comercio reemplazados.
 *
 * @param {object} props Props del componente.
 * @param {object} api Doble de `$api`.
 * @param {object} avisos Recibe los toasts (`error`, `success`).
 * @returns {Vue}
 */
function instanciar_boton(props, api, avisos) {
	const Boton = cargar('common-vue/sale-print-buttons/WhatsappBtn.vue', {
		'@/common-vue/sale-print-buttons/WhatsappNumbersPanel': { __esModule: true, default: { props: ['numbers', 'phone', 'loading'], render(h) { return h('div') } } },
	}).default
	const vm = new Vue(Object.assign({}, Boton, {
		propsData: props,
		beforeCreate() {
			this.$store = { state: { pdf_column_profile: { models: [] } }, dispatch() {}, commit() {} }
			this.$api = api
			this.$toast = avisos || { error() {}, success() {}, info() {} }
		},
		computed: Object.assign({}, Boton.computed, { owner() { return { id: 500, api_url: API_URL } } }),
	}))
	vm.$el = { getBoundingClientRect: () => ({ top: 100, left: 50, right: 90, bottom: 130, width: 40, height: 30 }) }
	return vm
}

/**
 * Espera a que se resuelvan las promesas encadenadas y los timers cortos del componente.
 *
 * @param {number} ms
 * @returns {Promise}
 */
function esperar(ms) {
	return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Corre `fn` con un `window` falso global y lo retira siempre.
 *
 * @param {Function} fn Recibe la ventana falsa.
 * @returns {Promise}
 */
async function con_ventana(fn) {
	const w = ventana_falsa()
	global.window = w
	try {
		await fn(w)
	} finally {
		delete global.window
	}
}

/** Venta de Ventas con su cliente (tiene `client`, como en el listado). */
function venta_con_cliente(telefono) {
	return { id: 9, num: 1234, client: { id: 5, name: 'Ana Gómez', phone: telefono }, afip_tickets: [] }
}

/** El texto del mensaje que quedó en el link de una pestaña de WhatsApp. */
function mensaje_de(pestana) {
	return decodeURIComponent(pestana.location.href.split('&text=')[1])
}

/** El teléfono del link de una pestaña de WhatsApp. */
function telefono_de(pestana) {
	return pestana.location.href.split('phone=')[1].split('&')[0]
}

test('GUARDIA: sin panel, whatsapp() abre la pestaña en el gesto y manda el mensaje de hoy al teléfono del cliente', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({ 'GET pdf-link/sale/9': { data: { token: TOKEN } } })
		const vm = instanciar_boton({ sale: venta_con_cliente('11 2632-2965') }, api)
		vm.whatsapp()
		assert.equal(w.abiertas.length, 1, 'La pestaña se abre sincrónica, antes de tener el token')
		await esperar(20)
		assert.deepEqual(api.pedidos.map(p => p.url), ['pdf-link/sale/9'])
		assert.equal(telefono_de(w.abiertas[0]), '1126322965')
		assert.equal(mensaje_de(w.abiertas[0]),
			'Hola ANA, te acercamos el comprobante de tu compra N° 1234: ' + API_URL + '/sale/pdf/9?t=' + TOKEN)
	})
})

test('GUARDIA: sin panel y sin teléfono el botón no se dibuja; con teléfono sí', () => {
	const sin = instanciar_boton({ sale: venta_con_cliente('') }, api_falsa({}))
	assert.equal(sin._render().tag, undefined, 'Sin teléfono y sin panel, la raíz es un comentario vacío')
	const con = instanciar_boton({ sale: venta_con_cliente('1126322965') }, api_falsa({}))
	assert.equal(con._render().tag, 'div')
})

test('WhatsappBtn declara las props nuevas con defaults que reproducen lo de hoy', () => {
	const Boton = cargar('common-vue/sale-print-buttons/WhatsappBtn.vue').default
	assert.ok(Boton.props.with_numbers_panel, 'Falta la prop with_numbers_panel')
	assert.ok(Boton.props.account_client, 'Falta la prop account_client')
	assert.ok(Boton.props.current_acount, 'Falta la prop current_acount')
	assert.equal(Boton.props.with_numbers_panel.default, false)
	assert.equal(Boton.props.account_client.default, null)
	assert.equal(Boton.props.current_acount.default, null)
	// CA7: lo que ya existía sigue igual (consumidores: Vender, Presupuesto, SaleInfo...).
	;['sale', 'from_budget', 'model_name', 'phone_override', 'force_show', 'disabled'].forEach((nombre) => {
		assert.ok(Boton.props[nombre], 'La prop ' + nombre + ' ya no está')
	})
	assert.equal(typeof Boton.methods.whatsapp, 'function')
})

test('con panel y cliente sin teléfono el botón se dibuja; sin panel no (CA6)', () => {
	const cliente_sin_telefono = { id: 5, name: 'Ana Gómez', phone: null }
	const con_panel = instanciar_boton({ sale: { id: 9, num: 1234, client: cliente_sin_telefono }, with_numbers_panel: true }, api_falsa({}))
	assert.equal(con_panel._render().tag, 'div', 'Con panel, el cliente sin teléfono igual muestra el botón')
	const sin_panel = instanciar_boton({ sale: { id: 9, num: 1234, client: cliente_sin_telefono } }, api_falsa({}))
	assert.equal(sin_panel._render().tag, undefined)
})

test('cuenta corriente: la nota de crédito se manda con el PDF del movimiento, su token y el mensaje que nombra el comprobante (CA5)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({ 'GET pdf-link/current_acount/77': { data: { token: TOKEN } } })
		const vm = instanciar_boton({
			sale: null,
			account_client: { id: 5, name: 'Ana Gómez', phone: '11 2632-2965' },
			current_acount: movimiento({ status: 'nota_credito', num_receipt: 12 }),
			with_numbers_panel: true,
		}, api)
		vm.whatsapp()
		assert.equal(w.abiertas.length, 1)
		await esperar(20)
		assert.deepEqual(api.pedidos.map(p => p.url), ['pdf-link/current_acount/77'])
		assert.equal(telefono_de(w.abiertas[0]), '1126322965')
		assert.equal(mensaje_de(w.abiertas[0]),
			'Hola ANA, te envío la nota de crédito N° 12: ' + API_URL + '/current-acount/pdf/77?t=' + TOKEN)
	})
})

test('cuenta corriente: la nota de débito usa /0 y el token current_acount (CA5)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({ 'GET pdf-link/current_acount/78': { data: { token: TOKEN } } })
		const vm = instanciar_boton({
			sale: null,
			account_client: { id: 5, name: 'Ana Gómez', phone: '1126322965' },
			current_acount: movimiento({ id: 78, status: 'sin_pagar', detalle: 'Nota de debito' }),
			with_numbers_panel: true,
		}, api)
		vm.whatsapp()
		await esperar(20)
		assert.equal(mensaje_de(w.abiertas[0]),
			'Hola ANA, te envío la nota de débito del 20/11/2026: ' + API_URL + '/current-acount/pdf/78/0?t=' + TOKEN)
	})
})

test('cuenta corriente: una venta (sin cliente adentro) toma el teléfono del cliente de la cuenta y manda el mensaje de siempre (CA5)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({ 'GET pdf-link/sale/9': { data: { token: TOKEN } } })
		const vm = instanciar_boton({
			sale: { id: 9, num: 1234, afip_tickets: [] },
			account_client: { id: 5, name: 'Ana Gómez', phone: '1126322965' },
			with_numbers_panel: true,
		}, api)
		vm.whatsapp()
		await esperar(20)
		assert.deepEqual(api.pedidos.map(p => p.url), ['pdf-link/sale/9'])
		assert.equal(telefono_de(w.abiertas[0]), '1126322965')
		assert.equal(mensaje_de(w.abiertas[0]),
			'Hola ANA, te acercamos el comprobante de tu compra N° 1234: ' + API_URL + '/sale/pdf/9?t=' + TOKEN)
	})
})

/**
 * Busca, en el árbol de VNodes, el primer hijo-componente cuya etiqueta contiene el texto.
 *
 * @param {object} nodo Raíz del árbol.
 * @param {RegExp} etiqueta
 * @returns {object|null}
 */
function buscar_componente(nodo, etiqueta) {
	if (!nodo) { return null }
	if (nodo.componentOptions && etiqueta.test(nodo.componentOptions.tag || '')) { return nodo }
	const hijos = (nodo.children || []).concat(nodo.componentOptions && nodo.componentOptions.children ? nodo.componentOptions.children : [])
	for (let i = 0; i < hijos.length; i++) {
		const hallado = buscar_componente(hijos[i], etiqueta)
		if (hallado) { return hallado }
	}
	return null
}

/**
 * Abre el panel como lo haría el usuario (el mouse entra al botón), espera los 150 ms y devuelve el VNode del panel.
 *
 * @param {Vue} vm Botón con `with_numbers_panel`.
 * @returns {Promise<object>} VNode del componente WhatsappNumbersPanel.
 */
async function abrir_panel(vm) {
	const raiz = vm._render()
	const on = (raiz.data && (raiz.data.on || {})) || {}
	const nativo = (raiz.data && (raiz.data.nativeOn || {})) || {}
	const entrar = on.mouseenter || nativo.mouseenter
	assert.equal(typeof entrar, 'function', 'La raíz del botón tiene que escuchar mouseenter para abrir el panel')
	entrar({ type: 'mouseenter' })
	await esperar(250)
	await Vue.nextTick()
	const panel = buscar_componente(vm._render(), /whatsapp-numbers-panel/i)
	assert.ok(panel, 'Pasados 150 ms con el mouse encima, el panel tiene que estar dibujado')
	return panel
}

test('panel: al abrir pide la lista del cliente y Enter con otro número lo guarda y abre WhatsApp a ese número (CA2, CA3)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({
			'GET client/5/whatsapp-numbers': { data: { models: [{ id: 1, phone: '5493414445678' }] } },
			'POST client/5/whatsapp-numbers': { data: { model: { id: 2, phone: '5493515551234' } } },
			'GET pdf-link/sale/9': { data: { token: TOKEN } },
		})
		const vm = instanciar_boton({ sale: venta_con_cliente('1126322965'), with_numbers_panel: true }, api)
		const panel = await abrir_panel(vm)

		assert.ok(api.pedidos.some(p => p.metodo === 'GET' && p.url === 'client/5/whatsapp-numbers'), 'Al abrir se pide la lista de números')
		assert.deepEqual(Object.keys(panel.componentOptions.listeners).sort().filter(n => ['send', 'pick', 'close'].includes(n)), ['close', 'pick', 'send'])

		panel.componentOptions.listeners.send('+54 9 351 555-1234')
		assert.equal(w.abiertas.length, 1, 'La pestaña se abre en el gesto (Enter), antes de que conteste la API')
		await esperar(30)

		const guardado = api.pedidos.find(p => p.metodo === 'POST' && p.url === 'client/5/whatsapp-numbers')
		assert.ok(guardado, 'Un número distinto del principal se guarda')
		assert.equal(String(guardado.cuerpo.phone).replace(/\D/g, ''), '5493515551234')
		assert.equal(telefono_de(w.abiertas[0]), '5493515551234')
		assert.equal(mensaje_de(w.abiertas[0]),
			'Hola ANA, te acercamos el comprobante de tu compra N° 1234: ' + API_URL + '/sale/pdf/9?t=' + TOKEN)
	})
})

test('panel: Enter con el teléfono principal no guarda nada y manda como siempre (CA4)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({
			'GET client/5/whatsapp-numbers': { data: { models: [] } },
			'GET pdf-link/sale/9': { data: { token: TOKEN } },
		})
		const vm = instanciar_boton({ sale: venta_con_cliente('11 2632-2965'), with_numbers_panel: true }, api)
		const panel = await abrir_panel(vm)

		panel.componentOptions.listeners.send('1126322965')
		await esperar(30)

		assert.equal(api.pedidos.filter(p => p.metodo === 'POST').length, 0, 'El principal no se guarda como extra')
		assert.equal(w.abiertas.length, 1)
		assert.equal(telefono_de(w.abiertas[0]), '1126322965')
	})
})

test('panel: un clic en un número de la lista abre WhatsApp a ese número sin esperar al guardado (CA3)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({
			'GET client/5/whatsapp-numbers': { data: { models: [{ id: 1, phone: '5493414445678' }] } },
			'POST client/5/whatsapp-numbers': () => new Promise(() => {}), // nunca contesta
			'GET pdf-link/sale/9': { data: { token: TOKEN } },
		})
		const vm = instanciar_boton({ sale: venta_con_cliente('1126322965'), with_numbers_panel: true }, api)
		const panel = await abrir_panel(vm)

		panel.componentOptions.listeners.pick({ id: 1, phone: '5493414445678' })
		assert.equal(w.abiertas.length, 1, 'La pestaña se abre en el gesto')
		await esperar(30)

		assert.equal(telefono_de(w.abiertas[0]), '5493414445678')
		assert.ok(api.pedidos.some(p => p.metodo === 'POST' && p.url === 'client/5/whatsapp-numbers'), 'Se avisa a la API para subir el último uso')
	})
})

test('panel: un número que la API rechaza (422) cierra la pestaña y avisa con un toast, sin abrir WhatsApp (CA9)', async () => {
	await con_ventana(async (w) => {
		const errores = []
		const api = api_falsa({
			'GET client/5/whatsapp-numbers': { data: { models: [] } },
			'POST client/5/whatsapp-numbers': () => Promise.reject({ response: { status: 422, data: { message: 'El número no es válido para WhatsApp.' } } }),
			'GET pdf-link/sale/9': { data: { token: TOKEN } },
		})
		const vm = instanciar_boton({ sale: venta_con_cliente('1126322965'), with_numbers_panel: true }, api,
			{ error: m => errores.push(m), success() {}, info() {} })
		const panel = await abrir_panel(vm)

		panel.componentOptions.listeners.send('15 622139')
		await esperar(30)

		assert.equal(errores.length, 1, 'Un toast de error')
		assert.equal(w.abiertas.length, 1)
		assert.equal(w.abiertas[0].closed, true, 'La pestaña abierta en el gesto se cierra')
		assert.equal(w.abiertas[0].location.href, '', 'Nunca se le puso un link de WhatsApp')
	})
})

test('panel: al destruir el botón se retiran los listeners de scroll y resize (sin fugas)', async () => {
	await con_ventana(async (w) => {
		const api = api_falsa({ 'GET client/5/whatsapp-numbers': { data: { models: [] } } })
		const vm = instanciar_boton({ sale: venta_con_cliente('1126322965'), with_numbers_panel: true }, api)
		await abrir_panel(vm)

		const activos = () => ['scroll', 'resize'].reduce((suma, nombre) => suma + (w.listeners.has(nombre) ? w.listeners.get(nombre).size : 0), 0)
		assert.ok(activos() > 0, 'Con el panel abierto se escucha scroll/resize para reubicarlo')
		vm.$destroy()
		assert.equal(activos(), 0, 'Destruido el botón no queda ningún listener')
	})
})

// ───────────────────────── ClientBtn (Ventas, Presupuestos, Por entregar, Acopios) ─────────────────────────

/**
 * Renderiza ClientBtn sin montarlo, con WhatsappBtn reemplazado por un doble que declara las props que importan.
 *
 * @param {object} props Props de ClientBtn.
 * @returns {object} Props con las que ClientBtn le pasa al botón de WhatsApp.
 */
function props_que_pasa_client_btn(props) {
	const ClientBtn = cargar('components/ventas/components/ClientBtn.vue').default
	const vm = new Vue(Object.assign({}, ClientBtn, {
		propsData: props,
		components: {
			WhatsappBtn: { props: ['sale', 'from_budget', 'with_numbers_panel'], render(h) { return h('span') } },
		},
	}))
	const boton = buscar_componente(vm._render(), /whatsapp-btn/i)
	assert.ok(boton, 'ClientBtn tiene que dibujar el botón de WhatsApp')
	return boton.componentOptions.propsData
}

test('ClientBtn activa el panel y, en Presupuestos, le pasa from_budget al botón (CA1, CA7)', () => {
	const sale = { id: 9, num: 1234, client: { id: 5, name: 'Ana Gómez', phone: '1126322965' } }

	const de_ventas = props_que_pasa_client_btn({ sale })
	assert.equal(de_ventas.with_numbers_panel, true, 'Ventas, Por entregar y Acopios activan el panel')
	assert.ok(!de_ventas.from_budget, 'En Ventas no es presupuesto')

	const de_presupuestos = props_que_pasa_client_btn({ sale, from_budget: true })
	assert.equal(de_presupuestos.with_numbers_panel, true)
	assert.equal(de_presupuestos.from_budget, true,
		'Bug previo: Presupuestos mandaba el PDF de la VENTA con el id del presupuesto porque ClientBtn no le pasaba from_budget')
})

// ───────────────────────── cuenta corriente: List.vue ─────────────────────────

/**
 * Carga List.vue de la cuenta corriente con sus dependencias pesadas reemplazadas (tabla, mixins, utilidades de
 * red) y devuelve el componente más un `instanciar(estado)` que lo crea sin montarlo.
 *
 * @returns {object} `{ Lista, instanciar }`
 */
function cargar_lista() {
	const modelo = cargar('models/current_acount.js').default
	const props_del_modelo = modelo.properties.filter(p => ['created_at', 'detalle', 'saldo'].includes(p.key))
	const Lista = cargar('components/common/current-acounts/List.vue', {
		'@/common-vue/components/display/TableComponent': { __esModule: true, default: { name: 'TableComponent', render(h) { return h('div') } } },
		'@/common-vue/mixins/generals/formatting': { __esModule: true, default: { methods: { propText(prop) { return prop.text } } } },
		'@/mixins/current_acounts': {
			__esModule: true,
			default: {
				computed: {
					from_model_name() { return this.$store.state.current_acount.from_model_name },
					from_model() { return this.$store.state.current_acount.from_model },
					selected_current_acounts() { return [] },
				},
				methods: {
					price(valor) { return String(valor) },
					get_properties_to_show_ordenadas() { return this.$store.state.current_acount.props_to_show.slice() },
					get_properties_to_show() { return this.$store.state.current_acount.props_to_show.slice() },
					show_badge_facturado() { return false },
					show_badge_facturado_error() { return false },
					facturas_arca_de() { return [] },
					showDetails() {},
					showPagadoPor() {},
					onRowSelected() {},
				},
			},
		},
		'@/mixins/current_acounts/print': { __esModule: true, default: {} },
	}).default

	const instanciar = (estado) => new Vue(Object.assign({}, Lista, {
		components: Object.assign({}, Lista.components, {
			WhatsappBtn: { props: ['sale', 'account_client', 'current_acount', 'with_numbers_panel'], render(h) { return h('span') } },
		}),
		beforeCreate() {
			this.$store = {
				state: {
					current_acount: Object.assign({
						periodo: { modo: 'defecto' }, models: [], loading: false, to_show: [], selected: [],
						from_model_name: 'client', from_model: { id: 5, name: 'Ana Gómez', phone: '1126322965' },
						props_to_show: props_del_modelo,
					}, estado),
					business_unit: { unidad_filtro_cuenta: null, saldos_de_cuenta: null },
					address: { models: [] },
				},
				dispatch() {}, commit() {},
			}
		},
	}))
	return { Lista, instanciar }
}

test('List.vue (cliente): la columna «Detalle» se reemplaza en su lugar por la celda con slot, conserva texto y no antepone «Acopio»', () => {
	const { instanciar } = cargar_lista()
	const vm = instanciar({})
	const columnas = vm.properties
	assert.deepEqual(columnas.map(c => c.text), ['Fecha', 'Detalle', 'Saldo'].filter(t => columnas.some(c => c.text === t)),
		'Mismo orden y mismos títulos que antes')
	const detalle = columnas.find(c => c.text === 'Detalle')
	assert.ok(detalle, 'La columna Detalle sigue estando')
	assert.equal(detalle.key, 'table_left_options', 'Se dibuja por el único slot por celda que ofrece TableComponent')
	assert.equal(detalle.celda_de_detalle, true)
	assert.equal(columnas.filter(c => c.key === 'table_left_options').length, 1, 'Una sola columna con ese slot')
	assert.equal(columnas.findIndex(c => c.text === 'Detalle'), 1, 'Conserva su posición entre Fecha y Saldo')
})

test('List.vue (cliente con ventas en acopio): no se antepone la columna «Acopio», el badge pasa a la celda de Detalle', () => {
	const { instanciar } = cargar_lista()
	const columnas = instanciar({ models: [{ id: 1, sale: { en_acopio: true } }] }).properties
	assert.equal(columnas.filter(c => c.key === 'table_left_options').length, 1)
	assert.ok(!columnas.some(c => c.text === 'Acopio'), 'Ya no hay columna «Acopio» aparte')
})

test('GUARDIA: List.vue (proveedor o Detalle oculta): las columnas quedan exactamente como hoy (CA5)', () => {
	const { instanciar } = cargar_lista()
	const de_proveedor = instanciar({ from_model_name: 'provider', from_model: { id: 3, name: 'Prov' } }).properties
	assert.deepEqual(de_proveedor.map(c => c.key), ['created_at', 'detalle', 'saldo'])
	assert.ok(!de_proveedor.some(c => c.celda_de_detalle))

	const sin_detalle = instanciar({ props_to_show: [{ key: 'created_at', text: 'Fecha' }, { key: 'saldo', text: 'Saldo' }] }).properties
	assert.deepEqual(sin_detalle.map(c => c.key), ['created_at', 'saldo'])
})

/**
 * Dibuja el slot `table_left_options` de la lista para un movimiento y devuelve los VNodes que produce.
 *
 * @param {Vue} vm Lista instanciada.
 * @param {object} model Movimiento.
 * @returns {Array} VNodes del slot.
 */
function celda_de(vm, model) {
	const tabla = buscar_componente(vm._render(), /table-component/i)
	assert.ok(tabla, 'La lista tiene que dibujar la tabla')
	const slot = tabla.data.scopedSlots.table_left_options
	assert.equal(typeof slot, 'function', 'La lista tiene que dar contenido al slot table_left_options')
	return [].concat(slot({ model }))
}

/**
 * Busca (en profundidad) un VNode con el atributo data-testid indicado.
 *
 * @param {Array|object} nodos
 * @param {string} testid
 * @returns {object|null}
 */
function buscar_testid(nodos, testid) {
	const lista = Array.isArray(nodos) ? nodos : [nodos]
	for (let i = 0; i < lista.length; i++) {
		const n = lista[i]
		if (!n) { continue }
		if (n.data && n.data.attrs && n.data.attrs['data-testid'] === testid) { return n }
		const hallado = buscar_testid(n.children || [], testid)
		if (hallado) { return hallado }
	}
	return null
}

test('List.vue (cliente): cada tipo de movimiento monta el botón con el panel y conserva el data-testid de la celda de detalle (CA5)', () => {
	const { instanciar } = cargar_lista()
	const vm = instanciar({})
	const cliente = vm.$store.state.current_acount.from_model

	// Venta: botón con la venta del movimiento y el cliente de la cuenta.
	const venta = movimiento({ id: 1, sale_id: 9, sale: { id: 9, num: 1234 }, detalle: 'Venta N° 1234' })
	const celda_venta = celda_de(vm, venta)
	const boton_venta = buscar_componente({ children: celda_venta }, /whatsapp-btn/i)
	assert.ok(boton_venta, 'La venta lleva botón de WhatsApp')
	assert.equal(boton_venta.componentOptions.propsData.with_numbers_panel, true)
	assert.equal(boton_venta.componentOptions.propsData.sale, venta.sale)
	assert.equal(boton_venta.componentOptions.propsData.account_client, cliente)
	const testid = buscar_testid(celda_venta, 'celda-current_acount-detalle-1')
	assert.ok(testid, 'Siguen vivos los e2e que leen celda-current_acount-detalle-<id>')
	assert.match(JSON.stringify(testid, (k, v) => (k === 'context' || k === 'parent' || k === 'componentInstance' ? undefined : v)), /Venta N° 1234/,
		'La celda sigue mostrando el texto del detalle')

	// Nota de crédito, pago y nota de débito: botón con el movimiento y sin venta.
	;[
		movimiento({ id: 2, status: 'nota_credito', num_receipt: 12, detalle: 'Nota de credito' }),
		movimiento({ id: 3, status: 'pago_from_client', num_receipt: 8, detalle: 'Pago de cliente' }),
		movimiento({ id: 4, status: 'sin_pagar', detalle: 'Nota de debito' }),
	].forEach((mov) => {
		const nodos = celda_de(vm, mov)
		const boton = buscar_componente({ children: nodos }, /whatsapp-btn/i)
		assert.ok(boton, 'El movimiento ' + mov.detalle + ' lleva botón de WhatsApp')
		assert.equal(boton.componentOptions.propsData.with_numbers_panel, true)
		assert.equal(boton.componentOptions.propsData.current_acount, mov)
		assert.ok(!boton.componentOptions.propsData.sale, 'No es una venta')
		assert.equal(boton.componentOptions.propsData.account_client, cliente)
		assert.ok(buscar_testid(nodos, 'celda-current_acount-detalle-' + mov.id))
	})
})

test('GUARDIA: List.vue (proveedor): un movimiento de proveedor no lleva botón de WhatsApp (CA5)', () => {
	const { instanciar } = cargar_lista()
	const vm = instanciar({ from_model_name: 'provider', from_model: { id: 3, name: 'Prov' } })
	const tabla = buscar_componente(vm._render(), /table-component/i)
	const slot = tabla.data.scopedSlots.table_left_options
	const nodos = slot ? [].concat(slot({ model: movimiento({ client_id: null, provider_id: 3 }) })) : []
	assert.equal(buscar_componente({ children: nodos }, /whatsapp-btn/i), null)
})

test('List.vue: un movimiento sin comprobante pedido (cliente) igual resuelve su botón sin romper la celda', () => {
	const { instanciar } = cargar_lista()
	const vm = instanciar({})
	const nodos = celda_de(vm, movimiento({ id: 6, detalle: 'Saldo inicial' }))
	assert.ok(buscar_testid(nodos, 'celda-current_acount-detalle-6'), 'La celda de detalle se dibuja')
})

// ───────────────────────── contrato de archivos y de lo que no se toca ─────────────────────────

test('el panel es un componente nuevo que emite send, pick y close', () => {
	const fs = require('node:fs')
	const path = require('node:path')
	const ruta = path.resolve(__dirname, '..', 'src/common-vue/sale-print-buttons/WhatsappNumbersPanel.vue')
	assert.ok(fs.existsSync(ruta), 'Falta src/common-vue/sale-print-buttons/WhatsappNumbersPanel.vue')
	const fuente = fs.readFileSync(ruta, 'utf8')
	;['send', 'pick', 'close'].forEach((evento) => {
		assert.match(fuente, new RegExp("\\$emit\\(\\s*['\"]" + evento + "['\"]"), 'El panel no emite ' + evento)
	})
})
