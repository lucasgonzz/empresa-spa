// Misión agente-empleados-horario-laboral — ficha del empleado (PLAN.md §2.1 y §2.5, CA20).
//
// Contrato que estos tests le piden a la implementación:
//  models/employee.js  agent_chat_enabled (value 1) y agent_chat_only_business_hours (value 0), checkbox,
//                      con if_has_extencion 'agentes_ia'; la nota va en `nota_function` del segundo.
//  visibilidad         la que resuelve showProperty() (v_if / v_if_function), como en ModelForm.
//  store/business_hours.js  módulo namespaced con state.has_data (null = no se sabe) y una acción que
//                      pide GET business-hours; common-vue/views/Employee.vue la despacha al entrar.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const Vuex = require('vuex')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const flush = () => new Promise(resolve => setImmediate(resolve))
const NOTE = 'Tu negocio todavía no tiene horarios cargados: hasta que los cargues en ABM > Horarios, el agente le responde a toda hora.'

/** Doble universal: cualquier propiedad o llamada de un import ajeno devuelve otro doble. */
function dummy() {
	const target = function () {}
	const proxy = new Proxy(target, {
		get: (t, key) => {
			if (typeof key === 'symbol' || key === 'then' || key === '__esModule') {
				return undefined
			}
			if (!(key in t) || key === 'name' || key === 'length') {
				t[key === 'name' || key === 'length' ? '_' + key : key] = dummy()
			}
			return t[key === 'name' || key === 'length' ? '_' + key : key]
		},
		apply: () => proxy,
		construct: () => proxy,
	})
	return proxy
}

