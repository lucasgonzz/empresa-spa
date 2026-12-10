// Tests de la ronda 6c de la misión edicion-columnas-tabla: identificadores sin importar en los archivos de la misión.
//
// Hallado en navegador sobre 6fda985b: Modal.vue usaba get_default_rows_for_model sin importarla y "Listo" con cambios
// no guardaba nada (ReferenceError en sync_config_rows_only). Los tests que extraen métodos con `new Function` inyectan
// a mano los helpers y por eso no ven un import faltante. Este test corre eslint (regla no-undef) sobre los .vue/.js de
// src que cambia la misión, sin navegador. La lista es FIJA y no depende de git (ni de la rama develop): así sigue
// verde en develop después del merge y en clones sin rama local develop.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const RAIZ = path.resolve(__dirname, '..')

// Archivos de src que cambia esta misión (git diff --name-only --diff-filter=d develop...HEAD -- src, .vue y .js).
const ARCHIVOS_DE_LA_MISION = [
	'src/common-vue/components/display/Index.vue',
	'src/common-vue/components/display/TableComponent.vue',
	'src/common-vue/components/display/column-editor/AvailableColumnsList.vue',
	'src/common-vue/components/display/column-editor/DragLayer.vue',
	'src/common-vue/components/display/column-editor/HeaderEditControls.vue',
	'src/common-vue/components/display/column-editor/Index.vue',
	'src/common-vue/components/display/table/Index.vue',
	'src/common-vue/components/display/table/Tr.vue',
	'src/common-vue/components/search/Modal.vue',
	'src/common-vue/components/view/List.vue',
	'src/common-vue/components/view/header/props-to-show/Index.vue',
	'src/common-vue/components/view/header/props-to-show/Modal.vue',
	'src/common-vue/config/column_preference_defaults.js',
	'src/common-vue/helpers/column_drag_controller.js',
	'src/common-vue/helpers/column_editing.js',
	'src/common-vue/helpers/column_editing_session.js',
	'src/common-vue/helpers/column_preferences_helper.js',
	'src/common-vue/helpers/edge_auto_scroll.js',
	'src/common-vue/helpers/row_hover_expand.js',
	'src/common-vue/helpers/table_left_options.js',
	'src/common-vue/mixins/column_editing_table.js',
	'src/components/cheques/list/Index.vue',
]

test('ningún archivo de la misión usa un identificador sin importar o declarar (eslint no-undef)', function () {
	ARCHIVOS_DE_LA_MISION.forEach(function (ruta) {
		assert.ok(fs.existsSync(path.join(RAIZ, ruta)), 'el archivo de la misión ya no existe, actualizá la lista: ' + ruta)
	})
	const eslint = path.join(RAIZ, 'node_modules', '.bin', 'eslint')
	assert.ok(fs.existsSync(eslint), 'falta eslint en node_modules (npm install): sin él no se puede chequear no-undef')
	const resultado = spawnSync(eslint, [
		'--no-eslintrc',
		'--parser', 'vue-eslint-parser',
		'--parser-options', "{ecmaVersion:2020,sourceType:'module',parser:'babel-eslint'}",
		'--env', 'browser,node,es6',
		'--rule', '{"no-undef":"error"}',
		'--format', 'unix',
		'--ext', '.js,.vue',
	].concat(ARCHIVOS_DE_LA_MISION), { cwd: RAIZ, encoding: 'utf8', timeout: 240000 })
	assert.equal(resultado.status, 0, 'identificadores sin definir:\n' + resultado.stdout + resultado.stderr)
})
