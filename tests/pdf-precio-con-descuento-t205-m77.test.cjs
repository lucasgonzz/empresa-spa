// Ticket #205 (misión soporte-t205-m77): opción por negocio «Mostrar en la columna Precio de los PDF el precio
// unitario con el descuento del renglón». La regla vive en el servidor (empresa-api); la SPA sólo agrega el
// interruptor (tilde) en Configuración general. Apagada por defecto, la prende y apaga sólo el dueño.
//
// Cubre CA17 (PLAN.md §6 y §7): `src/models/user.js` tiene la propiedad `pdf_unit_price_with_line_discount`
// dentro del grupo «Modulo de VENTAS», inmediatamente después de `mostrar_vendedor_en_venta_pdf` y antes de
// `current_acount_sale_pdf_name_with_client_and_num`, con type 'checkbox', value 0, v_if_function
// 'is_owner_v_if_function', el texto y las 3 descripciones exactas de §2.4; las entradas vecinas no cambian.
//
// Corre con node puro (sin node_modules, sin babel): `cargar_fuente` lee el .js de src/ como texto, le convierte
// los `export` a asignaciones sobre `exports` y lo ejecuta con vm. Hoy la propiedad no existe: el test nace en rojo.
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
const CLAVE = 'pdf_unit_price_with_line_discount'

/** Clave de la entrada vecina anterior (la nueva va inmediatamente después). */
const CLAVE_ANTERIOR = 'mostrar_vendedor_en_venta_pdf'

/** Clave de la entrada vecina siguiente (la nueva va inmediatamente antes). */
const CLAVE_SIGUIENTE = 'current_acount_sale_pdf_name_with_client_and_num'

/** Texto exacto del tilde (PLAN §2.4 punto 10). */
const TEXTO = 'Mostrar en la columna Precio de los PDF el precio unitario con el descuento del renglón'

/** Las 3 descripciones exactas, en orden (PLAN §2.4 punto 10). */
const DESCRIPCIONES = [
	'En ventas, presupuestos y facturas, la columna «Precio» muestra el precio de cada renglón ya rebajado con su descuento: $611 con 8 % sale $562,12. El subtotal y el total no cambian.',
	'Los descuentos y recargos de toda la venta siguen apareciendo aparte, al pie. En las facturas, las columnas de precio sin IVA y con IVA siguen el cálculo fiscal de siempre.',
	'Apagada, la columna «Precio» muestra el precio del renglón antes del descuento, como siempre.',
]

/**
 * Carga las propiedades de models/user.js (es `export default { properties: [...] }` sin imports).
 *
 * @returns {Array<object>} Lista de propiedades del modelo de usuario.
 */
function cargar_propiedades() {
	return cargar_fuente('models/user.js').default.properties
}

// ---------------------------------------------------------------- CA17

test('CA17: models/user.js trae el checkbox pdf_unit_price_with_line_discount dentro del grupo "Modulo de VENTAS"', () => {
	const props = cargar_propiedades()

	// La propiedad tiene que existir (hoy no existe: es el rojo esperado).
	const indice = props.findIndex(p => p.key === CLAVE)
	assert.ok(indice >= 0, 'falta la propiedad ' + CLAVE + ' en models/user.js')
	const propiedad = props[indice]

	// Tiene que estar entre el group_title «Modulo de VENTAS» y el siguiente group_title.
	const inicio = props.findIndex(p => p.group_title === 'Modulo de VENTAS')
	assert.ok(inicio >= 0 && inicio < indice, 'la propiedad debe estar después del group_title "Modulo de VENTAS"')
	const siguiente = props.findIndex((p, i) => i > inicio && p.group_title)
	assert.ok(siguiente < 0 || indice < siguiente, 'la propiedad debe estar dentro del grupo "Modulo de VENTAS", no en otro')

	// Forma del tilde: checkbox apagado, sólo para el dueño, con el texto y las 3 descripciones exactas.
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.value, 0)
	assert.equal(propiedad.v_if_function, 'is_owner_v_if_function')
	assert.equal(propiedad.text, TEXTO)
	assert.deepEqual(propiedad.descriptions, DESCRIPCIONES)
})

test('CA17: la entrada va inmediatamente después de mostrar_vendedor_en_venta_pdf y antes de current_acount_sale_pdf_name_with_client_and_num', () => {
	const props = cargar_propiedades()

	// Posiciones de las tres entradas: la nueva tiene que existir y quedar pegada entre las dos vecinas.
	const indice_anterior = props.findIndex(p => p.key === CLAVE_ANTERIOR)
	const indice_nueva = props.findIndex(p => p.key === CLAVE)
	const indice_siguiente = props.findIndex(p => p.key === CLAVE_SIGUIENTE)
	assert.ok(indice_anterior >= 0, 'falta la entrada vecina ' + CLAVE_ANTERIOR)
	assert.ok(indice_siguiente >= 0, 'falta la entrada vecina ' + CLAVE_SIGUIENTE)
	assert.ok(indice_nueva >= 0, 'falta la propiedad ' + CLAVE + ' en models/user.js')
	assert.equal(indice_nueva, indice_anterior + 1, CLAVE + ' debe ir inmediatamente después de ' + CLAVE_ANTERIOR)
	assert.equal(indice_siguiente, indice_nueva + 1, CLAVE + ' debe ir inmediatamente antes de ' + CLAVE_SIGUIENTE)
})

test('CA17: las entradas vecinas no cambian', () => {
	const props = cargar_propiedades()

	// Antes de la misión la entrada anterior es sólo texto + key + type (sin value ni v_if_function).
	const anterior = props.find(p => p.key === CLAVE_ANTERIOR)
	assert.ok(anterior, 'falta la entrada vecina ' + CLAVE_ANTERIOR)
	assert.deepEqual(anterior, {
		text: 'Mostrar el nombre del empleado que realizo la venta en los PDF de las ventas',
		key: CLAVE_ANTERIOR,
		type: 'checkbox',
	})

	// La entrada siguiente (m70) conserva su forma: checkbox, value 0, sólo dueño y sus 3 descripciones.
	const siguiente = props.find(p => p.key === CLAVE_SIGUIENTE)
	assert.ok(siguiente, 'falta la entrada vecina ' + CLAVE_SIGUIENTE)
	assert.deepEqual(siguiente, {
		text: 'Incluir cliente y número de venta en el nombre del PDF de cuenta corriente',
		key: CLAVE_SIGUIENTE,
		type: 'checkbox',
		value: 0,
		v_if_function: 'is_owner_v_if_function',
		descriptions: [
			'Al abrir el PDF de una venta a cuenta corriente, el archivo se sugiere como «Nombre del cliente - Venta 223.pdf», listo para guardarlo o reenviarlo sin renombrarlo.',
			'No cambia el contenido del PDF ni el nombre de las facturas, las ventas de contado, los presupuestos o los recibos.',
			'Apagada, el PDF sale con el nombre de siempre.',
		],
	})
})
