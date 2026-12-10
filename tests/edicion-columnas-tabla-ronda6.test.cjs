// Tests de la ronda 6 de la misión edicion-columnas-tabla (hallazgo R5-1 y nota c de .mision/REVISION-5.md).
//
// Son tests nuevos y aparte de los de aceptación y de las rondas 2 a 5 (que no se tocan). Corren en node sin
// navegador: los métodos de los .vue se extraen del fuente y se ejecutan sobre un contexto simulado con un
// store de mentira (estado + commit) que aplica las mismas mutaciones que __base_store.js.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_SESION = 'common-vue/helpers/column_editing_session.js'
const RUTA_MIXIN = 'common-vue/mixins/column_editing_table.js'
const RUTA_TABLA = 'src/common-vue/components/display/table/Index.vue'
const RUTA_BOTON = 'src/common-vue/components/view/header/props-to-show/Index.vue'

/**
 * Lee un archivo del proyecto.
 *
 * @param {string} ruta ruta relativa a la raíz
 * @returns {string}
 */
function leer(ruta) {
	return fs.readFileSync(path.join(RAIZ, ruta), 'utf8')
}

/**
 * Extrae del fuente de un .vue un método (a dos tabulaciones). Si `opcional` es true y no existe devuelve ''
 * (así un método que todavía no existe hace fallar el comportamiento y no la extracción).
 *
 * @param {string} fuente texto del .vue
 * @param {string} nombre nombre del método
 * @param {boolean} [opcional] true si puede no existir
 * @returns {string}
 */
function extraer_metodo(fuente, nombre, opcional) {
	const inicio = fuente.search(new RegExp('\\n\\t\\t' + nombre + '\\([^)]*\\) \\{'))
	if (inicio === -1 && opcional) {
		return ''
	}
	assert.ok(inicio !== -1, 'No se encontró el método ' + nombre)
	const apertura = fuente.indexOf('{', inicio)
	let nivel = 0
	let fin = apertura
	for (let i = apertura; i < fuente.length; i++) {
		if (fuente[i] === '{') {
			nivel++
		} else if (fuente[i] === '}') {
			nivel--
			if (nivel === 0) {
				fin = i
				break
			}
		}
	}
	return fuente.slice(inicio + 1, fin + 1).trim()
}

/**
 * Arma el cuerpo `({ metodo_a, metodo_b })` con los métodos pedidos (los opcionales ausentes se omiten).
 *
 * @param {string} fuente texto del .vue
 * @param {string[]} nombres métodos obligatorios
 * @param {string[]} opcionales métodos que pueden no existir
 * @returns {string}
 */
function cuerpo_metodos(fuente, nombres, opcionales) {
	const textos = nombres.map(function (nombre) { return extraer_metodo(fuente, nombre) })
	;(opcionales || []).forEach(function (nombre) {
		const texto = extraer_metodo(fuente, nombre, true)
		if (texto) {
			textos.push(texto)
		}
	})
	return 'return ({' + textos.join(',') + '})'
}

/** Módulo de sesión real con Vue de mentira (observable = el mismo objeto). */
function cargar_sesion() {
	const vue_falso = {
		__esModule: true,
		default: {
			observable: function (objeto) { return objeto },
			set: function (objeto, clave, valor) { objeto[clave] = valor },
			delete: function (objeto, clave) { delete objeto[clave] },
		},
	}
	return cargar(RUTA_SESION, { vue: vue_falso })
}

/**
 * Store de mentira con un módulo (article), el caché global de preferencias y las mutaciones de __base_store.js.
 *
 * @param {Array} props_to_show columnas que el módulo tiene aplicadas al empezar
 * @param {boolean} cache_cargado valor de table_column_preference.loaded
 * @returns {{state: object, commit: Function, commits: Array, dispatch: Function, dispatches: Array}}
 */
