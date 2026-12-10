// Misión meta-conexion-clientes — lado SPA de "Conectar Facebook e Instagram" (empresa-spa).
//
// Fija contra PLAN.md §6 (CA18 y CA19), §9 (interfaz) y §12 contrato C1. La API se simula con un `$api`
// falso: ningún test sale a la red ni abre una pestaña real.
//
// Contrato C1 (SPA -> empresa-api), textual del plan:
//   GET  integraciones/meta              -> {conexion:{disponible, estado, mensaje, ..., permisos_faltantes}}
//   GET  integraciones/meta/connect      -> {url}   | 409 {error:'no_disponible'|'sin_credencial_admin', message}
//   GET  integraciones/meta/activos      -> {paginas:[...], cuentas_publicitarias:[...]}
//   PUT  integraciones/meta/seleccion    {pagina_id, cuenta_publicitaria_id} -> {conexion}
//   POST integraciones/meta/disconnect   -> {conexion:{estado:'sin_conectar'}}
//
// Contrato que estos tests le piden a la implementación (src/mixins/meta_conexion.js, patrón de
// mercado_libre_conexion.js):
//   data      meta_conexion (null hasta la 1ª consulta), meta_paginas [], meta_cuentas_publicitarias [],
//             meta_pagina_id (null), meta_cuenta_publicitaria_id (null), meta_esperando_vuelta (false)
//   métodos   cargar_conexion_meta(), conectar_meta(), cargar_activos_meta(), guardar_seleccion_meta(),
//             desconectar_meta(), al_volver_a_la_pestana_meta()
//   mounted   escucha `focus` de window; beforeDestroy lo desescucha.
//   modelo    src/models/integracion_meta.js (pseudo-modelo sin tabla, como integracion_tienda_online).
//   ABM       solapa «Facebook e Instagram» en la view `integraciones`, sólo con `agentes_ia`.
//   UI        components/abm/integraciones/meta/{Index,Conexion,Seleccion}.vue
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz_src = path.join(__dirname, '..', 'src')
const flush = () => new Promise(resolve => setImmediate(resolve))

/** Lee un archivo de src/ (falla con ENOENT mientras no exista: es el rojo esperado). */
function source(relative) {
	return fs.readFileSync(path.join(raiz_src, relative), 'utf8')
}

/** Mixin real, con los imports de afuera reemplazados por dobles vacíos. */
function cargar_mixin() {
	return cargar('mixins/meta_conexion.js', {
		'@/mixins/integration_connector': { default: {} },
		'moment': { default: () => ({ format: () => '', diff: () => 0 }) },
	}).default
}

/**
 * Arma un "componente" mínimo con el mixin: data, métodos enlazados, $api/$store/$toast falsos.
 * `log` registra en orden todo lo que pasa (para comprobar que la pestaña se abre ANTES del pedido).
 */
function crear_contexto(respuestas, log) {
	const mixin = cargar_mixin()
	const ctx = Object.assign({}, mixin.data.call({}))
	Object.keys(mixin.methods).forEach(nombre => {
		ctx[nombre] = mixin.methods[nombre].bind(ctx)
	})
	const pedido = (metodo, ruta, a, b) => {
		const config = metodo === 'get' ? a : b
		log.push(['api', metodo, ruta, metodo === 'get' ? undefined : a, config])
		const respuesta = respuestas[metodo + ' ' + ruta]
		if (respuesta === undefined) {
			return Promise.reject(new Error('Pedido no previsto en el test: ' + metodo + ' ' + ruta))
		}
		return respuesta.error ? Promise.reject(respuesta.error) : Promise.resolve({ data: respuesta.data })
	}
	ctx.$api = {
		get: (ruta, config) => pedido('get', ruta, config),
		put: (ruta, cuerpo, config) => pedido('put', ruta, cuerpo, config),
		post: (ruta, cuerpo, config) => pedido('post', ruta, cuerpo, config),
	}
	ctx.$store = { commit: (nombre, valor) => log.push(['commit', nombre, valor]) }
	ctx.$toast = {
		error: texto => log.push(['toast', 'error', texto]),
		info: texto => log.push(['toast', 'info', texto]),
		success: texto => log.push(['toast', 'success', texto]),
	}
	return { ctx, mixin }
}

