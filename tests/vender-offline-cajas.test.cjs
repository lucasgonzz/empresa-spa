// Misión vender-offline-cajas: tests de aceptación (CA1 a CA17 del PLAN.md, §6).
//
// Tres frentes:
//   A. La copia de catálogos del equipo se mantiene al día mientras se trabaja (CA1 a CA6): el plugin de
//      src/offline/sesion_sin_conexion.js con un store y una base (IndexedDB) simulados.
//   B. Vender sin conexión con la caja cerrada (CA7 a CA11): las funciones y mixins reales.
//   C. La venta que el servidor rechaza porque la caja está cerrada espera sola (CA12 a CA17): la subida real
//      (src/offline/sync_sales.js) con la API simulada, y el observador de cajas de src/offline/index.js dentro
//      de una instancia real de Vue con un Vuex real.
//
// Los timers van con mock.timers de node:test (nada espera de verdad). Cada módulo se carga dentro del test que
// lo usa: si falta una función, falla ese test y no el archivo entero.
// Ejecutar con: node --test tests/vender-offline-cajas.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const MINUTO = 60 * 1000
/** Reloj fijo de los tests que mockean Date: 21/12/2026, 21:00 UTC. */
const AHORA = Date.UTC(2026, 11, 21, 21, 0, 0)

/**
 * Deja correr las promesas pendientes (cadenas de .then de la base y de la API simuladas). setImmediate no se
 * mockea: solo se mockean setTimeout, setInterval y Date.
 *
 * @returns {Promise<void>}
 */
async function vaciar() {
	for (let i = 0; i < 8; i++) {
		await new Promise(resolver => setImmediate(resolver))
	}
}

// =====================================================================================================
// A. La copia al día: plugin_de_sesion_sin_conexion
// =====================================================================================================

/**
 * Una tabla `meta` de IndexedDB en memoria, con lo que usa sesion_sin_conexion.js (y la transacción `rw` que pide
 * el plan). Anota cada intento de escritura para poder contarlos.
 *
 * @param {Object} inicial Registros iniciales por clave (`{clave: valor}`).
 * @returns {Object} La base falsa. `registros` es el Map real; `escrituras` lista cada put/bulkPut con sus claves.
 */
function base_meta_en_memoria(inicial) {
	const registros = new Map()
	Object.keys(inicial || {}).forEach(clave => registros.set(clave, JSON.parse(JSON.stringify(inicial[clave]))))
	const base = {
		registros,
		/** Cada put/bulkPut: `{claves: [...]}`. */
		escrituras: [],
		/** Cantidad de transacciones abiertas. */
		transacciones: 0,
		/** Si es true, toda escritura (y la transacción) rechaza, como una cuota llena. */
		fallar: false,
		/** Claves de los registros que empiezan con un prefijo. */
		claves_con_prefijo: prefijo => Array.from(registros.keys()).filter(clave => clave.indexOf(prefijo) === 0),
		/** Valor guardado de una clave (o undefined). */
		valor: clave => registros.has(clave) ? registros.get(clave).value : undefined,
		meta: {
			get: clave => Promise.resolve(registros.get(clave)),
			put(registro) {
				base.escrituras.push({ claves: [registro.key] })
				if (base.fallar) {
					return Promise.reject(new Error('QuotaExceededError'))
				}
				registros.set(registro.key, JSON.parse(JSON.stringify(registro)))
				return Promise.resolve(registro.key)
			},
			bulkPut(lista) {
				base.escrituras.push({ claves: lista.map(r => r.key) })
				if (base.fallar) {
					return Promise.reject(new Error('QuotaExceededError'))
				}
				lista.forEach(registro => registros.set(registro.key, JSON.parse(JSON.stringify(registro))))
				return Promise.resolve()
			},
			delete(clave) {
				registros.delete(clave)
				return Promise.resolve()
			},
			where: () => ({
				startsWith: prefijo => ({
					toArray: () => Promise.resolve(base.claves_con_prefijo(prefijo).map(clave => registros.get(clave))),
					delete() {
						base.claves_con_prefijo(prefijo).forEach(clave => registros.delete(clave))
						return Promise.resolve()
					},
				}),
			}),
		},
		/** db.transaction('rw', db.meta, () => ...): corre la función y devuelve su promesa. */
		transaction(...argumentos) {
			base.transacciones++
			if (base.fallar) {
				return Promise.reject(new Error('QuotaExceededError'))
			}
			const funcion = argumentos[argumentos.length - 1]
			return Promise.resolve().then(funcion)
		},
	}
	return base
}

/**
 * Un store de Vuex mínimo: aplica las mutaciones que usan los tests (igual que __base_store.js) y avisa a los
 * suscriptores con (mutación, estado), que es lo que recibe un plugin.
 *
 * @param {Object} estado Estado inicial.
 * @returns {{state: Object, commit: Function, subscribe: Function}}
 */
function store_falso(estado) {
	const suscriptores = []
	const store = {
		state: estado,
		subscribe: funcion => { suscriptores.push(funcion) },
		commit(tipo, payload) {
			const [modulo, mutacion] = tipo.split('/')
			const parte = estado[modulo]
			if (mutacion === 'setUser') {
				parte.user = payload
			} else if (mutacion === 'setAuthenticated') {
				parte.authenticated = payload
			} else if (mutacion === 'setModels') {
				// Igual que el store real: un valor vacío deja el catálogo en [].
				parte.models = payload ? payload : []
			} else if (mutacion === 'addModels') {
				parte.models = parte.models.concat(payload)
			} else if (mutacion === 'add') {
				const indice = parte.models.findIndex(fila => fila.id == payload.id)
				if (indice === -1) {
					parte.models.unshift(payload)
				} else {
					parte.models.splice(indice, 1, payload)
				}
			}
			suscriptores.forEach(funcion => funcion({ type: tipo, payload: payload }, estado))
		},
	}
	return store
}

/** Usuario dueño con el modo sin conexión prendido: puede guardar su sesión. */
const USUARIO_DUENO = { id: 7, owner_id: null, sync_offline_articles: 1 }

/**
 * Arma el escenario del plugin: la base con la sesión guardada, el store y el plugin real ya instalado.
 *
 * @param {Object} [opciones] `{user, auth: {...}, descargas: {...}, sin_sesion_guardada, sesion_de}`.
 * @returns {Object} `{base, store, state}`.
 */
function escenario_del_plugin(opciones) {
	opciones = opciones || {}
	const usuario = opciones.user || USUARIO_DUENO
	const inicial = {}
	if (!opciones.sin_sesion_guardada) {
		inicial.sesion_sin_conexion = { key: 'sesion_sin_conexion', value: { user: { id: opciones.sesion_de || usuario.id }, guardada_at: '2026-12-20T10:00:00.000Z' } }
	}
	const base = base_meta_en_memoria(inicial)
	const modulo = cargar('offline/sesion_sin_conexion.js', { './db': { __esModule: true, default: base } })
	const state = {
		auth: Object.assign({ user: usuario, authenticated: true, online: true, sesion_sin_conexion: false }, opciones.auth || {}),
		download_resources: Object.assign({ catalogos_del_equipo: false }, opciones.descargas || {}),
		caja: { models: [], loading: false },
		current_acount_payment_method: { models: [], loading: false },
		discount: { models: [], loading: false },
		surchage: { models: [], loading: false },
		article: { models: [], loading: false },
	}
	const store = store_falso(state)
	modulo.plugin_de_sesion_sin_conexion(store)
	return { base, store, state, modulo }
}

