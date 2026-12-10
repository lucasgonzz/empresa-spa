// Misión lamartina-punto-fiscal-por-medio-pago, corrección ronda 2 (empresa-spa).
// Complementa tests/punto-fiscal-por-medio-de-pago.test.cjs (aceptación, no se modifica). Cubre:
//   1) El primer cambio manual del cajero no se pierde: orden real input (setter del v-model) -> watcher -> change.
//   2) Aviso de precios_en_blanco_con_reparto también cuando el punto lo eligió la automática.
//   3) Modal Facturar: con la opción prendida y sin punto sugerido se limpia el punto heredado (set_afip_information_id 0).
// Corre con node puro: carga las fuentes de src/ como texto (sin babel) y ejecuta los métodos con un `this` falso.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const raiz = path.resolve(__dirname, '..')

/** Lee un archivo de src/ como texto. */
function leer_fuente(ruta) {
	return fs.readFileSync(path.join(raiz, 'src', ruta), 'utf8')
}

/**
 * Carga un módulo ES de src/ sin babel (export default / function / const y imports con llaves).
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {object} exports del módulo.
 */
function cargar_fuente(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	let fuente = fs.readFileSync(archivo, 'utf8')
	const importados = []
	fuente = fuente.replace(/^import \{([^}]*)\} from '([^']+)'\s*$/gm, (_, nombres, origen) => {
		importados.push(origen.slice(2).endsWith('.js') ? origen.slice(2) : origen.slice(2) + '.js')
		return 'const {' + nombres + '} = __importados[' + (importados.length - 1) + ']'
	})
	fuente = fuente
		.replace(/^export default /gm, 'exports.default = ')
		.replace(/^export function (\w+)/gm, 'exports.$1 = $1; function $1')
		.replace(/^export (const|let|var) (\w+)/gm, '$1 $2 = exports.$2')
	const exports = {}
	const __importados = importados.map(ruta_importada => cargar_fuente(ruta_importada))
	vm.runInThisContext('(function (exports, __importados) {' + fuente + '\n})', { filename: archivo })(exports, __importados)
	return exports
}

/**
 * Extrae un método de objeto de una fuente (cuenta llaves, saltea strings y comentarios) y lo evalúa en un
 * contexto con las globales indicadas (por ejemplo las funciones importadas de la utilidad).
 *
 * @param {string} fuente Texto del archivo.
 * @param {string} nombre Nombre del método.
 * @param {object} globales Nombres disponibles para el cuerpo del método.
 * @returns {Function} El método (se llama con .call(this_falso, ...)).
 */
function extraer_metodo(fuente, nombre, globales) {
	const inicio = new RegExp('(^|\\n)[ \\t]*' + nombre + '\\s*\\([^)]*\\)\\s*\\{').exec(fuente)
	assert.ok(inicio, 'falta el método ' + nombre + '() en la fuente')
	let profundidad = 0
	let i = inicio.index + inicio[0].length - 1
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
	return vm.runInNewContext('({' + texto + '})', Object.assign({}, globales))[nombre]
}

const VUE_SELECT = 'components/vender/components/remito/header-2/payment-method-afip-information/afip-information/SelectAfipInformation.vue'
const VUE_FACTURAR = 'components/ventas/modals/details/BtnFacturar.vue'

/** Medios de pago y puntos de venta del negocio (mismos datos que el test de aceptación). */
const MEDIOS = [
	{ id: 3, name: 'Efectivo', afip_information_id: null },
	{ id: 2, name: 'Débito', afip_information_id: 11 },
	{ id: 5, name: 'Crédito', afip_information_id: 11 },
	{ id: 4, name: 'Transferencia', afip_information_id: 12 },
]
const PUNTOS = [{ id: 11, address_id: null }, { id: 12, address_id: null }]
const TEXTO_BLANCO = 'Con precios en blanco, elegí el punto de venta antes de repartir el pago.'

function fila(id, amount) {
	return { current_acount_payment_method_id: id, amount: amount, amount_cotizado: null }
}

/**
 * Arma el `this` falso de SelectAfipInformation.vue: mixin real (computed vivos y métodos), setter real del
 * computed afip_information_id y cambiar_a_mano real, con un store falso que refleja los commits.
 *
 * @param {object} opciones vender (parcial) y extensiones.
 * @returns {object} ctx con commits, cambios y funciones set_v_model / cambiar_a_mano / watcher.
 */