function crear_store(props_to_show, cache_cargado) {
	const commits = []
	const dispatches = []
	const store = {
		state: {
			article: { props_to_show: props_to_show, props_to_show_por_ambito: {} },
			table_column_preference: { loaded: cache_cargado },
		},
		commits: commits,
		dispatches: dispatches,
		commit: function (nombre, valor) {
			commits.push([nombre, valor])
			if (nombre === 'article/set_props_to_show') {
				store.state.article.props_to_show = valor
			} else if (nombre === 'article/set_props_to_show_por_ambito') {
				store.state.article.props_to_show_por_ambito = Object.assign({}, store.state.article.props_to_show_por_ambito, { [valor.ambito]: valor.props })
			}
		},
		dispatch: function (nombre) {
			dispatches.push(nombre)
			return Promise.resolve()
		},
	}
	return store
}

/**
 * Arranque de preferencias de mentira que respeta las condiciones del real
 * (bootstrap_module_column_preferences_if_needed): no hace nada si el módulo ya tiene columnas o si el caché
 * de preferencias está frío; si no, aplica la preferencia guardada (o las de fábrica si no hay).
 *
 * @param {object|null} guardadas { table: [...props], table_<ambito>: [...] } o null si no hay preferencia guardada
 * @returns {Function}
 */
function arranque_de_mentira(guardadas) {
	return function (store, model_name, preference_type) {
		const match = /^table_([a-z0-9_]+)$/.exec(preference_type)
		const ambito = match ? match[1] : null
		const estado = store.state[model_name]
		const actuales = ambito ? estado.props_to_show_por_ambito[ambito] : estado.props_to_show
		if (Array.isArray(actuales) && actuales.length > 0) {
			return false
		}
		if (!store.state.table_column_preference.loaded) {
			return false
		}
		const props = (guardadas && guardadas[preference_type]) || [{ key: 'de_fabrica' }]
		if (ambito) {
			store.commit(model_name + '/set_props_to_show_por_ambito', { ambito: ambito, props: props })
		} else {
			store.commit(model_name + '/set_props_to_show', props)
		}
		return true
	}
}

/**
 * Contexto del botón de columnas (props-to-show/Index.vue) con sesión REAL y store de mentira.
 *
 * @param {object} store store de crear_store
 * @param {object|null} guardadas preferencias guardadas para el arranque de mentira
 * @param {string|null} ambito preference_scope
 * @returns {{contexto: object, sesion: object, guardados: Array}}
 */
function contexto_boton(store, guardadas, ambito) {
	const fuente = leer(RUTA_BOTON)
	const edicion = cargar(RUTA_EDICION)
	const sesion = cargar_sesion()
	const guardados = []
	const metodos = new Function(
		'get_session', 'close_session', 'open_session', 'rows_changed', 'should_clear_filters',
		'props_to_show_restore_commit', 'snapshot_props_to_show', 'choose_button_action',
		'bootstrap_module_column_preferences_if_needed', 'table_column_preference_cache_is_loaded',
		cuerpo_metodos(fuente, ['on_button_click', 'start_editing', 'finish_editing', 'restore_preview_snapshot'],
			['reapply_saved_preferences', 'start_editing_when_ready'])
	)(
		sesion.get_session, sesion.close_session, sesion.open_session, edicion.rows_changed, function () { return false },
		edicion.props_to_show_restore_commit, edicion.snapshot_props_to_show, edicion.choose_button_action,
		arranque_de_mentira(guardadas),
		function (contexto_store) { return !!contexto_store.state.table_column_preference.loaded }
	)
	const contexto = Object.assign({
		session_key: 'article',
		model_name: 'article',
		preference_scope: ambito || null,
		editing: false,
		table_available: true,
		is_mobile: false,
		loading_preferences: false,
		$store: store,
		$toast: { info: function () {}, error: function () {} },
		$bvModal: { show: function () {} },
		modal_id: 'props-to-show-article',
		$refs: {
			preferences_modal: {
				config_rows: [{ key: 'id', width: 100 }],
				sync_config_rows_only: function () {},
				save_rows: function (rows) { guardados.push(rows) },
			},
		},
	}, metodos)
	return { contexto, sesion, guardados }
}

