// Misión agente-empleados-horario-laboral — lado SPA de «ABM → Horarios» (PLAN.md §2.5, contrato C3, CA19).
// La API se simula con un `$api` falso: ningún test sale a la red.
//
// Contrato que estos tests le piden a la implementación:
//  mixins/abm.js     view `horarios` (solo con is_admin), models ['business_hours'], componente propio.
//  models/business_hours.js  solapa sin tabla, plural 'Horarios'.
//  components/abm/horarios/{Index,DayCard,ResolvedWeek}.vue. Index es el único que llama a la API (this.$api):
//    data     days [{dia, rangos: [{desde, hasta}]}], error_message ('' sin error)
//    métodos  load(), add_day(dia), add_range(dia), remove_range(dia, index), remove_day(dia) (pide
//             confirmación con this.$bvModal.msgBoxConfirm o window.confirm), save()
const { test } = require('node:test')
const assert = require('node:assert/strict')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const INDEX = 'components/abm/horarios/Index.vue'
const flush = () => new Promise(resolve => setImmediate(resolve))
/** Los objetos reactivos de Vue se comparan como JSON plano. */
const plano = value => JSON.parse(JSON.stringify(value))

/** Mismo criterio de segmento de URL que usa Abm.vue (minúsculas y guiones). */
const route_string = value => String(value).toLowerCase().replace(/ /g, '-')

// ---------------------------------------------------------------------------------------------------------
// CA19: la solapa del ABM
// ---------------------------------------------------------------------------------------------------------

/** Views del ABM para un usuario dado, con la fábrica real del mixin. */
function abm_views(context) {
	return cargar('mixins/abm.js').default.computed.abm_views.call(context)
}

const horarios_view = context => abm_views(context).find(view => view.view === 'horarios')

test('ABM ofrece «Horarios» al dueño y al admin_access, y a nadie más', () => {
	// is_admin es el computed global: dueño o admin_access.
	const computed = cargar('common-vue/mixins/generals/computed.js', { 'moment': { default: () => ({}) }, '@/runtime_config': { env: () => '' } }).default.computed
	const is_admin = user => !!computed.is_admin.call({ user, is_owner: !user.owner_id })

	const owner = { id: 1, owner_id: null }
	const admin_employee = { id: 2, owner_id: 1, admin_access: 1 }
	const employee = { id: 3, owner_id: 1, admin_access: 0 }

	;[owner, admin_employee].forEach(user => {
		const view = horarios_view({ owner: {}, user, is_admin: is_admin(user), hasExtencion: () => false, can: () => true })
		assert.ok(view, 'Falta la view «horarios» para el usuario ' + user.id)
		assert.deepEqual(view.models, ['business_hours'])
		assert.ok(!view.if_has_extencion, 'Los horarios no dependen de ninguna extensión.')
	})
	assert.equal(horarios_view({ owner: {}, user: employee, is_admin: is_admin(employee), hasExtencion: () => true, can: () => true }), undefined,
		'Un empleado común no ve «Horarios».')
	// Sin dueño ni usuario (así se genera el catálogo de Robotito) la solapa no va: el catálogo no cambia.
	assert.equal(horarios_view({ owner: null }), undefined)
})

test('la URL /abm/horarios abre la solapa, que monta su componente propio y no un ABM genérico', async () => {
	const abm = cargar('common-vue/views/Abm.vue', { '@/router/routes': {}, '@/common-vue/mixins/generals': { cumple_config_del_dueno: () => true }, '@/mixins/abm': { default: {} }, '@/tours/claves-abm': cargar('tours/claves-abm.js') }).default
	const context = { owner: {}, is_admin: true }
	const model = cargar('models/business_hours.js').default
	const vm = {
		abm_views: abm_views(context),
		idiom: 'es',
		hasExtencion: () => false,
		can: () => true,
		routeString: route_string,
		plural: name => name === 'business_hours' ? model.plural_model_name_spanish : name,
	}
	Object.keys(abm.methods).forEach(name => { vm[name] = abm.methods[name].bind(vm) })

	assert.ok(abm.computed.views.call(vm).some(item => item.name === 'horarios'), 'La pestaña «horarios» no se arma.')
	assert.equal(vm.firstModelInView('horarios'), 'business_hours')
	assert.equal(vm.resolveSelectedModelFromRoute('horarios', 'horarios'), 'business_hours')
	const item = vm.buildItem('business_hours', vm.abm_views.find(view => view.view === 'horarios'))
	assert.equal(item.call_models, undefined, 'No hay store de modelos detrás de la solapa.')

	// La fábrica está declarada fuera del computed (si no, cada render remonta el componente).
	const factory = vm.componentForModel('business_hours')
	assert.equal(typeof factory, 'function')
	assert.equal(horarios_view(context).componentes.business_hours, factory)
	const loaded = await factory()
	assert.equal(loaded.default, cargar(INDEX).default, 'La solapa tiene que montar components/abm/horarios/Index.vue.')
})

