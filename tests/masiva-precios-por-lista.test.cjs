// Actualización masiva de artículos: margen de ganancia y precio manual POR LISTA DE PRECIOS
// (misión precios-masivos-listas, CA13 a CA16 del PLAN.md §6).
//
// Componentes bajo prueba:
//   - src/common-vue/components/view/header/opciones-filtrados-seleccion/Update.vue (modal de la masiva)
//   - src/common-vue/components/horizontal-nav/MasiveUpdateHistory.vue (historial de masivas)
//
// Ejecutar con: node --test tests/masiva-precios-por-lista.test.cjs
// No levanta servidores ni usa Playwright: los componentes se arman a mano (sin Vue) con dobles de
// store, permisos (can), extensiones (hasExtencion) y listas (muestra_listas / listas_visibles), igual
// que tests/masiva-confirmar-porcentaje-inventario.test.cjs.
//
// CONTRATO que fija este archivo para el constructor:
//   - Update.vue: método `agregar_tarjetas_precio_por_lista(form_field_cards)` llamado desde set_form();
//     computed `aviso_de_precios_por_lista` (texto o null); `group_has_visible_update_fields` cuenta también
//     las tarjetas armadas a mano; campo `hint` en la tarjeta (pintado con la clase update-field-card__hint);
//     el aviso se pinta con data-testid="masiva-aviso-precios-por-lista".
//   - prop_keys de las tarjetas: percentage_gain_lista_<id> y price_lista_<id> (la lista «Precio final» usa
//     percentage_gain y price, decisión D4); labels "Margen de ganancia — lista <nombre>" y
//     "Precio manual — lista <nombre>"; grupo 'Precio'.
//   - MasiveUpdateHistory.vue: get_prop_label traduce esas dos claves por lista.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_UPDATE = 'common-vue/components/view/header/opciones-filtrados-seleccion/Update.vue'
const RUTA_HISTORIAL = 'common-vue/components/horizontal-nav/MasiveUpdateHistory.vue'

const Update = cargar(RUTA_UPDATE).default
const Historial = cargar(RUTA_HISTORIAL).default

/** Textos exactos de los avisos del grupo Precio (decisiones D2 y D3 del plan). */
const AVISO_POR_CATEGORIA = 'Tus márgenes por lista salen de la categoría de cada artículo: se cambian desde Categorías.'
const AVISO_EN_DOLARES = 'En tu cuenta los precios de cada lista se cargan por moneda: el margen y el precio manual por lista se cambian desde la ficha del artículo.'

/** Propiedades del artículo que importan al grupo Precio (copia mínima de src/models/article.js). */
const PROP_COSTO = { text: 'costo', key: 'cost', type: 'number', type_to_update: 'number', use_to_update: true }
const PROP_MARGEN = {
	text: 'margen de ganancia', key: 'percentage_gain', can: 'article.percentage_gain', type: 'number',
	type_to_update: 'number', use_to_update: true,
	if_has_not_extencions: ['articulo_margen_de_ganancia_segun_lista_de_precios', 'lista_de_precios_por_categoria'],
}
const PROP_PRECIO = {
	text: 'Precio manual', key: 'price', type: 'number', type_to_update: 'number', use_to_update: true,
	if_has_not_extencions: ['articulo_margen_de_ganancia_segun_lista_de_precios', 'lista_de_precios_por_categoria'],
}

/** Listas de la cuenta de ejemplo del plan (§1.4 / CA13). */
const LISTAS = [
	{ id: 1, name: 'Minorista', es_precio_final: 0 },
	{ id: 2, name: 'Mayorista', es_precio_final: 0 },
]

/**
 * Arma el modal de la masiva a mano: métodos y computed reales de Update.vue, con los datos de
 * contexto (store, permisos, extensiones, listas) reemplazados por dobles.
 *
 * @param {object} [opciones]
 * @param {string} [opciones.model_name] Modelo de la masiva.
 * @param {boolean} [opciones.muestra_listas] Getter global `muestra_listas` (flag del dueño y listas reales).
 * @param {object[]} [opciones.listas] Listas visibles, en el orden del store.
 * @param {string[]} [opciones.extensiones] Extensiones activas (excepto la de listas, que sale de muestra_listas).
 * @param {string[]} [opciones.permisos] Permisos que tiene el usuario.
 * @param {object[]} [opciones.props] Propiedades actualizables del modelo.
 * @returns {object} El "this" del componente.
 */
