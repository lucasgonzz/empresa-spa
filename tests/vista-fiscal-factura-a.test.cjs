// Aceptación de la misión soporte-t205-m75 (ticket #205, Doblep Herrajes), lado SPA, parte PURA:
// «Mostrar el IVA acumulado de Factura A mientras se carga en Vender».
//
// Qué cubre (PLAN §2.3, §6 y §7):
//  CA15  debe_mostrar_resumen: sólo con la opción del negocio en 1, punto de venta distinto de 0, Factura A (ids 1 y 5)
//        y sin editar una venta previa.
//  CA16  armar_borrador_fiscal manda lo mismo que el POST de la venta (store/vender/vender.js) y cada ítem sólo con la
//        lista blanca de claves que lee la API; firma_del_borrador ignora la secuencia.
//  CA17  crear_secuenciador: una respuesta vieja nunca se considera la última.
//  CA19  renglones_para_mostrar: subtotal sin IVA, una fila por alícuota con IVA y total con IVA.
//  CA20  src/models/user.js: checkbox vender_factura_a_iva_summary (value 0, sólo para el dueño) y ContextBar monta el
//        componente nuevo después del bloque Total sin cambiar lo demás.
//
// Estado esperado ANTES de implementar: todo falla porque src/utils/vista_fiscal_factura_a.js, el componente
// ResumenFiscalFacturaA.vue y la clave del modelo de usuario todavía no existen.
//
// Ejecutar con: node --test tests/vista-fiscal-factura-a.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const compiler = require('vue-template-compiler')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')

// Ruta (relativa a src/) del util puro que el PLAN §2.3 manda crear.
const RUTA_UTIL = 'utils/vista_fiscal_factura_a.js'
// Ruta (relativa a src/) del barra de contexto donde se monta el resumen y del componente nuevo.
const RUTA_CONTEXT_BAR = 'components/vender/components/stage-2/ContextBar.vue'
const RUTA_COMPONENTE = 'components/vender/components/stage-2/ResumenFiscalFacturaA.vue'

/**
 * Carga el util puro. Si el archivo todavía no existe falla con un mensaje claro (el rojo esperado antes de implementar).
 *
 * @returns {object} Los exports del util.
 */
function cargar_util() {
	assert.ok(
		fs.existsSync(path.join(raiz, 'src', RUTA_UTIL)),
		'no existe el archivo src/' + RUTA_UTIL
	)
	return cargar(RUTA_UTIL)
}

// ---------------------------------------------------------------- fixtures

/**
 * Estado de Vender (state.vender) con los valores que el store manda al guardar, en una venta con Factura A.
 *
 * @param {object} [cambios] Claves a pisar.
 * @returns {object}
 */
function estado_de_vender(cambios) {
	return Object.assign({
		items: [],
		client: { id: 45, name: 'Cliente RI' },
		afip_information_id: 3,
		afip_tipo_comprobante_id: 1,
		discounts_in_services: 1,
		surchages_in_services: 0,
		aplicar_descuentos_directo_a_items: 0,
		aplicar_recargos_directo_a_items: 0,
		descuento: 10,
		moneda_id: 2,
		valor_dolar: 1200,
		total: 3878.28,
		forzar_total_monto: -12.5,
		puntos_canjeados: 7,
		to_check: 1,
		// Claves del estado que NO viajan al borrador fiscal y no deben filtrarse.
		observations: 'una observación',
		caja_id: 9,
		selected_payment_methods: [{ id: 1 }],
	}, cambios || {})
}

/** Un artículo completo, como lo deja Vender en state.items, con claves que la API no lee. */
function item_articulo_completo() {
	return {
		id: 10,
		name: 'Martillo 21',
		is_article: true,
		amount: 2,
		price_vender: 1210,
		discount: null,
		iva_id: 2,
		iva: { id: 2, percentage: '21', name: 'IVA 21' },
		article_variant_id: 0,
		varios_precios: [{ price_vender: 1210, amount: 1 }],
		pivot: { iva_percentage: '21', cotizacion_aplicada: 1200, stock: 5 },
		// Claves pesadas o sin uso fiscal que NO deben viajar.
		images: [{ hosting_url: 'x' }],
		provider: { id: 1, name: 'Proveedor' },
		category: { id: 3 },
		stock_movements: [],
		checked_amount: 0,
	}
}