test('el modelo-solapa «Horarios» se describe para el buscador del ABM', () => {
	const model = cargar('models/business_hours.js').default
	assert.equal(model.plural_model_name_spanish, 'Horarios')
	assert.deepEqual(model.properties, [], 'La solapa no es un modelo con tabla.')
	;['para_que_sirve', 'implicancias', 'como_se_utiliza'].forEach(key => assert.ok(model.abm_descripcion[key], key))
	assert.ok(model.abm_descripcion.palabras_clave.length > 0)
})

// ---------------------------------------------------------------------------------------------------------
// CA19: la pantalla
// ---------------------------------------------------------------------------------------------------------

const DAY_KEYS = [
	{ key: 'todos', label: 'Todos los días' }, { key: 'lunes', label: 'Lunes' }, { key: 'martes', label: 'Martes' },
	{ key: 'miercoles', label: 'Miércoles' }, { key: 'jueves', label: 'Jueves' }, { key: 'viernes', label: 'Viernes' },
	{ key: 'sabado', label: 'Sábado' }, { key: 'domingo', label: 'Domingo' },
]

/** `semana` con la forma que resuelve la API; todos los días con el mismo rango. */
function week(desde, hasta) {
	const keys = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
	return keys.map((key, dow) => ({
		dia_semana: dow,
		dia: key,
		dia_label: DAY_KEYS.find(item => item.key === key).label,
		abierto: true,
		estado: 'con_horario',
		origen: 'todos_los_dias',
		rangos: [{ desde, hasta }],
		cierre: hasta,
	}))
}

/** Respuesta 200 del contrato C3. */
function payload(dias, semana) {
	return {
		timezone: 'America/Argentina/Buenos_Aires',
		day_keys: DAY_KEYS,
		dias: dias.map(day => Object.assign({ dia_label: DAY_KEYS.find(item => item.key === day.dia).label }, day)),
		semana: semana || [],
		hay_dato: dias.length > 0,
		puede_editar: true,
	}
}

/**
 * Monta Index.vue sin DOM. `options.get`/`options.put` devuelven la promesa de cada pedido y
 * `options.confirm` la respuesta a la confirmación.
 */
async function mount(options) {
	const log = { requests: [], commits: [], confirms: 0, confirm: true }
	const confirm = () => { log.confirms++; return log.confirm }
	global.confirm = confirm
	global.window = global.window || {}
	global.window.confirm = confirm
	Object.assign(Vue.prototype, {
		$api: {
			get: route => { log.requests.push(['get', route]); return options.get() },
			put: (route, body) => { log.requests.push(['put', route, plano(body)]); return options.put(body) },
		},
		$store: { commit: (name, value) => log.commits.push([name, value]), state: {}, dispatch: () => Promise.resolve() },
		$bvModal: { msgBoxConfirm: () => Promise.resolve(confirm()), show() {}, hide() {} },
		$toast: { success() {}, error() {}, info() {} },
		can: () => true,
	})
	const vm = new Vue(Object.assign({}, cargar(INDEX).default))
	await flush()
	return { vm, log }
}