/**
 * Commitea una mutación y deja correr los 2 segundos del timer y las promesas de la base.
 *
 * @param {Object} t Contexto del test (para t.mock.timers).
 * @param {Object} esc Escenario.
 * @param {String} tipo Mutación `modelo/mutación`.
 * @param {*} payload
 * @returns {Promise<void>}
 */
async function commit_y_esperar(t, esc, tipo, payload) {
	esc.store.commit(tipo, payload)
	t.mock.timers.tick(2000)
	await vaciar()
}

/**
 * Los modelos de la copia de un catálogo, con un mensaje claro si la copia no existe.
 *
 * @param {Object} base Base falsa.
 * @param {String} modelo Nombre del modelo.
 * @returns {Array}
 */
function copia_de(base, modelo) {
	const valor = base.valor('catalogo:' + modelo)
	assert.ok(valor, 'la copia de "' + modelo + '" tendría que existir en el equipo')
	return valor.models
}

/** Cantidad de escrituras que tocaron la clave de un catálogo. */
function escrituras_de(base, modelo) {
	return base.escrituras.filter(e => e.claves.indexOf('catalogo:' + modelo) !== -1).length
}

test('CA1: abrir una caja deja la copia con abierta 1 a los 2 s, y diez commits seguidos son una sola escritura de lo tocado', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })
	const esc = escenario_del_plugin()

	// Un solo cambio: nada se escribe antes de los 2 s, y a los 2 s la copia trae la caja abierta.
	esc.store.commit('caja/add', { id: 1, name: 'Efectivo', abierta: 1 })
	t.mock.timers.tick(1999)
	await vaciar()
	assert.equal(esc.base.escrituras.length, 0, 'antes de los 2 s no se escribe nada')
	t.mock.timers.tick(1)
	await vaciar()
	assert.equal(escrituras_de(esc.base, 'caja'), 1)
	assert.equal(copia_de(esc.base, 'caja')[0].abierta, 1, 'la copia lleva la caja abierta')

	// Diez commits dentro de la ventana de 2 s (más uno a otro catálogo): UNA escritura de la caja y sólo de lo tocado.
	esc.base.escrituras.length = 0
	for (let i = 2; i <= 11; i++) {
		esc.store.commit('caja/add', { id: i, name: 'Caja ' + i, abierta: 1 })
		t.mock.timers.tick(150)
	}
	esc.store.commit('current_acount_payment_method/setModels', [{ id: 3, name: 'Transferencia' }])
	t.mock.timers.tick(2000)
	await vaciar()
	assert.equal(escrituras_de(esc.base, 'caja'), 1, 'diez commits = una escritura de la caja')
	assert.equal(escrituras_de(esc.base, 'current_acount_payment_method'), 1)
	assert.equal(escrituras_de(esc.base, 'discount'), 0, 'los catálogos que no se tocaron no se reescriben')
	assert.equal(copia_de(esc.base, 'caja').length, 11)
})

test('CA2: sin los guardas (sesión restaurada, catálogos del equipo, soporte, modo apagado, otro modelo) no se escribe nada', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })

	// Control: con una sesión normal el mismo commit SÍ escribe (si esto falla, la copia en vivo no existe).
	const control = escenario_del_plugin()
	await commit_y_esperar(t, control, 'caja/add', { id: 1, abierta: 1 })
	assert.equal(escrituras_de(control.base, 'caja'), 1, 'control: la sesión normal escribe')

	const casos = [
		['con la sesión restaurada del equipo', { auth: { sesion_sin_conexion: true } }],
		['con es_sesion_soporte', { user: Object.assign({}, USUARIO_DUENO, { es_sesion_soporte: true }) }],
		['con skip_offline_articles_sync', { user: Object.assign({}, USUARIO_DUENO, { skip_offline_articles_sync: true }) }],
		['con el modo sin conexión apagado', { user: Object.assign({}, USUARIO_DUENO, { sync_offline_articles: 0 }) }],
	]
	for (const [descripcion, opciones] of casos) {
		const esc = escenario_del_plugin(opciones)
		await commit_y_esperar(t, esc, 'caja/add', { id: 1, abierta: 1 })
		assert.equal(esc.base.escrituras.length, 0, 'no escribe ' + descripcion)
	}

	// `catalogos_del_equipo` se prende DESPUÉS de los commits de la restauración: hay que mirarlo al vencer el timer.
	const restaurando = escenario_del_plugin()
	restaurando.store.commit('caja/setModels', [{ id: 1, abierta: 0 }])
	restaurando.state.download_resources.catalogos_del_equipo = true
	t.mock.timers.tick(2000)
	await vaciar()
	assert.equal(restaurando.base.escrituras.length, 0, 'con catalogos_del_equipo prendido al vencer el timer no escribe')

	// Un artículo (tabla propia) y un modelo que no es catálogo no escriben.
	const otros = escenario_del_plugin()
	otros.state.otro_modelo = { models: [], loading: false }
	otros.store.commit('article/add', { id: 5, name: 'Un artículo' })
	otros.store.commit('otro_modelo/add', { id: 9 })
	t.mock.timers.tick(2000)
	await vaciar()
	assert.equal(otros.base.escrituras.length, 0, 'article/add y un modelo fuera de la lista no escriben')
})

test('CA3: cerrar sesión con una escritura pendiente no recrea la copia; tampoco si otra pestaña la borró o es de otro usuario', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })

	// a) Cerrar sesión con la escritura pendiente.
	const cierre = escenario_del_plugin()
	await commit_y_esperar(t, cierre, 'caja/add', { id: 1, abierta: 1 })
	assert.equal(escrituras_de(cierre.base, 'caja'), 1, 'control: la copia en vivo funciona')
	cierre.store.commit('caja/add', { id: 2, abierta: 1 })
	cierre.store.commit('auth/setUser', null)
	t.mock.timers.tick(2000)
	await vaciar()
	assert.equal(cierre.base.claves_con_prefijo('catalogo:').length, 0, 'al cerrar sesión no queda ningún catálogo')
	assert.equal(cierre.base.registros.has('sesion_sin_conexion'), false)
	assert.equal(escrituras_de(cierre.base, 'caja'), 1, 'la escritura pendiente se canceló: no hubo una segunda')

	// b) Otra pestaña cerró sesión (borró la sesión y los catálogos) mientras esta tenía la escritura pendiente.
	const otra_pestana = escenario_del_plugin()
	await commit_y_esperar(t, otra_pestana, 'caja/add', { id: 1, abierta: 1 })
	assert.equal(escrituras_de(otra_pestana.base, 'caja'), 1, 'control: la copia en vivo funciona')
	otra_pestana.store.commit('caja/add', { id: 2, abierta: 1 })
	otra_pestana.base.registros.clear()
	t.mock.timers.tick(2000)
	await vaciar()
	assert.equal(otra_pestana.base.registros.size, 0, 'no se recrea nada si la sesión guardada ya no existe')

	// c) La sesión guardada es de otro usuario (entró otra persona en esta computadora).
	const otro_usuario = escenario_del_plugin({ sesion_de: 99 })
	await commit_y_esperar(t, otro_usuario, 'caja/add', { id: 1, abierta: 1 })
	assert.equal(otro_usuario.base.claves_con_prefijo('catalogo:').length, 0, 'no pisa la copia de otro usuario')
})

