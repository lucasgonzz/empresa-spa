// Misión punto-venta-por-qr (empresa-spa): cada QR de Mercado Pago puede tener su punto de venta de ARCA.
// Aceptación CA6 a CA15 del plan. Corre con node puro: carga las fuentes de src/ con cargar_modulo_esm
// (babel) y ejecuta los métodos con un `this` y un store falsos. Los imports pesados van con mocks.
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RUTA_UTIL = 'utils/punto_de_venta_del_qr.js'
const RUTA_ABM = 'components/abm/integraciones/mercado-pago-qr/PuntoDeVentaDelQr.vue'

/** La utilidad nueva (se carga dentro de cada test: si falta, falla ese test y no el archivo). */
const util = () => cargar(RUTA_UTIL)

/** Deja correr las promesas pendientes. */
const esperar = () => new Promise(resolve => setImmediate(resolve))

const SUCURSAL_A = 1
const SUCURSAL_B = 2
const CAJA_1 = 31
const CAJA_OTRA = 39

/** P11 sin sucursal, P12 de la sucursal A, P13 de la B. */
const PUNTOS = [
	{ id: 11, description: 'Mostrador', razon_social: 'Razon 11', punto_venta: 1, address_id: null },
	{ id: 12, description: null, razon_social: 'Razon 12', punto_venta: 2, address_id: SUCURSAL_A },
	{ id: 13, description: 'Deposito', razon_social: 'Razon 13', punto_venta: 3, address_id: SUCURSAL_B },
]

/** Un QR con la forma QrCaja del contrato. */
function qr(id, extra) {
	return Object.assign({ id: id, name: 'QR ' + id, caja_id: null, address_id: null, activo: true, afip_information_id: null }, extra || {})
}

/** Store falso: registra cada commit en `log` y aplica al estado las mutaciones que miran los tests. */
function crear_store(vender, log) {
	const campos = {
		'vender/setAfipInformationId': 'afip_information_id',
		'vender/set_afip_information_origen': 'afip_information_origen',
		'vender/set_afip_tipo_comprobante_id': 'afip_tipo_comprobante_id',
		'vender/setCurrentAcountPaymentMethodId': 'current_acount_payment_method_id',
		'vender/set_caja_id': 'caja_id',
		'vender/set_mercado_pago_qr_foto_del_pago': 'mercado_pago_qr_foto_del_pago',
		'vender/set_mercado_pago_qr_cobro_en_curso': 'mercado_pago_qr_cobro_en_curso',
		'vender/setMercadoPagoQrCobroId': 'mercado_pago_qr_cobro_id',
	}
	return {
		state: {
			vender: Object.assign({
				total: 1000,
				caja_id: CAJA_OTRA,
				address_id: SUCURSAL_A,
				current_acount_payment_method_id: 1,
				selected_payment_methods: [],
				modal_payment_methods: [],
				current_acount_payment_methods: { payment_methods: [] },
				afip_information_id: 0,
				afip_information_origen: '',
				afip_tipo_comprobante_id: 0,
				mercado_pago_qr_foto_del_pago: null,
				mercado_pago_qr_config: null,
				price_type: null,
			}, vender || {}),
			afip_information: { models: PUNTOS },
			address: { models: [{ id: SUCURSAL_A }, { id: SUCURSAL_B }] },
			auth: { online: true },
		},
		getters: {},
		commit(nombre, valor) {
			log.push([nombre, valor])
			if (campos[nombre]) {
				this.state.vender[campos[nombre]] = valor
			}
		},
		dispatch() {},
	}
}

/** Posición en el log de un commit (o de una marca), desde `desde`. */
function posicion(log, nombre, valor, desde) {
	for (let i = desde || 0; i < log.length; i++) {
		if (log[i][0] === nombre && (valor === undefined || log[i][1] === valor)) {
			return i
		}
	}
	return -1
}

/** Nombres de los commits que tocan el punto de venta. */
function commits_de_punto(log) {
	return log.filter(paso => paso[0] === 'vender/setAfipInformationId' || paso[0] === 'vender/set_afip_information_origen')
}

