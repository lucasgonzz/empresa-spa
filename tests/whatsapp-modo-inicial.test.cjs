// Modo inicial de los chats nuevos en la configuración del agente (misión whatsapp-progreso-modo-inicial, CA13).
//
// Qué fija este archivo (sin navegador ni webpack):
//   - la plantilla de `AgentConfig.vue` reemplaza el switch «La IA responde sola en los chats nuevos» por un
//     select «Modo de los chats nuevos» con Automático / Semiautomático / Manual y su ayuda;
//   - el watcher de `config` carga `ai_mode_default` y, si no viene, deriva el valor de `ai_enabled_default`
//     (true → automatic, false → manual, ausente → automatic), y baja la marca de «tocado»;
//   - guardar: `ai_mode_default` viaja SÓLO si el dueño cambió el selector (@change → `ai_mode_default_tocado`);
//     al viajar, el booleano compatible `ai_enabled_default` va con él (true sólo en Automático) para una API
//     anterior; si no se tocó, la clave no viaja y `ai_enabled_default` sale como hasta hoy;
//   - GUARDA: `updateConnectionConfig` no manda nunca `ai_mode_default`.
//
// Fuente de verdad: .mision/PLAN.md (CA13, §2.3 punto 5) y .mision/DECISIONES.md (el selector deriva el valor
// al cargar, guarda explícitamente al cambiarlo y manda el booleano compatible).
//
// Estado esperado en el commit de tests (antes de implementar): todo ROJO por funcionalidad ausente (no hay
// select, ni campo en el formulario, ni payload); pasan hoy las dos GUARDAS: `updateConnectionConfig` no manda
// `ai_mode_default` y, sin tocar el selector, el PUT sale como hasta ahora (hay que seguir cumpliéndolas).
//
// Ejecutar con: node --test tests/whatsapp-modo-inicial.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_COMPONENTE = 'components/whatsapp/config/AgentConfig.vue'
const RUTA_STORE = 'store/whatsapp_bot_config.js'

const AgentConfig = cargar(RUTA_COMPONENTE, {
	'@/constants/whatsapp_agent_templates': { WHATSAPP_PERSONALITY_TEMPLATES: [], WHATSAPP_SKILL_TEMPLATES: [] },
	'@/constants/whatsapp_agent_objectives': { WHATSAPP_AGENT_OBJECTIVES: [] },
	'@/components/whatsapp/config/AgentTemplatePicker': {},
}).default

const FUENTE = fs.readFileSync(path.resolve(__dirname, '..', 'src', RUTA_COMPONENTE), 'utf8')

/**
 * Carga el store con un axios falso que registra cada PUT.
 *
 * @returns {{acciones: object, puts: Array}} Acciones del store y la lista de PUT hechos.
 */
function cargar_store_con_axios_falso() {
	const puts = []
	const axios_falso = {
		defaults: {},
		put: (url, cuerpo) => {
			puts.push({ url: url, cuerpo: cuerpo })
			return Promise.resolve({ data: { model: { id: 1 } } })
		},
	}
	const modulo = cargar(RUTA_STORE, {
		axios: axios_falso,
		'@/runtime_config': { env: () => 'http://api.test' },
		'@/store/__base_store': (definicion) => definicion,
	}).default
	return { acciones: modulo.actions, puts: puts }
}

/**
 * Ejecuta una acción del store con un commit/state mínimos.
 *
 * @param {Function} accion Acción del store.
 * @param {object} payload Payload de la acción.
 * @returns {Promise}
 */
function correr_accion(accion, payload) {
	return accion({ commit: () => {}, state: { route_string: 'whatsapp-bot/config' } }, payload)
}

/**
 * Contexto del componente con los métodos reales y el formulario de arranque real.
 *
 * @returns {object}
 */
function contexto_del_componente() {
	const arranque = AgentConfig.data.call({})
	const contexto = Object.assign({
		form: arranque.form,
		objective_context: null,
		auto_send_disabled: false,
		loading: false,
		$toast: { success: () => {}, error: () => {} },
		$store: { commit: () => {}, dispatch: () => Promise.resolve() },
	}, AgentConfig.methods)
	return contexto
}

