/*
 * Tests de aceptación CA11 de la misión facturar-a-terceros (empresa-spa).
 *
 * Contrato que fijan (lo implementa después otro Programador):
 *  - src/utils/billing_third_party.js (lógica pura): TIPOS_DE_DOCUMENTO, cuit_es_valido, validar_tercero,
 *    cuerpo_con_tercero, receptor_para_tipo_comprobante, tercero_desde_arca, texto_del_receptor,
 *    receptor_del_comprobante.
 *  - src/store/afip_ticket.js: estado billing_third_party (null) y mutación set_billing_third_party.
 *  - src/mixins/sale/afip_ticket.js: items_desde_seleccion() copia billing_third_party_id a datos_afip;
 *    send_request() pasa el cuerpo por cuerpo_con_tercero(); limpiar_datos_de_facturacion() commitea
 *    set_billing_third_party(null).
 *  - src/mixins/sale/print_ticket/info_cliente.js: imprime al receptor de la foto del comprobante.
 *
 * Los módulos nuevos se cargan DENTRO de cada test (no arriba) para que, mientras no existan, falle
 * cada test por separado con "no existe" y no todo el archivo de golpe.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Carga el módulo de lógica pura de terceros (todavía inexistente en el commit de tests). */
function terceros() {
	return cargar('utils/billing_third_party.js')
}

/** Mixin de Ventas que emite facturas (el que arma el cuerpo del POST afip-ticket). */
function mixin_ventas() {
	return cargar('mixins/sale/afip_ticket.js').default
}

/**
 * Arma un contexto tipo "componente" con los métodos del mixin enlazados, un $store falso que
 * registra los commits y un $api falso que guarda el cuerpo de cada POST.
 *
 * @param {object} extra Propiedades que pisan o suman al contexto.
 * @returns {object}
 */
function contexto_ventas(extra) {
	const ctx = {
		commits: [],
		posts: [],
		$store: { commit(nombre, valor) { ctx.commits.push([nombre, valor]) }, dispatch() { return Promise.resolve() } },
		$toast: { error() {}, warning() {} },
		$api: { post(ruta, cuerpo) { ctx.posts.push([ruta, cuerpo]); return Promise.resolve({ data: {} }) } },
	}
	const mixin = mixin_ventas()
	for (const [nombre, metodo] of Object.entries(mixin.methods)) ctx[nombre] = metodo.bind(ctx)
	return Object.assign(ctx, extra || {})
}

/** Item de emisión como lo arma items_desde_seleccion() hoy (sin tercero), con datos de factura A. */
function item_de_emision(billing_third_party_id) {
	const datos_afip = {
		ventas_afip_information_id: 4,
		afip_tipo_comprobante_id: 1,
		monto_a_facturar: '',
		importe_personalizado_ivas: [],
		afip_fecha_emision: '2026-12-10',
		forma_de_pago: '',
		permiso_existente: '',
		incoterms: 'FOB',
	}
	if (billing_third_party_id !== undefined) datos_afip.billing_third_party_id = billing_third_party_id
	return { sale: { id: 97 }, maked: false, errors: false, observations: false, fallo: false, datos_afip }
}

/** Tercero «Empresa X SA» tal como lo devuelve la API (BillingThirdParty serializado). */
const empresa_x = {
	id: 7, client_id: 3, doc_type: 80, doc_number: '30712345671', name: 'Empresa X SA',
	iva_condition_id: 1, iva_condition: { id: 1, name: 'Responsable inscripto' },
	address: 'Av. Siempre Viva 742, Rosario', email: null,
}

/** Cliente «Juan»: DNI, Consumidor final (iva_condition_id 3), sin CUIT. */
const juan = { id: 3, name: 'Juan', dni: '30111222', iva_condition_id: 3, address: 'Calle Falsa 123' }

/*
 * CUIT: verifica el dígito verificador (módulo 11). 30712345671 es válido y 30712345672 no. También
 * rechaza vacíos y largos incorrectos. Por qué: la API rechaza un CUIT inválido y la spa tiene que
 * avisarlo antes de pegarle.
 */
