// Misión lamartina-punto-fiscal-por-medio-pago: Vender elige solo el punto de venta fiscal (afip_information)
// según el medio de pago de la venta, incluidos los pagos mixtos. Función por negocio, APAGADA por defecto.
//
// Cubre CA5 (parte grep sobre src/), CA6 a CA14 del PLAN.md (§2.1, §2.3, §6 y §7). Los CA1 a CA4 viven en los
// tests PHP de empresa-api. Los datos son los fijos de §6:
//   medios:  3 Efectivo (sin punto) | 2 Débito -> 11 | 5 Crédito -> 11 | 4 Transferencia -> 12 | 6 Mercado Pago -> 99
//   puntos del negocio: [11, 12] (99 NO es del negocio)
//
// Corre con node puro (sin node_modules, sin babel): `cargar_fuente` lee el .js de src/ como texto, le convierte
// los `export` a asignaciones sobre `exports` y lo ejecuta con vm. Los módulos nuevos NO existen cuando se escribió
// este archivo: los tests nacen en rojo (archivo inexistente, función no definida o texto ausente en la fuente).
//
// =====================================================================================================================
// CONTRATO que asumen estos tests (quien implemente tiene que cumplirlo tal cual)
// =====================================================================================================================
//
// 1) src/utils/punto_fiscal_por_medio_de_pago.js  (puro, sin imports de Vue; si importa algo, sólo con llaves y de
//    un módulo que cargue este mismo cargador). Exporta con nombre (`export function ...` / `export const ...`):
//
//    - filas_de_pago_de_vender(estado) -> Array de filas {current_acount_payment_method_id, amount, amount_cotizado}
//        estado = {current_acount_payment_method_id, selected_payment_methods, client,
//                  omitir_en_cuenta_corriente, cuenta_corriente_elegida}
//        * cuenta corriente (cuenta_corriente_elegida truthy, o client truthy y !Number(omitir_en_cuenta_corriente))
//          -> []
//        * selected_payment_methods con filas -> esas filas (pasan amount y amount_cotizado tal cual)
//        * si no, el medio único como UNA fila que "lleva plata" para resolver_punto_fiscal (el importe concreto de
//          esa fila lo decide el implementador; los tests sólo miran el resultado de resolver_punto_fiscal).
//        * sin medio (id 0/null/undefined) y sin reparto -> []
//    - filas_de_pago_de_la_venta(sale) -> filas desde sale.current_acount_payment_methods[]: el id del medio sale de
//        `pm.id` (el pivot también trae current_acount_payment_method_id); los importes de `pm.pivot.amount` y
//        `pm.pivot.amount_cotizado`.
//    - resolver_punto_fiscal(filas, payment_methods, afip_informations_del_negocio, ids_permitidos)
//        -> {estado, afip_information_id}. `payment_methods` = [{id, name, afip_information_id}],
//        `afip_informations_del_negocio` = [{id, ...}], `ids_permitidos` = array de ids o null (null = todos).
//        estado en: 'sin_pagos' | 'sin_asignar' | 'unico' | 'distintos' | 'incompleto' | 'fuera_de_la_sucursal'.
//        `afip_information_id` es el id (number) sólo con 'unico'; en cualquier otro estado es null.
//        Una fila "lleva plata" si Number(amount) > 0 || Number(amount_cotizado) > 0 (el medio único de Vender es la
//        excepción del punto anterior). discount_amount no influye. Un id asignado que no está en
//        afip_informations_del_negocio cuenta como sin asignar.
//        ('precios_en_blanco_con_reparto' NO lo devuelve la utilidad: lo decide el mixin.)
//    - MENSAJES_PUNTO_FISCAL: objeto con las claves distintos, incompleto, fuera_de_la_sucursal y
//        precios_en_blanco_con_reparto, con los textos exactos de CA10.
//    - punto_fiscal_sugerido_para_la_venta(sale, afip_informations, payment_methods, punto_fiscal_activo)
//        -> {afip_information_id, por_sucursal}  (CA13, variante "lógica en la utilidad")
//        * si sale.address_id y existe un afip_information con address_id == sale.address_id (comparación laxa, ==)
//          -> {afip_information_id: <ese id>, por_sucursal: true}  (gana la sucursal, con la opción prendida o no)
//        * si no, con punto_fiscal_activo truthy y resolver_punto_fiscal(filas_de_pago_de_la_venta(sale), ...) da
//          'unico' -> {afip_information_id: <id>, por_sucursal: false}
//        * en cualquier otro caso -> {afip_information_id: null, por_sucursal: false}
//    BtnFacturar.vue::set_punto_de_venta() usa esa función (se verifica por lectura de la fuente) y hace
//    commit('afip_ticket/set_afip_information_id', id) sólo si id != null, y SIEMPRE
//    commit('afip_ticket/set_punto_de_venta_por_sucursal', por_sucursal).
//
// 2) src/mixins/vender/punto_fiscal_por_medio_de_pago.js: `export default { computed, watch, methods }`.
//    Lo que el mixin LEE de `this` (lo aportan el componente SelectAfipInformation.vue y los mixins globales):
//      this.$store.state.vender.{afip_information_id, afip_information_origen, current_acount_payment_method_id,
//                                selected_payment_methods, client, omitir_en_cuenta_corriente}
//      this.$store.getters['vender/cuenta_corriente_elegida']
//      this.$store.state.current_acount_payment_method.models   (catálogo de medios, con afip_information_id)
//      this.owner (dueño; la opción es owner.auto_afip_information_by_payment_method, 0/1/true/ausente)
//      this.disabled (editando venta previa o presupuesto)       this.hasExtencion(slug)
//      this.afip_informations (puntos del negocio)               this.afip_information_filtered (los del select)
//      this.change()
//    Lo que EXPONE:
//      computed: punto_fiscal_activo, resolucion_punto_fiscal ({estado, afip_information_id} o con estado
//                'precios_en_blanco_con_reparto' cuando hasExtencion('articulos_precios_en_blanco') y el reparto
//                tiene 2 o más filas con plata), aviso_punto_fiscal (string; '' salvo los 4 estados de aviso y sólo
//                con la opción prendida, sin disabled, origen != 'manual' y afip_information_id == 0),
//                clave_punto_fiscal (string)
//      watch.clave_punto_fiscal = { immediate: true, handler } -> llama aplicar_punto_fiscal_por_medio_de_pago()
//      methods.aplicar_punto_fiscal_por_medio_de_pago(): idempotente. Con 'unico' y punto distinto del actual:
//        commit('vender/setAfipInformationId', id) y luego commit('vender/set_afip_information_origen', 'auto') y
//        this.change() una vez. Con otro estado y origen 'auto': commit('vender/setAfipInformationId', 0), luego
//        commit('vender/set_afip_information_origen', '') y this.change() una vez. No hace nada (ni commit ni
//        change) con la opción apagada, disabled, origen 'manual' o estado 'precios_en_blanco_con_reparto'.
//      methods.cambiar_a_mano() (en el mixin o en SelectAfipInformation.vue): commit('vender/set_afip_information_origen',
//        'manual') y this.change(). Dentro de ese método no usar llaves en comentarios ni strings (el test lo extrae
//        de la fuente contando llaves).
//    Sólo imports con llaves (`import { ... } from '@/utils/punto_fiscal_por_medio_de_pago'`).
//
// 3) SelectAfipInformation.vue: importa el mixin, tiene @change="cambiar_a_mano" en el select y un <p> con
//    class="punto-fiscal-aviso" y data-testid="venta-punto-venta-aviso" que muestra aviso_punto_fiscal.
// 4) src/mixins/vender/guardar_venta/facturar.js::limpiar_afip() suma commit('vender/set_afip_information_origen', '').
// 5) src/mixins/generals.js: métodos punto_fiscal_por_medio_de_pago_v_if_function() (lee this.owner) y
//    get_payment_method_afip_information_options() (lee this.$store.state.afip_information.models). Sin llaves en
//    comentarios ni strings dentro de esos dos métodos (el test los extrae contando llaves).
// 6) models/user.js y models/current_acount_payment_method.js según CA14.
// =====================================================================================================================
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const raiz = path.resolve(__dirname, '..')

