// Sistema bloqueado desde la cobranza, lado empresa-spa (misión cobranza-sincronia-y-bloqueo, 30/11/2026).
//
// Cubre CA10, CA11 y CA12 del plan (§5.5 contrato de la marca): empresa-api contesta 403
// `{error: 'sistema_bloqueado', message, whatsapp_soporte}` en toda ruta con sesión y en el login cuando
// el administrador bloqueó el sistema por falta de pago. Acá se fija:
//  - CA10: la utilidad que reconoce la marca (y rechaza las demás) y que no se confunda con "sin conexión".
//  - CA11: el cableado que no se puede ejercitar sin navegador (interceptor, ruta pública, App.vue,
//    auth.js, LoginForm.vue, registro del store), por lectura de código.
//  - CA12: la pantalla (textos exactos, WhatsApp sólo con número, sin botón de reintento).
//
// Ejecutar con: node --test tests/sistema-bloqueado.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')

/** Lee un archivo de src/ como texto. */
function leer(ruta) {
	return fs.readFileSync(path.join(raiz, 'src', ruta), 'utf8')
}

/** Carga el módulo de utilidades del bloqueo. */
function utils() {
	return cargar('utils/sistema_bloqueado.js')
}

/** Un error de axios con respuesta, como el que llega a los interceptores. */
function error_axios(status, data) {
	return { isAxiosError: true, response: { status: status, data: data } }
}

/** La marca que contesta la API de empresa (contrato §5.5 del plan). */
const MARCA = {
	error: 'sistema_bloqueado',
	message: 'Tu sistema fue bloqueado. Contactate con administración para restablecerlo.',
	whatsapp_soporte: '5491112345678',
}

// ---------------------------------------------------------------------------------------------
// CA10: reconocer la marca
// ---------------------------------------------------------------------------------------------

test('es_respuesta_de_bloqueo es true solo para 403 con error=sistema_bloqueado', () => {
	const { es_respuesta_de_bloqueo } = utils()
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, MARCA)), true)
	// Sin número de contacto sigue siendo la marca.
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, { error: 'sistema_bloqueado', whatsapp_soporte: null })), true)
	// El login bloqueado trae además las claves de siempre: sigue siendo la marca.
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, Object.assign({ login: false, user: null }, MARCA))), true)
})

test('es_respuesta_de_bloqueo es false para prueba vencida, actualizando, 401 y errores sin respuesta', () => {
	const { es_respuesta_de_bloqueo } = utils()
	// La otra marca 403 del sistema: la prueba vencida tiene su propia pantalla.
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, { error: 'prueba_vencida' })), false)
	// La marca 503 de actualización, aunque llevara la clave de bloqueo, no es un bloqueo.
	assert.equal(es_respuesta_de_bloqueo(error_axios(503, { error: 'sistema_actualizando' })), false)
	assert.equal(es_respuesta_de_bloqueo(error_axios(503, MARCA)), false)
	// Sesión vencida y 403 comunes (sin permiso).
	assert.equal(es_respuesta_de_bloqueo(error_axios(401, {})), false)
	assert.equal(es_respuesta_de_bloqueo(error_axios(401, MARCA)), false)
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, { message: 'This action is unauthorized.' })), false)
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, '<html>Forbidden</html>')), false)
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, null)), false)
	assert.equal(es_respuesta_de_bloqueo(error_axios(403, undefined)), false)
	// Sin respuesta (red cortada) o algo que no es un error.
	assert.equal(es_respuesta_de_bloqueo({ isAxiosError: true }), false)
	assert.equal(es_respuesta_de_bloqueo(null), false)
	assert.equal(es_respuesta_de_bloqueo(undefined), false)
	assert.equal(es_respuesta_de_bloqueo(new Error('boom')), false)
})

test('es_falta_de_conexion devuelve false para la marca de bloqueo (un 403 nunca abre el modo sin conexión)', () => {
	const { es_falta_de_conexion } = cargar('offline/sesion_sin_conexion.js', {
		'./db': { __esModule: true, default: {} },
	})
	assert.equal(es_falta_de_conexion(error_axios(403, MARCA)), false)
	// Lo de siempre sigue igual: sin respuesta o 5xx es "sin conexión".
	assert.equal(es_falta_de_conexion({ isAxiosError: true }), true)
	assert.equal(es_falta_de_conexion(error_axios(500, null)), true)
})