/** Texto y valores que el componente (con sus hijos) pondría en pantalla. */
async function screen(vm) {
	const parts = []
	function walk(node, parent) {
		if (!node) {
			return
		}
		if (node.text) {
			parts.push(node.text)
		}
		const data = node.data || {}
		;[data.attrs, data.domProps, data.model && { value: data.model.value }].forEach(bag => {
			if (bag) {
				parts.push(JSON.stringify(bag))
			}
		})
		const options = node.componentOptions
		if (options) {
			const child = new options.Ctor({ parent, propsData: options.propsData, _renderChildren: options.children })
			walk(child._render(), child)
			;(options.children || []).forEach(item => walk(item, parent))
			return
		}
		;(node.children || []).forEach(item => walk(item, parent))
	}
	// La primera pasada dispara los componentes asíncronos; la segunda ya los tiene cargados.
	walk(vm._render(), vm)
	await flush()
	parts.length = 0
	walk(vm._render(), vm)
	return parts.join(' ')
}

const day_of = (vm, key) => vm.days.find(day => day.dia === key)
const sent = log => log.requests.filter(request => request[0] === 'put')
const clean = days => plano(days).map(day => ({ dia: day.dia, rangos: day.rangos }))

function assert_loading_balanced(commits) {
	const on = commits.filter(c => c[0] === 'auth/setLoading' && c[1] === true).length
	const off = commits.filter(c => c[0] === 'auth/setLoading' && c[1] === false).length
	assert.ok(on >= 1, 'No prendió el indicador global de carga.')
	assert.equal(on, off, 'El indicador global de carga quedó prendido.')
	assert.equal(commits.filter(c => c[0] === 'auth/setMessage').pop()[1], '')
}

test('al entrar pide el horario y muestra los días, «Todos los días» y «Así queda tu semana»', async () => {
	const { vm, log } = await mount({
		get: () => Promise.resolve({ data: payload([{ dia: 'lunes', rangos: [{ desde: '09:10', hasta: '12:20' }] }], week('07:45', '11:35')) }),
	})
	assert.deepEqual(log.requests, [['get', 'business-hours']])
	assert.deepEqual(clean(vm.days), [{ dia: 'lunes', rangos: [{ desde: '09:10', hasta: '12:20' }] }])

	const text = await screen(vm)
	assert.match(text, /09:10/)
	assert.match(text, /Así queda tu semana/)
	// La semana es la que resolvió la API: 07:45 no está en ningún día cargado.
	assert.match(text, /07:45/)
	assert.match(text, /Todos los días/, 'Falta «Todos los días» entre los días para agregar.')
	assert.match(text, /Guardar/)
	assert_loading_balanced(log.commits)
	vm.$destroy()
})

test('agregar un día con dos rangos y guardar manda el cuerpo completo de C3 y refresca la semana', async () => {
	const saved = [
		{ dia: 'todos', rangos: [{ desde: '09:00', hasta: '18:00' }] },
		{ dia: 'domingo', rangos: [] },
		{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '13:00' }, { desde: '16:00', hasta: '20:00' }] },
	]
	const { vm, log } = await mount({
		get: () => Promise.resolve({ data: payload([saved[0]]) }),
		put: () => Promise.resolve({ data: payload(saved, week('06:15', '10:05')) }),
	})

	// Día sin rangos = cerrado: viaja con `rangos: []`.
	vm.add_day('domingo')
	while (day_of(vm, 'domingo').rangos.length) {
		vm.remove_range('domingo', 0)
	}
	vm.add_day('lunes')
	while (day_of(vm, 'lunes').rangos.length < 2) {
		vm.add_range('lunes')
	}
	Object.assign(day_of(vm, 'lunes').rangos[0], { desde: '08:00', hasta: '13:00' })
	Object.assign(day_of(vm, 'lunes').rangos[1], { desde: '16:00', hasta: '20:00' })
	// Un día no puede quedar dos veces.
	vm.add_day('lunes')
	assert.equal(vm.days.filter(day => day.dia === 'lunes').length, 1)

	await vm.save()
	await flush()

	assert.equal(sent(log).length, 1)
	const [, route, body] = sent(log)[0]
	assert.equal(route, 'business-hours')
	assert.deepEqual(Object.keys(body), ['dias'])
	const by_key = (a, b) => a.dia.localeCompare(b.dia)
	assert.deepEqual(body.dias.slice().sort(by_key), saved.slice().sort(by_key))
	assert.equal(vm.error_message, '')
	assert.match(await screen(vm), /06:15/, '«Así queda tu semana» tiene que actualizarse con la respuesta.')
	assert_loading_balanced(log.commits)
	vm.$destroy()
})