/** mixins/vender/cobro_qr.js con sus imports reemplazados. */
function cargar_cobro_qr() {
	const mocks = {
		'@/mixins/mercado_pago_qr': {},
		'@/mixins/vender_set_total': {},
		'@/mixins/vender/set_afip_tipo_comprobante': { marca: 'set_afip_tipo_comprobante' },
	}
	return cargar('mixins/vender/cobro_qr.js', mocks).default
}

/** components/vender/components/CobrarConQr.vue con sus imports reemplazados. */
function cargar_boton() {
	const mocks = {
		'moment': {},
		'@/mixins/vender/cobro_qr': {},
		'@/mixins/vender/guardar_venta/chequeos/index': {},
		'@/mixins/vender_presupuestos': {},
		'@/mixins/vender/cajas': {},
		'@/mixins/caja_por_defecto': {},
	}
	return cargar('components/vender/components/CobrarConQr.vue', mocks).default
}

/**
 * `this` falso del botón "Cobrar con QR": métodos reales del componente y de cobro_qr, y espías en lo
 * que viene de otros mixins. setTotal deja 900 (precio en blanco) con punto puesto y 1000 sin punto.
 *
 * @returns {{vm: object, log: Array, pedidos: Array, avisos: Array}}
 */
function armar_boton(opciones) {
	const datos = opciones || {}
	const log = []
	const pedidos = []
	const avisos = []
	const store = crear_store(datos.vender, log)
	const componente = cargar_boton()
	const qrs = datos.qrs || []
	const vm = Object.assign({}, cargar_cobro_qr().methods, componente.methods)
	const avisar = tipo => mensaje => avisos.push([tipo, mensaje])
	Object.assign(vm, {
		creando: false,
		ya_cobrado: false,
		items: [{ id: 1 }],
		config: { conectado: true, current_acount_payment_method_id: 6, qrs: qrs },
		qrs_activos: qrs.filter(item => item.activo),
		metodo_de_pago_qr_id: 6,
		afip_informations: PUNTOS,
		$store: store,
		$nextTick: funcion => funcion(),
		$toast: { error: avisar('error'), success: avisar('success'), warning: avisar('warning'), info: avisar('info') },
		$bvModal: { show() {}, hide() {} },
		hasExtencion: () => false,
		price: valor => '$' + valor,
		motivo_para_no_cobrar: () => null,
		setTotal() {
			store.state.vender.total = Number(store.state.vender.afip_information_id) ? 900 : 1000
			log.push(['setTotal', store.state.vender.total])
		},
		set_afip_tipo_comprobante() {
			log.push(['set_afip_tipo_comprobante'])
		},
		set_caja_por_defecto() {
			store.state.vender.caja_id = CAJA_1
			log.push(['set_caja_por_defecto'])
		},
		checkear_vender() {
			log.push(['checkear_vender'])
			return datos.chequeo_ok !== false
		},
		qr_crear_cobro(payload) {
			log.push(['post'])
			pedidos.push(payload)
			return datos.respuesta ? datos.respuesta() : Promise.resolve({ data: { cobro: { id: 500 } } })
		},
		qr_mensaje_de_error: err => err.response.data.message,
		cargar_configuracion() {
			log.push(['cargar_configuracion'])
		},
		qr_refrescar_pagados_sin_venta() {
			log.push(['refrescar_sin_venta'])
		},
	})
	Object.defineProperty(vm, 'total_de_la_venta', { get: () => Number(store.state.vender.total) || 0 })
	return { vm, log, pedidos, avisos }
}

/** El QR de la caja 1 (con P11) y el General (con P12): sólo la caja por defecto lleva al primero. */
const QRS_CON_PUNTO = [qr(1, { caja_id: CAJA_1, afip_information_id: 11 }), qr(2, { afip_information_id: 12 })]

// ---------------------------------------------------------------------------------------------------
// CA6: resolución del QR (espejo de resolver_qr de la API)
// ---------------------------------------------------------------------------------------------------

test('CA6: primero el QR de la caja, y entre dos el de id más alto', () => {
	const { resolver_qr_de_la_venta } = util()
	const qrs = [qr(1, { caja_id: CAJA_1 }), qr(3, { caja_id: CAJA_1 }), qr(2, { caja_id: CAJA_1 }), qr(9), qr(8, { address_id: SUCURSAL_A })]
	assert.equal(resolver_qr_de_la_venta(qrs, CAJA_1, SUCURSAL_A).id, 3)
})