test('CA4: setModels(undefined) no toca la copia; un setModels [] del servidor sí la deja vacía; el guardado del arranque no manda vacíos', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })
	const esc = escenario_del_plugin()
	await commit_y_esperar(t, esc, 'caja/setModels', [{ id: 1, abierta: 1 }])
	assert.deepEqual(copia_de(esc.base, 'caja'), [{ id: 1, abierta: 1 }], 'control: una respuesta buena se guarda')

	// Una respuesta rota (setModels(undefined)) deja el store en [] pero NO pisa la copia buena.
	await commit_y_esperar(t, esc, 'caja/setModels', undefined)
	assert.deepEqual(copia_de(esc.base, 'caja'), [{ id: 1, abierta: 1 }], 'la copia buena sigue ahí')

	// Un vacío confirmado por el servidor (array vacío) sí es la verdad nueva.
	await commit_y_esperar(t, esc, 'caja/setModels', [])
	assert.deepEqual(copia_de(esc.base, 'caja'), [], 'un setModels [] del servidor deja la copia vacía')

	// El guardado completo del arranque (download-resources) no manda los catálogos vacíos.
	const recibidos = []
	const panel = cargar('common-vue/components/download-resources/Index.vue', {
		'@/common-vue/helpers/dynamic_column_dependencies_status': { __esModule: true, mark_dynamic_dependency_ready() {} },
		'@/common-vue/helpers/column_preferences_helper': { __esModule: true, reconcile_article_dynamic_columns_if_needed() {} },
		'@/common-vue/helpers/ejecutar_con_tope': { __esModule: true, ejecutar_con_tope() {} },
		'@/offline/sesion_sin_conexion': {
			__esModule: true,
			guardar_catalogos: catalogos => { recibidos.push(catalogos); return Promise.resolve() },
			leer_catalogos: () => Promise.resolve([]),
			puede_guardar_sesion: () => true,
		},
	}).default
	const contexto = {
		user: USUARIO_DUENO,
		models_to_download: [{ model_name: 'caja' }, { model_name: 'payment_method' }, { model_name: 'discount' }],
		$store: { state: { caja: { models: [] }, payment_method: { models: [{ id: 1, name: 'Efectivo' }] }, discount: { models: [] } } },
	}
	await panel.methods.guardar_catalogos_en_el_equipo.call(contexto)
	const nombres = []
	recibidos.forEach(lista => lista.forEach(catalogo => nombres.push(catalogo.model_name)))
	assert.deepEqual(nombres, ['payment_method'], 'sólo viaja el catálogo con datos; los vacíos no pisan la copia')
})

test('CA5: si IndexedDB falla al escribir, el commit no se rompe y no hay promesa sin atrapar', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })
	const esc = escenario_del_plugin()
	esc.base.fallar = true
	const sin_atrapar = []
	const escuchar = motivo => sin_atrapar.push(motivo)
	process.on('unhandledRejection', escuchar)
	const registro_de_consola = console.log
	console.log = () => {}
	try {
		assert.doesNotThrow(() => esc.store.commit('caja/add', { id: 1, abierta: 1 }), 'el commit no se rompe')
		t.mock.timers.tick(2000)
		await vaciar()
	} finally {
		console.log = registro_de_consola
		process.off('unhandledRejection', escuchar)
	}
	assert.ok(esc.base.escrituras.length + esc.base.transacciones >= 1, 'se intentó escribir la copia (la funcionalidad existe)')
	assert.deepEqual(sin_atrapar, [], 'ningún rechazo quedó sin atrapar')
})

test('CA6: la copia no trae el descuento borrado y lleva el porcentaje vigente; el store queda igual', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] })
	const esc = escenario_del_plugin()
	// Venta en edición: el descuento 1 está borrado en el catálogo y la venta lo agregó; el 2 tiene el 5 % histórico
	// de la venta y guardó el vigente (10 %) en updated_percentage.
	esc.state.discount.models = [
		{ id: 1, name: 'Borrado', percentage: 20, deleted_at: '2026-11-01 10:00:00' },
		{ id: 2, name: 'Vigente', percentage: 5, updated_percentage: 10, deleted_at: null },
		{ id: 3, name: 'Normal', percentage: 7, updated_percentage: null },
	]
	esc.state.surchage.models = [
		{ id: 8, name: 'Recargo', percentage: 4, updated_percentage: 12 },
		{ id: 9, name: 'Recargo borrado', percentage: 1, deleted_at: '2026-10-10 10:00:00' },
	]
	const antes = JSON.parse(JSON.stringify({ d: esc.state.discount.models, s: esc.state.surchage.models }))
	esc.store.commit('discount/addModels', [])
	esc.store.commit('surchage/addModels', [])
	t.mock.timers.tick(2000)
	await vaciar()

	const descuentos = copia_de(esc.base, 'discount')
	assert.deepEqual(descuentos.map(d => d.id), [2, 3], 'el descuento borrado no va a la copia')
	assert.equal(descuentos[0].percentage, 10, 'lleva el porcentaje vigente')
	assert.equal(descuentos[0].updated_percentage, null)
	assert.equal(descuentos[1].percentage, 7)
	const recargos = copia_de(esc.base, 'surchage')
	assert.deepEqual(recargos.map(r => r.id), [8], 'lo mismo con los recargos')
	assert.equal(recargos[0].percentage, 12)
	assert.equal(recargos[0].updated_percentage, null)
	assert.deepEqual({ d: esc.state.discount.models, s: esc.state.surchage.models }, antes, 'el store en memoria no se muta')
})

// =====================================================================================================
// B. Vender con la caja cerrada, sólo sin conexión
// =====================================================================================================

const SUCURSAL_A = 1
const SUCURSAL_B = 2
const ADMIN = { id: 1, owner_id: 99, admin_access: 1, permissions: [] }
const EMPLEADO = { id: 2, owner_id: 99, admin_access: 0, permissions: [] }

/** Una caja de la sucursal A, moneda 1, abierta salvo que se diga otra cosa. */
function una_caja(id, extra) {
	return Object.assign({ id: id, name: 'Caja ' + id, abierta: 1, moneda_id: 1, address_id: SUCURSAL_A, addresses: [], users: [] }, extra || {})
}

/** Opciones del selector: admin, sucursal A, moneda 1, sin multiempresa. */
function opciones_del_selector(extra) {
	return Object.assign({ address_id: SUCURSAL_A, moneda_id: 1, user: ADMIN, addresses: [], multiempresa: false }, extra || {})
}

