// Misión masquito-puntos-por-metodo-de-pago (CA9): ejecutar con
// node --test tests/cobro-al-vender-puntos.test.cjs
// Prueba la función pura src/utils/cobro_al_vender.js, que arma las filas de `cobro_al_vender` que
// viajan en el POST api/sale (contrato: [{current_acount_payment_method_id, amount, caja_id}]).
// No levanta servidores ni usa Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga la util recién en cada test: si el archivo no existe, el test falla con el motivo real. */
function util() {
	return cargar('utils/cobro_al_vender.js')
}

test('un importe mayor al total de la venta es un error y no genera filas', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: 4, amount: 3000, caja_id: 2 },
		total: 2420,
		hay_cajas: true,
	})
	assert.deepStrictEqual(resultado.filas, [])
	assert.equal(typeof resultado.error, 'string')
	assert.ok(resultado.error.length > 0)
})

test('un importe 0 (o negativo) es un error y no genera filas', () => {
	const { armar_cobro_al_vender } = util()
	;[0, '0', -10].forEach(importe => {
		const resultado = armar_cobro_al_vender({
			renglon: { current_acount_payment_method_id: 4, amount: importe, caja_id: 2 },
			total: 2420,
			hay_cajas: true,
		})
		assert.deepStrictEqual(resultado.filas, [], 'importe ' + importe)
		assert.ok(resultado.error, 'importe ' + importe)
	})
})

test('con importe pero sin medio de pago es un error', () => {
	const { armar_cobro_al_vender } = util()
	;[0, null, '', undefined].forEach(medio => {
		const resultado = armar_cobro_al_vender({
			renglon: { current_acount_payment_method_id: medio, amount: 1210, caja_id: 2 },
			total: 2420,
			hay_cajas: true,
		})
		assert.deepStrictEqual(resultado.filas, [])
		assert.ok(resultado.error)
	})
})

test('sin caja es un error cuando el comercio tiene cajas', () => {
	const { armar_cobro_al_vender } = util()
	;[0, null, '', undefined].forEach(caja => {
		const resultado = armar_cobro_al_vender({
			renglon: { current_acount_payment_method_id: 4, amount: 1210, caja_id: caja },
			total: 2420,
			hay_cajas: true,
		})
		assert.deepStrictEqual(resultado.filas, [])
		assert.ok(resultado.error)
	})
})

test('sin cajas en el comercio la caja no se exige y viaja null', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: 4, amount: 1210, caja_id: 0 },
		total: 2420,
		hay_cajas: false,
	})
	assert.equal(resultado.error, null)
	assert.deepStrictEqual(resultado.filas, [
		{ current_acount_payment_method_id: 4, amount: 1210, caja_id: null },
	])
})

test('un renglón válido da una fila con la forma exacta del contrato', () => {
	const { armar_cobro_al_vender } = util()
	// Los valores llegan como texto desde los selects/inputs: la fila los entrega numéricos.
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: '4', amount: '1210', caja_id: '7' },
		total: 2420,
		hay_cajas: true,
	})
	assert.equal(resultado.error, null)
	assert.deepStrictEqual(resultado.filas, [
		{ current_acount_payment_method_id: 4, amount: 1210, caja_id: 7 },
	])
	assert.equal(typeof resultado.filas[0].current_acount_payment_method_id, 'number')
	assert.equal(typeof resultado.filas[0].amount, 'number')
	assert.deepStrictEqual(Object.keys(resultado.filas[0]).sort(), ['amount', 'caja_id', 'current_acount_payment_method_id'])
})

test('cobrar justo el total es válido (el resto queda en 0)', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglon: { current_acount_payment_method_id: 3, amount: 2420, caja_id: 1 },
		total: 2420,
		hay_cajas: true,
	})
	assert.equal(resultado.error, null)
	assert.equal(resultado.filas.length, 1)
})

test('un renglón vacío (sin importe ni medio) no genera filas ni error: flujo de hoy', () => {
	const { armar_cobro_al_vender } = util()
	;[
		{ current_acount_payment_method_id: 0, amount: '', caja_id: 0 },
		{ current_acount_payment_method_id: null, amount: null, caja_id: null },
		{},
		null,
		undefined,
	].forEach(renglon => {
		const resultado = armar_cobro_al_vender({ renglon: renglon, total: 2420, hay_cajas: true })
		assert.deepStrictEqual(resultado.filas, [])
		assert.equal(resultado.error, null)
	})
})

