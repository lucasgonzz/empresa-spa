/*
	Resumen fiscal de la Factura A en Vender (misión soporte-t205-m75, ticket 205).

	Funciones puras (sin Vuex ni axios) que usa el componente ResumenFiscalFacturaA.vue:
	cuándo mostrar el resumen, cómo armar el borrador que se manda a POST /api/sale-fiscal-preview,
	cómo descartar respuestas viejas y qué renglones dibujar. El número NO se calcula acá: lo
	calcula la API con el mismo código con el que se emite la factura.
*/
import { numero_es } from '@/common-vue/helpers/formato_numero'

/**
 * Ids de afip_tipo_comprobantes que cuentan como «Factura A»: 1 Factura A y 5 FCE MiPyMEs A.
 * La Factura M (4) queda afuera a propósito.
 */
export const TIPOS_FACTURA_A = [1, 5]

/**
 * Claves de un ítem de Vender que la API lee para calcular el IVA (lista blanca: no viajan
 * imágenes, proveedores ni nada pesado o sin uso fiscal).
 */
const CLAVES_DE_ITEM = [
	'id', 'name', 'is_article', 'is_service', 'is_combo', 'is_promocion_vinoteca', 'amount',
	'checked_amount', 'returned_amount', 'price_vender', 'price_vender_con_recargos',
	'price_vender_sin_recargos', 'price_vender_sin_descuentos', 'discount', 'iva_id',
	'article_variant_id', 'cotizacion_aplicada', 'cotizacion_origen', 'moneda_base_precio',
	'moneda_base_costo',
]

/** Claves del pivot de un ítem que la API lee (alícuota guardada y datos de cotización por artículo). */
const CLAVES_DE_PIVOT = [
	'iva_percentage', 'cotizacion_aplicada', 'cotizacion_origen', 'moneda_base_precio', 'moneda_base_costo',
]

/**
 * Indica si hay que mostrar el resumen: opción del negocio prendida, punto de venta elegido
 * (distinto de 0 = sin facturación), Factura A y sin editar una venta ya guardada.
 *
 * @param {Object} datos { opcion, afip_information_id, afip_tipo_comprobante_id, editando_venta_previa }
 * @returns {boolean}
 */
export function debe_mostrar_resumen(datos) {
	// La opción puede venir como 1, '1', true; undefined/null/0 es apagada.
	const opcion_activa = Number(datos.opcion) === 1
	const con_punto_de_venta = Number(datos.afip_information_id) > 0
	const es_factura_a = TIPOS_FACTURA_A.indexOf(Number(datos.afip_tipo_comprobante_id)) !== -1
	return opcion_activa && con_punto_de_venta && es_factura_a && !datos.editando_venta_previa
}

/**
 * Reduce un ítem de Vender a lo que lee la API (lista blanca) sin compartir referencias con el original.
 *
 * @param {Object} item ítem de state.vender.items
 * @returns {Object} copia reducida
 */
export function item_para_vista_fiscal(item) {
	// Copia con sólo las claves permitidas que el ítem realmente tiene.
	const resultado = {}
	CLAVES_DE_ITEM.forEach(function (clave) {
		if (typeof item[clave] !== 'undefined') {
			resultado[clave] = item[clave]
		}
	})
	// Los precios por escala se copian: son un arreglo de objetos del estado.
	if (typeof item.varios_precios !== 'undefined') {
		resultado.varios_precios = JSON.parse(JSON.stringify(item.varios_precios))
	}
	// De la alícuota se manda sólo el porcentaje.
	if (item.iva && typeof item.iva === 'object') {
		resultado.iva = { percentage: item.iva.percentage }
	}
	// Del pivot se mandan sólo las claves fiscales.
	if (item.pivot && typeof item.pivot === 'object') {
		const pivot = {}
		CLAVES_DE_PIVOT.forEach(function (clave) {
			if (typeof item.pivot[clave] !== 'undefined') {
				pivot[clave] = item.pivot[clave]
			}
		})
		resultado.pivot = pivot
	}
	return resultado
}

/**
 * Arma el borrador fiscal con los mismos valores que store/vender/vender.js manda en POST api/sale.
 *
 * @param {Object} state state.vender
 * @param {Object} getters { recargos_en_precios_efectivos, descuentos_en_precios_efectivos }
 * @param {Array} discounts modelos de descuento elegidos (se manda sólo id y percentage)
 * @param {Array} surchages modelos de recargo elegidos (se manda sólo id y percentage)
 * @returns {Object} payload sin `secuencia`
 */
