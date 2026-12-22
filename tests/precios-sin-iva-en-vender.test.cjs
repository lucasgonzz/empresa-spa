// Aceptación de la misión soporte-t251-m83 (ticket #251, Doblep Herrajes), lado SPA, parte REGLAS PURAS:
// opción «Cargar y ver los precios sin IVA en Factura A y en presupuestos a responsables inscriptos»
// (users.vender_net_unit_prices) y util src/utils/precios_sin_iva_en_vender.js (PLAN §2 y §6).
//
// Qué cubre (CA = criterio de aceptación del PLAN §6):
//  CA3  el tilde del dueño en General > Modulo de VENTAS (src/models/user.js), justo después de
//       vender_factura_a_iva_summary.
//  CA4  cuándo aplica la vista neta en Factura A (vista_neta_aplica, modo 'factura_a').
//  CA5  cuándo aplica en presupuesto (modo 'presupuesto'), sin exigir punto de venta.
//  CA6  desglose unitario (desglose_unitario) con los valores exactos del ticket.
//  CA7  conversión neto -> final (final_desde_neto), devuelve string para conservar el '0' truthy.
//  CA8  alícuota del renglón (alicuota_del_renglon), misma fuente que la emisión.
//
// Contrato de firmas que asumen estos tests (PLAN §2; lo que el plan no fija, lo fija este archivo):
//  - vista_neta_aplica(datos) -> { aplica, modo, motivo }, con datos = { opcion, iva_aplicado,
//    en_modo_presupuesto, client, es_monotributista_del_negocio (boolean), afip_information_id,
//    afip_tipo_comprobante_id, editando_venta_previa }.
//  - alicuota_del_renglon(item, iva_models, opciones) -> { tipo, porcentaje, etiqueta }; el tercer
//    argumento OPCIONAL { iva_en_articulos_sin_iva, es_monotributista } es el que permite decidir
//    'sin_iva_en_precio' (el PLAN §2 nombra el flag pero no dice por dónde entra).
//  - desglose_unitario(precio_final, alicuota) -> { neto, iva, final, etiqueta? } o null.
//  - final_desde_neto(neto_tipeado, alicuota) -> string.
//
// Estado esperado ANTES de implementar: todo falla porque utils/precios_sin_iva_en_vender.js y el tilde
// todavía no existen.
//
// Ejecutar con: node --test tests/precios-sin-iva-en-vender.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
// Ruta (relativa a src/) del util bajo prueba.
const RUTA_UTIL = 'utils/precios_sin_iva_en_vender.js'

/**
 * Carga el util real; si no existe falla con un mensaje claro (así el rojo es «falta el módulo»
 * y no un error de carga del harness).
 *
 * @returns {object} Los exports del util.
 */
function util() {
	assert.ok(fs.existsSync(path.join(raiz, 'src', RUTA_UTIL)), 'no existe el archivo src/' + RUTA_UTIL)
	return cargar(RUTA_UTIL)
}

/**
 * Exige que el util exporte una función con ese nombre y la devuelve.
 *
 * @param {string} nombre Nombre de la función del contrato del PLAN §2.
 * @returns {Function}
 */
function funcion(nombre) {
	const exportado = util()[nombre]
	assert.equal(typeof exportado, 'function', 'el util debe exportar la función ' + nombre)
	return exportado
}

// ---------------------------------------------------------------- CA3: tilde del dueño

