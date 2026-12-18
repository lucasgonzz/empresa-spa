// Aceptación de la misión soporte-t205-m68 (ticket #205, Doblep Herrajes), lado SPA, parte de COMPONENTES (CA15):
// el modal «Recalcular precios» de la m62 (carpeta budget-repricing/) también sirve en «Actualizar venta»:
// título y condiciones propios del modo venta, texto «Actualizar venta» en vez de «Guardar presupuesto», y un
// resultado BLOQUEADO (alerta roja, filas «Sin precio en esta lista», pie con Volver y Cerrar, sin Deshacer ni
// Listo porque no se aplicó nada).
//
// Qué mira y cómo: igual que tests/budget-repricing-componentes.test.cjs, lee los .vue con vue-template-compiler
// (template y script), sin montar el componente ni fijar nombres internos que el PLAN no nombra. Lo que el PLAN
// §2.7 fija se exige: textos, imports, el permiso y `repricing_summary.blocked` (el resumen que arma el mixin).
// El pie del modal se verifica EVALUANDO los v-if del template del orquestador contra un resumen aplicado y uno
// bloqueado (ver `textos_visibles`): así no importa cómo se arme el v-if mientras el resultado se vea bien. Para
// los identificadores que el test no conoce vale esta convención: si su nombre contiene "block" se evalúa como
// `repricing_summary.blocked`; cualquier otro se evalúa como verdadero. La mirada en pantalla (tres anchos) es
// del PLAN §9 (CA16), no de este archivo.
//
// Estado esperado ANTES de implementar: ROJO en todos los que piden algo del modo venta. VERDE (guardias): los
// de «sin async/await ni estilos propios de controles» y los textos de la m62 que no pueden perderse.
//
// Ejecutar con: node --test tests/sale-repricing-componentes.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')

const raiz = path.resolve(__dirname, '..')
// Carpeta del componente de la m62, relativa a src/.
const CARPETA_REPRICING = 'components/vender/components/remito/total-previus-sales/budget-repricing/'

/**
 * Lee un .vue de src/ y lo separa en template, script y style. Falla con "no existe" si el archivo no está.
 */
function leer_vue(ruta_en_src) {
	const archivo = path.join(raiz, 'src', ruta_en_src)
	assert.ok(fs.existsSync(archivo), 'no existe el archivo src/' + ruta_en_src)
	const fuente = fs.readFileSync(archivo, 'utf8')
	const sfc = compiler.parseComponent(fuente)
	const plantilla = sfc.template ? sfc.template.content : ''
	const compilado = compiler.compile(plantilla, { whitespace: 'condense' })
	assert.deepEqual(compilado.errors, [], 'el template de ' + ruta_en_src + ' compila sin errores')
	return {
		fuente,
		template: plantilla,
		ast: compilado.ast,
		script: sfc.script ? sfc.script.content : '',
		estilos: sfc.styles.map(estilo => estilo.content).join('\n'),
	}
}

/**
 * Evalúa una expresión de v-if contra un resumen: `repricing_summary` y `summary` son el resumen dado, los nombres
 * que contienen "block" valen `summary.blocked` y el resto de los identificadores valen verdadero.
 */
function evaluar_condicion(expresion, resumen) {
	const bloqueado = Boolean(resumen && resumen.blocked)
	const alcance = new Proxy({}, {
		has: () => true,
		get: (_objetivo, clave) => {
			if (typeof clave === 'symbol') return undefined
			if (clave === 'repricing_summary' || clave === 'summary') return resumen
			if (/block/i.test(clave)) return bloqueado
			return true
		},
	})
	try {
		return Boolean(new Function('alcance', 'with (alcance) { return (' + expresion + ') }')(alcance))
	} catch (error) {
		return true
	}
}

/**
 * Los textos que muestra el template compilado para un resumen dado: recorre el AST respetando v-if / v-else-if /
 * v-else (se queda con la primera rama verdadera) y también los slots con nombre (`#modal-footer`).
 */
function textos_visibles(ast, resumen) {
	const textos = []
	function recorrer(nodo) {
		if (!nodo) return
		if (nodo.type === 3 || nodo.type === 2) {
			textos.push(nodo.text)
			return
		}
		if (nodo.type !== 1) return
		if (nodo.ifConditions) {
			// Primera rama verdadera de la cadena if / else-if / else.
			const rama = nodo.ifConditions.find(condicion => !condicion.exp || evaluar_condicion(condicion.exp, resumen))
			if (rama) {
				recorrer_elemento(rama.block)
			}
			return
		}
		recorrer_elemento(nodo)
	}
	function recorrer_elemento(elemento) {
		;(elemento.children || []).forEach(recorrer)
		Object.keys(elemento.scopedSlots || {}).forEach(nombre => recorrer(elemento.scopedSlots[nombre]))
	}
	recorrer(ast)
	return textos.join(' ').replace(/\s+/g, ' ')
}