test('el texto se toma de la API y, si no viene, hay uno por defecto', () => {
	const { mensaje_de_bloqueo, MENSAJE_SISTEMA_BLOQUEADO } = utils()
	assert.equal(mensaje_de_bloqueo(error_axios(403, Object.assign({}, MARCA, { message: 'Texto de la API' }))), 'Texto de la API')
	assert.equal(mensaje_de_bloqueo(error_axios(403, { error: 'sistema_bloqueado' })), MENSAJE_SISTEMA_BLOQUEADO)
	assert.equal(mensaje_de_bloqueo(error_axios(403, { error: 'sistema_bloqueado', message: '   ' })), MENSAJE_SISTEMA_BLOQUEADO)
	assert.match(MENSAJE_SISTEMA_BLOQUEADO, /Tu sistema fue bloqueado/)
	assert.match(MENSAJE_SISTEMA_BLOQUEADO, /Contactate con administración para restablecerlo\./)
})

// ---------------------------------------------------------------------------------------------
// CA11: cableado por lectura de código (la app real la mira el Coordinador, CA12)
// ---------------------------------------------------------------------------------------------

test('el store sistema_bloqueado guarda el mensaje y el WhatsApp, y se limpia', () => {
	const tienda = cargar('store/sistema_bloqueado.js').default
	assert.equal(tienda.namespaced, true)
	// Estado inicial: apagado (para un cliente que no está bloqueado no hace nada).
	assert.equal(tienda.state.bloqueado, false)
	assert.equal(tienda.state.whatsapp_soporte, null)
	const estado = Object.assign({}, tienda.state)
	tienda.mutations.set_bloqueado(estado, { mensaje: 'Hola', whatsapp_soporte: '5491112345678' })
	assert.equal(estado.bloqueado, true)
	assert.equal(estado.mensaje, 'Hola')
	assert.equal(estado.whatsapp_soporte, '5491112345678')
	tienda.mutations.limpiar(estado)
	assert.equal(estado.bloqueado, false)
	assert.equal(estado.whatsapp_soporte, null)
})

test('el store sistema_bloqueado esta registrado en store/index.js', () => {
	const indice = leer('store/index.js')
	assert.match(indice, /import sistema_bloqueado from '@\/store\/sistema_bloqueado'/)
	assert.match(indice, /^\s*sistema_bloqueado,\s*$/m)
})

test('main.js tiene la rama de bloqueo antes de la de prueba_vencida, borra la sesión guardada y navega a la pantalla', () => {
	const main = leer('main.js')
	assert.match(main, /import \{[^}]*es_respuesta_de_bloqueo[^}]*\} from '@\/utils\/sistema_bloqueado'/)
	assert.match(main, /import \{[^}]*borrar_sesion[^}]*\} from '@\/offline\/sesion_sin_conexion'/)
	const rama = main.indexOf('es_respuesta_de_bloqueo(error)')
	assert.ok(rama !== -1, 'main.js no usa es_respuesta_de_bloqueo(error)')
	// Tiene que estar ANTES de la rama de la prueba vencida y de las banderas de skip.
	assert.ok(rama < main.indexOf("data.error === 'prueba_vencida'"), 'la rama de bloqueo va antes de prueba_vencida')
	assert.ok(rama < main.indexOf('const skip_validation_toast'), 'la rama de bloqueo va antes de skip_validation_toast')
	const bloque = main.slice(rama, main.indexOf('return Promise.reject(error)', rama))
	assert.match(bloque, /sistema_bloqueado\/set_bloqueado/)
	assert.match(bloque, /auth\/setLoading/)
	// La copia del equipo se borra: sin esto el modo sin conexión dejaría seguir entrando bloqueado.
	assert.match(bloque, /borrar_sesion\(\)/)
	assert.match(bloque, /name: 'sistemaBloqueado'/)
	// No toca `authenticated` (evita la carrera con el watch de App.vue, igual que prueba_vencida) ni avisa con toast.
	assert.doesNotMatch(bloque, /setAuthenticated/)
	assert.doesNotMatch(bloque, /toast|errorEvent/)
})

test('la ruta sistemaBloqueado existe y es pública', () => {
	const router = leer('router/index.js')
	assert.match(router, /path: '\/sistema-bloqueado'/)
	assert.match(router, /name: 'sistemaBloqueado'/)
	assert.match(router, /import\('@\/views\/SistemaBloqueado'\)/)
	const publicas = router.match(/const public_route_names = \[([^\]]*)\]/)
	assert.ok(publicas, 'no se encontró public_route_names')
	assert.match(publicas[1], /'sistemaBloqueado'/)
})

test('App.vue no saca de la pantalla de bloqueo hacia el login', () => {
	const app = leer('App.vue')
	const ir_a_login = app.slice(app.indexOf('ir_a_login() {'), app.indexOf('ir_a_login() {') + 700)
	assert.match(ir_a_login, /'sistemaBloqueado'/)
})