test('CA3 tilde del dueño en Modulo de VENTAS, justo debajo de vender_factura_a_iva_summary', () => {
	const propiedades = cargar('models/user.js').default.properties
	const posicion_m75 = propiedades.findIndex(propiedad => propiedad.key === 'vender_factura_a_iva_summary')
	const posicion_nueva = propiedades.findIndex(propiedad => propiedad.key === 'vender_net_unit_prices')

	assert.notEqual(posicion_m75, -1, 'el tilde de la misión m75 tiene que seguir existiendo')
	assert.notEqual(posicion_nueva, -1, 'debe existir el tilde vender_net_unit_prices en src/models/user.js')
	assert.equal(posicion_nueva, posicion_m75 + 1, 'va inmediatamente después de vender_factura_a_iva_summary')

	const tilde = propiedades[posicion_nueva]
	assert.equal(tilde.type, 'checkbox')
	assert.equal(tilde.value, 0, 'apagado de entrada')
	assert.equal(tilde.v_if_function, 'is_owner_v_if_function', 'sólo lo ve el dueño')
	assert.ok(String(tilde.text).length > 0, 'tiene etiqueta')
	assert.ok(Array.isArray(tilde.descriptions) && tilde.descriptions.length > 0, 'explica qué hace')
})

// ---------------------------------------------------------------- CA4: Factura A

/** Datos de una Factura A con la opción prendida (el caso feliz de CA4). */
function datos_factura_a(cambios) {
	return Object.assign({
		opcion: 1,
		iva_aplicado: 1,
		en_modo_presupuesto: false,
		client: { id: 45, iva_condition: { name: 'Responsable inscripto' } },
		es_monotributista_del_negocio: false,
		afip_information_id: 3,
		afip_tipo_comprobante_id: 1,
		editando_venta_previa: false,
	}, cambios || {})
}

test('CA4 aplica en Factura A (tipo 1) y FCE A (tipo 5) con opción, Precios con IVA y punto de venta', () => {
	const vista_neta_aplica = funcion('vista_neta_aplica')
	;[1, 5].forEach(tipo => {
		const resultado = vista_neta_aplica(datos_factura_a({ afip_tipo_comprobante_id: tipo }))
		assert.equal(resultado.aplica, true, 'tipo ' + tipo)
		assert.equal(resultado.modo, 'factura_a', 'tipo ' + tipo)
	})
})

test('CA4 no aplica con Factura M, B, C, sin punto de venta ni editando una venta previa', () => {
	const vista_neta_aplica = funcion('vista_neta_aplica')
	const casos = [
		['Factura M (4)', { afip_tipo_comprobante_id: 4 }],
		['Factura B (2)', { afip_tipo_comprobante_id: 2 }],
		['Factura C (3)', { afip_tipo_comprobante_id: 3 }],
		['punto de venta 0 (sin facturar)', { afip_information_id: 0 }],
		['editando una venta previa', { editando_venta_previa: true }],
	]
	casos.forEach(caso => {
		const resultado = vista_neta_aplica(datos_factura_a(caso[1]))
		assert.equal(resultado.aplica, false, caso[0])
		assert.equal(resultado.modo, null, caso[0])
	})
})

test('CA4 opción 0, undefined o null no aplica (viene apagada)', () => {
	const vista_neta_aplica = funcion('vista_neta_aplica')
	;[0, undefined, null, '0'].forEach(opcion => {
		assert.equal(vista_neta_aplica(datos_factura_a({ opcion: opcion })).aplica, false, 'opcion ' + String(opcion))
	})
	// Y la opción puede venir como '1' o true (así llegan de la base) y aplica.
	;['1', true, 1].forEach(opcion => {
		assert.equal(vista_neta_aplica(datos_factura_a({ opcion: opcion })).aplica, true, 'opcion ' + String(opcion))
	})
})

test('CA4 con Precios con IVA apagado no aplica y el motivo es precios_sin_iva_apagado', () => {
	const vista_neta_aplica = funcion('vista_neta_aplica')
	;[0, '0'].forEach(iva_aplicado => {
		const resultado = vista_neta_aplica(datos_factura_a({ iva_aplicado: iva_aplicado }))
		assert.equal(resultado.aplica, false)
		assert.equal(resultado.motivo, 'precios_sin_iva_apagado')
	})
})

// ---------------------------------------------------------------- CA5: presupuesto

