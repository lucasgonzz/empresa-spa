// Misión soporte-t205-m62, ronda 2 (hallazgo MAYOR 1 de la revisión 1): la foto para deshacer vence cuando el
// resultado de «Recalcular precios» deja de estar a la vista. Cerrar el modal (por «Listo», X, Esc o click
// afuera: el evento `hidden` del b-modal) descarta repricing_summary y repricing_snapshot; y reabrirlo siempre
// arranca en el paso de elegir la lista, con los renglones editados intactos.
//
// Carga el componente REAL (Index.vue) y el mixin real, y los ejecuta contra un contexto mínimo (sin montar Vue).
//
// Ejecutar con: node --test tests/budget-repricing-reabrir.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA = 'components/vender/components/remito/total-previus-sales/budget-repricing/Index.vue'
const componente = cargar(RUTA).default
const mixin = cargar('mixins/vender/budget_repricing.js').default

/**
 * Arma un contexto con los métodos reales del componente y del mixin, un store de mentira y un modal espía.
 * Deja el estado de «recién recalculado»: resultado a la vista y foto para deshacer cargada.
 */
function armar_contexto() {
	const renglones_viejos = [{ id: 1, name: 'A', amount: 1, price_vender: 100 }]
	const contexto = {
		modal_id: 'modal-de-prueba',
		selected_price_type_id: null,
		repricing_summary: { total_before: 100, total_after: 90 },
		repricing_snapshot: { items: renglones_viejos, price_type: { id: 1 }, total: 100 },
		llamadas_modal: [],
		commits: [],
		$bvModal: {
			show: id => contexto.llamadas_modal.push(['show', id]),
			hide: id => contexto.llamadas_modal.push(['hide', id]),
		},
		$store: {
			state: { vender: { items: renglones_viejos, price_type: { id: 2 }, total: 90 } },
			commit: (nombre, valor) => {
				contexto.commits.push([nombre, valor])
				if (nombre === 'vender/setItems') {
					contexto.$store.state.vender.items = valor
				}
			},
		},
		setTotal: () => {},
	}
	Object.assign(contexto, componente.methods, mixin.methods)
	return contexto
}

/** Nombre del método enganchado a @hidden del b-modal en el template. */
function manejador_de_hidden() {
	const fuente = fs.readFileSync(path.resolve(__dirname, '..', 'src', RUTA), 'utf8')
	const plantilla = compiler.parseComponent(fuente).template.content
	const coincidencia = plantilla.match(/<b-modal[^>]*?@hidden="(\w+)"/s)
	assert.ok(coincidencia, 'el b-modal escucha el evento hidden')
	return coincidencia[1]
}

test('cerrar el modal (evento hidden) descarta el resultado y la foto para deshacer', () => {
	const contexto = armar_contexto()
	const nombre = manejador_de_hidden()
	assert.equal(typeof contexto[nombre], 'function', 'el método ' + nombre + ' existe en el componente')
	contexto[nombre]()
	assert.equal(contexto.repricing_summary, null)
	assert.equal(contexto.repricing_snapshot, null)
})

test('recalcular, cerrar, editar renglones y reabrir: paso de la lista, sin resultado ni foto, renglones editados', () => {
	const contexto = armar_contexto()
	// Se cierra con «Listo» (el b-modal emite hidden al terminar de cerrarse).
	contexto.close_modal()
	contexto[manejador_de_hidden()]()

	// Se edita el presupuesto: cambia la cantidad de A y se agrega C.
	const editados = [
		{ id: 1, name: 'A', amount: 5, price_vender: 90 },
		{ id: 3, name: 'C', amount: 1, price_vender: 50 },
	]
	contexto.$store.commit('vender/setItems', editados)

	// «Recalcular precios» otra vez.
	contexto.open_modal()
	assert.equal(contexto.repricing_summary, null, 'abre en el paso de elegir la lista')
	assert.equal(contexto.repricing_snapshot, null, 'no hay foto para deshacer')
	assert.deepEqual(contexto.llamadas_modal[contexto.llamadas_modal.length - 1], ['show', 'modal-de-prueba'])

	// «Deshacer» no puede pisar lo editado.
	contexto.undo()
	assert.equal(contexto.$store.state.vender.items, editados, 'los renglones editados siguen')
	assert.equal(contexto.$store.state.vender.items.length, 2)
})

test('open_modal arranca siempre en la lista aunque hubiera quedado un resultado viejo', () => {
	const contexto = armar_contexto()
	contexto.open_modal()
	assert.equal(contexto.repricing_summary, null)
	assert.equal(contexto.repricing_snapshot, null)
})

test('cerrar con «Cancelar» en el paso de la lista no cambia nada', () => {
	const contexto = armar_contexto()
	contexto.repricing_summary = null
	contexto.repricing_snapshot = null
	const items = contexto.$store.state.vender.items
	contexto.close_modal()
	contexto[manejador_de_hidden()]()
	assert.equal(contexto.$store.state.vender.items, items)
	assert.deepEqual(contexto.commits, [])
})
