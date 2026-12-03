// Reglas puras de "Remitos y entregas" (misión remitos-entregas, bloque a3a, CA22):
// src/utils/remitos.js — pendiente por renglón, armado del cuerpo de `POST api/delivery-notes`
// (con client_token y lotes), reparto de la propuesta FEFO en la tabla, validaciones locales con el
// texto de exceso, total con precios y textos de la trazabilidad del lote.
//
// Contrato con empresa-api: tests/Feature/Remitos/RemitosTestCase.php.
//
// Ejecutar con: node --test tests/remitos.test.cjs
// No levanta servidores ni usa la suite de Playwright.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const r = cargar('utils/remitos.js')

// --- Pendiente por renglón ---------------------------------------------------------------------

test('calcular_pendiente: pedido menos remitido, nunca negativo y sin errores de coma flotante', () => {
	assert.equal(r.calcular_pendiente(12, 6), 6)
	assert.equal(r.calcular_pendiente('12.00', '6.00'), 6)
	assert.equal(r.calcular_pendiente(10, 10), 0)
	assert.equal(r.calcular_pendiente(10, 14), 0)
	assert.equal(r.calcular_pendiente(0.3, 0.1), 0.2)
})

test('normalizar_renglones_de_venta: lee lo que manda la API y propone remitir todo el pendiente', () => {
	const renglones = r.normalizar_renglones_de_venta({
		sale_id: 5,
		items: [
			{ article_id: 1, article_variant_id: null, article_name: 'A', ordered: '12.00', delivered: '6.00', pending: '6.00', usa_lotes: false, price: '100.00' },
			{ article_id: 2, article_variant_id: 9, article_name: 'B', ordered: '10.00', delivered: '10.00', pending: '0.00', usa_lotes: true, price: '200.00' },
		],
		delivery_notes: [],
	})
	assert.equal(renglones.length, 2)
	assert.deepEqual(
		{ id: renglones[0].article_id, nombre: renglones[0].name, pedido: renglones[0].ordered, remitido: renglones[0].delivered, pendiente: renglones[0].pending, precio: renglones[0].price, cantidad: renglones[0].amount },
		{ id: 1, nombre: 'A', pedido: 12, remitido: 6, pendiente: 6, precio: 100, cantidad: '6' }
	)
	assert.equal(renglones[0].usa_lotes, false)
	assert.deepEqual(renglones[0].lots, [])
	// Lo que ya está remitido por completo no se propone: queda en 0.
	assert.equal(renglones[1].amount, '0')
	assert.equal(renglones[1].usa_lotes, true)
	// La clave distingue la variante del mismo artículo.
	assert.notEqual(renglones[0].clave, renglones[1].clave)
})

test('normalizar_renglones_de_venta: sin nombre en la respuesta usa un texto con el id', () => {
	const renglones = r.normalizar_renglones_de_venta({ items: [{ article_id: 7, ordered: 1, delivered: 0, pending: 1 }] })
	assert.equal(renglones[0].name, 'Artículo 7')
})

// --- Cuerpo del pedido -------------------------------------------------------------------------

test('armar_payload_remito: entrega de una venta con token, depósito, lotes y sin renglones vacíos', () => {
	const payload = r.armar_payload_remito({
		type: 'delivery',
		sale_id: 5,
		address_id: 3,
		with_prices: true,
		observations: 'Entrega en el portón',
		client_token: 'rem-abc',
		lineas: [
			{ article_id: 1, article_variant_id: null, amount: '6', lots: [] },
			{ article_id: 2, article_variant_id: 9, amount: '5', lots: [{ article_lot_id: 7, amount: 3, code: 'L1' }, { article_lot_id: 8, amount: 2, code: 'L2' }] },
			{ article_id: 3, article_variant_id: null, amount: '0', lots: [] },
			{ article_id: 4, article_variant_id: null, amount: '', lots: [] },
		],
	})
	assert.deepEqual(payload, {
		type: 'delivery',
		sale_id: 5,
		address_id: 3,
		with_prices: 1,
		observations: 'Entrega en el portón',
		client_token: 'rem-abc',
		items: [
			{ article_id: 1, amount: 6 },
			{
				article_id: 2,
				article_variant_id: 9,
				amount: 5,
				lots: [{ article_lot_id: 7, amount: 3 }, { article_lot_id: 8, amount: 2 }],
			},
		],
	})
})