/** Datos de un presupuesto para un cliente Responsable inscripto, sin punto de venta (el caso feliz de CA5). */
function datos_presupuesto(cambios) {
	return datos_factura_a(Object.assign({
		en_modo_presupuesto: true,
		afip_information_id: 0,
		afip_tipo_comprobante_id: 0,
	}, cambios || {}))
}

test('CA5 en presupuesto aplica con cliente Responsable inscripto aunque no haya punto de venta', () => {
	const vista_neta_aplica = funcion('vista_neta_aplica')
	const resultado = vista_neta_aplica(datos_presupuesto())
	assert.equal(resultado.aplica, true)
	assert.equal(resultado.modo, 'presupuesto')
	// El tipo de comprobante tampoco importa en un presupuesto (ni uno B).
	assert.equal(vista_neta_aplica(datos_presupuesto({ afip_tipo_comprobante_id: 2 })).aplica, true)
})

test('CA5 en presupuesto no aplica con Consumidor final, Monotributista, Exento, sin cliente o negocio monotributista', () => {
	const vista_neta_aplica = funcion('vista_neta_aplica')
	const casos = [
		['Consumidor final', { client: { id: 1, iva_condition: { name: 'Consumidor final' } } }],
		['Monotributista', { client: { id: 2, iva_condition: { name: 'Monotributista' } } }],
		['Exento', { client: { id: 3, iva_condition: { name: 'Exento' } } }],
		['sin cliente (null)', { client: null }],
		['sin cliente (undefined)', { client: undefined }],
		['cliente sin condición de IVA', { client: { id: 4 } }],
		['negocio monotributista', { es_monotributista_del_negocio: true }],
		['opción apagada', { opcion: 0 }],
		['Precios con IVA apagado', { iva_aplicado: 0 }],
		['editando', { editando_venta_previa: true }],
	]
	casos.forEach(caso => {
		const resultado = vista_neta_aplica(datos_presupuesto(caso[1]))
		assert.equal(resultado.aplica, false, caso[0])
	})
})

test('CA5 la misma regla que m65: cliente_discrimina_iva reconoce sólo «Responsable inscripto»', () => {
	const cliente_discrimina_iva = funcion('cliente_discrimina_iva')
	assert.equal(cliente_discrimina_iva({ iva_condition: { name: 'Responsable inscripto' } }), true)
	assert.equal(cliente_discrimina_iva({ iva_condition: { name: 'Consumidor final' } }), false)
	assert.equal(cliente_discrimina_iva(null), false)
	assert.equal(cliente_discrimina_iva(undefined), false)
})

// ---------------------------------------------------------------- CA6: desglose unitario

/** Alícuota de un artículo gravado con ese porcentaje, armada con la función real (CA8). */
function alicuota_de(porcentaje) {
	return funcion('alicuota_del_renglon')({ is_article: true, aplicar_iva: 1, iva: { percentage: porcentaje } }, [])
}

test('CA6 desglose de los dos artículos del ticket y del ejemplo de $1.000', () => {
	const desglose_unitario = funcion('desglose_unitario')
	const casos = [
		[1747.95, '21', { neto: 1444.59, iva: 303.36, final: 1747.95 }],
		[695.10, '21', { neto: 574.46, iva: 120.64, final: 695.10 }],
		[1210, '21', { neto: 1000, iva: 210, final: 1210 }],
	]
	casos.forEach(caso => {
		const desglose = desglose_unitario(caso[0], alicuota_de(caso[1]))
		assert.ok(desglose, 'hay desglose para ' + caso[0])
		assert.equal(desglose.neto, caso[2].neto, 'neto de ' + caso[0])
		assert.equal(desglose.iva, caso[2].iva, 'iva de ' + caso[0])
		assert.equal(desglose.final, caso[2].final, 'final de ' + caso[0])
	})
})