// ---------------------------------------------------------------- CA15: cuándo se muestra

test('CA15 el util exporta TIPOS_FACTURA_A = [1, 5] y las funciones del plan', () => {
	const util = cargar_util()
	assert.deepEqual(util.TIPOS_FACTURA_A, [1, 5])
	;['debe_mostrar_resumen', 'armar_borrador_fiscal', 'firma_del_borrador', 'crear_secuenciador', 'renglones_para_mostrar', 'item_para_vista_fiscal']
		.forEach(nombre => assert.equal(typeof util[nombre], 'function', 'exporta ' + nombre))
})

test('CA15 debe_mostrar_resumen: tabla de casos (opción x punto de venta x comprobante x edición)', () => {
	const { debe_mostrar_resumen } = cargar_util()
	const base = { opcion: 1, afip_information_id: 3, afip_tipo_comprobante_id: 1, editando_venta_previa: false }
	// [descripción, cambios sobre la base, esperado]
	const casos = [
		['opción activa + Factura A (1)', {}, true],
		['opción activa + FCE MiPyMEs A (5)', { afip_tipo_comprobante_id: 5 }, true],
		['opción como string "1" (viene de la base) cuenta como activa', { opcion: '1' }, true],
		['opción apagada (0)', { opcion: 0 }, false],
		['opción apagada como string "0"', { opcion: '0' }, false],
		['opción ausente (undefined)', { opcion: undefined }, false],
		['opción null', { opcion: null }, false],
		['Factura B (2)', { afip_tipo_comprobante_id: 2 }, false],
		['Factura C (3)', { afip_tipo_comprobante_id: 3 }, false],
		['Factura M (4) queda afuera', { afip_tipo_comprobante_id: 4 }, false],
		['FCE B (6)', { afip_tipo_comprobante_id: 6 }, false],
		['sin tipo de comprobante', { afip_tipo_comprobante_id: 0 }, false],
		['sin facturación (punto de venta 0)', { afip_information_id: 0 }, false],
		['sin punto de venta (null)', { afip_information_id: null }, false],
		['editando una venta previa', { editando_venta_previa: true }, false],
	]
	casos.forEach(([descripcion, cambios, esperado]) => {
		const entrada = Object.assign({}, base, cambios)
		assert.equal(debe_mostrar_resumen(entrada), esperado, descripcion)
	})
})

// ---------------------------------------------------------------- CA16: borrador fiel

test('CA16 el borrador lleva lo mismo que el POST de la venta', () => {
	const { armar_borrador_fiscal } = cargar_util()
	const state = estado_de_vender({ items: [item_articulo_completo()] })
	const getters = { recargos_en_precios_efectivos: 1, descuentos_en_precios_efectivos: true }
	// Los modelos completos de descuento y recargo elegidos (el POST manda el modelo entero; el borrador sólo id y %).
	const discounts = [{ id: 1, name: 'Mayorista', percentage: 10, created_at: '2026-01-01' }]
	const surchages = [{ id: 2, name: 'Financiero', percentage: 5, updated_at: '2026-01-02' }]

	const borrador = armar_borrador_fiscal(state, getters, discounts, surchages)

	// Valores fiscales: los mismos que store/vender/vender.js:1540-1600 manda en POST api/sale.
	assert.equal(borrador.afip_information_id, 3)
	assert.equal(borrador.afip_tipo_comprobante_id, 1)
	assert.equal(borrador.client_id, 45)
	assert.deepEqual(borrador.discounts, [{ id: 1, percentage: 10 }], 'descuentos sólo {id, percentage}')
	assert.deepEqual(borrador.surchages, [{ id: 2, percentage: 5 }], 'recargos sólo {id, percentage}')
	assert.equal(borrador.discounts_in_services, 1)
	assert.equal(borrador.surchages_in_services, 0)
	// Flags EFECTIVOS de «aplicar directo a los ítems»: recargos tal cual el getter, descuentos normalizados a 0/1.
	assert.equal(borrador.aplicar_recargos_directo_a_items, 1)
	assert.equal(borrador.aplicar_descuentos_directo_a_items, 1)
	assert.equal(borrador.descuento, 10)
	assert.equal(borrador.moneda_id, 2)
	assert.equal(borrador.valor_dolar, 1200)
	assert.equal(borrador.total, 3878.28)
	assert.equal(borrador.forzar_total_monto, -12.5)
	assert.equal(borrador.puntos_canjeados, 7)
	assert.equal(borrador.to_check, 1)
	assert.equal(borrador.items.length, 1)
})

