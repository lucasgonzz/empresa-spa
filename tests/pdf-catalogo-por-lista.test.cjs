// Catálogo de artículos en PDF por lista de precios (misión pdf-articulos-listas-cc, ticket #179 de
// Gol al Norte). Criterios CA10 y CA11 del PLAN (.mision/PLAN.md §6 y §7), sobre funciones puras:
//
//  - src/components/listado/components/selected-filtered-options/opciones_de_pdf_tabla.js (NUEVO):
//    `armar_opciones_de_pdf_tabla(perfiles, listas, muestra_listas)` arma las opciones del menú
//    "PDF tabla (plantillas)" del listado de artículos. Devuelve un arreglo, en el orden de los
//    perfiles y, dentro de cada uno, el de las listas, de objetos
//    `{ clave, texto, profile, price_type_id }`:
//      * `clave`: única en todo el arreglo (la usa el v-for del menú como :key).
//      * `texto`: lo que ve el usuario ("Catálogo Mayorista" o "Catálogo — Mayorista").
//      * `profile`: el perfil (plantilla) tal cual vino.
//      * `price_type_id`: lo que se manda en la URL; null = no se manda (la API usa la lista del diseño).
//    Contrato elegido por el test porque el plan (§D5) sólo fija el nombre del archivo: si el
//    Programador prefiere otro nombre de función o de claves, lo cambia acá y lo declara.
//
//  - src/common-vue/components/pdf/disenador-pdf/tabla_del_disenador.js (existente): se le AGREGAN
//    `COLUMNAS_SUGERIDAS_POR_MODELO.article`, la función pura `rotulo_con_lista(columna, nombre_de_lista)`
//    y se verifica que `opciones_para_guardar` conserve letra y alineación de una tabla de catálogo.
//
// Hoy NO existen ni el módulo nuevo ni esas funciones: cada test falla por eso (módulo o función
// ausente), no por la sintaxis. Los módulos se cargan dentro de cada test para que cada uno falle
// por separado.
//
// Ejecutar con: node --test tests/pdf-catalogo-por-lista.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_OPCIONES = 'components/listado/components/selected-filtered-options/opciones_de_pdf_tabla.js'
const RUTA_TABLA = 'common-vue/components/pdf/disenador-pdf/tabla_del_disenador.js'

/**
 * El módulo nuevo de opciones del menú (falla con "no existe" mientras no esté creado).
 *
 * @returns {Object}
 */
function modulo_de_opciones() {
	return cargar(RUTA_OPCIONES)
}

/**
 * La función de armado, con un mensaje claro si el módulo existe pero no la exporta.
 *
 * @returns {Function}
 */
function armar_opciones() {
	const modulo = modulo_de_opciones()
	assert.equal(typeof modulo.armar_opciones_de_pdf_tabla, 'function', 'opciones_de_pdf_tabla.js tiene que exportar armar_opciones_de_pdf_tabla')
	return modulo.armar_opciones_de_pdf_tabla
}

// Datos ficticios (los de §6): tres listas del negocio y plantillas de "Lista de artículos".
const LISTAS = [
	{ id: 1, name: 'Revendedor' },
	{ id: 2, name: 'Mayorista' },
	{ id: 3, name: 'Minorista' },
]

/**
 * Una plantilla de PDF de artículos.
 *
 * @param {number} id
 * @param {string} name
 * @param {number|string|null} price_type_id
 * @returns {Object}
 */
function plantilla(id, name, price_type_id) {
	return { id: id, name: name, model_name: 'article', price_type_id: price_type_id }
}

/**
 * Lo que muestra cada opción como [texto, price_type_id], para comparar de una.
 *
 * @param {Array} opciones
 * @returns {Array}
 */
function resumen(opciones) {
	return opciones.map(function (opcion) {
		return [opcion.texto, opcion.price_type_id]
	})
}

// --- CA10: menú de impresión ---------------------------------------------------------------------

test('CA10 menú sin listas: una opción por plantilla, sin price_type_id (aunque una tenga lista guardada)', () => {
	const armar = armar_opciones()
	const perfiles = [plantilla(10, 'Catálogo Mayorista', 2), plantilla(11, 'Catálogo general', null)]

	const opciones = armar(perfiles, [], false)

	assert.deepEqual(resumen(opciones), [
		['Catálogo Mayorista', null],
		['Catálogo general', null],
	])
	assert.equal(opciones[0].profile.id, 10)
	assert.equal(opciones[1].profile.id, 11)
})

test('CA10 menú con listas: la plantilla con lista fija vigente es UNA opción sin price_type_id', () => {
	const armar = armar_opciones()

	const opciones = armar([plantilla(10, 'Catálogo Mayorista', 2)], LISTAS, true)

	assert.deepEqual(resumen(opciones), [['Catálogo Mayorista', null]])
	assert.equal(opciones[0].profile.id, 10)

	// El id de la lista puede llegar como texto desde la API: sigue siendo la lista 2.
	assert.deepEqual(resumen(armar([plantilla(10, 'Catálogo Mayorista', '2')], LISTAS, true)), [['Catálogo Mayorista', null]])
})

test('CA10 menú con listas: la plantilla sin lista ofrece "Plantilla — Lista" por cada lista, con su id', () => {
	const armar = armar_opciones()

	const opciones = armar([plantilla(11, 'Catálogo general', null)], LISTAS, true)

	assert.deepEqual(resumen(opciones), [
		['Catálogo general — Revendedor', 1],
		['Catálogo general — Mayorista', 2],
		['Catálogo general — Minorista', 3],
	])

	// 0 y vacío también son "sin lista".
	assert.equal(armar([plantilla(12, 'X', 0)], LISTAS, true).length, 3)
	assert.equal(armar([plantilla(13, 'Y', '')], LISTAS, true).length, 3)
})