test('armar_payload_remito: sin precios manda with_prices 0 y lo vacío no viaja', () => {
	const payload = r.armar_payload_remito({
		type: 'delivery',
		sale_id: 5,
		with_prices: false,
		observations: '   ',
		client_token: 'rem-abc',
		lineas: [{ article_id: 1, amount: '1,5', lots: [] }],
	})
	assert.equal(payload.with_prices, 0)
	assert.equal('observations' in payload, false)
	assert.equal('address_id' in payload, false)
	assert.deepEqual(payload.items, [{ article_id: 1, amount: 1.5 }])
})

test('armar_payload_remito: la muestra va sin venta y sin precios, con cliente o con destinatario', () => {
	const a_cliente = r.armar_payload_remito({
		type: 'sample', client_id: 4, address_id: 1, client_token: 'rem-m1',
		lineas: [{ article_id: 1, amount: '3', lots: [] }],
	})
	assert.equal(a_cliente.type, 'sample')
	assert.equal(a_cliente.client_id, 4)
	assert.equal(a_cliente.with_prices, 0)
	assert.equal('sale_id' in a_cliente, false)
	assert.equal('recipient_name' in a_cliente, false)

	const a_destinatario = r.armar_payload_remito({
		type: 'sample', recipient_name: ' Feria Expo Helado ', client_token: 'rem-m2',
		lineas: [{ article_id: 1, amount: '3', lots: [] }],
	})
	assert.equal(a_destinatario.recipient_name, 'Feria Expo Helado')
	assert.equal('client_id' in a_destinatario, false)
})

test('generar_client_token: prefijo propio, entra en la columna de 60 y no se repite', () => {
	const a = r.generar_client_token()
	const b = r.generar_client_token()
	assert.match(a, /^rem-[a-z0-9]{30}$/)
	assert.ok(a.length <= 60)
	assert.notEqual(a, b)
})

// --- Lotes: propuesta FEFO aplicada a la tabla --------------------------------------------------

const PROPUESTA = {
	partes: [
		{ article_lot_id: 1, amount: 8, code: 'L1', expiration_date: '2027-01-10' },
		{ article_lot_id: 2, amount: 2, code: 'L2', expiration_date: '2027-02-10' },
	],
	faltante: 0,
}

test('repartir_propuesta_fefo: deja una parte por lote con código y vencimiento', () => {
	const reparto = r.repartir_propuesta_fefo(PROPUESTA)
	assert.deepEqual(reparto.lots, [
		{ article_lot_id: 1, amount: 8, code: 'L1', expiration_date: '2027-01-10' },
		{ article_lot_id: 2, amount: 2, code: 'L2', expiration_date: '2027-02-10' },
	])
	assert.equal(reparto.faltante, 0)
	assert.deepEqual(r.repartir_propuesta_fefo(null), { lots: [], faltante: 0 })
})

test('aplicar_propuesta_a_linea: copia la línea con los lotes propuestos y sin tocar la original', () => {
	const linea = { article_id: 1, amount: '10', usa_lotes: true, lots: [], lots_manual: true }
	const nueva = r.aplicar_propuesta_a_linea(linea, PROPUESTA)
	assert.equal(nueva.lots.length, 2)
	assert.equal(nueva.lots_manual, false)
	assert.equal(nueva.faltante_de_lotes, 0)
	assert.equal(linea.lots.length, 0)
	assert.equal(r.suma_de_lotes(nueva.lots), 10)
})