test('CA16 los flags de aplicar directo a los ítems usan los getters efectivos, no el flag crudo del estado', () => {
	const { armar_borrador_fiscal } = cargar_util()
	// El flag crudo está prendido pero el getter efectivo dice que los precios NO llevan el ajuste adentro
	// (descuento del 100 % o sin descuentos elegidos): el borrador tiene que mandar el efectivo, como el POST.
	const state = estado_de_vender({ aplicar_descuentos_directo_a_items: 1, aplicar_recargos_directo_a_items: 1 })
	const getters = { recargos_en_precios_efectivos: 0, descuentos_en_precios_efectivos: false }
	const borrador = armar_borrador_fiscal(state, getters, [], [])
	assert.equal(borrador.aplicar_descuentos_directo_a_items, 0)
	assert.equal(borrador.aplicar_recargos_directo_a_items, 0)
})

test('CA16 sin cliente elegido el borrador manda client_id null y no revienta', () => {
	const { armar_borrador_fiscal } = cargar_util()
	const borrador = armar_borrador_fiscal(
		estado_de_vender({ client: null }),
		{ recargos_en_precios_efectivos: 0, descuentos_en_precios_efectivos: false },
		[], []
	)
	assert.equal(borrador.client_id, null)
	assert.deepEqual(borrador.items, [])
})

test('CA16 el borrador no muta el estado de Vender ni comparte referencias con sus ítems', () => {
	const { armar_borrador_fiscal } = cargar_util()
	const state = estado_de_vender({ items: [item_articulo_completo()] })
	const copia = JSON.parse(JSON.stringify(state))
	const borrador = armar_borrador_fiscal(state, { recargos_en_precios_efectivos: 0, descuentos_en_precios_efectivos: false }, [], [])
	assert.deepEqual(JSON.parse(JSON.stringify(state)), copia, 'el estado queda igual')
	assert.notEqual(borrador.items[0], state.items[0], 'el ítem del borrador es otro objeto')
})

test('CA16 lista blanca de ítems: lleva lo que lee la API (incluye varios_precios y pivot.iva_percentage) y nada más', () => {
	const { item_para_vista_fiscal } = cargar_util()
	const resultado = item_para_vista_fiscal(item_articulo_completo())

	const permitidas = [
		'id', 'name', 'is_article', 'is_service', 'is_combo', 'is_promocion_vinoteca', 'amount', 'checked_amount',
		'returned_amount', 'price_vender', 'price_vender_con_recargos', 'price_vender_sin_recargos',
		'price_vender_sin_descuentos', 'discount', 'iva_id', 'article_variant_id', 'varios_precios',
		'cotizacion_aplicada', 'cotizacion_origen', 'moneda_base_precio', 'moneda_base_costo', 'iva', 'pivot',
	]
	Object.keys(resultado).forEach(clave => {
		assert.ok(permitidas.includes(clave), 'la clave «' + clave + '» no está en la lista blanca')
	})
	// No se filtra lo pesado ni lo que no se usa.
	;['images', 'provider', 'category', 'stock_movements'].forEach(clave => {
		assert.equal(Object.prototype.hasOwnProperty.call(resultado, clave), false, 'no debe viajar ' + clave)
	})
	// Sí viaja lo que cuenta para el cálculo.
	assert.equal(resultado.id, 10)
	assert.equal(resultado.amount, 2)
	assert.equal(resultado.price_vender, 1210)
	assert.equal(resultado.iva_id, 2)
	assert.deepEqual(resultado.varios_precios, [{ price_vender: 1210, amount: 1 }])
	// iva y pivot se reducen a lo que la API lee de ellos.
	assert.deepEqual(resultado.iva, { percentage: '21' })
	assert.equal(resultado.pivot.iva_percentage, '21')
	assert.equal(resultado.pivot.cotizacion_aplicada, 1200)
	assert.equal(Object.prototype.hasOwnProperty.call(resultado.pivot, 'stock'), false, 'el pivot no lleva stock')
})