/**
 * Contexto de la tabla (display/table/Index.vue) con sesión REAL, store de mentira y el hook del mixin.
 *
 * @param {object} store store de crear_store
 * @param {object|null} guardadas preferencias guardadas para el arranque de mentira
 * @param {string|null} ambito preference_scope
 * @returns {{contexto: object, sesion: object, destruir: Function}}
 */
function contexto_tabla(store, guardadas, ambito) {
	const fuente = leer(RUTA_TABLA)
	const edicion = cargar(RUTA_EDICION)
	const sesion = cargar_sesion()
	let version = 0
	const metodos = new Function(
		'get_session', 'close_session', 'set_session_rows', 'set_session_preview_props', 'rows_changed',
		'props_to_show_restore_commit', 'snapshot_props_to_show', 'flatten_rows_for_save',
		'apply_column_preference_rows_to_module_store', 'bootstrap_module_column_preferences_if_needed',
		cuerpo_metodos(fuente, ['apply_column_editing_rows', 'discard_unchanged_column_editing_session'], ['reapply_saved_column_preferences'])
	)(
		sesion.get_session, sesion.close_session, sesion.set_session_rows, sesion.set_session_preview_props, edicion.rows_changed,
		edicion.props_to_show_restore_commit, edicion.snapshot_props_to_show, function (rows) { return rows },
		// La vista previa del real arma un props_to_show NUEVO y lo comitea: se imita con un arreglo nuevo por llamada.
		function (store_ctx, model_name, rows, scope) {
			version++
			const props = rows.map(function (row) { return { key: row.key, version: version } })
			if (scope) {
				store_ctx.commit(model_name + '/set_props_to_show_por_ambito', { ambito: scope, props: props })
			} else {
				store_ctx.commit(model_name + '/set_props_to_show', props)
			}
		},
		arranque_de_mentira(guardadas)
	)
	const contexto = Object.assign({
		column_editing_key: 'article',
		model_name: 'article',
		preference_scope: ambito || null,
		column_gesture: null,
		$store: store,
	}, metodos)
	// El hook de destrucción real del mixin, ejecutado sobre este contexto.
	const mixin = cargar(RUTA_MIXIN).default
	return { contexto, sesion, destruir: function () { mixin.beforeDestroy.call(contexto) } }
}

// ---------------------------------------------------------------------------------------------------
// R5-1, piezas: la sesión recuerda lo que puso la vista previa y el restore lo respeta
// ---------------------------------------------------------------------------------------------------

test('R5-1 la sesión nace sin vista previa recordada y set_session_preview_props la anota', function () {
	const sesion = cargar_sesion()
	sesion.open_session('article', [{ key: 'id' }], { props: [] })
	assert.equal(sesion.get_session('article').preview_props, null, 'todavía no hubo vista previa')
	const puesta = [{ key: 'id' }]
	sesion.set_session_preview_props('article', puesta)
	assert.equal(sesion.get_session('article').preview_props, puesta)
	// Sobre una clave sin sesión no hace nada ni rompe.
	sesion.set_session_preview_props('client', puesta)
	assert.equal(sesion.get_session('client'), null)
})