test('CA6 desglose con alícuotas 10,5 y 27', () => {
	const desglose_unitario = funcion('desglose_unitario')
	const diez_y_medio = desglose_unitario(1105, alicuota_de('10,5'))
	assert.deepEqual([diez_y_medio.neto, diez_y_medio.iva, diez_y_medio.final], [1000, 105, 1105])
	const veintisiete = desglose_unitario(1270, alicuota_de('27'))
	assert.deepEqual([veintisiete.neto, veintisiete.iva, veintisiete.final], [1000, 270, 1270])
})

test('CA6 exento, no gravado y alícuota 0 no suman IVA', () => {
	const desglose_unitario = funcion('desglose_unitario')
	const exento = desglose_unitario(500, alicuota_de('Exento'))
	assert.deepEqual([exento.neto, exento.iva, exento.final], [500, 0, 500])
	assert.equal(exento.etiqueta, 'Exento')
	const no_gravado = desglose_unitario(300, alicuota_de('No Gravado'))
	assert.deepEqual([no_gravado.neto, no_gravado.iva, no_gravado.final], [300, 0, 300])
	assert.equal(no_gravado.etiqueta, 'No gravado')
	const cero = desglose_unitario(200, alicuota_de(0))
	assert.deepEqual([cero.neto, cero.iva, cero.final], [200, 0, 200])
})

test('CA6 alícuota 50, ausente o sin IVA en el precio: no hay desglose (null)', () => {
	const desglose_unitario = funcion('desglose_unitario')
	const alicuota_del_renglon = funcion('alicuota_del_renglon')
	// Alícuota 50 (desconocida).
	assert.equal(desglose_unitario(1500, alicuota_de(50)), null)
	// Sin alícuota: el artículo no trae iva ni iva_id.
	assert.equal(desglose_unitario(1000, alicuota_del_renglon({ is_article: true, aplicar_iva: 1 }, [])), null)
	// Artículo cuyo precio no lleva IVA (Aplicar IVA apagado y el segundo check apagado).
	const sin_iva = alicuota_del_renglon(
		{ is_article: true, aplicar_iva: 0, iva: { percentage: '21' } }, [], { iva_en_articulos_sin_iva: 0, es_monotributista: false }
	)
	assert.equal(desglose_unitario(1000, sin_iva), null)
	// Sin alícuota alguna (null).
	assert.equal(desglose_unitario(1000, null), null)
})

// ---------------------------------------------------------------- CA7: conversión neto -> final

test('CA7 el neto tipeado se convierte a final una sola vez, con el redondeo del motor', () => {
	const final_desde_neto = funcion('final_desde_neto')
	assert.equal(final_desde_neto('1000', alicuota_de('21')), '1210')
	assert.equal(final_desde_neto('1444.59', alicuota_de('21')), '1747.95')
	assert.equal(final_desde_neto('1000', alicuota_de('10,5')), '1105')
	// Un número (no sólo un string) también se acepta.
	assert.equal(final_desde_neto(1000, alicuota_de('21')), '1210')
})

test('CA7 el neto 0 sigue siendo personalizado (string truthy) y lo inválido vacía', () => {
	const final_desde_neto = funcion('final_desde_neto')
	const cero = final_desde_neto('0', alicuota_de('21'))
	assert.equal(cero, '0')
	assert.ok(cero, 'el string «0» es truthy: sigue contando como precio personalizado')
	;['', 'abc', '-5'].forEach(invalido => {
		assert.equal(final_desde_neto(invalido, alicuota_de('21')), '', 'valor ' + JSON.stringify(invalido))
	})
})

test('CA7 exento: el neto tipeado es el final', () => {
	const final_desde_neto = funcion('final_desde_neto')
	assert.equal(final_desde_neto('500', alicuota_de('Exento')), '500')
	assert.equal(final_desde_neto('300', alicuota_de('No Gravado')), '300')
})

// ---------------------------------------------------------------- CA8: alícuota del renglón

