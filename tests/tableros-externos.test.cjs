// Pantalla "Tableros externos" (extensión `api_datos`, misión api-datos-tableros, f2):
//   - la lógica pura de `src/utils/tableros_externos.js` (URLs, fórmula de Google Sheets, consulta de Power BI,
//     validación del formulario, qué datasets se ofrecen y el texto de los alcances);
//   - la estructura de la pantalla: ruta, ítem de menú solo para el dueño con la extensión, componentes en carpeta
//     con `Index.vue` orquestador, indicador global de carga, y las reglas del repo (sin async/await, sin map,
//     SASS con tabs);
//   - la SEGURIDAD de la clave: la clave en claro nunca va a Vuex ni a localStorage/sessionStorage, y la guía de
//     Power BI no trae una clave real sino el marcador `<TU_CLAVE>`.
//
// Contrato con empresa-api: tests/Feature/ApiDatos/ (ApiDatosTestCase.php documenta las respuestas).
//
// CONTRATO DE NOMBRES QUE FIJA ESTE TEST (el plan nombra las tres primeras; las otras tres se definen acá):
//   url_csv(base, dataset)                  -> '<base>/<dataset>?formato=csv'
//   formula_importdata(base, dataset, clave)-> '=IMPORTDATA("<base>/<dataset>?formato=csv&clave=<clave>")'
//   consulta_power_bi(base, dataset)        -> consulta M lista para pegar, con el marcador <TU_CLAVE>
//   validar_formulario({nombre, alcances})  -> arreglo de textos de error ([] si está bien)
//   alcances_ofrecidos(catalogo)            -> los items del catálogo con `disponible` verdadero, en su orden
//   texto_de_alcances(alcances, catalogo)   -> nombres de los datasets separados por coma (el slug si no está)
//
// Ejecutar con: node --test tests/tableros-externos.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
const BASE = 'https://api.comercio.test/api/datos/v1'

function util() {
	return cargar('utils/tableros_externos.js')
}

/** Lee un archivo de src/ como texto (falla con un mensaje claro si no existe). */
function leer(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'Falta src/' + ruta)
	return fs.readFileSync(archivo, 'utf8')
}

/** Solo el <script> de un componente (para no confundir una palabra del texto visible con código). */
function script_de(ruta) {
	const fuente = leer(ruta)
	const encontrado = fuente.match(/<script[^>]*>([\s\S]*?)<\/script>/)
	return encontrado ? encontrado[1] : ''
}

