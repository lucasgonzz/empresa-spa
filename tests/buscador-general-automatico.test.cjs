const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const buscador = cargar('common-vue/components/view/header/buscador-general/Index.vue').default
const modal = cargar('common-vue/components/search/Modal.vue', {
	'@/common-vue/components/display/TableComponent': {},
	'@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue': {},
}).default
const modelo_usuario = cargar('models/user.js').default

/** Prepara los métodos reales del buscador sin montar la interfaz ni contactar la API. */
function preparar_buscador(opciones = {}) {
	const busquedas = []
	const eventos = []
	const componente = Object.assign(buscador.data(), buscador.methods, {
		model_name: 'article',
		modo: 'header',
		owner: { global_search_auto_enabled: true },
		relation_props: [],
		extra_filters_finales: [],
		persistSelection() {},
		$store: { dispatch: (accion, payload) => busquedas.push([accion, payload.query_value]) },
		$emit: (evento, payload) => eventos.push([evento, payload]),
	}, opciones)
	Object.defineProperties(componente, {
		busqueda_automatica_habilitada: {
			get: () => buscador.computed.busqueda_automatica_habilitada.call(componente),
		},
		parsed_shortcuts: {
			get: () => ({ text: componente.query_value, shortcuts: [] }),
		},
	})

	// v-model se ejecuta antes del manejador de input; durante composición espera al input final.
	const escribir = (texto, composing = false) => {
		if (!composing) {
			componente.query_value = texto
		}
		componente.programar_busqueda_automatica({ target: { value: texto, composing } })
	}
	return { componente, escribir, busquedas, eventos }
}

test('General ofrece un interruptor del dueño apagado por defecto', () => {
	const indice = modelo_usuario.properties.findIndex(prop => prop.group_title === 'Buscador general')
	assert.ok(indice >= 0, 'falta la sección Buscador general')
	const opcion = modelo_usuario.properties[indice + 1]
	assert.equal(opcion.key, 'global_search_auto_enabled')
	assert.equal(opcion.type, 'checkbox')
	assert.equal(opcion.value, 0)
	assert.equal(opcion.text, 'Buscar automáticamente')
	assert.equal(opcion.v_if_function, 'is_owner_v_if_function')
})

test('busca una vez al cumplirse dos segundos desde la última edición', contexto => {
	contexto.mock.timers.enable({ apis: ['setTimeout'] })
	const { escribir, busquedas } = preparar_buscador()
	escribir('m')
	contexto.mock.timers.tick(1500)
	escribir('martillo')
	contexto.mock.timers.tick(1999)
	assert.deepEqual(busquedas, [])
	contexto.mock.timers.tick(1)
	assert.deepEqual(busquedas, [['article/aplicar_busqueda_general_exclusiva', 'martillo']])
	contexto.mock.timers.tick(5000)
	assert.equal(busquedas.length, 1)
})

test('la opción apagada o ausente conserva la búsqueda manual y el texto precargado no dispara nada', contexto => {
	contexto.mock.timers.enable({ apis: ['setTimeout'] })
	for (const owner of [null, {}, { global_search_auto_enabled: false }]) {
		const { componente, escribir, busquedas } = preparar_buscador({ owner })
		escribir('martillo')
		contexto.mock.timers.tick(3000)
		assert.deepEqual(busquedas, [])
		componente.buscar('enter')
		assert.deepEqual(busquedas, [['article/aplicar_busqueda_general_exclusiva', 'martillo']])
	}
	const precargado = preparar_buscador({ query_value: 'tornillo' })
	contexto.mock.timers.tick(3000)
	assert.deepEqual(precargado.busquedas, [])
})

test('Enter o la lupa ejecutan de inmediato y consumen la búsqueda programada', contexto => {
	contexto.mock.timers.enable({ apis: ['setTimeout'] })
	for (const origen of ['enter', 'lupa']) {
		const { componente, escribir, busquedas } = preparar_buscador()
		escribir('martillo')
		contexto.mock.timers.tick(1000)
		componente.buscar(origen)
		assert.deepEqual(busquedas, [['article/aplicar_busqueda_general_exclusiva', 'martillo']])
		contexto.mock.timers.tick(3000)
		assert.equal(busquedas.length, 1)
	}
})