test('CA16 un ítem sin iva ni pivot no inventa esas claves', () => {
	const { item_para_vista_fiscal } = cargar_util()
	const resultado = item_para_vista_fiscal({ id: 5, is_service: true, name: 'Flete', amount: 1, price_vender: 100 })
	assert.equal(Object.prototype.hasOwnProperty.call(resultado, 'iva'), false)
	assert.equal(Object.prototype.hasOwnProperty.call(resultado, 'pivot'), false)
	assert.equal(resultado.is_service, true)
})

test('CA16 firma_del_borrador es estable, ignora la secuencia y cambia con cualquier valor fiscal', () => {
	const { armar_borrador_fiscal, firma_del_borrador } = cargar_util()
	const getters = { recargos_en_precios_efectivos: 0, descuentos_en_precios_efectivos: false }
	const base = armar_borrador_fiscal(estado_de_vender({ items: [item_articulo_completo()] }), getters, [], [])

	const firma = firma_del_borrador(base)
	assert.equal(typeof firma, 'string')
	assert.equal(firma_del_borrador(Object.assign({}, base, { secuencia: 1 })), firma, 'la secuencia no cuenta')
	assert.equal(firma_del_borrador(Object.assign({}, base, { secuencia: 99 })), firma, 'la secuencia no cuenta')

	// Cambiar una cantidad, un precio o el tipo de comprobante cambia la firma.
	const otro_item = item_articulo_completo()
	otro_item.amount = 3
	const con_cantidad = armar_borrador_fiscal(estado_de_vender({ items: [otro_item] }), getters, [], [])
	assert.notEqual(firma_del_borrador(con_cantidad), firma, 'cantidad distinta, firma distinta')
	const con_tipo = armar_borrador_fiscal(estado_de_vender({ items: [item_articulo_completo()], afip_tipo_comprobante_id: 5 }), getters, [], [])
	assert.notEqual(firma_del_borrador(con_tipo), firma, 'tipo distinto, firma distinta')
})

// ---------------------------------------------------------------- CA17: secuenciador

test('CA17 secuenciador: sólo la última consulta es vigente; las viejas se descartan aunque lleguen después', () => {
	const { crear_secuenciador } = cargar_util()
	const secuenciador = crear_secuenciador()

	const primera = secuenciador.siguiente()
	const segunda = secuenciador.siguiente()
	const tercera = secuenciador.siguiente()
	assert.ok(primera < segunda && segunda < tercera, 'crece de a uno')

	// Respuestas fuera de orden: la tercera llega primero y luego llegan la primera y la segunda.
	assert.equal(secuenciador.es_la_ultima(tercera), true)
	assert.equal(secuenciador.es_la_ultima(segunda), false)
	assert.equal(secuenciador.es_la_ultima(primera), false)

	// Una consulta nueva invalida a la que era la última.
	const cuarta = secuenciador.siguiente()
	assert.equal(secuenciador.es_la_ultima(tercera), false)
	assert.equal(secuenciador.es_la_ultima(cuarta), true)
})

test('CA17 dos secuenciadores no comparten contador', () => {
	const { crear_secuenciador } = cargar_util()
	const uno = crear_secuenciador()
	const otro = crear_secuenciador()
	const n_uno = uno.siguiente()
	otro.siguiente()
	otro.siguiente()
	assert.equal(uno.es_la_ultima(n_uno), true)
})