/** Instala window/confirm falsos; devuelve la ventana "nueva" y los oyentes de focus registrados. */
function instalar_globales(log) {
	const oyentes = []
	const ventana_nueva = {
		opener: 'sin-tocar',
		closed: false,
		location: { href: '' },
		close() { this.closed = true; log.push(['ventana', 'close']) },
	}
	const previo = { window: global.window, confirm: global.confirm }
	global.window = {
		open: (url, destino) => { log.push(['window.open', url, destino]); return ventana_nueva },
		addEventListener: (tipo, fn) => oyentes.push([tipo, fn]),
		removeEventListener: () => {},
		location: { href: '' },
	}
	global.confirm = () => true
	return {
		ventana_nueva,
		oyentes,
		restaurar() { global.window = previo.window; global.confirm = previo.confirm },
	}
}

const conexion_ok = { conexion: { disponible: true, estado: 'sin_conectar', permisos_faltantes: [] } }

/** Comprueba que el indicador global de carga se prendió y se apagó (con el mensaje vaciado al final). */
function assert_indicador_balanceado(log, contexto) {
	const commits = log.filter(e => e[0] === 'commit')
	const prendidas = commits.filter(e => e[1] === 'auth/setLoading' && e[2] === true).length
	const apagadas = commits.filter(e => e[1] === 'auth/setLoading' && e[2] === false).length
	assert.ok(prendidas >= 1, contexto + ': no prendió auth/setLoading')
	assert.equal(apagadas, prendidas, contexto + ': auth/setLoading no se apagó tantas veces como se prendió')
	const ultimo_mensaje = commits.filter(e => e[1] === 'auth/setMessage').pop()
	assert.ok(ultimo_mensaje && ultimo_mensaje[2] === '', contexto + ': auth/setMessage no quedó vacío')
	assert.equal(commits.filter(e => e[1] === 'auth/setMessage' && e[2] !== '').length >= 1, true, contexto + ': no puso mensaje de carga')
}

// ---------------------------------------------------------------------------------------------------------
// CA19 — lógica del mixin
// ---------------------------------------------------------------------------------------------------------

test('conectar abre la pestaña ANTES del pedido y le asigna la url', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const url = 'https://admin.comerciocity.com/api/meta/conectar?state=abc_host'
		const { ctx } = crear_contexto({ 'get integraciones/meta/connect': { data: { url } } }, log)
		ctx.conectar_meta()
		await flush()
		const indice_open = log.findIndex(e => e[0] === 'window.open')
		const indice_api = log.findIndex(e => e[0] === 'api' && e[2] === 'integraciones/meta/connect')
		assert.ok(indice_open >= 0, 'No abrió la pestaña con window.open.')
		assert.ok(indice_api >= 0, 'No pidió GET integraciones/meta/connect.')
		assert.ok(indice_open < indice_api, 'La pestaña tiene que abrirse antes del pedido (si no el navegador la bloquea).')
		assert.equal(g.ventana_nueva.location.href, url)
		assert.equal(g.ventana_nueva.opener, null)
		assert.equal(ctx.meta_esperando_vuelta, true)
		assert_indicador_balanceado(log, 'conectar')
	} finally {
		g.restaurar()
	}
})

for (const codigo of ['no_disponible', 'sin_credencial_admin']) {
	test('conectar con 409 ' + codigo + ' cierra la pestaña y muestra el mensaje del backend', async () => {
		const log = []
		const g = instalar_globales(log)
		try {
			const mensaje = 'Mensaje del backend para el dueño (' + codigo + ')'
			const error = { response: { status: 409, data: { error: codigo, message: mensaje } } }
			const { ctx } = crear_contexto({ 'get integraciones/meta/connect': { error } }, log)
			ctx.conectar_meta()
			await flush()
			assert.equal(g.ventana_nueva.closed, true, 'No cerró la pestaña en blanco.')
			assert.ok(log.some(e => e[0] === 'toast' && e[1] === 'error' && e[2] === mensaje), 'No mostró el message del backend.')
			assert.equal(ctx.meta_esperando_vuelta, false)
			assert_indicador_balanceado(log, 'conectar con error')
		} finally {
			g.restaurar()
		}
	})
}

test('los pedidos van con skip_global_error_event y skip_global_validation_toast', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const { ctx } = crear_contexto({
			'get integraciones/meta': { data: conexion_ok },
			'get integraciones/meta/activos': { data: { paginas: [], cuentas_publicitarias: [] } },
		}, log)
		await ctx.cargar_conexion_meta()
		await ctx.cargar_activos_meta()
		const pedidos = log.filter(e => e[0] === 'api')
		assert.equal(pedidos.length, 2)
		pedidos.forEach(p => {
			assert.ok(p[4] && p[4].skip_global_error_event === true && p[4].skip_global_validation_toast === true, 'Falta skip_global_* en ' + p[2])
		})
	} finally {
		g.restaurar()
	}
})