test('CA6: sin QR de la caja, el de la sucursal sin caja; después el General', () => {
	const { resolver_qr_de_la_venta } = util()
	const qrs = [
		qr(1, { address_id: SUCURSAL_A }),
		qr(2, { address_id: SUCURSAL_A }),
		qr(5, { address_id: SUCURSAL_A, caja_id: CAJA_OTRA }),
		qr(3),
		qr(4),
	]
	assert.equal(resolver_qr_de_la_venta(qrs, CAJA_1, SUCURSAL_A).id, 2)
	assert.equal(resolver_qr_de_la_venta(qrs, CAJA_1, SUCURSAL_B).id, 4)
	assert.equal(resolver_qr_de_la_venta(qrs, null, 0).id, 4)
})

test('CA6: el único activo, o null si no hay cómo elegir; los inactivos no cuentan', () => {
	const { resolver_qr_de_la_venta } = util()
	const de_otra_caja = qr(1, { caja_id: CAJA_OTRA })
	assert.equal(resolver_qr_de_la_venta([de_otra_caja], CAJA_1, SUCURSAL_A).id, 1)
	assert.equal(resolver_qr_de_la_venta([de_otra_caja, qr(7, { caja_id: CAJA_1, activo: false })], CAJA_1, SUCURSAL_A).id, 1)
	assert.equal(resolver_qr_de_la_venta([de_otra_caja, qr(2, { address_id: SUCURSAL_B })], CAJA_1, SUCURSAL_A), null)
	assert.equal(resolver_qr_de_la_venta([], CAJA_1, SUCURSAL_A), null)
})

// ---------------------------------------------------------------------------------------------------
// CA7: decisión del punto
// ---------------------------------------------------------------------------------------------------

/** Entrada base de decidir_punto_del_qr. */
function entrada(extra) {
	return Object.assign({
		afip_information_id_del_qr: 11,
		afip_information_id_actual: 0,
		origen_actual: '',
		afip_informations: PUNTOS,
		ids_permitidos: [11, 12],
		bloqueado: false,
	}, extra || {})
}

test('CA7: motivos por los que no se aplica el punto del QR', () => {
	const { decidir_punto_del_qr } = util()
	const casos = [
		[{ afip_information_id_del_qr: null }, 'sin_punto'],
		[{ afip_information_id_del_qr: 0 }, 'sin_punto'],
		[{ bloqueado: true }, 'bloqueado'],
		[{ origen_actual: 'manual', afip_information_id_actual: 12 }, 'manual'],
		[{ afip_information_id_del_qr: 999 }, 'punto_inexistente'],
		[{ afip_information_id_del_qr: 13 }, 'fuera_de_la_sucursal'],
	]
	casos.forEach(([extra, motivo]) => {
		const decision = decidir_punto_del_qr(entrada(extra))
		assert.equal(decision.aplicar, false, motivo)
		assert.equal(decision.motivo, motivo)
	})
})

test('CA7: se aplica sobre vacío, sobre la automática y con el mismo id ya puesto', () => {
	const { decidir_punto_del_qr } = util()
	const casos = [
		{},
		{ origen_actual: 'auto', afip_information_id_actual: 12 },
		{ origen_actual: 'auto', afip_information_id_actual: 11 },
		{ origen_actual: '', afip_information_id_actual: 11 },
	]
	casos.forEach(extra => {
		const decision = decidir_punto_del_qr(entrada(extra))
		assert.equal(decision.aplicar, true, JSON.stringify(extra))
		assert.equal(decision.afip_information_id, 11)
		assert.equal(decision.motivo, 'ok')
	})
})