test('quitar un rango saca sólo ese y quitar un día pide confirmación', async () => {
	const { vm, log } = await mount({
		get: () => Promise.resolve({ data: payload([
			{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '13:00' }, { desde: '16:00', hasta: '20:00' }] },
			{ dia: 'sabado', rangos: [{ desde: '08:00', hasta: '13:00' }] },
		]) }),
	})
	vm.remove_range('lunes', 0)
	assert.deepEqual(plano(day_of(vm, 'lunes').rangos), [{ desde: '16:00', hasta: '20:00' }])

	log.confirm = false
	await vm.remove_day('sabado')
	await flush()
	assert.equal(log.confirms, 1, 'Quitar un día tiene que pedir confirmación.')
	assert.ok(day_of(vm, 'sabado'), 'Sin confirmar, el día se queda.')

	log.confirm = true
	await vm.remove_day('sabado')
	await flush()
	assert.equal(day_of(vm, 'sabado'), undefined)
	assert.ok(day_of(vm, 'lunes'))
	vm.$destroy()
})

test('un rango incompleto no se envía', async () => {
	const { vm, log } = await mount({
		get: () => Promise.resolve({ data: payload([{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '13:00' }] }]) }),
		put: () => Promise.resolve({ data: payload([]) }),
	})
	for (const incomplete of [{ desde: '16:00', hasta: '' }, { desde: '', hasta: '20:00' }]) {
		vm.add_range('lunes')
		const index = day_of(vm, 'lunes').rangos.length - 1
		Object.assign(day_of(vm, 'lunes').rangos[index], incomplete)
		await vm.save()
		await flush()
		assert.equal(sent(log).length, 0, 'Se mandó un rango incompleto.')
		assert.ok(vm.error_message, 'Falta avisar que hay un rango incompleto.')
		assert.deepEqual(plano(day_of(vm, 'lunes').rangos[index]), incomplete, 'Lo escrito no se pierde.')
		vm.remove_range('lunes', index)
	}
	vm.$destroy()
})

test('un 422 deja lo escrito y muestra el mensaje de la API; el resto de las reglas las decide ella', async () => {
	const message = 'En "Lunes", la hora de cierre (09:00) tiene que ser posterior a la de apertura (13:00).'
	const { vm, log } = await mount({
		get: () => Promise.resolve({ data: payload([{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '12:00' }] }]) }),
		put: () => Promise.reject({ response: { status: 422, data: { message } } }),
	})
	Object.assign(day_of(vm, 'lunes').rangos[0], { desde: '13:00', hasta: '09:00' })
	await vm.save()
	await flush()

	assert.equal(sent(log).length, 1, 'En pantalla sólo se frena el rango incompleto.')
	assert.equal(vm.error_message, message)
	assert.deepEqual(plano(day_of(vm, 'lunes').rangos), [{ desde: '13:00', hasta: '09:00' }])
	assert.match(await screen(vm), /tiene que ser posterior a la de apertura/)
	assert_loading_balanced(log.commits)
	vm.$destroy()
})

test('si la carga falla (API anterior) la solapa muestra el error y apaga el indicador', async () => {
	const { vm, log } = await mount({ get: () => Promise.reject({ response: { status: 404, data: {} } }) })
	assert.ok(vm.error_message, 'Falta el mensaje de error de carga.')
	assert.ok((await screen(vm)).includes(vm.error_message), 'El error no se muestra en pantalla.')
	assert_loading_balanced(log.commits)
	vm.$destroy()
})

// ---------------------------------------------------------------------------------------------------------
// CA24 (enmienda E4): guardar una pantalla vacía borraría el horario del negocio
// ---------------------------------------------------------------------------------------------------------

/** Primer botón de la pantalla cuyo texto coincide, con sus atributos y eventos. */
function find_button(vm, text) {
	const text_of = node => node.text || (node.children || (node.componentOptions && node.componentOptions.children) || []).map(text_of).join('')
	let found = null
	;(function walk(node) {
		if (!node || found) {
			return
		}
		const options = node.componentOptions
		const tag = (options && options.tag) || node.tag || ''
		if ((tag === 'b-button' || tag === 'button') && text.test(text_of(node))) {
			found = node
			return
		}
		;(node.children || (options && options.children) || []).forEach(walk)
	})(vm._render())
	return found
}

