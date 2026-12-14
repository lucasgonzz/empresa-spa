// Misión soporte-t221-m63 (ticket #221, La Martina): punto fiscal por sucursal para cada medio de pago.
// Tests de aceptación EN ROJO: los módulos y componentes que prueban todavía no existen.
//
// Contrato fijo con la API: cada método de pago trae/recibe `branch_afip_information_ids`, un mapa
// {address_id: afip_information_id} (null borra todos, ausente conserva). El global `afip_information_id` sigue.
//
// Ejecutar con: node --test tests/punto-fiscal-por-sucursal-t221.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')

/** Lee una fuente de src/ como texto. */
function leer(ruta) {
	return fs.readFileSync(path.join(raiz, 'src', ruta), 'utf8')
}

/** Utilidad nueva (pura) y la existente, que delega en ella con un contexto. */
function sucursal() { return cargar('utils/punto_fiscal_por_sucursal.js') }
function base() { return cargar('utils/punto_fiscal_por_medio_de_pago.js') }

// Datos: sucursales 1 y 2; puntos 10 (suc. 1), 11 (suc. 2), 12 (otro, sin sucursal).
const PUNTOS = [{ id: 10, address_id: 1 }, { id: 11, address_id: 2 }, { id: 12, address_id: null }]
const MAPA = { 1: 10, 2: 11 }
const MEDIOS = [
	{ id: 1, name: 'Efectivo' },
	{ id: 2, name: 'Débito', branch_afip_information_ids: MAPA },
	{ id: 3, name: 'Transferencia', branch_afip_information_ids: MAPA },
	{ id: 4, name: 'Crédito', branch_afip_information_ids: MAPA },
	{ id: 5, name: 'Cheque' },
	{ id: 6, name: 'Global legado', afip_information_id: 12 },
	{ id: 7, name: 'Conflicto', branch_afip_information_ids: { 1: 12 } },
	{ id: 8, name: 'Punto fuera del catálogo', branch_afip_information_ids: { 1: 99 } },
]

/** Filas con plata de los ids de medios dados. */
function filas(...ids) {
	return ids.map(id => ({ current_acount_payment_method_id: id, amount: 100, amount_cotizado: null }))
}

/** Resuelve con el contexto dado (sucursal, medio expreso, reparto confirmado). */
function resolver(ids, address_id, contexto = {}, permitidos = null) {
	return base().resolver_punto_fiscal(filas(...ids), MEDIOS, PUNTOS, permitidos, Object.assign({
		address_id, medio_expreso_id: 0, reparto_confirmado: false,
	}, contexto))
}

test('mapa_de_puntos_del_medio normaliza el mapa y descarta basura', () => {
	const { mapa_de_puntos_del_medio } = sucursal()
	assert.deepEqual(mapa_de_puntos_del_medio({ branch_afip_information_ids: { 1: '10', 2: 0, 3: null } }), { 1: 10 })
	assert.deepEqual(mapa_de_puntos_del_medio({ branch_afip_information_ids: [] }), {})
	assert.deepEqual(mapa_de_puntos_del_medio({}), {})
	assert.deepEqual(mapa_de_puntos_del_medio(null), {})
})

test('mapa_para_guardar manda null cuando no queda ninguna fila y limpia los vacíos', () => {
	const { mapa_para_guardar } = sucursal()
	assert.equal(mapa_para_guardar({}), null)
	assert.equal(mapa_para_guardar({ 1: null, 2: 0, 3: '' }), null)
	assert.deepEqual(mapa_para_guardar({ 1: '10', 2: null }), { 1: 10 })
})

test('pago único: expreso Débito elige el punto de cada sucursal', () => {
	assert.deepEqual(resolver([2], 1, { medio_expreso_id: 2 }), { estado: 'unico', afip_information_id: 10 })
	assert.deepEqual(resolver([2], 2, { medio_expreso_id: 2 }), { estado: 'unico', afip_information_id: 11 })
})

test('pago único: Transferencia y Crédito confirmados también', () => {
	assert.equal(resolver([3], 1, { medio_expreso_id: 3 }).afip_information_id, 10)
	assert.equal(resolver([4], 2, { medio_expreso_id: 4 }).afip_information_id, 11)
})

test('pago único: sin elección expresa (Crédito precargado) no elige punto', () => {
	assert.deepEqual(resolver([4], 1, { medio_expreso_id: 0 }), { estado: 'sin_confirmar', afip_information_id: null })
})

test('pago único: la confirmación de otro medio no vale para éste', () => {
	assert.equal(resolver([4], 1, { medio_expreso_id: 2 }).estado, 'sin_confirmar')
})

test('pago único: con el medio sin punto en esa sucursal no hay punto', () => {
	assert.equal(resolver([2], 3, { medio_expreso_id: 2 }).estado, 'sin_asignar')
})