/** Resumen de una aplicación hecha (la m62 y el modo venta cuando no hay renglones bloqueados). */
const RESUMEN_APLICADO = {
	rows: [], counts: { repriced: 2, kept: 1, review: 0, blocked: 0 }, total_before: 753, total_after: 586.75,
}
/** Resumen de un cambio bloqueado: no se aplicó nada. */
const RESUMEN_BLOQUEADO = {
	rows: [], counts: { repriced: 1, kept: 1, review: 0, blocked: 1 }, total_before: 753, total_after: 753,
	blocked: true, price_type_name: 'Parcial',
}

// ---------------------------------------------------------------- CA15 · orquestador

test('CA15 Index.vue: título propio del modo venta, conserva el del presupuesto y usa el util y el mixin del plan', () => {
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')

	// Los dos títulos están en el template (el de la m62 es el que fijan sus tests).
	assert.match(index.template, /Recalcular precios de la venta/)
	assert.match(index.template, /Recalcular precios del presupuesto/)

	// La disponibilidad del modo venta sale del util puro del plan, con la regla de entrada a «Actualizar venta».
	assert.match(index.script, /import\s*\{[^}]*\bsale_repricing_available\b[^}]*\}\s*from\s*'@\/utils\/sale_repricing'/)
	assert.match(index.script, /sale_repricing_available\(/, 'el componente llama a sale_repricing_available')
	assert.match(index.script, /from\s+'@\/mixins\/vender\/previus_sale\/se_puede_actualizar'/, 'reusa la regla de se_puede_actualizar')
	assert.match(index.script, /se_puede_editar_venta/)
	assert.match(index.script, /\bis_sale_mode\b/)
	assert.match(index.script, /vender\.prohibir_camibar_lista_de_precios/, 'respeta la prohibición de cambiar la lista')

	// NO importa @/mixins/vender (arrastra un .mp3 y rompe los tests de la carpeta: lección de la m62).
	assert.doesNotMatch(index.script, /from\s+'@\/mixins\/vender'/)
	assert.doesNotMatch(index.script, /from\s+"@\/mixins\/vender"/)

	// Sigue usando lo de la m62 (los tests de la m62 lo exigen) y le dice a la acción que es el modo venta.
	assert.match(index.script, /repricing_available\(/)
	assert.match(index.script, /reprice_budget\(/)
	assert.match(index.script, /undo_budget_repricing/)
	assert.match(index.script, /sale_mode\s*:\s*[^,}]*is_sale_mode/, 'apply() llama reprice_budget(price_type, {sale_mode: is_sale_mode})')

	// Estilo del repo.
	assert.doesNotMatch(index.script, /\basync\b|\bawait\b/)
	assert.doesNotMatch(index.estilos, /border-radius|\bheight\s*:|font-size/)
})

test('CA15 Index.vue: con el resultado bloqueado el pie muestra Volver y Cerrar, sin Deshacer ni Listo', () => {
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')

	const bloqueado = textos_visibles(index.ast, RESUMEN_BLOQUEADO)
	assert.match(bloqueado, /Volver/, 'el pie bloqueado ofrece Volver')
	assert.match(bloqueado, /Cerrar/, 'y Cerrar')
	assert.doesNotMatch(bloqueado, /Deshacer/, 'no hay nada para deshacer: no se aplicó nada')
	assert.doesNotMatch(bloqueado, /\bListo\b/, 'ni «Listo»: el cambio no se aplicó')
})

test('CA15 Index.vue: con una aplicación hecha el pie sigue con Deshacer y Listo, sin Volver (como la m62)', () => {
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')

	const aplicado = textos_visibles(index.ast, RESUMEN_APLICADO)
	assert.match(aplicado, /Deshacer/)
	assert.match(aplicado, /\bListo\b/)
	assert.doesNotMatch(aplicado, /Volver/)

	// Paso de elegir la lista: Cancelar y Recalcular, nada del resultado.
	const paso_de_la_lista = textos_visibles(index.ast, null)
	assert.match(paso_de_la_lista, /Cancelar/)
	assert.match(paso_de_la_lista, /Recalcular/)
	assert.doesNotMatch(paso_de_la_lista, /Deshacer|Volver/)
})