test('cuit_es_valido acepta un CUIT con dígito verificador correcto y rechaza el resto', () => {
	const { cuit_es_valido } = terceros()
	assert.equal(cuit_es_valido('30712345671'), true)
	assert.equal(cuit_es_valido('30712345672'), false)
	assert.equal(cuit_es_valido('30700000008'), true)
	for (const malo of ['', '123', '3071234567', '307123456711', null, undefined]) {
		assert.equal(cuit_es_valido(malo), false, 'debería rechazar ' + String(malo))
	}
})

/*
 * Catálogo de tipos de documento del formulario: CUIT 80, CUIL 86, DNI 96, como los códigos de ARCA
 * que espera la API en doc_type.
 */
test('TIPOS_DE_DOCUMENTO ofrece CUIT, CUIL y DNI con los códigos de ARCA', () => {
	const { TIPOS_DE_DOCUMENTO } = terceros()
	assert.deepEqual(TIPOS_DE_DOCUMENTO, [
		{ value: 80, text: 'CUIT' },
		{ value: 86, text: 'CUIL' },
		{ value: 96, text: 'DNI' },
	])
})

/*
 * validar_tercero: un tercero correcto es válido y sin errores. Cada dato faltante o malo devuelve el
 * MISMO texto literal que la API (§2.6 del plan), bajo la clave del campo (doc_type, doc_number, name,
 * iva_condition_id, email). Por qué: el usuario ve el mismo mensaje antes y después de guardar.
 */
test('validar_tercero acepta un tercero correcto', () => {
	const { validar_tercero } = terceros()
	const resultado = validar_tercero({ doc_type: 80, doc_number: '30712345671', name: 'Empresa X SA', iva_condition_id: 1, address: 'Rosario', email: '' })
	assert.deepEqual(resultado, { valido: true, errores: {} })
})

test('validar_tercero devuelve los mismos textos literales de error que la API', () => {
	const { validar_tercero } = terceros()
	const base = { doc_type: 80, doc_number: '30712345671', name: 'Empresa X SA', iva_condition_id: 1, address: null, email: null }
	const con = cambios => validar_tercero(Object.assign({}, base, cambios))

	let r = con({ doc_type: null })
	assert.equal(r.valido, false)
	assert.equal(r.errores.doc_type, 'Elegí el tipo de documento (CUIT, CUIL o DNI).')

	r = con({ doc_number: '30712345672' })
	assert.equal(r.valido, false)
	assert.equal(r.errores.doc_number, 'El CUIT o CUIL tiene que tener 11 números y un dígito verificador válido.')

	r = con({ doc_type: 86, doc_number: '123' })
	assert.equal(r.errores.doc_number, 'El CUIT o CUIL tiene que tener 11 números y un dígito verificador válido.')

	r = con({ doc_type: 96, doc_number: '123456' })
	assert.equal(r.errores.doc_number, 'El DNI tiene que tener 7 u 8 números.')

	r = con({ doc_type: 96, doc_number: '30111222' })
	assert.equal(r.valido, true)

	r = con({ name: '   ' })
	assert.equal(r.errores.name, 'Completá la razón social o el nombre.')

	r = con({ iva_condition_id: null })
	assert.equal(r.errores.iva_condition_id, 'Elegí la condición frente al IVA.')

	r = con({ email: 'esto-no-es-un-mail' })
	assert.equal(r.errores.email, 'El email no es válido.')
})

/*
 * cuerpo_con_tercero: sin tercero (null, 0, '', undefined) devuelve EL MISMO objeto sin tocar (misma
 * referencia, mismas claves); con id > 0 devuelve una copia que suma sólo billing_third_party_id y no
 * muta el original. Por qué: sin tercero el POST tiene que ser idéntico al de hoy (CA6/CA10 del plan).
 */
