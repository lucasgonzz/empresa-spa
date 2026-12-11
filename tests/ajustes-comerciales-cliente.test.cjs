const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const ajustes = cargar('mixins/vender/ajustes_del_cliente.js', {
	'@/mixins/vender_set_total': {},
	'@/mixins/vender/diseno_de_vender': {},
}).default
const cliente_modelo = cargar('models/client.js').default

const descuento = { id: 10, name: 'Mayorista', percentage: 15 }
const recargo = { id: 20, name: 'Financiación', percentage: 5 }
const ajuste_manual = { id: 30, name: 'Local', percentage: 7 }
const cliente = {
	id: 44,
	name: 'Cliente de prueba',
	discounts: [descuento],
	surchages: [recargo],
	discounts_in_article_prices: true,
	surchages_in_article_prices: true,
	discounts_in_services: true,
	surchages_in_services: true,
}

/** Ejecuta el mixin sobre las mismas propiedades de Vuex que persisten en Vender. */
function vendedor(activada, options = {}) {
	const vender = {
		discounts_id: [],
		surchages_id: [],
		aplicar_descuentos_directo_a_items: 0,
		aplicar_recargos_directo_a_items: 0,
		discounts_in_services: 0,
		surchages_in_services: 0,
		...options,
	}
	const opciones = {
		setDiscountsId: 'discounts_id',
		setSurchagesId: 'surchages_id',
		setDiscountsInServices: 'discounts_in_services',
		setSurchagesInServices: 'surchages_in_services',
	}
	const mensajes = []
	const vm = {
		hasExtencion(slug) {
			return activada && slug === 'descuentos_recargos_por_cliente'
		},
		$store: {
			getters: {},
			state: { vender, discount: { models: [descuento, ajuste_manual] }, surchage: { models: [recargo] } },
			commit(mutation, value) {
				const nombre = mutation.split('/')[1]
				vender[opciones[nombre] || nombre.replace(/^set_/, '')] = value
			},
		},
		$toast: { info: mensaje => mensajes.push(mensaje) },
		setTotal() {},
		etapa_donde_se_dibuja_elemento_de_vender() {},
		porcentaje_es: valor => valor,
		...ajustes.methods,
	}
	return { vm, vender, mensajes }
}

test('la ficha muestra un único editor con interruptores por empresa habilitada', () => {
	const editor = cliente_modelo.properties.find(prop => prop.key === 'ajustes_comerciales')
	assert.equal(editor?.if_has_extencion, 'descuentos_recargos_por_cliente')
	assert.equal(typeof editor?.form_component, 'function')
	assert.ok(!cliente_modelo.properties.some(prop => ['discounts', 'surchages'].includes(prop.key) && !prop.not_show_on_form))
})

test('elegir el cliente activa los vínculos, las cuatro preferencias y avisa las cantidades', () => {
	const { vm, vender, mensajes } = vendedor(true)
	vm.aplicar_ajustes_del_cliente(cliente)

	assert.deepEqual(vender.discounts_id, [descuento.id])
	assert.deepEqual(vender.surchages_id, [recargo.id])
	assert.ok(vender.aplicar_descuentos_directo_a_items)
	assert.ok(vender.aplicar_recargos_directo_a_items)
	assert.ok(vender.discounts_in_services)
	assert.ok(vender.surchages_in_services)
	assert.match(mensajes[0], /1 descuento y 1 recargo/)
})

test('una empresa sin extensión puede conservar sus ajustes manuales sin activar vínculos ni preferencias', () => {
	const { vm, vender, mensajes } = vendedor(false, { discounts_id: [ajuste_manual.id] })
	vm.aplicar_ajustes_del_cliente(cliente)

	assert.deepEqual(vender.discounts_id, [ajuste_manual.id])
	assert.deepEqual(vender.surchages_id, [])
	assert.equal(vender.discounts_in_services, 0)
	assert.deepEqual(mensajes, [])
})

test('al retirar al cliente vuelven las preferencias previas y se conservan las modificaciones manuales', () => {
	const { vm, vender } = vendedor(true, { discounts_id: [ajuste_manual.id] })
	vm.aplicar_ajustes_del_cliente(cliente)
	vender.surchages_in_services = 0
	vm.aplicar_ajustes_del_cliente(null)

	assert.deepEqual(vender.discounts_id, [ajuste_manual.id])
	assert.deepEqual(vender.surchages_id, [])
	assert.equal(vender.aplicar_descuentos_directo_a_items, 0)
	assert.equal(vender.aplicar_recargos_directo_a_items, 0)
	assert.equal(vender.discounts_in_services, 0)
	assert.equal(vender.surchages_in_services, 0)
})

test('si los catálogos llegan más tarde se aplican también las preferencias de los ajustes pendientes', () => {
	const { vm, vender } = vendedor(true, { client: cliente })
	vm.$store.state.discount.models = []
	vm.aplicar_ajustes_del_cliente(cliente)
	assert.deepEqual(vender.discounts_id, [])
	assert.equal(vender.aplicar_descuentos_directo_a_items, 0)

	vm.$store.state.discount.models = [descuento]
	vm.aplicar_ajustes_pendientes_del_cliente()

	assert.deepEqual(vender.discounts_id, [descuento.id])
	assert.ok(vender.aplicar_descuentos_directo_a_items)
	assert.ok(vender.discounts_in_services)
})

test('los valores false de la ficha se aplican en Vender y la venta recupera sus opciones al retirar cliente', () => {
	const { vm, vender } = vendedor(true, { discounts_id: [ajuste_manual.id], discounts_in_services: 1 })
	vm.aplicar_ajustes_del_cliente({ ...cliente, discounts_in_services: false })
	assert.equal(vender.discounts_in_services, 0)
	vm.aplicar_ajustes_del_cliente(null)
	assert.equal(vender.discounts_in_services, 1)
})
