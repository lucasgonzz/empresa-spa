// Misión servian-equivalentes-en-vender: el modal de búsqueda (search/Modal.vue) reordena sus filas al
// recibirlas (finishSearch → orderAlpabethic). Con equivalentes intercalados por la API (filas con
// `equivalente_de`), ese orden alfabético los despegaba de su original: un equivalente cuyo nombre queda antes
// aparecía arriba del artículo del que es equivalente.
//
// Se escribió ANTES de la implementación: tiene que fallar porque el modal ordena TODAS las filas por nombre,
// no porque el fixture esté roto. Usa los métodos reales del modal (finishSearch y orderAlpabethic) sobre un
// vm falso, con el mismo patrón de tests/search-modal-ver-todas.test.cjs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Mocks que necesita Modal.vue para cargarse sin la SPA. */
const MOCKS_MODAL = {
	'@/common-vue/components/display/TableComponent': {},
	'@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue': {},
}

/**
 * Copia de `component.props` con el default de cada prop (lo que Vue le daría a un componente real).
 *
 * @param {Object} component Componente de un solo archivo ya cargado.
 * @returns {Object}
 */
function props_por_defecto(component) {
	const valores = {}
	Object.entries(component.props || {}).forEach(([nombre, definicion]) => {
		if (definicion && typeof definicion === 'object' && 'default' in definicion) {
			valores[nombre] = typeof definicion.default === 'function' && definicion.type !== Function
				? definicion.default()
				: definicion.default
		} else if (definicion && definicion.type === Boolean) {
			valores[nombre] = false
		}
	})
	return valores
}

/**
 * Modal real de artículos de Vender sobre un vm falso, con `results` ya cargado como lo dejaría la API.
 *
 * @param {Array} filas Filas de `results`, en el orden en que llegan de la API.
 * @returns {Object} vm del modal.
 */
function modal_de_vender(filas) {
	const component = cargar('common-vue/components/search/Modal.vue', MOCKS_MODAL).default
	const vm = Object.assign(component.data(), props_por_defecto(component), {
		_id: 'search-article',
		modal_id: 'search-article-modal',
		model_name: 'article',
		contexto: 'vender',
		query_value: 'zapata',
		prop_to_filter: { key: 'name' },
		props_to_filter: [],
		props_extras: [],
		auto_select: false,
		results: filas,
		$store: { state: { auth: { online: true } } },
		$emit() {},
		foco_en_input() {},
	})
	Object.entries(component.methods).forEach(([nombre, metodo]) => {
		if (!(nombre in vm)) {
			vm[nombre] = metodo.bind(vm)
		}
	})
	Object.entries(component.computed).forEach(([nombre, descriptor]) => {
		if (!(nombre in vm)) {
			Object.defineProperty(vm, nombre, typeof descriptor === 'function'
				? { get: descriptor.bind(vm) }
				: { get: descriptor.get.bind(vm), set: descriptor.set.bind(vm) })
		}
	})
	return vm
}

/** Fila de artículo directo. */
function directo(id, name) {
	return { id, name, is_variant: false }
}

/** Fila de equivalente del artículo `origen`. */
function equivalente(id, name, origen, nombre_origen) {
	return {
		id,
		name,
		is_variant: false,
		equivalente_de: { article_id: origen, name: nombre_origen },
		codigos_compartidos: ['5U0 413 031'],
	}
}

/** Nombres de las filas en el orden de `results`. */
function nombres(vm) {
	return vm.results.map(fila => fila.name)
}

test('un equivalente con nombre anterior a su original queda debajo del original', () => {
	// La API manda el equivalente justo debajo de su original; el modal reordena alfabéticamente.
	const vm = modal_de_vender([
		directo(1, 'Zapata Monroe'),
		equivalente(2, 'Abrazadera Corven', 1, 'Zapata Monroe'),
	])
	vm.finishSearch()
	assert.deepEqual(nombres(vm), ['Zapata Monroe', 'Abrazadera Corven'])
})

test('los directos siguen en orden alfabético y cada grupo de equivalentes va tras su original', () => {
	const vm = modal_de_vender([
		directo(1, 'Zapata Monroe'),
		equivalente(2, 'Abrazadera Corven', 1, 'Zapata Monroe'),
		equivalente(3, 'Zeta Corven', 1, 'Zapata Monroe'),
		directo(4, 'Bujia NGK'),
		equivalente(5, 'Aro NGK', 4, 'Bujia NGK'),
	])
	vm.finishSearch()
	assert.deepEqual(nombres(vm), [
		'Bujia NGK', 'Aro NGK',
		'Zapata Monroe', 'Abrazadera Corven', 'Zeta Corven',
	])
})

test('un original con varias filas por variante lleva el grupo de equivalentes después de la última', () => {
	const vm = modal_de_vender([
		{ id: 1, name: 'Zapata Monroe', is_variant: true, variant_id: 11 },
		{ id: 1, name: 'Zapata Monroe', is_variant: true, variant_id: 12 },
		Object.assign(equivalente(2, 'Abrazadera Corven', 1, 'Zapata Monroe'), { is_variant: true, variant_id: 21 }),
		Object.assign(equivalente(2, 'Abrazadera Corven', 1, 'Zapata Monroe'), { is_variant: true, variant_id: 22 }),
	])
	vm.finishSearch()
	assert.deepEqual(vm.results.map(fila => fila.variant_id), [11, 12, 21, 22])
})

test('sin filas de equivalentes el modal ordena como siempre', () => {
	const vm = modal_de_vender([directo(3, 'Zapata'), directo(2, 'Bujia'), directo(1, 'Amortiguador')])
	vm.finishSearch()
	assert.deepEqual(nombres(vm), ['Amortiguador', 'Bujia', 'Zapata'])
})