test('cuerpo_con_tercero no toca el cuerpo sin tercero y suma sólo el id con tercero', () => {
	const { cuerpo_con_tercero } = terceros()
	const cuerpo = { sale_id: 1, incoterms: null }
	for (const sin of [null, undefined, 0, '', '0', -1]) {
		assert.equal(cuerpo_con_tercero(cuerpo, sin), cuerpo, 'misma referencia para ' + String(sin))
	}
	assert.deepEqual(Object.keys(cuerpo), ['sale_id', 'incoterms'])
	const con = cuerpo_con_tercero(cuerpo, 7)
	assert.notEqual(con, cuerpo)
	assert.deepEqual(con, { sale_id: 1, incoterms: null, billing_third_party_id: 7 })
	assert.deepEqual(Object.keys(cuerpo), ['sale_id', 'incoterms'], 'no muta el original')
})

/*
 * Cuerpo del POST afip-ticket sin tercero: send_request() arma EXACTAMENTE las 9 claves de hoy, con los
 * valores del item (incoterms pasa por incoterms_opcional). Se fija contra el objeto real de
 * src/mixins/sale/afip_ticket.js. Por qué: facturar sin tercero tiene que quedar igual que hoy.
 */
test('send_request sin tercero manda exactamente las 9 claves de hoy', () => {
	const item = item_de_emision()
	const ctx = contexto_ventas({ afip_tickets_for_make: [item] })
	ctx.send_request(0)
	assert.equal(ctx.posts.length, 1)
	assert.equal(ctx.posts[0][0], 'afip-ticket')
	assert.deepStrictEqual(ctx.posts[0][1], {
		sale_id: 97,
		ventas_afip_information_id: 4,
		afip_tipo_comprobante_id: 1,
		monto_a_facturar: '',
		importe_personalizado_ivas: [],
		afip_fecha_emision: '2026-12-10',
		forma_de_pago: '',
		permiso_existente: '',
		incoterms: 'FOB',
	})
	assert.equal(Object.keys(ctx.posts[0][1]).length, 9)
})

/* El item con billing_third_party_id null (tercero elegido y luego descartado) tampoco agrega la clave. */
test('send_request con billing_third_party_id null no agrega la clave', () => {
	const ctx = contexto_ventas({ afip_tickets_for_make: [item_de_emision(null)] })
	ctx.send_request(0)
	assert.equal('billing_third_party_id' in ctx.posts[0][1], false)
	assert.equal(Object.keys(ctx.posts[0][1]).length, 9)
})

/* Con tercero el cuerpo suma SOLO billing_third_party_id (10 claves, las 9 intactas). */
test('send_request con tercero suma sólo billing_third_party_id', () => {
	const ctx = contexto_ventas({ afip_tickets_for_make: [item_de_emision(7)] })
	ctx.send_request(0)
	assert.deepStrictEqual(ctx.posts[0][1], {
		sale_id: 97,
		ventas_afip_information_id: 4,
		afip_tipo_comprobante_id: 1,
		monto_a_facturar: '',
		importe_personalizado_ivas: [],
		afip_fecha_emision: '2026-12-10',
		forma_de_pago: '',
		permiso_existente: '',
		incoterms: 'FOB',
		billing_third_party_id: 7,
	})
})

/*
 * items_desde_seleccion() copia el tercero elegido (su id, o null) al item: send_request() sólo lee
 * item.datos_afip, así que limpiar el store mientras corre la cadena no puede cambiar el receptor.
 */
test('items_desde_seleccion copia el id del tercero elegido a datos_afip (o null sin tercero)', () => {
	const con = contexto_ventas({
		selected_sales: [{ id: 97 }], ventas_afip_information_id: 4, afip_tipo_comprobante_id: 1,
		monto_a_facturar: '', importe_personalizado_ivas: [], afip_fecha_emision: '2026-12-10',
		forma_de_pago: '', permiso_existente: '', incoterms: 'FOB', billing_third_party: empresa_x,
	})
	assert.equal(con.items_desde_seleccion()[0].datos_afip.billing_third_party_id, 7)
	con.billing_third_party = null
	assert.equal(con.items_desde_seleccion()[0].datos_afip.billing_third_party_id, null)
})

/*
 * Tipo de comprobante según el receptor: receptor_para_tipo_comprobante(cliente, tercero) devuelve el
 * tercero si hay (sino el cliente), y get_afip_tipo_comprobante (mixin de Vender, el que usa
 * ConfirmAfipTickets) con ese receptor da: Juan Consumidor final -> B (id 2); con Empresa X
 * Responsable inscripto -> A (id 1). Punto de venta Responsable inscripto.
 */
