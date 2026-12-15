// Misión historial-devoluciones-cliente, tests de aceptación del SPA (PLAN §1 CA1, CA2, CA3, CA6 y §2).
//
// Contrato que fijan estos tests (nombres del plan):
//   - origen/HistorialCliente.vue recibe las props `client_id` y `client_name`.
//   - origen/Index.vue decide si se monta con el computed `client_for_history`: null si no aplica
//     (modo Compra, venta cargada, número escrito o sin cliente) y {id, name} del cliente si aplica.
//     El componente se monta con `:key` por id del cliente.
//   - Endpoints: GET devoluciones/clients/{id}?count_only=1, devoluciones/clients/{id},
//     devoluciones/clients/{id}/{return_id} y devoluciones/clients/{id}/{return_id}/sale.
//
// No necesita webpack ni navegador: instancia el componente con Vue sin montarlo y lee el árbol de VNodes.
// Quedan EN ROJO hasta que se implemente la funcionalidad (HistorialCliente.vue no existe).
//
// Ejecutar con: node --test tests/historial-devoluciones-cliente.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_HISTORIAL = 'components/devoluciones/components/origen/HistorialCliente.vue'
const RUTA_INDEX = 'components/devoluciones/components/origen/Index.vue'

Vue.config.silent = true

/**
 * Lee un archivo de src/ como texto (ENOENT mientras no exista: el rojo esperado).
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {string}
 */
function fuente(ruta) {
	return fs.readFileSync(path.join(__dirname, '..', 'src', ruta), 'utf8')
}

/**
 * Junta todo el texto visible de un árbol de VNodes (incluye hijos de componentes sin registrar).
 *
 * @param {object|Array} nodo VNode o lista de VNodes.
 * @returns {string}
 */
function texto_de(nodo) {
	if (!nodo) {
		return ''
	}
	if (Array.isArray(nodo)) {
		return nodo.map(texto_de).join(' ')
	}
	return (nodo.text || '') + ' ' + texto_de(nodo.children)
}

/**
 * Espera a que se resuelvan las promesas pendientes.
 *
 * @returns {Promise}
 */
function esperar() {
	return new Promise(resolve => setTimeout(resolve, 5))
}

/**
 * Crea el historial con un $api falso.
 *
 * @param {object} props client_id y client_name.
 * @param {Function} get Reemplazo de $api.get(url).
 * @returns {Vue}
 */
function abrir(props, get) {
	const componente = cargar(RUTA_HISTORIAL).default
	return new Vue({
		...componente,
		propsData: props,
		beforeCreate() {
			this.$api = { get }
			this.$store = { commit() {}, state: {} }
			this.$toast = { error() {} }
		},
	})
}

/**
 * Atajo: $api falso que responde la cantidad indicada.
 *
 * @param {number} cantidad
 * @returns {Function}
 */
function api_con_cantidad(cantidad) {
	return () => Promise.resolve({ data: { cantidad } })
}

test('CA1: con un cliente consulta la cantidad con count_only', async () => {
	const urls = []
	const vista = abrir({ client_id: 7, client_name: 'Ana' }, url => {
		urls.push(url)
		return Promise.resolve({ data: { cantidad: 1 } })
	})
	await esperar()
	assert.ok(urls.some(u => /devoluciones\/clients\/7\?count_only=1$/.test(u)), urls.join(','))
	vista.$destroy()
})

test('CA1: cantidad 1 en singular', async () => {
	const vista = abrir({ client_id: 7, client_name: 'Ana' }, api_con_cantidad(1))
	await esperar()
	assert.match(texto_de(vista._render()), /1 devoluci[oó]n(?!es)/)
	vista.$destroy()
})

test('CA1: cantidad mayor a 1 en plural', async () => {
	const vista = abrir({ client_id: 7, client_name: 'Ana' }, api_con_cantidad(3))
	await esperar()
	assert.match(texto_de(vista._render()), /3 devoluciones/)
	vista.$destroy()
})

