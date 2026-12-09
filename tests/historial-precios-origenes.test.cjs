// Historial de precios del articulo: todo origen que la API graba (HistorialPreciosService::ejecutar con su origen
// literal) tiene nombre en la tabla `origen_historico` del modal; si no, la columna Origen muestra el slug crudo.
// El chequeo contra el codigo de la API solo corre si esta el worktree hermano de empresa-api; el resto siempre corre.
// Ejecutar con: node --test tests/historial-precios-origenes.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const fuente = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'listado', 'modals', 'price-changes', 'Index.vue'), 'utf8')
const tabla = fuente.split('origen_historico(origen) {')[1].split('return nombres[origen]')[0]
const nombrados = [...tabla.matchAll(/^\s*([a-z_]+):\s*'/gm)].map(m => m[1])

test('la tabla de origenes nombra el despacho de importacion', () => {
	assert.ok(nombrados.indexOf('importacion_despacho') !== -1)
	assert.ok(tabla.indexOf("importacion_despacho: 'Despacho de importación'") !== -1)
})

test('todo origen conocido del historial tiene nombre', () => {
	;['ficha', 'ficha_lista', 'ficha_moneda', 'recalculo', 'recalculo_lote', 'importacion', 'reversion_importacion', 'eliminar_lista',
		'mercado_libre', 'duplicar_receta', 'migracion_precio_final', 'activar_listas', 'desactivar_listas', 'formula', 'importacion_despacho'].forEach(origen => {
		assert.ok(nombrados.indexOf(origen) !== -1, 'Falta el nombre del origen ' + origen)
	})
})

test('todo origen literal de HistorialPreciosService::ejecutar en la API tiene nombre', t => {
	const app = path.join(__dirname, '..', '..', 'empresa-api-importaciones-despachos', 'app')
	if (!fs.existsSync(app)) {
		t.skip('no está el worktree de la API')
		return
	}
	const origenes = new Set()
	const recorrer = carpeta => {
		fs.readdirSync(carpeta, { withFileTypes: true }).forEach(item => {
			const ruta = path.join(carpeta, item.name)
			if (item.isDirectory()) {
				recorrer(ruta)
			} else if (item.name.endsWith('.php')) {
				const texto = fs.readFileSync(ruta, 'utf8')
				for (const m of texto.matchAll(/HistorialPreciosService::ejecutar\([^;]*?,\s*'([a-z_]+)'\s*,\s*(?:function|\$)/g)) {
					origenes.add(m[1])
				}
			}
		})
	}
	recorrer(app)
	const sin_nombre = [...origenes].filter(o => nombrados.indexOf(o) === -1)
	assert.deepEqual(sin_nombre, [], 'Origenes sin nombre en la tabla: ' + sin_nombre.join(', '))
})
