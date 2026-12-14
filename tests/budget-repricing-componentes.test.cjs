// Aceptación de la misión soporte-t205-m62 (ticket #205, Doblep Herrajes), lado SPA, parte de COMPONENTES:
// CA1 (el botón sólo se muestra con repricing_available), CA2 (el selector de lista sigue deshabilitado con un
// presupuesto abierto, tal cual hoy) y CA12 (modal con lista elegible bloqueable por permiso, tabla
// Antes/Ahora/Estado, total antes/ahora, aviso de revisión, «Deshacer» y «Listo»).
//
// Qué mira y qué no: el cableado de los .vue se verifica leyendo su fuente (template y script, con el parser de
// vue-template-compiler), sin fijar nombres internos de props ni de data que el PLAN no nombra. Lo que el PLAN sí
// fija se exige: textos, data-testid, el import del util y del mixin, y el permiso. El guardia de CA2 en cambio
// carga el componente REAL de price-type y evalúa su computed `is_disabled`. El cálculo de precios está en
// tests/budget-repricing.test.cjs. La mirada en pantalla (tres anchos) es del PLAN §9, no de este archivo.
//
// Estado esperado ANTES de implementar: el guardia de CA2 pasa; los demás fallan porque la carpeta
// budget-repricing/ y el montaje en price-type/Index.vue todavía no existen.
//
// Ejecutar con: node --test tests/budget-repricing-componentes.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
// Carpeta del componente nuevo y del selector de lista, relativas a src/.
const CARPETA_REPRICING = 'components/vender/components/remito/total-previus-sales/budget-repricing/'
const RUTA_PRICE_TYPE = 'components/vender/components/remito/total-previus-sales/price-type/Index.vue'

