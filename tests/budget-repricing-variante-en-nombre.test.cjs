// Corrección de la revisión de merge de soporte-t205-m62: la tabla del resultado de «Recalcular precios» no
// debe repetir la variante cuando el nombre del renglón ya la trae. Un renglón de variante agregado durante la
// edición viene de VenderSearchHelper::build_row con name = "<artículo> <variante>" Y variant_description; el
// guardado trae el nombre pelado. La regla es getItemDisplayName del mixin global generals.js.
//
// Se renderiza la celda #cell(name) REAL de RepricingResult.vue (su plantilla se extrae del .vue y se evalúa con
// el método real del mixin), sin navegador.
//
// Ejecutar con: node --test tests/budget-repricing-variante-en-nombre.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const Vuex = require('vuex')
const compiler = require('vue-template-compiler')
const moment = require('moment')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.use(Vuex)

const raiz = path.resolve(__dirname, '..')
const RESULTADO = 'src/components/vender/components/remito/total-previus-sales/budget-repricing/RepricingResult.vue'
const util = cargar('utils/budget_repricing.js')
const general = cargar('mixins/generals.js', { moment, '@/runtime_config': { env: () => '' } }).default

/** Junta el texto de un VNode (recursivo), con espacios colapsados. */
function texto_de(vnode) {
	let texto = vnode.text || ''
	;(vnode.children || []).forEach(function (hijo) {
		texto += ' ' + texto_de(hijo)
	})
	return texto
}

/**
 * Devuelve el texto que muestra la celda del artículo para un renglón, evaluando la plantilla real del slot
 * #cell(name) con el mixin global (como lo tendría el componente en la app).
 */
function celda_del_articulo(fila) {
	const plantilla = compiler.parseComponent(fs.readFileSync(path.join(raiz, RESULTADO), 'utf8')).template.content
	const inicio = plantilla.indexOf('<template #cell(name)="data">')
	const fin = plantilla.indexOf('</template>', inicio)
	const interior = plantilla.slice(inicio + '<template #cell(name)="data">'.length, fin)
	const render = compiler.compileToFunctions('<div>' + interior + '</div>')
	const vm = new Vue({
		mixins: [general],
		data: function () { return { data: { item: fila } } },
		render: render.render,
		staticRenderFns: render.staticRenderFns,
		store: new Vuex.Store({ state: {} }),
	})
	return texto_de(vm._render()).replace(/\s+/g, ' ').trim()
}

/** Pasa un renglón de VENDER por apply_repricing y devuelve la fila que muestra la tabla. */
function fila_de(item) {
	return util.apply_repricing([item], [{ motivo: 'sin_precio_lista' }]).rows[0]
}

test('renglón guardado (nombre sin variante): muestra «Articulo B Azul»', () => {
	const fila = fila_de({ is_article: true, id: 2, article_id: 2, name: 'Articulo B', amount: 1, variant_description: 'Azul', article_variant_id: 21 })
	assert.equal(celda_del_articulo(fila), 'Articulo B Azul')
})

test('renglón nuevo cuyo nombre ya trae la variante: no la repite', () => {
	const fila = fila_de({ is_article: true, id: 3, article_id: 3, name: 'Zapatilla Azul 36', amount: 1, variant_description: 'Azul 36', article_variant_id: 31 })
	assert.equal(celda_del_articulo(fila), 'Zapatilla Azul 36')
})

test('renglón sin variante: sólo el nombre', () => {
	const fila = fila_de({ is_article: true, id: 4, article_id: 4, name: 'Articulo C', amount: 1, variant_description: '', article_variant_id: 0 })
	assert.equal(celda_del_articulo(fila), 'Articulo C')
})