/**
 * Carga un módulo ES de src/ sin babel: sólo convierte `export default`, `export function|const|let` y
 * `export { a, b }`, que es todo lo que usan estos archivos (copiado de descuento-automatico-en-ticket-t221).
 *
 * @param {string} ruta Ruta relativa a src/ ('utils/punto_fiscal_por_medio_de_pago.js').
 * @returns {object} exports del módulo. Si el archivo no existe, falla con un mensaje claro.
 */
function cargar_fuente(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'falta el archivo src/' + ruta)
	let fuente = fs.readFileSync(archivo, 'utf8')
	// Imports `{ a, b } from '@/x'` o './x': carga ese módulo con este mismo cargador y define a, b.
	const importados = []
	fuente = fuente.replace(/^import \{([^}]*)\} from '([^']+)'\s*$/gm, (_, nombres, origen) => {
		const destino = origen.startsWith('@/') ? origen.slice(2) : path.relative(path.join(raiz, 'src'),
			path.resolve(path.dirname(archivo), origen))
		importados.push(destino.endsWith('.js') ? destino : destino + '.js')
		return 'const {' + nombres + '} = __importados[' + (importados.length - 1) + ']'
	})
	fuente = fuente
		.replace(/^export default /gm, 'exports.default = ')
		.replace(/^export (async )?function (\w+)/gm, 'exports.$2 = $2; $1function $2')
		.replace(/^export (const|let|var) (\w+)/gm, '$1 $2 = exports.$2')
		.replace(/^export \{([^}]*)\}/gm, (_, nombres) => nombres.split(',').map(n => n.trim()).filter(Boolean)
			.map(n => 'exports.' + n + ' = ' + n + ';').join('\n'))
	const exports = {}
	const __importados = importados.map(ruta_importada => cargar_fuente(ruta_importada))
	vm.runInThisContext('(function (exports, __importados) {' + fuente + '\n})', { filename: archivo })(exports, __importados)
	return exports
}

/** Lee un archivo de src/ como texto; falla con mensaje claro si no existe. */
function leer_fuente(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'falta el archivo src/' + ruta)
	return fs.readFileSync(archivo, 'utf8')
}

/**
 * Extrae el texto de un método de objeto (`nombre(args) { ... }`) de una fuente, contando llaves y saltando
 * strings y comentarios, y lo devuelve como función ejecutable con `this` propio.
 *
 * @param {string} fuente Texto del archivo.
 * @param {string} nombre Nombre del método.
 * @returns {Function} La función (se llama con `.call(this_falso, ...)`).
 */
function extraer_metodo(fuente, nombre) {
	const inicio = new RegExp('(^|\\n)[ \\t]*' + nombre + '\\s*\\([^)]*\\)\\s*\\{').exec(fuente)
	assert.ok(inicio, 'falta el método ' + nombre + '() en la fuente')
	const abre = inicio.index + inicio[0].length - 1
	let profundidad = 0
	let i = abre
	for (; i < fuente.length; i++) {
		const c = fuente[i]
		if (c === '/' && fuente[i + 1] === '/') { i = fuente.indexOf('\n', i); if (i < 0) break; continue }
		if (c === '/' && fuente[i + 1] === '*') { i = fuente.indexOf('*/', i) + 1; continue }
		if (c === '\'' || c === '"' || c === '`') {
			const comilla = c
			for (i++; i < fuente.length && fuente[i] !== comilla; i++) { if (fuente[i] === '\\') { i++ } }
			continue
		}
		if (c === '{') { profundidad++ }
		if (c === '}') { profundidad--; if (profundidad === 0) { break } }
	}
	const texto = fuente.slice(inicio.index, i + 1).replace(/^\n/, '')
	return vm.runInNewContext('({' + texto + '})')[nombre]
}

// ---------------------------------------------------------------------------------------------------- datos fijos

