// Catálogo de artículos en PDF por lista de precios para negocios con precios por categoría o por
// rango, SIN el flag `users.listas_de_precio` (misión soporte-t179-m47, ticket #179 de Gol al Norte).
// Criterios CA10 y CA11 del PLAN (.mision/PLAN.md §2 D1, D4 y §6):
//
//  - store/price_type.js: getter NUEVO `muestra_listas_por_extension` (modo por extensión): flag del dueño
//    apagado + extensión `lista_de_precios_por_categoria` o `lista_de_precios_por_rango_de_cantidad_vendida`
//    del dueño (un empleado usa la de su dueño) + listas que se dibujan (`visibles`). No cambia
//    `muestra_listas`, `visibles` ni `solo_precio_final`.
//  - opciones_de_pdf_tabla.js: `armar_opciones_de_pdf_tabla(perfiles, listas, muestra_listas, modo_por_extension)`
//    con un 4.º parámetro opcional (las llamadas de 3 argumentos dan lo de siempre). En el modo nuevo, cada
//    plantilla sin lista fija vigente ofrece primero "Plantilla" (precio general, price_type_id null) y
//    después "Plantilla — Lista" por cada lista.
//  - `lista_en_juego(perfil, price_type_id, listas)`: la lista que imprimirá el PDF (la elegida en el menú o
//    la fija del diseño) o null si no hay ninguna: sólo en ese caso se consulta el aviso de faltantes.
//  - `texto_aviso_sin_precio(sin_precio, nombre_de_lista)`: texto del toast (singular/plural) o null si no hay
//    faltantes.
//
// Hoy NADA de eso existe: cada test falla por la función o el getter ausente, no por la sintaxis.
//
// Ejecutar con: node --test tests/pdf-catalogo-por-lista-sin-flag.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_OPCIONES = 'components/listado/components/selected-filtered-options/opciones_de_pdf_tabla.js'

/**
 * El módulo de opciones del menú.
 *
 * @returns {Object}
 */
function modulo_de_opciones() {
	return cargar(RUTA_OPCIONES)
}

/**
 * Una función exportada por el módulo de opciones, con mensaje claro si falta.
 *
 * @param {string} nombre
 * @returns {Function}
 */
function funcion_de_opciones(nombre) {
	const modulo = modulo_de_opciones()
	assert.equal(typeof modulo[nombre], 'function', 'opciones_de_pdf_tabla.js tiene que exportar ' + nombre)
	return modulo[nombre]
}

/**
 * El store de listas, sin red: el factory común se reemplaza por un passthrough.
 *
 * @returns {Object}
 */
function store_de_listas() {
	return cargar('store/price_type.js', { '@/store/__base_store': opciones => opciones }).default
}

/**
 * El getter nuevo (o falla diciendo que no existe) y los getters ya existentes, para armar `getters`.
 *
 * @param {Object} state Estado del store de listas.
 * @param {Object} rootState Estado raíz.
 * @returns {Boolean} Lo que contesta `muestra_listas_por_extension`.
 */
function muestra_por_extension(state, rootState) {
	const store = store_de_listas()
	assert.equal(typeof store.getters.muestra_listas_por_extension, 'function', 'price_type tiene que tener el getter muestra_listas_por_extension')
	const getters = {}
	getters.listas = store.getters.listas(state)
	getters.visibles = store.getters.visibles(state, getters)
	return store.getters.muestra_listas_por_extension(state, getters, rootState)
}

// Listas ficticias: la «Precio final» y dos listas propias.
const PRECIO_FINAL = { id: 1, name: 'Precio final', es_precio_final: 1 }
const MAYORISTA = { id: 2, name: 'Mayorista', es_precio_final: 0 }
const MINORISTA = { id: 3, name: 'Minorista', es_precio_final: 0 }
const LISTAS = [PRECIO_FINAL, MAYORISTA, MINORISTA]

/**
 * Estado raíz de un dueño (sin `owner_id`): sus extensiones viajan en `user.extencions`.
 *
 * @param {number} flag Valor de `listas_de_precio` del dueño.
 * @param {Array} slugs Extensiones del dueño.
 * @returns {Object}
 */
function raiz_de_dueno(flag, slugs) {
	return { auth: { authenticated: true, user: { id: 10, listas_de_precio: flag, extencions: slugs.map(function (slug) { return { slug: slug } }) } } }
}

/**
 * Estado raíz de un empleado: usa el flag y las extensiones de su dueño (`user.owner`, `user.owner_extencions`).
 *
 * @param {number} flag Valor de `listas_de_precio` del dueño.
 * @param {Array} slugs Extensiones del dueño.
 * @returns {Object}
 */