const is_disabled = button => {
	const attrs = (button.data && button.data.attrs) || {}
	return attrs.disabled === true || attrs.disabled === '' || attrs.disabled === 'disabled'
}

test('CA24: si la carga falla, Guardar queda deshabilitado, save() no llama a la API y se puede reintentar', async () => {
	let fail = true
	const { vm, log } = await mount({
		get: () => fail
			? Promise.reject({ response: { status: 500, data: {} } })
			: Promise.resolve({ data: payload([{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '12:00' }] }]) }),
		put: () => Promise.resolve({ data: payload([]) }),
	})
	const save_button = find_button(vm, /Guardar/)
	assert.ok(save_button, 'Guardar se sigue viendo.')
	assert.equal(is_disabled(save_button), true, 'Guardar tiene que quedar deshabilitado.')
	await vm.save()
	await flush()
	assert.equal(sent(log).length, 0, 'Con la carga fallida no se puede escribir nada.')

	assert.ok(find_button(vm, /Reintentar/), 'Falta la forma de reintentar.')
	fail = false
	await vm.load()
	await flush()
	assert.equal(vm.error_message, '')
	assert.equal(find_button(vm, /Reintentar/), null)
	assert.equal(is_disabled(find_button(vm, /Guardar/)), false)
	vm.$destroy()
})

test('CA24: con horarios cargados, guardar sin ningún día pide confirmación', async () => {
	const { vm, log } = await mount({
		get: () => Promise.resolve({ data: payload([{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '12:00' }] }]) }),
		put: () => Promise.resolve({ data: payload([]) }),
	})
	await vm.remove_day('lunes')
	await flush()
	assert.equal(vm.days.length, 0)

	log.confirms = 0
	log.confirm = false
	await vm.save()
	await flush()
	assert.equal(log.confirms, 1, 'Falta pedir confirmación.')
	assert.equal(sent(log).length, 0, 'Cancelado, no se envía.')

	log.confirm = true
	await vm.save()
	await flush()
	assert.deepEqual(sent(log).map(request => request[2]), [{ dias: [] }])
	vm.$destroy()
})

// ---------------------------------------------------------------------------------------------------------
// Retoques tras mirar la pantalla: un solo aviso ante un 422 y la semana de lunes a domingo
// ---------------------------------------------------------------------------------------------------------

test('el guardado apaga los avisos globales: el 422 se muestra una sola vez, en la pantalla', async () => {
	const { vm } = await mount({
		get: () => Promise.resolve({ data: payload([{ dia: 'lunes', rangos: [{ desde: '08:00', hasta: '12:00' }] }]) }),
	})
	let config = null
	Vue.prototype.$api.put = (route, body, request_config) => {
		config = request_config
		return Promise.reject({ response: { status: 422, data: { message: 'No va.', errors: { dias: ['No va.'] } } } })
	}
	await vm.save()
	await flush()
	// src/main.js: ante una validación de Laravel, sólo `skip_global_validation_toast` frena ese toast.
	assert.equal(config.skip_global_validation_toast, true)
	assert.equal(config.skip_global_error_event, true)
	vm.$destroy()
})

test('«Así queda tu semana» va de lunes a domingo sin tocar lo que mandó la API', async () => {
	const semana = week('08:00', '12:00')
	const original = JSON.stringify(semana)
	const component = cargar('components/abm/horarios/ResolvedWeek.vue').default
	const vm = new Vue(Object.assign({}, component, { propsData: { week: semana, has_data: true } }))
	const text = await screen(vm)
	const positions = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map(label => text.indexOf(label))
	assert.ok(positions.every(position => position >= 0), 'Faltan días.')
	assert.deepEqual(positions, positions.slice().sort((a, b) => a - b), 'La semana no arranca en lunes.')
	assert.equal(JSON.stringify(semana), original, 'La prop no se muta.')
	vm.$destroy()
})
