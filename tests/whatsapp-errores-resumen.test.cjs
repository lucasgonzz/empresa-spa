// Grupo «Errores» en el Resumen de WhatsApp (misión errores-whatsapp-resumen, parte SPA).
//
// Qué fija este archivo (sin navegador ni webpack):
//   CA16 - `whatsapp_chat/setResumen` copia `errores_disponible`, `errores_sin_ver` y `errores_por_tipo`;
//          con un payload viejo (sin esos campos) quedan en false, 0 y []. El store nuevo `whatsapp_errores`
//          pega a GET /api/whatsapp-errors y a PUT /api/whatsapp-errors/seen y /resolve con el cuerpo exacto
//          del contrato, y commitea `whatsapp_chat/setResumen` (root) con el `resumen` de la respuesta.
//   CA17 - `armar_tarjetas_de_errores(resumen)` (components/whatsapp/dashboard/tarjetas_de_errores.js):
//          [] sin soporte de la API, tarjeta «Sin errores» sin tipos, una tarjeta por tipo con
//          valor = sin_resolver y clase `--sin-ver` si sin_ver > 0; `whatsapp_atencion_count` suma
//          `errores_sin_ver`; `dashboard/Index.vue` declara el grupo «Errores» y monta `errores-modal`.
//
// Estado esperado en el commit de tests: ROJO por archivos/funciones ausentes (los de producción aún no existen).
//
// Ejecutar con: node --test tests/whatsapp-errores-resumen.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_STORE_CHAT = 'store/whatsapp_chat.js'
const RUTA_STORE_ERRORES = 'store/whatsapp_errores.js'
const RUTA_TARJETAS = 'components/whatsapp/dashboard/tarjetas_de_errores.js'
const RUTA_TABLERO = 'components/whatsapp/dashboard/Index.vue'
const RUTA_MODAL = 'components/whatsapp/dashboard/ErroresModal.vue'
const RUTA_NAV = 'mixins/nav_functions.js'
const RUTA_STORE_INDEX = 'store/index.js'

const leer = ruta => fs.readFileSync(path.resolve(__dirname, '..', 'src', ruta), 'utf8')

/** Mocks comunes para cargar el store del chat sin red. */
function mocks_store_chat() {
	return {
		moment: () => ({}),
		'@/utils/whatsapp_progreso_ia': { aplicar_progreso_ia: () => {}, claves_de_progreso_de: () => [] },
		axios: { defaults: {} },
		'@/runtime_config': { env: () => 'http://api.test' },
		'@/store/__base_store': definicion => definicion,
	}
}

/** Resumen de ejemplo con errores, tal como lo manda GET api/whatsapp-chats/resumen. */
function resumen_con_errores() {
	return {
		mensajes_por_aprobar: 1, chats_esperando_aprobacion: 1, chats_con_seguimiento: 2,
		pedidos_para_confirmar: 0, consultas_pendientes: 0,
		errores_disponible: true,
		errores_sin_ver: 3,
		errores_por_tipo: [
			{ type: 'mensaje_no_guardado', label: 'Mensajes que no se guardaron', sin_ver: 2, sin_resolver: 2 },
			{ type: 'envio_fallido', label: 'Mensajes que no se pudieron enviar', sin_ver: 1, sin_resolver: 4 },
		],
	}
}

// ---------------------------------------------------------------- CA16: store del resumen

test('CA16: el state inicial del resumen trae errores_disponible=false, errores_sin_ver=0 y errores_por_tipo=[]', () => {
	const modulo = cargar(RUTA_STORE_CHAT, mocks_store_chat()).default
	assert.equal(modulo.state.resumen.errores_disponible, false)
	assert.equal(modulo.state.resumen.errores_sin_ver, 0)
	assert.deepEqual(modulo.state.resumen.errores_por_tipo, [])
})

