// Misión recap-anual-link, lado empresa-spa (CA14 y CA15 de PLAN.md, contrato C3).
//
// Qué fija:
//  - CA14: el ítem «Tu {año}» (components/recap/AccesoRecap.vue) es lo PRIMERO de #nav_top y de
//    #nav_top_mobile en components/nav/Index.vue, y se muestra sólo para el dueño con sesión propia,
//    con `user.recap_anual = {year, url http(s)}`. Con la clave ausente o null no dibuja nada.
//  - CA15: es un enlace (`<a>`) que abre en pestaña nueva con noopener noreferrer; tras el clic se
//    oculta de los dos lugares sin recargar (diferido 300 ms para no sacar el enlace antes de navegar),
//    y un `setUser` posterior del mismo usuario SIN la clave no lo resucita.
//
// Se ejercita comportamiento real: el componente se renderiza (sin DOM) contra un store de Vuex que
// usa el módulo real `store/auth.js`; la barra se analiza compilando el template real de nav/Index.vue.
//
// Ejecutar con: node --test tests/recap-anual.test.cjs
const { test, mock } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const Vuex = require('vuex')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

Vue.use(Vuex)
Vue.config.productionTip = false

const SRC = path.resolve(__dirname, '..', 'src')

/** Recap pendiente típico que manda la API (contrato C3). */
const RECAP = { year: 2026, url: 'https://api-admin.comerciocity.com/recap/abcdefghijklmnopqrstuvwx' }

/** Dueño real con un recap sin ver. */
function dueno(extra) {
	return Object.assign({ id: 2, name: 'Fenix', owner_id: null, recap_anual: RECAP }, extra || {})
}

/**
 * Arma un store de Vuex con el módulo real `auth` (mutaciones reales, incluida `setUser`) y los
 * módulos mínimos que el componente o la mutación consultan.
 *
 * @param {object} estado Parches sobre el state de auth (authenticated, user, version_bloqueada...).
 * @param {object} [demo_state] State del módulo demo.
 * @returns {Vuex.Store}
 */
function armar_store(estado, demo_state) {
	global.window = { localStorage: { setItem() {}, clear() {} } }
	const auth = cargar('store/auth.js', {
		axios: { defaults: {} },
		vue: Vue,
		'@/runtime_config': { env: () => '' },
		'@/utils/canales_en_vivo': { set_canales_en_vivo() {} },
		'@/offline/sesion_sin_conexion': { leer_sesion() {}, es_falta_de_conexion() {} },
	}).default
	Object.assign(auth.state, { authenticated: true }, estado)
	return new Vuex.Store({
		modules: {
			auth,
			current_acount: { namespaced: true, mutations: { restaurar_consulta() {} } },
			demo: { namespaced: true, state: Object.assign({ es_demo: false }, demo_state || {}) },
		},
	})
}

/**
 * Crea la instancia del ítem (sin montarla) sobre un store.
 *
 * @param {Vuex.Store} store
 * @param {boolean} [movil]
 * @returns {Vue}
 */
function ver_item(store, movil) {
	const definicion = cargar('components/recap/AccesoRecap.vue').default
	return new Vue(Object.assign({}, definicion, { store, propsData: { movil: !!movil } }))
}

/** Concatena todo el texto visible de un VNode. */
function texto_de(vnode) {
	if (!vnode) return ''
	if (vnode.text) return vnode.text
	return (vnode.children || []).map(texto_de).join('')
}

/** Renderiza y devuelve el VNode raíz, o null si el componente no dibuja nada (v-if falso). */
function dibujo(vm) {
	const vnode = vm._render()
	return vnode && vnode.tag ? vnode : null
}

// ---------------------------------------------------------------------------------------------------------
// CA14: condiciones de visibilidad
// ---------------------------------------------------------------------------------------------------------

test('el dueño con un recap sin ver ve el ítem', () => {
	const vnode = dibujo(ver_item(armar_store({ user: dueno() })))
	assert.ok(vnode, 'El dueño con recap_anual tiene que ver el ítem.')
	assert.match(texto_de(vnode), /Tu 2026/)
})

test('sin recap_anual (ausente o null) no se dibuja nada', () => {
	const sin_clave = dueno()
	delete sin_clave.recap_anual
	assert.equal(dibujo(ver_item(armar_store({ user: sin_clave }))) === null, true, 'clave ausente (API vieja)')
	assert.equal(dibujo(ver_item(armar_store({ user: dueno({ recap_anual: null }) }))) === null, true, 'clave null')
})