test('CA7: cajas_para_el_selector sin la opción sólo ofrece abiertas; con incluir_cerradas suma las cerradas detrás y sigue filtrando', () => {
	const { cajas_para_el_selector } = cargar('utils/sucursales_de_caja.js')
	const cajas = [
		una_caja(1, { abierta: 0 }),
		una_caja(2),
		una_caja(3, { abierta: 0, address_id: SUCURSAL_B }),
		una_caja(4, { abierta: 0, moneda_id: 2 }),
		una_caja(5, { abierta: 0, users: [{ id: 77 }] }),
		una_caja(6, { abierta: 0 }),
	]
	const ids = lista => lista.map(caja => caja.id)

	// Sin la opción: idéntico a hoy (sólo la abierta).
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones_del_selector())), [2])
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones_del_selector({ incluir_cerradas: false }))), [2])

	// Con la opción: las abiertas primero, después las cerradas; otra sucursal, otra moneda y las que el empleado no opera quedan afuera.
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones_del_selector({ incluir_cerradas: true }))), [2, 1, 5, 6], 'el administrador no ve la 3 (otra sucursal) ni la 4 (otra moneda)')
	assert.deepEqual(ids(cajas_para_el_selector(cajas, opciones_del_selector({ incluir_cerradas: true, user: EMPLEADO }))), [2, 1, 6], 'el empleado que no está en la lista no opera la 5')
})

/**
 * El `this` de get_caja_options: el mixin real de generals.js con un store mínimo.
 *
 * @param {Array} cajas Catálogo de cajas.
 * @param {Boolean} online Valor de auth.online.
 * @returns {Object}
 */
function contexto_de_opciones(cajas, online) {
	const generals = cargar('mixins/generals.js', { moment: { __esModule: true, default: () => ({}) } }).default
	return Object.assign({}, generals.methods, {
		$store: { state: { caja: { models: cajas }, address: { models: [{ id: SUCURSAL_A, street: 'Centro' }] }, auth: { online: online } } },
		user: ADMIN,
		hasExtencion: () => false,
	})
}

test('CA8: get_caja_options sin red y con regla vender agrega " (cerrada)"; con red o con regla tesorería no ofrece cerradas', () => {
	const cajas = [una_caja(1, { abierta: 0, name: 'Efectivo' }), una_caja(2, { name: 'Banco' })]

	// Sin red, regla vender: la abierta primero, la cerrada marcada.
	const sin_red = contexto_de_opciones(cajas, false).get_caja_options(null, SUCURSAL_A, 1)
	const textos = sin_red.map(opcion => opcion.text)
	assert.equal(sin_red.length, 3, 'Seleccione caja + las dos')
	assert.match(textos[1], /^Banco/)
	assert.match(textos[2], /Efectivo.*\(cerrada\)/)
	assert.equal(sin_red[2].cerrada, true)
	assert.ok(!sin_red[1].cerrada, 'la abierta no lleva la marca')
	assert.equal(textos[1].indexOf('(cerrada)'), -1)

	// Con red: sólo la abierta (como hoy).
	const con_red = contexto_de_opciones(cajas, true).get_caja_options(null, SUCURSAL_A, 1)
	assert.deepEqual(con_red.map(opcion => opcion.value), [0, 2])

	// Sin red pero con la regla de tesorería (gastos, transferencias): tampoco cerradas.
	const tesoreria = contexto_de_opciones(cajas, false).get_caja_options(null, SUCURSAL_A, 1, 'tesoreria')
	assert.deepEqual(tesoreria.map(opcion => opcion.value), [0, 2])
})

/**
 * El `this` de check_cajas(): los métodos del mixin real de chequeos y los computed que usa, con un store mínimo.
 *
 * @param {Object} datos `{online, cajas, caja_id, selected_payment_methods, address_id}`.
 * @returns {{vm: Object, avisos: Array}} `avisos` lleva `[tipo, mensaje]` de cada toast.
 */
function contexto_de_check_cajas(datos) {
	const mixin = cargar('mixins/vender/guardar_venta/chequeos/cajas.js').default
	const avisos = []
	const vm = Object.assign({}, mixin.methods, {
		$store: {
			state: {
				auth: { online: datos.online },
				caja: { models: datos.cajas },
				address: { models: [{ id: SUCURSAL_A, street: 'Centro' }, { id: SUCURSAL_B, street: 'Gofrado' }] },
				current_acount_payment_method: { models: [{ id: 1, name: 'Efectivo' }, { id: 2, name: 'Tarjeta' }] },
				vender: {
					client: null,
					omitir_en_cuenta_corriente: 0,
					caja_id: datos.caja_id || 0,
					address_id: datos.address_id || SUCURSAL_A,
					selected_payment_methods: datos.selected_payment_methods || [],
				},
			},
		},
		$toast: {
			error: (mensaje) => avisos.push(['error', mensaje]),
			warning: (mensaje) => avisos.push(['warning', mensaje]),
			success: (mensaje) => avisos.push(['success', mensaje]),
		},
		$route: { name: 'vender' },
		$router: { push() {} },
		can: () => false,
		// Lo declara otro mixin de Vender (chequeos de sucursal): acá la sucursal siempre está elegida.
		falta_sucursal_de_la_venta: () => false,
	})
	// Los computed del mixin y el global `cajas_abiertas` (mixins/model_functions.js).
	Object.keys(mixin.computed).forEach(nombre => {
		Object.defineProperty(vm, nombre, { get: () => mixin.computed[nombre].call(vm) })
	})
	Object.defineProperty(vm, 'cajas_abiertas', { get: () => vm.cajas.filter(caja => caja.abierta) })
	return { vm, avisos }
}

test('CA9: sin red, con todas las cajas cerradas y una elegida, check_cajas deja pasar con un aviso que nombra la caja', () => {
	const { vm, avisos } = contexto_de_check_cajas({ online: false, cajas: [una_caja(1, { abierta: 0, name: 'Efectivo' })], caja_id: 1 })
	assert.equal(vm.check_cajas(), true)
	const warnings = avisos.filter(a => a[0] === 'warning')
	assert.equal(warnings.length, 1)
	assert.match(warnings[0][1], /Efectivo/)
	assert.match(warnings[0][1], /cerrada/)
	assert.equal(avisos.filter(a => a[0] === 'error').length, 0, 'no frena con un error')
})

test('CA9: sin red, la caja elegida cerrada entre una abierta y otra cerrada también deja pasar con aviso', () => {
	const cajas = [una_caja(1, { abierta: 0, name: 'Efectivo' }), una_caja(2, { name: 'Banco' })]
	const { vm, avisos } = contexto_de_check_cajas({ online: false, cajas: cajas, caja_id: 1 })
	assert.equal(vm.check_cajas(), true)
	assert.equal(avisos.filter(a => a[0] === 'warning').length, 1)
})

