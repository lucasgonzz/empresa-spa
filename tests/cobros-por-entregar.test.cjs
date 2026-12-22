// Misión soporte-t211-m85 (CA6, parte SPA): ejecutar con
// node --test tests/cobros-por-entregar.test.cjs
// Prueba la función pura src/utils/cobros_por_entregar.js (opción del comercio «contar en la caja del día lo
// cobrado de las ventas pendientes de entrega» y cálculo de «Cobrado / Saldo» de una venta) y que el getter
// motivo_cobro_al_vender_inhabilitado de src/store/vender/vender.js no exija programa de puntos con la opción
// prendida. No levanta servidores ni usa Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga la util recién en cada test: si el archivo no existe, el test falla con el motivo real. */
function util() {
	return cargar('utils/cobros_por_entregar.js')
}

const CAMPO = 'cobros_por_entregar_en_fecha_de_cobro'

// ---------------------------------------------------------------- opcion_activa

test('opcion_activa: el dueño con la opción en 1 la tiene prendida (número, texto o booleano)', () => {
	const { opcion_activa } = util()
	;[1, '1', true].forEach(valor => {
		assert.equal(opcion_activa({ id: 17, [CAMPO]: valor }), true, 'valor ' + String(valor))
	})
})

test('opcion_activa: 0, "0", false, null, ausente o vacío es apagada', () => {
	const { opcion_activa } = util()
	;[0, '0', false, null, undefined, ''].forEach(valor => {
		assert.equal(opcion_activa({ id: 17, [CAMPO]: valor }), false, 'valor ' + String(valor))
	})
	// Una API vieja que no manda el campo: apagada.
	assert.equal(opcion_activa({ id: 17 }), false)
})

test('opcion_activa: sin usuario (null/undefined) es apagada y no rompe', () => {
	const { opcion_activa } = util()
	assert.equal(opcion_activa(null), false)
	assert.equal(opcion_activa(undefined), false)
})

test('opcion_activa: un empleado toma la opción de su dueño, no la propia', () => {
	const { opcion_activa } = util()
	// El empleado tiene su propia columna en 0 (nadie la escribe) pero el dueño la prendió.
	assert.equal(opcion_activa({ id: 50, owner_id: 17, [CAMPO]: 0, owner: { id: 17, [CAMPO]: 1 } }), true)
	// El empleado tiene la columna en 1 por error pero el dueño la apagó: manda el dueño.
	assert.equal(opcion_activa({ id: 50, owner_id: 17, [CAMPO]: 1, owner: { id: 17, [CAMPO]: 0 } }), false)
	// Empleado sin el dueño cargado: apagada.
	assert.equal(opcion_activa({ id: 50, owner_id: 17, [CAMPO]: 1 }), false)
})

// ---------------------------------------------------------------- cobrado_y_saldo

/** Venta a cuenta corriente de un millón con el débito indicado. */
function venta_a_cc(current_acount) {
	return { id: 1, total: 1000000, client_id: 12, current_acount }
}

test('cobrado_y_saldo: débito pagado = todo cobrado y saldo 0', () => {
	const { cobrado_y_saldo } = util()
	const resultado = cobrado_y_saldo(venta_a_cc({ debe: 1000000, status: 'pagado', pagandose: 0 }))
	assert.deepStrictEqual(resultado, { cobrado: 1000000, saldo: 0, a_cuenta_corriente: true })
})

test('cobrado_y_saldo: pagándose (400.000 de 1.000.000) = cobrado 400.000 y saldo 600.000', () => {
	const { cobrado_y_saldo } = util()
	const resultado = cobrado_y_saldo(venta_a_cc({ debe: 1000000, status: 'pagandose', pagandose: 400000 }))
	assert.deepStrictEqual(resultado, { cobrado: 400000, saldo: 600000, a_cuenta_corriente: true })
	// Los importes también llegan como texto desde la API.
	const como_texto = cobrado_y_saldo(venta_a_cc({ debe: '1000000.00', status: 'pagandose', pagandose: '400000.00' }))
	assert.deepStrictEqual(como_texto, { cobrado: 400000, saldo: 600000, a_cuenta_corriente: true })
})

test('cobrado_y_saldo: sin pagar = nada cobrado y todo el saldo', () => {
	const { cobrado_y_saldo } = util()
	const resultado = cobrado_y_saldo(venta_a_cc({ debe: 1000000, status: 'sin_pagar', pagandose: 0 }))
	assert.deepStrictEqual(resultado, { cobrado: 0, saldo: 1000000, a_cuenta_corriente: true })
})