function raiz_de_empleado(flag, slugs) {
	return {
		auth: {
			authenticated: true,
			user: {
				id: 11,
				owner_id: 10,
				listas_de_precio: 0,
				extencions: [],
				owner: { id: 10, listas_de_precio: flag },
				owner_extencions: slugs.map(function (slug) { return { slug: slug } }),
			},
		},
	}
}

// --- CA11: getter del store ----------------------------------------------------------------------

test('CA11 getter: dueño con flag apagado, extensión por categoría y listas propias: verdadero', () => {
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno(0, ['lista_de_precios_por_categoria'])), true)
})

test('CA11 getter: la extensión por rango de cantidad vendida también vale', () => {
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno(0, ['lista_de_precios_por_rango_de_cantidad_vendida'])), true)
})

test('CA11 getter: un empleado usa el flag y las extensiones de su dueño', () => {
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_empleado(0, ['lista_de_precios_por_categoria'])), true)
	// Con el flag del DUEÑO prendido, el empleado tampoco entra en el modo nuevo.
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_empleado(1, ['lista_de_precios_por_categoria'])), false)
	// Sin extensión en el dueño, no.
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_empleado(0, [])), false)
})

test('CA11 getter: con el flag prendido (modo de siempre) es falso, con o sin extensión', () => {
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno(1, ['lista_de_precios_por_categoria'])), false)
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno(1, [])), false)
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno('1', ['lista_de_precios_por_categoria'])), false)
})

test('CA11 getter: sin ninguna de las dos extensiones es falso (flag apagado = como hoy)', () => {
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno(0, [])), false)
	assert.equal(muestra_por_extension({ models: LISTAS }, raiz_de_dueno(0, ['ventas_en_dolares'])), false)
})

test('CA11 getter: con sólo la lista «Precio final» o sin listas es falso', () => {
	const extension = ['lista_de_precios_por_categoria']
	assert.equal(muestra_por_extension({ models: [PRECIO_FINAL] }, raiz_de_dueno(0, extension)), false)
	assert.equal(muestra_por_extension({ models: [] }, raiz_de_dueno(0, extension)), false)
})

test('CA11 getter: una sola lista propia sí se dibuja, y sin sesión es falso', () => {
	const extension = ['lista_de_precios_por_categoria']
	assert.equal(muestra_por_extension({ models: [MAYORISTA] }, raiz_de_dueno(0, extension)), true)
	assert.equal(muestra_por_extension({ models: LISTAS }, { auth: { authenticated: false, user: null } }), false)
})

test('CA11 los getters existentes no cambian: muestra_listas sigue pidiendo el flag', () => {
	const store = store_de_listas()
	const raiz = raiz_de_dueno(0, ['lista_de_precios_por_categoria'])
	const getters = { listas: LISTAS }
	assert.equal(store.getters.muestra_listas({ models: LISTAS }, getters, raiz), false)
	assert.equal(store.getters.solo_precio_final({ models: LISTAS }, getters, raiz), false)
})

// --- CA10: menú de impresión en el modo nuevo ----------------------------------------------------