test('CA15 Index.vue: «Volver» descarta el resultado y vuelve al paso de la lista', () => {
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')

	// El botón «Volver» tiene su @click (el método que descarta el resultado y deja el paso de la lista lo nombra
	// el Programador; el que ya usa @hidden de la m62 sigue existiendo).
	assert.match(index.template, /Volver/)
	assert.match(index.script, /discard_repricing_result\s*\(/, 'sigue existiendo el método que descarta el resultado')
	const boton_de_volver = index.template.slice(Math.max(0, index.template.indexOf('Volver') - 300), index.template.indexOf('Volver'))
	assert.match(boton_de_volver, /@click="[^"]+"/, 'el botón Volver tiene su @click')
})

// ---------------------------------------------------------------- CA15 · paso de la lista

test('CA15 PriceListStep: el texto nombra «Actualizar venta» en el modo venta y conserva el de la m62', () => {
	const paso = leer_vue(CARPETA_REPRICING + 'PriceListStep.vue')
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')

	// El texto de ayuda deja de tener «Guardar presupuesto» fijo: recibe el rótulo del botón de guardar.
	assert.match(paso.script, /\bsave_label\b/, 'prop save_label')
	assert.match(paso.script, /Guardar presupuesto/, 'con «Guardar presupuesto» como valor por defecto')
	assert.match(paso.template, /Nada se guarda hasta que toques/)
	assert.match(paso.template, /\{\{\s*save_label\s*\}\}/, 'el rótulo viene de la prop')

	// Con strict avisa que un artículo sin precio impide todo el cambio.
	assert.match(paso.script, /\bstrict\b/, 'prop strict')
	assert.match(paso.template, /Si algún artículo no tiene precio en la lista elegida, no se aplica ningún cambio/)

	// El orquestador le pasa «Actualizar venta» y strict en el modo venta.
	assert.match(index.template + index.script, /Actualizar venta/, 'el modo venta nombra «Actualizar venta»')
	assert.match(index.template, /:save_label="/)
	assert.match(index.template, /:strict="/)

	// El permiso del select no cambia.
	assert.match(paso.fuente, /!\s*(this\.)?is_admin\s*&&\s*(this\.)?can\(\s*'vender\.prohibir_camibar_lista_de_precios'\s*\)/)
	assert.doesNotMatch(paso.script, /\basync\b|\bawait\b/)
	assert.doesNotMatch(paso.estilos, /border-radius|\bheight\s*:|font-size/)
})

// ---------------------------------------------------------------- CA15 · resultado

test('CA15 RepricingResult: el estado bloqueado se ve en rojo, avisa que no se aplicó nada y no promete un total nuevo', () => {
	const resultado = leer_vue(CARPETA_REPRICING + 'RepricingResult.vue')

	assert.match(resultado.template, /Sin precio en esta lista/, 'insignia del renglón bloqueado')
	assert.match(resultado.template, /No se aplicó el cambio/, 'alerta de cambio no aplicado')
	assert.match(resultado.fuente, /variant="danger"/, 'badge y alerta en rojo')
	assert.match(resultado.fuente, /table-danger/, 'fila resaltada')
	assert.match(resultado.fuente, /blocked/, 'lee summary.blocked y el estado blocked de cada fila')
	assert.match(resultado.template, /Total actual/, 'con el cambio bloqueado muestra el total actual')

	// Lo de la m62 no se pierde.
	assert.match(resultado.template, /Total antes/)
	assert.match(resultado.template, /Total ahora/)
	assert.match(resultado.fuente, /requieren? revisión/)
	assert.match(resultado.template, /stacked="md"/)

	assert.doesNotMatch(resultado.script, /\basync\b|\bawait\b/)
	assert.doesNotMatch(resultado.estilos, /border-radius|\bheight\s*:|font-size/)
})

test('CA15 RepricingResult: con el cambio bloqueado no se muestra «Total ahora»; aplicado, sí', () => {
	const resultado = leer_vue(CARPETA_REPRICING + 'RepricingResult.vue')

	const bloqueado = textos_visibles(resultado.ast, RESUMEN_BLOQUEADO)
	assert.match(bloqueado, /No se aplicó el cambio|Total actual/, 'el resultado bloqueado se explica')
	assert.doesNotMatch(bloqueado, /Total ahora/, 'no hay total nuevo: no se aplicó nada')

	const aplicado = textos_visibles(resultado.ast, RESUMEN_APLICADO)
	assert.match(aplicado, /Total antes/)
	assert.match(aplicado, /Total ahora/)
	assert.doesNotMatch(aplicado, /No se aplicó el cambio/)
})