/**
 * Carga la configuración en el formulario con el watcher real.
 *
 * @param {object} contexto Contexto del componente.
 * @param {object} config Modelo de configuración como lo devuelve la API.
 * @returns {void}
 */
function cargar_config(contexto, config) {
	AgentConfig.watch.config.handler.call(contexto, config)
}

/**
 * Extrae la etiqueta de apertura del <b-form-select> ligado a `form.ai_mode_default`.
 *
 * @returns {string|null}
 */
function etiqueta_del_select() {
	const etiquetas = FUENTE.match(/<b-form-select[\s\S]*?>/g) || []
	return etiquetas.find(etiqueta => /form\.ai_mode_default\b/.test(etiqueta)) || null
}

/**
 * Simula el @change del select: ejecuta el manejador que declara la plantilla (método o expresión).
 *
 * @param {object} contexto Contexto del componente.
 * @returns {void}
 */
function disparar_cambio_del_select(contexto) {
	const etiqueta = etiqueta_del_select()
	assert.ok(etiqueta, 'No hay un <b-form-select> ligado a form.ai_mode_default.')
	const cambio = /@change="([^"]+)"/.exec(etiqueta)
	assert.ok(cambio, 'El select tiene que marcar el modo como tocado con @change.')
	const manejador = cambio[1].trim()
	if (/^[A-Za-z_$][\w$]*$/.test(manejador)) {
		assert.equal(typeof AgentConfig.methods[manejador], 'function', 'No existe el método ' + manejador + '.')
		contexto[manejador]()
		return
	}
	new Function('form', manejador).call(contexto, contexto.form)
}

/**
 * Guarda con el `save()` real del componente y devuelve el cuerpo del PUT que armaría el store real.
 *
 * @param {object} contexto Contexto del componente.
 * @returns {Promise<object>} Cuerpo del PUT.
 */
function guardar_y_leer_el_put(contexto) {
	const { acciones, puts } = cargar_store_con_axios_falso()
	let payload = null
	contexto.$store.dispatch = (nombre, enviado) => {
		payload = enviado
		return correr_accion(acciones.updateAgentConfig, enviado)
	}
	contexto.save()
	return Promise.resolve().then(() => {
		assert.ok(payload, 'save() no despachó updateAgentConfig.')
		assert.equal(puts.length, 1)
		return puts[0].cuerpo
	})
}

// ---------------------------------------------------------------------------------------------------------
// Plantilla
// ---------------------------------------------------------------------------------------------------------

test('CA13: la plantilla muestra «Modo de los chats nuevos» con un select ligado a form.ai_mode_default', () => {
	assert.match(FUENTE, /label="Modo de los chats nuevos"/)
	const etiqueta = etiqueta_del_select()
	assert.ok(etiqueta, 'No hay un <b-form-select> ligado a form.ai_mode_default.')
	assert.match(etiqueta, /v-model="form\.ai_mode_default"/)
	// Va en la solapa "Respuestas y pruebas", donde estaba el switch.
	const inicio_solapa = FUENTE.indexOf("v-show=\"section === 'respuestas'\"")
	assert.ok(inicio_solapa !== -1)
	assert.ok(FUENTE.indexOf('Modo de los chats nuevos') > inicio_solapa, 'El selector va en la solapa de respuestas.')
})

test('CA13: el select ofrece Automático, Semiautomático y Manual con los valores de la API', () => {
	const desde = FUENTE.indexOf('Modo de los chats nuevos')
	assert.ok(desde !== -1, 'Falta el selector «Modo de los chats nuevos».')
	// Las opciones pueden estar en la plantilla o en data(): se mira todo el archivo desde el selector y data().
	const texto = FUENTE.slice(desde) + FUENTE.slice(FUENTE.indexOf('data()'), FUENTE.indexOf('data()') + 4000)
	;[
		['automatic', 'Automático'],
		['semi_automatic', 'Semiautomático'],
		['manual', 'Manual'],
	].forEach(([valor, texto_visible]) => {
		assert.match(texto, new RegExp(valor), 'Falta la opción ' + valor)
		assert.ok(texto.includes(texto_visible), 'Falta el texto «' + texto_visible + '».')
	})
})