export function armar_borrador_fiscal(state, getters, discounts, surchages) {
	// Descuentos y recargos reducidos a lo que lee el cálculo.
	const solo_id_y_porcentaje = function (modelo) {
		return { id: modelo.id, percentage: modelo.percentage }
	}
	// Ítems con la lista blanca.
	const items = []
	;(state.items || []).forEach(function (item) {
		items.push(item_para_vista_fiscal(item))
	})
	return {
		afip_information_id: state.afip_information_id,
		afip_tipo_comprobante_id: state.afip_tipo_comprobante_id,
		client_id: state.client ? state.client.id : null,
		items: items,
		discounts: (discounts || []).map(solo_id_y_porcentaje),
		surchages: (surchages || []).map(solo_id_y_porcentaje),
		discounts_in_services: state.discounts_in_services,
		surchages_in_services: state.surchages_in_services,
		// Flags EFECTIVOS, como el POST de la venta (el flag crudo puede estar prendido sin efecto).
		aplicar_recargos_directo_a_items: getters.recargos_en_precios_efectivos,
		aplicar_descuentos_directo_a_items: getters.descuentos_en_precios_efectivos ? 1 : 0,
		descuento: state.descuento,
		moneda_id: state.moneda_id,
		valor_dolar: state.valor_dolar,
		total: state.total,
		forzar_total_monto: state.forzar_total_monto,
		puntos_canjeados: state.puntos_canjeados,
		// Pesos que descuenta el canje: PuntosCanjeHelper::validar_venta_nueva compara contra este valor
		// (ausente = 0 => error falso), así que viaja igual que en el POST real de la venta.
		descuento_puntos: state.descuento_puntos,
		to_check: state.to_check,
	}
}

/**
 * Firma del borrador: texto que cambia si y sólo si cambia algún valor fiscal. Ignora la secuencia.
 *
 * @param {Object} payload borrador (con o sin `secuencia`)
 * @returns {string}
 */
export function firma_del_borrador(payload) {
	const sin_secuencia = Object.assign({}, payload)
	delete sin_secuencia.secuencia
	return JSON.stringify(sin_secuencia)
}

/**
 * Crea un secuenciador de consultas: sólo la última pedida es vigente, las anteriores se descartan
 * aunque su respuesta llegue después.
 *
 * @returns {{siguiente: function(): number, es_la_ultima: function(number): boolean}}
 */
export function crear_secuenciador() {
	// Número de la última consulta pedida.
	let ultima = 0
	return {
		siguiente: function () {
			ultima += 1
			return ultima
		},
		es_la_ultima: function (numero) {
			return numero === ultima
		},
	}
}

/**
 * Formatea un monto como moneda para mostrarlo.
 *
 * @param {number} monto
 * @returns {string} ej. '$ 3.600,00'
 */
function monto_en_pesos(monto) {
	return '$ ' + numero_es(monto, 2)
}

/**
 * Renglones a dibujar para unos importes `ok`: subtotal sin IVA, una fila por alícuota con IVA
 * (en el orden de la API) y total con IVA.
 *
 * @param {Object} importes campo `importes` de la respuesta de la API
 * @returns {Array} filas { testid, rotulo, monto, monto_texto }
 */
export function renglones_para_mostrar(importes) {
	const filas = [{
		testid: 'resumen-fiscal-subtotal',
		rotulo: 'Subtotal sin IVA',
		monto: importes.subtotal_sin_iva,
		monto_texto: monto_en_pesos(importes.subtotal_sin_iva),
	}]
	;(importes.alicuotas || []).filter(function (alicuota) {
		return Number(alicuota.iva) !== 0
	}).forEach(function (alicuota) {
		filas.push({
			testid: 'resumen-fiscal-iva-' + alicuota.clave,
			rotulo: 'IVA ' + alicuota.etiqueta + ' %',
			monto: alicuota.iva,
			monto_texto: monto_en_pesos(alicuota.iva),
		})
	})
	filas.push({
		testid: 'resumen-fiscal-total',
		rotulo: 'Total con IVA',
		monto: importes.total,
		monto_texto: monto_en_pesos(importes.total),
	})
	return filas
}

/**
 * Texto en pesos para la fila de diferencia entre la factura y la venta.
 *
 * @param {number} monto
 * @returns {string}
 */
export function pesos_para_resumen(monto) {
	return monto_en_pesos(monto)
}