function montar(opciones) {
	const config = Object.assign({
		model_name: 'article',
		muestra_listas: true,
		listas: LISTAS,
		extensiones: [],
		permisos: ['article.percentage_gain'],
		props: [PROP_COSTO, PROP_MARGEN, PROP_PRECIO],
	}, opciones || {})

	const vista = Object.assign({}, Update.methods, {
		model_name: config.model_name,
		muestra_listas: config.muestra_listas,
		listas_visibles: config.listas,
		form_field_cards: [],
		selected_group_title: null,
		$store: { state: { price_type: { models: config.listas } } },
		// Con listas reales el flag de la extensión de márgenes por lista sigue a muestra_listas
		// (src/mixins/generals.js: hasExtencion).
		hasExtencion: nombre => {
			if (nombre == 'articulo_margen_de_ganancia_segun_lista_de_precios') {
				return config.muestra_listas
			}
			return config.extensiones.includes(nombre)
		},
		can: permiso => config.permisos.includes(permiso),
		propText: prop => prop.text,
		// Misma regla que el mixin: una prop se oculta si el dueño tiene alguna extensión de if_has_not_extencions.
		showProperty: prop => {
			let oculta = false
			;(prop.if_has_not_extencions || []).forEach(extension => {
				if (vista.hasExtencion(extension)) {
					oculta = true
				}
			})
			return !oculta
		},
		debe_mostrar_selector_neto_bruto: () => false,
	})
	// Las propiedades del modelo: separador de grupo 'Precio' y sus props.
	const propiedades = config.props
	Object.defineProperty(vista, 'properties_to_update', { get: () => propiedades, enumerable: true })
	Object.defineProperty(vista, 'model_properties', { get: () => [{ group_title: 'Precio' }].concat(propiedades), enumerable: true })
	// Computed reales del componente (los que no pisamos arriba), como getters con `this` = vista.
	Object.keys(Update.computed).forEach(nombre => {
		if (['properties_to_update', 'model_properties'].includes(nombre)) {
			return
		}
		Object.defineProperty(vista, nombre, { get: () => Update.computed[nombre].call(vista), enumerable: true })
	})
	return vista
}

/** Prop_keys de las tarjetas armadas, en orden. */
const claves = vista => vista.form_field_cards.map(tarjeta => tarjeta.prop_key)

// ---------------------------------------------------------------------------------------------------
// CA13 — Tarjetas por lista
// ---------------------------------------------------------------------------------------------------

test('CA13: con listas, set_form suma margen y precio manual por cada lista en el grupo Precio', () => {
	const vista = montar()
	vista.set_form()

	const esperadas = ['percentage_gain_lista_1', 'price_lista_1', 'percentage_gain_lista_2', 'price_lista_2']
	// Las globales (margen / precio) siguen escondidas con listas; queda el costo y las 4 nuevas.
	assert.deepEqual(claves(vista), ['cost'].concat(esperadas))

	const por_clave = {}
	vista.form_field_cards.forEach(tarjeta => { por_clave[tarjeta.prop_key] = tarjeta })
	esperadas.forEach(clave => {
		assert.equal(por_clave[clave].kind, 'number', clave + ' es numérica')
		assert.equal(por_clave[clave].group_title, 'Precio', clave + ' va en el grupo Precio')
		assert.equal(typeof por_clave[clave].hint, 'string', clave + ' lleva hint explicativo')
		assert.ok(por_clave[clave].hint.length > 0, clave + ' lleva hint no vacío')
		assert.equal(por_clave[clave].increment_value, '')
		assert.equal(por_clave[clave].decrement_value, '')
		assert.equal(por_clave[clave].set_value, '')
	})
	assert.equal(por_clave.percentage_gain_lista_1.label, 'Margen de ganancia — lista Minorista')
	assert.equal(por_clave.price_lista_1.label, 'Precio manual — lista Minorista')
	assert.equal(por_clave.percentage_gain_lista_2.label, 'Margen de ganancia — lista Mayorista')
	assert.equal(por_clave.price_lista_2.label, 'Precio manual — lista Mayorista')
})