// ---------------------------------------------------------------- CA19: renglones a mostrar

/** Importes de E1 del PLAN §6 (varias alícuotas, exento y no gravado). */
function importes_e1() {
	return {
		neto_gravado: 2800, no_gravado: 300, exento: 500, subtotal_sin_iva: 3600,
		alicuotas: [
			{ clave: '21', porcentaje: 21, etiqueta: '21', base_imponible: 2000, iva: 420 },
			{ clave: '10.5', porcentaje: 10.5, etiqueta: '10,5', base_imponible: 800, iva: 84 },
		],
		iva_total: 504, total: 4104,
	}
}

/**
 * Junta en un solo texto todo lo que una fila muestra (valores string) y en una lista sus valores numéricos.
 * El PLAN no fija los nombres de las propiedades de cada fila, sólo lo que se ve: rótulo y monto.
 */
function contenido_de_fila(fila) {
	const textos = []
	const numeros = []
	Object.keys(fila).forEach(clave => {
		if (typeof fila[clave] === 'string') textos.push(fila[clave])
		if (typeof fila[clave] === 'number') numeros.push(fila[clave])
	})
	return { texto: textos.join(' | '), numeros: numeros }
}

/** True si la fila muestra el monto: como número crudo o dentro de un texto formateado es-AR («2.800,00»). */
function fila_muestra_monto(fila, monto, formateado) {
	const { texto, numeros } = contenido_de_fila(fila)
	return numeros.includes(monto) || texto.includes(formateado)
}

test('CA19 renglones: subtotal sin IVA, una fila por alícuota con su etiqueta y total con IVA, en ese orden', () => {
	const { renglones_para_mostrar } = cargar_util()
	const filas = renglones_para_mostrar(importes_e1())

	assert.equal(filas.length, 4)
	assert.match(contenido_de_fila(filas[0]).texto, /Subtotal sin IVA/)
	assert.ok(fila_muestra_monto(filas[0], 3600, '3.600,00'), 'el subtotal muestra 3.600,00')

	// Orden de la API: primero 21, después 10,5. La etiqueta sale tal cual la manda la API.
	assert.match(contenido_de_fila(filas[1]).texto, /IVA 21\s?%/)
	assert.ok(fila_muestra_monto(filas[1], 420, '420,00'), 'IVA 21 muestra 420,00')
	assert.match(contenido_de_fila(filas[2]).texto, /IVA 10,5\s?%/)
	assert.ok(fila_muestra_monto(filas[2], 84, '84,00'), 'IVA 10,5 muestra 84,00')

	assert.match(contenido_de_fila(filas[3]).texto, /Total con IVA/)
	assert.ok(fila_muestra_monto(filas[3], 4104, '4.104,00'), 'el total muestra 4.104,00')
})

test('CA19 renglones: una alícuota con IVA 0 (base sin impuesto) no ocupa renglón', () => {
	const { renglones_para_mostrar } = cargar_util()
	const importes = importes_e1()
	importes.alicuotas.push({ clave: '0', porcentaje: 0, etiqueta: '0', base_imponible: 100, iva: 0 })
	const filas = renglones_para_mostrar(importes)
	assert.equal(filas.length, 4, 'sigue siendo subtotal + 2 alícuotas + total')
	filas.forEach(fila => assert.doesNotMatch(contenido_de_fila(fila).texto, /IVA 0\s?%/))
})

test('CA19 renglones: sin alícuotas gravadas quedan sólo subtotal y total', () => {
	const { renglones_para_mostrar } = cargar_util()
	const filas = renglones_para_mostrar({
		neto_gravado: 0, no_gravado: 300, exento: 500, subtotal_sin_iva: 800, alicuotas: [], iva_total: 0, total: 800,
	})
	assert.equal(filas.length, 2)
	assert.match(contenido_de_fila(filas[0]).texto, /Subtotal sin IVA/)
	assert.match(contenido_de_fila(filas[1]).texto, /Total con IVA/)
})