test('R5-1 props_to_show_restore_commit sólo restaura si el store sigue con lo que puso la vista previa', function () {
	const edicion = cargar(RUTA_EDICION)
	const foto = { props: [{ key: 'foto' }] }
	const vista_previa = [{ key: 'preview' }]
	// El store sigue con la vista previa: se restaura.
	assert.deepEqual(
		edicion.props_to_show_restore_commit(foto, null, { props_to_show: vista_previa }, vista_previa),
		{ mutation: 'set_props_to_show', payload: foto.props }
	)
	// Otro escribió en el medio (otra referencia): no se toca.
	assert.equal(edicion.props_to_show_restore_commit(foto, null, { props_to_show: [{ key: 'otro' }] }, vista_previa), null)
	// Con ámbito se mira props_to_show_por_ambito[ambito].
	assert.equal(
		edicion.props_to_show_restore_commit(foto, 'por_entregar', { props_to_show_por_ambito: { por_entregar: [{ key: 'otro' }] } }, vista_previa),
		null
	)
	assert.deepEqual(
		edicion.props_to_show_restore_commit(foto, 'por_entregar', { props_to_show_por_ambito: { por_entregar: vista_previa } }, vista_previa),
		{ mutation: 'set_props_to_show_por_ambito', payload: { ambito: 'por_entregar', props: foto.props } }
	)
	// Nunca hubo vista previa (null): no hay nada nuestro que devolver.
	assert.equal(edicion.props_to_show_restore_commit(foto, null, { props_to_show: [] }, null), null)
	// Sin dato de vista previa (sesión vieja) el comportamiento es el de siempre.
	assert.deepEqual(edicion.props_to_show_restore_commit(foto, null), { mutation: 'set_props_to_show', payload: foto.props })
})

test('R5-1 apply_column_editing_rows anota en la sesión la referencia que la vista previa dejó en el store', function () {
	const store = crear_store([{ key: 'antes' }], true)
	const { contexto, sesion } = contexto_tabla(store, null, null)
	sesion.open_session('article', [{ key: 'id' }], { props: store.state.article.props_to_show })
	contexto.apply_column_editing_rows([{ key: 'id' }])
	assert.equal(sesion.get_session('article').preview_props, store.state.article.props_to_show, 'es la referencia puesta en el store')
	// La segunda vista previa (otro cambio) actualiza la referencia recordada.
	contexto.apply_column_editing_rows([{ key: 'id' }, { key: 'name' }])
	assert.equal(sesion.get_session('article').preview_props, store.state.article.props_to_show)
})

// ---------------------------------------------------------------------------------------------------
// R5-1, camino del botón "Listo"
// ---------------------------------------------------------------------------------------------------

/**
 * Entra a editar (foto + sesión) y aplica una vista previa, como hace la tabla.
 *
 * @param {object} store store de crear_store
 * @param {object} ctx resultado de contexto_boton
 * @returns {Array} la referencia que dejó la vista previa en el store
 */
function entrar_y_previsualizar_boton(store, ctx) {
	ctx.contexto.start_editing()
	const vista_previa = [{ key: 'id', width: 100 }]
	store.commit('article/set_props_to_show', vista_previa)
	ctx.sesion.get_session('article').preview_props = vista_previa
	return vista_previa
}

test('R5-1 (i) botón: si otro reemplazó props_to_show a mitad de sesión, "Listo" sin cambios no restaura la foto', function () {
	const store = crear_store([], true)
	const ctx = contexto_boton(store, { table: [{ key: 'guardada' }] }, null)
	entrar_y_previsualizar_boton(store, ctx)
	// Llega la reconciliación (o el fallback de API del modal) y escribe lo suyo.
	const de_otro = [{ key: 'reconciliada' }]
	store.commit('article/set_props_to_show', de_otro)
	store.commits.length = 0
	ctx.contexto.finish_editing()
	assert.equal(store.state.article.props_to_show, de_otro, 'lo que escribió el otro se queda')
	assert.equal(store.commits.filter(function (c) { return c[1] === store.state.article.props_to_show && c[1].length === 0 }).length, 0)
	assert.equal(ctx.guardados.length, 0, 'sin cambios no hay PUT')
})