test('aplicar_propuesta_a_linea: si los lotes no alcanzan, guarda lo que falta', () => {
	const linea = { article_id: 1, amount: '12', usa_lotes: true, lots: [] }
	const nueva = r.aplicar_propuesta_a_linea(linea, { partes: PROPUESTA.partes, faltante: 2 })
	assert.equal(nueva.faltante_de_lotes, 2)
})

test('edición de lotes: cambiar lote, cambiar cantidad, agregar y quitar partes', () => {
	const opciones = [
		{ id: 1, code: 'L1', expiration_date: '2027-01-10', saldo: 8 },
		{ id: 2, code: 'L2', expiration_date: '2027-02-10', saldo: 20 },
	]
	let lots = r.repartir_propuesta_fefo(PROPUESTA).lots

	lots = r.cambiar_lote_de_parte(lots, 0, 2, opciones)
	assert.equal(lots[0].article_lot_id, 2)
	assert.equal(lots[0].code, 'L2')
	assert.equal(lots[0].expiration_date, '2027-02-10')

	lots = r.cambiar_cantidad_de_parte(lots, 1, '1,5')
	assert.equal(lots[1].amount, 1.5)

	lots = r.agregar_parte_de_lote(lots, 0.5)
	assert.equal(lots.length, 3)
	assert.equal(lots[2].article_lot_id, null)
	assert.equal(lots[2].amount, 0.5)

	lots = r.quitar_parte_de_lote(lots, 0)
	assert.equal(lots.length, 2)
})

test('normalizar_opciones_de_lote: lee la lista paginada de article-lots', () => {
	const opciones = r.normalizar_opciones_de_lote({
		models: { data: [{ id: 3, code: 'L3', expiration_date: '2027-03-01', saldo_total: '7.00', is_unidentified: 0 }] },
	})
	assert.deepEqual(opciones, [{ id: 3, code: 'L3', expiration_date: '2027-03-01', saldo: 7, sin_identificar: false }])
	assert.deepEqual(r.normalizar_opciones_de_lote({}), [])
})

// --- Validaciones locales y textos de error ------------------------------------------------------

test('texto_de_exceso: avisa cuánto queda por remitir y cuánto lleva el remito', () => {
	assert.equal(r.texto_de_exceso('A', 2, 3), 'Del artículo A quedan 2 por remitir y el remito lleva 3')
	assert.equal(r.texto_de_exceso('A', 2.5, 3), 'Del artículo A quedan 2,5 por remitir y el remito lleva 3')
})

test('texto_de_lotes_que_no_suman: la suma de los lotes tiene que ser la cantidad del renglón', () => {
	assert.equal(r.texto_de_lotes_que_no_suman('A', 9, 10), 'Los lotes de A suman 9 y el renglón lleva 10')
})

test('problemas_del_remito: sin renglones, exceso de cantidad y lotes que no suman', () => {
	assert.deepEqual(r.problemas_del_remito([]), ['El remito no tiene ningún renglón con cantidad.'])
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'A', amount: '0', pending: 2, lots: [] }]),
		['El remito no tiene ningún renglón con cantidad.']
	)
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'A', amount: '3', pending: 2, lots: [] }]),
		['Del artículo A quedan 2 por remitir y el remito lleva 3']
	)
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'L', amount: '10', pending: 12, usa_lotes: true, lots: [{ article_lot_id: 1, amount: 9 }] }]),
		['Los lotes de L suman 9 y el renglón lleva 10']
	)
	// Un renglón con lotes que suman lo que lleva, o sin lotes elegidos (la API reparte), está bien.
	assert.deepEqual(r.problemas_del_remito([
		{ name: 'L', amount: '10', pending: 12, usa_lotes: true, lots: [{ article_lot_id: 1, amount: 8 }, { article_lot_id: 2, amount: 2 }] },
		{ name: 'A', amount: '6', pending: 6, lots: [] },
	]), [])
	// Un lote sin elegir en una parte es un problema.
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'L', amount: '4', pending: 12, usa_lotes: true, lots: [{ article_lot_id: null, amount: 4 }] }]),
		['En L hay un renglón de lote sin elegir el lote']
	)
})