test('cargar_conexion_meta pide GET integraciones/meta, guarda la conexión y enciende/apaga el indicador', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const { ctx } = crear_contexto({ 'get integraciones/meta': { data: conexion_ok } }, log)
		await ctx.cargar_conexion_meta()
		assert.deepEqual(ctx.meta_conexion, conexion_ok.conexion)
		assert_indicador_balanceado(log, 'cargar')
	} finally {
		g.restaurar()
	}
})

test('cargar_conexion_meta apaga el indicador también cuando el pedido falla (catch)', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const error = { response: { status: 500, data: {} } }
		const { ctx } = crear_contexto({ 'get integraciones/meta': { error } }, log)
		await ctx.cargar_conexion_meta()
		assert_indicador_balanceado(log, 'cargar con error')
	} finally {
		g.restaurar()
	}
})

test('cargar_activos_meta pide GET integraciones/meta/activos y deja páginas y cuentas', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const datos = {
			paginas: [{ id: '1', nombre: 'Mi Página', seguidores: 10, instagram: { id: '9', usuario: 'mi_ig' } }, { id: '2', nombre: 'Otra', seguidores: 0, instagram: null }],
			cuentas_publicitarias: [{ id: 'act_5', nombre: 'Cuenta', moneda: 'ARS', estado: 'ACTIVE' }],
		}
		const { ctx } = crear_contexto({ 'get integraciones/meta/activos': { data: datos } }, log)
		await ctx.cargar_activos_meta()
		assert.deepEqual(ctx.meta_paginas, datos.paginas)
		assert.deepEqual(ctx.meta_cuentas_publicitarias, datos.cuentas_publicitarias)
		assert_indicador_balanceado(log, 'activos')
	} finally {
		g.restaurar()
	}
})

test('guardar manda PUT integraciones/meta/seleccion con {pagina_id, cuenta_publicitaria_id}', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const conexion = { disponible: true, estado: 'conectada', pagina: { id: '1' } }
		const { ctx } = crear_contexto({ 'put integraciones/meta/seleccion': { data: { conexion } } }, log)
		ctx.meta_pagina_id = '1'
		ctx.meta_cuenta_publicitaria_id = 'act_5'
		await ctx.guardar_seleccion_meta()
		const pedido = log.find(e => e[0] === 'api' && e[1] === 'put')
		assert.ok(pedido, 'No hizo PUT.')
		assert.equal(pedido[2], 'integraciones/meta/seleccion')
		assert.deepEqual(pedido[3], { pagina_id: '1', cuenta_publicitaria_id: 'act_5' })
		assert.deepEqual(ctx.meta_conexion, conexion)
		assert_indicador_balanceado(log, 'guardar')
	} finally {
		g.restaurar()
	}
})

test('guardar con null manda null (desvincular) y con 422 muestra el message y apaga el indicador', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const error = { response: { status: 422, data: { error: 'pagina_no_disponible', message: 'Esa Página ya no está disponible' } } }
		const { ctx } = crear_contexto({ 'put integraciones/meta/seleccion': { error } }, log)
		ctx.meta_pagina_id = null
		ctx.meta_cuenta_publicitaria_id = null
		await ctx.guardar_seleccion_meta()
		const pedido = log.find(e => e[0] === 'api' && e[1] === 'put')
		assert.deepEqual(pedido[3], { pagina_id: null, cuenta_publicitaria_id: null })
		assert.ok(log.some(e => e[0] === 'toast' && e[1] === 'error' && e[2] === 'Esa Página ya no está disponible'))
		assert_indicador_balanceado(log, 'guardar con error')
	} finally {
		g.restaurar()
	}
})

test('desconectar llama POST integraciones/meta/disconnect y deja la conexión sin_conectar', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const conexion = { disponible: true, estado: 'sin_conectar' }
		const { ctx } = crear_contexto({ 'post integraciones/meta/disconnect': { data: { conexion } } }, log)
		await ctx.desconectar_meta()
		const pedido = log.find(e => e[0] === 'api' && e[1] === 'post')
		assert.ok(pedido, 'No hizo POST.')
		assert.equal(pedido[2], 'integraciones/meta/disconnect')
		assert.deepEqual(ctx.meta_conexion, conexion)
		assert_indicador_balanceado(log, 'desconectar')
	} finally {
		g.restaurar()
	}
})

