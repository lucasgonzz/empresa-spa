/*
	Precios unitarios sin IVA en Vender (misión soporte-t251-m83, ticket 251).

	Funciones puras (sin Vuex ni axios) para la opción del dueño «Cargar y ver los precios sin IVA en
	Factura A y en presupuestos a responsables inscriptos» (users.vender_net_unit_prices).

	Idea central: la SPA sigue guardando y mandando SÓLO el precio final con IVA. La vista neta es una
	presentación derivada de ese precio final, y la edición neta se convierte a final UNA vez, al
	tipear (final_desde_neto), escribiendo el mismo campo de siempre (price_vender_personalizado).
	Nada de lo que viene después (descuentos, recargos, cuotas, moneda, guardado, emisión, PDF) sabe
	que existió el neto.

	La alícuota sale de la misma fuente que la emisión (item.iva.percentage / iva_id) y el redondeo es
	el del motor de precios (redondear_a_centavos).
*/
import { TIPOS_FACTURA_A } from '@/utils/vista_fiscal_factura_a'
import { redondear_a_centavos } from '@/utils/recargos_en_precios'
import { flag, precio_del_item_incluye_iva, estado_de_iva, estado_de_partida_de_iva, ajustar_precio_por_iva } from '@/utils/iva_en_vender'

/** Alícuotas de IVA gravadas que reconoce ARCA (y por lo tanto la emisión). */
const ALICUOTAS_CONOCIDAS = [2.5, 5, 10.5, 21, 27]

/** Alícuota fija con la que la emisión factura servicios, combos y promociones. */
const ALICUOTA_DE_COMBOS_Y_SERVICIOS = 21

/** Nombre de la condición de IVA que discrimina el IVA (misma regla que el PDF de presupuesto, m65). */
const CONDICION_QUE_DISCRIMINA_IVA = 'Responsable inscripto'

/** Tipos de alícuota con los que la vista neta puede calcular y editar. */
const TIPOS_CON_DESGLOSE = ['gravado', 'exento', 'no_gravado', 'cero']

/**
 * Pasa un porcentaje de IVA crudo (número o texto con coma decimal) a número.
 *
 * @param {*} crudo Valor tal cual viene del artículo o de la lista de IVA.
 * @returns {number} El número, o NaN si no es un número.
 */
function porcentaje_a_numero(crudo) {
	if (typeof crudo === 'number') {
		return crudo
	}
	if (typeof crudo === 'string' && crudo.trim() !== '') {
		return Number(crudo.trim().replace(',', '.'))
	}
	return NaN
}

/**
 * Escribe un porcentaje como lo lee el usuario: coma decimal y sin ceros de más (10.5 -> «10,5»).
 *
 * @param {number} porcentaje
 * @returns {string}
 */
function porcentaje_para_mostrar(porcentaje) {
	return String(porcentaje).replace('.', ',')
}

/**
 * Condición de IVA de un cliente: el objeto cargado o, si sólo vino el id, la que corresponde en la lista.
 *
 * @param {Object|null|undefined} client Cliente de Vender.
 * @param {Array} [condiciones_de_iva] Lista de condiciones de IVA del catálogo (store iva_condition).
 * @returns {string|null} Nombre de la condición o null si no se puede saber.
 */
function nombre_de_condicion_del_cliente(client, condiciones_de_iva) {
	if (!client) {
		return null
	}
	if (client.iva_condition && client.iva_condition.name) {
		return client.iva_condition.name
	}
	if (client.iva_condition_id && Array.isArray(condiciones_de_iva)) {
		const condicion = condiciones_de_iva.find(function (modelo) {
			return modelo.id == client.iva_condition_id
		})
		return condicion ? condicion.name : null
	}
	return null
}

/**
 * Indica si el cliente discrimina IVA: sólo «Responsable inscripto» (la misma regla del PDF de presupuesto).
 *
 * @param {Object|null|undefined} client Cliente de Vender.
 * @param {Array} [condiciones_de_iva] Lista de condiciones de IVA, para resolver iva_condition_id.
 * @returns {boolean}
 */