test('CA8 servicio, combo y promoción son gravado 21 aunque no traigan IVA (como la emisión)', () => {
	const alicuota_del_renglon = funcion('alicuota_del_renglon')
	;[{ is_service: true }, { is_combo: true }, { is_promocion_vinoteca: true }].forEach(item => {
		const alicuota = alicuota_del_renglon(Object.assign({ id: 9, name: 'Sin IVA propio' }, item), [])
		assert.equal(alicuota.tipo, 'gravado', JSON.stringify(item))
		assert.equal(alicuota.porcentaje, 21, JSON.stringify(item))
	})
})

test('CA8 artículo: Exento, No Gravado, 0 y porcentajes conocidos', () => {
	const alicuota_del_renglon = funcion('alicuota_del_renglon')
	assert.equal(alicuota_de('Exento').tipo, 'exento')
	assert.equal(alicuota_de('Extento').tipo, 'exento', 'la grafía vieja también')
	assert.equal(alicuota_de('No Gravado').tipo, 'no_gravado')
	assert.equal(alicuota_de(0).tipo, 'cero')
	;[['21', 21], ['10,5', 10.5], ['2,5', 2.5], ['5', 5], ['27', 27], [21, 21]].forEach(par => {
		const alicuota = alicuota_de(par[0])
		assert.equal(alicuota.tipo, 'gravado', String(par[0]))
		assert.equal(alicuota.porcentaje, par[1], String(par[0]))
	})
	// Un porcentaje fuera de las alícuotas de ARCA es desconocido; sin dato, sin alícuota.
	assert.equal(alicuota_de(50).tipo, 'desconocida')
	assert.equal(alicuota_del_renglon({ is_article: true, aplicar_iva: 1 }, []).tipo, 'sin_alicuota')
})

test('CA8 iva_id se resuelve con la lista de IVA y el pivot con cotización por artículo manda', () => {
	const alicuota_del_renglon = funcion('alicuota_del_renglon')
	const iva_models = [{ id: 2, percentage: '21' }, { id: 12, percentage: '10,5' }]
	// iva_id resuelto por la lista (sin objeto iva).
	const por_lista = alicuota_del_renglon({ is_article: true, aplicar_iva: 1, iva_id: 12 }, iva_models)
	assert.equal(por_lista.tipo, 'gravado')
	assert.equal(por_lista.porcentaje, 10.5)
	// Con cotización por artículo (cotizacion_origen) manda pivot.iva_percentage, aunque el artículo diga otra cosa.
	const por_pivot = alicuota_del_renglon({
		is_article: true, aplicar_iva: 1, iva: { percentage: '21' }, cotizacion_origen: 'vender', pivot: { iva_percentage: '10,5' },
	}, iva_models)
	assert.equal(por_pivot.porcentaje, 10.5)
	// Sin cotización por artículo, el pivot no pisa al iva del artículo.
	const sin_cotizacion = alicuota_del_renglon({
		is_article: true, aplicar_iva: 1, iva: { percentage: '21' }, pivot: { iva_percentage: '10,5' },
	}, iva_models)
	assert.equal(sin_cotizacion.porcentaje, 21)
})

test('CA8 artículo con Aplicar IVA apagado y el segundo check apagado: sin_iva_en_precio', () => {
	const alicuota_del_renglon = funcion('alicuota_del_renglon')
	const item = { is_article: true, aplicar_iva: 0, iva: { percentage: '21' } }
	assert.equal(alicuota_del_renglon(item, [], { iva_en_articulos_sin_iva: 0, es_monotributista: false }).tipo, 'sin_iva_en_precio')
	// Con «Sumar IVA a los artículos sin IVA» prendido su precio sí lleva IVA: vuelve a ser gravado 21.
	const con_segundo_check = alicuota_del_renglon(item, [], { iva_en_articulos_sin_iva: 1, es_monotributista: false })
	assert.equal(con_segundo_check.tipo, 'gravado')
	assert.equal(con_segundo_check.porcentaje, 21)
})
