const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const carpeta = 'components/listado/components/price-type-input/'
const tarjeta = cargar(carpeta + 'Index.vue').default
const propiedades = cargar('mixins/listado/payment_method_discounts_addresses_columns.js').default.computed

function abrir_tarjeta({ espejo = false, proveedor = { id: 40, percentage_gain: '70.00' }, pivot = {}, soporte = true,
	legacy = 0, margen_propio = null, precio = null, nueva = false, lista_proveedor = null } = {}) {
	const lista = {
		id: espejo ? 7 : 8,
		es_precio_final: Number(espejo),
		...(soporte ? { supports_article_price_type_provider_margin: true } : {}),
	}
	const fila = { id: lista.id, pivot: { percentage: 12, setear_precio_final: 0, ...pivot } }
	const otra = { id: 99, pivot: { percentage: 15 } }
	const articulo = {
		id: nueva ? null : 888208,
		provider_id: proveedor ? proveedor.id : null,
		provider: proveedor,
		provider_price_list: lista_proveedor,
		percentage_gain: margen_propio,
		price: precio,
		apply_provider_percentage_gain: legacy,
		price_types: nueva ? [otra] : [fila, otra],
	}
	const vista = new Vue({
		...tarjeta,
		propsData: { price_type: lista },
		beforeCreate() {
			// El estado de Vuex real es reactivo: el computed debe actualizarse al escribir el pivote.
			this.$store = { state: { article: { model: Vue.observable(articulo) }, global_notification: {} } }
		},
		methods: {
			...tarjeta.methods,
			can: () => true,
			hasExtencion: () => false,
		},
	})
	return { vista, articulo, fila, otra }
}

test('la preferencia nace compatible y al cambiarla se guarda sólo en la lista editada', () => {
	const { vista, fila, otra } = abrir_tarjeta()
	assert.equal(vista.mostrar_margen_proveedor, true)
	assert.equal(vista.usa_margen_proveedor, false)
	assert.equal(fila.pivot.use_provider_margin, undefined)
	vista.cambiar_margen_proveedor(true)
	assert.equal(vista.usa_margen_proveedor, true)
	assert.equal(fila.pivot.use_provider_margin, true)
	assert.equal(fila.pivot.percentage, 12)
	assert.equal(otra.pivot.use_provider_margin, undefined)
	vista.cambiar_margen_proveedor(false)
	assert.equal(fila.pivot.use_provider_margin, false)
	assert.equal(fila.pivot.percentage, 12)
})

test('Precio final hereda el margen del proveedor histórico sin completar el pivot al abrir', () => {
	const { vista, fila, articulo } = abrir_tarjeta({ espejo: true, legacy: '1', margen_propio: 10 })
	assert.equal(vista.usa_margen_proveedor, true)
	assert.equal(vista.margen_proveedor, 70)
	assert.equal(vista.conserva_margen_propio_legacy, true)
	assert.equal(fila.pivot.use_provider_margin, undefined)
	vista.cambiar_margen_proveedor(false)
	assert.equal(vista.usa_margen_proveedor, false)
	assert.equal(vista.conserva_margen_propio_legacy, false)
	assert.equal(articulo.percentage_gain, 10)
	assert.equal(articulo.apply_provider_percentage_gain, '1')
})

test('al reabrir Precio final, el precio manual prima aunque conserve el margen propio y el del proveedor', () => {
	const { vista, articulo, fila } = abrir_tarjeta({
		espejo: true, legacy: 1, margen_propio: 10, precio: 1234, pivot: { use_provider_margin: true },
	})
	assert.equal(vista.precio_final_manual, true)
	vista.cambiar_modo_precio_final(false)
	assert.equal(vista.precio_final_manual, false)
	assert.equal(articulo.price, null)
	assert.equal(articulo.percentage_gain, 10)
	assert.equal(fila.pivot.use_provider_margin, true)
})

test('la lista asignada del proveedor tiene prioridad, incluido cero, y un proveedor ajeno no influye', () => {
	const vigente = abrir_tarjeta({ lista_proveedor: { provider_id: 40, percentage: '0.00' } })
	assert.equal(vigente.vista.margen_proveedor, 0)
	const ajeno = abrir_tarjeta({ lista_proveedor: { provider_id: 41, percentage: '20.00' } })
	assert.equal(ajeno.vista.margen_proveedor, 70)
})

test('en alta se escribe el pivot provisional únicamente al intervenir y la API vieja conserva su editor', () => {
	const { vista, articulo } = abrir_tarjeta({ nueva: true })
	assert.equal(articulo.price_types.some(fila => fila.id === 8), false)
	vista.cambiar_margen_proveedor(true)
	assert.equal(articulo.price_types.find(fila => fila.id === 8).pivot.use_provider_margin, true)
	const vieja = abrir_tarjeta({ soporte: false })
	assert.equal(vieja.vista.mostrar_margen_proveedor, false)
	const antigua = [{ id: 7, es_precio_final: 1 }]
	assert.equal(propiedades.hidden_price_properties.call({ listas_de_la_ficha: antigua }).includes('apply_provider_percentage_gain'), false)
	antigua[0].supports_article_price_type_provider_margin = true
	assert.equal(propiedades.hidden_price_properties.call({ listas_de_la_ficha: antigua }).includes('apply_provider_percentage_gain'), true)
})

function fuente(nombre) {
	return readFileSync(path.join(__dirname, '../src', carpeta, nombre), 'utf8')
}

test('las tres tarjetas muestran Setear precio final antes del input, con el toggle de proveedor debajo', () => {
	const espejo = fuente('Index.vue')
	const comun = fuente('ContPriceType.vue')
	const moneda = fuente('PriceTypeMonedas.vue')
	for (const [archivo, switch_precio, margen, switch_proveedor] of [
		[espejo, '<price-mode-switch', 'label="Margen de ganancia"', '<provider-margin-switch'],
		[comun, '<price-mode-switch', 'aria-label="Margen de ganancia"', '<slot name="provider-margin">'],
		[moneda, '<price-mode-switch', 'aria-label="Margen de ganancia"', '<slot name="provider-margin">'],
	]) {
		assert.ok(archivo.indexOf(switch_precio) >= 0, 'Tiene selector de precio manual')
		assert.ok(archivo.indexOf(switch_precio) < archivo.indexOf(margen), 'El selector precede al margen')
		assert.ok(archivo.indexOf(margen) < archivo.indexOf(switch_proveedor), 'La opción del proveedor sigue al margen')
	}
	assert.match(espejo, /:value="margen_proveedor_aplicado"\s+disabled/)
	assert.match(comun, /:disabled="usa_margen_proveedor"/)
	assert.match(moneda, /:disabled="usa_margen_proveedor"/)
})
