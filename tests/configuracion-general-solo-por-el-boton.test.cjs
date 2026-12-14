// La configuración general se abre SOLO con el modal del botón «General» de la barra
// (misión tiendas-vps-aviso-config, 11/12/2026).
//
// El pedido de Lucas: la única forma de llegar a la configuración general es el botón «General»; entrando
// por /configuracion/general no se tiene que ver el formulario (esa pantalla no tenía botón Guardar).
//
// Ejecutar con: node --test tests/configuracion-general-solo-por-el-boton.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const configuracion = cargar('common-vue/views/Configuration.vue').default

/**
 * Corre la verificación de acceso de la vista de configuración con un usuario dado.
 *
 * @param {object} estado Lo que la vista lee: view, is_admin, user, authenticated.
 * @returns {Array} Argumentos de cada llamada a redirect().
 */
function verificar(estado) {
	const llamadas = []
	const vista = Object.assign({
		authenticated: true,
		user: { id: 1 },
		is_admin: true,
		view: undefined,
		redirigido: false,
		redirect: (...argumentos) => llamadas.push(argumentos),
	}, estado)
	configuracion.methods.verificarAcceso.call(vista)
	return llamadas
}

test('entrar por URL a /configuracion/general o /configuracion manda a la pantalla de inicio, sin dejar historial', () => {
	assert.deepEqual(verificar({ view: 'general' }), [[true]], '/configuracion/general redirige con reemplazo')
	assert.deepEqual(verificar({ view: undefined }), [[true]], '/configuracion sin vista redirige')
	assert.deepEqual(verificar({ view: 'cualquier-cosa' }), [[true]], 'una vista inexistente redirige')
})

test('contraseña y avanzado siguen accesibles para el dueño y para el admin', () => {
	assert.deepEqual(verificar({ view: 'contraseña' }), [])
	assert.deepEqual(verificar({ view: 'avanzado' }), [])
})

test('quien no es dueño ni admin no entra a ninguna vista de configuración', () => {
	assert.equal(verificar({ view: 'contraseña', is_admin: false }).length, 1)
	assert.equal(verificar({ view: 'general', is_admin: false }).length, 1)
})

test('sin usuario cargado todavía no se decide nada', () => {
	assert.deepEqual(verificar({ view: 'general', user: null }), [])
})

test('la vista no monta el formulario general y la barra de solapas no lo ofrece', () => {
	assert.equal(configuracion.components.General, undefined)
	const nav = cargar('common-vue/components/configuration/Nav.vue', {
		'@/common-vue/components/horizontal-nav/Index': { default: {} },
	}).default
	const nombres = nav.computed.items.call({ custom_configuration_page: true }).map(item => item.name)
	assert.deepEqual(nombres, ['contraseña', 'avanzado'])
})

test('redirect(true) reemplaza la entrada del historial (Atrás no vuelve a caer en la redirección)', () => {
	const permisos = cargar('common-vue/mixins/permissions.js', {
		// __esModule: sin eso babel envuelve el mock y las rutas llegan como un objeto sin lista.
		'@/router/routes': { __esModule: true, default: [{ name: 'sale' }] },
	}).default
	const navegaciones = []
	const vista = {
		getRouteName: route => route.name,
		$router: {
			push: destino => navegaciones.push(['push', destino.name]),
			replace: destino => navegaciones.push(['replace', destino.name]),
		},
	}
	permisos.methods.redirect.call(vista, true)
	permisos.methods.redirect.call(vista)
	assert.deepEqual(navegaciones, [['replace', 'sale'], ['push', 'sale']])
})

test('el acceso «General» del menú abre el modal del botón de la barra, no navega', () => {
	const nav = cargar('common-vue/mixins/nav.js', {
		'moment': { default: () => {} },
		'@/router/routes': { default: [] },
	}).default
	const eventos = []
	nav.methods.toConfiguration.call({
		$router: { push: destino => eventos.push(['push', destino.name]) },
		$bvModal: { show: id => eventos.push(['modal', id]) },
	})
	assert.deepEqual(eventos, [['modal', 'user']])
})

/**
 * Carga los guiones del Listado y los ganchos del motor sin arrastrar Vender ni la importación.
 *
 * @returns {{guiones: object, ganchos: object}}
 */
function cargar_tour() {
	const guiones = cargar('tours/guiones/s1-listado.js').default
	const ganchos = cargar('tours/ganchos.js', {
		'@/mixins/vender/diseno_de_vender': { EVENTO_ENFOCAR_ELEMENTO: 'enfocar' },
		'./importacion-soporte': { EVENTO_ABRIR_MENU_LISTADO: 'menu', EVENTO_BUSCAR_IMPORTACION: 'buscar' },
	}).default
	return { guiones, ganchos }
}

test('el clip 1.5 ya no navega a /configuracion: abre el modal «General» con un gancho', () => {
	const { guiones, ganchos } = cargar_tour()
	const pasos = guiones['1.5'].pasos
	assert.equal(pasos.filter(paso => paso.ruta && paso.ruta.name === 'configuration').length, 0)

	const primero = pasos.find(paso => paso.selector === '[data-testid="nav-item-Configuracion de precios"]')
	assert.ok(primero, 'sigue el paso de la solapa de precios')
	assert.equal(primero.antes, 'abrir_configuracion_general')
	assert.equal(typeof ganchos.abrir_configuracion_general, 'function')
})

test('el gancho cierra el artículo, abre el modal del usuario y espera a que se muestre', () => {
	const { ganchos } = cargar_tour()
	const eventos = []
	const escuchas = []
	const root = {
		$bvModal: {
			hide: id => eventos.push(['hide', id]),
			show: id => {
				eventos.push(['show', id])
				escuchas.slice().forEach(escucha => escucha())
			},
		},
		$on: (nombre, escucha) => escuchas.push(escucha),
		$off: () => {},
	}
	return ganchos.abrir_configuracion_general({ root }, {}).then(() => {
		assert.deepEqual(eventos, [['hide', 'article'], ['show', 'user']])
	})
})