test('CA7: ids permitidos con el mismo criterio que el selector de Vender', () => {
	const { ids_de_puntos_permitidos } = util()
	const sucursales = [{ id: SUCURSAL_A }, { id: SUCURSAL_B }]
	assert.deepEqual(ids_de_puntos_permitidos(PUNTOS, 0, sucursales, false), [11, 12, 13])
	assert.deepEqual(ids_de_puntos_permitidos(PUNTOS, SUCURSAL_A, sucursales, false), [11, 12])

	const { puntos_de_venta_de_la_unidad } = cargar('utils/unidades_de_negocio.js')
	const con_unidad = [{ id: SUCURSAL_A, business_unit_id: 1 }, { id: SUCURSAL_B, business_unit_id: 2 }]
	const de_la_sucursal = PUNTOS.filter(punto => !punto.address_id || punto.address_id == SUCURSAL_A)
	const esperados = puntos_de_venta_de_la_unidad(de_la_sucursal, con_unidad, SUCURSAL_A, true).map(punto => punto.id)
	assert.deepEqual(ids_de_puntos_permitidos(PUNTOS, SUCURSAL_A, con_unidad, true), esperados)
})

// ---------------------------------------------------------------------------------------------------
// CA14: opciones del ABM y componente
// ---------------------------------------------------------------------------------------------------

test('CA14: el select ofrece «Sin punto» y los puntos sin sucursal o de la sucursal del QR', () => {
	const { puntos_para_el_qr } = util()
	const sin_punto = { value: null, text: 'Sin punto (usa el del método de pago)' }
	assert.deepEqual(puntos_para_el_qr(PUNTOS, qr(1, { address_id: SUCURSAL_A })), [
		sin_punto,
		{ value: 11, text: 'Mostrador — PV 1' },
		{ value: 12, text: 'Razon 12 — PV 2' },
	])
	assert.deepEqual(puntos_para_el_qr(PUNTOS, qr(1)).map(opcion => opcion.value), [null, 11, 12, 13])
})

/**
 * Instancia el componente del ABM con Vue (sin DOM) y devuelve su render: un nodo comentario es «no se
 * dibuja nada». El componente recibe el QR en la prop `qr`.
 */
function dibujar_abm(el_qr, puntos) {
	const Vue = require('vue')
	Vue.config.silent = true
	Vue.config.productionTip = false
	Vue.config.devtools = false
	const componente = cargar(RUTA_ABM, { '@/mixins/mercado_pago_qr': {} }).default
	const store = { state: { afip_information: { models: puntos } }, commit() {}, dispatch() {} }
	const Constructor = Vue.extend(Object.assign({}, componente, {
		beforeCreate() {
			this.$store = store
		},
	}))
	return new Constructor({ propsData: { qr: el_qr } })._render()
}

test('CA14: el selector del ABM no se dibuja con una API vieja ni sin puntos de venta', () => {
	const de_api_vieja = qr(1)
	delete de_api_vieja.afip_information_id
	assert.equal(dibujar_abm(de_api_vieja, PUNTOS).isComment, true, 'API vieja')
	assert.equal(dibujar_abm(qr(1), []).isComment, true, 'sin puntos de venta')
	assert.ok(dibujar_abm(qr(1), PUNTOS).tag, 'con API nueva y puntos se dibuja')
})

test('El ABM guarda el punto con PUT mercado-pago/qr/cajas/{id}', () => {
	const mixin = cargar('mixins/mercado_pago_qr.js').default
	const pedidos = []
	const vm = {
		$api: {
			put(url, cuerpo, config) {
				pedidos.push([url, cuerpo, config.skip_global_error_event])
				return 'promesa'
			},
		},
	}
	assert.equal(mixin.methods.qr_actualizar_punto_de_venta.call(vm, 7, 11), 'promesa')
	assert.deepEqual(pedidos, [['mercado-pago/qr/cajas/7', { afip_information_id: 11 }, true]])
})

// ---------------------------------------------------------------------------------------------------
// CA8, CA15: «Cobrar con QR»
// ---------------------------------------------------------------------------------------------------