test('CA13: build_flat_form con Aumentar 10 en el margen de Mayorista produce exactamente el item del contrato', () => {
	const vista = montar()
	vista.set_form()
	const tarjeta = vista.form_field_cards.find(t => t.prop_key == 'percentage_gain_lista_2')
	assert.ok(tarjeta, 'existe la tarjeta de margen de la lista Mayorista')
	tarjeta.increment_value = '10'

	assert.deepEqual(vista.build_flat_form(), [{
		label: 'Aumentar el Margen de ganancia — lista Mayorista',
		key: 'increment_percentage_gain_lista_2',
		type: 'number',
		placeholder: 'Porcentaje para aumentar Margen de ganancia — lista Mayorista',
		value: '10',
		round: 0,
	}])
})

test('CA13: Setear precio manual de una lista sale como set_price_lista_<id> sin round', () => {
	const vista = montar()
	vista.set_form()
	const tarjeta = vista.form_field_cards.find(t => t.prop_key == 'price_lista_1')
	assert.ok(tarjeta)
	tarjeta.set_value = '180'

	const plano = vista.build_flat_form()
	assert.equal(plano.length, 1)
	assert.equal(plano[0].key, 'set_price_lista_1')
	assert.equal(plano[0].label, 'Setear el Precio manual — lista Minorista')
	assert.equal(plano[0].value, '180')
	assert.equal('round' in plano[0], false)
})

test('CA13: set_form llama a agregar_tarjetas_precio_por_lista y el método suma al arreglo que recibe', () => {
	const vista = montar()
	assert.equal(typeof vista.agregar_tarjetas_precio_por_lista, 'function', 'el método existe')

	const tarjetas = []
	vista.agregar_tarjetas_precio_por_lista(tarjetas)
	assert.deepEqual(tarjetas.map(t => t.prop_key), ['percentage_gain_lista_1', 'price_lista_1', 'percentage_gain_lista_2', 'price_lista_2'])
})

test('CA13: un grupo Precio con sólo tarjetas por lista (sin permiso de costo) igual aparece en la barra de grupos', () => {
	// Empleado sin permiso: el modelo sólo expone margen/precio global, ocultos por las listas.
	const vista = montar({ props: [PROP_MARGEN, PROP_PRECIO] })
	vista.set_form()

	assert.equal(vista.form_field_cards.length > 0, true, 'hay tarjetas por lista')
	assert.equal(vista.group_has_visible_update_fields('Precio'), true)
	assert.deepEqual(vista.visible_group_items.map(item => item.name), ['Precio'])
})

// ---------------------------------------------------------------------------------------------------
// CA14 — Compatibilidad: donde no aplica, las tarjetas son las de hoy
// ---------------------------------------------------------------------------------------------------

test('CA14: sin muestra_listas las tarjetas son exactamente las de hoy (mismas claves, mismo orden)', () => {
	const vista = montar({ muestra_listas: false })
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost', 'percentage_gain', 'price'])
	vista.form_field_cards.forEach(tarjeta => {
		assert.equal('hint' in tarjeta, false, 'sin hint: la tarjeta se ve como hoy')
	})
})

test('CA14: con otro model_name no se suma ninguna tarjeta por lista', () => {
	const vista = montar({ model_name: 'client', props: [PROP_COSTO] })
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost'])
})

test('CA14: con ventas_en_dolares (listas por moneda) no se suma ninguna tarjeta por lista', () => {
	const vista = montar({ extensiones: ['ventas_en_dolares'] })
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost'])
})

test('CA14: sin el permiso article.percentage_gain sólo hay tarjetas de precio manual por lista', () => {
	const vista = montar({ permisos: [] })
	vista.set_form()
	assert.deepEqual(claves(vista), ['cost', 'price_lista_1', 'price_lista_2'])
})