test('no se muestra en ninguna de las sesiones que no son del dueño', () => {
	const casos = {
		'sin sesión': [{ authenticated: false, user: dueno() }],
		'sin usuario': [{ user: null }],
		'versión bloqueada': [{ user: dueno(), version_bloqueada: { direccion: 'x', motivo: 'y' } }],
		'sesión sin conexión': [{ user: dueno(), sesion_sin_conexion: { user_id: 2 } }],
		'empleado (owner_id)': [{ user: dueno({ owner_id: 2 }) }],
		'sesión de soporte': [{ user: dueno({ es_sesion_soporte: true }) }],
		'login maestro': [{ user: dueno({ es_acceso_maestro: true }) }],
		'demo por el usuario': [{ user: dueno({ es_sesion_demo: true }) }],
		'demo por el store': [{ user: dueno() }, { es_demo: true }],
	}
	Object.keys(casos).forEach(nombre => {
		assert.equal(dibujo(ver_item(armar_store(casos[nombre][0], casos[nombre][1]))) === null, true, 'No debe verse: ' + nombre)
	})
})

test('una url que no es http(s) o un año ausente no dibuja el ítem', () => {
	;['javascript:alert(1)', 'data:text/html,hola', '//comerciocity.com/recap/x', '', 'ftp://x/recap'].forEach(url => {
		assert.equal(dibujo(ver_item(armar_store({ user: dueno({ recap_anual: { year: 2026, url } }) }))) === null, true, 'url ' + url)
	})
	assert.equal(dibujo(ver_item(armar_store({ user: dueno({ recap_anual: { url: RECAP.url } }) }))) === null, true, 'sin año')
	assert.ok(dibujo(ver_item(armar_store({ user: dueno({ recap_anual: { year: 2026, url: 'http://localhost:8000/recap/x' } }) }))),
		'http también vale (ambiente local)')
})

// ---------------------------------------------------------------------------------------------------------
// CA15: enlace, pestaña nueva y ocultar tras el clic
// ---------------------------------------------------------------------------------------------------------

test('es un enlace real a pestaña nueva con noopener noreferrer (no un window.open)', () => {
	const vnode = dibujo(ver_item(armar_store({ user: dueno() })))
	assert.equal(vnode.tag, 'a')
	assert.equal(vnode.data.attrs.href, RECAP.url)
	assert.equal(vnode.data.attrs.target, '_blank')
	assert.equal(vnode.data.attrs.rel, 'noopener noreferrer')
	assert.doesNotMatch(fs.readFileSync(path.join(SRC, 'components/recap/AccesoRecap.vue'), 'utf8'), /window\.open/)
})

test('escritorio: renglón con «Tu {año}» y «Mirá tu resumen del año»; teléfono: sólo ícono con aria-label', () => {
	const escritorio = dibujo(ver_item(armar_store({ user: dueno() })))
	assert.match(texto_de(escritorio), /Tu 2026/)
	assert.match(texto_de(escritorio), /Mirá tu resumen del año/)
	const telefono = dibujo(ver_item(armar_store({ user: dueno() }), true))
	assert.equal(telefono.data.attrs['aria-label'], 'Ver tu recap 2026')
	assert.doesNotMatch(texto_de(telefono), /Mirá tu resumen del año/)
})

test('el clic no frena la navegación y oculta el ítem de los dos lugares a los 300 ms, sin recargar', () => {
	mock.timers.enable({ apis: ['setTimeout'] })
	try {
		const store = armar_store({ user: dueno() })
		const escritorio = ver_item(store)
		const telefono = ver_item(store, true)
		const evento = { preventDefault() { throw new Error('El clic no puede frenar la navegación del enlace.') }, detail: 1 }
		dibujo(escritorio).data.on.click(evento)
		mock.timers.tick(299)
		assert.ok(dibujo(escritorio), 'A los 299 ms el enlace tiene que seguir en el DOM para poder navegar.')
		mock.timers.tick(1)
		assert.equal(dibujo(escritorio) === null, true, 'Escritorio: tiene que desaparecer tras el clic.')
		assert.equal(dibujo(telefono) === null, true, 'Teléfono: lo mismo, es el mismo estado.')
		assert.equal(store.state.auth.user.recap_anual, null)
	} finally {
		mock.timers.reset()
	}
})