test('problemas_del_remito en una muestra: no hay pendiente que controlar', () => {
	assert.deepEqual(r.problemas_del_remito([{ name: 'A', amount: '3', pending: null, lots: [] }]), [])
})

test('mensaje_de_error: el texto de la API o uno genérico', () => {
	assert.equal(r.mensaje_de_error({ response: { data: { message: 'El remito N° 1 ya está anulado' } } }), 'El remito N° 1 ya está anulado')
	assert.equal(r.mensaje_de_error({}), 'No se pudo completar la operación. Probá de nuevo.')
})

// --- Con precios ---------------------------------------------------------------------------------

test('total_con_precios: suma cantidad por precio del remito (CA6: 1.700)', () => {
	const total = r.total_con_precios([
		{ amount: '6', price: 100 },
		{ amount: '5', price: 200 },
		{ amount: '2', price: 50 },
		{ amount: '0', price: 999 },
	])
	assert.equal(total, 1700)
})

// --- Textos de remitos y pendientes --------------------------------------------------------------

test('titulo_de_remito, estado y destinatario', () => {
	assert.equal(r.titulo_de_remito({ num: 1, type: 'delivery' }), 'Remito N° 1')
	assert.equal(r.titulo_de_remito({ num: 3, type: 'sample' }), 'Remito de muestra N° 3')
	assert.equal(r.estado_de_remito({ annulled_at: null }), 'Vigente')
	assert.equal(r.estado_de_remito({ annulled_at: '2027-01-02 10:00:00' }), 'Anulado')
	assert.equal(r.destinatario_de_remito({ client: { name: 'Heladería Sur' }, recipient_name: null }), 'Heladería Sur')
	assert.equal(r.destinatario_de_remito({ client: null, recipient_name: 'Feria Expo Helado' }), 'Feria Expo Helado')
	assert.equal(r.destinatario_de_remito({}), '—')
})

test('normalizar_ventas_pendientes y texto de los renglones que faltan', () => {
	const ventas = r.normalizar_ventas_pendientes({
		models: [{
			sale_id: 5, num: 15, client_name: 'Heladería Sur', pending_amount: '4.00',
			items: [{ article_id: 1, article_name: 'A', pending: '2.00' }, { article_id: 3, article_name: 'C', pending: '2.00' }],
		}],
	})
	assert.equal(ventas.length, 1)
	assert.equal(ventas[0].sale_id, 5)
	assert.equal(ventas[0].client_name, 'Heladería Sur')
	assert.equal(ventas[0].pending_amount, 4)
	assert.equal(r.texto_de_renglones_pendientes(ventas[0].items), 'A 2, C 2')
	assert.deepEqual(r.normalizar_ventas_pendientes({}), [])
})

// --- Trazabilidad del lote -----------------------------------------------------------------------

test('descripcion_de_trazabilidad_de_remito: remito, muestra y anulación', () => {
	assert.equal(
		r.descripcion_de_trazabilidad_de_remito({ tipo: 'remito', delivery_note_num: 1, client_name: 'Heladería Sur' }),
		'Remito N° 1 a Heladería Sur'
	)
	assert.equal(
		r.descripcion_de_trazabilidad_de_remito({ tipo: 'remito', delivery_note_num: 2 }),
		'Remito N° 2 a cliente sin nombre'
	)
	assert.equal(
		r.descripcion_de_trazabilidad_de_remito({ tipo: 'remito_muestra', delivery_note_num: 3, client_name: 'Feria Expo Helado' }),
		'Muestra N° 3 a Feria Expo Helado'
	)
	assert.equal(
		r.descripcion_de_trazabilidad_de_remito({ tipo: 'remito_muestra', delivery_note_num: 3 }),
		'Muestra N° 3'
	)
	assert.equal(
		r.descripcion_de_trazabilidad_de_remito({ tipo: 'anulacion_remito', delivery_note_num: 1 }),
		'Anulación del remito N° 1'
	)
	assert.equal(r.descripcion_de_trazabilidad_de_remito({ tipo: 'venta' }), null)
	assert.equal(r.es_trazabilidad_de_remito({ tipo: 'remito' }), true)
	assert.equal(r.es_trazabilidad_de_remito({ tipo: 'venta' }), false)
})

