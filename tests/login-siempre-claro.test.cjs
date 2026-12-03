const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const Login = cargar('common-vue/views/Login.vue', {
	'@/common-vue/components/login/LoginForm': {},
	'@/common-vue/components/login/VinculacionNavegadorMaestro': {},
	'@/components/common/AvisoSistemaActualizando': {},
}).default
const { apply_dark_mode_class, read_stored_dark_mode, store_dark_mode } = cargar('utils/dark_mode.js')

/**
 * Prepara la clase y la preferencia que usa el arranque, sin montar el resto de la aplicación.
 */
function preparar_tema(contexto, preferencia) {
	const documento_anterior = global.document
	const ventana_anterior = global.window
	const clases = new Set()
	const almacenamiento = new Map()

	global.document = {
		documentElement: {
			classList: {
				add: clase => clases.add(clase),
				remove: clase => clases.delete(clase),
				toggle(clase, activa) {
					if (activa) {
						clases.add(clase)
					} else {
						clases.delete(clase)
					}
				},
			},
		},
	}
	global.window = {
		localStorage: {
			getItem: clave => almacenamiento.get(clave),
			setItem: (clave, valor) => almacenamiento.set(clave, valor),
		},
	}
	contexto.after(() => {
		global.document = documento_anterior
		global.window = ventana_anterior
	})

	store_dark_mode(preferencia)
	apply_dark_mode_class(read_stored_dark_mode())
	return clases
}

/**
 * Monta los hooks del login en Vue 2 con una vista vacía para aislarlos del formulario.
 */
function montar_login() {
	return new Vue({
		...Login,
		render(crear_elemento) {
			return crear_elemento('div')
		},
	}).$mount()
}

test('el login se ve claro con la preferencia oscura y salir recupera el tema elegido', contexto => {
	const clases = preparar_tema(contexto, true)
	assert.equal(clases.has('dark-mode'), true)

	const login = montar_login()
	try {
		assert.equal(clases.has('dark-mode'), false)
		assert.equal(read_stored_dark_mode(), true)
	} finally {
		login.$destroy()
	}

	assert.equal(clases.has('dark-mode'), true)
})

test('la preferencia recibida mientras se ve el login se aplica al salir', contexto => {
	const clases = preparar_tema(contexto, false)
	const login = montar_login()
	try {
		assert.equal(clases.has('dark-mode'), false)
		apply_dark_mode_class(true)
		store_dark_mode(true)
		assert.equal(clases.has('dark-mode'), false)
		assert.equal(read_stored_dark_mode(), true)
	} finally {
		login.$destroy()
	}

	assert.equal(clases.has('dark-mode'), true)
})

test('entrar de nuevo al login y salir con preferencia clara conserva el tema claro', contexto => {
	const clases = preparar_tema(contexto, true)
	montar_login().$destroy()

	apply_dark_mode_class(false)
	store_dark_mode(false)

	const login = montar_login()
	try {
		assert.equal(clases.has('dark-mode'), false)
		assert.equal(read_stored_dark_mode(), false)
	} finally {
		login.$destroy()
	}

	assert.equal(clases.has('dark-mode'), false)
})