test('CA8: caja por defecto, punto del QR, total, chequeos y recién después el cobro', async () => {
	const { vm, log, pedidos } = armar_boton({ qrs: QRS_CON_PUNTO })
	vm.cobrar_con_qr()
	await esperar()

	const caja = posicion(log, 'set_caja_por_defecto')
	const punto = posicion(log, 'vender/setAfipInformationId', 11)
	const origen = posicion(log, 'vender/set_afip_information_origen', 'qr')
	const total = posicion(log, 'setTotal', undefined, origen + 1)
	const chequeo = posicion(log, 'checkear_vender')
	const post = posicion(log, 'post')

	assert.ok(caja >= 0 && punto > caja, 'el punto se pone después de la caja por defecto')
	assert.ok(origen > punto, 'primero el id y después el origen')
	assert.ok(total > origen, 'se recalcula el total con el punto puesto')
	assert.ok(chequeo > total, 'los chequeos corren con el punto puesto')
	assert.ok(post > chequeo)
	assert.ok(posicion(log, 'set_afip_tipo_comprobante', undefined, total) > 0, 'se recalcula el tipo de comprobante')
	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].qr_id, 1)
	assert.equal(pedidos[0].total, 900)
	assert.equal(pedidos[0].caja_id, CAJA_1)
})

test('CA8: con el punto elegido a mano no se toca y el cobro sale igual', async () => {
	const { vm, log, pedidos } = armar_boton({
		qrs: QRS_CON_PUNTO,
		vender: { afip_information_id: 12, afip_information_origen: 'manual' },
	})
	vm.cobrar_con_qr()
	await esperar()

	assert.deepEqual(commits_de_punto(log), [])
	assert.equal(pedidos.length, 1)
	assert.equal(pedidos[0].qr_id, 1)
})

test('CA8: un punto de otra sucursal no se aplica, se avisa y el cobro sale igual', async () => {
	const { vm, log, pedidos, avisos } = armar_boton({ qrs: [qr(1, { afip_information_id: 13 })] })
	vm.cobrar_con_qr()
	await esperar()

	assert.deepEqual(commits_de_punto(log), [])
	assert.equal(pedidos[0].qr_id, 1)
	assert.deepEqual(avisos, [['info', 'El punto de venta del QR no está disponible en esta sucursal: se cobra con el punto que tenía la venta.']])
})

test('CA15: con un QR sin punto el pedido sólo agrega qr_id y no se toca el punto', async () => {
	const { vm, log, pedidos } = armar_boton({ qrs: [qr(1, { caja_id: CAJA_1 })] })
	vm.cobrar_con_qr()
	await esperar()

	assert.deepEqual(commits_de_punto(log), [])
	assert.deepEqual(pedidos[0], {
		total: 1000,
		caja_id: CAJA_1,
		address_id: SUCURSAL_A,
		description: 'Venta en el mostrador',
		qr_id: 1,
	})
})

test('CA10: si un chequeo frena, la venta vuelve al punto que tenía', async () => {
	const { vm, log, pedidos } = armar_boton({ qrs: QRS_CON_PUNTO, chequeo_ok: false })
	vm.cobrar_con_qr()
	await esperar()

	assert.ok(posicion(log, 'vender/setAfipInformationId', 11) >= 0, 'los chequeos corren con el punto del QR')
	assert.equal(pedidos.length, 0)
	assert.equal(vm.$store.state.vender.afip_information_id, 0)
	assert.equal(vm.$store.state.vender.afip_information_origen, '')
})

// ---------------------------------------------------------------------------------------------------
// CA12, CA13 y refresco de la configuración
// ---------------------------------------------------------------------------------------------------

test('CA12: «Usar en esta venta» aplica el punto del QR que recibió el pago antes de comparar totales', async () => {
	const { vm, log, avisos } = armar_boton({ qrs: [qr(2, { caja_id: CAJA_1, afip_information_id: 12 })] })
	vm.usar_en_esta_venta({ id: 77, total: 900, current_acount_payment_method_id: 6, qr: { id: 1, afip_information_id: 11 } })
	await esperar()

	assert.equal(vm.$store.state.vender.afip_information_id, 11)
	assert.equal(vm.$store.state.vender.afip_information_origen, 'qr')
	assert.ok(posicion(log, 'vender/setAfipInformationId', 11) > posicion(log, 'set_caja_por_defecto'))
	assert.deepEqual(avisos.map(aviso => aviso[0]), ['success'])
})

