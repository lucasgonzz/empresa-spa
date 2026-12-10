// Misión stock-compras-y-reset-filtrados, ronda 2 (SPA): «Resetear Stock a 0» en modo filtrados cuando la tabla está
// recortada por algo que NO viaja en los filtros (texto del buscador, sucursal de la barra, o ningún filtro de
// columna con valor). El store lo avisa con `filtered_without_filter_form` = true. En ese caso el modal se comporta
// como antes de la misión: toma los ids de lo descargado (resolve_articles), PUT con articles_id, sin contar ni
// mandar filtros al back (que reaplicaría un filtro más amplio que la tabla).
//
// Ejecutar con: node --test tests/listado-reset-stock-filtrados-recorte.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Id del modal de confirmación que abre el menú de «Resetear Stock a 0». */
const ID_DEL_MODAL = 'confirm-reset-stock'

/** Filtros de columna de ejemplo. */
const FILTROS = [{ key: 'provider_id', type: 'search', igual_que: 12 }]

/**
 * Deja correr las promesas pendientes.
 *
 * @returns {Promise<void>}
 */
function vaciar_promesas() {
	return new Promise(resolver => setImmediate(resolver))
}

/**
 * Junta métodos y computed de un componente y sus mixins (el componente pisa al mixin).
 *
 * @param {object} componente Opciones del componente.
 * @param {object} destino Acumulador {methods, computed}.
 * @returns {object}
 */
function juntar_opciones(componente, destino) {
	(componente.mixins || []).forEach(mixin => juntar_opciones(mixin, destino))
	Object.assign(destino.methods, componente.methods || {})
	Object.assign(destino.computed, componente.computed || {})
	return destino
}

/**
 * Arma una instancia simulada de ConfirmResetStock (sin Vue) con el flag del store configurable.
 *
 * @param {object} opciones
 * @param {boolean} opciones.filtrados true = modo «todos los filtrados».
 * @param {boolean} opciones.sin_form true = `filtered_without_filter_form` del store de artículos.
 * @param {Array} opciones.filtros Lo que devuelve resolve_active_filters_for_export().
 * @param {Array} opciones.seleccion Lo que devuelve resolve_articles().
 * @returns {object}
 */
function montar(opciones) {
	const componente = cargar('components/listado/modals/ConfirmResetStock.vue').default
	const { methods, computed } = juntar_opciones(componente, { methods: {}, computed: {} })
	const llamadas = { post: [], put: [], on: [], hide: [], ok: [], error: [], resolve: 0, load_model: [], alertas: [] }

	const ctx = {
		$api: {
			post(url, cuerpo) {
				llamadas.post.push({ url, cuerpo })
				return Promise.resolve({ data: { total: 7 } })
			},
			put(url, cuerpo) {
				llamadas.put.push({ url, cuerpo })
				return Promise.resolve({ data: {} })
			},
		},
		$store: {
			state: { article: { filtered: [], selected: [], filtered_without_filter_form: opciones.sin_form } },
			commit() {},
		},
		$toast: {
			success(m) { llamadas.ok.push(String(m)) },
			error(m) { llamadas.error.push(String(m)) },
		},
		$root: { $on(evento, manejador) { llamadas.on.push({ evento, manejador }) }, $off() {} },
		$bvModal: { hide(id) { llamadas.hide.push(id) } },
		loadModel(modelo, id) { llamadas.load_model.push({ modelo, id }) },
		remembered_options_from_filter() { return opciones.filtrados },
		resolve_active_filters_for_export() { return opciones.filtros },
		resolve_articles() { llamadas.resolve++; return opciones.seleccion },
		resolve_models() { llamadas.resolve++; return opciones.seleccion },
	}
	Object.keys(methods).forEach(nombre => {
		if (!Object.prototype.hasOwnProperty.call(ctx, nombre)) {
			ctx[nombre] = methods[nombre].bind(ctx)
		}
	})
	Object.keys(computed).forEach(nombre => {
		if (!Object.prototype.hasOwnProperty.call(ctx, nombre)) {
			Object.defineProperty(ctx, nombre, { get() { return computed[nombre].call(ctx) }, configurable: true })
		}
	})
	if (typeof componente.data === 'function') {
		Object.assign(ctx, componente.data.call(ctx))
	}
	if (typeof componente.mounted === 'function') {
		componente.mounted.call(ctx)
	}

	/**
	 * Dispara 'bv::modal::show' como lo hace bootstrap-vue.
	 *
	 * @param {string} id Id del modal.
	 * @returns {Promise<void>}
	 */
	function disparar_show(id) {
		llamadas.on
			.filter(r => r.evento === 'bv::modal::show')
			.forEach(r => r.manejador.call(ctx, { preventDefault() {} }, id))
		return vaciar_promesas()
	}
	return { ctx, llamadas, disparar_show }
}

