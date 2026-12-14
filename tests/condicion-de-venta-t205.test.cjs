// Misión soporte-t205-m67 (ticket #205, Doblep Herrajes): columna opcional «Condición de venta» en el listado
// de Ventas. Este archivo cubre la REGLA de clasificación y la celda que la usa (CA1 a CA4 del PLAN).
//
//   CA1  Contado: mostrador (client_id null / 0 / ''), contado con cliente (omitir_en_cuenta_corriente = 1).
//   CA2  Cuenta corriente aunque la deuda ya se haya pagado; no se deduce por el nombre del medio de pago.
//   CA3  save_current_acount = 0 no atribuye un débito inexistente; omitir null; fila incompleta;
//        consolidación -> vacío; venta null -> vacío sin tirar.
//   CA4  El método de celda `get_sale_condicion_de_venta` (mixins/model_functions.js) devuelve lo mismo que la
//        regla pura y la prop de models/sale.js lo declara como su `function`.
//
// Ejecutar con: node --test tests/condicion-de-venta-t205.test.cjs
// Sin servidores ni Playwright: funciones puras con el cargador de módulos ESM (tests/helpers).
//
// IMPORTANTE: los módulos a probar se cargan DENTRO de cada test (no arriba del archivo). Así, mientras la
// implementación no exista, cada caso falla por separado con un mensaje que dice qué falta, en vez de que el
// archivo entero reviente al cargarse.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Raíz del repo, para chequear que existan los archivos que implementa la misión.
const RAIZ = path.resolve(__dirname, '..')

// Textos exactos que ve el usuario en la celda.
const CONTADO = 'Contado'
const CUENTA_CORRIENTE = 'Cuenta corriente'

/**
 * Carga la regla pura de src/utils/condicion_de_venta.js. Si el archivo no existe falla con un mensaje claro
 * (el rojo esperado antes de implementar), en lugar de un error de carga.
 *
 * @returns {{condicion_de_venta: Function, CONDICION_CONTADO: string, CONDICION_CUENTA_CORRIENTE: string}}
 */
function cargar_regla() {
	assert.ok(
		fs.existsSync(path.join(RAIZ, 'src', 'utils', 'condicion_de_venta.js')),
		'falta src/utils/condicion_de_venta.js (la regla pura condicion_de_venta(sale))'
	)
	const modulo = cargar('utils/condicion_de_venta.js')
	assert.equal(typeof modulo.condicion_de_venta, 'function', 'utils/condicion_de_venta.js debe exportar condicion_de_venta(sale)')
	return modulo
}

/**
 * Carga el mixin global de funciones de modelo con sus imports pesados reemplazados por vacíos (misma técnica
 * que tests/total-facturas-por-defecto.test.cjs): la celda no usa moment, dexie ni los otros mixins.
 *
 * @returns {object} El objeto del mixin (con `.methods`).
 */
function cargar_mixin() {
	return cargar('mixins/model_functions.js', {
		'moment': function () {},
		'@/common-vue/mixins/dates': {},
		'@/mixins/vender/select_payment_methods': {},
		'@/offline/db': {},
	}).default
}

/**
 * Arma una venta como la devuelve el listado (Sale completa de la API) con los campos que importan.
 *
 * @param {object} campos Campos que pisan los de una venta base (mostrador con cliente 7, sin omitir).
 * @returns {object}
 */
function venta(campos) {
	return Object.assign({
		client_id: 7,
		omitir_en_cuenta_corriente: 0,
		save_current_acount: 1,
		is_consolidacion_facturacion: 0,
	}, campos)
}

// ---------------------------------------------------------------------------------------------------------
// CA1 — Contado
// ---------------------------------------------------------------------------------------------------------