function crear_ctx(opciones) {
	const op = Object.assign({ vender: {}, extensiones: [] }, opciones || {})
	const modulo = cargar_fuente('mixins/vender/punto_fiscal_por_medio_de_pago.js').default
	const utilidad = cargar_fuente('utils/punto_fiscal_por_medio_de_pago.js')
	const commits = []
	const state = {
		vender: Object.assign({
			afip_information_id: 0, afip_information_origen: '', current_acount_payment_method_id: 0,
			selected_payment_methods: [], client: null, omitir_en_cuenta_corriente: 0,
		}, op.vender),
		afip_information: { models: PUNTOS },
		current_acount_payment_method: { models: MEDIOS },
	}
	const mutaciones = {
		'vender/setAfipInformationId': valor => { state.vender.afip_information_id = valor },
		'vender/set_afip_information_origen': valor => { state.vender.afip_information_origen = valor },
	}
	const ctx = {
		commits: commits,
		cambios: 0,
		owner: { auto_afip_information_by_payment_method: 1 },
		disabled: false,
		hasExtencion: slug => op.extensiones.indexOf(slug) !== -1,
		afip_informations: PUNTOS,
		afip_information_filtered: PUNTOS,
		change() { ctx.cambios++ },
		$store: {
			state: state,
			getters: { 'vender/cuenta_corriente_elegida': false },
			commit(tipo, valor) { commits.push([tipo, valor]); if (mutaciones[tipo]) { mutaciones[tipo](valor) } },
		},
	}
	Object.keys(modulo.computed).forEach(nombre => {
		Object.defineProperty(ctx, nombre, { get: () => modulo.computed[nombre].call(ctx), configurable: true })
	})
	Object.keys(modulo.methods).forEach(nombre => { ctx[nombre] = modulo.methods[nombre].bind(ctx) })
	// Setter real del computed afip_information_id del componente (el que usa el v-model del select).
	const globales = { origen_para_el_cambio_del_select: utilidad.origen_para_el_cambio_del_select, Number: Number }
	const vue = leer_fuente(VUE_SELECT)
	const setter = extraer_metodo(vue, 'set', globales)
	ctx.set_v_model = valor => setter.call(ctx, valor)
	ctx.cambiar_a_mano = extraer_metodo(vue, 'cambiar_a_mano', globales).bind(ctx)
	// Lo que hace Vue entre el input y el change: corre el watcher si la clave cambió.
	let clave_anterior = ctx.clave_punto_fiscal
	ctx.vaciar_scheduler = () => {
		const clave = ctx.clave_punto_fiscal
		if (clave !== clave_anterior) { clave_anterior = clave; ctx.aplicar_punto_fiscal_por_medio_de_pago() }
	}
	return ctx
}

// ------------------------------------------------------------------------------------------------ hallazgo 1

test('R2-1 - origen_para_el_cambio_del_select: manual sólo si el valor nuevo difiere del actual (eco programático no)', () => {
	const u = cargar_fuente('utils/punto_fiscal_por_medio_de_pago.js')
	assert.equal(typeof u.origen_para_el_cambio_del_select, 'function', 'la utilidad no exporta origen_para_el_cambio_del_select()')
	assert.equal(u.origen_para_el_cambio_del_select(0, 11), 'manual')
	assert.equal(u.origen_para_el_cambio_del_select(12, 11), 'manual')
	assert.equal(u.origen_para_el_cambio_del_select('12', 11), 'manual')
	assert.equal(u.origen_para_el_cambio_del_select(11, 11), null, 'mismo valor: eco, no marca')
	assert.equal(u.origen_para_el_cambio_del_select('11', 11), null, 'mismo valor como string: eco')
	assert.equal(u.origen_para_el_cambio_del_select(0, 0), null)
})

test('R2-1 - SelectAfipInformation.vue: el setter del v-model usa origen_para_el_cambio_del_select y @change sigue', () => {
	const vue = leer_fuente(VUE_SELECT)
	assert.match(vue, /import \{[^}]*origen_para_el_cambio_del_select[^}]*\} from '@\/utils\/punto_fiscal_por_medio_de_pago'/)
	const setter = extraer_metodo(vue, 'set', { origen_para_el_cambio_del_select: () => null }).toString()
	assert.match(setter, /origen_para_el_cambio_del_select\s*\(/, 'el setter debe llamar a la función pura')
	assert.match(setter, /set_afip_information_origen/)
	assert.match(vue, /@change="cambiar_a_mano"/)
})

;[0, 12].forEach(elegido => {
	test('R2-1a - orden real input -> watcher -> change: el cajero pasa de 11 auto a ' + elegido + ' y queda manual sin commit automático', () => {
		// Medio único Crédito: estado unico (11) y la automática ya lo había elegido.
		const ctx = crear_ctx({ vender: { current_acount_payment_method_id: 5, afip_information_id: 11, afip_information_origen: 'auto' } })
		ctx.aplicar_punto_fiscal_por_medio_de_pago()
		assert.deepEqual(ctx.commits, [], 'estado coherente: sin commits previos')
		// 1) input del v-model (flush del scheduler).
		ctx.set_v_model(elegido)
		// 2) el watcher de clave_punto_fiscal corre ANTES de que llegue change.
		ctx.vaciar_scheduler()
		// 3) change (siguiente tick).
		ctx.cambiar_a_mano()
		assert.equal(ctx.$store.state.vender.afip_information_id, elegido, 'el punto queda lo que eligió el cajero')
		assert.equal(ctx.$store.state.vender.afip_information_origen, 'manual')
		const automaticos = ctx.commits.filter(c => c[0] === 'vender/setAfipInformationId' && c[1] !== elegido)
		assert.deepEqual(automaticos, [], 'ningún commit automático posterior al cambio del cajero')
		assert.equal(ctx.commits.filter(c => c[0] === 'vender/set_afip_information_origen' && c[1] === 'auto').length, 0)
	})
})