test('filtrados con el flag en true: ids de lo descargado por PUT, sin conteo ni POST', async () => {
	const m = montar({ filtrados: true, sin_form: true, filtros: FILTROS, seleccion: [{ id: 3 }, { id: 4 }] })
	await m.disparar_show(ID_DEL_MODAL)
	assert.equal(m.llamadas.post.length, 0, 'no pide el conteo')
	assert.equal(m.llamadas.hide.length, 0, 'no cierra el modal')
	assert.equal(m.ctx.confirm_text, '¿Seguro que quiere resetear el stock a 0?')
	m.ctx.resetStock()
	await vaciar_promesas()
	assert.equal(m.llamadas.post.length, 0, 'no manda filtros')
	assert.equal(m.llamadas.put.length, 1)
	assert.equal(m.llamadas.put[0].url, 'article/reset-stock/to-0')
	assert.deepEqual(m.llamadas.put[0].cuerpo, { articles_id: [3, 4] })
	assert.deepEqual(m.llamadas.load_model.map(x => x.id), [3, 4])
})

test('filtrados con el flag en true y sin filtros de columna: no avisa "no hay filtros" y resetea lo descargado', async () => {
	const m = montar({ filtrados: true, sin_form: true, filtros: [], seleccion: [{ id: 9 }] })
	await m.disparar_show(ID_DEL_MODAL)
	assert.equal(m.llamadas.error.length, 0)
	assert.equal(m.llamadas.hide.length, 0)
	m.ctx.resetStock()
	await vaciar_promesas()
	assert.deepEqual(m.llamadas.put[0].cuerpo, { articles_id: [9] })
})

test('filtrados con el flag en false: camino nuevo (cuenta y POST de filtros)', async () => {
	const m = montar({ filtrados: true, sin_form: false, filtros: FILTROS, seleccion: [{ id: 1 }] })
	await m.disparar_show(ID_DEL_MODAL)
	assert.equal(m.llamadas.post.length, 1)
	assert.equal(m.llamadas.post[0].url, 'article/reset-stock/to-0/filtrados/contar')
	assert.deepEqual(m.llamadas.post[0].cuerpo, { filters: FILTROS })
	m.ctx.resetStock()
	await vaciar_promesas()
	assert.equal(m.llamadas.post.length, 2)
	assert.equal(m.llamadas.post[1].url, 'article/reset-stock/to-0/filtrados')
	assert.deepEqual(m.llamadas.post[1].cuerpo, { filters: FILTROS })
	assert.equal(m.llamadas.put.length, 0)
	assert.equal(m.llamadas.resolve, 0, 'no usa resolve_articles')
})

test('selección manual: ids por PUT, sin conteo (el flag no influye)', async () => {
	const m = montar({ filtrados: false, sin_form: false, filtros: FILTROS, seleccion: [{ id: 5 }] })
	await m.disparar_show(ID_DEL_MODAL)
	m.ctx.resetStock()
	await vaciar_promesas()
	assert.equal(m.llamadas.post.length, 0)
	assert.equal(m.llamadas.put[0].url, 'article/reset-stock/to-0')
	assert.deepEqual(m.llamadas.put[0].cuerpo, { articles_id: [5] })
})

test('filtrados sin filtros y flag en false: cancela la apertura con preventDefault', async () => {
	const m = montar({ filtrados: true, sin_form: false, filtros: [], seleccion: [] })
	let evitado = false
	m.llamadas.on.filter(r => r.evento === 'bv::modal::show')
		.forEach(r => r.manejador.call(m.ctx, { preventDefault() { evitado = true } }, ID_DEL_MODAL))
	assert.equal(evitado, true)
	assert.equal(m.llamadas.post.length, 0)
})