/** Catálogo de medios de pago de §6 (el 99 de Mercado Pago no es un punto del negocio). */
const MEDIOS = [
	{ id: 3, name: 'Efectivo', afip_information_id: null },
	{ id: 2, name: 'Débito', afip_information_id: 11 },
	{ id: 5, name: 'Crédito', afip_information_id: 11 },
	{ id: 4, name: 'Transferencia', afip_information_id: 12 },
	{ id: 6, name: 'Mercado Pago', afip_information_id: 99 },
]

/** Puntos de venta del negocio. */
const PUNTOS = [{ id: 11 }, { id: 12 }]

/** Textos exactos del aviso (CA10), escritos acá a propósito: no se leen de la utilidad. */
const TEXTO = {
	distintos: 'Los medios de pago de esta venta tienen puntos de venta distintos: elegí el punto de venta a mano.',
	incompleto: 'Algún medio de pago de esta venta no tiene punto de venta asignado: elegí el punto de venta a mano.',
	fuera_de_la_sucursal: 'El punto de venta del medio de pago no está disponible en esta sucursal: elegí el punto de venta a mano.',
	precios_en_blanco_con_reparto: 'Con precios en blanco, elegí el punto de venta antes de repartir el pago.',
}

/** Fila de reparto de Vender. */
function fila(id, amount, extra) {
	return Object.assign({ current_acount_payment_method_id: id, amount: amount, amount_cotizado: null }, extra || {})
}

/**
 * Los 15 casos de CA6 (a a o). `vender` es el estado de Vender (lo que lee filas_de_pago_de_vender);
 * `ids_permitidos` el filtro de sucursal; `venta` sólo en el caso o (filas desde pivots de una venta).
 */
const CASOS = [
	{ id: 'a', texto: 'medio único Crédito', vender: { current_acount_payment_method_id: 5 }, esperado: { estado: 'unico', afip_information_id: 11 } },
	{ id: 'b', texto: 'único Efectivo', vender: { current_acount_payment_method_id: 3 }, esperado: { estado: 'sin_asignar', afip_information_id: null } },
	{ id: 'c', texto: 'reparto Crédito 600 + Débito 400', vender: { selected_payment_methods: [fila(5, 600), fila(2, 400)] }, esperado: { estado: 'unico', afip_information_id: 11 } },
	{ id: 'd', texto: 'Crédito 600 + Efectivo 400', vender: { selected_payment_methods: [fila(5, 600), fila(3, 400)] }, esperado: { estado: 'incompleto', afip_information_id: null } },
	{ id: 'e', texto: 'Crédito 600 + Transferencia 400', vender: { selected_payment_methods: [fila(5, 600), fila(4, 400)] }, esperado: { estado: 'distintos', afip_information_id: null } },
	{ id: 'f', texto: 'Crédito 1000 + Efectivo 0 (fila en 0 no cuenta)', vender: { selected_payment_methods: [fila(5, 1000), fila(3, 0)] }, esperado: { estado: 'unico', afip_information_id: 11 } },
	{ id: 'g', texto: 'Crédito 950 + Transferencia en dólares (amount 0, amount_cotizado 50)', vender: { selected_payment_methods: [fila(5, 950), fila(4, 0, { amount_cotizado: 50 })] }, esperado: { estado: 'distintos', afip_information_id: null } },
	{ id: 'h', texto: 'Débito 1000 con discount_amount 100', vender: { selected_payment_methods: [fila(2, 1000, { discount_amount: 100 })] }, esperado: { estado: 'unico', afip_information_id: 11 } },
	{ id: 'i', texto: 'único Crédito con ids_permitidos [12]', vender: { current_acount_payment_method_id: 5 }, ids_permitidos: [12], esperado: { estado: 'fuera_de_la_sucursal', afip_information_id: null } },
	{ id: 'j', texto: 'único Mercado Pago (99 no es del negocio)', vender: { current_acount_payment_method_id: 6 }, esperado: { estado: 'sin_asignar', afip_information_id: null } },
	{ id: 'k', texto: 'Efectivo 500 + Mercado Pago 500', vender: { selected_payment_methods: [fila(3, 500), fila(6, 500)] }, esperado: { estado: 'sin_asignar', afip_information_id: null } },
	{ id: 'l', texto: 'Crédito 500 + Mercado Pago 500', vender: { selected_payment_methods: [fila(5, 500), fila(6, 500)] }, esperado: { estado: 'incompleto', afip_information_id: null } },
	{ id: 'm', texto: 'cliente con omitir_en_cuenta_corriente 0 y medio Crédito (cuenta corriente)', vender: { current_acount_payment_method_id: 5, client: { id: 1 }, omitir_en_cuenta_corriente: 0 }, filas_vacias: true, esperado: { estado: 'sin_pagos', afip_information_id: null } },
	{ id: 'n', texto: 'cuenta_corriente_elegida true con medio Crédito', vender: { current_acount_payment_method_id: 5, cuenta_corriente_elegida: true }, filas_vacias: true, esperado: { estado: 'sin_pagos', afip_information_id: null } },
	{
		id: 'o', texto: 'filas de una venta con pivots Crédito 700 / Débito 300',
		vender: { selected_payment_methods: [fila(5, 700), fila(2, 300)] },
		venta: { current_acount_payment_methods: [
			{ id: 5, name: 'Crédito', pivot: { current_acount_payment_method_id: 5, amount: 700, amount_cotizado: null } },
			{ id: 2, name: 'Débito', pivot: { current_acount_payment_method_id: 2, amount: 300, amount_cotizado: null } },
		] },
		esperado: { estado: 'unico', afip_information_id: 11 },
	},
]

/** Estado de Vender completo (con los valores de fábrica) mezclado con lo propio del caso. */
function estado_de_vender(parcial) {
	return Object.assign({
		afip_information_id: 0, afip_information_origen: '', current_acount_payment_method_id: 0,
		selected_payment_methods: [], client: null, omitir_en_cuenta_corriente: 0,
	}, parcial || {})
}

// ---------------------------------------------------------------------------------------- utilidad (CA6 y CA13)