// --- Factura de remitos (misión remitos-factura-agrupada, a3b, CA16) ----------------------------
// Contrato con empresa-api: tests/Feature/Remitos/FacturaDeRemitosEscenarios.php
// (`GET delivery-notes/invoiceable`, `POST delivery-notes/invoice`).

test('agrupar_facturables_por_cliente: un renglón por cliente con sus remitos, importes numéricos y total', () => {
	const clientes = r.agrupar_facturables_por_cliente({
		models: [
			{
				client_id: 7, client_name: 'Heladería Sur',
				delivery_notes: [
					{ id: 1, num: 1, sale_id: 10, sale_num: 10, total: '600.00', created_at: '2027-01-01 10:00:00' },
					{ id: 3, num: 3, sale_id: 11, sale_num: 11, total: '1000.00', created_at: '2027-01-02 10:00:00' },
				],
			},
			{
				client_id: 4, client_name: 'Almacén Norte',
				delivery_notes: [{ id: 2, num: 2, sale_id: 12, sale_num: 12, total: 250.5, created_at: '2027-01-01 11:00:00' }],
			},
		],
	})
	assert.equal(clientes.length, 2)
	// Ordenados por nombre de cliente.
	assert.deepEqual(clientes.map((c) => c.client_name), ['Almacén Norte', 'Heladería Sur'])
	const sur = clientes[1]
	assert.equal(sur.client_id, 7)
	assert.equal(sur.delivery_notes.length, 2)
	assert.equal(sur.delivery_notes[0].total, 600)
	assert.equal(sur.delivery_notes[1].total, 1000)
	assert.equal(sur.total, 1600)
	assert.equal(clientes[0].total, 250.5)
	// Sin datos o sin remitos: lista vacía.
	assert.deepEqual(r.agrupar_facturables_por_cliente({}), [])
	assert.deepEqual(r.agrupar_facturables_por_cliente({ models: [{ client_id: 9, client_name: 'X', delivery_notes: [] }] }), [])
})

test('total_de_seleccion: suma sólo los remitos tildados (600 + 1.000 = 1.600) sin errores de coma flotante', () => {
	const remitos = [
		{ id: 1, total: 600 },
		{ id: 2, total: 250.5 },
		{ id: 3, total: '1000.00' },
	]
	assert.equal(r.total_de_seleccion(remitos, [1, 3]), 1600)
	assert.equal(r.total_de_seleccion(remitos, [2]), 250.5)
	assert.equal(r.total_de_seleccion(remitos, []), 0)
	assert.equal(r.total_de_seleccion(remitos, [99]), 0)
	assert.equal(r.total_de_seleccion([{ id: 1, total: 0.1 }, { id: 2, total: 0.2 }], [1, 2]), 0.3)
})