test('R2-1b - eco de la automática: el setter con el mismo valor que el store no marca manual', () => {
	const ctx = crear_ctx({ vender: { current_acount_payment_method_id: 5 } })
	ctx.aplicar_punto_fiscal_por_medio_de_pago()
	assert.equal(ctx.$store.state.vender.afip_information_origen, 'auto')
	ctx.commits.length = 0
	// b-form-select re-emite input con el valor que puso la automática (11 === store).
	ctx.set_v_model(11)
	assert.equal(ctx.$store.state.vender.afip_information_origen, 'auto', 'el eco no debe dejar origen manual')
	assert.deepEqual(ctx.commits.filter(c => c[0] === 'vender/set_afip_information_origen'), [])
})

// ------------------------------------------------------------------------------------------------ hallazgo 2

test('R2-2 - precios en blanco con reparto: el aviso sale también con el 11 puesto por la automática (origen auto)', () => {
	const vender = { selected_payment_methods: [fila(2, 600), fila(3, 400)] }
	const ext = ['articulos_precios_en_blanco']
	const auto_11 = crear_ctx({ extensiones: ext, vender: Object.assign({ afip_information_id: 11, afip_information_origen: 'auto' }, vender) })
	assert.equal(auto_11.aviso_punto_fiscal, TEXTO_BLANCO, 'origen auto y punto 11: avisa')
	// Origen manual: manda el cajero, sin aviso.
	const manual_11 = crear_ctx({ extensiones: ext, vender: Object.assign({ afip_information_id: 11, afip_information_origen: 'manual' }, vender) })
	assert.equal(manual_11.aviso_punto_fiscal, '')
	// Los otros estados siguen: con punto distinto de 0 no avisan.
	const distintos = crear_ctx({ vender: { selected_payment_methods: [fila(5, 600), fila(4, 400)], afip_information_id: 11, afip_information_origen: 'auto' } })
	assert.equal(distintos.aviso_punto_fiscal, '', 'otros estados: sólo avisan con punto 0')
	// Con punto 0 sigue avisando (como antes).
	assert.equal(crear_ctx({ extensiones: ext, vender: vender }).aviso_punto_fiscal, TEXTO_BLANCO)
})

// ------------------------------------------------------------------------------------------------ hallazgo 3

/** Corre el set_punto_de_venta real de BtnFacturar con un this falso y devuelve las llamadas de commit. */
function correr_set_punto_de_venta(sale, activa) {
	const utilidad = cargar_fuente('utils/punto_fiscal_por_medio_de_pago.js')
	const llamadas = []
	const metodo = extraer_metodo(leer_fuente(VUE_FACTURAR), 'set_punto_de_venta', {
		punto_fiscal_sugerido_para_la_venta: utilidad.punto_fiscal_sugerido_para_la_venta, Number: Number,
	})
	metodo.call({
		sale_details: sale,
		owner: { auto_afip_information_by_payment_method: activa ? 1 : 0 },
		$store: {
			state: { afip_information: { models: PUNTOS }, current_acount_payment_method: { models: MEDIOS } },
			commit(tipo, valor) { llamadas.push([tipo, valor]) },
		},
	})
	return llamadas
}

function venta(address_id, pivots) {
	return { address_id: address_id, current_acount_payment_methods: pivots.map(p => ({
		id: p[0], pivot: { current_acount_payment_method_id: p[0], amount: p[1], amount_cotizado: null },
	})) }
}

test('R2-3 - modal Facturar: prendida sin punto sugerido limpia el punto heredado; apagada igual que hoy', () => {
	const SET_ID = 'afip_ticket/set_afip_information_id'
	const POR_SUCURSAL = 'afip_ticket/set_punto_de_venta_por_sucursal'
	const distintos = venta(null, [[5, 700], [4, 300]])
	const efectivo = venta(null, [[3, 1000]])
	const unico = venta(null, [[5, 700], [2, 300]])
	// Prendida + pivots distintos / sin asignar: el punto vuelve a 0.
	assert.deepEqual(correr_set_punto_de_venta(distintos, true), [[SET_ID, 0], [POR_SUCURSAL, false]])
	assert.deepEqual(correr_set_punto_de_venta(efectivo, true), [[SET_ID, 0], [POR_SUCURSAL, false]])
	// Prendida + único: sugiere el 11, como antes.
	assert.deepEqual(correr_set_punto_de_venta(unico, true), [[SET_ID, 11], [POR_SUCURSAL, false]])
	// Apagada: sin esa llamada, idéntico a hoy.
	assert.deepEqual(correr_set_punto_de_venta(distintos, false), [[POR_SUCURSAL, false]])
	assert.deepEqual(correr_set_punto_de_venta(unico, false), [[POR_SUCURSAL, false]])
})
