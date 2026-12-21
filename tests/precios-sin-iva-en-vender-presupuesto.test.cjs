// Aceptación de la misión soporte-t251-m83 (ticket #251, Doblep Herrajes), lado SPA, parte PRESUPUESTO:
// la evidencia de IVA que viaja con cada renglón del presupuesto (`pdf_iva_rate`) cuando el precio salió de un neto
// tipeado y convertido por Vender (src/mixins/vender_presupuestos.js::tasa_incluida_en_precio_de_presupuesto,
// PLAN §2 «Presupuestos» y CA21).
//
// Qué cubre:
//  CA21  renglón con neto tipeado vigente en modo presupuesto con la opción -> la alícuota (21); `null` (como hoy) si
//        el personalizado se escribió en final, si el buffer no coincide con el personalizado actual, con la opción
//        apagada o con un cliente que no discrimina IVA; 0 para un exento convertido. get_articles() manda `price`
//        1210 (el final, no el neto).
//
// Contrato asumido del renglón (PLAN §2, «Edición neta»): `item.neto_personalizado_tipeado = { tipeado, final,
// porcentaje }`; está vigente si `final === item.price_vender_personalizado`.
//
// Mismo patrón de armado de contexto que tests/pdf-presupuesto-iva.test.cjs: se ejecutan los métodos REALES del mixin
// sin montar Vender. El contexto trae los datos de la pantalla por las dos puertas posibles (propiedad del componente y
// store), porque el PLAN no fija de cuál lee la rama nueva; lo que se fija es el resultado.
//
// Estado esperado ANTES de implementar: la prueba de los 21 y la del exento fallan (hoy un personalizado devuelve null);
// las de `null` pasan (guardia de lo que hay hoy).
//
// Ejecutar con: node --test tests/precios-sin-iva-en-vender-presupuesto.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const { methods } = cargar('mixins/vender_presupuestos.js', {
	'@/mixins/vender': {},
	'@/mixins/vender/limpiar_vender': {},
}).default

// Condiciones de IVA del catálogo.
const CONDICIONES = [{ id: 1, name: 'Responsable inscripto' }, { id: 2, name: 'Consumidor final' }]

/** Cliente Responsable inscripto. */
function cliente_ri() {
	return { id: 45, name: 'Cliente RI', iva_condition_id: 1, iva_condition: { id: 1, name: 'Responsable inscripto' } }
}

/** Cliente Consumidor final. */
function cliente_cf() {
	return { id: 46, name: 'Consumidor', iva_condition_id: 2, iva_condition: { id: 2, name: 'Consumidor final' } }
}

/**
 * Contexto de los armadores de renglones del presupuesto: presupuesto en armado para `client`, con la opción del dueño.
 *
 * @param {object} [datos] opcion, client y lo que se quiera pisar (articles, etc.).
 * @returns {object}
 */
function vendedor(datos) {
	const config = Object.assign({ opcion: 1, client: cliente_ri() }, datos || {})
	const estado_de_vender = {
		client: config.client, guardar_como_presupuesto: 1, budget: null,
		afip_information_id: 0, afip_tipo_comprobante_id: 0, iva_aplicado: 1, iva_en_articulos_sin_iva: 0,
	}
	const contexto = Object.assign({
		...methods,
		iva_aplicado: 1,
		iva_en_articulos_sin_iva: 0,
		es_monotributista_del_negocio: () => false,
		owner: { vender_net_unit_prices: config.opcion },
		client: config.client,
		en_modo_presupuesto: true,
		editando_venta_previa: false,
		afip_information_id: 0,
		afip_tipo_comprobante_id: 0,
		$store: {
			state: { iva: { models: [{ id: 12, percentage: '10,5' }] }, iva_condition: { models: CONDICIONES }, vender: estado_de_vender },
			getters: { 'vender/en_modo_presupuesto': true, 'vender/previus_sales/editando_venta_previa': false },
		},
	}, datos || {})
	delete contexto.opcion
	return contexto
}

