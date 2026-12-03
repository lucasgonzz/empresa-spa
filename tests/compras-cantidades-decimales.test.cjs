// Misión compras-cantidades-decimales (3/12/2026) — criterios CA9 y CA10.
//
// Las cantidades de una compra (pedida y recibida) y las entregas de acopio aceptan hasta 2
// decimales (2,5 kg; 1,25 m). Se prueba sin navegador ni servidor, con node --test:
//   - CA9: el modelo `provider_order` declara `variable_decimals {min:0,max:2}` en `amount` y
//     `received`, de donde el input toma step "0.01" y la normalización muestra "2" / "2.5" / "1.25".
//   - CA10: el botón "Dif" calcula la diferencia sin ruido de float, y el modal de entregas de
//     acopio tiene `step="0.01"` y marca todo como entregado sin ruido de float.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')

/**
 * Devuelve la definición de una columna del pivote de artículos de la compra.
 *
 * @param {string} clave 'amount' | 'received'.
 * @returns {object}
 */
function propiedad_del_pivote(clave) {
	const modelo = cargar('models/provider_order.js').default
	const encontradas = []
	function buscar(nodo) {
		if (!nodo || typeof nodo !== 'object') return
		if (Array.isArray(nodo.properties_to_set)) {
			nodo.properties_to_set.forEach(prop => { if (prop.key === clave) encontradas.push(prop) })
		}
		Object.keys(nodo).forEach(k => buscar(nodo[k]))
	}
	buscar(modelo)
	assert.ok(encontradas.length >= 1, 'No se encontró ' + clave + ' en properties_to_set de provider_order.js')
	return encontradas[0]
}

// moment y numeral no intervienen en las funciones de decimales: se reemplazan por objetos vacíos.
const formato = cargar('common-vue/mixins/generals/formatting.js', { moment: {}, numeral: {} }).default.methods

test('CA9: amount y received de la compra aceptan hasta 2 decimales', () => {
	['amount', 'received'].forEach(clave => {
		const prop = propiedad_del_pivote(clave)
		assert.deepEqual(prop.variable_decimals, { min: 0, max: 2 }, clave + ' tiene que declarar variable_decimals {min:0,max:2}')
		assert.equal(formato.get_number_input_step(prop), '0.01', clave + ' tiene que tener step 0.01')
	})
})

test('CA9: la normalización muestra enteros sin ceros y decimales sin ceros de más', () => {
	assert.equal(formato.format_number_variable_decimals('2.00', 0, 2), '2')
	assert.equal(formato.format_number_variable_decimals('2.50', 0, 2), '2.5')
	assert.equal(formato.format_number_variable_decimals('1.25', 0, 2), '1.25')
	assert.equal(formato.format_number_variable_decimals('10.00', 0, 2), '10')
})

/**
 * Corre BtnViewReceivedDiff.viewDiff() con una compra de un solo artículo y devuelve lo que
 * manda al store.
 *
 * @param {string} pedida Cantidad pedida tal como llega de la API ("2.30").
 * @param {string} recibida Cantidad recibida tal como llega de la API ("2.10").
 * @returns {Array<object>}
 */
function diff_de(pedida, recibida) {
	const componente = cargar('components/provider/components/orders/BtnViewReceivedDiff.vue').default
	let enviado = null
	// El contexto trae los métodos del componente (viewDiff puede apoyarse en ayudantes propios).
	const contexto = Object.assign({
		model: { articles: [{ id: 1, name: 'Pinza', pivot: { amount: pedida, received: recibida } }] },
		$store: { commit(nombre, valor) { if (nombre === 'provider_order/setImportDiff') enviado = valor } },
		$bvModal: { show() {} },
	}, componente.methods)
	contexto.viewDiff()
	assert.ok(enviado, 'viewDiff no mandó el diff al store')
	return enviado
}

test('CA10: el botón Dif no arrastra ruido de float', () => {
	const parcial = diff_de('2.30', '2.10')
	assert.equal(parcial[0].diff, -0.2)
	assert.equal(parcial[0].status, 'parcial')

	const completo = diff_de('2.50', '2.50')
	assert.equal(completo[0].diff, 0)
	assert.equal(completo[0].status, 'completo')
})

test('CA10: el modal de entregas de acopio acepta decimales', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src/components/ventas/modals/unidades-entregadas/Index.vue'), 'utf8')
	const input = fuente.match(/<b-form-input[^>]*add_delivered_amount[^>]*>/)
	assert.ok(input, 'No se encontró el input de add_delivered_amount')
	assert.match(input[0], /step="0\.01"/)

	const componente = cargar('components/ventas/modals/unidades-entregadas/Index.vue').default
	const contexto = {
		local_items: [{ id: 1, amount: 2.3, delivered_amount: 1.1 }],
		$set(lista, indice, valor) { lista[indice] = valor },
	}
	componente.methods.marcar_todo_como_entregado.call(contexto)
	assert.equal(contexto.local_items[0].add_delivered_amount, 1.2)
})

/**
 * Corre el computed `items` de un modal de proveedores del artículo con un pivote cuya cantidad
 * llega como texto decimal desde la API (columna decimal(12,2)) y devuelve la primera fila.
 *
 * @param {string} ruta Componente relativo a src/.
 * @param {object} contexto_extra Datos propios del componente (model / article).
 * @returns {object}
 */
function primera_fila_de(ruta, contexto_extra) {
	const componente = cargar(ruta).default
	// Los mixins globales se simulan con los métodos reales de formatting.js y stubs de price/date.
	const contexto = Object.assign({}, formato, {
		price(valor) { return valor },
		date(valor) { return valor },
	}, contexto_extra)
	return componente.computed.items.call(contexto)[0]
}

test('CA9: los modales de proveedores muestran la última cantidad comprada sin ceros de más', () => {
	const proveedor = cantidad => ({ name: 'Prov', pivot: { amount: cantidad, cost: 1, price: 2, provider_code: 'X' } })
	const casos = [['10.00', '10'], ['2.50', '2,5'], ['1.25', '1,25']]
	casos.forEach(([crudo, esperado]) => {
		const historial = primera_fila_de('components/listado/modals/providers-history/Index.vue', { model: { providers: [proveedor(crudo)] } })
		assert.equal(historial.amount, esperado, 'providers-history: ' + crudo)
		const referencias = primera_fila_de('components/listado/modals/article-providers/CurrentReferences.vue', { article: { providers: [proveedor(crudo)] } })
		assert.equal(referencias.amount, esperado, 'CurrentReferences: ' + crudo)
	})
})
