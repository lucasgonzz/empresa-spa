// Ticket #205 (misión soporte-t205-m76, cliente Doblep Herrajes): opción por negocio NUEVA «Incluir cliente y número en el
// nombre de los PDF de ventas, presupuestos y facturas». La regla vive en el servidor (empresa-api); la SPA sólo agrega el
// interruptor (tilde) en Configuración general, sólo para el dueño, apagado por defecto y justo después del tilde de la
// opción previa de cuenta corriente (que no se toca).
//
// Cubre CA22 (PLAN.md §6 y §7): `src/models/user.js` trae la propiedad `pdf_name_extended_with_client_and_num` dentro del
// grupo «Modulo de VENTAS», inmediatamente después de `current_acount_sale_pdf_name_with_client_and_num`, con type
// 'checkbox', value 0, v_if_function 'is_owner_v_if_function', el texto exacto y las 3 descripciones exactas; y la
// entrada previa conserva clave, texto y descripciones.
//
// Corre con node puro (sin node_modules, sin babel), igual que pdf-cuenta-corriente-nombre-t205.test.cjs. Hoy la
// propiedad nueva no existe: el test nace en rojo.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const raiz = path.resolve(__dirname, '..')

/**
 * Carga un módulo ES de src/ sin babel: sólo convierte `export default`, `export function|const|let` y
 * `export { a, b }`, que es todo lo que usan estos archivos (no resuelve imports).
 *
 * @param {string} ruta Ruta relativa a src/ ('models/user.js').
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

/** Clave de la columna nueva de `users` (contrato con empresa-api, PLAN §2.1). */
const CLAVE_NUEVA = 'pdf_name_extended_with_client_and_num'

/** Clave de la opción previa (misión 70), que no se toca. */
const CLAVE_PREVIA = 'current_acount_sale_pdf_name_with_client_and_num'

/** Texto exacto del tilde nuevo (PLAN §2.6). */
const TEXTO_NUEVO = 'Incluir cliente y número en el nombre de los PDF de ventas, presupuestos y facturas'

/** Las tres descripciones exactas del tilde nuevo (PLAN §2.6). */
const DESCRIPCIONES_NUEVAS = [
	'Al abrir el PDF de una venta (de contado o a cuenta corriente), de un presupuesto o de una factura, el archivo se sugiere con el cliente y el número: «Juan Pérez - Venta 223.pdf», «Juan Pérez - Presupuesto 45.pdf» o «Juan Pérez - Factura A 00001-00000027.pdf».',
	'No cambia el contenido de los PDF; incluye lo que hace la opción de cuenta corriente de arriba.',
	'Apagada, cada PDF vuelve a salir con el nombre de siempre.',
]

/** Texto y descripciones de la opción previa tal como están hoy en develop (no se modifican). */
const TEXTO_PREVIA = 'Incluir cliente y número de venta en el nombre del PDF de cuenta corriente'
const DESCRIPCIONES_PREVIA = [
	'Al abrir el PDF de una venta a cuenta corriente, el archivo se sugiere como «Nombre del cliente - Venta 223.pdf», listo para guardarlo o reenviarlo sin renombrarlo.',
	'No cambia el contenido del PDF ni el nombre de las facturas, las ventas de contado, los presupuestos o los recibos.',
	'Apagada, el PDF sale con el nombre de siempre.',
]

/** Las propiedades de models/user.js. */
function propiedades() {
	return cargar_fuente('models/user.js').default.properties
}

// ---------------------------------------------------------------- CA22

test('CA22: models/user.js trae el checkbox pdf_name_extended_with_client_and_num dentro de "Modulo de VENTAS"', () => {
	const props = propiedades()

	// La propiedad tiene que existir (hoy no existe: es el rojo esperado).
	const indice = props.findIndex(p => p.key === CLAVE_NUEVA)
	assert.ok(indice >= 0, 'falta la propiedad ' + CLAVE_NUEVA + ' en models/user.js')
	const propiedad = props[indice]

	// Dentro del grupo «Modulo de VENTAS».
	const inicio = props.findIndex(p => p.group_title === 'Modulo de VENTAS')
	assert.ok(inicio >= 0 && inicio < indice, 'la propiedad debe estar después del group_title "Modulo de VENTAS"')
	const siguiente = props.findIndex((p, i) => i > inicio && p.group_title)
	assert.ok(siguiente < 0 || indice < siguiente, 'la propiedad debe estar dentro del grupo "Modulo de VENTAS", no en otro')

	// Forma del tilde: checkbox apagado, sólo para el dueño, con el texto exacto.
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.value, 0)
	assert.equal(propiedad.v_if_function, 'is_owner_v_if_function')
	assert.equal(propiedad.text, TEXTO_NUEVO)
})

test('CA22: el tilde nuevo va inmediatamente después del de la opción previa', () => {
	const props = propiedades()

	const previa = props.findIndex(p => p.key === CLAVE_PREVIA)
	const nueva = props.findIndex(p => p.key === CLAVE_NUEVA)

	assert.ok(previa >= 0, 'la opción previa tiene que seguir en models/user.js')
	assert.ok(nueva >= 0, 'falta la propiedad ' + CLAVE_NUEVA + ' en models/user.js')
	assert.equal(nueva, previa + 1, 'la entrada nueva va justo debajo de la previa')
})

test('CA22: el tilde nuevo trae exactamente las 3 descripciones del plan', () => {
	const propiedad = propiedades().find(p => p.key === CLAVE_NUEVA)

	assert.ok(propiedad, 'falta la propiedad ' + CLAVE_NUEVA + ' en models/user.js')
	assert.deepEqual(propiedad.descriptions, DESCRIPCIONES_NUEVAS)
})

test('CA22: la clave nueva aparece una sola vez y distinta de la previa', () => {
	const props = propiedades()

	assert.equal(props.filter(p => p.key === CLAVE_NUEVA).length, 1, 'la clave nueva está exactamente una vez')
	assert.equal(props.filter(p => p.key === CLAVE_PREVIA).length, 1, 'la clave previa sigue estando exactamente una vez')
	assert.notEqual(CLAVE_NUEVA, CLAVE_PREVIA)
})

test('CA22: la entrada previa conserva clave, texto, forma y descripciones', () => {
	const previa = propiedades().find(p => p.key === CLAVE_PREVIA)

	assert.ok(previa, 'la opción previa sigue en models/user.js')
	assert.equal(previa.type, 'checkbox')
	assert.equal(previa.value, 0)
	assert.equal(previa.v_if_function, 'is_owner_v_if_function')
	assert.equal(previa.text, TEXTO_PREVIA)
	assert.deepEqual(previa.descriptions, DESCRIPCIONES_PREVIA)
})