test('el receptor define A o B: Juan consumidor final da B y Empresa X responsable inscripto da A', () => {
	const { receptor_para_tipo_comprobante } = terceros()
	const tipos = cargar('mixins/vender/set_afip_tipo_comprobante.js').default
	const ctx = { afip_informations: [{ id: 4, iva_condition: { name: 'Responsable inscripto' } }] }
	ctx.get_afip_tipo_comprobante = tipos.methods.get_afip_tipo_comprobante.bind(ctx)

	assert.equal(receptor_para_tipo_comprobante(juan, null), juan)
	assert.equal(receptor_para_tipo_comprobante(juan, undefined), juan)
	assert.equal(receptor_para_tipo_comprobante(juan, empresa_x), empresa_x)

	assert.equal(ctx.get_afip_tipo_comprobante(4, receptor_para_tipo_comprobante(juan, null)), 2)
	assert.equal(ctx.get_afip_tipo_comprobante(4, receptor_para_tipo_comprobante(juan, empresa_x)), 1)
})

/*
 * tercero_desde_arca: convierte la consulta de padrón (afip_data) en los campos del formulario, con las
 * mismas reglas que el alta de clientes: RESPONSABLE INSCRIPTO -> 1, MONOTRIBUTO -> 2, otro -> 3; el
 * nombre es nombre + apellido sin espacios colgando; address viene de direccion.
 */
test('tercero_desde_arca mapea la condición frente al IVA, el nombre y el domicilio', () => {
	const { tercero_desde_arca } = terceros()
	assert.deepEqual(
		tercero_desde_arca({ nombre: 'EMPRESA X SA', apellido: '', direccion: 'AV SIEMPRE VIVA 742', condicion_iva: 'RESPONSABLE INSCRIPTO' }),
		{ name: 'EMPRESA X SA', iva_condition_id: 1, address: 'AV SIEMPRE VIVA 742' }
	)
	assert.equal(tercero_desde_arca({ nombre: 'ANA', apellido: 'PEREZ', direccion: 'X', condicion_iva: 'MONOTRIBUTO' }).iva_condition_id, 2)
	assert.equal(tercero_desde_arca({ nombre: 'ANA', apellido: 'PEREZ', direccion: 'X', condicion_iva: 'EXENTO' }).iva_condition_id, 3)
	assert.equal(tercero_desde_arca({ nombre: 'ANA', apellido: 'PEREZ', direccion: 'X', condicion_iva: 'EXENTO' }).name, 'ANA PEREZ')
})

/* texto_del_receptor: la línea que ve el usuario cuando el tercero está elegido (formato del plan §2.8). */
test('texto_del_receptor resume razón social, documento con guiones e IVA', () => {
	const { texto_del_receptor } = terceros()
	assert.equal(texto_del_receptor(empresa_x), 'Empresa X SA · CUIT 30-71234567-1 · Responsable inscripto')
})

/*
 * receptor_del_comprobante: lee la foto del receptor del ticket (receptor_name, receptor_address,
 * receptor_doc_type, cuit_cliente, iva_cliente). Devuelve null si el ticket no tiene receptor_doc_type
 * (factura sin tercero, o ticket viejo) o no hay ticket.
 */
test('receptor_del_comprobante devuelve la foto del tercero o null sin tercero', () => {
	const { receptor_del_comprobante } = terceros()
	const ticket = {
		cae: '123', cuit_cliente: '30712345671', iva_cliente: 'Responsable inscripto', receptor_doc_type: '80',
		receptor_name: 'Empresa X SA', receptor_address: 'Av. Siempre Viva 742, Rosario',
	}
	assert.deepEqual(receptor_del_comprobante(ticket), {
		name: 'Empresa X SA', address: 'Av. Siempre Viva 742, Rosario', doc_type: '80',
		doc_number: '30712345671', iva: 'Responsable inscripto',
	})
	assert.equal(receptor_del_comprobante({ cae: '123', cuit_cliente: '20175018841', receptor_doc_type: null }), null)
	assert.equal(receptor_del_comprobante({ cae: '123', receptor_doc_type: '' }), null)
	assert.equal(receptor_del_comprobante(undefined), null)
	assert.equal(receptor_del_comprobante(null), null)
})