export function cliente_discrimina_iva(client, condiciones_de_iva) {
	return nombre_de_condicion_del_cliente(client, condiciones_de_iva) === CONDICION_QUE_DISCRIMINA_IVA
}

/**
 * Dice si la vista neta aplica ahora y en qué modo.
 *
 * Reglas, en orden: opción del dueño prendida; «Precios con IVA» prendido (apagado, el precio ya no lleva
 * IVA y mostrar un «neto» sería inventarlo); no estar editando una venta ya guardada; en presupuesto,
 * cliente que discrimina IVA y negocio no monotributista (sin mirar punto de venta ni comprobante); si no
 * es presupuesto, punto de venta elegido y Factura A / FCE A.
 *
 * @param {Object} datos { opcion, iva_aplicado, en_modo_presupuesto, client, es_monotributista_del_negocio,
 *        afip_information_id, afip_tipo_comprobante_id, editando_venta_previa, iva_conditions (opcional) }
 * @returns {{aplica: boolean, modo: (string|null), motivo: string}}
 */
export function vista_neta_aplica(datos) {
	// Resultado de «no aplica» con su motivo (el modo siempre null).
	const no_aplica = function (motivo) {
		return { aplica: false, modo: null, motivo: motivo }
	}

	// La opción puede venir como 1, '1' o true; undefined, null o 0 es apagada.
	if (Number(datos.opcion) !== 1) {
		return no_aplica('opcion_apagada')
	}
	// Sin «Precios con IVA» el precio no lleva IVA: no hay neto que mostrar.
	if (Number(datos.iva_aplicado) !== 1) {
		return no_aplica('precios_sin_iva_apagado')
	}
	// Una venta ya guardada se reabre como estaba (igual que el resumen fiscal de la Factura A).
	if (datos.editando_venta_previa) {
		return no_aplica('editando_venta_previa')
	}

	if (datos.en_modo_presupuesto) {
		if (datos.es_monotributista_del_negocio) {
			return no_aplica('negocio_monotributista')
		}
		if (!cliente_discrimina_iva(datos.client, datos.iva_conditions)) {
			return no_aplica('cliente_no_discrimina_iva')
		}
		return { aplica: true, modo: 'presupuesto', motivo: 'ok' }
	}

	// Una venta: hace falta punto de venta (distinto de 0 = sin facturar) y Factura A.
	const con_punto_de_venta = Number(datos.afip_information_id) > 0
	const es_factura_a = TIPOS_FACTURA_A.indexOf(Number(datos.afip_tipo_comprobante_id)) !== -1
	if (!con_punto_de_venta || !es_factura_a) {
		return no_aplica('no_es_factura_a')
	}
	return { aplica: true, modo: 'factura_a', motivo: 'ok' }
}

/**
 * Alícuota de IVA de un renglón, con la misma fuente que la emisión.
 *
 * Servicios, combos y promociones se facturan al 21 % fijo. Un artículo toma, en este orden: el pivot (si
 * tiene cotización por artículo), item.iva.percentage, el iva_id resuelto con la lista de IVA y el
 * pivot.iva_id. Se lee la etiqueta cruda (Exento, No Gravado) porque Vender la normaliza a 0 y pierde la
 * distinción.
 *
 * Tipos: gravado, exento, no_gravado, cero, sin_alicuota (no hay dato), desconocida (porcentaje que ARCA no
 * reconoce) y sin_iva_en_precio (el precio de ese artículo no lleva IVA adentro: no se inventa un neto).
 *
 * @param {Object} item Renglón de Vender.
 * @param {Array} iva_models Lista de IVA del catálogo (store iva.models).
 * @param {Object} [opciones] { iva_en_articulos_sin_iva, es_monotributista }
 * @returns {{tipo: string, porcentaje: (number|null), etiqueta: string}}
 */