test('CA13: el select explica que sólo vale para conversaciones nuevas', () => {
	assert.ok(
		FUENTE.includes('Se aplica a las conversaciones que empiecen desde ahora. Las existentes conservan su modo.'),
		'Falta la ayuda exacta del selector.'
	)
	assert.match(FUENTE, /whatsapp-agent-config__hint/)
})

test('CA13: ya no existe el switch «La IA responde sola en los chats nuevos»', () => {
	assert.equal(FUENTE.includes('La IA responde sola en los chats nuevos'), false)
	// El switch estaba ligado a `form.ai_enabled_default`: ningún control de la plantilla lo sigue editando.
	const plantilla = FUENTE.slice(0, FUENTE.indexOf('<script>'))
	assert.doesNotMatch(plantilla, /v-model="form\.ai_enabled_default"/)
})

// ---------------------------------------------------------------------------------------------------------
// Formulario y watcher
// ---------------------------------------------------------------------------------------------------------

test('CA13: el formulario arranca con ai_mode_default automatic y sin marca de tocado', () => {
	const form = AgentConfig.data.call({}).form
	assert.equal(form.ai_mode_default, 'automatic')
	assert.equal(form.ai_mode_default_tocado, false)
})

test('CA13: el watcher carga ai_mode_default cuando la API lo manda', () => {
	;['automatic', 'semi_automatic', 'manual'].forEach(modo => {
		const contexto = contexto_del_componente()
		cargar_config(contexto, { ai_mode_default: modo, ai_enabled_default: true })
		assert.equal(contexto.form.ai_mode_default, modo)
		assert.equal(contexto.form.ai_mode_default_tocado, false)
	})
})

test('CA13: sin ai_mode_default el watcher deriva el valor de ai_enabled_default (true→automatic, false→manual, ausente→automatic)', () => {
	const casos = [
		[{ ai_mode_default: null, ai_enabled_default: true }, 'automatic'],
		[{ ai_mode_default: null, ai_enabled_default: false }, 'manual'],
		[{ ai_enabled_default: true }, 'automatic'],
		[{ ai_enabled_default: false }, 'manual'],
		// La API puede mandar el booleano como 0/1 si se le cae el cast.
		[{ ai_enabled_default: 1 }, 'automatic'],
		[{ ai_enabled_default: 0 }, 'manual'],
		[{ ai_mode_default: null, ai_enabled_default: null }, 'automatic'],
		[{}, 'automatic'],
	]
	casos.forEach(([config, esperado]) => {
		const contexto = contexto_del_componente()
		cargar_config(contexto, config)
		assert.equal(contexto.form.ai_mode_default, esperado, 'Con ' + JSON.stringify(config))
		assert.equal(contexto.form.ai_mode_default_tocado, false)
	})
})

test('CA13: recargar la configuración (por ejemplo tras guardar) baja la marca de tocado', () => {
	const contexto = contexto_del_componente()
	cargar_config(contexto, { ai_mode_default: 'manual' })
	contexto.form.ai_mode_default_tocado = true
	cargar_config(contexto, { ai_mode_default: 'manual' })
	assert.equal(contexto.form.ai_mode_default_tocado, false, 'Si no, el próximo guardado ajeno mandaría el modo sin que el dueño lo toque.')
})

test('CA13: elegir una opción en el select marca el modo como tocado', () => {
	const contexto = contexto_del_componente()
	cargar_config(contexto, { ai_enabled_default: true })
	assert.equal(contexto.form.ai_mode_default_tocado, false)
	contexto.form.ai_mode_default = 'semi_automatic'
	disparar_cambio_del_select(contexto)
	assert.equal(contexto.form.ai_mode_default_tocado, true)
})

// ---------------------------------------------------------------------------------------------------------
// Guardado
// ---------------------------------------------------------------------------------------------------------