test('CA10 menú con listas: una plantilla con una lista que ya no existe se trata como sin lista', () => {
	const armar = armar_opciones()

	const opciones = armar([plantilla(14, 'Catálogo viejo', 99)], LISTAS, true)

	assert.deepEqual(resumen(opciones), [
		['Catálogo viejo — Revendedor', 1],
		['Catálogo viejo — Mayorista', 2],
		['Catálogo viejo — Minorista', 3],
	])
})

test('CA10 menú mezclado: respeta el orden de las plantillas y las claves no se repiten', () => {
	const armar = armar_opciones()
	const perfiles = [plantilla(10, 'Catálogo Mayorista', 2), plantilla(11, 'Catálogo general', null), plantilla(15, 'Catálogo Minorista', 3)]

	const opciones = armar(perfiles, LISTAS, true)

	assert.deepEqual(resumen(opciones), [
		['Catálogo Mayorista', null],
		['Catálogo general — Revendedor', 1],
		['Catálogo general — Mayorista', 2],
		['Catálogo general — Minorista', 3],
		['Catálogo Minorista', null],
	])

	const claves = opciones.map(function (opcion) {
		return opcion.clave
	})
	assert.equal(new Set(claves).size, claves.length, 'Cada opción necesita una clave distinta para el v-for')
})

test('CA10 menú: sin plantillas no hay opciones', () => {
	const armar = armar_opciones()

	assert.deepEqual(armar([], LISTAS, true), [])
	assert.deepEqual(armar([], [], false), [])
})

// --- CA11: editor de columnas --------------------------------------------------------------------

test('CA11 rotulo_con_lista: la columna de precio final nombra la lista; el resto queda igual', () => {
	const tabla = cargar(RUTA_TABLA)
	assert.equal(typeof tabla.rotulo_con_lista, 'function', 'tabla_del_disenador.js tiene que exportar rotulo_con_lista')

	const precio = { id: 7, nombre: 'Precio final', rotulo: 'Precio', value_resolver: 'article_final_price', cols: 4 }
	const copia = JSON.parse(JSON.stringify(precio))

	const con_lista = tabla.rotulo_con_lista(precio, 'Mayorista')
	assert.equal(con_lista.nombre, 'Precio final Mayorista')
	assert.equal(con_lista.rotulo, 'Precio Mayorista')
	assert.equal(con_lista.id, 7, 'Conserva el resto de la columna')
	assert.equal(con_lista.cols, 4)
	assert.deepEqual(precio, copia, 'Es una función pura: no muta la columna que recibe')

	// Otra columna, con o sin lista: igual.
	const nombre = { id: 3, nombre: 'Nombre', rotulo: 'Nombre', value_resolver: 'article_name', cols: 10 }
	assert.deepEqual(tabla.rotulo_con_lista(nombre, 'Mayorista'), nombre)

	// Precio final sin lista (vacía o null): igual.
	assert.deepEqual(tabla.rotulo_con_lista(precio, ''), precio)
	assert.deepEqual(tabla.rotulo_con_lista(precio, null), precio)
})

test('CA11 columnas sugeridas de un catálogo de artículos: imagen, nombre y precio final', () => {
	const tabla = cargar(RUTA_TABLA)

	assert.deepEqual(tabla.COLUMNAS_SUGERIDAS_POR_MODELO.article, ['article_first_image', 'article_name', 'article_final_price'])
	// Sin el catálogo de la API (versión vieja), `columnas_sugeridas` usa ese respaldo.
	assert.deepEqual(tabla.columnas_sugeridas('article', null), ['article_first_image', 'article_name', 'article_final_price'])
	// Lo que ya existía no cambia.
	assert.deepEqual(tabla.columnas_sugeridas('sale', null), ['item_name', 'item_amount', 'item_price', 'item_subtotal'])
})

test('CA11 una tabla de catálogo conserva la letra y la alineación editadas al guardar', () => {
	const tabla = cargar(RUTA_TABLA)

	const catalogo = [
		{ id: 1, name: 'Nombre', label: 'Nombre', value_resolver: 'article_name', default_width: 120, order: 1 },
		{ id: 2, name: 'Precio final', label: 'Precio', value_resolver: 'article_final_price', default_width: 50, order: 2 },
	]
	const del_perfil = [
		{ id: 1, pivot: { visible: true, order: 0, width: 150, wrap_content: false, font_size: null, text_align: null } },
		{ id: 2, pivot: { visible: true, order: 1, width: 50, wrap_content: false, font_size: null, text_align: null } },
	]
	const util_mm = 200
	const total = 24

	const armada = tabla.armar_tabla(catalogo, del_perfil, util_mm, total, null)

	// El panel de columna (modo catálogo) edita letra y alineación sobre las columnas de trabajo.
	armada.visibles[0].font_size = 10
	armada.visibles[0].text_align = 'left'
	armada.visibles[1].font_size = 12
	armada.visibles[1].text_align = 'right'

	const guardadas = tabla.opciones_para_guardar(armada.columnas, armada.visibles, util_mm, total)

	assert.equal(guardadas.length, 2)
	assert.equal(guardadas[0].pivot.font_size, 10)
	assert.equal(guardadas[0].pivot.text_align, 'left')
	assert.equal(guardadas[1].pivot.font_size, 12)
	assert.equal(guardadas[1].pivot.text_align, 'right')
	assert.equal(guardadas[1].pivot.visible, true)
})
