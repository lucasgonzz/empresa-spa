// Tests de la ronda 6c de la misión edicion-columnas-tabla: identificadores sin importar en los archivos de la misión.
//
// Hallado en navegador sobre 6fda985b: Modal.vue usaba get_default_rows_for_model sin importarla y "Listo" con cambios
// no guardaba nada (ReferenceError en sync_config_rows_only). Los tests que extraen métodos con `new Function` inyectan
// a mano los helpers y por eso no ven un import faltante. Este test corre eslint (regla no-undef) sobre TODOS los
// .vue/.js que la misión cambia respecto de develop, sin navegador.
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const RAIZ = path.resolve(__dirname, '..')

/**
 * Archivos de src/ (.vue y .js) que la rama cambia respecto de develop y todavía existen.
 *
 * @returns {string[]} rutas relativas a la raíz
 */
function archivos_de_la_mision() {
	const salida = spawnSync('git', ['diff', '--name-only', '--diff-filter=d', 'develop...HEAD', '--', 'src'], { cwd: RAIZ, encoding: 'utf8' })
	assert.equal(salida.status, 0, 'git diff falló: ' + salida.stderr)
	return salida.stdout.split('\n').filter(function (ruta) { return /\.(vue|js)$/.test(ruta) })
}

test('ningún archivo de la misión usa un identificador sin importar o declarar (eslint no-undef)', function () {
	const archivos = archivos_de_la_mision()
	assert.ok(archivos.length > 0, 'la misión tiene que cambiar archivos de src respecto de develop')
	const eslint = path.join(RAIZ, 'node_modules', '.bin', 'eslint')
	const resultado = spawnSync(eslint, [
		'--no-eslintrc',
		'--parser', 'vue-eslint-parser',
		'--parser-options', "{ecmaVersion:2020,sourceType:'module',parser:'babel-eslint'}",
		'--env', 'browser,node,es6',
		'--rule', '{"no-undef":"error"}',
		'--format', 'unix',
		'--ext', '.js,.vue',
	].concat(archivos), { cwd: RAIZ, encoding: 'utf8', timeout: 240000 })
	assert.equal(resultado.status, 0, 'identificadores sin definir:\n' + resultado.stdout + resultado.stderr)
})