test('CA16: setResumen copia los campos errores_*', () => {
	const modulo = cargar(RUTA_STORE_CHAT, mocks_store_chat()).default
	const state = { resumen: {} }
	modulo.mutations.setResumen(state, resumen_con_errores())
	assert.equal(state.resumen.errores_disponible, true)
	assert.equal(state.resumen.errores_sin_ver, 3)
	assert.deepEqual(state.resumen.errores_por_tipo, resumen_con_errores().errores_por_tipo)
	// Lo de siempre sigue igual.
	assert.equal(state.resumen.mensajes_por_aprobar, 1)
	assert.equal(state.resumen.chats_con_seguimiento, 2)
})

test('CA16: setResumen con un payload viejo deja errores_disponible=false, 0 y []', () => {
	const modulo = cargar(RUTA_STORE_CHAT, mocks_store_chat()).default
	const state = { resumen: {} }
	modulo.mutations.setResumen(state, { mensajes_por_aprobar: 4, chats_esperando_aprobacion: 1 })
	assert.equal(state.resumen.errores_disponible, false)
	assert.equal(state.resumen.errores_sin_ver, 0)
	assert.deepEqual(state.resumen.errores_por_tipo, [])
	assert.equal(state.resumen.mensajes_por_aprobar, 4)
	// Valores sucios: null / no arreglo no rompen.
	modulo.mutations.setResumen(state, { errores_disponible: null, errores_sin_ver: null, errores_por_tipo: null })
	assert.equal(state.resumen.errores_disponible, false)
	assert.equal(state.resumen.errores_sin_ver, 0)
	assert.deepEqual(state.resumen.errores_por_tipo, [])
	modulo.mutations.setResumen(state, null)
	assert.equal(state.resumen.errores_disponible, false)
	assert.deepEqual(state.resumen.errores_por_tipo, [])
})

// ---------------------------------------------------------------- CA16: store whatsapp_errores

/**
 * Carga el store de errores con un axios falso que registra las llamadas.
 *
 * @param {object} respuesta Cuerpo `data` que devuelven todas las llamadas.
 * @returns {{modulo: object, llamadas: Array}}
 */
function cargar_store_errores(respuesta) {
	const llamadas = []
	const registrar = metodo => (...args) => { llamadas.push({ metodo: metodo, args: args }); return Promise.resolve({ data: respuesta }) }
	const modulo = cargar(RUTA_STORE_ERRORES, {
		axios: { defaults: {}, get: registrar('get'), put: registrar('put') },
		'@/store/__base_store': definicion => definicion,
	}).default
	return { modulo: modulo, llamadas: llamadas }
}

/** Contexto de acción falso: registra commits (con su tercer argumento) y dispatch. */
function contexto_de_accion() {
	const commits = []
	return {
		commits: commits,
		commit: (nombre, valor, opciones) => commits.push({ nombre: nombre, valor: valor, opciones: opciones }),
		dispatch: () => Promise.resolve(),
		state: { lista: [], tipo_abierto: null, cargando: false },
	}
}

test('CA16: el store whatsapp_errores está registrado en store/index.js', () => {
	assert.match(leer(RUTA_STORE_INDEX), /whatsapp_errores/)
})

test('CA16: getErrores pega a GET /api/whatsapp-errors con type e incluir_resueltos', () => {
	const { modulo, llamadas } = cargar_store_errores({ models: [{ id: 1 }] })
	assert.equal(modulo.namespaced, true)
	const contexto = contexto_de_accion()
	return modulo.actions.getErrores(contexto, { type: 'envio_fallido', incluir_resueltos: false }).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'get')
		const url = llamadas[0].args[0]
		const params = (llamadas[0].args[1] && llamadas[0].args[1].params) || {}
		// La URL puede llevar la query a mano o por params: se acepta cualquiera de las dos formas del contrato.
		assert.match(url, /^\/api\/whatsapp-errors(\?|$)/)
		const completa = url + ' ' + JSON.stringify(params)
		assert.match(completa, /envio_fallido/)
		assert.match(completa, /incluir_resueltos/)
	})
})