test('CA9: sin red sigue exigiendo una caja elegida (todas cerradas y ninguna elegida frena)', () => {
	const { vm, avisos } = contexto_de_check_cajas({ online: false, cajas: [una_caja(1, { abierta: 0 })], caja_id: 0 })
	assert.equal(vm.check_cajas(), false)
	assert.ok(avisos.some(a => a[0] === 'error'), 'avisa que falta la caja')
})

test('CA9: sin red una caja que no existe en el catálogo frena', () => {
	const { vm } = contexto_de_check_cajas({ online: false, cajas: [una_caja(1, { abierta: 0 })], caja_id: 55 })
	assert.equal(vm.check_cajas(), false)
})

test('CA9: sin red una caja cerrada que no se usa en la sucursal de la venta frena (y no avisa que "figura cerrada")', () => {
	const restringida = una_caja(1, { abierta: 0, name: 'Solo A', address_id: SUCURSAL_A, addresses: [{ id: 9, street: 'Otra' }] })
	const { vm, avisos } = contexto_de_check_cajas({ online: false, cajas: [restringida], caja_id: 1, address_id: SUCURSAL_B })
	assert.equal(vm.check_cajas(), false)
	assert.ok(avisos.some(a => a[0] === 'error' && /no se usa en la sucursal/.test(a[1])))
})

test('CA9: sin red, un reparto con una fila en caja cerrada deja pasar con aviso', () => {
	const cajas = [una_caja(1, { abierta: 0, name: 'Efectivo' }), una_caja(2, { name: 'Banco' })]
	const reparto = [
		{ current_acount_payment_method_id: 1, caja_id: 1, amount: 100 },
		{ current_acount_payment_method_id: 2, caja_id: 2, amount: 50 },
	]
	const { vm, avisos } = contexto_de_check_cajas({ online: false, cajas: cajas, caja_id: 0, selected_payment_methods: reparto })
	assert.equal(vm.check_cajas(), true)
	const warnings = avisos.filter(a => a[0] === 'warning')
	assert.equal(warnings.length, 1)
	assert.match(warnings[0][1], /Efectivo/)
})

test('CA10: con red, todas las cajas cerradas frena con el mensaje de hoy', () => {
	const { vm, avisos } = contexto_de_check_cajas({ online: true, cajas: [una_caja(1, { abierta: 0 })], caja_id: 1 })
	assert.equal(vm.check_cajas(), false)
	assert.equal(avisos.length, 1)
	assert.equal(avisos[0][0], 'error')
	assert.match(avisos[0][1], /No hay ninguna CAJA abierta/)
})

test('CA10: con red, la caja elegida cerrada (habiendo otra abierta) frena con el mensaje de hoy', () => {
	const cajas = [una_caja(1, { abierta: 0, name: 'Efectivo' }), una_caja(2, { name: 'Banco' })]
	const { vm, avisos } = contexto_de_check_cajas({ online: true, cajas: cajas, caja_id: 1 })
	assert.equal(vm.check_cajas(), false)
	assert.equal(avisos.length, 1)
	assert.equal(avisos[0][0], 'error')
	assert.match(avisos[0][1], /La caja «Efectivo» de esta venta está cerrada/)
})

/**
 * El `this` de Caja.vue::usar_la_unica_caja_disponible: el método real, get_caja_options del mixin real y un store mínimo.
 *
 * @param {Array} cajas Catálogo de cajas.
 * @param {Boolean} online auth.online.
 * @returns {Object}
 */
function contexto_de_caja_vue(cajas, online) {
	const componente = cargar('components/vender/components/remito/header-2/payment-method-afip-information/Caja.vue').default
	const generals = cargar('mixins/generals.js', { moment: { __esModule: true, default: () => ({}) } }).default
	return Object.assign({}, generals.methods, {
		usar_la_unica_caja_disponible: componente.methods.usar_la_unica_caja_disponible,
		$store: { state: { caja: { models: cajas }, address: { models: [{ id: SUCURSAL_A, street: 'Centro' }] }, auth: { online: online } } },
		user: ADMIN,
		hasExtencion: () => false,
		necesita_caja_unica: true,
		caja_id: 0,
		caja_unica_puesta_id: 0,
		vender_payment_method_id: null,
		address_id: SUCURSAL_A,
		moneda_id: 1,
		cajas: cajas,
	})
}

test('CA11: sin red, con una caja abierta y una cerrada y sin caja por defecto, se elige sola la abierta', () => {
	const cajas = [una_caja(1, { abierta: 0, name: 'Efectivo' }), una_caja(2, { name: 'Banco' })]
	const vm = contexto_de_caja_vue(cajas, false)
	vm.usar_la_unica_caja_disponible(null)
	assert.equal(vm.caja_id, 2)
})

test('CA11: sin red, con una única caja y cerrada, se elige esa', () => {
	const vm = contexto_de_caja_vue([una_caja(1, { abierta: 0, name: 'Efectivo' })], false)
	vm.usar_la_unica_caja_disponible(null)
	assert.equal(vm.caja_id, 1)
})

test('CA11: sin red, con dos cajas cerradas y ninguna abierta no se adivina', () => {
	const vm = contexto_de_caja_vue([una_caja(1, { abierta: 0 }), una_caja(2, { abierta: 0 })], false)
	vm.usar_la_unica_caja_disponible(null)
	assert.equal(vm.caja_id, 0)
})

// =====================================================================================================
// C. Subida: la venta espera la caja, no se rechaza
// =====================================================================================================

/** Texto con el que la API dice "caja cerrada" (MovimientoCajaHelper.php:33). */
const TEXTO_CAJA_CERRADA = 'La caja Efectivo está cerrada o no tiene una apertura vigente. Abrila antes de registrar la operación.'
/** Texto de "caja sin ninguna apertura" (MovimientoCajaHelper.php:31). */
const TEXTO_CAJA_SIN_APERTURA = 'La caja Efectivo no tiene ninguna apertura registrada, asi que no puede recibir movimientos. Hay que abrirla primero.'
/** Texto del cobro al vender (CobroAlVenderHelper.php:312). */
const TEXTO_COBRO_AL_VENDER = 'Abrí la caja Efectivo antes de registrar el cobro al vender.'
/** Texto de caja fuera de la sucursal (CajaSucursalHelper.php): sigue siendo un rechazo. */
const TEXTO_CAJA_OTRA_SUCURSAL = 'La caja Efectivo no se usa en la sucursal Centro. Elegí otra caja o sumá esa sucursal en la caja, en «Sucursales adicionales donde se usa».'

/** Cuerpo de un 422 de validación de Laravel con el error en `errors.caja_id`. */
const cuerpo_caja_id = texto => ({ message: texto, errors: { caja_id: [texto] } })

/** Un error de axios con respuesta. */
const error_http = (status, data) => ({ error: { response: { status: status, data: data } } })
/** El 422 de "caja cerrada" de la API. */
const caja_cerrada = () => error_http(422, cuerpo_caja_id(TEXTO_CAJA_CERRADA))

