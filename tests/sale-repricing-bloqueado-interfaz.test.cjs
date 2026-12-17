// Ajuste de interfaz de la misión soporte-t205-m68 (ticket #205), hallado en el navegador por el Coordinador:
// cuando el cambio de lista queda BLOQUEADO (summary.blocked) no se aplicó nada, pero los renglones que SÍ tienen
// precio en la lista elegida aparecían con el badge verde «Recalculado» y, en «Ahora», el precio viejo. Era engañoso.
//
// Regla pedida: con summary.blocked, las filas NO bloqueadas muestran «—» en «Ahora» y un badge neutro
// (variant secondary) «Tiene precio en esta lista» en lugar de «Recalculado». El modo presupuesto (m62) y el modo
// venta no bloqueado quedan idénticos.
//
// Cómo mira: compila el template de RepricingResult.vue y RENDERIZA a texto las celdas (slots #cell(...)) de una fila
// dada, evaluando v-if / v-else-if / v-else e interpolaciones contra un resumen real (sin montar Vue).
//
// Ejecutar con: node --test tests/sale-repricing-bloqueado-interfaz.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')

const raiz = path.resolve(__dirname, '..')
const ARCHIVO = path.join(raiz, 'src/components/vender/components/remito/total-previus-sales/budget-repricing/RepricingResult.vue')

/** Lee y compila el template del componente. */
function leer_resultado() {
	const fuente = fs.readFileSync(ARCHIVO, 'utf8')
	const sfc = compiler.parseComponent(fuente)
	const compilado = compiler.compile(sfc.template.content, { whitespace: 'condense' })
	assert.deepEqual(compilado.errors, [])
	return { fuente, ast: compilado.ast }
}

/** Evalúa una expresión del template contra un alcance concreto. */
function evaluar(expresion, alcance) {
	return new Function('alcance', 'with (alcance) { return (' + expresion + ') }')(alcance)
}

/** Alcance del render: resumen, fila de la celda y los helpers que usa el template. */
function armar_alcance(resumen, fila) {
	return {
		summary: resumen,
		data: { item: fila },
		price: valor => '$' + valor,
		getItemDisplayName: item => item.name,
		blocked_subject: 'N renglones no tienen',
		blocked_list_name: 'Parcial',
		review_text: 'revisión',
	}
}

/** Texto que muestra un nodo del AST (respeta if / else-if / else e interpolaciones). */
function texto_de(nodo, alcance) {
	if (!nodo) return ''
	if (nodo.type === 3) return nodo.text
	if (nodo.type === 2) {
		return nodo.tokens.map(t => (typeof t === 'string' ? t : String(evaluar(t['@binding'], alcance)))).join('')
	}
	if (nodo.type !== 1) return ''
	if (nodo.ifConditions && !nodo.__rama) {
		const rama = nodo.ifConditions.find(c => !c.exp || evaluar(c.exp, alcance))
		if (!rama) return ''
		rama.block.__rama = true
		const texto = texto_de(rama.block, alcance)
		rama.block.__rama = false
		return texto
	}
	return (nodo.children || []).map(h => texto_de(h, alcance)).join(' ')
}

/** Texto de la celda `cell(<clave>)` de la fila dada, con el resumen dado. */
function celda(clave, resumen, fila) {
	const { ast } = leer_resultado()
	let tabla = null
	;(function buscar(n) {
		if (!n || n.type !== 1) return
		if (n.tag === 'b-table') tabla = n
		;(n.children || []).forEach(buscar)
		;(n.ifConditions || []).forEach(c => c.block !== n && buscar(c.block))
	})(ast)
	assert.ok(tabla, 'hay un b-table')
	const slot = tabla.scopedSlots['"cell(' + clave + ')"']
	assert.ok(slot, 'hay slot cell(' + clave + ')')
	return texto_de({ type: 1, children: slot.children }, armar_alcance(resumen, fila)).replace(/\s+/g, ' ').trim()
}

const FILA_CON_PRECIO = { name: 'Bisagra', status: 'repriced', precio_antes: 1000, precio_ahora: 1000 }
const FILA_CONSERVADA = { name: 'Tornillo', status: 'kept', precio_antes: 50, precio_ahora: 50 }
const FILA_BLOQUEADA = { name: 'Pernos', status: 'blocked', precio_antes: 200, precio_ahora: 200 }
const BLOQUEADO = { rows: [], counts: { repriced: 1, kept: 1, review: 0, blocked: 1 }, total_before: 1250, total_after: 1250, blocked: true, price_type_name: 'Parcial' }
const APLICADO = { rows: [], counts: { repriced: 2, kept: 1, review: 0, blocked: 0 }, total_before: 753, total_after: 586.75 }

test('bloqueado: la fila con precio muestra «—» en Ahora y no el precio viejo', () => {
	assert.equal(celda('precio_ahora', BLOQUEADO, FILA_CON_PRECIO), '—')
})

test('bloqueado: la fila con precio lleva el badge neutro «Tiene precio en esta lista», no «Recalculado»', () => {
	const estado = celda('status', BLOQUEADO, FILA_CON_PRECIO)
	assert.match(estado, /Tiene precio en esta lista/)
	assert.doesNotMatch(estado, /Recalculado/)
	// El badge es neutro (secondary), no verde.
	assert.match(leer_resultado().fuente, /variant="secondary"[^>]*>\s*Tiene precio en esta lista/)
})

test('bloqueado: las filas bloqueadas siguen igual (— y «Sin precio en esta lista»)', () => {
	assert.equal(celda('precio_ahora', BLOQUEADO, FILA_BLOQUEADA), '—')
	assert.match(celda('status', BLOQUEADO, FILA_BLOQUEADA), /Sin precio en esta lista/)
})

test('bloqueado: «Tiene precio en esta lista» es sólo de las filas repriced; kept y review conservan su badge', () => {
	const FILA_REVISION = { name: 'Combo', status: 'review', precio_antes: 90, precio_ahora: 90 }
	// Ahora = «—» para todas las filas, también las conservadas y las de revisión.
	assert.equal(celda('precio_ahora', BLOQUEADO, FILA_CONSERVADA), '—')
	assert.equal(celda('precio_ahora', BLOQUEADO, FILA_REVISION), '—')
	// kept: se conserva (no se valida su precio de lista), nunca «Tiene precio» ni «Recalculado».
	const conservada = celda('status', BLOQUEADO, FILA_CONSERVADA)
	assert.match(conservada, /Se conserva/)
	assert.doesNotMatch(conservada, /Tiene precio en esta lista|Recalculado/)
	// review: sigue pidiendo revisión.
	const revision = celda('status', BLOQUEADO, FILA_REVISION)
	assert.match(revision, /Requiere revisión/)
	assert.doesNotMatch(revision, /Tiene precio en esta lista|Recalculado/)
})

test('no bloqueado (presupuesto y venta aplicada): queda idéntico, «Recalculado» y el precio nuevo', () => {
	assert.equal(celda('precio_ahora', APLICADO, FILA_CON_PRECIO), '$1000')
	const estado = celda('status', APLICADO, FILA_CON_PRECIO)
	assert.match(estado, /Recalculado/)
	assert.doesNotMatch(estado, /Tiene precio en esta lista/)
	assert.match(celda('status', APLICADO, FILA_CONSERVADA), /Se conserva/)
})