test('CA16: marcarVistos pega a PUT /api/whatsapp-errors/seen con {ids, type} y commitea setResumen en root', () => {
	const resumen = resumen_con_errores()
	const { modulo, llamadas } = cargar_store_errores({ updated: 2, resumen: resumen })
	const contexto = contexto_de_accion()
	return modulo.actions.marcarVistos(contexto, { ids: [4, 5], type: 'envio_fallido' }).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'put')
		assert.equal(llamadas[0].args[0], '/api/whatsapp-errors/seen')
		assert.deepEqual(llamadas[0].args[1], { ids: [4, 5], type: 'envio_fallido' })
		const commit = contexto.commits.find(c => c.nombre === 'whatsapp_chat/setResumen')
		assert.ok(commit, 'No commitea whatsapp_chat/setResumen.')
		assert.deepEqual(commit.valor, resumen)
		assert.deepEqual(commit.opciones, { root: true })
	})
})

test('CA16: resolver pega a PUT /api/whatsapp-errors/resolve con {ids, type} y commitea setResumen en root', () => {
	const resumen = resumen_con_errores()
	const { modulo, llamadas } = cargar_store_errores({ updated: 1, resumen: resumen })
	const contexto = contexto_de_accion()
	return modulo.actions.resolver(contexto, { ids: [9], type: 'mensaje_no_guardado' }).then(() => {
		assert.equal(llamadas.length, 1)
		assert.equal(llamadas[0].metodo, 'put')
		assert.equal(llamadas[0].args[0], '/api/whatsapp-errors/resolve')
		assert.deepEqual(llamadas[0].args[1], { ids: [9], type: 'mensaje_no_guardado' })
		const commit = contexto.commits.find(c => c.nombre === 'whatsapp_chat/setResumen')
		assert.ok(commit, 'No commitea whatsapp_chat/setResumen.')
		assert.deepEqual(commit.valor, resumen)
		assert.deepEqual(commit.opciones, { root: true })
	})
})

// ---------------------------------------------------------------- CA17: tarjetas

test('CA17: sin soporte de la API (errores_disponible=false) no hay tarjetas', () => {
	const { armar_tarjetas_de_errores } = cargar(RUTA_TARJETAS)
	assert.deepEqual(armar_tarjetas_de_errores({ errores_disponible: false, errores_sin_ver: 0, errores_por_tipo: [] }), [])
	assert.deepEqual(armar_tarjetas_de_errores({}), [])
	assert.deepEqual(armar_tarjetas_de_errores(null), [])
})

test('CA17: sin tipos con pendientes queda una sola tarjeta «Sin errores»', () => {
	const { armar_tarjetas_de_errores } = cargar(RUTA_TARJETAS)
	const tarjetas = armar_tarjetas_de_errores({ errores_disponible: true, errores_sin_ver: 0, errores_por_tipo: [] })
	assert.equal(tarjetas.length, 1)
	assert.equal(tarjetas[0].key, 'errores_sin_errores')
	assert.equal(tarjetas[0].etiqueta, 'Sin errores')
	assert.equal(tarjetas[0].icono, 'bi-check-circle-fill')
	assert.equal(tarjetas[0].valor, 0)
	assert.ok(!tarjetas[0].clicable, 'La tarjeta «Sin errores» no abre ningún modal.')
})