function carga_de_disponible() {
	const pedidos = []
	const modulo = cargar('store/puntos.js', {
		axios: {
			defaults: {},
			get(url) {
				return new Promise(resolve => pedidos.push({ url, resolve }))
			},
		},
		'@/runtime_config': { env: () => '' },
	}).default
	const state = modulo.state
	const commit = (nombre, valor) => modulo.mutations[nombre](state, valor)
	const consultar = client_id => modulo.actions.getDisponible({ state, commit }, client_id)
	return { state, pedidos, consultar, commit }
}

test('canje y cobro al vender comparten la consulta pendiente del mismo cliente', async () => {
	const { state, pedidos, consultar } = carga_de_disponible()
	const canje = consultar(12)
	const cobro = consultar(12)
	assert.equal(pedidos.length, 1)
	pedidos[0].resolve({ data: { saldo: 5, filtra_por_medio_de_pago: true } })
	await Promise.all([canje, cobro])
	assert.equal(state.client_id, 12)
	assert.equal(state.disponible_client_id, 12)
	assert.equal(state.filtra_por_medio_de_pago, true)
})

test('una respuesta anterior no activa el cobro parcial para otro cliente', async () => {
	const { state, pedidos, consultar } = carga_de_disponible()
	const consulta_anterior = consultar(12)
	const consulta_vigente = consultar(34)
	pedidos[0].resolve({ data: { saldo: 5, filtra_por_medio_de_pago: true } })
	await consulta_anterior
	assert.equal(state.client_id, 34)
	assert.equal(state.disponible_client_id, null)
	assert.equal(state.loading, true)
	assert.equal(state.filtra_por_medio_de_pago, false)

	pedidos[1].resolve({ data: { saldo: 9 } })
	await consulta_vigente
	assert.equal(state.saldo_cliente, 9)
	assert.equal(state.filtra_por_medio_de_pago, false)
})

test('sacar el cliente descarta una consulta de puntos todavía pendiente', async () => {
	const { state, pedidos, consultar, commit } = carga_de_disponible()
	const consulta = consultar(12)
	commit('limpiarCliente')
	pedidos[0].resolve({ data: { saldo: 5, filtra_por_medio_de_pago: true } })
	await consulta
	assert.equal(state.client_id, null)
	assert.equal(state.loading, false)
	assert.equal(state.saldo_cliente, 0)
	assert.equal(state.filtra_por_medio_de_pago, false)
})

test('un ABM vacío detecta si la API permite configurar el primer programa', async () => {
	const respuestas = [{ models: [], filtrado_por_medio_de_pago_disponible: true }, { models: [] }]
	const modulo = cargar('store/sistema_de_puntos.js', {
		axios: { get: () => Promise.resolve({ data: respuestas.shift() }) },
		'@/store/__base_store': opciones => opciones,
	}).default
	const state = modulo.state
	const commit = (nombre, valor) => {
		if (modulo.mutations[nombre]) {
			modulo.mutations[nombre](state, valor)
		}
	}
	await modulo.actions._getModels({ state, commit })
	assert.equal(state.filtrado_por_medio_de_pago_disponible, true)
	await modulo.actions._getModels({ state, commit })
	assert.equal(state.filtrado_por_medio_de_pago_disponible, false)
})

test('un mixto con cuenta corriente arma dos cobros inmediatos y conserva importes y cajas', () => {
	const { armar_cobro_al_vender } = util()
	const resultado = armar_cobro_al_vender({
		renglones: [
			{ current_acount_payment_method_id: 4, amount: '1000,10', caja_id: 1 },
			{ current_acount_payment_method_id: 2, amount: '200,15', caja_id: 2 },
			{},
		],
		total: 2420,
		hay_cajas: true,
	})
	assert.deepStrictEqual(resultado, {
		filas: [
			{ current_acount_payment_method_id: 4, amount: 1000.10, caja_id: 1 },
			{ current_acount_payment_method_id: 2, amount: 200.15, caja_id: 2 },
		],
		error: null,
	})
})

test('valida el importe cobrado combinado y los renglones incompletos', () => {
	const { armar_cobro_al_vender } = util()
	const primer_cobro = { current_acount_payment_method_id: 4, amount: '20.10', caja_id: 2 }
	const segundo_cobro = { current_acount_payment_method_id: 2, amount: '20.20', caja_id: 2 }
	const combinado = { renglones: [primer_cobro, segundo_cobro], total: 40.30, hay_cajas: true }
	assert.equal(armar_cobro_al_vender(combinado).error, null)
	assert.match(armar_cobro_al_vender({ ...combinado, total: 40.29 }).error, /suma/)
	assert.match(armar_cobro_al_vender({
		...combinado,
		renglones: [primer_cobro, { ...segundo_cobro, caja_id: 0 }],
	}).error, /caja/)
})