test('CA12: is_closed_cash_box_rejection reconoce los tres mensajes de caja cerrada y nada más', () => {
	const { is_closed_cash_box_rejection } = cargar('offline/sale_save_errors.js')
	assert.equal(is_closed_cash_box_rejection(422, cuerpo_caja_id(TEXTO_CAJA_CERRADA)), true, 'caja cerrada o sin apertura vigente')
	assert.equal(is_closed_cash_box_rejection(422, cuerpo_caja_id(TEXTO_CAJA_SIN_APERTURA)), true, 'caja sin ninguna apertura')
	assert.equal(is_closed_cash_box_rejection(422, { message: TEXTO_COBRO_AL_VENDER, cobro_al_vender_invalido: true }), true, 'cobro al vender sin errors')
	assert.equal(is_closed_cash_box_rejection(422, { message: TEXTO_COBRO_AL_VENDER, cobro_al_vender_invalido: true, errors: { caja_id: [TEXTO_COBRO_AL_VENDER] } }), true, 'cobro al vender con errors')

	assert.equal(is_closed_cash_box_rejection(422, cuerpo_caja_id(TEXTO_CAJA_OTRA_SUCURSAL)), false, 'la caja que no se usa en la sucursal sigue siendo un rechazo')
	assert.equal(is_closed_cash_box_rejection(422, { message: 'El artículo X tiene una fila sin precio' }), false, 'otro 422')
	assert.equal(is_closed_cash_box_rejection(422, { message: 'x', errors: { total: ['mal'] } }), false, 'otro 422 con errors de otro campo')
	assert.equal(is_closed_cash_box_rejection(500, cuerpo_caja_id(TEXTO_CAJA_CERRADA)), false, 'un 500 no')
	assert.equal(is_closed_cash_box_rejection(422, undefined), false)
	assert.equal(is_closed_cash_box_rejection(null, null), false)
})

/**
 * Una "IndexedDB" en memoria con lo que usan sync_sales.js y el historial: `sales` y `offline_sales_history`.
 *
 * @param {Array} ventas Registros iniciales de `sales`.
 * @returns {Object} `filas` (ventas), `historial` (Map por uuid), y las tablas.
 */
function base_de_ventas(ventas) {
	const filas = ventas.map(venta => Object.assign({}, venta))
	const historial = new Map()
	return {
		filas,
		historial,
		sales: {
			toArray: () => Promise.resolve(filas.map(fila => Object.assign({}, fila))),
			update(id, campos) {
				const fila = filas.find(f => f.id === id)
				if (fila) { Object.assign(fila, campos) }
				return Promise.resolve(1)
			},
			delete(id) {
				const indice = filas.findIndex(f => f.id === id)
				if (indice >= 0) { filas.splice(indice, 1) }
				return Promise.resolve()
			},
		},
		offline_sales_history: {
			get: uuid => Promise.resolve(historial.get(uuid)),
			put(fila) { historial.set(fila.offline_uuid, JSON.parse(JSON.stringify(fila))); return Promise.resolve() },
			toArray: () => Promise.resolve(Array.from(historial.values())),
			bulkDelete: () => Promise.resolve(),
		},
	}
}

/** Una venta guardada en el equipo. */
function una_venta(id, extra) {
	return Object.assign({ id: id, offline_uuid: 'uuid-' + id, total: 100 * id, created_at: '2026-12-21T20:00:00Z', owner_id_local: 5 }, extra || {})
}

/**
 * La subida real (sync_sales.js) con la base y la API simuladas.
 *
 * @param {Array} ventas Ventas del equipo.
 * @param {Array} respuestas Cola de lo que contesta POST /sale (`{error}` rechaza; otra cosa resuelve).
 * @returns {Object} `{db, avisos, posts, subir, contexto}`.
 */
function escenario_de_subida(ventas, respuestas) {
	const db = base_de_ventas(ventas)
	const avisos = []
	const posts = []
	const modulo = cargar('offline/sync_sales.js', {
		'./db': { __esModule: true, default: db },
		'moment': { __esModule: true, default: () => ({ format: () => '21/12/2026 21:00' }) },
	})
	const contexto = Object.assign({}, modulo.default.methods, {
		$toast: {
			error: texto => avisos.push(['error', texto]),
			warning: texto => avisos.push(['warning', texto]),
			success: texto => avisos.push(['success', texto]),
		},
		$store: { commit() {} },
		$api: {
			post(url, cuerpo) {
				posts.push(JSON.parse(JSON.stringify(cuerpo)))
				const respuesta = respuestas.shift()
				return respuesta.error ? Promise.reject(respuesta.error) : Promise.resolve(respuesta)
			},
		},
		owner_id: 5,
		price: valor => String(valor),
	})
	const silenciar = console.log
	return {
		db, avisos, posts, contexto,
		/** Sube las ventas (con o sin `omitir_rechazadas`), sin el ruido de consola del módulo. */
		async subir(opciones) {
			const registro = console.log
			const registro_error = console.error
			console.log = () => {}
			console.error = () => {}
			try {
				return await contexto.subir_ventas_del_equipo(opciones)
			} finally {
				console.log = registro
				console.error = registro_error
			}
		},
		silenciar,
	}
}

const respuesta_201 = (id) => ({ status: 201, data: { model: { id: id, num: 1000 + id } } })

test('CA13: un 422 por caja cerrada deja la venta en el equipo en espera (sin rechazo), con motivo, y los campos locales no viajan', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const e = escenario_de_subida([una_venta(1)], [caja_cerrada(), caja_cerrada()])
	await e.subir({ omitir_rechazadas: true })

	assert.equal(e.db.filas.length, 1, 'la venta sigue en el equipo')
	const fila = e.db.filas[0]
	assert.ok(!fila.rechazada_at, 'no es un rechazo')
	assert.ok(fila.espera_caja_at, 'queda marcada como esperando la caja')
	assert.match(fila.espera_caja_mensaje, /Efectivo.*cerrada/, 'con el motivo que dijo el servidor')
	assert.equal(fila.espera_caja_intentos, 1)
	assert.equal(new Date(fila.reintentar_despues_de).getTime() - Date.now(), 1 * MINUTO, 'con su pausa de 1 minuto')

	// El reintento periódico respeta la pausa: no vuelve a golpear al servidor.
	await e.subir({ omitir_rechazadas: true })
	assert.equal(e.posts.length, 1, 'en pausa no hay otro POST')

	// El reintento manual / online la intenta igual, y los campos locales nunca viajan.
	await e.subir()
	assert.equal(e.posts.length, 2)
	e.posts.forEach(cuerpo => {
		;['espera_caja_at', 'espera_caja_mensaje', 'espera_caja_intentos', 'reintentar_despues_de', 'rechazada_at', 'rechazo_mensaje'].forEach(campo => {
			assert.equal(campo in cuerpo, false, campo + ' no viaja en el POST')
		})
		assert.equal(cuerpo.offline_uuid, 'uuid-1', 'siempre el mismo offline_uuid')
	})
})