export function alicuota_del_renglon(item, iva_models, opciones) {
	const config = opciones || {}
	// Resultado base (alícuota válida o no, sin la marca del motor).
	const base = alicuota_base_del_renglon(item, iva_models, config)
	// Artículo sin IVA en su precio de lista (aplicar_iva 0) que el negocio sí grava con «Sumar IVA a los
	// artículos sin IVA»: el motor (getPriceVender) ya le suma el IVA al precio y también al personalizado, así que
	// editar el neto y convertirlo acá lo cobraría dos veces. Se marca para que la celda no ofrezca la edición neta
	// (el desglose sí se muestra, derivado del precio calculado).
	if (item && base.tipo !== 'sin_iva_en_precio' && !precio_del_item_incluye_iva(item, !!config.es_monotributista) && flag(config.iva_en_articulos_sin_iva)) {
		return Object.assign({}, base, { iva_lo_suma_el_motor: true })
	}
	// Generalización (H4): presupuesto o venta reabiertos con otro estado de IVA que el actual. Si el motor ajusta el
	// personalizado de ese renglón, tampoco se convierte el neto acá (se cobraría el IVA dos veces).
	if (item && config.contexto_de_iva && TIPOS_CON_DESGLOSE.indexOf(base.tipo) !== -1
		&& !ajuste_de_iva_del_personalizado_es_neutro(item, base.porcentaje, config.contexto_de_iva)) {
		return Object.assign({}, base, { iva_lo_suma_el_motor: true })
	}
	return base
}

/**
 * Dice si el ajuste de IVA que el motor (getPriceVender, rama del personalizado) le aplica a un precio escrito a mano
 * en ese renglón es neutro: ajustar_precio_segun_iva_aplicado = ajustar_precio_por_iva desde el estado de partida
 * (estado_de_partida_de_iva) al actual. Se prueba con un valor de muestra con las MISMAS funciones del motor, sin
 * duplicar la fórmula.
 *
 * @param {Object} item Renglón de Vender.
 * @param {number|null} porcentaje Alícuota del renglón (null o <= 0: el motor no ajusta).
 * @param {Object} contexto { iva_aplicado, iva_en_articulos_sin_iva, es_monotributista, from_pivot, previus_sale, budget }
 * @returns {boolean} true si el motor deja el personalizado como está.
 */
export function ajuste_de_iva_del_personalizado_es_neutro(item, porcentaje, contexto) {
	if (!(Number(porcentaje) > 0)) {
		return true
	}
	// Valor de muestra: cualquier precio positivo sirve, el ajuste es un factor.
	const muestra = 1000
	const estado_actual = estado_de_iva(contexto.iva_aplicado, contexto.iva_en_articulos_sin_iva)
	const estado_de_partida = estado_de_partida_de_iva(!!contexto.from_pivot, estado_actual, contexto.previus_sale, contexto.budget)
	const ajustado = ajustar_precio_por_iva(
		muestra, porcentaje, precio_del_item_incluye_iva(item, !!contexto.es_monotributista), estado_actual, estado_de_partida,
	)
	return Number(ajustado) === muestra
}

/**
 * Alícuota del renglón sin la marca del motor (ver alicuota_del_renglon).
 *
 * @param {Object} item Renglón de Vender.
 * @param {Array} iva_models Lista de IVA del catálogo.
 * @param {Object} config { iva_en_articulos_sin_iva, es_monotributista }
 * @returns {{tipo: string, porcentaje: (number|null), etiqueta: string}}
 */