test('el punto del mapa tiene que estar en el catálogo del negocio', () => {
	assert.equal(resolver([8], 1, { medio_expreso_id: 8 }).estado, 'sin_asignar')
})

test('el punto del mapa tiene que ser de los que ofrece el select de la sucursal', () => {
	assert.equal(resolver([2], 1, { medio_expreso_id: 2 }, [11]).estado, 'fuera_de_la_sucursal')
})

test('sin ningún mapa en el negocio sigue el comportamiento legado', () => {
	const sin_mapa = [{ id: 1, afip_information_id: 10 }, { id: 2, afip_information_id: 10 }]
	const resultado = base().resolver_punto_fiscal(filas(1, 2), sin_mapa, PUNTOS, null, {
		address_id: 1, medio_expreso_id: 0, reparto_confirmado: false,
	})
	assert.deepEqual(resultado, { estado: 'unico', afip_information_id: 10 })
	assert.equal(sucursal().resolver_punto_fiscal_por_sucursal(filas(1), sin_mapa, PUNTOS, null, { address_id: 1 }), null)
})

test('un medio con punto global y sin mapa sigue legado aunque otros tengan mapa', () => {
	assert.deepEqual(resolver([6], 1), { estado: 'unico', afip_information_id: 12 })
})

test('mixto Efectivo + Débito confirmado usa el punto de la sucursal', () => {
	assert.deepEqual(resolver([1, 2], 1, { reparto_confirmado: true }), { estado: 'unico', afip_information_id: 10 })
	assert.equal(resolver([1, 2], 2, { reparto_confirmado: true }).afip_information_id, 11)
})

test('mixto sin confirmar por el modal no elige punto (previsualización)', () => {
	assert.equal(resolver([1, 2], 1, { reparto_confirmado: false }).estado, 'sin_confirmar')
})

test('mixto sin transferencia/débito/crédito usa el único punto configurado de la sucursal', () => {
	assert.deepEqual(resolver([1, 5], 1, { reparto_confirmado: true }), { estado: 'unico', afip_information_id: 10 })
	assert.equal(resolver([1, 5], 2, { reparto_confirmado: true }).afip_information_id, 11)
})

test('mixto con medios configurados que coinciden usa ese punto', () => {
	assert.equal(resolver([2, 3, 4], 1, { reparto_confirmado: true }).afip_information_id, 10)
})

test('mixto con conflicto explícito entre medios queda manual', () => {
	assert.deepEqual(resolver([2, 7], 1, { reparto_confirmado: true }), { estado: 'distintos', afip_information_id: null })
})

test('mixto en sucursal sin modalidad configurada no inventa punto', () => {
	assert.notEqual(resolver([1, 5], 3, { reparto_confirmado: true }).estado, 'unico')
})

test('mixto de filas del mismo medio no cuenta como mixto de medios distintos', () => {
	assert.equal(resolver([2, 2], 1, { reparto_confirmado: false, medio_expreso_id: 0 }).estado, 'sin_confirmar')
})

test('las filas sin plata no cuentan para el mixto', () => {
	const filas_con_cero = [
		{ current_acount_payment_method_id: 1, amount: 100, amount_cotizado: null },
		{ current_acount_payment_method_id: 2, amount: 0, amount_cotizado: null },
	]
	const resultado = base().resolver_punto_fiscal(filas_con_cero, MEDIOS, PUNTOS, null, {
		address_id: 1, medio_expreso_id: 0, reparto_confirmado: true,
	})
	assert.notEqual(resultado.estado, 'unico')
})

test('firma_del_reparto cambia con medios o importes y no con el orden de claves', () => {
	const { firma_del_reparto } = sucursal()
	const a = firma_del_reparto(filas(1, 2))
	assert.equal(a, firma_del_reparto(filas(1, 2)))
	assert.notEqual(a, firma_del_reparto(filas(1, 3)))
	assert.notEqual(a, firma_del_reparto([{ current_acount_payment_method_id: 1, amount: 50 }, { current_acount_payment_method_id: 2, amount: 100 }]))
	assert.equal(firma_del_reparto([]), '')
})

// ---- ABM: filas por sucursal en Métodos de pago ----

test('el modelo del método de pago declara branch_afip_information_ids con editor propio y la opción del dueño', () => {
	const props = cargar('models/current_acount_payment_method.js').default.properties
	const prop = props.find(p => p.key === 'branch_afip_information_ids')
	assert.ok(prop, 'falta la prop')
	assert.equal(typeof prop.form_component, 'function')
	assert.equal(prop.v_if_function, 'punto_fiscal_por_medio_de_pago_v_if_function')
	assert.equal(prop.not_show_on_table, true)
	assert.ok(props.find(p => p.key === 'afip_information_id'), 'el global legado sigue')
})