test('cobrado_y_saldo: venta de contado = cobrado el total, sin saldo y fuera de la cuenta corriente', () => {
	const { cobrado_y_saldo } = util()
	// Sin cliente (mostrador).
	assert.deepStrictEqual(cobrado_y_saldo({ id: 2, total: 250000, client_id: null }),
		{ cobrado: 250000, saldo: 0, a_cuenta_corriente: false })
	// Con cliente pero omitida de la cuenta corriente.
	assert.deepStrictEqual(cobrado_y_saldo({ id: 3, total: 250000, client_id: 12, omitir_en_cuenta_corriente: 1 }),
		{ cobrado: 250000, saldo: 0, a_cuenta_corriente: false })
})

test('cobrado_y_saldo: una current_acount sin debe (nota de crédito) no inventa cobros', () => {
	const { cobrado_y_saldo } = util()
	const resultado = cobrado_y_saldo(venta_a_cc({ debe: 0, haber: 50000, status: 'pagado', pagandose: 0 }))
	assert.deepStrictEqual(resultado, { cobrado: 0, saldo: 1000000, a_cuenta_corriente: true })
})

test('cobrado_y_saldo: pagándose nunca supera lo que se debe y sin venta no rompe', () => {
	const { cobrado_y_saldo } = util()
	const tope = cobrado_y_saldo(venta_a_cc({ debe: 1000000, status: 'pagandose', pagandose: 1500000 }))
	assert.deepStrictEqual(tope, { cobrado: 1000000, saldo: 0, a_cuenta_corriente: true })
	assert.deepStrictEqual(cobrado_y_saldo(null), { cobrado: 0, saldo: 0, a_cuenta_corriente: false })
})

// ---------------------------------------------------------------- store de vender

/** Misma armadura que tests/cobro-al-vender-puntos.test.cjs: el módulo real de vender sin red. */
function vender_con_cobro(usuario, puntos) {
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
		auth: { user: usuario },
		puntos: puntos,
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

test('con la opción prendida el cobro al vender no exige programa de puntos', () => {
	// Sin ninguna consulta de puntos en el estado.
	const { getters } = vender_con_cobro({ id: 17, [CAMPO]: 1 }, undefined)
	assert.equal(getters.motivo_cobro_al_vender_inhabilitado, null)
	assert.deepStrictEqual(getters.cobro_al_vender_armado, {
		filas: [{ current_acount_payment_method_id: 4, amount: 1210, caja_id: 7 }],
		error: null,
	})
	// Con un programa que no filtra por medio de pago tampoco bloquea.
	const con_programa_que_no_filtra = vender_con_cobro({ id: 17, [CAMPO]: 1 },
		{ disponible_client_id: 12, disponible_owner_id: 17, filtra_por_medio_de_pago: false })
	assert.equal(con_programa_que_no_filtra.getters.motivo_cobro_al_vender_inhabilitado, null)
})

test('el empleado cobra al vender sin puntos cuando su dueño prendió la opción', () => {
	const empleado = { id: 50, owner_id: 17, [CAMPO]: 0, owner: { id: 17, [CAMPO]: 1 } }
	const { getters } = vender_con_cobro(empleado, undefined)
	assert.equal(getters.motivo_cobro_al_vender_inhabilitado, null)
})

test('con la opción prendida se siguen exigiendo cliente y cuenta corriente', () => {
	const { state, getters } = vender_con_cobro({ id: 17, [CAMPO]: 1 }, undefined)
	state.client = { id: 34 }
	state.cobro_al_vender_cliente_id = 12
	assert.match(getters.motivo_cobro_al_vender_inhabilitado, /Elegí el cliente/)
	state.client = { id: 12 }
	state.omitir_en_cuenta_corriente = 1
	assert.match(getters.motivo_cobro_al_vender_inhabilitado, /cuenta corriente/)
})

test('con la opción apagada o ausente queda igual que hoy: exige el programa de puntos', () => {
	;[{ id: 17 }, { id: 17, [CAMPO]: 0 }, { id: 17, [CAMPO]: null }].forEach(usuario => {
		const sin_consulta = vender_con_cobro(usuario, undefined)
		assert.match(sin_consulta.getters.motivo_cobro_al_vender_inhabilitado, /programa de puntos/)
		const no_filtra = vender_con_cobro(usuario,
			{ disponible_client_id: 12, disponible_owner_id: 17, filtra_por_medio_de_pago: false })
		assert.match(no_filtra.getters.motivo_cobro_al_vender_inhabilitado, /programa/)
		const filtra = vender_con_cobro(usuario,
			{ disponible_client_id: 12, disponible_owner_id: 17, filtra_por_medio_de_pago: true })
		assert.equal(filtra.getters.motivo_cobro_al_vender_inhabilitado, null)
	})
})