const LISTAS_DEL_MENU = [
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
 * Lo que muestra cada opción como [texto, price_type_id].
 *
 * @param {Array} opciones
 * @returns {Array}
 */
function resumen(opciones) {
	return opciones.map(function (opcion) {
		return [opcion.texto, opcion.price_type_id]
	})
}

test('CA10 modo por extensión: "Plantilla" con el precio de hoy y después "Plantilla — Lista" por cada lista', () => {
	const armar = funcion_de_opciones('armar_opciones_de_pdf_tabla')

	const opciones = armar([plantilla(11, 'Catálogo general', null)], LISTAS_DEL_MENU, false, true)

	assert.deepEqual(resumen(opciones), [
		['Catálogo general', null],
		['Catálogo general — Mayorista', 2],
		['Catálogo general — Minorista', 3],
	])
	assert.equal(opciones[0].profile.id, 11)
})

test('CA10 modo por extensión: plantilla con lista fija vigente es UNA opción; con lista borrada se trata como sin lista', () => {
	const armar = funcion_de_opciones('armar_opciones_de_pdf_tabla')

	assert.deepEqual(resumen(armar([plantilla(10, 'Catálogo Mayorista', 2)], LISTAS_DEL_MENU, false, true)), [['Catálogo Mayorista', null]])
	assert.deepEqual(resumen(armar([plantilla(10, 'Catálogo Mayorista', '2')], LISTAS_DEL_MENU, false, true)), [['Catálogo Mayorista', null]])

	assert.deepEqual(resumen(armar([plantilla(14, 'Catálogo viejo', 99)], LISTAS_DEL_MENU, false, true)), [
		['Catálogo viejo', null],
		['Catálogo viejo — Mayorista', 2],
		['Catálogo viejo — Minorista', 3],
	])
})

test('CA10 modo por extensión: varias plantillas conservan el orden y las claves son únicas', () => {
	const armar = funcion_de_opciones('armar_opciones_de_pdf_tabla')
	const perfiles = [plantilla(10, 'Catálogo Mayorista', 2), plantilla(11, 'Catálogo general', null), plantilla(15, 'Otro', null)]

	const opciones = armar(perfiles, LISTAS_DEL_MENU, false, true)

	assert.deepEqual(resumen(opciones), [
		['Catálogo Mayorista', null],
		['Catálogo general', null],
		['Catálogo general — Mayorista', 2],
		['Catálogo general — Minorista', 3],
		['Otro', null],
		['Otro — Mayorista', 2],
		['Otro — Minorista', 3],
	])
	const claves = opciones.map(function (opcion) {
		return opcion.clave
	})
	assert.equal(new Set(claves).size, claves.length, 'Cada opción necesita una clave distinta para el v-for')
})

test('CA10 las llamadas de tres argumentos dan exactamente lo de hoy (sin el modo nuevo)', () => {
	const armar = funcion_de_opciones('armar_opciones_de_pdf_tabla')
	const perfiles = [plantilla(10, 'Catálogo Mayorista', 2), plantilla(11, 'Catálogo general', null)]

	// Sin listas: una por plantilla.
	assert.deepEqual(resumen(armar(perfiles, LISTAS_DEL_MENU, false)), [['Catálogo Mayorista', null], ['Catálogo general', null]])
	// Con listas (flag prendido): la general NO aparece sola, sólo "Plantilla — Lista".
	assert.deepEqual(resumen(armar(perfiles, LISTAS_DEL_MENU, true)), [
		['Catálogo Mayorista', null],
		['Catálogo general — Mayorista', 2],
		['Catálogo general — Minorista', 3],
	])
	// El 4.º parámetro en falso es lo mismo que no pasarlo.
	assert.deepEqual(resumen(armar(perfiles, LISTAS_DEL_MENU, true, false)), resumen(armar(perfiles, LISTAS_DEL_MENU, true)))
	assert.deepEqual(resumen(armar(perfiles, LISTAS_DEL_MENU, false, false)), resumen(armar(perfiles, LISTAS_DEL_MENU, false)))
})

// --- Lista en juego y aviso de faltantes ---------------------------------------------------------

test('lista_en_juego: la elegida en el menú o la fija del diseño; sin ninguna, null', () => {
	const lista_en_juego = funcion_de_opciones('lista_en_juego')

	assert.equal(lista_en_juego(plantilla(11, 'General', null), 3, LISTAS_DEL_MENU).id, 3)
	assert.equal(lista_en_juego(plantilla(11, 'General', null), '3', LISTAS_DEL_MENU).id, 3)
	assert.equal(lista_en_juego(plantilla(10, 'Fija', 2), null, LISTAS_DEL_MENU).id, 2)
	assert.equal(lista_en_juego(plantilla(11, 'General', null), null, LISTAS_DEL_MENU), null)
	// Lista fija borrada y ninguna elegida: no hay lista en juego (el PDF sale con el precio general).
	assert.equal(lista_en_juego(plantilla(14, 'Vieja', 99), null, LISTAS_DEL_MENU), null)
	// El diseño manda sobre lo elegido, igual que en la API.
	assert.equal(lista_en_juego(plantilla(10, 'Fija', 2), 3, LISTAS_DEL_MENU).id, 2)
})

test('texto_aviso_sin_precio: singular, plural y nada si no faltan', () => {
	const texto = funcion_de_opciones('texto_aviso_sin_precio')

	assert.equal(texto(0, 'Mayorista'), null)
	assert.equal(texto(undefined, 'Mayorista'), null)
	assert.equal(texto(1, 'Mayorista'), '1 artículo no tiene precio en la lista Mayorista: en el PDF sale con el precio vacío')
	assert.equal(texto(3, 'Mayorista'), '3 artículos no tienen precio en la lista Mayorista: en el PDF salen con el precio vacío')
})