/** Contexto falso del editor por sucursal. */
function editor(modelo, extra = {}) {
	return Object.assign({
		model: modelo,
		$set(objeto, clave, valor) { objeto[clave] = valor },
		hasExtencion: () => false,
		$store: { state: {
			afip_information: { models: PUNTOS.concat([{ id: 13, address_id: 2 }]) },
			address: { models: [{ id: 1, street: 'Centro' }, { id: 2, street: 'Norte' }] },
		} },
	}, extra)
}

test('el editor ofrece «Sin punto» y los puntos de esa sucursal o sin sucursal', () => {
	const comp = cargar('components/abm/payment-methods/BranchAfipInformations.vue').default
	const opciones = comp.methods.options_for_address.call(editor({}), 1)
	assert.deepEqual(opciones.map(o => o.value), [null, 10, 12])
	const de_la_2 = comp.methods.options_for_address.call(editor({}), 2)
	assert.deepEqual(de_la_2.map(o => o.value), [null, 11, 12, 13])
})

test('el editor guarda el mapa y manda null cuando se borra el último punto', () => {
	const comp = cargar('components/abm/payment-methods/BranchAfipInformations.vue').default
	const modelo = {}
	const ctx = editor(modelo)
	comp.methods.set_branch_point.call(ctx, 1, 10)
	assert.deepEqual(modelo.branch_afip_information_ids, { 1: 10 })
	comp.methods.set_branch_point.call(ctx, 2, 11)
	assert.deepEqual(modelo.branch_afip_information_ids, { 1: 10, 2: 11 })
	comp.methods.set_branch_point.call(ctx, 1, null)
	comp.methods.set_branch_point.call(ctx, 2, null)
	assert.equal(modelo.branch_afip_information_ids, null)
})

test('el editor lee el valor actual de una sucursal y tolera arreglo vacío o ausencia', () => {
	const comp = cargar('components/abm/payment-methods/BranchAfipInformations.vue').default
	assert.equal(comp.methods.point_for_address.call(editor({ branch_afip_information_ids: { 2: 11 } }), 2), 11)
	assert.equal(comp.methods.point_for_address.call(editor({ branch_afip_information_ids: [] }), 2), null)
	assert.equal(comp.methods.point_for_address.call(editor({}), 2), null)
})

// ---- Vender: elección expresa y reparto confirmado ----

test('el store de Vender guarda la elección expresa y la firma del reparto confirmado', () => {
	const fuente = leer('store/vender/vender.js')
	assert.match(fuente, /medio_de_pago_expreso_id:\s*0/)
	assert.match(fuente, /reparto_confirmado_firma:\s*''/)
	assert.match(fuente, /set_medio_de_pago_expreso_id\(state, value\)/)
	assert.match(fuente, /set_reparto_confirmado_firma\(state, value\)/)
})

test('el botón «Listo» del modal confirma el reparto; limpiar Vender lo borra', () => {
	assert.match(leer('components/vender/modals/payment-methods/Buttons.vue'), /set_reparto_confirmado_firma/)
	const limpiar = leer('mixins/vender/limpiar_vender.js')
	assert.match(limpiar, /set_reparto_confirmado_firma', ''\)/)
	assert.match(limpiar, /set_medio_de_pago_expreso_id', 0\)/)
})

test('elegir el medio con el select o el teclado es un gesto expreso; hay un botón de confirmar para el precargado', () => {
	const fuente = leer('components/vender/components/remito/header-2/payment-method-afip-information/PaymentMethod.vue')
	assert.match(fuente, /data-testid="venta-confirmar-medio-pago"/)
	assert.match(fuente, /aria-label/)
	assert.match(fuente, /confirmar_medio_de_pago/)
	assert.match(fuente, /on_payment_method_change\(\) \{[\s\S]*?marcar_medio_expreso/)
	assert.match(fuente, /select_payment_method_by_index\(index\) \{[\s\S]*?marcar_medio_expreso/)
})

test('el mixin de Vender pasa la sucursal y la confirmación al resolver', () => {
	const fuente = leer('mixins/vender/punto_fiscal_por_medio_de_pago.js')
	assert.match(fuente, /medio_expreso_id/)
	assert.match(fuente, /reparto_confirmado/)
	assert.match(fuente, /firma_del_reparto/)
	assert.match(fuente, /sin_confirmar/)
})

test('sin async/await ni archivos temporales en lo nuevo', () => {
	const nuevos = [
		'utils/punto_fiscal_por_sucursal.js',
		'components/abm/payment-methods/BranchAfipInformations.vue',
	]
	nuevos.forEach(ruta => {
		assert.doesNotMatch(leer(ruta), /\basync\b|\bawait\b/, ruta)
	})
})