/**
 * Lee un .vue de src/ y lo separa en template, script y style. Falla con el mensaje de "no existe" si el
 * archivo todavía no está (que es el rojo esperado antes de implementar).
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
		script: sfc.script ? sfc.script.content : '',
		estilos: sfc.styles.map(estilo => estilo.content).join('\n'),
	}
}

// ---------------------------------------------------------------- CA1

test('CA1 el botón usa repricing_available', () => {
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')
	// El botón del PLAN: texto, testid, estilo y ícono.
	assert.match(index.template, /data-testid="btn-recalcular-precios-presupuesto"/)
	assert.match(index.template, /Recalcular precios/)
	assert.match(index.template, /bi-arrow-repeat/)
	assert.match(index.template, /variant="outline-primary"/)
	assert.match(index.template, /size="sm"/)
	// Se muestra sólo según la regla pura del util (la misma que deshabilita Actualizar en VENDER).
	assert.match(index.script, /import\s*\{[^}]*\brepricing_available\b[^}]*\}\s*from\s*'@\/utils\/budget_repricing'/)
	assert.match(index.script, /repricing_available\(/, 'el componente llama a repricing_available')
	assert.match(index.script, /editando_venta_previa/, 'le pasa si se edita una venta guardada')
	assert.match(index.script, /\bbudget\b/, 'y el presupuesto abierto')
	// Y el template condiciona el botón con un v-if antes del testid del botón.
	const posicion_del_boton = index.template.indexOf('btn-recalcular-precios-presupuesto')
	assert.ok(index.template.slice(0, posicion_del_boton).indexOf('v-if=') !== -1, 'el botón (o su contenedor) lleva v-if')
})

// ---------------------------------------------------------------- CA2 (guardia: pasa hoy)

test('CA2 el selector sigue deshabilitado con presupuesto', () => {
	// Mixins del selector reemplazados: acá sólo importa el computed `is_disabled` del componente real.
	const componente = cargar(RUTA_PRICE_TYPE, {
		'@/mixins/vender': { default: {} },
		'@/mixins/vender/price_types': { default: {} },
		// Si el componente importa el botón nuevo (después de implementar), se reemplaza por uno vacío.
		'@/components/vender/components/remito/total-previus-sales/budget-repricing/Index': { default: {} },
		'@/components/vender/components/remito/total-previus-sales/budget-repricing/Index.vue': { default: {} },
		'../budget-repricing/Index': { default: {} },
		'../budget-repricing/Index.vue': { default: {} },
	}).default
	const is_disabled = componente.computed.is_disabled
	const contexto = (extra) => ({
		editando_venta_previa: false, venta_editada_tenia_lista: false, budget: null, is_admin: true,
		can: () => false, ...extra,
	})
	// Con un presupuesto abierto el selector está deshabilitado (hoy, y tiene que seguir así: decisión P1-B).
	assert.equal(is_disabled.call(contexto({ budget: { id: 9, budget_status_id: 1 } })), true)
	// Sin presupuesto, sin permiso restrictivo y sin venta previa, se puede elegir.
	assert.equal(is_disabled.call(contexto()), false)
	// El permiso de no cambiar la lista sigue bloqueando a quien no es administrador.
	assert.equal(is_disabled.call(contexto({ is_admin: false, can: permiso => permiso === 'vender.prohibir_camibar_lista_de_precios' })), true)

	// El selector conserva su testid y su :disabled="is_disabled" (no se toca su comportamiento).
	const selector = leer_vue(RUTA_PRICE_TYPE)
	assert.match(selector.template, /data-testid="venta-lista-de-precios"/)
	assert.match(selector.template, /:disabled="is_disabled"/)
	assert.match(selector.script, /if \(this\.budget\) \{\s*return true\s*\}/)
})

test('CA1 el selector de lista monta el botón nuevo', () => {
	const selector = leer_vue(RUTA_PRICE_TYPE)
	assert.match(selector.template, /<budget-repricing\b/, 'se monta <budget-repricing>')
	assert.match(selector.script, /import\s+\w+\s+from\s+'[^']*budget-repricing\/Index(\.vue)?'/, 'importa el componente de la carpeta budget-repricing')
	assert.match(selector.script, /components:\s*\{[^}]*\bbudget-repricing\b|components:\s*\{[^}]*BudgetRepricing/, 'lo registra')
})

// ---------------------------------------------------------------- CA12

test('CA12 el orquestador arma el modal y registra los dos pasos', () => {
	const index = leer_vue(CARPETA_REPRICING + 'Index.vue')
	// Modal grande con el título del PLAN y pie propio.
	assert.match(index.template, /<b-modal\b/)
	assert.match(index.template, /size="lg"/)
	assert.match(index.template, /Recalcular precios del presupuesto/)
	assert.match(index.template, /#modal-footer|slot="modal-footer"|v-slot:modal-footer/)
	// Registra los dos sub-componentes de la carpeta.
	assert.match(index.script, /PriceListStep/)
	assert.match(index.script, /RepricingResult/)
	assert.match(index.script, /import\s+PriceListStep\s+from\s+'[^']*PriceListStep(\.vue)?'/)
	assert.match(index.script, /import\s+RepricingResult\s+from\s+'[^']*RepricingResult(\.vue)?'/)
	assert.match(index.template, /<price-list-step\b|<PriceListStep\b/)
	assert.match(index.template, /<repricing-result\b|<RepricingResult\b/)
	// Usa el mixin de la acción y sus dos métodos.
	assert.match(index.script, /from\s+'@\/mixins\/vender\/budget_repricing'/)
	assert.match(index.script, /reprice_budget/)
	assert.match(index.script, /undo_budget_repricing/)
	// Estilo del repo: sin async/await en src/ y sin estilos propios de controles (§3 de estilo_interfaz_empresa).
	assert.doesNotMatch(index.script, /\basync\b|\bawait\b/)
	assert.doesNotMatch(index.estilos, /border-radius|\bheight\s*:|font-size/)
})

test('CA12 permiso bloquea la lista', () => {
	const paso = leer_vue(CARPETA_REPRICING + 'PriceListStep.vue')
	// Texto de ayuda del PLAN.
	assert.match(paso.template, /Los artículos ya cargados toman el precio vigente de la lista que elijas/)
	assert.match(paso.template, /Nada se guarda hasta que toques/)
	// Selector de listas con testid y botones del pie.
	assert.match(paso.template, /<b-form-select\b[^>]*data-testid="recalcular-lista"|data-testid="recalcular-lista"[^>]*>/)
	// Los botones del pie del modal pueden vivir en el orquestador o en el paso (el PLAN los nombra sin ubicarlos).
	const pie_del_modal = leer_vue(CARPETA_REPRICING + 'Index.vue').fuente + paso.fuente
	assert.match(pie_del_modal, /Cancelar/)
	assert.match(pie_del_modal, />\s*Recalcular\s*</)
	// Deshabilitado con el MISMO permiso que el selector principal: no admin y con la restricción de cambiar la lista.
	assert.match(paso.fuente, /!\s*(this\.)?is_admin\s*&&\s*(this\.)?can\(\s*'vender\.prohibir_camibar_lista_de_precios'\s*\)/)
	assert.match(paso.fuente, /disabled/)
	assert.doesNotMatch(paso.script, /\basync\b|\bawait\b/)
	assert.doesNotMatch(paso.estilos, /border-radius|\bheight\s*:|font-size/)
})

test('CA12 resultado muestra antes/ahora, total y revisión', () => {
	const resultado = leer_vue(CARPETA_REPRICING + 'RepricingResult.vue')
	// Tabla responsive de cinco columnas: Artículo · Cantidad · Antes · Ahora · Estado.
	assert.match(resultado.template, /<b-table\b/)
	assert.match(resultado.template, /stacked="md"|:stacked="[^"]*"/, 'la tabla pasa a stacked en pantallas chicas')
	;['Artículo', 'Cantidad', 'Antes', 'Ahora', 'Estado'].forEach(columna => {
		assert.ok(resultado.fuente.indexOf(columna) !== -1, 'columna ' + columna)
	})
	// Las filas en revisión se resaltan y muestran su motivo.
	assert.match(resultado.fuente, /warning/)
	assert.match(resultado.fuente, /reason/)
	// Total antes -> total ahora y el aviso de renglones por revisar.
	assert.match(resultado.template, /Total antes/)
	assert.match(resultado.template, /Total ahora/)
	assert.match(resultado.fuente, /requieren? revisión/)
	// Acciones del pie: deshacer y cerrar (en el orquestador o en el resultado: el PLAN no las ubica).
	const pie_del_modal = leer_vue(CARPETA_REPRICING + 'Index.vue').fuente + resultado.fuente
	assert.match(pie_del_modal, /Deshacer/)
	assert.match(pie_del_modal, /Listo/)
	assert.doesNotMatch(resultado.script, /\basync\b|\bawait\b/)
	assert.doesNotMatch(resultado.estilos, /border-radius|\bheight\s*:|font-size/)
})