test('CA17: una tarjeta por tipo con valor = sin_resolver y clase --sin-ver sólo si hay sin ver', () => {
	const { armar_tarjetas_de_errores } = cargar(RUTA_TARJETAS)
	const resumen = resumen_con_errores()
	resumen.errores_por_tipo.push({ type: 'adjunto_no_descargado', label: 'Adjuntos que no se pudieron bajar', sin_ver: 0, sin_resolver: 1 })
	const tarjetas = armar_tarjetas_de_errores(resumen)
	assert.equal(tarjetas.length, 3)

	assert.equal(tarjetas[0].key, 'error_mensaje_no_guardado')
	assert.equal(tarjetas[0].type, 'mensaje_no_guardado')
	assert.equal(tarjetas[0].etiqueta, 'Mensajes que no se guardaron')
	assert.equal(tarjetas[0].valor, 2)
	assert.equal(tarjetas[0].sin_ver, 2)
	assert.equal(tarjetas[0].clicable, true)
	assert.match(tarjetas[0].clase, /whatsapp-dashboard__tarjeta--error/)
	assert.match(tarjetas[0].clase, /whatsapp-dashboard__tarjeta--error--sin-ver/)

	// Valor = sin_resolver (4), no sin_ver (1).
	assert.equal(tarjetas[1].key, 'error_envio_fallido')
	assert.equal(tarjetas[1].valor, 4)
	assert.equal(tarjetas[1].sin_ver, 1)
	assert.match(tarjetas[1].clase, /--sin-ver/)

	// Sin ver = 0: sigue siendo tarjeta de error, pero sin el modificador.
	assert.equal(tarjetas[2].key, 'error_adjunto_no_descargado')
	assert.equal(tarjetas[2].valor, 1)
	assert.match(tarjetas[2].clase, /whatsapp-dashboard__tarjeta--error/)
	assert.ok(!/--sin-ver/.test(tarjetas[2].clase), 'Sin sin_ver no debe llevar --sin-ver.')
	tarjetas.forEach(t => assert.ok(typeof t.icono === 'string' && t.icono.startsWith('bi-'), 'Falta el ícono de ' + t.key))
})

test('CA17: un tipo desconocido igual tiene tarjeta, con el ícono por defecto', () => {
	const { armar_tarjetas_de_errores } = cargar(RUTA_TARJETAS)
	const tarjetas = armar_tarjetas_de_errores({
		errores_disponible: true, errores_sin_ver: 1,
		errores_por_tipo: [{ type: 'tipo_futuro', label: 'Algo nuevo', sin_ver: 1, sin_resolver: 1 }],
	})
	assert.equal(tarjetas.length, 1)
	assert.equal(tarjetas[0].icono, 'bi-exclamation-triangle-fill')
})

// ---------------------------------------------------------------- CA17: menú y tablero

/** Evalúa el método real whatsapp_atencion_count contra un resumen dado. */
function atencion_con(resumen) {
	const mixin = cargar(RUTA_NAV, { '@/mixins/alert_infos': {} }).default
	const contexto = { $store: { state: { whatsapp_chat: { resumen: resumen } } } }
	return mixin.methods.whatsapp_atencion_count.call(contexto)
}

test('CA17: whatsapp_atencion_count = por aprobar + con seguimiento + errores sin ver', () => {
	assert.equal(atencion_con({ mensajes_por_aprobar: 2, chats_con_seguimiento: 3, errores_sin_ver: 4 }), 9)
	// Contra una API vieja (sin errores_sin_ver) es el número de siempre.
	assert.equal(atencion_con({ mensajes_por_aprobar: 2, chats_con_seguimiento: 3 }), 5)
	assert.equal(atencion_con({ mensajes_por_aprobar: 0, chats_con_seguimiento: 0, errores_sin_ver: null }), 0)
})

test('CA17: dashboard/Index.vue declara el grupo «Errores», usa armar_tarjetas_de_errores y monta errores-modal', () => {
	const fuente = leer(RUTA_TABLERO)
	assert.match(fuente, /titulo:\s*'Errores'/)
	assert.match(fuente, /armar_tarjetas_de_errores/)
	assert.match(fuente, /tarjetas_de_errores/)
	assert.match(fuente, /<errores-modal/)
	assert.match(fuente, /ErroresModal/)
	// Las tarjetas clicables son accesibles con teclado.
	assert.match(fuente, /role="button"/)
	assert.match(fuente, /tabindex="0"/)
	assert.match(fuente, /@keyup\.enter/)
})

test('CA17: ErroresModal.vue es un b-modal id="whatsapp-errores" con Visto y Resuelto', () => {
	const fuente = leer(RUTA_MODAL)
	assert.match(fuente, /id="whatsapp-errores"/)
	assert.match(fuente, /Visto/)
	assert.match(fuente, /Resuelto/)
	assert.match(fuente, /No hay errores pendientes de este tipo/)
})