test('desconectar no hace nada si el dueño no confirma', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		global.confirm = () => false
		const { ctx } = crear_contexto({}, log)
		await ctx.desconectar_meta()
		assert.equal(log.filter(e => e[0] === 'api').length, 0)
	} finally {
		g.restaurar()
	}
})

test('al volver el foco, después de conectar, recarga GET integraciones/meta (y sólo si estaba esperando)', async () => {
	const log = []
	const g = instalar_globales(log)
	try {
		const { ctx, mixin } = crear_contexto({
			'get integraciones/meta/connect': { data: { url: 'https://x.test/c' } },
			'get integraciones/meta': { data: { conexion: { disponible: true, estado: 'conectada' } } },
		}, log)
		// mounted registra el oyente de focus de window.
		;[].concat(mixin.mounted).forEach(fn => fn.call(ctx))
		const oyente = g.oyentes.find(o => o[0] === 'focus')
		assert.ok(oyente, 'mounted no escucha el focus de window.')

		// Sin haber tocado Conectar, el foco no consulta nada.
		oyente[1]()
		await flush()
		assert.equal(log.filter(e => e[0] === 'api' && e[2] === 'integraciones/meta').length, 0)

		ctx.conectar_meta()
		await flush()
		oyente[1]()
		await flush()
		assert.equal(log.filter(e => e[0] === 'api' && e[2] === 'integraciones/meta').length, 1, 'No recargó el estado al volver.')
		assert.equal(ctx.meta_esperando_vuelta, false)
		assert.equal(ctx.meta_conexion.estado, 'conectada')
	} finally {
		g.restaurar()
	}
})

// ---------------------------------------------------------------------------------------------------------
// CA18 — solapa en ABM -> Integraciones y componentes
// ---------------------------------------------------------------------------------------------------------

test('la solapa «Facebook e Instagram» está en Integraciones y sólo con agentes_ia', () => {
	const mixin = cargar('mixins/abm.js').default
	const context = new Proxy({ owner: {}, hasExtencion: () => true, can: () => true, user: {} }, {
		get: (target, key) => key in target ? target[key] : (typeof key === 'string' ? () => true : undefined),
	})
	const view = mixin.computed.abm_views.call(context).find(item => item.view === 'integraciones')
	assert.ok(view, 'Falta la view integraciones.')
	assert.ok(view.models.includes('integracion_meta'), 'integracion_meta no está en los modelos de Integraciones.')
	assert.equal(view.models_if_has_extencion.integracion_meta, 'agentes_ia')
	assert.equal(view.nombres.integracion_meta, 'Facebook e Instagram')
	assert.equal(typeof view.componentes.integracion_meta, 'function')
	// Componente declarado afuera del computed (Vue cachea la fábrica) y con import dinámico.
	assert.match(source('mixins/abm.js'), /import\('@\/components\/abm\/integraciones\/meta\/Index'\)/)
	// Las solapas existentes no se tocan.
	;['platform_connector', 'integracion_tienda_online', 'whatsapp_bot_config'].forEach(modelo => {
		assert.ok(view.models.includes(modelo), 'Se perdió la solapa ' + modelo)
	})
})

test('el pseudo-modelo integracion_meta se describe para el buscador y da la ruta facebook-e-instagram', () => {
	const modelo = cargar('models/integracion_meta.js').default
	assert.deepEqual(modelo.properties, [])
	assert.equal(modelo.plural_model_name_spanish, 'Facebook e Instagram')
	assert.ok(modelo.abm_descripcion && modelo.abm_descripcion.para_que_sirve, 'Falta abm_descripcion.para_que_sirve.')
	assert.ok(modelo.abm_descripcion.como_se_utiliza && modelo.abm_descripcion.implicancias)
	assert.ok(modelo.abm_descripcion.palabras_clave.includes('facebook'))
	assert.ok(modelo.abm_descripcion.palabras_clave.includes('instagram'))
})

test('los tres componentes de la carpeta meta existen, compilan y Index los orquesta', () => {
	;['Index', 'Conexion', 'Seleccion'].forEach(nombre => {
		// cargar() falla si el template no compila.
		assert.ok(cargar('components/abm/integraciones/meta/' + nombre + '.vue').default, nombre + '.vue sin export default.')
	})
	const index = source('components/abm/integraciones/meta/Index.vue')
	assert.match(index, /Conexion/)
	assert.match(index, /Seleccion/)
	assert.match(index, /meta_conexion/, 'Index debe usar el mixin meta_conexion.')
})

