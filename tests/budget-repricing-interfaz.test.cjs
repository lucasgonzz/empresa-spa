// Retoques de interfaz de «Recalcular precios» (misión soporte-t205-m62), detectados en el navegador:
// 1) la tabla del resultado distingue dos variantes del mismo artículo (muestra el nombre de la variante);
// 2) a 360 px el texto del motivo se parte en renglones en vez de desbordar el cuerpo del modal.
//
// Ejecutar con: node --test tests/budget-repricing-interfaz.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
const RESULTADO = 'src/components/vender/components/remito/total-previus-sales/budget-repricing/RepricingResult.vue'
const util = cargar('utils/budget_repricing.js')

/** Renglón de artículo guardado, con o sin variante, como lo trae la tabla de VENDER. */
function renglon(variante) {
	return {
		is_article: true,
		id: 2,
		article_id: 2,
		name: 'Articulo B m62',
		amount: 1,
		variant_description: variante,
		article_variant_id: variante ? 21 : 0,
	}
}

test('apply_repricing deja el nombre de la variante en cada fila', () => {
	const { rows } = util.apply_repricing([renglon('Azul'), renglon('')], [{ motivo: 'sin_precio_lista' }, { motivo: 'sin_precio_lista' }])
	assert.equal(rows[0].variant_description, 'Azul')
	assert.ok(!rows[1].variant_description, 'sin variante no hay texto')
})

test('el resumen conserva la variante para la tabla', () => {
	const { rows } = util.apply_repricing([renglon('Azul')], [{ motivo: 'sin_precio_lista' }])
	const resumen = util.summarize_repricing(rows, [100], [100], 100, 100)
	assert.equal(resumen.rows[0].variant_description, 'Azul')
})

test('la tabla muestra la variante junto al artículo', () => {
	const fuente = fs.readFileSync(path.join(raiz, RESULTADO), 'utf8')
	const plantilla = compiler.parseComponent(fuente).template.content
	assert.match(plantilla, /cell\(name\)/, 'celda propia del artículo')
	assert.match(plantilla, /variant_description/, 'usa el nombre de la variante')
})

test('la celda del motivo se parte en renglones (sin desborde a 360 px)', () => {
	const fuente = fs.readFileSync(path.join(raiz, RESULTADO), 'utf8')
	const plantilla = compiler.parseComponent(fuente).template.content
	const bloque = plantilla.slice(plantilla.indexOf('data.item.reason'))
	assert.match(bloque, /text-break|text-wrap|text-normal/, 'el motivo lleva clase de corte de texto')
})