test('CA12: un cobro sin QR o sin punto no toca el punto', async () => {
	for (const el_qr of [null, { id: 1, afip_information_id: null }]) {
		const { vm, log } = armar_boton({ qrs: QRS_CON_PUNTO })
		vm.usar_en_esta_venta({ id: 77, total: 1000, current_acount_payment_method_id: 6, qr: el_qr })
		await esperar()
		assert.deepEqual(commits_de_punto(log), [])
	}
})

test('CA13: ante 422 qr_cambio la venta vuelve a la foto y se pide la configuración', async () => {
	const mensaje = 'La configuración de los QR cambió. Volvé a tocar "Cobrar con QR".'
	const { vm, log, avisos } = armar_boton({
		qrs: QRS_CON_PUNTO,
		respuesta: () => Promise.reject({ response: { status: 422, data: { message: mensaje, qr_cambio: true } } }),
	})
	vm.cobrar_con_qr()
	await esperar()

	assert.ok(posicion(log, 'cargar_configuracion') >= 0)
	assert.equal(vm.$store.state.vender.current_acount_payment_method_id, 1)
	assert.equal(vm.$store.state.vender.afip_information_id, 0)
	assert.ok(avisos.some(aviso => aviso[0] === 'error' && aviso[1] === mensaje))
})

test('Después de cada venta guardada se vuelve a pedir la configuración de los QR', () => {
	const { vm, log } = armar_boton({ qrs: [] })
	cargar_boton().watch['$store.state.vender.sale'].call(vm, { id: 1 })
	assert.ok(posicion(log, 'cargar_configuracion') >= 0)
})

// ---------------------------------------------------------------------------------------------------
// CA10: foto y restauración
// ---------------------------------------------------------------------------------------------------

/** `this` falso con los métodos de cobro_qr. */
function armar_mixin(vender) {
	const log = []
	const store = crear_store(vender, log)
	const vm = Object.assign({}, cargar_cobro_qr().methods, {
		$store: store,
		$nextTick: funcion => funcion(),
		$toast: { info() {}, error() {} },
		hasExtencion: () => false,
		afip_informations: PUNTOS,
		setTotal() {
			log.push(['setTotal', { id: store.state.vender.afip_information_id, origen: store.state.vender.afip_information_origen }])
		},
		set_afip_tipo_comprobante() {
			log.push(['set_afip_tipo_comprobante'])
		},
	})
	return { vm, log }
}

test('CA10: el mixin del cobro QR suma set_afip_tipo_comprobante', () => {
	assert.ok(cargar_cobro_qr().mixins.some(mixin => mixin.marca === 'set_afip_tipo_comprobante'))
})

test('CA10: la foto guarda punto, origen y tipo, y se reponen antes de recalcular el total', () => {
	const { vm, log } = armar_mixin({ afip_information_id: 12, afip_information_origen: 'manual', afip_tipo_comprobante_id: 2 })
	vm.qr_sacar_foto_del_pago()
	const foto = vm.$store.state.vender.mercado_pago_qr_foto_del_pago
	assert.equal(foto.afip_information_id, 12)
	assert.equal(foto.afip_information_origen, 'manual')
	assert.equal(foto.afip_tipo_comprobante_id, 2)

	Object.assign(vm.$store.state.vender, { afip_information_id: 11, afip_information_origen: 'qr', afip_tipo_comprobante_id: 1 })
	assert.equal(vm.qr_restaurar_foto_del_pago(), true)

	assert.equal(vm.$store.state.vender.afip_tipo_comprobante_id, 2)
	assert.deepEqual(log[posicion(log, 'setTotal')][1], { id: 12, origen: 'manual' })
})

test('CA10: venta sin punto, QR con punto y cancelar: vuelve a sin punto', () => {
	const { vm } = armar_mixin()
	vm.qr_sacar_foto_del_pago()
	const decision = vm.qr_aplicar_punto_del_qr(11)
	assert.equal(decision.aplicar, true)
	assert.equal(vm.$store.state.vender.afip_information_id, 11)

	vm.qr_restaurar_foto_del_pago()
	assert.equal(vm.$store.state.vender.afip_information_id, 0)
	assert.equal(vm.$store.state.vender.afip_information_origen, '')
	assert.equal(vm.$store.state.vender.afip_tipo_comprobante_id, 0)
})