test('CA13: si el selector se tocó, el PUT manda ai_mode_default y el booleano compatible (true sólo en Automático)', () => {
	const casos = [
		['automatic', true],
		['semi_automatic', false],
		['manual', false],
	]
	return casos.reduce((cadena, [modo, booleano]) => cadena.then(() => {
		const contexto = contexto_del_componente()
		// Negocio legacy que tenía el booleano al revés: el cambio del dueño manda.
		cargar_config(contexto, { ai_enabled_default: !booleano })
		contexto.form.ai_mode_default = modo
		disparar_cambio_del_select(contexto)
		return guardar_y_leer_el_put(contexto).then(cuerpo => {
			assert.equal(cuerpo.ai_mode_default, modo)
			assert.equal(cuerpo.ai_enabled_default, booleano, 'Con ' + modo + ' el booleano compatible es ' + booleano + '.')
		})
	}), Promise.resolve())
})

test('GUARDA CA13: si el selector NO se tocó, la clave ai_mode_default no viaja y ai_enabled_default sale como hasta hoy', () => {
	const casos = [
		[{ ai_enabled_default: false }, false],
		[{ ai_enabled_default: true }, true],
		[{ ai_mode_default: 'semi_automatic', ai_enabled_default: false }, false],
		[{}, true],
	]
	return casos.reduce((cadena, [config, booleano]) => cadena.then(() => {
		const contexto = contexto_del_componente()
		cargar_config(contexto, config)
		return guardar_y_leer_el_put(contexto).then(cuerpo => {
			assert.equal(Object.prototype.hasOwnProperty.call(cuerpo, 'ai_mode_default'), false, 'Con ' + JSON.stringify(config))
			assert.equal(cuerpo.ai_enabled_default, booleano, 'Con ' + JSON.stringify(config))
			// La marca interna del formulario nunca llega a la API.
			assert.equal(Object.prototype.hasOwnProperty.call(cuerpo, 'ai_mode_default_tocado'), false)
		})
	}), Promise.resolve())
})

test('CA13: un guardado ajeno (por ejemplo la regla de venta) tras guardar el modo ya no lo vuelve a mandar', () => {
	const contexto = contexto_del_componente()
	cargar_config(contexto, { ai_enabled_default: true })
	contexto.form.ai_mode_default = 'manual'
	disparar_cambio_del_select(contexto)
	return guardar_y_leer_el_put(contexto)
		.then(primero => {
			assert.equal(primero.ai_mode_default, 'manual')
			// La API responde con lo guardado y el store recarga la configuración en el formulario.
			cargar_config(contexto, { ai_mode_default: 'manual', ai_enabled_default: false })
			contexto.form.sales_rule = 'Por caja cerrada.'
			return guardar_y_leer_el_put(contexto)
		})
		.then(segundo => {
			assert.equal(Object.prototype.hasOwnProperty.call(segundo, 'ai_mode_default'), false)
			assert.equal(segundo.sales_rule, 'Por caja cerrada.')
		})
})

test('CA13 store: updateAgentConfig manda ai_mode_default sólo si el payload lo trae (tocado) y lo deja pasar tal cual', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateAgentConfig, { ai_mode_default: 'semi_automatic', ai_enabled_default: false })
		.then(() => {
			assert.equal(puts[0].url, '/api/whatsapp-bot/config')
			assert.equal(puts[0].cuerpo.ai_mode_default, 'semi_automatic')
			assert.equal(puts[0].cuerpo.ai_enabled_default, false)
			return correr_accion(acciones.updateAgentConfig, { ai_enabled_default: true })
		})
		.then(() => {
			assert.equal(Object.prototype.hasOwnProperty.call(puts[1].cuerpo, 'ai_mode_default'), false)
			assert.equal(puts[1].cuerpo.ai_enabled_default, true)
		})
})

test('GUARDA CA13: updateConnectionConfig manda sólo is_active y nunca ai_mode_default', () => {
	const { acciones, puts } = cargar_store_con_axios_falso()
	return correr_accion(acciones.updateConnectionConfig, { is_active: true, ai_mode_default: 'manual', ai_enabled_default: false })
		.then(() => {
			assert.deepEqual(Object.keys(puts[0].cuerpo), ['is_active'])
			assert.equal(Object.prototype.hasOwnProperty.call(puts[0].cuerpo, 'ai_mode_default'), false)
		})
})
