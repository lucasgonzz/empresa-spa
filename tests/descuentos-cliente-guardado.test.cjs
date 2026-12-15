// Misión descuentos-cliente-guardado: en la ficha del cliente, el editor de descuentos y recargos
// (AjustesComerciales.vue) tiene que guardar TODOS los que la persona deja marcados.
//
// Causa raíz que se reproduce acá: model/Index.vue le pasa al formulario una COPIA PLANA `{ ...model }` que
// Vue 2 no observa. El editor dibujaba desde esa copia, así que `$set` escribía el valor pero no avisaba a
// nadie: los interruptores conservaban la prop `value` del primer dibujo y cada clic emitía "lo que había al
// abrir la ficha +/- este id", con lo que ganaba el último clic.
//
// Cómo se reproduce sin navegador: se carga el componente real con Vue real, se le pasa un modelo plano
// idéntico al de model/Index.vue y se "dibuja" con un watcher sobre _render() (el árbol sólo se recalcula si
// Vue detectó un cambio de dependencias, igual que en la pantalla). Cada clic se simula como lo hace
// VenderToggle::on_change: toma la prop `value` del ÚLTIMO dibujo, agrega o quita el id y emite `input`.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.config.productionTip = false
Vue.config.devtools = false
Vue.config.silent = true

// Interruptor de ajuste de mentira: sólo declara las props que usa el template para poder leerlas del vnode.
const toggle_de_ajuste_falso = {
	name: 'ToggleDeAjusteDeVenta',
	props: ['ajuste', 'tipo', 'input_id', 'id_prefix', 'disabled', 'value'],
	render(h) { return h('span') },
}
// Interruptor binario de mentira (servicios y precios de artículos).
const vender_toggle_falso = {
	name: 'VenderToggle',
	props: ['input_id', 'disabled', 'value'],
	render(h) { return h('span') },
}

// Componente real con sus dos hijos reemplazados (el helper explota con los imports reales de Vender).
const AjustesComerciales = cargar('components/client/components/clients/AjustesComerciales.vue', {
	'@/components/vender/components/VenderToggle': { __esModule: true, default: vender_toggle_falso },
	'@/components/vender/components/stage-3/ToggleDeAjusteDeVenta': { __esModule: true, default: toggle_de_ajuste_falso },
}).default

// Catálogo de 5 descuentos (ids 11..15) y 5 recargos (ids 21..25) con porcentaje válido.
const DESCUENTOS = [11, 12, 13, 14, 15].map(id => ({ id, name: 'D' + (id - 10), percentage: 5 }))
const RECARGOS = [21, 22, 23, 24, 25].map(id => ({ id, name: 'R' + (id - 20), percentage: 5 }))

/**
 * Arma el editor igual que la ficha real: modelo plano, dibujo por watcher y clics como VenderToggle.
 *
 * @param {object} datos_cliente Campos del cliente (discounts, surchages, opciones).
 * @returns {object} Funciones para operar y leer el editor.
 */