test('R5-1 (ii) botón: la foto era [], la preferencia guardada llegó en la sesión y el store sigue con la vista previa -> queda la guardada', function () {
	// Caché frío al entrar; la preferencia llega durante la sesión.
	const store = crear_store([], false)
	const guardada = [{ key: 'orden_guardado' }, { key: 'name', table_width: 300 }]
	const ctx = contexto_boton(store, { table: guardada }, null)
	entrar_y_previsualizar_boton(store, ctx)
	store.state.table_column_preference.loaded = true
	ctx.contexto.finish_editing()
	assert.deepEqual(store.state.article.props_to_show, guardada, 'no queda [] ni la vista previa: queda lo guardado')
	assert.equal(ctx.guardados.length, 0)
})

test('R5-1 (iii) botón: sin preferencia guardada vuelve a la foto (el caso de R4-1 sigue: 127/111)', function () {
	const foto = [{ key: 'id', table_width: 127 }, { key: 'name', table_width: 111 }]
	const store = crear_store(foto, true)
	const ctx = contexto_boton(store, null, null)
	entrar_y_previsualizar_boton(store, ctx)
	assert.notEqual(store.state.article.props_to_show, foto, 'la vista previa pisó el store')
	ctx.contexto.finish_editing()
	assert.equal(store.state.article.props_to_show, foto)
})

test('R5-1 (iv) botón: con cambios guarda como siempre y no restaura ni vuelve a aplicar nada', function () {
	const foto = [{ key: 'id' }]
	const store = crear_store(foto, true)
	const ctx = contexto_boton(store, { table: [{ key: 'guardada' }] }, null)
	entrar_y_previsualizar_boton(store, ctx)
	ctx.sesion.set_session_rows('article', [{ key: 'id', width: 150 }])
	const antes = store.state.article.props_to_show
	store.commits.length = 0
	ctx.contexto.finish_editing()
	assert.equal(ctx.guardados.length, 1)
	assert.deepEqual(store.commits, [])
	assert.equal(store.state.article.props_to_show, antes)
})

test('R5-1 botón con ámbito: (ii) también queda la guardada en props_to_show_por_ambito', function () {
	const store = crear_store([], false)
	const guardada = [{ key: 'por_entregar_guardada' }]
	const ctx = contexto_boton(store, { table_por_entregar: guardada }, 'por_entregar')
	ctx.contexto.start_editing()
	const vista_previa = [{ key: 'id' }]
	store.commit('article/set_props_to_show_por_ambito', { ambito: 'por_entregar', props: vista_previa })
	ctx.sesion.get_session('article').preview_props = vista_previa
	store.state.table_column_preference.loaded = true
	ctx.contexto.finish_editing()
	assert.deepEqual(store.state.article.props_to_show_por_ambito.por_entregar, guardada)
})

// ---------------------------------------------------------------------------------------------------
// R5-1, camino de la destrucción de la tabla (hook del mixin)
// ---------------------------------------------------------------------------------------------------

/**
 * Entra a editar con la tabla (foto + sesión) y aplica una vista previa por el método real.
 *
 * @param {object} store store de crear_store
 * @param {object} ctx resultado de contexto_tabla
 * @returns {void}
 */
function entrar_y_previsualizar_tabla(store, ctx) {
	const edicion = cargar(RUTA_EDICION)
	ctx.sesion.open_session('article', [{ key: 'id', width: 100 }], edicion.snapshot_props_to_show(store.state.article, ctx.contexto.preference_scope))
	ctx.contexto.apply_column_editing_rows([{ key: 'id', width: 100 }])
}

test('R5-1 (i) destrucción: si otro reemplazó props_to_show, la tabla no restaura la foto', function () {
	const store = crear_store([], true)
	const ctx = contexto_tabla(store, { table: [{ key: 'guardada' }] }, null)
	entrar_y_previsualizar_tabla(store, ctx)
	const de_otro = [{ key: 'reconciliada' }]
	store.commit('article/set_props_to_show', de_otro)
	ctx.destruir()
	assert.equal(store.state.article.props_to_show, de_otro)
	assert.equal(ctx.sesion.get_session('article'), null, 'la sesión se cierra igual')
})