test('CA13: los reintentos sucesivos esperan 1, 2, 5, 15 y 15 minutos', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const e = escenario_de_subida([una_venta(1)], [caja_cerrada(), caja_cerrada(), caja_cerrada(), caja_cerrada(), caja_cerrada()])
	const pausas = []
	for (let intento = 1; intento <= 5; intento++) {
		await e.subir()
		const fila = e.db.filas[0]
		assert.equal(fila.espera_caja_intentos, intento)
		const pausa = new Date(fila.reintentar_despues_de).getTime() - Date.now()
		pausas.push(pausa)
		t.mock.timers.tick(pausa)
	}
	assert.deepEqual(pausas, [1 * MINUTO, 2 * MINUTO, 5 * MINUTO, 15 * MINUTO, 15 * MINUTO])
})

test('CA14: tres ventas que entran a la espera en una corrida dan un solo aviso; la segunda corrida no avisa', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const respuestas = []
	for (let i = 0; i < 6; i++) { respuestas.push(caja_cerrada()) }
	const e = escenario_de_subida([una_venta(1), una_venta(2), una_venta(3)], respuestas)

	await e.subir()
	assert.equal(e.posts.length, 3)
	assert.equal(e.avisos.length, 1, 'un solo aviso por corrida')
	assert.notEqual(e.avisos[0][0], 'error', 'no es el aviso de rechazo')
	assert.match(e.avisos[0][1], /3 ventas/)
	assert.match(e.avisos[0][1], /caja/i)

	await e.subir()
	assert.equal(e.posts.length, 6)
	assert.equal(e.avisos.length, 1, 'las que ya estaban esperando no vuelven a avisar')
})

/**
 * El observador de cajas de src/offline/index.js dentro de una instancia REAL de Vue con un Vuex REAL: la venta
 * entra en espera por caja cerrada y, al abrirse la caja en el store, tiene que subir sola.
 *
 * @param {Array} ventas Ventas del equipo.
 * @param {Array} respuestas Cola de lo que contesta POST /sale.
 * @param {Array} cajas Catálogo inicial de cajas.
 * @returns {Object} `{vm, store, db, posts, destruir}`.
 */
function equipo_con_observador_de_cajas(ventas, respuestas, cajas) {
	const Vue = require('vue')
	const Vuex = require('vuex')
	Vue.use(Vuex)
	Vue.config.productionTip = false
	Vue.config.devtools = false
	const db = base_de_ventas(ventas)
	const posts = []
	const moneda = { __esModule: true, default: () => ({ format: () => '21/12/2026 21:00' }) }
	const sync_sales = cargar('offline/sync_sales.js', { './db': { __esModule: true, default: db }, 'moment': moneda })
	const mixin_de_offline = cargar('offline/index.js', {
		'@/offline/sync_articles': { __esModule: true, default: {} },
		'@/offline/sync_clients': { __esModule: true, default: {} },
		'@/offline/sync_sales': sync_sales,
		'./sync_sales': sync_sales,
		'./db': { __esModule: true, default: db },
		'./sesion_sin_conexion': { __esModule: true, borrar_sesion: () => Promise.resolve() },
		'@/utils/sku_en_cache': { __esModule: true, invalidar_indice_de_skus_en_cache() {} },
	}).default
	const store = new Vuex.Store({
		modules: {
			auth: {
				namespaced: true,
				state: { online: true, sesion_sin_conexion: false, authenticated: true, ventas_sin_subir: 0, ventas_rechazadas: 0, ventas_esperando_caja: 0 },
				mutations: {
					set_online(state, valor) { state.online = valor },
					set_ventas_sin_subir(state, valor) { state.ventas_sin_subir = valor },
					set_ventas_rechazadas(state, valor) { state.ventas_rechazadas = valor },
					set_ventas_esperando_caja(state, valor) { state.ventas_esperando_caja = valor },
				},
			},
			afip_ticket: {
				namespaced: true,
				state: { ventas_offline_para_facturar: [] },
				mutations: { set_ventas_offline_para_facturar(state, valor) { state.ventas_offline_para_facturar = valor } },
			},
			caja: {
				namespaced: true,
				state: { models: cajas },
				mutations: {
					add(state, valor) {
						const indice = state.models.findIndex(fila => fila.id == valor.id)
						if (indice === -1) { state.models.unshift(valor) } else { state.models.splice(indice, 1, valor) }
					},
					setModels(state, valor) { state.models = valor ? valor : [] },
				},
			},
		},
	})
	const avisos = []
	global.window = { addEventListener() {}, removeEventListener() {} }
	const vm = new Vue({
		mixins: [mixin_de_offline],
		store: store,
		computed: {
			authenticated() { return true },
			user() { return { id: 1 } },
			owner() { return { sync_offline_articles: 1 } },
			owner_id() { return 5 },
		},
		methods: { price(valor) { return String(valor) } },
		beforeCreate() {
			this.$toast = { error: t => avisos.push(['error', t]), warning: t => avisos.push(['warning', t]), success: t => avisos.push(['success', t]) }
			this.$api = {
				post(url, cuerpo) {
					posts.push(JSON.parse(JSON.stringify(cuerpo)))
					const respuesta = respuestas.shift()
					return respuesta.error ? Promise.reject(respuesta.error) : Promise.resolve(respuesta)
				},
			}
		},
		render: h => h('div'),
	})
	return {
		vm, store, db, posts, avisos,
		destruir() {
			vm.$destroy()
			delete global.window
		},
	}
}

test('CA15: al abrirse una caja en el store la venta en pausa se intenta enseguida y sale del equipo con su historial sincronizado', async t => {
	t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: AHORA })
	const equipo = equipo_con_observador_de_cajas(
		[una_venta(1)],
		[caja_cerrada(), respuesta_201(77)],
		[{ id: 5, name: 'Efectivo', abierta: 0 }]
	)
	const registro = console.log
	const registro_error = console.error
	console.log = () => {}
	console.error = () => {}
	try {
		// Primer intento: la caja está cerrada y la venta entra en espera.
		await equipo.vm.sync_pending_sales()
		await vaciar()
		assert.equal(equipo.posts.length, 1)
		assert.ok(equipo.db.filas[0].espera_caja_at, 'la venta quedó esperando la caja')
		assert.ok(!equipo.db.filas[0].rechazada_at)

		// El reintento periódico sigue respetando la pausa.
		equipo.vm.vigilar_conexion()
		await vaciar()
		assert.equal(equipo.posts.length, 1, 'en pausa no se reintenta sola por el reloj')

		// Se abre la caja (BtnAbrir hace caja/add): la venta se intenta enseguida, sin esperar los 15 minutos.
		equipo.store.commit('caja/add', { id: 5, name: 'Efectivo', abierta: 1 })
		await vaciar()
		assert.equal(equipo.posts.length, 2, 'al abrirse la caja se vuelve a intentar')
		assert.equal(equipo.posts[0].offline_uuid, 'uuid-1')
		assert.equal(equipo.posts[1].offline_uuid, 'uuid-1', 'mismo offline_uuid en todos los intentos')
		assert.equal(equipo.db.filas.length, 0, 'con el 201 la venta sale del equipo')
		assert.equal(equipo.db.historial.get('uuid-1').estado, 'sincronizada')

		// Una caja que ya estaba abierta y se vuelve a commitear no es una caja "nueva": no dispara otro intento.
		equipo.db.filas.push(una_venta(2, { espera_caja_at: '2026-12-21T21:00:00.000Z', espera_caja_mensaje: TEXTO_CAJA_CERRADA, espera_caja_intentos: 1, reintentar_despues_de: new Date(AHORA + 15 * MINUTO).toISOString() }))
		equipo.store.commit('caja/add', { id: 5, name: 'Efectivo', abierta: 1 })
		await vaciar()
		assert.equal(equipo.posts.length, 2, 'una caja que ya estaba abierta no dispara nada')
	} finally {
		console.log = registro
		console.error = registro_error
		equipo.destruir()
	}
})