function armar(datos_cliente) {
	// Store falso con los catálogos reactivos.
	const store = {
		state: Vue.observable({
			discount: { models: DESCUENTOS },
			surchage: { models: RECARGOS },
		}),
	}
	const Ctor = Vue.extend(AjustesComerciales)
	Ctor.prototype.$store = store

	// Cliente tal como lo entrega el store y copia plana tal como la entrega model/Index.vue:418-421.
	const cliente = Vue.observable(Object.assign({
		id: 44,
		discounts: [],
		surchages: [],
		discounts_in_services: 0,
		surchages_in_services: 0,
		discounts_in_article_prices: 0,
		surchages_in_article_prices: 0,
	}, datos_cliente))
	const plano = { ...cliente }

	// Se monta como HIJO (con parent): en Vue 2 una instancia raíz SÍ observa los objetos que recibe como prop
	// y taparía el defecto; un componente hijo, como el del formulario real, no los observa.
	const vm = new Ctor({ parent: new Vue(), propsData: { model: plano } })

	// Último árbol dibujado: el watcher sólo lo renueva si Vue detectó un cambio de dependencias.
	let ultimo = null
	vm.$watch(() => vm._render(), vnode => { ultimo = vnode }, { immediate: true })

	// Estado del checkbox nativo en el navegador: cambia solo con cada clic, aunque Vue no redibuje.
	const marcados_en_pantalla = { discounts: new Set(), surchages: new Set() }
	const opciones_en_pantalla = {}
	;['discounts', 'surchages'].forEach(relacion => {
		(plano[relacion] || []).forEach(ajuste => marcados_en_pantalla[relacion].add(ajuste.id))
	})

	/**
	 * Recorre el árbol buscando vnodes de componente.
	 *
	 * @param {object} vnode Raíz.
	 * @param {Function} visitar Se llama con cada vnode que es un componente.
	 * @returns {void}
	 */
	function recorrer(vnode, visitar) {
		if (!vnode) {
			return
		}
		if (vnode.componentOptions) {
			visitar(vnode)
		}
		;(vnode.children || []).forEach(hijo => recorrer(hijo, visitar))
	}

	/**
	 * Busca el interruptor de un ajuste en el último dibujo.
	 *
	 * @param {string} tipo 'descuento' o 'recargo'.
	 * @param {number} id Id del ajuste.
	 * @returns {object} vnode del interruptor.
	 */
	function toggle_de(tipo, id) {
		let encontrado = null
		recorrer(ultimo, vnode => {
			const props = vnode.componentOptions.propsData || {}
			if (props.ajuste && props.ajuste.id === id && props.tipo === tipo) {
				encontrado = vnode
			}
		})
		assert.ok(encontrado, 'no se dibujó el interruptor ' + tipo + ' ' + id)
		return encontrado
	}

	return {
		vm,
		plano,
		/** ids guardados en el modelo para una relación. */
		ids_del_modelo(relacion) {
			return (plano[relacion] || []).map(ajuste => ajuste.id)
		},
		/** Valor de la prop `value` que recibe cada interruptor del tipo, según el último dibujo. */
		value_dibujado(tipo, id) {
			return toggle_de(tipo, id).componentOptions.propsData.value
		},
		/** Clic de la persona en un descuento o recargo: como VenderToggle::on_change (modo arreglo). */
		async clic_ajuste(relacion, id) {
			const tipo = relacion === 'discounts' ? 'descuento' : 'recargo'
			const vnode = toggle_de(tipo, id)
			// El navegador cambia el checkbox nativo por su cuenta.
			const checked = !marcados_en_pantalla[relacion].has(id)
			if (checked) {
				marcados_en_pantalla[relacion].add(id)
			} else {
				marcados_en_pantalla[relacion].delete(id)
			}
			// Lo que hace VenderToggle: parte de la prop `value` del último dibujo.
			const value = vnode.componentOptions.propsData.value
			const nuevo = Array.isArray(value) ? value.slice() : []
			const indice = nuevo.indexOf(id)
			if (checked && indice === -1) {
				nuevo.push(id)
			}
			if (!checked && indice !== -1) {
				nuevo.splice(indice, 1)
			}
			vnode.componentOptions.listeners.input(nuevo)
			await Vue.nextTick()
		},
		/** Clic en un interruptor binario (servicios o precios): emite el booleano del checkbox nativo. */
		async clic_opcion(campo) {
			let encontrado = null
			recorrer(ultimo, vnode => {
				const props = vnode.componentOptions.propsData || {}
				if (props.input_id === 'cliente-' + campo) {
					encontrado = vnode
				}
			})
			assert.ok(encontrado, 'no se dibujó el interruptor ' + campo)
			opciones_en_pantalla[campo] = !opciones_en_pantalla[campo]
			encontrado.componentOptions.listeners.input(opciones_en_pantalla[campo])
			await Vue.nextTick()
		},
		/** Valor `value` que recibe el interruptor binario en el último dibujo. */
		value_de_opcion(campo) {
			let valor
			recorrer(ultimo, vnode => {
				const props = vnode.componentOptions.propsData || {}
				if (props.input_id === 'cliente-' + campo) {
					valor = props.value
				}
			})
			return valor
		},
		/** Cambia el prop `model` como lo hace el formulario al abrir otro cliente. */
		async cambiar_modelo(datos) {
			const otro = { ...Vue.observable(Object.assign({
				id: 99, discounts: [], surchages: [],
				discounts_in_services: 0, surchages_in_services: 0,
				discounts_in_article_prices: 0, surchages_in_article_prices: 0,
			}, datos)) }
			vm._props.model = otro
			await Vue.nextTick()
			await Vue.nextTick()
			return otro
		},
	}
}