function vender_con_cobro() {
	const modulo = cargar('store/vender/vender.js', {
		axios: { defaults: {} },
		moment: require('moment'),
		'@/utils/fecha_automatica_de_venta': cargar('utils/fecha_automatica_de_venta.js', { moment: require('moment') }),
		'@/runtime_config': { env: () => '' },
		'@/utils/guardia_cotizaciones_articulos': { instalar_guardia_cotizaciones() {} },
		'@/store/vender/previus_sales': {},
		'@/store/vender/current_acount_payment_methods': {},
		'@/store/vender/current_acount_payment_methods_with_discounts': {},
		'@/mixins/model_functions': {},
	}).default
	const state = { ...modulo.state, client: { id: 12 }, total: 2420 }
	const rootState = {
		auth: { user: { id: 17 } },
		puntos: { disponible_client_id: 12, disponible_owner_id: 17, filtra_por_medio_de_pago: true },
		caja: { models: [{ id: 7 }] },
	}
	const getters = {}
	for (const [nombre, getter] of Object.entries(modulo.getters)) {
		Object.defineProperty(getters, nombre, {
			get: () => getter(state, getters, rootState, {}),
		})
	}
	const cambiar = (campo, valor) => modulo.mutations.actualizar_cobro_al_vender(state, { id: 1, campo, valor, owner_id: 17 })
	modulo.mutations.reset_cobro_al_vender(state)
	cambiar('current_acount_payment_method_id', 4)
	cambiar('amount', 1210)
	cambiar('caja_id', 7)
	return { modulo, state, rootState, getters }
}

test('un refresco de saldo del dueño y cliente verificados conserva el cobro', () => {
	const { rootState, getters } = vender_con_cobro()
	rootState.puntos.loading = true
	assert.deepStrictEqual(getters.cobro_al_vender_armado, {
		filas: [{ current_acount_payment_method_id: 4, amount: 1210, caja_id: 7 }],
		error: null,
	})
})

test('un cobro cargado bloquea si deja de estar habilitado, hasta que se quite', () => {
	const { modulo, state, rootState, getters } = vender_con_cobro()
	rootState.puntos.filtra_por_medio_de_pago = false
	assert.equal(state.cobro_al_vender[0].amount, 1210)
	assert.match(getters.cobro_al_vender_armado.error, /programa/)
	modulo.mutations.quitar_cobro_al_vender(state, 1)
	assert.deepStrictEqual(getters.cobro_al_vender_armado, { filas: [], error: null })
})

test('un cobro pendiente no puede pasar a otra cuenta o comercio', () => {
	const { state, rootState, getters } = vender_con_cobro()
	state.client = { id: 34 }
	rootState.puntos.disponible_client_id = 34
	assert.match(getters.cobro_al_vender_armado.error, /Elegí el cliente/)
	state.client = { id: 12 }
	rootState.puntos.disponible_client_id = 12
	rootState.auth.user.id = 92
	rootState.puntos.disponible_owner_id = 92
	assert.match(getters.cobro_al_vender_armado.error, /Volvé al comercio/)
	assert.equal(state.cobro_al_vender[0].amount, 1210)
})

test('el listado inicial del ABM consulta la capacidad aunque la búsqueda esté vacía', async () => {
	const pedidos = []
	const modulo = cargar('store/sistema_de_puntos.js', {
		axios: {
			get(url) {
				pedidos.push(url)
				return Promise.resolve({ data: { models: [], filtrado_por_medio_de_pago_disponible: true } })
			},
		},
		'@/store/__base_store': opciones => {
			opciones.actions.runListadoPorDefecto = () => Promise.resolve({ models: [] })
			return opciones
		},
	}).default
	const state = modulo.state
	const commit = (nombre, valor) => modulo.mutations[nombre](state, valor)
	const resultado = await modulo.actions.runListadoPorDefecto({ state, commit })
	assert.deepStrictEqual(resultado, { models: [] })
	assert.deepStrictEqual(pedidos, ['/api/sistema-de-puntos'])
	assert.equal(state.filtrado_por_medio_de_pago_disponible, true)
})
