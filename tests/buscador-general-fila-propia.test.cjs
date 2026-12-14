// Tests de la fila propia del buscador general: en escritorio, si la píldora (300 px) más los filtros en una
// línea no entran en la columna del centro, el buscador baja a su propia fila a todo el ancho.
// Ejecutar con: node --test tests/buscador-general-fila-propia.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA = 'common-vue/components/view/header/ancho_del_buscador.js'
const CARPETA_HEADER = path.resolve(__dirname, '..', 'src/common-vue/components/view/header')

/** Medidas base: encabezado de una pantalla de 1366 sin filtros. */
function medidas(cambios) {
	return Object.assign({
		ancho_total: 1300,
		ancho_izquierda: 200,
		ancho_derecha: 120,
		separacion_columnas: 12,
		anchos_filtros: [],
		separacion_filtros: 10,
	}, cambios || {})
}

/**
 * Elemento falso del DOM. `ancho` es lo que mide hoy en pantalla (offsetWidth), que en un contenedor que
 * envuelve cambia según la disposición.
 */
function elemento(ancho, opciones) {
	let datos = opciones || {}
	return {
		offsetWidth: ancho,
		children: datos.hijos || [],
		estilo: Object.assign({ flexWrap: 'nowrap', columnGap: 'normal', position: 'static', marginLeft: '0px', marginRight: '0px' }, datos.estilo || {}),
		querySelector: function () { return datos.envuelve_adentro ? {} : null },
	}
}

/** Reemplazo de getComputedStyle para los elementos falsos. */
function estilo_de(un_elemento) {
	return un_elemento.estilo
}

test('CA1: caso Servian, tres filtros fijos no entran en la columna central', function () {
	let { necesita_fila_propia } = cargar(RUTA)
	assert.equal(necesita_fila_propia(medidas({ anchos_filtros: [280, 260, 270] })), true)
})

test('CA2: sin filtros en 1366 queda en una fila', function () {
	let { necesita_fila_propia } = cargar(RUTA)
	assert.equal(necesita_fila_propia(medidas()), false)
})

test('CA1: la columna central tiene tope 520, aunque sobre lugar al costado', function () {
	let { necesita_fila_propia } = cargar(RUTA)
	/* 300 de píldora + 10 de separación + 210 de filtros = 520: entra justo */
	assert.equal(necesita_fila_propia(medidas({ ancho_total: 1900, anchos_filtros: [210] })), false)
	assert.equal(necesita_fila_propia(medidas({ ancho_total: 1900, anchos_filtros: [211] })), true)
})

test('CA1: botones laterales muy anchos dejan menos de 300 px al centro', function () {
	let { necesita_fila_propia } = cargar(RUTA)
	/* 1200 - 500 - 420 - 24 = 256 */
	assert.equal(necesita_fila_propia(medidas({ ancho_total: 1200, ancho_izquierda: 500, ancho_derecha: 420 })), true)
})

test('CA3: con el encabezado oculto (ancho 0) no decide nada', function () {
	let { necesita_fila_propia } = cargar(RUTA)
	assert.equal(necesita_fila_propia(medidas({ ancho_total: 0, anchos_filtros: [900] })), null)
})

test('CA3: el ancho en una línea sale de los hijos y no cambia aunque el contenedor envuelva', function () {
	let { ancho_en_una_linea } = cargar(RUTA)
	let armar = function (ancho_contenedor, ancho_grupo) {
		let botones = [elemento(36), elemento(36), elemento(90)]
		let grupo = elemento(ancho_grupo, { hijos: botones, estilo: { flexWrap: 'wrap', columnGap: '8px' } })
		let envoltorio = elemento(ancho_grupo, { hijos: [grupo], envuelve_adentro: true })
		let oculto = elemento(0)
		let menu_flotante = elemento(300, { estilo: { position: 'absolute' } })
		return elemento(ancho_contenedor, {
			hijos: [envoltorio, oculto, menu_flotante, elemento(36, { estilo: { marginLeft: '-1px' } })],
			estilo: { flexWrap: 'wrap', columnGap: '16px' },
		})
	}
	/* (36 + 36 + 90 + 2 * 8) + 16 + 35 */
	assert.equal(ancho_en_una_linea(armar(500, 178), estilo_de), 229)
	assert.equal(ancho_en_una_linea(armar(90, 90), estilo_de), 229)
	assert.equal(ancho_en_una_linea(null, estilo_de), 0)
})

test('CA3: el encabezado desconecta sus observadores antes de destruirse', function () {
	let componente = cargar('common-vue/components/view/header/Index.vue').default
	let desconectados = []
	let observador = function (nombre) {
		return { disconnect: function () { desconectados.push(nombre) } }
	}
	global.window = { removeEventListener: function () {}, cancelAnimationFrame: function () {} }
	let vm = {
		observador_de_tamanos: observador('tamanos'),
		observador_de_cambios: observador('cambios'),
		cuadro_pendiente: null,
	}
	vm.dejar_de_observar_el_ancho = componente.methods.dejar_de_observar_el_ancho
	componente.beforeDestroy.call(vm)
	delete global.window
	assert.deepEqual(desconectados.sort(), ['cambios', 'tamanos'])
})

test('CA1/CA5: la fila propia usa las áreas de tablet y vale sólo en escritorio', function () {
	let fuente = fs.readFileSync(path.join(CARPETA_HEADER, 'Index.vue'), 'utf8')
	assert.match(fuente, /@media \(min-width: 1200px\)\n\t\.view-header\.view-header--fila-propia\n\t\tgrid-template-columns: 1fr auto\n\t\tgrid-template-areas: "left right" "center center"/)
})

test('CA4: fuera del modal la píldora conserva 300 px o toma toda la línea', function () {
	let fuente = fs.readFileSync(path.join(CARPETA_HEADER, 'buscador-general/Index.vue'), 'utf8')
	assert.match(fuente, /\.buscador-general__row:not\(\.buscador-general__row--modal\)\n\t\tflex-wrap: wrap/)
	assert.match(fuente, /flex: 1 1 min\(300px, 100%\)/)
})