test('CA1 Contado: mostrador, cliente 0/\'\' y contado con cliente (omitir)', function () {
	const regla = cargar_regla()
	const f = regla.condicion_de_venta

	// Las constantes exportadas son los textos de la celda.
	assert.equal(regla.CONDICION_CONTADO, CONTADO)
	assert.equal(regla.CONDICION_CUENTA_CORRIENTE, CUENTA_CORRIENTE)

	// Mostrador: sin cliente, en sus tres formas (null, 0, '') y también con la clave ausente.
	assert.equal(f(venta({ client_id: null })), CONTADO, 'mostrador: client_id null')
	assert.equal(f(venta({ client_id: 0 })), CONTADO, 'mostrador: client_id 0')
	assert.equal(f(venta({ client_id: '' })), CONTADO, "mostrador: client_id ''")
	assert.equal(f(venta({ client_id: '0' })), CONTADO, "mostrador: client_id '0' serializado")
	assert.equal(f({ omitir_en_cuenta_corriente: 0, save_current_acount: 1 }), CONTADO, 'mostrador: sin la clave client_id')

	// Contado con cliente: el vendedor pidió omitir la cuenta corriente (número, string y booleano).
	assert.equal(f(venta({ omitir_en_cuenta_corriente: 1 })), CONTADO, 'contado con cliente: omitir 1')
	assert.equal(f(venta({ omitir_en_cuenta_corriente: '1' })), CONTADO, "contado con cliente: omitir '1' (string)")
	assert.equal(f(venta({ omitir_en_cuenta_corriente: true })), CONTADO, 'contado con cliente: omitir true')

	// Un cliente con id string también cuenta como cliente: con omitir sigue siendo contado.
	assert.equal(f(venta({ client_id: '7', omitir_en_cuenta_corriente: 1 })), CONTADO, "cliente '7' con omitir")
})

// ---------------------------------------------------------------------------------------------------------
// CA2 — Cuenta corriente aunque se haya pagado; sin deducir por medio de pago
// ---------------------------------------------------------------------------------------------------------

test('CA2 Cuenta corriente con débito, aunque esté pagado; no deduce por medio de pago', function () {
	const f = cargar_regla().condicion_de_venta

	// Con débito sin pagar.
	assert.equal(
		f(venta({ current_acount: { status: 'sin_pagar', saldo: 1500, pagado: 0 } })),
		CUENTA_CORRIENTE,
		'débito sin pagar'
	)

	// La misma venta con la deuda ya cobrada (status pagado, saldo 0, pagado = importe): la condición describe
	// cómo se hizo la venta, no cambia al cobrar.
	assert.equal(
		f(venta({ current_acount: { status: 'pagado', saldo: 0, pagado: 1500 } })),
		CUENTA_CORRIENTE,
		'débito pagado (current_acount pagado / saldo 0)'
	)

	// Pagada, y con métodos de pago de apariencia contado (Efectivo): sigue siendo cuenta corriente.
	assert.equal(
		f(venta({
			current_acount: { status: 'pagado', saldo: 0, pagado: 1500 },
			current_acount_payment_methods: [{ name: 'Efectivo' }],
		})),
		CUENTA_CORRIENTE,
		'pagada con método de pago Efectivo'
	)
	assert.equal(
		f(venta({ current_acount_payment_method: { name: 'Efectivo' } })),
		CUENTA_CORRIENTE,
		'a cliente, con medio de pago Efectivo en el campo singular'
	)

	// Venta to_check: el débito todavía no se creó (current_acount null) y igual es a cuenta corriente.
	assert.equal(f(venta({ current_acount: null })), CUENTA_CORRIENTE, 'current_acount null (débito aún no creado)')

	// Un hasOne puede traer una nota de crédito (devolución) en venta de contado: no cambia el resultado.
	assert.equal(
		f(venta({ client_id: null, current_acount: { status: 'nota_credito', saldo: 0, pagado: 0 } })),
		CONTADO,
		'mostrador con una nota de crédito en current_acount: no se atribuye débito'
	)

	// El nombre engañoso del medio de pago no decide: mostrador con medio «Cuenta corriente» es Contado...
	assert.equal(
		f(venta({ client_id: null, current_acount_payment_method: { name: 'Cuenta corriente' } })),
		CONTADO,
		"mostrador con medio de pago llamado 'Cuenta corriente'"
	)
	assert.equal(
		f(venta({
			client_id: 0,
			current_acount_payment_methods: [{ name: 'Cuenta corriente' }],
		})),
		CONTADO,
		"mostrador con lista de medios [{name: 'Cuenta corriente'}]"
	)
	// ...y contado con cliente (omitir) también, aunque el medio se llame «Cuenta corriente» y haya saldo.
	assert.equal(
		f(venta({
			omitir_en_cuenta_corriente: 1,
			current_acount_payment_method: { name: 'Cuenta corriente' },
			current_acount: { status: 'sin_pagar', saldo: 900, pagado: 0 },
		})),
		CONTADO,
		"omitir=1 con medio 'Cuenta corriente' y un saldo pendiente: no se deduce por saldo ni por nombre"
	)
})