test('CA14: la lista «Precio final» junto a otras usa las claves globales percentage_gain y price (D4)', () => {
	const listas = [
		{ id: 5, name: 'Precio final', es_precio_final: 1 },
		{ id: 6, name: 'Mayorista', es_precio_final: 0 },
	]
	const vista = montar({ listas: listas })
	vista.set_form()

	assert.deepEqual(claves(vista), ['cost', 'percentage_gain', 'price', 'percentage_gain_lista_6', 'price_lista_6'])
	const margen_final = vista.form_field_cards.find(t => t.prop_key == 'percentage_gain')
	const precio_final = vista.form_field_cards.find(t => t.prop_key == 'price')
	assert.equal(margen_final.label, 'Margen de ganancia — lista Precio final')
	assert.equal(precio_final.label, 'Precio manual — lista Precio final')
	assert.equal(margen_final.group_title, 'Precio')
	assert.equal(precio_final.group_title, 'Precio')
})

// ---------------------------------------------------------------------------------------------------
// CA15 — Avisos del grupo Precio
// ---------------------------------------------------------------------------------------------------

test('CA15: cuenta por categoría (sin listas) muestra el aviso de Categorías', () => {
	const vista = montar({ muestra_listas: false, extensiones: ['lista_de_precios_por_categoria'] })
	assert.equal(vista.aviso_de_precios_por_lista, AVISO_POR_CATEGORIA)
})

test('CA15: cuenta con listas y precios en dólares muestra el aviso de la ficha del artículo', () => {
	const vista = montar({ muestra_listas: true, extensiones: ['ventas_en_dolares'] })
	assert.equal(vista.aviso_de_precios_por_lista, AVISO_EN_DOLARES)
})

test('CA15: en los demás casos el aviso es null', () => {
	assert.equal(montar().aviso_de_precios_por_lista, null, 'con listas normales')
	assert.equal(montar({ muestra_listas: false }).aviso_de_precios_por_lista, null, 'sin listas')
	assert.equal(montar({ muestra_listas: false, extensiones: ['ventas_en_dolares'] }).aviso_de_precios_por_lista, null, 'dólares sin listas')
	assert.equal(montar({ muestra_listas: true, extensiones: ['lista_de_precios_por_categoria'] }).aviso_de_precios_por_lista, null, 'categoría con listas visibles')
})

test('CA15: el template pinta el aviso y el hint con los selectores acordados', () => {
	const fuente = fs.readFileSync(path.join(__dirname, '..', 'src', RUTA_UPDATE), 'utf8')
	assert.match(fuente, /data-testid="masiva-aviso-precios-por-lista"/)
	assert.match(fuente, /aviso_de_precios_por_lista/)
	assert.match(fuente, /update-field-card__hint/)
})

// ---------------------------------------------------------------------------------------------------
// CA16 — Historial: etiquetas de las claves por lista
// ---------------------------------------------------------------------------------------------------

/**
 * Arma el historial a mano con un store de listas doble y las tres piezas que usa get_prop_label.
 *
 * @returns {object} El "this" del componente.
 */
function montar_historial() {
	return Object.assign({}, Historial.methods, {
		// Sólo existe la lista 2; la 9 "se borró después de la masiva".
		nombre_de_registro: (modelo, id) => (modelo == 'price_type' && String(id) == '2' ? 'Mayorista' : null),
		propiedad_del_modelo: clave => (clave == 'cost' ? { text: 'costo', key: 'cost' } : null),
		propText: prop => 'Costo',
		capitalize: texto => texto.charAt(0).toUpperCase() + texto.slice(1),
	})
}

test('CA16: get_prop_label traduce el margen por lista con el nombre de la lista', () => {
	assert.equal(montar_historial().get_prop_label('percentage_gain_lista_2'), 'Margen de ganancia — lista Mayorista')
})

test('CA16: get_prop_label traduce el precio manual por lista; si la lista se borró usa #<id>', () => {
	const historial = montar_historial()
	assert.equal(historial.get_prop_label('price_lista_2'), 'Precio manual — lista Mayorista')
	assert.equal(historial.get_prop_label('price_lista_9'), 'Precio manual — lista #9')
	assert.equal(historial.get_prop_label('percentage_gain_lista_9'), 'Margen de ganancia — lista #9')
})

test('CA16: el resto de las claves se etiquetan igual que hoy', () => {
	const historial = montar_historial()
	assert.equal(historial.get_prop_label('cost'), 'Costo')
	assert.equal(historial.get_prop_label('visible_en_tienda_lista_2'), 'Visible en la tienda, lista Mayorista')
	assert.equal(historial.get_prop_label('stock_minimo_raro'), 'Stock minimo raro')
})