test('CA10: una foto vieja sin punto no pisa el punto de la venta', () => {
	const { vm, log } = armar_mixin({
		afip_information_id: 11,
		afip_information_origen: 'auto',
		mercado_pago_qr_foto_del_pago: { current_acount_payment_method_id: 1, caja_id: CAJA_1 },
	})
	vm.qr_restaurar_foto_del_pago()
	assert.deepEqual(commits_de_punto(log), [])
})

// ---------------------------------------------------------------------------------------------------
// CA9: la automática por método de pago respeta el punto del QR
// ---------------------------------------------------------------------------------------------------

test('CA9: con origen qr la automática no aplica, no revierte ni avisa', () => {
	const mixin = cargar('mixins/vender/punto_fiscal_por_medio_de_pago.js').default
	const resoluciones = [
		{ estado: 'unico', afip_information_id: 12 },
		{ estado: 'sin_punto', afip_information_id: null },
		{ estado: 'precios_en_blanco_con_reparto', afip_information_id: null },
	]
	resoluciones.forEach(resolucion => {
		for (const punto of [11, 0]) {
			const log = []
			const vm = {
				punto_fiscal_activo: true,
				disabled: false,
				resolucion_punto_fiscal: resolucion,
				$store: crear_store({ afip_information_id: punto, afip_information_origen: 'qr' }, log),
				change() {
					log.push(['change'])
				},
			}
			mixin.methods.aplicar_punto_fiscal_por_medio_de_pago.call(vm)
			assert.deepEqual(log, [], resolucion.estado)
			assert.equal(mixin.computed.aviso_punto_fiscal.call(vm), '', resolucion.estado)
		}
	})
})

// ---------------------------------------------------------------------------------------------------
// CA11: Limpiar
// ---------------------------------------------------------------------------------------------------

/** Ejecuta limpiar_vender() con todo lo ajeno al punto de venta anulado. */
function limpiar(vender) {
	const mocks = {}
	;[
		'start_methods', 'vender_set_total', 'vender/price_types', 'set_employee_vender', 'vender/omitir_en_cuenta_corriente',
		'vender/default_articles', 'vender/deteccion_combos', 'vender/default_payment_method', 'vender/limpiar_item_vender',
		'vender/set_afip_tipo_comprobante', 'vender/cobro_qr',
	].forEach(nombre => {
		mocks['@/mixins/' + nombre] = {}
	})
	const mixin = cargar('mixins/vender/limpiar_vender.js', mocks).default
	const log = []
	const vm = { $store: crear_store(vender, log), discounts: [], surchages: [], owner: null, user: null }
	;[
		'setSellerVender', 'setTotal', 'limpiar_descuentos', 'limpiar_recargos', 'limpiar_cuotas', 'setEmployeeVender',
		'setPriceType', 'requiere_lista_de_precios', 'set_omitir_en_cuenta_corriente', 'set_default_articles',
		'setDefaultPaymentMethod', 'limpiar_deteccion_de_combos', 'limpiar_buscador_de_cliente', 'set_afip_tipo_comprobante',
	].forEach(nombre => {
		vm[nombre] = () => {}
	})
	mixin.methods.limpiar_vender.call(vm)
	return { vm, log }
}

test('CA11: Limpiar con el punto puesto por el QR repone el de la foto', () => {
	const { vm } = limpiar({
		afip_information_id: 11,
		afip_information_origen: 'qr',
		afip_tipo_comprobante_id: 1,
		mercado_pago_qr_foto_del_pago: { afip_information_id: 12, afip_information_origen: 'manual', afip_tipo_comprobante_id: 2 },
	})
	assert.equal(vm.$store.state.vender.afip_information_id, 12)
	assert.equal(vm.$store.state.vender.afip_information_origen, 'manual')
	assert.equal(vm.$store.state.vender.afip_tipo_comprobante_id, 2)
	assert.equal(vm.$store.state.vender.mercado_pago_qr_foto_del_pago, null)
})

test('CA11: Limpiar con origen qr y sin foto no deja el origen pegado', () => {
	const { vm } = limpiar({ afip_information_id: 11, afip_information_origen: 'qr' })
	assert.equal(vm.$store.state.vender.afip_information_origen, '')
})