// ---------------------------------------------------------------------------------------------------------
// CA3 — Registros previos sin datos concluyentes, omisión explícita, consolidación, null
// ---------------------------------------------------------------------------------------------------------

test('CA3 save_current_acount 0 no atribuye débito; omitir null; fila incompleta; consolidación; null', function () {
	const regla = cargar_regla()
	const f = regla.condicion_de_venta

	// Venta histórica con el tilde «guardar en cuenta corriente» destildado (o la extensión de facturar antes):
	// con cliente, sin omitir, save_current_acount = 0 y sin débito -> contado, no se inventa un débito.
	assert.equal(f(venta({ save_current_acount: 0, current_acount: null })), CONTADO, 'save_current_acount 0')
	assert.equal(f(venta({ save_current_acount: '0', current_acount: null })), CONTADO, "save_current_acount '0'")
	assert.equal(f(venta({ save_current_acount: false })), CONTADO, 'save_current_acount false')

	// omitir_en_cuenta_corriente NULL (la columna es nullable en registros viejos): no omite, va a cuenta.
	assert.equal(f(venta({ omitir_en_cuenta_corriente: null })), CUENTA_CORRIENTE, 'omitir null con save 1')
	assert.equal(f(venta({ omitir_en_cuenta_corriente: '0' })), CUENTA_CORRIENTE, "omitir '0' (string)")

	// save_current_acount null: la columna tiene default 1, se trata como 1.
	assert.equal(f(venta({ save_current_acount: null })), CUENTA_CORRIENTE, 'save_current_acount null = default 1')

	// Fila incompleta (cliente y nada más: respuesta vieja u offline): default de las columnas -> cuenta corriente.
	assert.equal(f({ client_id: 7 }), CUENTA_CORRIENTE, 'sólo client_id')
	assert.equal(f({ client_id: 7, omitir_en_cuenta_corriente: null, save_current_acount: null }), CUENTA_CORRIENTE, 'campos null')
	// Fila incompleta pero sin cliente: contado.
	assert.equal(f({}), CONTADO, 'objeto vacío: sin cliente es mostrador')

	// La omisión explícita gana aunque save_current_acount sea 1 o 0.
	assert.equal(f(venta({ omitir_en_cuenta_corriente: 1, save_current_acount: 0 })), CONTADO, 'omitir 1 y save 0')

	// Consolidación de facturación: venta contenedora, no es una venta real -> celda vacía, sin importar el resto.
	assert.equal(
		f({ is_consolidacion_facturacion: 1, client_id: 7, omitir_en_cuenta_corriente: 1, save_current_acount: 0 }),
		'',
		'consolidación con cliente'
	)
	assert.equal(f({ is_consolidacion_facturacion: 1, client_id: null }), '', 'consolidación sin cliente')
	assert.equal(f({ is_consolidacion_facturacion: '1', client_id: 7 }), '', "consolidación con flag '1'")
	// Una venta común con el flag en 0 / '0' / null no es consolidación.
	assert.equal(f(venta({ is_consolidacion_facturacion: 0 })), CUENTA_CORRIENTE, 'flag consolidación 0')
	assert.equal(f(venta({ is_consolidacion_facturacion: '0' })), CUENTA_CORRIENTE, "flag consolidación '0'")
	assert.equal(f(venta({ is_consolidacion_facturacion: null })), CUENTA_CORRIENTE, 'flag consolidación null')

	// Sin datos de venta no tira.
	assert.doesNotThrow(function () { regla.condicion_de_venta(null) }, 'condicion_de_venta(null) no debe tirar')
	assert.doesNotThrow(function () { regla.condicion_de_venta(undefined) }, 'condicion_de_venta(undefined) no debe tirar')
	assert.equal(f(null), '', 'null -> vacío')
	assert.equal(f(undefined), '', 'undefined -> vacío')
})

