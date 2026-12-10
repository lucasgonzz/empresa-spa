// Misión stock-compras-y-reset-filtrados (parte listado), SPA: criterio CA7 del PLAN.
//
// «Resetear Stock a 0» desde el menú de los FILTRADOS tiene que alcanzar a todos los artículos del filtro y no sólo
// a los 50 de la página descargada: el modal pide al back el total real, lo muestra, y al confirmar manda los
// FILTROS (no ids) a un endpoint que trabaja en segundo plano. Con selección manual (filas tildadas) siguen yendo ids
// por el PUT de siempre. Sin red ni navegador: node --test.
//
// Ejecutar con: node --test tests/listado-reset-stock-filtrados.test.cjs
//
// ---------------------------------------------------------------------------------------------------------------
// CONTRATO que fija este archivo (el PLAN §2.D nombra los archivos; las firmas y los textos se fijan acá)
// ---------------------------------------------------------------------------------------------------------------
//  src/utils/stock_reset_request.js (exports con nombre, funciones puras):
//    - build_reset_request(use_filtered_source, active_filters, ids): con true devuelve
//      {method: 'post', url: 'article/reset-stock/to-0/filtrados', body: {filters}}; con false devuelve
//      {method: 'put', url: 'article/reset-stock/to-0', body: {articles_id}}.
//    - filtered_confirm_text(total): "Se va a poner en 0 el stock de los {total} artículos filtrados (todos, no sólo
//      los de la página). ¿Seguro?", con el total con separador de miles.
//    - counting_text: "Contando los artículos filtrados…" (constante exportada).
//  src/components/listado/modals/ConfirmResetStock.vue:
//    - en mounted escucha $root 'bv::modal::show' (handler(bvEvent, modal_id)); en beforeDestroy lo desuscribe ($off).
//    - modo filtrados (remembered_options_from_filter() true): con modal_id 'confirm-reset-stock' toma
//      resolve_active_filters_for_export(); sin filtros avisa con $toast.error y cierra el modal; con filtros hace
//      POST article/reset-stock/to-0/filtrados/contar {filters} y guarda la respuesta `total` en `filtered_total`.
//    - el `text` que recibe <confirm> sale de un computed: contando → counting_text; con total → filtered_confirm_text;
//      en modo selección → "¿Seguro que quiere resetear el stock a 0?" (el de hoy).
//    - resetStock() en modo filtrados: POST article/reset-stock/to-0/filtrados {filters} (sin articles_id), toast
//      "Se está poniendo en cero el stock de N artículos. …" y cierra el modal. NUNCA llama resolve_articles() ni
//      el alert() de "Solo se tienen en cuenta los 50 descargados". En modo selección: igual que hoy (ids, PUT, loadModel).
//    - el indicador global de carga (auth/setLoading) sólo dura cada pedido, no el trabajo en segundo plano.
//  src/components/common/procesos-en-segundo-plano/tipos.js: entrada `reseteo_stock`.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Id del modal de confirmación que abre el menú de «Resetear Stock a 0». */
const ID_DEL_MODAL = 'confirm-reset-stock'

/** Filtros activos de ejemplo (proveedor igual a 12), con la forma que manda el listado. */
const FILTROS = [{ key: 'provider_id', type: 'search', igual_que: 12 }]

/**
 * Deja correr las promesas pendientes (los .then de los pedidos simulados).
 *
 * @returns {Promise<void>}
 */
function vaciar_promesas() {
	return new Promise(resolver => setImmediate(resolver))
}

/**
 * Junta los métodos y los computed de un componente y de sus mixins (recursivo, el componente pisa al mixin).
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
 * Arma una "instancia" de ConfirmResetStock sin Vue: las opciones del componente y de sus mixins aplicadas sobre un
 * contexto con los colaboradores simulados ($api, $store, $toast, $root, $bvModal, loadModel y el alert global).
 *
 * @param {object} opciones
 * @param {boolean} opciones.filtrados true = modo «todos los filtrados»; false = selección manual.
 * @param {Array} opciones.filtros Filtros activos que devuelve resolve_active_filters_for_export().
 * @param {Array} opciones.seleccion Registros que devuelve resolve_articles() en modo selección.
 * @param {number} opciones.total Total que responde el endpoint de conteo.
 * @returns {object} {ctx, llamadas, componente, disparar_show, alertas}
 */