function alicuota_base_del_renglon(item, iva_models, config) {
	const modelos_de_iva = Array.isArray(iva_models) ? iva_models : []

	// Servicios, combos y promociones: la emisión los factura al 21 % fijo.
	if (item && (item.is_service || item.is_combo || item.is_promocion_vinoteca)) {
		return alicuota_gravada(ALICUOTA_DE_COMBOS_Y_SERVICIOS)
	}

	// Artículo cuyo precio de lista no trae IVA y que el negocio no suma: no hay neto que calcular.
	if (
		item
		&& !precio_del_item_incluye_iva(item, !!config.es_monotributista)
		&& !flag(config.iva_en_articulos_sin_iva)
	) {
		return { tipo: 'sin_iva_en_precio', porcentaje: null, etiqueta: '' }
	}

	// Etiqueta cruda de la alícuota, con el mismo orden de prioridad que get_item_iva_percentage.
	let cruda = null
	if (item && item.cotizacion_origen && item.pivot && item.pivot.iva_percentage !== null && item.pivot.iva_percentage !== undefined) {
		cruda = item.pivot.iva_percentage
	} else if (item && item.iva && typeof item.iva.percentage !== 'undefined') {
		cruda = item.iva.percentage
	} else if (item && item.iva_id) {
		cruda = percentage_de_lista(modelos_de_iva, item.iva_id)
	} else if (item && item.pivot && item.pivot.iva_id) {
		cruda = percentage_de_lista(modelos_de_iva, item.pivot.iva_id)
	}

	if (cruda === null || cruda === undefined || cruda === '') {
		return { tipo: 'sin_alicuota', porcentaje: null, etiqueta: '' }
	}

	const texto = typeof cruda === 'string' ? cruda.trim() : cruda
	if (texto === 'Exento' || texto === 'Extento') {
		return { tipo: 'exento', porcentaje: 0, etiqueta: 'Exento' }
	}
	if (texto === 'No Gravado') {
		return { tipo: 'no_gravado', porcentaje: 0, etiqueta: 'No gravado' }
	}

	const numero = porcentaje_a_numero(texto)
	if (numero === 0) {
		return { tipo: 'cero', porcentaje: 0, etiqueta: 'IVA 0 %' }
	}
	if (ALICUOTAS_CONOCIDAS.indexOf(numero) !== -1) {
		return alicuota_gravada(numero)
	}
	return { tipo: 'desconocida', porcentaje: null, etiqueta: '' }
}

/**
 * Crudo del porcentaje de IVA de un id de la lista de IVA (o null si no está).
 *
 * @param {Array} modelos_de_iva
 * @param {number|string} iva_id
 * @returns {*}
 */
function percentage_de_lista(modelos_de_iva, iva_id) {
	const modelo = modelos_de_iva.find(function (iva) {
		return iva.id == iva_id
	})
	return modelo ? modelo.percentage : null
}

/**
 * Alícuota gravada con ese porcentaje.
 *
 * @param {number} porcentaje
 * @returns {{tipo: string, porcentaje: number, etiqueta: string}}
 */
function alicuota_gravada(porcentaje) {
	return { tipo: 'gravado', porcentaje: porcentaje, etiqueta: 'IVA ' + porcentaje_para_mostrar(porcentaje) + ' %' }
}

/**
 * Dice si con esa alícuota se puede calcular y editar el neto.
 *
 * @param {Object|null} alicuota Lo que devuelve alicuota_del_renglon.
 * @returns {boolean}
 */
export function alicuota_permite_neto(alicuota) {
	return !!alicuota && TIPOS_CON_DESGLOSE.indexOf(alicuota.tipo) !== -1
}

/**
 * Dice si el input del renglón puede pasar a ser «Neto personalizado»: la alícuota permite neto y el motor no le
 * suma el IVA por su cuenta (artículo sin IVA en su precio con «Sumar IVA a los artículos sin IVA»).
 *
 * @param {Object|null} alicuota Lo que devuelve alicuota_del_renglon.
 * @returns {boolean}
 */
export function alicuota_permite_edicion_neta(alicuota) {
	return alicuota_permite_neto(alicuota) && !alicuota.iva_lo_suma_el_motor
}

/**
 * Factor por el que se multiplica el neto para llegar al final (1 si no suma IVA).
 *
 * @param {Object} alicuota Alícuota válida para el neto.
 * @returns {number}
 */
function factor_de_iva_de(alicuota) {
	return alicuota.tipo === 'gravado' ? 1 + alicuota.porcentaje / 100 : 1
}

/**
 * Desglose de un precio unitario final: neto, IVA y final, con el redondeo a centavos del motor.
 *
 * @param {number} precio_final Precio unitario con IVA (el que muestra la celda).
 * @param {Object|null} alicuota Lo que devuelve alicuota_del_renglon.
 * @returns {{neto: number, iva: number, final: number, etiqueta: string}|null} null si no se puede calcular.
 */