test('setUser del mismo usuario sin la clave no resucita el ítem; con la clave manda la que viene', () => {
	mock.timers.enable({ apis: ['setTimeout'] })
	try {
		const store = armar_store({ user: dueno() })
		const vm = ver_item(store)
		dibujo(vm).data.on.click({ detail: 1 })
		mock.timers.tick(300)
		// Un reemplazo del usuario con el modelo pelado (foto de perfil, logo): sin `recap_anual`.
		store.commit('auth/setUser', { id: 2, name: 'Fenix con foto', owner_id: null })
		assert.equal(dibujo(vm) === null, true, 'No tiene que volver con un setUser sin la clave.')
		// Otro usuario no hereda nada.
		store.commit('auth/setUser', { id: 9, name: 'Otro', owner_id: null })
		assert.equal(typeof store.state.auth.user.recap_anual, 'undefined')
		// Si el servidor manda un recap nuevo (otro ingreso), manda el que viene.
		store.commit('auth/setUser', dueno({ id: 9, recap_anual: { year: 2027, url: 'https://x.test/recap/y' } }))
		assert.match(texto_de(dibujo(vm)), /Tu 2027/)
	} finally {
		mock.timers.reset()
	}
})

test('setUser del mismo usuario sin la clave conserva el recap pendiente (no lo pierde por un reemplazo)', () => {
	const store = armar_store({ user: dueno() })
	store.commit('auth/setUser', { id: 2, name: 'Fenix con logo', owner_id: null })
	assert.deepEqual(store.state.auth.user.recap_anual, RECAP)
})

// ---------------------------------------------------------------------------------------------------------
// CA14: lugar en la barra
// ---------------------------------------------------------------------------------------------------------

/**
 * Busca en el AST del template de nav/Index.vue el contenido de una ranura con nombre.
 *
 * @param {string} nombre `nav_top` o `nav_top_mobile`.
 * @returns {object[]} Los elementos hijos (sin textos en blanco) de la ranura.
 */
function hijos_de_ranura(nombre) {
	const sfc = compiler.parseComponent(fs.readFileSync(path.join(SRC, 'components/nav/Index.vue'), 'utf8'))
	const ast = compiler.compile(sfc.template.content, { whitespace: 'condense' }).ast
	let encontrado = null
	const visitar = nodo => {
		if (!nodo || encontrado) return
		if (nodo.slotTarget === '"' + nombre + '"') {
			encontrado = nodo
			return
		}
		;(nodo.children || []).forEach(visitar)
		Object.keys(nodo.scopedSlots || {}).forEach(clave => visitar(nodo.scopedSlots[clave]))
	}
	visitar(ast)
	assert.ok(encontrado, 'No encontré la ranura ' + nombre + ' en nav/Index.vue')
	return encontrado.children.filter(nodo => nodo.type === 1)
}

test('el ítem es lo primero de #nav_top (escritorio y menú del teléfono)', () => {
	const hijos = hijos_de_ranura('nav_top')
	assert.equal(hijos[0].tag, 'acceso-recap')
	assert.equal(hijos[0].attrsMap.movil, undefined, 'En #nav_top va la versión de renglón, no la compacta.')
	assert.ok(hijos.some(h => h.tag === 'acceso-agentes'), '«Agentes» sigue en su lugar, después del recap.')
})

test('el ítem es lo primero de #nav_top_mobile, con movil, antes del aviso de Robotito y de Agentes', () => {
	const hijos = hijos_de_ranura('nav_top_mobile')
	assert.equal(hijos[0].tag, 'acceso-recap')
	assert.notEqual(hijos[0].attrsMap.movil, undefined, 'La cabecera del teléfono usa la versión compacta (movil).')
	assert.ok(hijos.some(h => h.tag === 'acceso-agentes'))
})

test('nav/Index.vue registra el componente', () => {
	const nav = cargar('components/nav/Index.vue', {
		'@/components/prueba/primer-recorrido': {},
		'@/components/robotito-soporte/Anfitrion': {},
	}).default
	assert.equal(typeof nav.components.AccesoRecap, 'function')
})

// ---------------------------------------------------------------------------------------------------------
// Reglas del repo
// ---------------------------------------------------------------------------------------------------------

test('el componente respeta las reglas: sin async/await, SASS sólo con tabs, sin tocar common-vue', () => {
	const fuente = fs.readFileSync(path.join(SRC, 'components/recap/AccesoRecap.vue'), 'utf8')
	assert.doesNotMatch(fuente, /\basync\b|\bawait\b/)
	const sass = (fuente.match(/<style[^>]*lang="sass"[^>]*>([\s\S]*?)<\/style>/) || [])[1] || ''
	assert.ok(sass.trim().length > 0, 'Tiene que traer su estilo en SASS.')
	sass.split('\n').forEach(linea => assert.doesNotMatch(linea, /^ +/, 'SASS con tabs, no espacios: «' + linea + '»'))
	assert.match(fuente, /prefers-reduced-motion/, 'La entrada animada se anula con prefers-reduced-motion.')
})