test('auth.js (me) deja pasar el 403 de bloqueo sin tocar authenticated', () => {
	const auth = leer('store/auth.js')
	assert.match(auth, /import \{[^}]*es_respuesta_de_bloqueo[^}]*\} from '@\/utils\/sistema_bloqueado'/)
	const rama = auth.indexOf('es_respuesta_de_bloqueo(err)')
	assert.ok(rama !== -1, 'auth.js no usa es_respuesta_de_bloqueo(err)')
	assert.ok(rama < auth.indexOf("console.log('NO ESTA AUTH')"), 'el early-return va antes de marcar no autenticado')
	assert.match(auth.slice(rama, rama + 80), /return/)
})

test('LoginForm no muestra el toast de error ante el bloqueo y el diff queda chico', () => {
	const form = leer('common-vue/components/login/LoginForm.vue')
	assert.match(form, /import \{ es_respuesta_de_bloqueo \} from '@\/utils\/sistema_bloqueado'/)
	// La rama va antes del toast genérico del catch de login().
	const catch_login = form.slice(form.indexOf('login() {'), form.indexOf('forzar_login() {'))
	assert.ok(catch_login.indexOf('es_respuesta_de_bloqueo(err)') !== -1)
	assert.ok(catch_login.indexOf('es_respuesta_de_bloqueo(err)') < catch_login.indexOf('Error al ingresar'))
	// También el ingreso forzado.
	const catch_forzado = form.slice(form.indexOf('forzar_login() {'), form.indexOf('aplicar_login_exitoso(user) {'))
	assert.ok(catch_forzado.indexOf('es_respuesta_de_bloqueo(err)') !== -1)
	assert.ok(catch_forzado.indexOf('es_respuesta_de_bloqueo(err)') < catch_forzado.indexOf('No se pudo cerrar la otra sesión. Probá de nuevo en unos segundos.\')'))
})

// ---------------------------------------------------------------------------------------------
// CA12: la pantalla
// ---------------------------------------------------------------------------------------------

test('la pantalla compila y muestra los textos exactos', () => {
	const vista = cargar('views/SistemaBloqueado.vue')
	assert.equal(typeof vista.default.render, 'function')
	const fuente = leer('views/SistemaBloqueado.vue')
	assert.match(fuente, /data-testid="sistema-bloqueado"/)
	assert.match(fuente, />\s*Tu sistema fue bloqueado\s*</)
	assert.match(fuente, />\s*Contactate con administración para restablecerlo\.\s*</)
})

test('el botón de WhatsApp sólo aparece con número y arma el link con los dígitos', () => {
	const fuente = leer('views/SistemaBloqueado.vue')
	const etiqueta = fuente.match(/<a\b[^>]*data-testid="sistema-bloqueado-whatsapp"[^>]*>/)
	assert.ok(etiqueta, 'falta el enlace de WhatsApp con data-testid="sistema-bloqueado-whatsapp"')
	assert.match(etiqueta[0], /v-if="link_whatsapp"/)
	const { computed } = cargar('views/SistemaBloqueado.vue').default
	const con_numero = computed.link_whatsapp.call({ whatsapp_soporte: '+54 9 11 1234-5678' })
	assert.match(con_numero, /^https:\/\/wa\.me\/5491112345678(\?|$)/)
	assert.equal(computed.link_whatsapp.call({ whatsapp_soporte: null }), null)
	assert.equal(computed.link_whatsapp.call({ whatsapp_soporte: '' }), null)
	assert.equal(computed.link_whatsapp.call({ whatsapp_soporte: 'sin número' }), null)
})

test('la pantalla no tiene botón de reintento ni consulta al servidor al abrirse', () => {
	const fuente = leer('views/SistemaBloqueado.vue')
	assert.doesNotMatch(fuente, /reintent|volver a entrar|location\.reload|location\.href/i)
	// A diferencia de PruebaTerminada, la sesión ya está cerrada del lado del servidor: no hay que preguntar nada.
	assert.doesNotMatch(fuente, /\$axios|axios\./)
	// Sólo un enlace discreto al inicio de sesión.
	assert.match(fuente, /Ir al inicio de sesión/)
})

test('los estilos de la pantalla usan tabs y nunca espacios para indentar', () => {
	const fuente = leer('views/SistemaBloqueado.vue')
	const estilos = fuente.slice(fuente.indexOf('<style'))
	assert.doesNotMatch(estilos, /^ +\S/m, 'el SASS tiene líneas indentadas con espacios')
})

test('el código nuevo no usa async/await (regla del repo)', () => {
	;['utils/sistema_bloqueado.js', 'store/sistema_bloqueado.js', 'views/SistemaBloqueado.vue'].forEach(ruta => {
		assert.doesNotMatch(leer(ruta), /\basync\b|\bawait\b/, ruta)
	})
})