test('Conexion.vue cubre los estados: no disponible, sin conectar, conectada y reconectar', () => {
	const conexion = source('components/abm/integraciones/meta/Conexion.vue')
	assert.match(conexion, /Disponible muy pronto/)
	assert.match(conexion, /sin_conectar/)
	assert.match(conexion, /reconectar/)
	assert.match(conexion, /Conectar/)
	assert.match(conexion, /Reconectar/)
	assert.match(conexion, /Desconectar/)
	assert.match(conexion, /permisos_faltantes/)
	assert.match(conexion, /vence_at/)
})

test('Seleccion.vue ofrece select de Página (con Instagram y seguidores), de cuenta publicitaria y Guardar', () => {
	const seleccion = source('components/abm/integraciones/meta/Seleccion.vue')
	assert.match(seleccion, /custom-select/)
	assert.match(seleccion, /meta_pagina_id/)
	assert.match(seleccion, /meta_cuenta_publicitaria_id/)
	assert.match(seleccion, /Instagram @/)
	assert.match(seleccion, /seguidores/)
	assert.match(seleccion, /Guardar/)
})

test('un no dueño ve el aviso de sólo el dueño en lugar de los botones', () => {
	const index = source('components/abm/integraciones/meta/Index.vue')
	assert.match(index, /Sólo el dueño del negocio puede conectar Facebook e Instagram/)
	assert.match(index, /is_owner/)
})

// ---------------------------------------------------------------------------------------------------------
// Reglas del repo sobre los archivos nuevos (async/await, map, estilos, tabs)
// ---------------------------------------------------------------------------------------------------------

const archivos_nuevos = [
	'mixins/meta_conexion.js',
	'models/integracion_meta.js',
	'components/abm/integraciones/meta/Index.vue',
	'components/abm/integraciones/meta/Conexion.vue',
	'components/abm/integraciones/meta/Seleccion.vue',
]

test('los archivos nuevos no usan async/await ni map()', () => {
	archivos_nuevos.forEach(relativo => {
		const texto = source(relativo)
		assert.doesNotMatch(texto, /\basync\b|\bawait\b/, relativo + ' usa async/await.')
		assert.doesNotMatch(texto, /\.map\(/, relativo + ' usa map().')
	})
})

test('los componentes no declaran border-radius, height, font-size ni border en controles y el título lleva margin 12px 0', () => {
	;['Index', 'Conexion', 'Seleccion'].forEach(nombre => {
		const texto = source('components/abm/integraciones/meta/' + nombre + '.vue')
		const estilos = (texto.match(/<style[\s\S]*?<\/style>/g) || []).join('\n')
		assert.doesNotMatch(estilos, /border-radius|\bheight\b|font-size|\bborder\b\s*:/, nombre + '.vue pisa el estilo global de los controles.')
		assert.doesNotMatch(texto, /form-control-lg/)
	})
	const index = source('components/abm/integraciones/meta/Index.vue')
	assert.match(index, /margin:\s*12px 0/, 'El título debe llevar margin: 12px 0.')
})

test('el SASS de los componentes nuevos usa sólo tabs (nunca espacios) para indentar', () => {
	;['Index', 'Conexion', 'Seleccion'].forEach(nombre => {
		const texto = source('components/abm/integraciones/meta/' + nombre + '.vue')
		const estilos = texto.match(/<style[^>]*>([\s\S]*?)<\/style>/g) || []
		estilos.forEach(bloque => {
			bloque.split('\n').forEach(linea => {
				assert.doesNotMatch(linea, /^ +\S/, nombre + '.vue: línea de SASS indentada con espacios: ' + linea)
			})
		})
	})
})

test('el mixin usa let self = this / función normal y no consulta otra URL que las del contrato C1', () => {
	const texto = source('mixins/meta_conexion.js')
	const rutas = texto.match(/['"`]integraciones\/meta[^'"`]*['"`]/g) || []
	const permitidas = ['integraciones/meta', 'integraciones/meta/connect', 'integraciones/meta/activos', 'integraciones/meta/seleccion', 'integraciones/meta/disconnect']
	assert.ok(rutas.length >= 5, 'El mixin debería usar las cinco rutas de C1.')
	rutas.forEach(ruta => {
		assert.ok(permitidas.includes(ruta.slice(1, -1)), 'Ruta fuera del contrato C1: ' + ruta)
	})
	// Nada de hablarle directo al admin ni a Meta desde la SPA.
	assert.doesNotMatch(texto, /graph\.facebook\.com|api-admin|comerciocity\.com/)
})