/** Renglón de Vender con neto 1000 tipeado y convertido a 1210 al 21 % (el caso del ticket). */
function articulo_convertido(cambios) {
	return Object.assign({
		id: 1, is_article: true, aplicar_iva: 1, iva: { percentage: '21' }, amount: 1,
		price_vender: 1210, price_vender_personalizado: '1210',
		neto_personalizado_tipeado: { tipeado: '1000', final: '1210', porcentaje: 21 },
	}, cambios || {})
}

test('CA21 neto tipeado vigente en presupuesto con la opción: la evidencia es la alícuota (21) y el precio es el final', () => {
	const contexto = vendedor({ articles: [articulo_convertido()] })

	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(contexto.articles[0]), 21)
	const filas = contexto.get_articles()
	assert.deepEqual(filas.map(fila => [fila.price, fila.pdf_iva_rate]), [[1210, 21]], 'price es el final con IVA, nunca el neto')
})

test('CA21 también al actualizar un presupuesto (for_update) un renglón nuevo convertido lleva la alícuota', () => {
	const contexto = vendedor({ articles: [articulo_convertido()] })
	const filas = contexto.get_articles(true)
	assert.equal(filas[0].price, 1210)
	assert.equal(filas[0].pdf_iva_rate, 21)
})

test('CA21 exento (y no gravado) convertido: la evidencia es 0', () => {
	const contexto = vendedor({
		articles: [
			articulo_convertido({
				id: 2, iva: { percentage: 'Exento' }, price_vender: 500, price_vender_personalizado: '500',
				neto_personalizado_tipeado: { tipeado: '500', final: '500', porcentaje: 0 },
			}),
			articulo_convertido({
				id: 3, iva: { percentage: 'No Gravado' }, price_vender: 300, price_vender_personalizado: '300',
				neto_personalizado_tipeado: { tipeado: '300', final: '300', porcentaje: 0 },
			}),
		],
	})
	assert.deepEqual(contexto.get_articles().map(fila => [fila.price, fila.pdf_iva_rate]), [[500, 0], [300, 0]])
})

test('CA21 el personalizado escrito en final (sin buffer neto) sigue sin evidencia: null, como hoy', () => {
	const contexto = vendedor({ articles: [articulo_convertido({ neto_personalizado_tipeado: undefined })] })
	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(contexto.articles[0]), null)
})

test('CA21 buffer que ya no coincide con el personalizado actual (se editó en final después): null', () => {
	const contexto = vendedor({ articles: [articulo_convertido({ price_vender_personalizado: '1300', price_vender: 1300 })] })
	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(contexto.articles[0]), null)
})

test('CA21 con la opción apagada un buffer residual no aporta evidencia: null, como hoy', () => {
	const contexto = vendedor({ opcion: 0, articles: [articulo_convertido()] })
	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(contexto.articles[0]), null)
	assert.equal(contexto.get_articles()[0].pdf_iva_rate, null)
})

test('CA21 con un cliente que no discrimina IVA (la vista neta no aplica) la evidencia sigue siendo null', () => {
	const contexto = vendedor({ client: cliente_cf(), articles: [articulo_convertido()] })
	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(contexto.articles[0]), null)
})

test('CA21 con Precios con IVA apagado la evidencia sigue siendo 0 (el precio no lleva IVA)', () => {
	const contexto = vendedor({ iva_aplicado: 0, articles: [articulo_convertido()] })
	assert.equal(contexto.tasa_incluida_en_precio_de_presupuesto(contexto.articles[0]), 0)
})

test('CA21 un renglón del presupuesto sin personalizado conserva su evidencia de catálogo (21), con o sin la opción', () => {
	;[1, 0].forEach(opcion => {
		const contexto = vendedor({ opcion: opcion, articles: [articulo_convertido({ price_vender_personalizado: undefined, neto_personalizado_tipeado: undefined })] })
		assert.equal(contexto.get_articles()[0].pdf_iva_rate, 21, 'opción ' + opcion)
	})
})