/**
 * Pasa ids a objetos de catálogo, como llegan en cliente.discounts / cliente.surchages.
 *
 * @param {Array<object>} catalogo DESCUENTOS o RECARGOS.
 * @param {Array<number>} ids Ids a convertir.
 * @returns {Array<object>}
 */
function objetos(catalogo, ids) {
	return catalogo.filter(ajuste => ids.includes(ajuste.id))
}

test('dos descuentos seguidos sin guardar quedan los dos', async () => {
	const editor = armar({})
	await editor.clic_ajuste('discounts', 11)
	await editor.clic_ajuste('discounts', 12)
	assert.deepEqual(editor.ids_del_modelo('discounts'), [11, 12])
	// Formato que espera la API: objetos con id, sin undefined.
	editor.plano.discounts.forEach(ajuste => {
		assert.equal(typeof ajuste, 'object')
		assert.ok(ajuste && ajuste.id)
	})
})

test('de tres a cinco descuentos no se pierde el anteúltimo', async () => {
	const editor = armar({ discounts: objetos(DESCUENTOS, [11, 12, 13]) })
	await editor.clic_ajuste('discounts', 14)
	await editor.clic_ajuste('discounts', 15)
	assert.deepEqual(editor.ids_del_modelo('discounts'), [11, 12, 13, 14, 15])
})

test('quitar varios y mezclar marcar y desmarcar', async () => {
	const editor = armar({ discounts: objetos(DESCUENTOS, [11, 12, 13, 14, 15]) })
	await editor.clic_ajuste('discounts', 12)
	await editor.clic_ajuste('discounts', 14)
	assert.deepEqual(editor.ids_del_modelo('discounts').sort(), [11, 13, 15])

	const mezcla = armar({ discounts: objetos(DESCUENTOS, [11, 12, 13, 14, 15]) })
	await mezcla.clic_ajuste('discounts', 12)
	await mezcla.clic_ajuste('discounts', 15)
	await mezcla.clic_ajuste('discounts', 12)
	assert.deepEqual(mezcla.ids_del_modelo('discounts').sort(), [11, 12, 13, 14])
})

test('los recargos se acumulan igual', async () => {
	const editor = armar({})
	await editor.clic_ajuste('surchages', 21)
	await editor.clic_ajuste('surchages', 22)
	assert.deepEqual(editor.ids_del_modelo('surchages'), [21, 22])

	const cinco = armar({ surchages: objetos(RECARGOS, [21, 22, 23]) })
	await cinco.clic_ajuste('surchages', 24)
	await cinco.clic_ajuste('surchages', 25)
	assert.deepEqual(cinco.ids_del_modelo('surchages'), [21, 22, 23, 24, 25])
	// Los descuentos no se tocan al editar recargos.
	assert.deepEqual(cinco.ids_del_modelo('discounts'), [])
})

test('el editor se redibuja con lo elegido', async () => {
	const editor = armar({})
	await editor.clic_ajuste('discounts', 11)
	await editor.clic_ajuste('discounts', 12)
	// El siguiente dibujo le pasa a cada interruptor todos los ids elegidos.
	DESCUENTOS.forEach(ajuste => {
		assert.deepEqual(editor.value_dibujado('descuento', ajuste.id), [11, 12])
	})

	// Interruptor binario: tras prenderlo se dibuja activo y el modelo lo lleva.
	assert.equal(editor.value_de_opcion('discounts_in_services'), false)
	await editor.clic_opcion('discounts_in_services')
	assert.equal(editor.value_de_opcion('discounts_in_services'), true)
	assert.equal(Number(editor.plano.discounts_in_services), 1)
	await editor.clic_opcion('discounts_in_services')
	assert.equal(editor.value_de_opcion('discounts_in_services'), false)
	assert.equal(Number(editor.plano.discounts_in_services), 0)
})

test('al cambiar de cliente el editor toma el nuevo', async () => {
	const editor = armar({ discounts: objetos(DESCUENTOS, [11, 12]) })
	await editor.clic_ajuste('discounts', 13)
	const otro = await editor.cambiar_modelo({ surchages: objetos(RECARGOS, [21]) })
	assert.deepEqual(editor.value_dibujado('descuento', 11), [])
	assert.deepEqual(editor.value_dibujado('recargo', 21), [21])
	// Y los clics siguientes parten del cliente nuevo, no del anterior (se guarda en el modelo nuevo).
	assert.deepEqual((otro.discounts || []).map(ajuste => ajuste.id), [])
})
