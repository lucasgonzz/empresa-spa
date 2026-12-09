// Ronda 2 de "Tableros externos": la guía de conexión usa `region=ar` (CSV con punto y coma, coma decimal y BOM) en
// Excel "Desde la web", Power BI "Web" y Google Sheets (IMPORTDATA), explica qué hacer si la hoja está en inglés y
// avisa del tope de filas del CSV. La consulta M por JSON no cambia (el JSON no tiene problema de decimales).
//
// Contrato con empresa-api: tests/Feature/ApiDatos/9_Region_tope_y_estados_Test.php.
// Ejecutar con: node --test tests/tableros-externos-region.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const BASE = 'https://api.comercio.test/api/datos/v1'

function util() {
	return cargar('utils/tableros_externos.js')
}

function guia() {
	return fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'tableros-externos', 'GuiaDeConexion.vue'), 'utf8')
}

test('url_csv_ar: la URL del CSV argentino', () => {
	assert.equal(util().url_csv_ar(BASE, 'ventas'), BASE + '/ventas?formato=csv&region=ar')
	assert.equal(util().url_csv_ar(BASE + '/', 'stock'), BASE + '/stock?formato=csv&region=ar')
})

test('formula_importdata_ar: IMPORTDATA con region=ar y separador punto y coma', () => {
	assert.equal(
		util().formula_importdata_ar(BASE, 'stock', 'ccd_x'),
		'=IMPORTDATA("' + BASE + '/stock?formato=csv&region=ar&clave=ccd_x";";")'
	)
})

test('las funciones de siempre no cambian (compatibilidad con la guía de la ronda 1)', () => {
	const u = util()
	assert.equal(u.url_csv(BASE, 'ventas'), BASE + '/ventas?formato=csv')
	assert.equal(u.formula_importdata(BASE, 'stock', 'ccd_x'), '=IMPORTDATA("' + BASE + '/stock?formato=csv&clave=ccd_x")')
})

test('consulta_power_bi: el JSON no usa region ni punto y coma', () => {
	const consulta = util().consulta_power_bi(BASE, 'ventas')
	assert.ok(!/region/.test(consulta))
	assert.ok(!/formato=csv/.test(consulta))
})

test('la guía usa las URLs con region=ar en Excel, Power BI y Looker Studio', () => {
	const fuente = guia()
	assert.ok(fuente.includes('url_csv_ar'), 'usa url_csv_ar')
	assert.ok(fuente.includes('formula_importdata_ar'), 'usa formula_importdata_ar')
	assert.ok(!/url_csv\(/.test(fuente.replace(/import \{[^}]*\}/, '')), 'ya no arma la URL del CSV sin region')
})

test('la guía explica la configuración regional y qué hacer con una hoja en inglés', () => {
	const fuente = guia()
	assert.ok(/configuración regional|región/i.test(fuente), 'habla de la configuración regional')
	assert.ok(/inglés/i.test(fuente), 'explica qué hacer si la hoja está en inglés')
	assert.ok(/Argentina/.test(fuente), 'dice que se elija Argentina')
})

test('la guía avisa del tope de filas del CSV y cómo acotarlo', () => {
	const fuente = guia()
	assert.ok(/50\.000/.test(fuente), 'dice el tope')
	assert.ok(/desde/.test(fuente) && /hasta/.test(fuente), 'dice que se acota con desde y hasta')
})