test('armar_payload_factura: ids únicos y numéricos, datos fiscales y sólo los opcionales que se completaron', () => {
	const payload = r.armar_payload_factura({
		client_id: '7',
		delivery_note_ids: ['3', 1, 3],
		afip_information_id: '2',
		afip_tipo_comprobante_id: 1,
		afip_fecha_emision: '2027-01-05',
		forma_de_pago: '',
	})
	assert.deepEqual(payload, {
		client_id: 7,
		delivery_note_ids: [1, 3],
		afip_information_id: 2,
		afip_tipo_comprobante_id: 1,
		afip_fecha_emision: '2027-01-05',
	})
	// La forma de pago sólo viaja si se eligió una.
	const con_forma = r.armar_payload_factura({
		client_id: 7, delivery_note_ids: [1], afip_information_id: 2, afip_tipo_comprobante_id: 1, afip_fecha_emision: '', forma_de_pago: 'Contado',
	})
	assert.equal(con_forma.forma_de_pago, 'Contado')
	assert.equal('afip_fecha_emision' in con_forma, false)
})

test('texto_de_factura: "N° 25 · CAE …" con CAE, "Sin CAE" si ARCA no autorizó y "—" si no está facturado', () => {
	assert.equal(
		r.texto_de_factura({ invoice: { id: 50, num: 25, afip_tickets: [{ resultado: 'A', cae: '71234567890123' }] } }),
		'N° 25 · CAE 71234567890123'
	)
	assert.equal(
		r.texto_de_factura({ invoice: { id: 50, num: 25, afip_tickets: [{ resultado: 'R', cae: null }] } }),
		'Sin CAE'
	)
	assert.equal(r.texto_de_factura({ invoice: { id: 50, num: 25, afip_tickets: [] } }), 'Sin CAE')
	assert.equal(r.texto_de_factura({ invoice: null }), '—')
	assert.equal(r.texto_de_factura({}), '—')
})

// --- Factura de remitos, ronda 2: la factura quedó creada pero ARCA falló ------------------------------

test('texto_de_error_de_factura: si la factura quedó creada avisa que se reintenta desde Ventas', () => {
	const creada = r.texto_de_error_de_factura({
		response: { status: 422, data: { message: 'ARCA no respondió', factura_creada: true } },
	})
	assert.equal(creada.creada, true)
	assert.equal(
		creada.texto,
		'La factura quedó creada pero ARCA no la autorizó: reintentala desde Ventas → Ver consolidadas. Motivo: ARCA no respondió'
	)
	// Un rechazo común (nada se grabó) sólo muestra el motivo.
	const comun = r.texto_de_error_de_factura({
		response: { status: 422, data: { message: 'El remito N° 1 ya está en la factura de remitos N° 5' } },
	})
	assert.equal(comun.creada, false)
	assert.equal(comun.texto, 'El remito N° 1 ya está en la factura de remitos N° 5')
	// Sin respuesta de la API: texto genérico y no se asume que la factura exista.
	const sin_respuesta = r.texto_de_error_de_factura({})
	assert.equal(sin_respuesta.creada, false)
	assert.ok(sin_respuesta.texto.length > 0)
})

// --- Factura de remitos: sin FCE por ahora ---------------------------------------------------------------

test('tipos_de_comprobante_sin_fce: el selector de la factura de remitos no ofrece FCE (201, 206, 211)', () => {
	const tipos = [
		{ id: 1, codigo: '1', name: 'Factura A' },
		{ id: 2, codigo: 6, name: 'Factura B' },
		{ id: 3, codigo: '201', name: 'Factura de Crédito Electrónica MiPyME A' },
		{ id: 4, codigo: 206, name: 'Factura de Crédito Electrónica MiPyME B' },
		{ id: 5, codigo: '211', name: 'Factura de Crédito Electrónica MiPyME C' },
		{ id: 6, codigo: 11, name: 'Factura C' },
	]
	assert.deepEqual(r.tipos_de_comprobante_sin_fce(tipos).map((t) => t.id), [1, 2, 6])
	assert.deepEqual(r.tipos_de_comprobante_sin_fce(undefined), [])
	assert.equal(r.es_tipo_fce({ codigo: '201' }), true)
	assert.equal(r.es_tipo_fce({ codigo: 1 }), false)
})