// ---------------------------------------------------------------- CA20: configuración y montaje

test('CA20 el modelo de usuario tiene el checkbox vender_factura_a_iva_summary apagado y sólo para el dueño', () => {
	const modelo = cargar('models/user.js').default
	const campo = modelo.properties.find(propiedad => propiedad.key === 'vender_factura_a_iva_summary')
	assert.ok(campo, 'falta el campo vender_factura_a_iva_summary en src/models/user.js')
	assert.equal(campo.type, 'checkbox')
	assert.equal(campo.value, 0, 'nace apagado')
	assert.equal(campo.v_if_function, 'is_owner_v_if_function', 'sólo lo ve el dueño')
	assert.ok(Array.isArray(campo.descriptions) && campo.descriptions.length >= 1, 'explica qué hace')

	// Queda junto al de la misión m70 del mismo ticket, en el grupo de ventas.
	const clave_vecina = 'current_acount_sale_pdf_name_with_client_and_num'
	const posicion_vecina = modelo.properties.findIndex(propiedad => propiedad.key === clave_vecina)
	const posicion_nueva = modelo.properties.indexOf(campo)
	assert.ok(posicion_vecina >= 0, 'sigue existiendo el campo de la misión m70')
	assert.ok(Math.abs(posicion_nueva - posicion_vecina) <= 2, 'el campo nuevo está junto al de m70')
})

test('CA20 sólo hay UN campo vender_factura_a_iva_summary', () => {
	const modelo = cargar('models/user.js').default
	const repetidos = modelo.properties.filter(propiedad => propiedad.key === 'vender_factura_a_iva_summary')
	assert.equal(repetidos.length, 1)
})

test('CA20 ContextBar monta ResumenFiscalFacturaA inmediatamente después del bloque Total', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src', RUTA_CONTEXT_BAR), 'utf8')
	const sfc = compiler.parseComponent(fuente)
	const plantilla = sfc.template.content

	// El componente se registra (import dinámico, como pide el PLAN) y se dibuja en el template.
	assert.match(sfc.script.content, /ResumenFiscalFacturaA/, 'el script registra el componente')
	assert.match(sfc.script.content, /import\(.*ResumenFiscalFacturaA/s, 'se registra con import dinámico')
	const posicion_resumen = plantilla.search(/<\s*(resumen-fiscal-factura-a|ResumenFiscalFacturaA)\b/)
	assert.ok(posicion_resumen >= 0, 'el template dibuja <resumen-fiscal-factura-a>')

	// Va después del bloque Total (data-testid="venta-total") y antes del bloque Cliente.
	const posicion_total = plantilla.indexOf('data-testid="venta-total"')
	const posicion_cliente = plantilla.indexOf('Bloque 2: Cliente')
	assert.ok(posicion_total >= 0 && posicion_cliente >= 0, 'siguen estando los bloques Total y Cliente')
	assert.ok(posicion_resumen > posicion_total, 'el resumen va después del bloque Total')
	assert.ok(posicion_resumen < posicion_cliente, 'el resumen va antes del bloque Cliente')
})

test('CA20 ContextBar conserva sus bloques y el elemento Total tal cual (sólo se suma el resumen)', () => {
	const fuente = fs.readFileSync(path.join(raiz, 'src', RUTA_CONTEXT_BAR), 'utf8')
	// El bloque Total sigue con su testid, su monto y el forzado.
	assert.match(fuente, /data-testid="venta-total"/)
	assert.match(fuente, /:data-monto="total"/)
	assert.match(fuente, /:data-monto-forzado="forzar_total_monto"/)
	assert.match(fuente, /data-tour="vender\.total"/)
	// Y el componente nuevo existe para que el montaje no apunte a la nada.
	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_COMPONENTE)), 'no existe el archivo src/' + RUTA_COMPONENTE)
	assert.match(fuente, /ResumenFiscalFacturaA/, 'ContextBar monta el resumen')
})