/** Carga un módulo reemplazando TODOS sus imports directos por dobles (se usan sólo sus propias funciones). */
function cargar_aislado(ruta, mocks = {}) {
	const source = fs.readFileSync(path.join(__dirname, '..', 'src', ruta), 'utf8')
	const doubles = {}
	const pattern = /^\s*(?:import\b[^'"]*?|\}\s*from\s*)['"]([^'"]+)['"]/gm
	let match
	while ((match = pattern.exec(source))) {
		doubles[match[1]] = dummy()
	}
	return cargar(ruta, Object.assign(doubles, mocks))
}

const properties = () => cargar('models/employee.js').default.properties
const property = key => {
	const found = properties().find(prop => prop.key === key)
	assert.ok(found, 'Falta la propiedad ' + key + ' en models/employee.js')
	return found
}

/** Contexto de formulario con los métodos globales reales (v_if_function y nota_function). */
function form_context(extensions, has_data = null) {
	const context = {
		is_owner: true,
		is_admin: true,
		user: { id: 1, owner_id: null },
		owner: { id: 1 },
		hasExtencion: slug => extensions.includes(slug),
		can: () => true,
		$store: { state: { business_hours: { has_data } } },
	}
	;['common-vue/mixins/generals.js', 'mixins/generals.js', 'mixins/model_functions.js'].forEach(file => {
		const methods = cargar_aislado(file).default.methods
		Object.keys(methods).forEach(name => {
			if (!(name in context)) {
				context[name] = methods[name].bind(context)
			}
		})
	})
	return context
}

/** Lo que decide ModelForm para dibujar el campo. */
const visible = (context, key, model) => !!context.showProperty(property(key), model, false, true)

const note = (context, model) => {
	const prop = property('agent_chat_only_business_hours')
	assert.ok(prop.nota_function, 'El segundo interruptor tiene que declarar la nota (nota_function).')
	return context[prop.nota_function](model, prop) || ''
}

test('la ficha declara los dos interruptores de Agentes de IA', () => {
	const first = property('agent_chat_enabled')
	const second = property('agent_chat_only_business_hours')
	assert.equal(first.text, 'Puede hablarle al agente personal')
	assert.equal(second.text, 'Sólo dentro del horario laboral')
	;[first, second].forEach(prop => {
		assert.equal(prop.type, 'checkbox')
		assert.equal(prop.if_has_extencion, 'agentes_ia')
		assert.ok(!prop.not_show_on_form, prop.key + ' tiene que estar en el formulario.')
	})
	assert.ok(properties().indexOf(first) < properties().indexOf(second))
})

test('en el alta nacen «puede hablarle» Sí y «sólo en horario» No', () => {
	const store = cargar_aislado('common-vue/store/employee.js').default
	const state = { model_name: 'employee', model: null }
	store.mutations.setModel(state, { model: null, properties: [] })
	assert.equal(Number(state.model.agent_chat_enabled), 1)
	assert.equal(Number(state.model.agent_chat_only_business_hours), 0)
})

test('sólo con agentes_ia; el segundo se oculta al apagar el primero', () => {
	const on = { id: 5, agent_chat_enabled: 1, agent_chat_only_business_hours: 0 }
	const off = { id: 5, agent_chat_enabled: 0, agent_chat_only_business_hours: 1 }

	const without = form_context([])
	assert.equal(visible(without, 'agent_chat_enabled', on), false)
	assert.equal(visible(without, 'agent_chat_only_business_hours', on), false)

	const context = form_context(['agentes_ia'])
	assert.equal(visible(context, 'agent_chat_enabled', on), true)
	assert.equal(visible(context, 'agent_chat_only_business_hours', on), true)
	assert.equal(visible(context, 'agent_chat_enabled', off), true, 'El primero se ve aunque esté apagado.')
	assert.equal(visible(context, 'agent_chat_only_business_hours', off), false)
	// El formulario de empleados trabaja sobre el modelo del store: sin esto el segundo no reacciona al tilde.
	assert.equal(cargar('models/employee.js').default.full_reactivity, true)
})

test('la nota aparece sólo con «sólo en horario» activo y el negocio sin horarios', () => {
	const active = { id: 5, agent_chat_enabled: 1, agent_chat_only_business_hours: 1 }
	const inactive = { id: 5, agent_chat_enabled: 1, agent_chat_only_business_hours: 0 }
	const context = has_data => form_context(['agentes_ia'], has_data)

	assert.equal(note(context(false), active), NOTE)
	assert.equal(note(context(false), inactive), '')
	assert.equal(note(context(true), active), '')
	assert.equal(note(context(null), active), '', 'Si no se sabe (API anterior o sin respuesta) no se afirma nada.')
})

/** Corre el created() de la vista de Empleados y devuelve las acciones que despacha. */
function actions_dispatched_on_enter() {
	const view = cargar('common-vue/views/Employee.vue').default
	const dispatched = []
	view.created.call({
		$store: {
			state: { permission: { models: [] }, business_hours: { has_data: null } },
			dispatch: name => { dispatched.push(name); return Promise.resolve() },
		},
		hasExtencion: () => true,
		is_admin: true,
		can: () => true,
	})
	return dispatched
}

test('al entrar a Empleados se pide el dato de los horarios y el store lo guarda en has_data', async () => {
	const dispatched = actions_dispatched_on_enter()
	assert.ok(dispatched.includes('permission/getModels'), 'No se puede perder el pedido de permisos.')
	const action = dispatched.find(name => name.startsWith('business_hours/'))
	assert.ok(action, 'Employee.vue no pide el dato de los horarios al entrar.')

	Vue.use(Vuex)
	/** Store real con el módulo y una API falsa (sirve tanto si usa axios como this._vm.$api). */
	async function has_data_after(response) {
		const routes = []
		const get = route => { routes.push(route); return response() }
		const axios = { get, defaults: {} }
		Vue.prototype.$api = { get }
		const module = cargar('store/business_hours.js', { 'axios': { __esModule: true, default: axios }, '@/runtime_config': { env: () => '' } }).default
		const state = typeof module.state === 'function' ? module.state() : Object.assign({}, module.state)
		const store = new Vuex.Store({ modules: { business_hours: Object.assign({}, module, { state }) } })
		assert.equal(store.state.business_hours.has_data, null, 'Antes de preguntar no se sabe.')
		await store.dispatch(action)
		await flush()
		assert.equal(routes.length, 1)
		assert.match(routes[0], /business-hours$/)
		return store.state.business_hours.has_data
	}

	assert.equal(await has_data_after(() => Promise.resolve({ data: { hay_dato: false } })), false)
	assert.equal(await has_data_after(() => Promise.resolve({ data: { hay_dato: true } })), true)
	assert.equal(await has_data_after(() => Promise.reject({ response: { status: 404 } })).catch(error => {
		assert.fail('Un error (API anterior) no puede quedar sin atrapar: ' + JSON.stringify(error))
	}), null)
})

test('el store business_hours está registrado en la app', () => {
	let config = null
	const marker = { namespaced: true }
	class Store {
		constructor(options) {
			config = options
		}
	}
	cargar_aislado('store/index.js', {
		'vue': { __esModule: true, default: { use() {} } },
		'vuex': { __esModule: true, default: { Store } },
		'@/store/business_hours': { __esModule: true, default: marker },
	})
	assert.equal(config.modules.business_hours, marker)
})