test('R5-1 (ii) destrucción: foto [], preferencia guardada en el caché y el store con la vista previa -> queda la guardada', function () {
	const store = crear_store([], false)
	const guardada = [{ key: 'orden_guardado' }]
	const ctx = contexto_tabla(store, { table: guardada }, null)
	entrar_y_previsualizar_tabla(store, ctx)
	store.state.table_column_preference.loaded = true
	ctx.destruir()
	assert.deepEqual(store.state.article.props_to_show, guardada)
	assert.equal(ctx.sesion.get_session('article'), null)
})

test('R5-1 (iii) destrucción: sin preferencia guardada vuelve a la foto (127/111)', function () {
	const foto = [{ key: 'id', table_width: 127 }, { key: 'name', table_width: 111 }]
	const store = crear_store(foto, true)
	const ctx = contexto_tabla(store, null, null)
	entrar_y_previsualizar_tabla(store, ctx)
	ctx.destruir()
	assert.equal(store.state.article.props_to_show, foto)
})

test('R5-1 (iv) destrucción: con cambios sin guardar la tabla no toca nada (guarda el botón)', function () {
	const store = crear_store([{ key: 'foto' }], true)
	const ctx = contexto_tabla(store, { table: [{ key: 'guardada' }] }, null)
	entrar_y_previsualizar_tabla(store, ctx)
	ctx.sesion.set_session_rows('article', [{ key: 'id', width: 170 }])
	const antes = store.state.article.props_to_show
	store.commits.length = 0
	ctx.destruir()
	assert.deepEqual(store.commits, [])
	assert.equal(store.state.article.props_to_show, antes)
	assert.ok(ctx.sesion.get_session('article'), 'la sesión sigue abierta para que la guarde el botón')
})

// ---------------------------------------------------------------------------------------------------
// Nota c: con el caché de preferencias frío no se abre la sesión hasta tenerlo
// ---------------------------------------------------------------------------------------------------

test('Nota c: con el caché frío tocar el botón pide las preferencias y recién entonces abre la sesión', function () {
	const store = crear_store([], false)
	const ctx = contexto_boton(store, null, null)
	let resolver
	store.dispatch = function (nombre) {
		store.dispatches.push(nombre)
		return new Promise(function (resolve) { resolver = resolve })
	}
	ctx.contexto.on_button_click()
	assert.deepEqual(store.dispatches, ['table_column_preference/getModels'])
	assert.equal(ctx.sesion.get_session('article'), null, 'todavía no se abrió la sesión (las filas saldrían de los defaults)')
	// Un segundo toque mientras carga no pide de nuevo ni abre nada.
	ctx.contexto.on_button_click()
	assert.equal(store.dispatches.length, 1)
	store.state.table_column_preference.loaded = true
	resolver()
	return Promise.resolve().then(function () {}).then(function () {}).then(function () {
		assert.ok(ctx.sesion.get_session('article'), 'con el caché listo la sesión se abre')
		assert.equal(ctx.contexto.loading_preferences, false)
	})
})

test('Nota c: con el caché ya cargado la sesión se abre en el acto, sin pedir nada', function () {
	const store = crear_store([{ key: 'id' }], true)
	const ctx = contexto_boton(store, null, null)
	ctx.contexto.on_button_click()
	assert.deepEqual(store.dispatches, [])
	assert.ok(ctx.sesion.get_session('article'))
})

test('Nota c: si el caché no pudo bajar no se abre la sesión (no se pisa la preferencia con defaults)', function () {
	const store = crear_store([], false)
	const ctx = contexto_boton(store, null, null)
	const avisos = []
	ctx.contexto.$toast.error = function (texto) { avisos.push(texto) }
	// getModels traga el error de red y deja loaded en false.
	ctx.contexto.on_button_click()
	return Promise.resolve().then(function () {}).then(function () {}).then(function () {
		assert.equal(ctx.sesion.get_session('article'), null)
		assert.equal(ctx.contexto.loading_preferences, false)
		assert.equal(avisos.length, 1)
	})
})