// ---------------------------------------------------------------------------------------------------------
// CA4 — La celda usa la regla
// ---------------------------------------------------------------------------------------------------------

test('CA4 get_sale_condicion_de_venta del mixin = condicion_de_venta', function () {
	const mixin = cargar_mixin()
	assert.equal(
		typeof mixin.methods.get_sale_condicion_de_venta,
		'function',
		'falta get_sale_condicion_de_venta en src/mixins/model_functions.js'
	)
	const regla = cargar_regla()

	// Mismas ventas de CA1 a CA3: la celda tiene que devolver exactamente lo mismo que la regla.
	const ventas = [
		venta({ client_id: null }),
		venta({ client_id: 0 }),
		venta({ client_id: '' }),
		venta({ omitir_en_cuenta_corriente: 1 }),
		venta({ omitir_en_cuenta_corriente: '1' }),
		venta({ current_acount: { status: 'sin_pagar' } }),
		venta({ current_acount: { status: 'pagado', saldo: 0 }, current_acount_payment_methods: [{ name: 'Efectivo' }] }),
		venta({ current_acount: null }),
		venta({ client_id: null, current_acount_payment_method: { name: 'Cuenta corriente' } }),
		venta({ save_current_acount: 0 }),
		venta({ save_current_acount: '0' }),
		venta({ omitir_en_cuenta_corriente: null }),
		{ client_id: 7 },
		{ is_consolidacion_facturacion: 1, client_id: 7, omitir_en_cuenta_corriente: 1, save_current_acount: 0 },
	]
	ventas.forEach(function (una_venta, indice) {
		// `this` y `prop` no los usa la celda: se pasan como en la llamada real de common-vue (getFunctionValue).
		const esperado = regla.condicion_de_venta(una_venta)
		const celda = mixin.methods.get_sale_condicion_de_venta.call({}, una_venta, { key: 'condicion_de_venta' })
		assert.equal(celda, esperado, 'la celda difiere de la regla en la venta #' + indice)
	})

	// Resultados concretos (no sólo igualdad con la regla: protege de una regla rota que devuelva siempre lo mismo).
	assert.equal(mixin.methods.get_sale_condicion_de_venta.call({}, venta({ client_id: null })), CONTADO)
	assert.equal(mixin.methods.get_sale_condicion_de_venta.call({}, venta({})), CUENTA_CORRIENTE)

	// Tolerante a venta null / undefined: celda vacía, sin tirar.
	assert.equal(mixin.methods.get_sale_condicion_de_venta.call({}, null), '')
	assert.equal(mixin.methods.get_sale_condicion_de_venta.call({}, undefined), '')
})

test('CA4 la prop condicion_de_venta de models/sale.js declara function get_sale_condicion_de_venta', function () {
	const modelo = cargar('models/sale.js').default
	const prop = modelo.properties.filter(function (p) { return p.key === 'condicion_de_venta' })[0]
	assert.ok(prop, "models/sale.js no declara la prop con key 'condicion_de_venta'")
	assert.equal(prop.function, 'get_sale_condicion_de_venta')

	// Y esa función existe de verdad en el mixin global que common-vue consulta (getFunctionValue).
	const mixin = cargar_mixin()
	assert.equal(typeof mixin.methods[prop.function], 'function', 'la function declarada no existe en model_functions.js')
})