/** Utilidad pura del plan §2.3 (no existe todavía: los tests nacen en rojo). */
function util() {
	const u = cargar_fuente('utils/punto_fiscal_por_medio_de_pago.js')
	;['filas_de_pago_de_vender', 'filas_de_pago_de_la_venta', 'resolver_punto_fiscal'].forEach(nombre => {
		assert.equal(typeof u[nombre], 'function', 'la utilidad no exporta ' + nombre + '()')
	})
	return u
}

/** Resuelve un caso de CA6 de punta a punta con la utilidad. */
function resolver_caso(u, caso) {
	const filas = caso.venta
		? u.filas_de_pago_de_la_venta(caso.venta)
		: u.filas_de_pago_de_vender(Object.assign({
			current_acount_payment_method_id: 0, selected_payment_methods: [], client: null,
			omitir_en_cuenta_corriente: 0, cuenta_corriente_elegida: false,
		}, caso.vender))
	if (caso.filas_vacias) {
		assert.deepEqual(filas, [], 'filas_de_pago_de_vender debería dar [] en cuenta corriente')
	}
	return u.resolver_punto_fiscal(filas, MEDIOS, PUNTOS, caso.ids_permitidos || null)
}

CASOS.forEach(caso => {
	test('CA6' + caso.id + ' - resolver_punto_fiscal: ' + caso.texto + ' -> ' + caso.esperado.estado, () => {
		assert.deepEqual(resolver_caso(util(), caso), caso.esperado)
	})
})

// --------------------------------------------------------------------------------- mixin con store falso (CA7-CA12)

/**
 * Arma el `this` falso del mixin: sus computed como getters vivos (sin caché), sus métodos reales bound, más lo
 * que aportan Vue, el componente y los mixins globales (store falso, owner, disabled, hasExtencion, change...).
 *
 * @param {object} opciones owner, vender (parcial), extensiones, editando_venta_previa, guardar_como_presupuesto,
 *   cuenta_corriente_elegida, ids_permitidos (filtro de sucursal; null = todos).
 * @returns {object} ctx con ctx.commits, ctx.cambios (veces que se llamó change) y ctx.$store.state.
 */
function crear_ctx(opciones) {
	const op = Object.assign({
		owner: { auto_afip_information_by_payment_method: 1 }, vender: {}, extensiones: [],
		editando_venta_previa: false, guardar_como_presupuesto: false, cuenta_corriente_elegida: false, ids_permitidos: null,
	}, opciones || {})
	const modulo = cargar_fuente('mixins/vender/punto_fiscal_por_medio_de_pago.js').default
	const commits = []
	const state = {
		vender: estado_de_vender(op.vender),
		afip_information: { models: PUNTOS.map(p => Object.assign({ address_id: null }, p)) },
		current_acount_payment_method: { models: MEDIOS },
	}
	// Los commits que toca el mixin se reflejan en el estado, como haría Vuex (para probar la idempotencia).
	const mutaciones = {
		'vender/setAfipInformationId': valor => { state.vender.afip_information_id = valor },
		'vender/set_afip_information_origen': valor => { state.vender.afip_information_origen = valor },
	}
	const ctx = {
		commits: commits,
		cambios: 0,
		owner: op.owner,
		editando_venta_previa: op.editando_venta_previa,
		guardar_como_presupuesto: op.guardar_como_presupuesto,
		hasExtencion: slug => op.extensiones.indexOf(slug) !== -1,
		change() { ctx.cambios++ },
		$store: {
			state: state,
			getters: { 'vender/cuenta_corriente_elegida': !!op.cuenta_corriente_elegida || !!(op.vender && op.vender.cuenta_corriente_elegida) },
			commit(tipo, valor) { commits.push([tipo, valor]); if (mutaciones[tipo]) { mutaciones[tipo](valor) } },
		},
	}
	Object.defineProperty(ctx, 'disabled', { get: () => !!(ctx.editando_venta_previa || ctx.guardar_como_presupuesto) })
	Object.defineProperty(ctx, 'afip_informations', { get: () => state.afip_information.models })
	Object.defineProperty(ctx, 'afip_information_filtered', {
		get: () => state.afip_information.models.filter(p => !op.ids_permitidos || op.ids_permitidos.indexOf(p.id) !== -1),
	})
	Object.keys(modulo.computed || {}).forEach(nombre => {
		Object.defineProperty(ctx, nombre, { get: () => modulo.computed[nombre].call(ctx), configurable: true })
	})
	Object.keys(modulo.methods || {}).forEach(nombre => { ctx[nombre] = modulo.methods[nombre].bind(ctx) })
	ctx.__modulo = modulo
	return ctx
}

/** Corre el método que aplica la selección y devuelve el contexto. */
function aplicar(ctx) {
	assert.equal(typeof ctx.aplicar_punto_fiscal_por_medio_de_pago, 'function', 'falta aplicar_punto_fiscal_por_medio_de_pago() en el mixin')
	ctx.aplicar_punto_fiscal_por_medio_de_pago()
	return ctx
}

/** Estado de Vender (parcial) de un caso de CA6 para el mixin; el caso o usa el reparto equivalente. */
function opciones_de_caso(caso, extra) {
	return Object.assign({ vender: caso.vender, ids_permitidos: caso.ids_permitidos || null }, extra || {})
}