function montar(opciones) {
	const componente = cargar('components/listado/modals/ConfirmResetStock.vue').default
	const { methods, computed } = juntar_opciones(componente, { methods: {}, computed: {} })

	// Registro de todo lo que el componente le pide a sus colaboradores.
	const llamadas = {
		post: [],
		put: [],
		get: [],
		commits: [],
		cargas: [],
		toasts_ok: [],
		toasts_error: [],
		ocultar: [],
		root_on: [],
		root_off: [],
		root_emit: [],
		resolve_articles: 0,
		alert_filtrados: 0,
		load_model: [],
		alertas: [],
	}

	const ctx = {
		$api: {
			post(url, cuerpo) {
				llamadas.post.push({ url, cuerpo })
				if (/filtrados\/contar$/.test(url)) {
					return Promise.resolve({ data: { total: opciones.total } })
				}
				return Promise.resolve({ data: { message: 'ok', total: opciones.total, background_process_id: 9 } })
			},
			put(url, cuerpo) {
				llamadas.put.push({ url, cuerpo })
				return Promise.resolve({ data: {} })
			},
			get(url) {
				llamadas.get.push({ url })
				return Promise.resolve({ data: {} })
			},
		},
		$store: {
			state: { article: { filtered: [], total_filter_results: opciones.total, selected: [] } },
			commit(nombre, valor) {
				llamadas.commits.push({ nombre, valor })
				if (nombre === 'auth/setLoading') {
					llamadas.cargas.push(valor)
				}
			},
			dispatch() {
				return Promise.resolve()
			},
		},
		$toast: {
			success(mensaje) { llamadas.toasts_ok.push(String(mensaje)) },
			error(mensaje) { llamadas.toasts_error.push(String(mensaje)) },
		},
		$root: {
			$on(evento, manejador) { llamadas.root_on.push({ evento, manejador }) },
			$off(evento, manejador) { llamadas.root_off.push({ evento, manejador }) },
			$emit(evento, ...argumentos) { llamadas.root_emit.push({ evento, argumentos }) },
		},
		$bvModal: {
			show() {},
			hide(id) { llamadas.ocultar.push(id) },
		},
		loadModel(modelo, id) { llamadas.load_model.push({ modelo, id }) },
		// Lo que resuelve el origen de los datos del listado: se simula para no depender del store real.
		remembered_options_from_filter() { return opciones.filtrados },
		resolve_active_filters_for_export() { return opciones.filtros },
		resolve_articles() {
			llamadas.resolve_articles++
			return opciones.seleccion
		},
		resolve_models() {
			llamadas.resolve_articles++
			return opciones.seleccion
		},
		alert_filtrados() { llamadas.alert_filtrados++ },
		// Los helpers de render de Vue 2 que usa la plantilla compilada: devuelven el árbol como datos.
		_c(etiqueta, datos) { return { etiqueta, datos } },
	}

	// Métodos del componente y de los mixins, atados al contexto SIN pisar los colaboradores simulados de arriba.
	Object.keys(methods).forEach(nombre => {
		if (!Object.prototype.hasOwnProperty.call(ctx, nombre)) {
			ctx[nombre] = methods[nombre].bind(ctx)
		}
	})
	// Computed como propiedades calculadas en cada lectura.
	Object.keys(computed).forEach(nombre => {
		if (!Object.prototype.hasOwnProperty.call(ctx, nombre)) {
			Object.defineProperty(ctx, nombre, { get() { return computed[nombre].call(ctx) }, configurable: true })
		}
	})
	// Data inicial del componente (filtered_total y lo que declare).
	if (typeof componente.data === 'function') {
		Object.assign(ctx, componente.data.call(ctx))
	}

	// El alert global del navegador (alert_filtrados.js lo usa) queda registrado.
	global.alert = function (mensaje) { llamadas.alertas.push(String(mensaje)) }

	/**
	 * Dispara el evento que manda bootstrap-vue cuando se abre un modal: ($root.$emit('bv::modal::show', bvEvent, id)).
	 *
	 * @param {string} id Id del modal que se abre.
	 * @returns {Promise<void>}
	 */
	function disparar_show(id) {
		llamadas.root_on
			.filter(registro => registro.evento === 'bv::modal::show')
			.forEach(registro => registro.manejador.call(ctx, {}, id))
		return vaciar_promesas()
	}

	// El componente se suscribe en mounted (si no lo hace, el modal nunca pide el total).
	if (typeof componente.mounted === 'function') {
		componente.mounted.call(ctx)
	}

	return { ctx, llamadas, componente, disparar_show }
}