/** Contexto mínimo del mixin de impresión de ticket: acumula en content lo que se imprimiría. */
function contexto_impresion(sale_to_print) {
	const ctx = { sale_to_print, content: [], letra_grande() {}, letra_normal() {}, linea() {} }
	ctx.info_cliente = cargar('mixins/sale/print_ticket/info_cliente.js').default.methods.info_cliente.bind(ctx)
	return ctx
}

/*
 * info_cliente() sin tercero imprime al cliente como hoy («Cliente: Juan» y su dirección), tenga o no
 * ticket con CAE; con un ticket con tercero imprime «Cliente: Empresa X SA» y el domicilio del tercero,
 * y NO imprime a Juan. Por qué: la reimpresión tiene que mostrar al receptor fiscal real.
 */
test('info_cliente sin tercero imprime al cliente como hoy', () => {
	const sin_tickets = contexto_impresion({ client: juan, afip_tickets: [] })
	sin_tickets.info_cliente()
	assert.deepEqual(sin_tickets.content, ['Cliente: Juan\n', 'Direccion: Calle Falsa 123\n'])

	const ticket_sin_tercero = contexto_impresion({ client: juan, afip_tickets: [{ cae: '1', cuit_cliente: null, receptor_doc_type: null }] })
	ticket_sin_tercero.info_cliente()
	assert.deepEqual(ticket_sin_tercero.content, ['Cliente: Juan\n', 'Direccion: Calle Falsa 123\n'])
})

test('info_cliente con tercero imprime la razón social del tercero y no al cliente', () => {
	const ticket = {
		cae: '1', cuit_cliente: '30712345671', iva_cliente: 'Responsable inscripto', receptor_doc_type: '80',
		receptor_name: 'Empresa X SA', receptor_address: 'Av. Siempre Viva 742, Rosario',
	}
	const ctx = contexto_impresion({ client: juan, afip_tickets: [ticket] })
	ctx.info_cliente()
	assert.ok(ctx.content.includes('Cliente: Empresa X SA\n'), 'imprime al tercero: ' + JSON.stringify(ctx.content))
	assert.ok(ctx.content.includes('Direccion: Av. Siempre Viva 742, Rosario\n'))
	assert.equal(ctx.content.join('').includes('Juan'), false)
	assert.equal(ctx.content.join('').includes('Calle Falsa'), false)
})

/*
 * limpiar_datos_de_facturacion() (cierre del modal o fin de emisión) tiene que dejar el tercero elegido
 * en null, junto con el resto de los datos: si no, el tercero de una venta quedaría puesto para la
 * siguiente venta de OTRO cliente.
 */
test('limpiar_datos_de_facturacion deja billing_third_party en null', () => {
	const ctx = contexto_ventas()
	ctx.limpiar_datos_de_facturacion()
	assert.deepEqual(ctx.commits.filter(c => c[0] == 'afip_ticket/set_billing_third_party'), [['afip_ticket/set_billing_third_party', null]])
})

/*
 * Store afip_ticket: arranca sin tercero (billing_third_party null) y set_billing_third_party lo setea.
 * Se cargan con mocks las dependencias de red/fecha (axios, moment, runtime_config, generals) porque
 * el cargador no resuelve paquetes externos.
 */
test('el store afip_ticket arranca con billing_third_party null y lo cambia con set_billing_third_party', () => {
	const mocks = {
		axios: { defaults: {} },
		moment: () => ({ format: () => '2026-12-10' }),
		'@/runtime_config': { env: () => '' },
		'@/common-vue/mixins/generals': { default: {} },
	}
	const store = cargar('store/afip_ticket.js', mocks).default
	assert.equal(store.state.billing_third_party, null)
	store.mutations.set_billing_third_party(store.state, empresa_x)
	assert.equal(store.state.billing_third_party, empresa_x)
	store.mutations.set_billing_third_party(store.state, null)
	assert.equal(store.state.billing_third_party, null)
})