export function desglose_unitario(precio_final, alicuota) {
	const final = redondear_a_centavos(precio_final)
	if (!alicuota_permite_neto(alicuota) || typeof precio_final === 'boolean' || precio_final === null || !isFinite(final)) {
		return null
	}
	const neto = redondear_a_centavos(final / factor_de_iva_de(alicuota))
	return {
		neto: neto,
		iva: redondear_a_centavos(final - neto),
		final: final,
		etiqueta: alicuota.etiqueta,
	}
}

/**
 * Convierte el neto que tipeó el vendedor en el precio final que guarda Vender.
 *
 * Devuelve un string para conservar la semántica de «personalizado» (un '0' es truthy). Un valor vacío,
 * no numérico o negativo (o una alícuota sin neto) devuelve ''.
 *
 * @param {string|number} neto_tipeado Lo tipeado en el input.
 * @param {Object|null} alicuota Lo que devuelve alicuota_del_renglon.
 * @returns {string}
 */
export function final_desde_neto(neto_tipeado, alicuota) {
	if (!alicuota_permite_edicion_neta(alicuota) || neto_tipeado === null || neto_tipeado === undefined || typeof neto_tipeado === 'boolean') {
		return ''
	}
	const texto = String(neto_tipeado).trim()
	if (texto === '') {
		return ''
	}
	const neto = Number(texto)
	if (!isFinite(neto) || neto < 0) {
		return ''
	}
	return String(redondear_a_centavos(neto * factor_de_iva_de(alicuota)))
}

/**
 * Indica si el renglón tiene un neto tipeado vigente: el que se convirtió es el personalizado de hoy.
 * Si después se editó el personalizado en final, deja de ser vigente.
 *
 * @param {Object} item Renglón de Vender.
 * @returns {boolean}
 */
export function neto_tipeado_vigente(item) {
	const buffer = item ? item.neto_personalizado_tipeado : null
	return !!buffer
		&& item.price_vender_personalizado !== undefined
		&& item.price_vender_personalizado !== null
		&& String(buffer.final) === String(item.price_vender_personalizado)
}

/**
 * Lo que muestra el input de neto: lo tipeado mientras el buffer es vigente (no salta el cursor ni
 * redondea) o, si el personalizado se escribió antes en final, ese final dividido la alícuota.
 *
 * @param {Object} item Renglón de Vender.
 * @param {Object|null} alicuota Lo que devuelve alicuota_del_renglon.
 * @returns {string}
 */
export function neto_para_el_input(item, alicuota) {
	if (neto_tipeado_vigente(item)) {
		return String(item.neto_personalizado_tipeado.tipeado)
	}
	const personalizado = item ? item.price_vender_personalizado : ''
	if (personalizado === undefined || personalizado === null || String(personalizado).trim() === '' || !alicuota_permite_edicion_neta(alicuota)) {
		return ''
	}
	const final = Number(personalizado)
	if (!isFinite(final)) {
		return ''
	}
	return String(redondear_a_centavos(final / factor_de_iva_de(alicuota)))
}

/**
 * Evidencia de IVA para el presupuesto: la alícuota que el sistema sumó al convertir un neto tipeado.
 * Sólo con la vista neta aplicando y un buffer vigente; en cualquier otro caso null (como hoy).
 *
 * @param {Object} item Renglón de Vender.
 * @param {Object} datos Los de vista_neta_aplica.
 * @returns {number|null} Porcentaje incluido en el precio (0 para exento / no gravado), o null.
 */
export function tasa_de_neto_tipeado(item, datos) {
	if (!vista_neta_aplica(datos).aplica || !neto_tipeado_vigente(item)) {
		return null
	}
	const porcentaje = Number(item.neto_personalizado_tipeado.porcentaje)
	// Si el motor ajusta el personalizado con el estado de IVA de ahora, la alícuota del buffer ya no es la incluida.
	if (datos.contexto_de_iva && !ajuste_de_iva_del_personalizado_es_neutro(item, porcentaje, datos.contexto_de_iva)) {
		return null
	}
	return isFinite(porcentaje) && porcentaje >= 0 && porcentaje <= 100 ? porcentaje : null
}