/**
 * Texto que recibe <confirm> según lo que dibuja la plantilla del componente con el estado actual.
 *
 * @param {object} montado Resultado de montar().
 * @returns {string}
 */
function texto_del_confirm(montado) {
	const arbol = montado.componente.render.call(montado.ctx)
	return String(arbol.datos.attrs.text)
}

test.afterEach(() => {
	delete global.alert
})

test('el pedido de filtrados manda filtros y no ids; el de selección manda ids por PUT', () => {
	const { build_reset_request } = cargar('utils/stock_reset_request.js')

	assert.deepEqual(
		build_reset_request(true, FILTROS, [1, 2, 3]),
		{ method: 'post', url: 'article/reset-stock/to-0/filtrados', body: { filters: FILTROS } },
		'filtrados: POST con los filtros y sin articles_id'
	)
	assert.deepEqual(
		build_reset_request(false, FILTROS, [1, 2, 3]),
		{ method: 'put', url: 'article/reset-stock/to-0', body: { articles_id: [1, 2, 3] } },
		'selección: PUT con los ids, como hoy'
	)
})

test('el texto muestra el total', async () => {
	const utilidades = cargar('utils/stock_reset_request.js')
	assert.match(utilidades.filtered_confirm_text(250), /250 artículos filtrados/)
	assert.match(utilidades.filtered_confirm_text(250), /todos, no sólo los de la página/)
	assert.match(utilidades.filtered_confirm_text(30000), /30\.000/, 'el total grande se muestra con separador de miles')
	assert.match(utilidades.counting_text, /^Contando/)

	// En el componente: mientras cuenta dice "Contando…" y cuando llega la respuesta muestra el total real.
	const montado = montar({ filtrados: true, filtros: FILTROS, seleccion: [], total: 250 })
	await montado.disparar_show(ID_DEL_MODAL)
	assert.match(texto_del_confirm(montado), /250/, 'con el total ya recibido el texto trae 250')
	assert.doesNotMatch(texto_del_confirm(montado), /^¿Seguro que quiere resetear el stock a 0\?$/, 'ya no es el texto fijo de antes')

	const contando = montar({ filtrados: true, filtros: FILTROS, seleccion: [], total: 250 })
	// Pedido que todavía no responde: el texto tiene que decir que está contando.
	contando.ctx.$api.post = function () { return new Promise(function () {}) }
	await contando.disparar_show(ID_DEL_MODAL)
	assert.match(texto_del_confirm(contando), /^Contando/, 'mientras llega el total dice "Contando…"')
})

test('ConfirmResetStock en filtrados cuenta, manda filtros y no llama resolve_articles ni alert', async () => {
	const montado = montar({ filtrados: true, filtros: FILTROS, seleccion: [{ id: 1 }, { id: 2 }], total: 250 })

	await montado.disparar_show(ID_DEL_MODAL)

	assert.equal(montado.llamadas.post.length, 1, 'al abrir el modal pide el total al back')
	assert.equal(montado.llamadas.post[0].url, 'article/reset-stock/to-0/filtrados/contar')
	assert.deepEqual(montado.llamadas.post[0].cuerpo, { filters: FILTROS })
	assert.equal(montado.ctx.filtered_total, 250, 'guarda el total real que respondió el back')

	montado.ctx.resetStock()
	await vaciar_promesas()

	assert.equal(montado.llamadas.post.length, 2, 'al confirmar manda un segundo POST')
	assert.equal(montado.llamadas.post[1].url, 'article/reset-stock/to-0/filtrados')
	assert.deepEqual(montado.llamadas.post[1].cuerpo, { filters: FILTROS }, 'manda los filtros y nada más')
	assert.ok(!('articles_id' in montado.llamadas.post[1].cuerpo), 'no manda ids de lo descargado')
	assert.equal(montado.llamadas.put.length, 0, 'no usa el PUT por ids')

	assert.equal(montado.llamadas.resolve_articles, 0, 'no llama resolve_articles() (ni resolve_models())')
	assert.equal(montado.llamadas.alert_filtrados, 0, 'no llama alert_filtrados()')
	assert.equal(montado.llamadas.alertas.length, 0, 'no aparece el alert() de "Solo se tienen en cuenta los 50 descargados"')

	assert.ok(
		montado.llamadas.toasts_ok.some(mensaje => /Se está poniendo en cero el stock de 250 artículos/.test(mensaje)),
		'avisa con un toast que el reseteo está en marcha'
	)
	assert.ok(
		montado.llamadas.ocultar.indexOf(ID_DEL_MODAL) !== -1
			|| montado.llamadas.root_emit.some(registro => registro.evento === 'bv::hide::modal'),
		'cierra el modal'
	)
})