test('borrar el texto, componer caracteres o destruir el buscador cancela la búsqueda pendiente', contexto => {
	contexto.mock.timers.enable({ apis: ['setTimeout'] })
	const { componente, escribir, busquedas } = preparar_buscador()
	escribir('m')
	contexto.mock.timers.tick(1000)
	escribir(' ')
	contexto.mock.timers.tick(3000)
	assert.deepEqual(busquedas, [])

	escribir('m')
	componente.cancelar_busqueda_automatica()
	escribir('má', true)
	contexto.mock.timers.tick(3000)
	assert.deepEqual(busquedas, [])
	escribir('má')
	contexto.mock.timers.tick(2000)
	assert.deepEqual(busquedas, [['article/aplicar_busqueda_general_exclusiva', 'má']])

	escribir('martillo')
	buscador.beforeDestroy.call(componente)
	contexto.mock.timers.tick(3000)
	assert.equal(busquedas.length, 1)
})

test('el modal recibe el origen automático y busca aunque Enter elegiría un resultado o crearía un registro', contexto => {
	contexto.mock.timers.enable({ apis: ['setTimeout'] })
	const { escribir, eventos } = preparar_buscador({ modo: 'modal' })
	escribir('martillo')
	contexto.mock.timers.tick(2000)
	const [evento, payload] = eventos[0]
	assert.equal(evento, 'buscar')
	assert.equal(payload.origen, 'automatico')

	const busquedas = []
	const instancia_modal = {
		modal_visible: true,
		loading: true,
		estado_criterio: { pendiente: true },
		search: (...args) => busquedas.push(args),
		pulso_enter: () => assert.fail('una búsqueda automática nunca se trata como un Enter'),
	}
	modal.methods.onBuscarDesdeBuscadorGeneral.call(instancia_modal, payload)
	assert.equal(instancia_modal.query, 'martillo')
	assert.deepEqual(busquedas, [[false, 'automatico']])
})

test('una búsqueda automática del modal reemplaza la solicitud pendiente y no roba el foco', async () => {
	const consultas = []
	const instancia = Object.assign(modal.data(), modal.methods, {
		model_name: 'article',
		searchFromApi: () => true,
		get_global_search_info_param: () => ({ query_value: instancia.query }),
		foco_en_input: () => assert.fail('el temporizador no debe cambiar el foco'),
		$toast: { error: mensaje => assert.fail(mensaje) },
		$api: {
			post: (_ruta, { query_value }) => new Promise(resolve => consultas.push({ query_value, resolve })),
		},
		finishSearch() { this.loading = false },
	})
	Object.defineProperty(instancia, 'search_text', { get: () => instancia.query })

	instancia.onBuscarDesdeBuscadorGeneral({ origen: 'automatico', query_value: 'mar' })
	instancia.onBuscarDesdeBuscadorGeneral({ origen: 'automatico', query_value: 'martillo' })
	assert.deepEqual(consultas.map(consulta => consulta.query_value), ['mar', 'martillo'])

	const resultado = nombre => ({ data: { data: [{ name: nombre }], total: 1, last_page: 1 } })
	consultas[1].resolve(resultado('Martillo'))
	await Promise.resolve()
	consultas[0].resolve(resultado('Marca'))
	await Promise.resolve()
	assert.deepEqual(instancia.results, [{ name: 'Martillo' }])
})

test('si la búsqueda automática falla, Enter reintenta y no usa la selección de una respuesta anterior', async contexto => {
	contexto.mock.timers.enable({ apis: ['setTimeout'] })
	const consultas = []
	const instancia = Object.assign(modal.data(), modal.methods, {
		model_name: 'client',
		searchFromApi: () => true,
		get_global_search_info_param: () => ({ query_value: instancia.query }),
		foco_en_input() {},
		seleccionar_resultado: () => assert.fail('una búsqueda fallida no permite seleccionar, crear o consultar ARCA'),
		$toast: { error() {} },
		$api: {
			post: (_ruta, { query_value }) => new Promise((resolve, reject) => consultas.push({ query_value, resolve, reject })),
		},
	})
	Object.defineProperty(instancia, 'search_text', { get: () => instancia.query })
	const { componente, escribir } = preparar_buscador({
		modo: 'modal',
		$emit: (evento, payload) => {
			if (evento === 'buscar') {
				instancia.onBuscarDesdeBuscadorGeneral(payload)
			}
		},
	})

	escribir('María')
	componente.buscar('lupa')
	escribir('Mariano')
	instancia.al_cambiar_texto_sin_teclado()
	contexto.mock.timers.tick(1999)
	consultas[0].resolve({ data: { data: [{ name: 'María' }], total: 1, last_page: 1 } })
	await Promise.resolve()
	assert.equal(instancia.ya_se_busco, true)

	contexto.mock.timers.tick(1)
	consultas[1].reject(new Error('búsqueda sin respuesta'))
	await Promise.resolve()
	await Promise.resolve()
	assert.equal(instancia.loading, false)
	instancia.pulso_enter()
	assert.deepEqual(consultas.map(consulta => consulta.query_value), ['María', 'Mariano', 'Mariano'])
})