test('CA1: con cantidad 0 el botón no se muestra', async () => {
	const vista = abrir({ client_id: 7, client_name: 'Ana' }, api_con_cantidad(0))
	await esperar()
	assert.doesNotMatch(texto_de(vista._render()), /devoluci[oó]n/)
	vista.$destroy()
})

test('CA6: la respuesta tardía de otro cliente se descarta', async () => {
	const pendientes = {}
	const vista = abrir({ client_id: 1, client_name: 'Uno' }, url => new Promise(resolve => {
		pendientes[url.match(/clients\/(\d+)/)[1]] = resolve
	}))
	vista._props.client_id = 2
	vista._props.client_name = 'Dos'
	await esperar()
	pendientes[2]({ data: { cantidad: 5 } })
	await esperar()
	pendientes[1]({ data: { cantidad: 9 } })
	await esperar()
	const texto = texto_de(vista._render())
	assert.match(texto, /5 devoluciones/)
	assert.doesNotMatch(texto, /9 devoluciones/)
	vista.$destroy()
})

test('CA6: si falla la consulta de cantidad no se muestra el botón ni se rompe', async () => {
	const vista = abrir({ client_id: 7, client_name: 'Ana' }, () => Promise.reject(new Error('red')))
	await esperar()
	assert.doesNotMatch(texto_de(vista._render()), /devoluci[oó]n/)
	vista.$destroy()
})

test('CA2/CA3: el historial usa los endpoints del contrato y no toca el borrador', () => {
	const src = fuente(RUTA_HISTORIAL)
	assert.match(src, /devoluciones\/clients\//)
	assert.match(src, /count_only=1/)
	// Venta de origen de una nota.
	assert.match(src, /\/sale/)
	// Abrir y cerrar consultas no cambia el borrador: no escribe en el store de devoluciones.
	assert.doesNotMatch(src, /commit\(\s*['"]devoluciones\//)
})

test('CA2: la tabla muestra nota, fecha, total y venta con scroll horizontal local', () => {
	const src = fuente(RUTA_HISTORIAL)
	assert.match(src, /num_receipt/)
	assert.match(src, /created_at/)
	assert.match(src, /total/)
	assert.match(src, /venta/)
	assert.match(src, /overflow-x:\s*auto/)
})

test('CA3: el detalle permite volver al historial e imprimir', () => {
	const src = fuente(RUTA_HISTORIAL)
	assert.match(src, /volver/i)
	assert.match(src, /imprim/i)
})

test('CA1: Index declara client_for_history y monta el historial con key por id', () => {
	const src = fuente(RUTA_INDEX)
	assert.match(src, /client_for_history/)
	assert.match(src, /historial-cliente/)
	assert.match(src, /:key=["']client_for_history\.id["']/)
})

/**
 * Evalúa el computed client_for_history de Index con un estado de store dado.
 *
 * @param {object} state Estado del módulo devoluciones.
 * @returns {object|null}
 */
function client_for_history(state) {
	const index = cargar(RUTA_INDEX).default
	const vista = new Vue({
		...index,
		render: h => h('div'),
		beforeCreate() {
			this.$store = { state: { devoluciones: state } }
		},
	})
	return vista.client_for_history
}

const BASE = { tipo: 'venta', sale: null, num_sale: '', client: { id: 4, name: 'Beto' }, provider_order: null }

test('CA1: con cliente, modo Venta, sin venta ni número devuelve el cliente', () => {
	const cliente = client_for_history(BASE)
	assert.equal(cliente.id, 4)
	assert.equal(cliente.name, 'Beto')
})

test('CA1: un número de sólo espacios cuenta como vacío', () => {
	assert.equal(client_for_history({ ...BASE, num_sale: '   ' }).id, 4)
})

test('CA1: es null sin cliente, con número, con venta o en modo Compra', () => {
	assert.equal(client_for_history({ ...BASE, client: null }), null)
	assert.equal(client_for_history({ ...BASE, num_sale: '1520' }), null)
	assert.equal(client_for_history({ ...BASE, sale: { id: 1 } }), null)
	assert.equal(client_for_history({ ...BASE, tipo: 'compra' }), null)
})