test('CA7 - apagada = idéntico: opción 0, false, ausente o sin dueño -> ningún commit, ningún change() y aviso vacío (15 casos de CA6)', () => {
	const variantes = [
		{ nombre: 'valor 0', owner: { auto_afip_information_by_payment_method: 0 } },
		{ nombre: 'valor false', owner: { auto_afip_information_by_payment_method: false } },
		{ nombre: 'clave ausente', owner: {} },
		{ nombre: 'sin dueño', owner: null },
	]
	// Control anti-vacuidad: prendida, el caso a SÍ elige punto (si el mixin no hiciera nada nunca, esto falla).
	const control = aplicar(crear_ctx(opciones_de_caso(CASOS[0])))
	assert.deepEqual(control.commits[0], ['vender/setAfipInformationId', 11], 'control: prendida debería elegir el punto 11 en el caso a')
	variantes.forEach(variante => {
		CASOS.forEach(caso => {
			// Se prueba con el select en su estado de fábrica y también con un punto puesto "por auto" (no debe revertirlo).
			;[{}, { afip_information_id: 11, afip_information_origen: 'auto' }].forEach(inicial => {
				const ctx = crear_ctx(opciones_de_caso(caso, {
					owner: variante.owner,
					vender: Object.assign({}, caso.vender, inicial),
				}))
				aplicar(ctx)
				const donde = 'caso ' + caso.id + ' con opción ' + variante.nombre + ' y select ' + JSON.stringify(inicial)
				assert.deepEqual(ctx.commits, [], donde + ': no debe commitear nada')
				assert.equal(ctx.cambios, 0, donde + ': no debe llamar a change()')
				assert.equal(ctx.aviso_punto_fiscal, '', donde + ': el aviso debe ser vacío')
			})
		})
	})
})

test('CA8 - prendida, medio único Crédito: elige el 11 una vez y es idempotente', () => {
	const ctx = crear_ctx({ vender: { current_acount_payment_method_id: 5 } })
	aplicar(ctx)
	assert.deepEqual(ctx.commits, [
		['vender/setAfipInformationId', 11],
		['vender/set_afip_information_origen', 'auto'],
	])
	assert.equal(ctx.cambios, 1, 'change() una sola vez')
	// Segunda llamada con el mismo estado: nada más.
	aplicar(ctx)
	assert.equal(ctx.commits.length, 2, 'la segunda llamada no debe commitear')
	assert.equal(ctx.cambios, 1, 'la segunda llamada no debe llamar a change()')
})

test('CA9 - prendida: pasar a Efectivo o a un reparto con puntos distintos devuelve el select a 0; con 0 sólo avisa', () => {
	const revertir = [['vender/setAfipInformationId', 0], ['vender/set_afip_information_origen', '']]
	// Arranca como lo dejó la automática: Crédito, punto 11, origen 'auto' (estado coherente: no hace nada).
	const ctx = crear_ctx({ vender: { current_acount_payment_method_id: 5, afip_information_id: 11, afip_information_origen: 'auto' } })
	aplicar(ctx)
	assert.deepEqual(ctx.commits, [], 'estado coherente: sin commits')
	// Cambia a Efectivo.
	ctx.$store.state.vender.current_acount_payment_method_id = 3
	aplicar(ctx)
	assert.deepEqual(ctx.commits, revertir, 'Efectivo: vuelve a 0 y limpia el origen')
	assert.equal(ctx.cambios, 1)
	assert.equal(ctx.aviso_punto_fiscal, '', 'Efectivo no avisa')
	// Vuelve a Crédito (la automática lo elige) y después reparte Crédito + Transferencia.
	ctx.$store.state.vender.current_acount_payment_method_id = 5
	aplicar(ctx)
	ctx.commits.length = 0
	ctx.cambios = 0
	ctx.$store.state.vender.current_acount_payment_method_id = 0
	ctx.$store.state.vender.selected_payment_methods = [fila(5, 600), fila(4, 400)]
	aplicar(ctx)
	assert.deepEqual(ctx.commits, revertir, 'reparto con puntos distintos: vuelve a 0 y limpia el origen')
	assert.equal(ctx.cambios, 1)
	assert.equal(ctx.aviso_punto_fiscal, TEXTO.distintos)
	// Con punto 0 y origen '': un reparto incompleto no commitea, sólo avisa.
	const incompleta = crear_ctx({ vender: { selected_payment_methods: [fila(5, 600), fila(3, 400)] } })
	aplicar(incompleta)
	assert.deepEqual(incompleta.commits, [])
	assert.equal(incompleta.cambios, 0)
	assert.equal(incompleta.aviso_punto_fiscal, TEXTO.incompleto)
})

test('CA10 - textos exactos del aviso por estado y condiciones en que se muestra', () => {
	const u = util()
	assert.equal(typeof u.MENSAJES_PUNTO_FISCAL, 'object', 'la utilidad no exporta MENSAJES_PUNTO_FISCAL')
	Object.keys(TEXTO).forEach(estado => {
		assert.equal(u.MENSAJES_PUNTO_FISCAL[estado], TEXTO[estado], 'MENSAJES_PUNTO_FISCAL.' + estado)
	})
	const reparto_distinto = [fila(5, 600), fila(4, 400)]
	const casos = [
		{ estado: 'distintos', ctx: crear_ctx({ vender: { selected_payment_methods: reparto_distinto } }) },
		{ estado: 'incompleto', ctx: crear_ctx({ vender: { selected_payment_methods: [fila(5, 600), fila(3, 400)] } }) },
		{ estado: 'fuera_de_la_sucursal', ctx: crear_ctx({ vender: { current_acount_payment_method_id: 5 }, ids_permitidos: [12] }) },
		{ estado: 'precios_en_blanco_con_reparto', ctx: crear_ctx({ vender: { selected_payment_methods: [fila(5, 600), fila(2, 400)] }, extensiones: ['articulos_precios_en_blanco'] }) },
	]
	casos.forEach(caso => {
		aplicar(caso.ctx)
		assert.equal(caso.ctx.aviso_punto_fiscal, TEXTO[caso.estado], 'aviso de ' + caso.estado)
	})
	// Estados sin aviso.
	;[{ current_acount_payment_method_id: 5 }, { current_acount_payment_method_id: 3 }, { current_acount_payment_method_id: 5, client: { id: 1 } }].forEach(vender => {
		assert.equal(aplicar(crear_ctx({ vender: vender })).aviso_punto_fiscal, '', 'sin aviso para ' + JSON.stringify(vender))
	})
	// El aviso del reparto con puntos distintos se oculta si: opción apagada, disabled, origen manual o punto distinto de 0.
	const ocultan = [
		{ por: 'opción apagada', op: { owner: { auto_afip_information_by_payment_method: 0 } } },
		{ por: 'select deshabilitado (venta previa)', op: { editando_venta_previa: true } },
		{ por: 'select deshabilitado (presupuesto)', op: { guardar_como_presupuesto: true } },
		{ por: 'origen manual', op: { vender: { selected_payment_methods: reparto_distinto, afip_information_origen: 'manual' } } },
		{ por: 'punto ya elegido distinto de 0', op: { vender: { selected_payment_methods: reparto_distinto, afip_information_id: 12, afip_information_origen: 'manual' } } },
	]
	ocultan.forEach(o => {
		const op = Object.assign({ vender: { selected_payment_methods: reparto_distinto } }, o.op)
		assert.equal(crear_ctx(op).aviso_punto_fiscal, '', 'el aviso debe ocultarse con ' + o.por)
	})
	// Lectura de la fuente: el aviso en pantalla.
	const vue = leer_fuente('components/vender/components/remito/header-2/payment-method-afip-information/afip-information/SelectAfipInformation.vue')
	assert.match(vue, /class="punto-fiscal-aviso"/, 'falta class="punto-fiscal-aviso" en SelectAfipInformation.vue')
	assert.match(vue, /data-testid="venta-punto-venta-aviso"/, 'falta data-testid="venta-punto-venta-aviso"')
	assert.match(vue, /aviso_punto_fiscal/, 'SelectAfipInformation.vue no muestra aviso_punto_fiscal')
})