test('CA16: una venta rechazada por caja cerrada pasa a la espera en el próximo intento', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const rechazada = una_venta(1, { rechazada_at: '2026-12-20T20:00:00.000Z', rechazo_mensaje: TEXTO_CAJA_CERRADA })
	const e = escenario_de_subida([rechazada], [caja_cerrada()])
	await e.subir()
	const fila = e.db.filas[0]
	assert.ok(!fila.rechazada_at, 'ya no figura rechazada')
	assert.ok(!fila.rechazo_mensaje, 'sin el motivo del rechazo')
	assert.ok(fila.espera_caja_at, 'pasa a esperar la caja')
	assert.equal(e.avisos.filter(a => a[0] === 'error').length, 0, 'sin el aviso de rechazo')
})

test('CA16: una venta en espera que recibe otro 422 pasa a rechazada, sin campos de espera', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const e = escenario_de_subida([una_venta(1)], [caja_cerrada(), error_http(422, { message: 'El artículo X tiene una fila sin precio' })])
	await e.subir()
	assert.ok(e.db.filas[0].espera_caja_at, 'primero espera')
	await e.subir()
	const fila = e.db.filas[0]
	assert.ok(fila.rechazada_at, 'el otro 422 es un rechazo')
	assert.match(fila.rechazo_mensaje, /sin precio/)
	assert.ok(!fila.espera_caja_at, 'sin la marca de espera')
	assert.ok(!fila.espera_caja_mensaje)
	assert.ok(!fila.espera_caja_intentos)
})

test('CA16: una venta en espera que recibe un 500 deja la espera y sigue el camino de los fallos del servidor', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const e = escenario_de_subida([una_venta(1)], [caja_cerrada(), error_http(500, { message: 'boom' })])
	await e.subir()
	assert.ok(e.db.filas[0].espera_caja_at, 'primero espera')
	await e.subir()
	const fila = e.db.filas[0]
	assert.ok(!fila.rechazada_at, 'un 5xx nunca rechaza')
	assert.equal(fila.fallos_de_servidor, 1)
	assert.ok(!fila.espera_caja_at, 'sin la marca de espera')
	assert.ok(!fila.espera_caja_mensaje)
})

test('CA17: el historial y el resumen del modal cuentan la venta como "Esperando que se abra la caja", en "Esperando subir" y no en "Rechazadas"', async t => {
	t.mock.timers.enable({ apis: ['Date'], now: AHORA })
	const { build_modal_rows, summarize_rows, estado_label } = cargar('offline/offline_sales_history.js')
	const e = escenario_de_subida([una_venta(1), una_venta(2, { rechazada_at: '2026-12-20T20:00:00.000Z', rechazo_mensaje: 'otro motivo' })], [caja_cerrada()])
	await e.subir({ solo_offline_uuids: ['uuid-1'] })

	const historial = Array.from(e.db.historial.values())
	const equipo = e.db.filas
	const filas = build_modal_rows(equipo, historial, 5)
	const esperando = filas.find(fila => fila.offline_uuid === 'uuid-1')
	assert.equal(esperando.estado, 'esperando_caja')
	assert.match(esperando.ultimo_error, /Efectivo.*cerrada/, 'lleva el motivo para mostrarlo')
	assert.equal(estado_label('esperando_caja'), 'Esperando que se abra la caja')

	const resumen = summarize_rows(filas)
	assert.equal(resumen.pendientes, 1, 'cuenta en "Esperando subir"')
	assert.equal(resumen.rechazadas, 1, 'la rechazada de verdad sigue sola en "Rechazadas"')

	// Precedencia: rechazada > esperando_caja > fallo > pendiente.
	const con_los_dos = build_modal_rows([una_venta(3, { rechazada_at: 'x', espera_caja_at: 'y', espera_caja_mensaje: 'caja' })], [], 5)
	assert.equal(con_los_dos[0].estado, 'rechazada')
	const espera_y_fallo = build_modal_rows([una_venta(4, { espera_caja_at: 'y', espera_caja_mensaje: 'caja', fallos_de_servidor: 3 })], [], 5)
	assert.equal(espera_y_fallo[0].estado, 'esperando_caja')

	// Si otra pestaña la subió y ya no está en el equipo, pasa a "sincronizada (sin detalle)" como las demás pendientes.
	e.db.filas.splice(0, e.db.filas.length)
	const subida_por_otra = build_modal_rows(e.db.filas, historial, 5).find(fila => fila.offline_uuid === 'uuid-1')
	assert.equal(subida_por_otra.estado, 'sincronizada_sin_detalle')
})

test('CA17: la fila del modal muestra el motivo de la espera con el color de los fallos', () => {
	const Vue = require('vue')
	Vue.config.productionTip = false
	const fila_del_modal = cargar('components/common/offline-mode/OfflineSaleRow.vue').default
	const fila = { offline_uuid: 'uuid-1', estado: 'esperando_caja', ultimo_error: TEXTO_CAJA_CERRADA, intentos: 1, total: 100 }
	const vm = new Vue(Object.assign({}, fila_del_modal, { propsData: { fila: fila } }))
	assert.ok(vm.detalle.indexOf(TEXTO_CAJA_CERRADA) !== -1, 'el detalle incluye el motivo')
	assert.equal(vm.clase_de_estado, 'fallo', 'usa el color de fallo, no el de rechazada')
})

test('CA17: el aviso fijo dice "Se suben solas cuando se abra la caja" si todas las que faltan esperan la caja', () => {
	const Vue = require('vue')
	const Vuex = require('vuex')
	Vue.use(Vuex)
	Vue.config.productionTip = false
	const aviso = cargar('components/common/AvisoSinConexion.vue').default

	/** Instancia del aviso con el contador de ventas sin subir y de las que esperan caja. */
	function instancia(sin_subir, esperando_caja) {
		const store = new Vuex.Store({
			modules: { auth: { namespaced: true, state: { online: true, sesion_sin_conexion: false, authenticated: true, ventas_sin_subir: sin_subir, ventas_esperando_caja: esperando_caja } } },
		})
		return new Vue(Object.assign({}, aviso, { store: store, beforeCreate() { this.$route = { name: 'vender' } } }))
	}

	assert.equal(instancia(2, 2).detalle, 'Se suben solas cuando se abra la caja')
	assert.equal(instancia(3, 1).detalle, 'Se suben solas en unos segundos', 'si falta alguna que no espera la caja, el texto de siempre')
	assert.equal(instancia(2, 0).detalle, 'Se suben solas en unos segundos')
})