/** Quita comentarios de línea y de bloque (una frase de documentación no es código). */
function sin_comentarios(codigo) {
	return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

const COMPONENTES = [
	'components/tableros-externos/Index.vue',
	'components/tableros-externos/ListaDeClaves.vue',
	'components/tableros-externos/NuevaClave.vue',
	'components/tableros-externos/ClaveCreada.vue',
	'components/tableros-externos/GuiaDeConexion.vue',
]

const CATALOGO = [
	{ slug: 'ventas', nombre: 'Ventas', disponible: true },
	{ slug: 'stock', nombre: 'Stock', disponible: true },
	{ slug: 'lotes', nombre: 'Lotes y vencimientos', disponible: false },
	{ slug: 'asientos', nombre: 'Asientos contables', disponible: false },
	{ slug: 'produccion', nombre: 'Producción', disponible: true },
]

// ---------------------------------------------------------------------------------------------------------
// Lógica pura (CA17)
// ---------------------------------------------------------------------------------------------------------

test('url_csv: la URL del dataset en CSV, sin clave', () => {
	const u = util()
	assert.equal(u.url_csv(BASE, 'ventas'), BASE + '/ventas?formato=csv')
	assert.equal(u.url_csv(BASE, 'compras_renglones'), BASE + '/compras_renglones?formato=csv')
})

test('url_csv: una barra final en la base no duplica la barra', () => {
	assert.equal(util().url_csv(BASE + '/', 'stock'), BASE + '/stock?formato=csv')
})

test('formula_importdata: la fórmula de Google Sheets lleva la clave en la URL', () => {
	assert.equal(
		util().formula_importdata(BASE, 'stock', 'ccd_x'),
		'=IMPORTDATA("' + BASE + '/stock?formato=csv&clave=ccd_x")'
	)
})

test('consulta_power_bi: consulta M que pagina con List.Generate y manda la clave por encabezado', () => {
	const consulta = util().consulta_power_bi(BASE, 'ventas')
	assert.equal(typeof consulta, 'string')
	assert.ok(consulta.includes('List.Generate'), 'tiene que paginar con List.Generate')
	assert.ok(consulta.includes('RelativePath="ventas"'), 'RelativePath="ventas" (forma que el servicio de Power BI puede actualizar)')
	assert.ok(consulta.includes('Web.Contents'), 'usa Web.Contents')
	assert.ok(consulta.includes(BASE), 'lleva la URL base')
	assert.ok(consulta.includes('Authorization'), 'manda la clave en el encabezado Authorization')
	assert.ok(consulta.includes('Bearer <TU_CLAVE>'), 'Bearer con el marcador')
	assert.ok(consulta.includes('despues_de'), 'sigue el cursor despues_de')
	assert.ok(consulta.includes('siguiente'), 'lee el campo siguiente de la respuesta')
})

test('consulta_power_bi: nunca trae una clave real ni la clave en la URL', () => {
	const consulta = util().consulta_power_bi(BASE, 'ventas')
	assert.ok(consulta.includes('<TU_CLAVE>'), 'usa el marcador <TU_CLAVE>')
	assert.ok(!/ccd_[A-Za-z0-9]/.test(consulta), 'no hay ninguna clave real (ccd_...)')
	assert.ok(!/clave=/.test(consulta), 'la clave no va en la URL')
})

test('consulta_power_bi: cada dataset arma su propio RelativePath', () => {
	assert.ok(util().consulta_power_bi(BASE, 'compras_renglones').includes('RelativePath="compras_renglones"'))
})

test('validar_formulario: nombre vacío o solo espacios da error con texto', () => {
	const u = util()
	for (const nombre of ['', '   ', null, undefined]) {
		const errores = u.validar_formulario({ nombre, alcances: ['ventas'] })
		assert.ok(Array.isArray(errores))
		assert.ok(errores.length >= 1, 'error por nombre ' + JSON.stringify(nombre))
		assert.ok(errores.every(e => typeof e === 'string' && e.length > 0), 'cada error es un texto')
		assert.ok(errores.some(e => /nombre/i.test(e)), 'el error habla del nombre')
	}
})

test('validar_formulario: sin alcances da error con texto', () => {
	const u = util()
	for (const alcances of [[], null, undefined]) {
		const errores = u.validar_formulario({ nombre: 'Power BI', alcances })
		assert.ok(errores.length >= 1)
		assert.ok(errores.every(e => typeof e === 'string' && e.length > 0))
		assert.ok(errores.some(e => /datos|alcance|conjunto/i.test(e)), 'el error habla de elegir datos')
	}
})

test('validar_formulario: nombre de más de 60 caracteres da error (el tope de la API)', () => {
	const u = util()
	const errores = u.validar_formulario({ nombre: 'n'.repeat(61), alcances: ['ventas'] })
	assert.ok(errores.length >= 1)
	assert.ok(errores.some(e => /60/.test(e)), 'el error dice cuál es el tope')
	assert.deepEqual(u.validar_formulario({ nombre: 'n'.repeat(60), alcances: ['ventas'] }), [])
})

test('validar_formulario: un formulario completo no tiene errores y los dos errores juntos se informan juntos', () => {
	const u = util()
	assert.deepEqual(u.validar_formulario({ nombre: 'Power BI', alcances: ['ventas', 'stock'] }), [])
	assert.ok(u.validar_formulario({ nombre: '', alcances: [] }).length >= 2, 'nombre y alcances: dos errores')
})

test('alcances_ofrecidos: solo los datasets disponibles del catálogo, en su orden', () => {
	const ofrecidos = util().alcances_ofrecidos(CATALOGO)
	assert.deepEqual(ofrecidos.map(d => d.slug), ['ventas', 'stock', 'produccion'])
	assert.deepEqual(util().alcances_ofrecidos([]), [])
	assert.deepEqual(util().alcances_ofrecidos(null), [])
})

test('texto_de_alcances: nombres legibles, el slug si no está en el catálogo', () => {
	const u = util()
	assert.equal(u.texto_de_alcances(['ventas', 'stock'], CATALOGO), 'Ventas, Stock')
	assert.equal(u.texto_de_alcances(['ventas', 'viejo'], CATALOGO), 'Ventas, viejo')
	assert.equal(typeof u.texto_de_alcances([], CATALOGO), 'string')
})

// ---------------------------------------------------------------------------------------------------------
// Estructura de la pantalla (CA18, lo que se puede verificar sin navegador)
// ---------------------------------------------------------------------------------------------------------

test('menú: el ítem "Tableros externos" es de la extensión api_datos y solo del dueño o administrador', () => {
	const rutas = leer('router/routes.js')
	const posicion = rutas.indexOf("path: '/tableros-externos'")
	assert.ok(posicion >= 0, 'falta el ítem de menú /tableros-externos en routes.js')
	const inicio = rutas.lastIndexOf('{', posicion)
	const bloque = rutas.slice(inicio, rutas.indexOf('}', posicion) + 1)
	assert.ok(/text:\s*'Tableros externos'/.test(bloque), 'texto del menú')
	assert.ok(/if_has_extencion:\s*'api_datos'/.test(bloque), 'sin la extensión no aparece')
	assert.ok(/check_is_owner:\s*true/.test(bloque), 'un empleado sin admin_access no lo ve')
	assert.ok(/icon:\s*'bar-chart-line'/.test(bloque), 'ícono')
	assert.ok(/component:\s*'@\/views\/TablerosExternos'/.test(bloque), 'vista')
	assert.ok(/name:\s*'tableros_externos'/.test(bloque), 'nombre de la ruta')
})

test('router: /tableros-externos carga la vista con import perezoso', () => {
	const indice = leer('router/index.js')
	const posicion = indice.indexOf("path: '/tableros-externos'")
	assert.ok(posicion >= 0, 'falta la ruta /tableros-externos en router/index.js')
	const bloque = indice.slice(posicion, indice.indexOf('}', posicion) + 1)
	assert.ok(/name:\s*'tableros_externos'/.test(bloque))
	assert.ok(/import\('@\/views\/TablerosExternos'\)/.test(bloque))
})

test('estructura: la vista y los cinco componentes existen, con Index.vue orquestador', () => {
	leer('views/TablerosExternos.vue')
	for (const componente of COMPONENTES) {
		leer(componente)
	}
	const indice = leer('components/tableros-externos/Index.vue')
	for (const subcomponente of ['ListaDeClaves', 'NuevaClave', 'ClaveCreada', 'GuiaDeConexion']) {
		assert.ok(indice.includes(subcomponente), 'Index.vue registra ' + subcomponente)
	}
	assert.ok(leer('views/TablerosExternos.vue').includes('tableros-externos/Index'), 'la vista monta el orquestador')
})

test('estilo del repo: sin async/await ni map() en el código nuevo', () => {
	for (const ruta of COMPONENTES.concat(['views/TablerosExternos.vue'])) {
		const codigo = sin_comentarios(script_de(ruta))
		assert.ok(!/\basync\b|\bawait\b/.test(codigo), ruta + ' usa async/await (usar .then/.catch)')
		assert.ok(!/\.map\(/.test(codigo), ruta + ' usa map() (preferir forEach/filter)')
	}
	const codigo_util = sin_comentarios(leer('utils/tableros_externos.js'))
	assert.ok(!/\basync\b|\bawait\b/.test(codigo_util), 'utils/tableros_externos.js usa async/await')
	assert.ok(!/\.map\(/.test(codigo_util), 'utils/tableros_externos.js usa map()')
})

test('estilo del repo: SASS/SCSS solo con tabs', () => {
	for (const ruta of COMPONENTES.concat(['views/TablerosExternos.vue'])) {
		const fuente = leer(ruta)
		const estilos = fuente.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []
		for (const estilo of estilos) {
			const lineas = estilo.split('\n').slice(1, -1)
			const con_espacios = lineas.filter(l => /^ +\S/.test(l))
			assert.deepEqual(con_espacios, [], ruta + ' indenta el estilo con espacios (solo tabs)')
		}
	}
})

test('carga: las peticiones usan el indicador global de carga y lo apagan en then y catch', () => {
	const codigo = COMPONENTES.concat(['views/TablerosExternos.vue']).map(ruta => script_de(ruta)).join('\n')
	assert.ok(codigo.includes("'auth/setMessage'"), 'descripción de lo que hace')
	assert.ok(/commit\('auth\/setLoading', true\)/.test(codigo), 'enciende el indicador')
	const apagados = codigo.match(/commit\('auth\/setLoading', false\)/g) || []
	assert.ok(apagados.length >= 2, 'lo apaga al menos en el then y en el catch (' + apagados.length + ')')
})

test('API: usa los endpoints de claves y de catálogo, y revoca con DELETE', () => {
	const codigo = COMPONENTES.concat(['views/TablerosExternos.vue']).map(ruta => script_de(ruta)).join('\n')
	assert.ok(codigo.includes('data-api-keys'), 'lista, crea y revoca por api/data-api-keys')
	assert.ok(codigo.includes('data-api-keys/datasets'), 'el catálogo viene de la API (también la URL base)')
	assert.ok(/\.delete\(|method:\s*'delete'/i.test(codigo), 'revocar es un DELETE')
})

test('textos: la clave se ve una sola vez, hay Copiar, Revocar con confirmación y la guía de las tres herramientas', () => {
	const creada = leer('components/tableros-externos/ClaveCreada.vue')
	assert.ok(/guardala ahora/i.test(creada), 'aviso de que la clave no se vuelve a ver')
	assert.ok(creada.includes('Copiar'), 'botón Copiar')

	const lista = leer('components/tableros-externos/ListaDeClaves.vue')
	assert.ok(lista.includes('Revocar'), 'botón Revocar')
	assert.ok(lista.includes('Revocada'), 'la fila queda "Revocada"')
	assert.ok(/confirm|swal|Seguro|seguro/.test(script_de('components/tableros-externos/ListaDeClaves.vue')), 'Revocar pide confirmación')

	const guia = leer('components/tableros-externos/GuiaDeConexion.vue')
	for (const herramienta of ['Power BI', 'Excel', 'Looker Studio']) {
		assert.ok(guia.includes(herramienta), 'la guía explica ' + herramienta)
	}
	const codigo_de_la_guia = script_de('components/tableros-externos/GuiaDeConexion.vue')
	for (const funcion of ['consulta_power_bi', 'formula_importdata', 'url_csv']) {
		assert.ok(codigo_de_la_guia.includes(funcion), 'la guía usa ' + funcion + ' de la lógica pura')
	}
	assert.ok(/clave escrita en la hoja|queda escrita en la hoja|sólo para esto|solo para esto/i.test(guia), 'advertencia de Looker Studio: la clave queda en la hoja')
})

// ---------------------------------------------------------------------------------------------------------
// Seguridad de la clave en claro
// ---------------------------------------------------------------------------------------------------------

test('seguridad: la clave en claro no va a localStorage, sessionStorage ni a Vuex', () => {
	for (const ruta of COMPONENTES.concat(['views/TablerosExternos.vue', 'utils/tableros_externos.js'])) {
		const codigo = sin_comentarios(ruta.endsWith('.vue') ? script_de(ruta) : leer(ruta))
		assert.ok(!/localStorage|sessionStorage|indexedDB/.test(codigo), ruta + ' guarda algo en el navegador')
		assert.ok(!/\$store\.(commit|dispatch)\(\s*['"][^'"]*(clave|data[-_]api|tableros)/i.test(codigo), ruta + ' manda la clave a Vuex')
	}
	// Ningún módulo de Vuex conoce la clave ni las rutas de claves de datos.
	const carpeta_store = path.join(raiz, 'src', 'store')
	const archivos = fs.readdirSync(carpeta_store).filter(f => f.endsWith('.js'))
	for (const archivo of archivos) {
		const codigo = fs.readFileSync(path.join(carpeta_store, archivo), 'utf8')
		assert.ok(!/data-api-keys|tableros_externos|tableros-externos/.test(codigo), 'store/' + archivo + ' no tiene que guardar nada de las claves de datos')
	}
})

test('seguridad: ClaveCreada borra la clave al cerrarse y no la imprime en la consola', () => {
	const codigo = sin_comentarios(script_de('components/tableros-externos/ClaveCreada.vue'))
	assert.ok(!/console\.(log|info|debug)/.test(codigo), 'no loguea la clave')
	assert.ok(/clave/.test(codigo), 'maneja la clave')
	assert.ok(/(clave\s*=\s*(null|''|""))|\$emit\(\s*['"](cerrar|close|closed|cerrada)/.test(codigo), 'al cerrar la limpia o avisa al orquestador para que la borre')
})