test('la carga global sólo dura cada pedido (el conteo y el envío), no el trabajo en segundo plano', async () => {
	const montado = montar({ filtrados: true, filtros: FILTROS, seleccion: [], total: 250 })

	await montado.disparar_show(ID_DEL_MODAL)
	montado.ctx.resetStock()
	await vaciar_promesas()

	assert.deepEqual(montado.llamadas.cargas, [true, false, true, false], 'prende y apaga el indicador una vez por pedido y termina apagado')
	const ultimo_mensaje = montado.llamadas.commits.filter(c => c.nombre === 'auth/setMessage').pop()
	assert.ok(ultimo_mensaje && ultimo_mensaje.valor === '', 'el mensaje global queda vacío al terminar')
})

test('sin filtros activos avisa, cierra y no pide nada', async () => {
	const montado = montar({ filtrados: true, filtros: [], seleccion: [], total: 250 })

	await montado.disparar_show(ID_DEL_MODAL)

	assert.equal(montado.llamadas.post.length, 0, 'sin filtros no pide el total')
	assert.ok(montado.llamadas.toasts_error.length >= 1, 'avisa con un toast de error')
	assert.ok(
		montado.llamadas.ocultar.indexOf(ID_DEL_MODAL) !== -1
			|| montado.llamadas.root_emit.some(registro => registro.evento === 'bv::hide::modal'),
		'cierra el modal'
	)
})

test('la selección manda ids por PUT, como hoy, y no cuenta ni usa el endpoint de filtrados', async () => {
	const montado = montar({ filtrados: false, filtros: FILTROS, seleccion: [{ id: 11 }, { id: 12 }, { id: 13 }], total: 250 })

	await montado.disparar_show(ID_DEL_MODAL)
	assert.equal(montado.llamadas.post.length, 0, 'en selección no hay conteo')
	assert.equal(texto_del_confirm(montado), '¿Seguro que quiere resetear el stock a 0?', 'el texto es el de hoy')

	montado.ctx.resetStock()
	await vaciar_promesas()

	assert.equal(montado.llamadas.post.length, 0, 'no usa el endpoint de filtrados')
	assert.equal(montado.llamadas.put.length, 1)
	assert.equal(montado.llamadas.put[0].url, 'article/reset-stock/to-0')
	assert.deepEqual(montado.llamadas.put[0].cuerpo, { articles_id: [11, 12, 13] })
	assert.deepEqual(
		montado.llamadas.load_model.map(registro => registro.id),
		[11, 12, 13],
		'recarga cada artículo tocado, como hoy'
	)
})

test('el modal reacciona sólo a su propio id y se desuscribe al destruirse', async () => {
	const montado = montar({ filtrados: true, filtros: FILTROS, seleccion: [], total: 250 })

	assert.ok(montado.llamadas.root_on.some(registro => registro.evento === 'bv::modal::show'), 'escucha bv::modal::show en mounted')

	await montado.disparar_show('otro-modal-cualquiera')
	assert.equal(montado.llamadas.post.length, 0, 'abrir otro modal no pide nada')

	assert.equal(typeof montado.componente.beforeDestroy, 'function', 'tiene beforeDestroy')
	montado.componente.beforeDestroy.call(montado.ctx)
	assert.ok(montado.llamadas.root_off.some(registro => registro.evento === 'bv::modal::show'), 'se desuscribe de bv::modal::show')
})

test('el proceso reseteo_stock tiene su ícono y su etiqueta en la píldora de procesos', () => {
	const { TIPOS, DETALLE_GENERICO } = cargar('components/common/procesos-en-segundo-plano/tipos.js')

	assert.ok(TIPOS.reseteo_stock, 'tipos.js tiene la entrada reseteo_stock')
	assert.equal(TIPOS.reseteo_stock.icono, 'bi-arrow-counterclockwise')
	assert.equal(TIPOS.reseteo_stock.acento, '180, 68, 63')
	assert.equal(TIPOS.reseteo_stock.etiqueta, 'Poner stock en cero')
	assert.equal(TIPOS.reseteo_stock.detalle, DETALLE_GENERICO)
})