test('CA11 - manda el cajero: con origen manual ningún cambio de pago commitea ni avisa; cambiar_a_mano y limpiar_afip', () => {
	;[0, 12].forEach(punto => {
		const ctx = crear_ctx({ vender: { afip_information_id: punto, afip_information_origen: 'manual', current_acount_payment_method_id: 5 } })
		const pagos = [
			{ current_acount_payment_method_id: 5, selected_payment_methods: [] },
			{ current_acount_payment_method_id: 3, selected_payment_methods: [] },
			{ current_acount_payment_method_id: 0, selected_payment_methods: [fila(5, 600), fila(4, 400)] },
			{ current_acount_payment_method_id: 0, selected_payment_methods: [fila(5, 600), fila(3, 400)] },
		]
		pagos.forEach(pago => {
			Object.assign(ctx.$store.state.vender, pago)
			aplicar(ctx)
			assert.deepEqual(ctx.commits, [], 'punto ' + punto + ': con origen manual no debe commitear (' + JSON.stringify(pago) + ')')
			assert.equal(ctx.cambios, 0)
			assert.equal(ctx.aviso_punto_fiscal, '', 'punto ' + punto + ': con origen manual no hay aviso')
		})
	})
	// limpiar_afip(): además de lo de hoy, vuelve el origen a ''.
	const facturar = fs.readFileSync(path.join(raiz, 'src/mixins/vender/guardar_venta/facturar.js'), 'utf8')
	const limpiar = extraer_metodo(facturar, 'limpiar_afip')
	const commits_limpiar = []
	limpiar.call({ $store: { commit(tipo, valor) { commits_limpiar.push([tipo, valor]) } } })
	assert.deepEqual(commits_limpiar[0], ['vender/setAfipInformationId', 0], 'limpiar_afip sigue poniendo el punto en 0')
	assert.ok(commits_limpiar.some(c => c[0] === 'vender/set_afip_information_origen' && c[1] === ''),
		'limpiar_afip() debe commitear vender/set_afip_information_origen con \'\' (commits: ' + JSON.stringify(commits_limpiar) + ')')
	// El select llama a cambiar_a_mano, que marca el origen manual y recalcula.
	const vue = leer_fuente('components/vender/components/remito/header-2/payment-method-afip-information/afip-information/SelectAfipInformation.vue')
	assert.match(vue, /@change="cambiar_a_mano"/, 'SelectAfipInformation.vue debe tener @change="cambiar_a_mano"')
	const mixin_fuente = leer_fuente('mixins/vender/punto_fiscal_por_medio_de_pago.js')
	const fuente_del_metodo = /(^|\n)[ \t]*cambiar_a_mano\s*\(/.test(vue) ? vue : mixin_fuente
	const cambiar = extraer_metodo(fuente_del_metodo, 'cambiar_a_mano')
	const salida = { commits: [], cambios: 0 }
	cambiar.call({
		$store: { commit(tipo, valor) { salida.commits.push([tipo, valor]) } },
		change() { salida.cambios++ },
	})
	assert.deepEqual(salida.commits, [['vender/set_afip_information_origen', 'manual']])
	assert.equal(salida.cambios, 1, 'cambiar_a_mano() debe llamar a change() una vez')
})

test('CA12 - nunca automático con el select deshabilitado; precios en blanco con reparto no toca nada', () => {
	const caso_a = { current_acount_payment_method_id: 5 }
	;[{ editando_venta_previa: true }, { guardar_como_presupuesto: true }].forEach(flag => {
		const ctx = aplicar(crear_ctx(Object.assign({ vender: caso_a }, flag)))
		assert.deepEqual(ctx.commits, [], 'disabled (' + Object.keys(flag)[0] + '): 0 commits')
		assert.equal(ctx.cambios, 0)
	})
	const extension = ['articulos_precios_en_blanco']
	const reparto = [fila(5, 600), fila(2, 400)]
	// Reparto con la extensión y el origen 'auto' con punto 11: no vuelve a 0 ni toca nada.
	const auto = aplicar(crear_ctx({ extensiones: extension, vender: { selected_payment_methods: reparto, afip_information_id: 11, afip_information_origen: 'auto' } }))
	assert.deepEqual(auto.commits, [], 'precios en blanco + reparto + origen auto: 0 commits')
	assert.equal(auto.cambios, 0)
	// Reparto con la extensión y el select en 0: no elige y muestra el aviso.
	const en_cero = aplicar(crear_ctx({ extensiones: extension, vender: { selected_payment_methods: reparto } }))
	assert.deepEqual(en_cero.commits, [], 'precios en blanco + reparto: 0 commits')
	assert.equal(en_cero.aviso_punto_fiscal, TEXTO.precios_en_blanco_con_reparto)
	// Misma extensión y medio único Crédito: sí elige el 11.
	const unico = aplicar(crear_ctx({ extensiones: extension, vender: { current_acount_payment_method_id: 5 } }))
	assert.deepEqual(unico.commits, [['vender/setAfipInformationId', 11], ['vender/set_afip_information_origen', 'auto']])
	// Sin la extensión, el mismo reparto sí elige (control anti-vacuidad).
	const sin_extension = aplicar(crear_ctx({ vender: { selected_payment_methods: reparto } }))
	assert.deepEqual(sin_extension.commits[0], ['vender/setAfipInformationId', 11], 'sin la extensión el reparto Crédito + Débito elige el 11')
})

test('CA12b - el watcher del mixin es clave_punto_fiscal con immediate y llama a aplicar_punto_fiscal_por_medio_de_pago', () => {
	const ctx = crear_ctx({ vender: { current_acount_payment_method_id: 5 } })
	const watcher = ctx.__modulo.watch && ctx.__modulo.watch.clave_punto_fiscal
	assert.ok(watcher, 'falta watch.clave_punto_fiscal en el mixin')
	assert.equal(watcher.immediate, true, 'el watcher debe ser immediate: true')
	assert.equal(typeof ctx.clave_punto_fiscal, 'string', 'clave_punto_fiscal debe ser un string')
	watcher.handler.call(ctx)
	assert.equal(ctx.commits[0] && ctx.commits[0][0], 'vender/setAfipInformationId', 'el handler debe aplicar la selección')
	// La clave cambia cuando cambia el estado resuelto.
	const antes = ctx.clave_punto_fiscal
	ctx.$store.state.vender.current_acount_payment_method_id = 3
	assert.notEqual(ctx.clave_punto_fiscal, antes, 'la clave debe cambiar al cambiar el medio de pago')
})

// ------------------------------------------------------------------------------ modal post-venta (CA13)

/** Venta de ejemplo con pivots y sucursal opcional. */
function venta(address_id, pivots) {
	return { address_id: address_id, current_acount_payment_methods: pivots.map(p => ({
		id: p[0], pivot: { current_acount_payment_method_id: p[0], amount: p[1], amount_cotizado: null },
	})) }
}

/** Puntos con sucursal para el modal: el 12 es de la sucursal 7. */
const PUNTOS_CON_SUCURSAL = [{ id: 11, address_id: null }, { id: 12, address_id: 7 }]

/** Traduce el resultado de la utilidad a las llamadas que hace BtnFacturar (contrato 1). */
function llamadas_del_modal(resultado) {
	const llamadas = []
	if (resultado.afip_information_id != null) { llamadas.push(['afip_ticket/set_afip_information_id', resultado.afip_information_id]) }
	llamadas.push(['afip_ticket/set_punto_de_venta_por_sucursal', resultado.por_sucursal])
	return llamadas
}

test('CA13 - modal post-venta: prendida sugiere el punto de los medios; gana la sucursal; apagada = como hoy', () => {
	const u = util()
	assert.equal(typeof u.punto_fiscal_sugerido_para_la_venta, 'function', 'la utilidad no exporta punto_fiscal_sugerido_para_la_venta()')
	const sugerir = (sale, activa) => llamadas_del_modal(u.punto_fiscal_sugerido_para_la_venta(sale, PUNTOS_CON_SUCURSAL, MEDIOS, activa))
	const sin_sucursal = venta(null, [[5, 700], [2, 300]])
	const con_sucursal = venta(7, [[5, 700], [2, 300]])
	const mixta = venta(null, [[5, 700], [4, 300]])
	const SET_ID = 'afip_ticket/set_afip_information_id'
	const POR_SUCURSAL = 'afip_ticket/set_punto_de_venta_por_sucursal'
	// Prendida.
	assert.deepEqual(sugerir(sin_sucursal, true), [[SET_ID, 11], [POR_SUCURSAL, false]], 'prendida, sin sucursal, Crédito + Débito')
	assert.deepEqual(sugerir(con_sucursal, true), [[SET_ID, 12], [POR_SUCURSAL, true]], 'prendida, la sucursal con punto 12 gana')
	assert.deepEqual(sugerir(mixta, true), [[POR_SUCURSAL, false]], 'prendida, Crédito + Transferencia (distintos): como hoy')
	// Apagada: las mismas llamadas que hoy en los tres casos.
	assert.deepEqual(sugerir(sin_sucursal, false), [[POR_SUCURSAL, false]], 'apagada, sin sucursal')
	assert.deepEqual(sugerir(con_sucursal, false), [[SET_ID, 12], [POR_SUCURSAL, true]], 'apagada, la sucursal sigue ganando')
	assert.deepEqual(sugerir(mixta, false), [[POR_SUCURSAL, false]], 'apagada, mixta')
	// BtnFacturar.vue usa la utilidad y conserva las dos llamadas de hoy.
	const vue = leer_fuente('components/ventas/modals/details/BtnFacturar.vue')
	assert.match(vue, /punto_fiscal_sugerido_para_la_venta\s*\(/, 'BtnFacturar.vue debe llamar a punto_fiscal_sugerido_para_la_venta()')
	assert.match(vue, /from '@\/utils\/punto_fiscal_por_medio_de_pago'/, 'BtnFacturar.vue debe importar la utilidad')
	assert.match(vue, /afip_ticket\/set_afip_information_id/)
	assert.match(vue, /afip_ticket\/set_punto_de_venta_por_sucursal/)
})

// ------------------------------------------------------------------------------------ configuración (CA14)

test('CA14 - models/user.js: checkbox auto_afip_information_by_payment_method en "Modulo de VENDER", sólo dueño, value 0', () => {
	const modelo = cargar_fuente('models/user.js').default
	const props = modelo.properties
	const indice = props.findIndex(p => p.key === 'auto_afip_information_by_payment_method')
	assert.ok(indice >= 0, 'falta la propiedad auto_afip_information_by_payment_method en models/user.js')
	const propiedad = props[indice]
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.value, 0)
	assert.equal(propiedad.v_if_function, 'is_owner_v_if_function')
	// Dentro del grupo "Modulo de VENDER": entre su group_title y el siguiente.
	const inicio = props.findIndex(p => p.group_title === 'Modulo de VENDER')
	assert.ok(inicio >= 0 && inicio < indice, 'la propiedad debe estar después del group_title "Modulo de VENDER"')
	const siguiente = props.findIndex((p, i) => i > inicio && p.group_title)
	assert.ok(siguiente < 0 || indice < siguiente, 'la propiedad debe estar dentro del grupo "Modulo de VENDER", no en otro')
	assert.equal(propiedad.text, 'Elegir el punto de venta según el medio de pago')
})

test('CA14 - models/current_acount_payment_method.js: select afip_information_id con opciones dinámicas y v_if', () => {
	const modelo = cargar_fuente('models/current_acount_payment_method.js').default
	const propiedad = modelo.properties.find(p => p.key === 'afip_information_id')
	assert.ok(propiedad, 'falta la propiedad afip_information_id en models/current_acount_payment_method.js')
	assert.equal(propiedad.type, 'select')
	assert.equal(propiedad.value, null)
	assert.deepEqual(propiedad.options, [])
	assert.equal(propiedad.dynamic_options_function, 'get_payment_method_afip_information_options')
	assert.equal(propiedad.v_if_function, 'punto_fiscal_por_medio_de_pago_v_if_function')
	assert.ok(!propiedad.use_store_models, 'no debe usar use_store_models (evita el select genérico por *_id)')
})

test('CA14 - mixins/generals.js: v_if según la opción del dueño y opciones del select de puntos de venta', () => {
	const fuente = leer_fuente('mixins/generals.js')
	const v_if = extraer_metodo(fuente, 'punto_fiscal_por_medio_de_pago_v_if_function')
	const opciones = extraer_metodo(fuente, 'get_payment_method_afip_information_options')
	// v_if: false con la opción apagada, ausente o sin dueño; true prendida.
	assert.equal(!!v_if.call({ owner: { auto_afip_information_by_payment_method: 0 } }), false, 'apagada (0)')
	assert.equal(!!v_if.call({ owner: { auto_afip_information_by_payment_method: false } }), false, 'apagada (false)')
	assert.equal(!!v_if.call({ owner: {} }), false, 'ausente')
	assert.equal(!!v_if.call({ owner: null }), false, 'sin dueño')
	assert.equal(!!v_if.call({ owner: { auto_afip_information_by_payment_method: 1 } }), true, 'prendida (1)')
	assert.equal(!!v_if.call({ owner: { auto_afip_information_by_payment_method: true } }), true, 'prendida (true)')
	// Opciones con el store falso del plan.
	const ctx = { $store: { state: { afip_information: { models: [
		{ id: 11, description: 'Mostrador', punto_venta: 3 },
		{ id: 12, description: null, razon_social: 'La Martina SRL', punto_venta: 4 },
	] } } } }
	assert.deepEqual(opciones.call(ctx), [
		{ value: null, text: 'Sin punto de venta' },
		{ value: 11, text: 'Mostrador — PV 3' },
		{ value: 12, text: 'La Martina SRL — PV 4' },
	])
})

// --------------------------------------------------------------------------------- fuera del circuito (CA5)

/** Lista recursivamente los .js y .vue de un directorio. */
function listar_fuentes(dir) {
	let salida = []
	fs.readdirSync(dir, { withFileTypes: true }).forEach(entrada => {
		const completa = path.join(dir, entrada.name)
		if (entrada.isDirectory()) { salida = salida.concat(listar_fuentes(completa)) }
		else if (/\.(js|vue)$/.test(entrada.name)) { salida.push(completa) }
	})
	return salida
}

test('CA5 - notas de crédito, facturar varias, consolidar y remitos no referencian la utilidad ni el mixin nuevos', () => {
	// La utilidad y el mixin tienen que existir (si no, el grep de abajo pasaría por vacuidad).
	assert.ok(fs.existsSync(path.join(raiz, 'src/utils/punto_fiscal_por_medio_de_pago.js')), 'falta src/utils/punto_fiscal_por_medio_de_pago.js')
	assert.ok(fs.existsSync(path.join(raiz, 'src/mixins/vender/punto_fiscal_por_medio_de_pago.js')), 'falta src/mixins/vender/punto_fiscal_por_medio_de_pago.js')
	const permitidos = [
		'src/utils/punto_fiscal_por_medio_de_pago.js',
		'src/mixins/vender/punto_fiscal_por_medio_de_pago.js',
		'src/components/vender/components/remito/header-2/payment-method-afip-information/afip-information/SelectAfipInformation.vue',
		'src/components/ventas/modals/details/BtnFacturar.vue',
	]
	// Quien importa el módulo (ruta) o usa sus funciones por nombre. Las funciones de generals.js y los modelos
	// (…_v_if_function, get_payment_method_afip_information_options) son otra cosa y no matchean.
	const referencia = /(utils|mixins\/vender)\/punto_fiscal_por_medio_de_pago|punto_fiscal_sugerido_para_la_venta|resolver_punto_fiscal|filas_de_pago_de_(vender|la_venta)/
	const encontrados = []
	listar_fuentes(path.join(raiz, 'src')).forEach(archivo => {
		const relativo = path.relative(raiz, archivo).split(path.sep).join('/')
		if (referencia.test(fs.readFileSync(archivo, 'utf8'))) { encontrados.push(relativo) }
	})
	const de_mas = encontrados.filter(r => permitidos.indexOf(r) === -1)
	assert.deepEqual(de_mas, [], 'archivos fuera del plan que referencian la utilidad o el mixin: ' + de_mas.join(', '))
	// Y los dos componentes del plan sí los usan.
	const faltan = permitidos.slice(2).filter(r => encontrados.indexOf(r) === -1)
	assert.deepEqual(faltan, [], 'los componentes del plan deberían usar la utilidad o el mixin: ' + faltan.join(', '))
})
