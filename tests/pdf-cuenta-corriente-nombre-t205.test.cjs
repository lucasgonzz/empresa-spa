// Ticket #205 (misión soporte-t205-m70, cliente Doblep Herrajes): opción por negocio «Incluir cliente y número de
// venta en el nombre del PDF de cuenta corriente». La regla vive en el servidor (empresa-api); la SPA sólo agrega el
// interruptor (tilde) en Configuración general. Apagada por defecto, la prende y apaga sólo el dueño.
//
// Cubre CA12 (PLAN.md §6 y §7): `src/models/user.js` tiene la propiedad
// `current_acount_sale_pdf_name_with_client_and_num` dentro del grupo «Modulo de VENTAS», con type 'checkbox',
// value 0, v_if_function 'is_owner_v_if_function', el texto exacto y al menos un renglón en `descriptions`.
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
const CLAVE = 'current_acount_sale_pdf_name_with_client_and_num'

/** Texto exacto del tilde (PLAN §6 CA12). */
const TEXTO = 'Incluir cliente y número de venta en el nombre del PDF de cuenta corriente'

// ---------------------------------------------------------------- CA12

test('CA12: models/user.js trae el checkbox current_acount_sale_pdf_name_with_client_and_num dentro del grupo "Modulo de VENTAS"', () => {
	// models/user.js es `export default { properties: [...] }` sin imports: se carga igual que el resto.
	const modelo = cargar_fuente('models/user.js').default
	const props = modelo.properties

	// La propiedad tiene que existir (hoy no existe: es el rojo esperado).
	const indice = props.findIndex(p => p.key === CLAVE)
	assert.ok(indice >= 0, 'falta la propiedad ' + CLAVE + ' en models/user.js')
	const propiedad = props[indice]

	// Tiene que estar entre el group_title «Modulo de VENTAS» y el siguiente group_title.
	const inicio = props.findIndex(p => p.group_title === 'Modulo de VENTAS')
	assert.ok(inicio >= 0 && inicio < indice, 'la propiedad debe estar después del group_title "Modulo de VENTAS"')
	const siguiente = props.findIndex((p, i) => i > inicio && p.group_title)
	assert.ok(siguiente < 0 || indice < siguiente, 'la propiedad debe estar dentro del grupo "Modulo de VENTAS", no en otro')

	// Forma del tilde: checkbox apagado, sólo para el dueño, con el texto exacto y al menos un renglón de ayuda.
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.value, 0)
	assert.equal(propiedad.v_if_function, 'is_owner_v_if_function')
	assert.equal(propiedad.text, TEXTO)
	assert.ok(Array.isArray(propiedad.descriptions) && propiedad.descriptions.length >= 1, 'lleva descriptions con al menos un renglón')
})
