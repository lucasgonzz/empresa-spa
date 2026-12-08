import axios from 'axios'
import { env } from '@/runtime_config'
import moment from 'moment'
import { numero_es } from '@/common-vue/helpers/formato_numero'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

/**
 * Store de la pantalla "Contabilidad" (extensión `contabilidad`, misión contabilidad-nucleo).
 *
 * No es un ABM genérico: la API de contabilidad tiene listados con filtros propios (rango de fechas,
 * cuenta del mayor, página del diario), así que el módulo guarda su propio estado en vez de colgarse
 * del factory `__base_store`.
 *
 * Contrato (empresa-api, tests/Feature/Contabilidad/ContabilidadTestCase.php):
 * - GET  api/contabilidad/cuentas            -> { models: [cuenta] }
 * - POST api/contabilidad/cuentas            -> { model }   PUT/DELETE api/contabilidad/cuentas/{id}
 * - GET  api/contabilidad/roles              -> { models: [rol] }   PUT api/contabilidad/roles/{id}
 * - GET  api/contabilidad/diario             -> { models: [asiento con lines], total, per_page, current_page, last_page }
 * - GET  api/contabilidad/mayor              -> { opening_balance, closing_balance, models: [{ num, date, description, debit, credit, balance }], total, per_page, current_page, last_page }
 * - GET  api/contabilidad/sumas-y-saldos     -> { models: [{ code, name, debit, credit, debit_balance, credit_balance }], totals, balancea }
 * - GET  api/contabilidad/pendientes         -> { models: [{ id, source_type, source_id, attempts, error }] }
 * - POST api/contabilidad/procesar           -> reintenta los pendientes
 * - POST/PUT/DELETE api/contabilidad/asientos[/{id}]  (asientos manuales)
 * - GET/PUT api/contabilidad/configuracion   -> { model: { locked_until } }
 * - b2: GET libro-iva/{ventas|compras}, libro-iva/{libro}/txt, PUT libro-iva/compras/documento, GET posicion-iva,
 *   estado-de-resultados, balance, ejercicios[/{id}/vista-previa], PUT ejercicios/{id}, POST ejercicios/{id}/cerrar|reabrir
 *   (claves de cada respuesta: docblock de tests/Feature/Contabilidad/LibrosYCierreTestCase.php de empresa-api).
 * - Los errores de validación llegan como 422 con `message` (período cerrado, no balancea, cuenta padre,
 *   automáticos no se editan, cuenta con movimientos): se muestran tal cual los manda la API.
 *
 * Todo con promesas (.then()/.catch()).
 */

/** Formato de fecha que intercambian la SPA y la API. */
const FORMATO_FECHA = 'YYYY-MM-DD'

/** Rutas de la API de contabilidad (relativas a la base de axios). */
const BASE_API = 'api/contabilidad/'

/** Tipos de cuenta que acepta la API, con su nombre para mostrar. */
export const TIPOS_DE_CUENTA = [
	{ value: 'asset', text: 'Activo' },
	{ value: 'liability', text: 'Pasivo' },
	{ value: 'equity', text: 'Patrimonio neto' },
	{ value: 'income', text: 'Ingresos' },
	{ value: 'expense', text: 'Egresos' },
]

/** Nombre en castellano de cada rol del plan de cuentas ("A qué cuenta va cada operación"). */
const NOMBRES_DE_ROLES = {
	cash: 'Cobros y pagos en efectivo y por banco',
	checks_to_deposit: 'Cheques de terceros en cartera',
	receivables: 'Lo que deben los clientes',
	collections_in_transit: 'Cobros con tarjeta o billetera a acreditar',
	vat_input: 'IVA de las compras (crédito fiscal)',
	vat_perceptions: 'Percepciones de IVA que nos hicieron',
	iibb_perceptions: 'Percepciones de Ingresos Brutos que nos hicieron',
	withholdings_suffered: 'Retenciones que nos hicieron',
	inventory: 'Mercadería en stock',
	payables: 'Lo que se le debe a proveedores',
	checks_payable: 'Cheques propios a pagar',
	vat_output: 'IVA de las ventas (débito fiscal)',
	cash_to_classify: 'Movimientos de caja sin clasificar',
	capital: 'Capital',
	current_account_adjustments: 'Ajustes de saldos de cuenta corriente',
	sales: 'Ventas',
	cogs: 'Costo de la mercadería vendida',
	expenses: 'Gastos',
	sales_commissions: 'Comisiones de vendedores',
	rounding_difference: 'Diferencias de redondeo',
	samples: 'Muestras sin cargo',
	// Bienes de uso y amortizaciones (misión bienes-de-uso, d2).
	fixed_assets: 'Bienes de uso (valor de origen)',
	accumulated_depreciation: 'Amortizaciones acumuladas de bienes de uso',
	depreciation_expense: 'Amortizaciones del ejercicio (gasto)',
	fixed_asset_disposal_result: 'Resultado por venta o baja de bienes de uso',
	fixed_asset_sale_receivable: 'Lo que deben por la venta de bienes de uso',
	// Importaciones: despachos con costo puesto (misión importaciones-despachos, d3).
	goods_in_transit: 'Mercadería en tránsito (importaciones)',
	import_vat: 'IVA de importación (crédito fiscal)',
	import_vat_perceptions: 'Percepciones de IVA en aduana',
	income_tax_perceptions: 'Percepciones de Ganancias que nos hicieron',
	import_iibb_perceptions: 'Percepciones de Ingresos Brutos en aduana',
}

/** Nombre en castellano del documento de origen de un asiento o de un pendiente (tabla de origen). */
const NOMBRES_DE_ORIGENES = {
	sales: 'Venta',
	afip_tickets: 'Factura electrónica de venta',
	current_acounts: 'Movimiento de cuenta corriente',
	provider_orders: 'Compra',
	provider_order_afip_tickets: 'Factura de compra',
	expenses: 'Gasto',
	cheques: 'Cheque',
	movimiento_cajas: 'Movimiento de caja',
	movimiento_entre_cajas: 'Transferencia entre cajas',
	// Remitos y entregas: solo el remito de muestra genera asiento (la entrega no es un documento contable propio).
	delivery_notes: 'Remito de muestra',
	// Bienes de uso: la corrida mensual (o anual) de amortización y la baja o venta de un bien.
	fixed_asset_depreciation_runs: 'Amortización de bienes de uso',
	fixed_assets: 'Baja de bien de uso',
	// Importaciones: el registro de los gastos del despacho y su liquidación (el ingreso al stock).
	import_dispatches: 'Gastos del despacho de importación',
	import_dispatch_settlements: 'Liquidación de despacho de importación',
}

/** Nombre en castellano del estado de un asiento (`status` en la base: active | reversed | reversal). */
const NOMBRES_DE_ESTADOS = {
	active: 'Vigente',
	reversed: 'Anulado',
	reversal: 'Contraasiento',
}

/**
 * Nombre en castellano del estado de un asiento.
 *
 * @param {String} estado Valor de `status`.
 * @returns {String} 'Vigente' | 'Anulado' | 'Contraasiento'; el valor tal cual si no se conoce.
 */
export function etiqueta_de_estado(estado) {
	return NOMBRES_DE_ESTADOS[estado] || estado || ''
}

/**
 * Importe para mostrar en pantalla: dos decimales, coma decimal y punto de miles.
 *
 * @param {*} valor Número o string con punto decimal (como lo manda Laravel).
 * @returns {String} '1.234,50'; '0,00' si el valor viene vacío.
 */
export function formato_importe(valor) {
	if (valor === null || valor === undefined || valor === '') {
		return '0,00'
	}
	return numero_es(valor, 2)
}

/**
 * Convierte un valor de la API (o de un input) en número, tratando vacío como cero.
 *
 * @param {*} valor
 * @returns {Number}
 */
export function a_numero(valor) {
	let numero = Number(valor)
	return isNaN(numero) ? 0 : numero
}

/**
 * Pasa un importe a centavos enteros, para comparar sumas sin errores de coma flotante.
 *
 * @param {*} valor
 * @returns {Number}
 */
export function a_centavos(valor) {
	return Math.round(a_numero(valor) * 100)
}

/**
 * Pasa una fecha 'YYYY-MM-DD' (o datetime ISO) a 'DD/MM/YYYY'. Vacío si no hay fecha.
 *
 * @param {String|null} fecha
 * @returns {String}
 */
export function fecha_corta(fecha) {
	if (!fecha) {
		return ''
	}
	let momento = moment(String(fecha).substring(0, 10), FORMATO_FECHA)
	return momento.isValid() ? momento.format('DD/MM/YYYY') : ''
}

/**
 * Nombre en castellano de un tipo de cuenta.
 *
 * @param {String} tipo Valor de `type` de la cuenta.
 * @returns {String}
 */
export function etiqueta_de_tipo(tipo) {
	let nombre = tipo
	TIPOS_DE_CUENTA.forEach(function(item) {
		if (item.value == tipo) {
			nombre = item.text
		}
	})
	return nombre || ''
}

/**
 * Nombre en castellano de un rol de operación; si la API manda uno que acá no se conoce, se muestra tal cual.
 *
 * @param {String} rol Valor de `role`.
 * @returns {String}
 */
export function etiqueta_de_rol(rol) {
	return NOMBRES_DE_ROLES[rol] || rol || ''
}

/**
 * Nombre en castellano del documento que originó un asiento o un pendiente, con su número interno.
 *
 * @param {String} tipo `source_type` (nombre de la tabla de origen).
 * @param {Number} id `source_id`.
 * @returns {String} Por ejemplo 'Venta #123'; vacío si no hay origen.
 */
export function etiqueta_de_origen(tipo, id) {
	if (!tipo) {
		return ''
	}
	let nombre = NOMBRES_DE_ORIGENES[tipo] || tipo
	return id ? nombre + ' #' + id : nombre
}

/**
 * Mensaje de un error de la API para mostrarle al usuario: el `message` textual del 422 si viene, o el texto de respaldo.
 *
 * @param {Object} err Error de axios.
 * @param {String} por_defecto Texto si la respuesta no trae mensaje.
 * @returns {String}
 */
export function mensaje_de_error(err, por_defecto) {
	let mensaje = err && err.response && err.response.data && err.response.data.message
	return mensaje ? mensaje : por_defecto
}

/**
 * Códigos de cuenta ordenados "como números": 1.1.2 va antes que 1.1.10.
 *
 * @param {String} a
 * @param {String} b
 * @returns {Number}
 */
export function comparar_codigos(a, b) {
	let partes_a = String(a || '').split('.')
	let partes_b = String(b || '').split('.')
	let largo = Math.max(partes_a.length, partes_b.length)
	for (let i = 0; i < largo; i++) {
		if (partes_a[i] === undefined) {
			return -1
		}
		if (partes_b[i] === undefined) {
			return 1
		}
		let numero_a = Number(partes_a[i])
		let numero_b = Number(partes_b[i])
		if (!isNaN(numero_a) && !isNaN(numero_b) && numero_a != numero_b) {
			return numero_a < numero_b ? -1 : 1
		}
		if (isNaN(numero_a) || isNaN(numero_b)) {
			if (partes_a[i] != partes_b[i]) {
				return partes_a[i] < partes_b[i] ? -1 : 1
			}
		}
	}
	return 0
}

/**
 * Arma la línea de un asiento tal como la dibujan el diario y el modal, leyendo el código y el nombre
 * de la cuenta aunque la API los mande planos o dentro de `account`.
 *
 * @param {Object} linea Línea tal como la devuelve la API.
 * @returns {Object} { accounting_account_id, code, name, debit, credit, detail, cost_center_id }
 */
export function normalizar_linea(linea) {
	let cuenta = linea.account || linea.accounting_account || {}
	return {
		accounting_account_id: linea.accounting_account_id,
		code: linea.code || linea.account_code || cuenta.code || '',
		name: linea.name || linea.account_name || cuenta.name || '',
		debit: a_numero(linea.debit),
		credit: a_numero(linea.credit),
		detail: linea.detail || '',
		/* Centro de costo del renglón (misión centros-de-costo); null si no tiene o no hay extensión. */
		cost_center_id: linea.cost_center_id ? Number(linea.cost_center_id) : null,
	}
}

/**
 * Arma el asiento tal como lo dibujan el diario y el modal, con sus líneas y totales ya calculados.
 *
 * @param {Object} asiento Asiento tal como lo devuelve la API.
 * @returns {Object}
 */
export function normalizar_asiento(asiento) {
	let lineas = []
	let total_debe = 0
	let total_haber = 0
	;(asiento.lines || []).forEach(function(linea) {
		let normalizada = normalizar_linea(linea)
		total_debe += normalizada.debit
		total_haber += normalizada.credit
		lineas.push(normalizada)
	})
	return {
		id: asiento.id,
		num: asiento.num,
		date: asiento.date,
		description: asiento.description || '',
		status: asiento.status || 'active',
		version: asiento.version || 1,
		is_manual: Number(asiento.is_manual) == 1,
		/* Contraasiento: la API manda `is_reversal`; si faltara, se deduce del estado. */
		is_reversal: asiento.is_reversal === undefined ? asiento.status == 'reversal' : !!asiento.is_reversal,
		/* Id del asiento que este contraasiento anula (null en los demás). */
		reversed_entry_id: asiento.reversed_entry_id || asiento.reverses_entry_id || null,
		source_type: asiento.source_type || null,
		source_id: asiento.source_id || null,
		lines: lineas,
		total_debe: total_debe,
		total_haber: total_haber,
	}
}

/* ------------------------------------------------------------------------------------------------
 * Libros de IVA, estados contables y ejercicios (misión contabilidad-libros-cierre, b2).
 * Funciones puras: las usan los componentes y las prueba tests/contabilidad-libros.test.cjs.
 * ---------------------------------------------------------------------------------------------- */

/* Tasa (en %) de cada código de alícuota de ARCA (tabla de alícuotas del Libro IVA Digital). */
const TASAS_DE_ALICUOTA = { '0003': 0, '0004': 10.5, '0005': 21, '0006': 27, '0008': 5, '0009': 2.5 }

/* Nombre de cada mes, para los títulos del libro y de la posición. */
const NOMBRES_DE_MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

/* Nombre en castellano de cada movimiento del historial de ejercicios (`action` de accounting_period_logs). */
const NOMBRES_DE_ACCIONES = {
	lock: 'Cierre de período',
	unlock: 'Reapertura de período',
	close: 'Cierre de ejercicio',
	reopen: 'Reapertura de ejercicio',
}

/**
 * Nombre del archivo TXT del Libro IVA Digital, el mismo que arma la API en su descarga.
 *
 * @param {String} libro 'ventas' | 'compras'
 * @param {String} archivo 'comprobantes' | 'alicuotas'
 * @param {String} mes 'AAAA-MM'
 * @returns {String} Por ejemplo 'LIBRO_IVA_DIGITAL_VENTAS_CBTE_203006.txt'.
 */
export function nombre_de_archivo_txt(libro, archivo, mes) {
	let tipo = archivo == 'alicuotas' ? 'ALICUOTAS' : 'CBTE'
	return 'LIBRO_IVA_DIGITAL_' + String(libro).toUpperCase() + '_' + tipo + '_' + String(mes).replace('-', '') + '.txt'
}

/**
 * Alícuota de ARCA en lenguaje claro.
 *
 * @param {String} codigo Código de 4 dígitos ('0005').
 * @returns {String} '21%', '10,5%'...; 'Alícuota 0007' si el código no se conoce.
 */
export function etiqueta_de_alicuota(codigo) {
	if (TASAS_DE_ALICUOTA[codigo] === undefined) {
		return 'Alícuota ' + codigo
	}
	return String(TASAS_DE_ALICUOTA[codigo]).replace('.', ',') + '%'
}

/**
 * Códigos de alícuota que aparecen en los totales del libro, ordenados por tasa (no por código: el 0008,
 * 5%, va antes que el 0004, 10,5%). Son las columnas de la tabla del libro.
 *
 * @param {Object} totales `totals` de la respuesta del libro.
 * @returns {Array} ['0008', '0004', '0005'...]
 */
export function codigos_de_alicuotas(totales) {
	let codigos = []
	let lista = totales && totales.alicuotas ? totales.alicuotas : []
	lista.forEach(function(alicuota) {
		if (codigos.indexOf(alicuota.codigo) == -1) {
			codigos.push(alicuota.codigo)
		}
	})
	codigos.sort(function(a, b) {
		let tasa_a = TASAS_DE_ALICUOTA[a] === undefined ? 1000 : TASAS_DE_ALICUOTA[a]
		let tasa_b = TASAS_DE_ALICUOTA[b] === undefined ? 1000 : TASAS_DE_ALICUOTA[b]
		return tasa_a == tasa_b ? (a < b ? -1 : 1) : tasa_a - tasa_b
	})
	return codigos
}

/**
 * Copia cada renglón del libro agregándole una columna de neto y otra de IVA por alícuota
 * (`neto_0005`, `iva_0005`), con cero donde el comprobante no tiene esa alícuota. Así la tabla
 * dibuja columnas fijas aunque cada comprobante traiga alícuotas distintas.
 *
 * @param {Array} renglones `models` de la respuesta del libro.
 * @param {Array} codigos Alícuotas que son columnas.
 * @returns {Array} Renglones nuevos; los originales no se tocan.
 */
export function aplanar_renglones(renglones, codigos) {
	let planos = []
	renglones.forEach(function(renglon) {
		let plano = Object.assign({}, renglon)
		codigos.forEach(function(codigo) {
			plano['neto_' + codigo] = 0
			plano['iva_' + codigo] = 0
		})
		;(renglon.alicuotas || []).forEach(function(alicuota) {
			plano['neto_' + alicuota.codigo] = a_numero(alicuota.neto)
			plano['iva_' + alicuota.codigo] = a_numero(alicuota.iva)
		})
		planos.push(plano)
	})
	return planos
}

/* Nombre de los tipos de comprobante de ARCA que aparecen en los libros. */
const NOMBRES_DE_TIPOS_DE_COMPROBANTE = {
	1: 'Factura A', 2: 'Nota de débito A', 3: 'Nota de crédito A',
	6: 'Factura B', 7: 'Nota de débito B', 8: 'Nota de crédito B',
	11: 'Factura C', 12: 'Nota de débito C', 13: 'Nota de crédito C',
	19: 'Factura de exportación', 20: 'Nota de débito de exportación', 21: 'Nota de crédito de exportación',
	51: 'Factura M', 52: 'Nota de débito M', 53: 'Nota de crédito M',
}

/* Tipo de comprobante de ARCA de cada letra de factura de compra. */
const TIPOS_DE_COMPROBANTE_POR_LETRA = { A: 1, B: 6, C: 11, M: 51 }

/**
 * Nombre de un tipo de comprobante de ARCA.
 *
 * @param {Number} tipo Código ARCA (1, 6, 3...).
 * @returns {String} 'Factura A'; vacío si no hay tipo; 'Comprobante 777' si no se conoce.
 */
export function etiqueta_de_tipo_de_comprobante(tipo) {
	if (tipo === null || tipo === undefined || tipo === '') {
		return ''
	}
	return NOMBRES_DE_TIPOS_DE_COMPROBANTE[Number(tipo)] || 'Comprobante ' + tipo
}

/**
 * Tipo de comprobante de ARCA que corresponde a una letra de factura.
 *
 * @param {String} letra 'A' | 'B' | 'C' | 'M'
 * @returns {Number|null} null si la letra no existe.
 */
export function tipo_de_comprobante_de_letra(letra) {
	return TIPOS_DE_COMPROBANTE_POR_LETRA[letra] || null
}

/**
 * Número de comprobante como se escribe en papel: punto de venta de 4 dígitos y número de 8.
 *
 * @param {Number} punto_venta
 * @param {Number} numero
 * @returns {String} '0001-00000001'; vacío si faltan los dos datos.
 */
export function numero_de_comprobante(punto_venta, numero) {
	if (!punto_venta && !numero) {
		return ''
	}
	return String(punto_venta || 0).padStart(4, '0') + '-' + String(numero || 0).padStart(8, '0')
}

/**
 * Aviso de descuadre entre el libro de IVA y el mayor.
 *
 * @param {Number} iva_mayor IVA según el mayor contable.
 * @param {Number} iva_libro IVA según el libro (comprobantes).
 * @param {Number} diferencia Diferencia entre ambos (se muestra siempre en positivo).
 * @returns {String}
 */
export function texto_de_descuadre(iva_mayor, iva_libro, diferencia) {
	return 'El IVA del mayor ($ ' + formato_importe(iva_mayor) + ') no coincide con el libro ($ ' + formato_importe(iva_libro) + '): diferencia $ ' + formato_importe(Math.abs(a_numero(diferencia)))
}

/**
 * Explica en una oración cada causa del descuadre que manda la API.
 *
 * @param {Object} item { motivo, importe?, source_type?, source_id?, comprobante?, libro?, mayor? }
 * @returns {String}
 */
export function texto_de_detalle(item) {
	let origen = item.comprobante ? String(item.comprobante) : etiqueta_de_origen(item.source_type, item.source_id) || 'Un comprobante'
	if (item.motivo == 'asientos_manuales') {
		return 'Asientos manuales a la cuenta de IVA por $ ' + formato_importe(item.importe) + '.'
	}
	if (item.motivo == 'sin_asiento') {
		return origen + ' está en el libro pero no tiene asiento: puede ser anterior a la activación (libro $ ' + formato_importe(item.libro) + ').'
	}
	if (item.motivo == 'importe_distinto') {
		return origen + ': el libro dice $ ' + formato_importe(item.libro) + ' y el mayor $ ' + formato_importe(item.mayor) + '.'
	}
	if (item.motivo == 'excluido') {
		return origen + ' está excluido del libro.'
	}
	if (item.motivo == 'ajuste_periodo_cerrado') {
		return origen + ': ajuste de un período ya cerrado (libro $ ' + formato_importe(item.libro) + ', mayor $ ' + formato_importe(item.mayor) + ').'
	}
	if (item.motivo == 'asiento_sin_comprobante') {
		return origen + ' tiene asiento en el mayor pero no figura en el libro (mayor $ ' + formato_importe(item.mayor) + ').'
	}
	if (item.motivo == 'percepciones_distintas') {
		let nombre = item.campo == 'percepcion_iibb' ? 'Ingresos Brutos' : (item.campo == 'percepcion_iva' ? 'IVA' : String(item.campo || ''))
		return 'Percepciones de ' + nombre + ': el libro dice $ ' + formato_importe(item.libro) + ' y el mayor $ ' + formato_importe(item.mayor) + '.'
	}
	return item.motivo || ''
}

/**
 * Variación porcentual de un período contra el anterior, con un decimal.
 *
 * @param {Number} actual
 * @param {Number} anterior
 * @returns {Number|null} null si el período anterior es cero (no hay base para comparar).
 */
export function variacion_porcentual(actual, anterior) {
	let base = a_numero(anterior)
	if (base == 0) {
		return null
	}
	return Math.round(((a_numero(actual) - base) / Math.abs(base)) * 1000) / 10
}

/**
 * Nombre de un mes 'AAAA-MM'.
 *
 * @param {String} mes
 * @returns {String} 'Junio 2030'; vacío si no es un mes válido.
 */
export function nombre_de_mes(mes) {
	let partes = /^(\d{4})-(\d{2})$/.exec(String(mes || ''))
	if (!partes || Number(partes[2]) < 1 || Number(partes[2]) > 12) {
		return ''
	}
	return NOMBRES_DE_MESES[Number(partes[2]) - 1] + ' ' + partes[1]
}

/**
 * Nombre legible del tipo de renglón de la revaluación en moneda extranjera.
 *
 * @param {String} tipo 'cuenta_corriente_cliente' | 'cuenta_corriente_proveedor' | 'caja'
 * @returns {String}
 */
export function etiqueta_de_tipo_de_revaluacion(tipo) {
	let nombres = {
		cuenta_corriente_cliente: 'Cuenta corriente de cliente',
		cuenta_corriente_proveedor: 'Cuenta corriente de proveedor',
		caja: 'Caja',
	}
	return nombres[tipo] || tipo || ''
}

/**
 * Nombre de un movimiento del historial de ejercicios.
 *
 * @param {String} accion 'lock' | 'unlock' | 'close' | 'reopen'
 * @returns {String}
 */
export function etiqueta_de_accion_del_registro(accion) {
	return NOMBRES_DE_ACCIONES[accion] || accion || ''
}

/**
 * Índice { código: nodo } de todo un árbol de cuentas (sirve para buscar el mismo código en el comparativo).
 *
 * @param {Array} nodos Árbol { code, balance, children }.
 * @param {Object} indice Acumulador (uso interno).
 * @returns {Object}
 */
function indexar_arbol(nodos, indice) {
	;(nodos || []).forEach(function(nodo) {
		indice[nodo.code || 'virtual-' + nodo.name] = nodo
		indexar_arbol(nodo.children, indice)
	})
	return indice
}

/**
 * Aplana un árbol de cuentas de un estado contable en las filas que se dibujan, con su nivel de sangría
 * y, si hay comparativo, el saldo del otro período y la diferencia. Las cuentas plegadas no listan sus hijas.
 *
 * @param {Array} nodos Árbol del período actual: [{ code, name, balance, children }].
 * @param {Array|null} comparados Árbol del período comparado, o null si no se pidió comparativo.
 * @param {Object} plegados { codigo: true } de las cuentas que el usuario plegó.
 * @returns {Array} [{ clave, code, name, balance, nivel, tiene_hijos, plegada, comparado, diferencia }]
 */
export function filas_de_arbol(nodos, comparados, plegados) {
	let indice = comparados ? indexar_arbol(comparados, {}) : null
	let filas = []
	function recorrer(lista, nivel) {
		;(lista || []).forEach(function(nodo) {
			let tiene_hijos = !!(nodo.children && nodo.children.length)
			let plegada = tiene_hijos && !!plegados[nodo.code]
			/* El nodo virtual (resultado sin cerrar) no tiene código: su clave sale del nombre. */
			let clave_de_nodo = nodo.code ? String(nodo.code) : 'virtual-' + nodo.name
			let balance = a_numero(nodo.balance)
			let comparado = null
			let diferencia = null
			if (indice) {
				comparado = indice[clave_de_nodo] ? a_numero(indice[clave_de_nodo].balance) : 0
				diferencia = Math.round((balance - comparado) * 100) / 100
			}
			filas.push({
				clave: clave_de_nodo,
				virtual: !!nodo.virtual,
				code: nodo.code,
				name: nodo.name,
				balance: balance,
				nivel: nivel,
				tiene_hijos: tiene_hijos,
				plegada: plegada,
				comparado: comparado,
				diferencia: diferencia,
			})
			if (tiene_hijos && !plegada) {
				recorrer(nodo.children, nivel + 1)
			}
		})
	}
	recorrer(nodos, 0)
	return filas
}

/**
 * Convierte el cuerpo (texto) de un error de la descarga del TXT en { message, incompletos }. La descarga se
 * pide como archivo, así que el JSON del 422 llega como texto dentro de un blob.
 *
 * @param {String} texto Cuerpo de la respuesta.
 * @returns {Object} { message: String, incompletos: Array }; vacíos si el texto no es JSON.
 */
export function leer_error_de_descarga(texto) {
	try {
		let cuerpo = JSON.parse(texto)
		return { message: cuerpo.message || '', incompletos: cuerpo.incompletos || [] }
	} catch (e) {
		return { message: '', incompletos: [] }
	}
}

/**
 * Lee como texto el cuerpo de una respuesta pedida con `responseType: 'blob'` (un error de la API llega así).
 *
 * @param {*} datos Blob, texto u objeto.
 * @returns {Promise<String>}
 */
function leer_texto_de_blob(datos) {
	if (datos && typeof datos.text == 'function') {
		return datos.text()
	}
	if (typeof datos == 'string') {
		return Promise.resolve(datos)
	}
	return Promise.resolve('')
}

/**
 * Pide un dato a la API con el indicador global de carga. Si falla deja el error en la consola y devuelve null
 * (los errores de lectura los avisa el interceptor global).
 *
 * @param {Function} commit `commit` de Vuex.
 * @param {String} mensaje Texto de la carga global.
 * @param {String} ruta Ruta relativa a `api/contabilidad/`.
 * @param {Object} parametros Query string (axios omite las claves undefined).
 * @returns {Promise} Cuerpo de la respuesta, o null si falló.
 */
function leer_con_carga(commit, mensaje, ruta, parametros) {
	commit('auth/setMessage', mensaje, { root: true })
	commit('auth/setLoading', true, { root: true })
	return axios.get(BASE_API + ruta, { params: parametros })
	.then(function(res) {
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		return res.data
	})
	.catch(function(err) {
		console.log(err)
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		return null
	})
}

/**
 * Escribe en la API con el indicador global de carga. El error (422 con su texto) se le deja al que llama
 * para mostrarlo dentro de su modal, sin el aviso global.
 *
 * @param {Function} commit `commit` de Vuex.
 * @param {String} mensaje Texto de la carga global.
 * @param {String} metodo 'post' | 'put'
 * @param {String} ruta Ruta relativa a `api/contabilidad/`.
 * @param {Object} cuerpo Cuerpo del pedido.
 * @returns {Promise} Cuerpo de la respuesta.
 */
function escribir_con_carga(commit, mensaje, metodo, ruta, cuerpo) {
	commit('auth/setMessage', mensaje, { root: true })
	commit('auth/setLoading', true, { root: true })
	return axios[metodo](BASE_API + ruta, cuerpo, { skip_global_error_event: true, skip_global_validation_toast: true })
	.then(function(res) {
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		return res.data
	})
	.catch(function(err) {
		commit('auth/setLoading', false, { root: true })
		commit('auth/setMessage', '', { root: true })
		throw err
	})
}

/**
 * Parámetros de rango de fechas de los reportes.
 *
 * @param {Object} state Estado del módulo.
 * @returns {Object} { desde, hasta }
 */
function parametros_de_rango(state) {
	let parametros = {}
	if (state.desde) {
		parametros.desde = state.desde
	}
	if (state.hasta) {
		parametros.hasta = state.hasta
	}
	return parametros
}

export default {
	namespaced: true,
	state: {
		/* Rango de fechas compartido por diario, mayor y sumas y saldos (por defecto, el mes en curso). */
		desde: moment().startOf('month').format(FORMATO_FECHA),
		hasta: moment().format(FORMATO_FECHA),

		/* Plan de cuentas completo (padres e imputables), ordenado por código. */
		cuentas: [],
		cuentas_cargadas: false,

		/* Filas de "A qué cuenta va cada operación". */
		roles: [],

		/* Libro diario: asientos de la página actual y datos de paginación. */
		diario: [],
		diario_paginacion: { page: 1, per_page: 50, total: 0, last_page: 1 },

		/* Mayor de la cuenta elegida: saldo anterior y movimientos con saldo corrido. */
		mayor_cuenta_id: null,
		/* Filtro de centro de costo del mayor (misión centros-de-costo): null = todos, 0 = sin centro, id = ese centro. */
		mayor_centro_id: null,
		mayor_saldo_anterior: 0,
		mayor_saldo_final: 0,
		mayor: [],
		mayor_paginacion: { page: 1, per_page: 200, total: 0, last_page: 1 },

		/* Sumas y saldos: filas del árbol, totales y bandera "balancea". */
		sumas: [],
		sumas_totales: { debit: 0, credit: 0 },
		sumas_balancea: true,

		/* Documentos que todavía no se pudieron asentar. */
		pendientes: [],

		/* Configuración: fecha hasta la que el período está cerrado (null: nada cerrado). */
		cierre_hasta: null,
	},
	getters: {
		/* Cuentas donde se puede asentar (no son agrupadoras) y están activas, para los selectores. */
		cuentas_imputables(state) {
			return state.cuentas.filter(function(cuenta) {
				return Number(cuenta.is_postable) == 1 && Number(cuenta.is_active) == 1
			})
		},
		/* Cuentas agrupadoras, que pueden ser "cuenta padre" de otra. */
		cuentas_agrupadoras(state) {
			return state.cuentas.filter(function(cuenta) {
				return Number(cuenta.is_postable) == 0
			})
		},
		/* Hay documentos pendientes de asentar. */
		hay_pendientes(state) {
			return state.pendientes.length > 0
		},
	},
	mutations: {
		set_rango(state, rango) {
			state.desde = rango.desde
			state.hasta = rango.hasta
		},
		set_cuentas(state, cuentas) {
			state.cuentas = cuentas
			state.cuentas_cargadas = true
		},
		set_roles(state, roles) {
			state.roles = roles
		},
		set_diario(state, payload) {
			state.diario = payload.asientos
			state.diario_paginacion = payload.paginacion
		},
		set_mayor_cuenta_id(state, cuenta_id) {
			state.mayor_cuenta_id = cuenta_id
		},
		set_mayor_centro_id(state, centro_id) {
			state.mayor_centro_id = centro_id
		},
		set_mayor(state, payload) {
			state.mayor_saldo_anterior = payload.saldo_anterior
			state.mayor_saldo_final = payload.saldo_final
			state.mayor_paginacion = payload.paginacion
			state.mayor = payload.movimientos
		},
		set_sumas(state, payload) {
			state.sumas = payload.filas
			state.sumas_totales = payload.totales
			state.sumas_balancea = payload.balancea
		},
		set_pendientes(state, pendientes) {
			state.pendientes = pendientes
		},
		set_cierre_hasta(state, fecha) {
			state.cierre_hasta = fecha
		},
	},
	actions: {
		/**
		 * Pide una sola vez al abrir la pantalla el plan, los pendientes y la configuración.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_inicial({ dispatch }) {
			return Promise.all([
				dispatch('cargar_cuentas'),
				dispatch('cargar_pendientes'),
				dispatch('cargar_configuracion'),
			])
		},

		/**
		 * Pide el plan de cuentas completo.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_cuentas({ commit }) {
			commit('auth/setMessage', 'Cargando el plan de cuentas', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.get(BASE_API + 'cuentas')
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				let cuentas = (res.data.models || []).slice()
				cuentas.sort(function(a, b) {
					return comparar_codigos(a.code, b.code)
				})
				commit('set_cuentas', cuentas)
				return cuentas
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return null
			})
		},

		/**
		 * Pide las filas de "A qué cuenta va cada operación".
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_roles({ commit }) {
			commit('auth/setMessage', 'Cargando las operaciones contables', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.get(BASE_API + 'roles')
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				commit('set_roles', res.data.models || [])
				return res.data.models
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return null
			})
		},

		/**
		 * Pide una página del libro diario con el rango vigente.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} pagina Página pedida (por defecto la primera).
		 * @returns {Promise}
		 */
		cargar_diario({ state, commit, dispatch }, pagina) {
			commit('auth/setMessage', 'Cargando el libro diario', { root: true })
			commit('auth/setLoading', true, { root: true })
			let parametros = Object.assign(parametros_de_rango(state), { page: pagina || 1 })
			return axios.get(BASE_API + 'diario', { params: parametros })
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				let asientos = []
				;(res.data.models || []).forEach(function(asiento) {
					asientos.push(normalizar_asiento(asiento))
				})
				commit('set_diario', {
					asientos: asientos,
					paginacion: {
						page: Number(res.data.current_page) || 1,
						per_page: Number(res.data.per_page) || 50,
						total: Number(res.data.total) || 0,
						last_page: Number(res.data.last_page) || 1,
					},
				})
				/* Pedir el diario también asienta lo pendiente: se refresca la bandeja por si cambió. */
				dispatch('cargar_pendientes')
				return asientos
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return null
			})
		},

		/**
		 * Pide el mayor de la cuenta elegida con el rango vigente. Sin cuenta elegida no pide nada.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} pagina Página pedida (la API trae 200 movimientos por página); por defecto la primera.
		 * @returns {Promise}
		 */
		cargar_mayor({ state, commit }, pagina) {
			if (!state.mayor_cuenta_id) {
				commit('set_mayor', { saldo_anterior: 0, saldo_final: 0, movimientos: [], paginacion: { page: 1, per_page: 200, total: 0, last_page: 1 } })
				return Promise.resolve([])
			}
			commit('auth/setMessage', 'Cargando el mayor de la cuenta', { root: true })
			commit('auth/setLoading', true, { root: true })
			let parametros = Object.assign(parametros_de_rango(state), { cuenta_id: state.mayor_cuenta_id, page: pagina || 1 })
			// Filtro por centro de costo: sólo viaja si el usuario eligió uno (0 = renglones sin centro).
			if (state.mayor_centro_id !== null && state.mayor_centro_id !== undefined) {
				parametros.cost_center_id = state.mayor_centro_id
			}
			return axios.get(BASE_API + 'mayor', { params: parametros })
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				commit('set_mayor', {
					saldo_anterior: a_numero(res.data.opening_balance),
					saldo_final: a_numero(res.data.closing_balance),
					movimientos: res.data.models || [],
					paginacion: {
						page: Number(res.data.current_page) || 1,
						per_page: Number(res.data.per_page) || 200,
						total: Number(res.data.total) || 0,
						last_page: Number(res.data.last_page) || 1,
					},
				})
				return res.data.models
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return null
			})
		},

		/**
		 * Pide sumas y saldos con el rango vigente.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_sumas({ state, commit }) {
			commit('auth/setMessage', 'Calculando sumas y saldos', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.get(BASE_API + 'sumas-y-saldos', { params: parametros_de_rango(state) })
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				let totales = res.data.totals || {}
				commit('set_sumas', {
					filas: res.data.models || [],
					totales: { debit: a_numero(totales.debit), credit: a_numero(totales.credit) },
					balancea: res.data.balancea === undefined ? true : !!res.data.balancea,
				})
				return res.data.models
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return null
			})
		},

		/**
		 * Pide los documentos que no se pudieron asentar (sin pantalla de carga: es un aviso de fondo).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_pendientes({ commit }) {
			return axios.get(BASE_API + 'pendientes', { skip_global_error_event: true })
			.then(function(res) {
				commit('set_pendientes', res.data.models || [])
				return res.data.models
			})
			.catch(function(err) {
				console.log(err)
				return null
			})
		},

		/**
		 * Le pide al servidor que reintente asentar los pendientes y vuelve a leer la bandeja.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise} Resuelve con la cantidad de pendientes que quedaron.
		 */
		procesar_pendientes({ commit, dispatch }) {
			commit('auth/setMessage', 'Asentando los documentos pendientes', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.post(BASE_API + 'procesar')
			.then(function() {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return dispatch('cargar_pendientes')
			})
			.then(function(pendientes) {
				return pendientes ? pendientes.length : 0
			})
			.catch(function(err) {
				console.log(err)
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return null
			})
		},

		/**
		 * Pide la configuración (hoy, la fecha de cierre del período).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise}
		 */
		cargar_configuracion({ commit }) {
			return axios.get(BASE_API + 'configuracion')
			.then(function(res) {
				let fecha = res.data.model && res.data.model.locked_until ? String(res.data.model.locked_until).substring(0, 10) : null
				commit('set_cierre_hasta', fecha)
				return fecha
			})
			.catch(function(err) {
				console.log(err)
				return null
			})
		},

		/**
		 * Cierra el período hasta una fecha (o lo reabre con null). El error se le deja al que llama
		 * para que muestre el texto de la API (por ejemplo, el 403 a un empleado que quiere reabrir).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {String|null} fecha 'YYYY-MM-DD' o null para reabrir todo.
		 * @returns {Promise}
		 */
		guardar_cierre({ commit }, fecha) {
			commit('auth/setMessage', 'Guardando el cierre de período', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.put(BASE_API + 'configuracion', { locked_until: fecha }, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				let guardada = res.data.model && res.data.model.locked_until ? String(res.data.model.locked_until).substring(0, 10) : null
				commit('set_cierre_hasta', guardada)
				return guardada
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				throw err
			})
		},

		/**
		 * Alta o edición de un asiento manual. El error (422 con el texto de la API) se le deja al que llama.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload { id (opcional), date, description, lines: [{ accounting_account_id, debit, credit }] }
		 * @returns {Promise}
		 */
		guardar_asiento({ commit }, payload) {
			commit('auth/setMessage', 'Guardando el asiento', { root: true })
			commit('auth/setLoading', true, { root: true })
			let cuerpo = { date: payload.date, description: payload.description, lines: payload.lines }
			let opciones = { skip_global_error_event: true, skip_global_validation_toast: true }
			let pedido = payload.id
				? axios.put(BASE_API + 'asientos/' + payload.id, cuerpo, opciones)
				: axios.post(BASE_API + 'asientos', cuerpo, opciones)
			return pedido
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return res.data.model
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				throw err
			})
		},

		/**
		 * Borra un asiento manual. El error se le deja al que llama.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} asiento_id
		 * @returns {Promise}
		 */
		borrar_asiento({ commit }, asiento_id) {
			commit('auth/setMessage', 'Borrando el asiento', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.delete(BASE_API + 'asientos/' + asiento_id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return true
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				throw err
			})
		},

		/**
		 * Alta o edición de una cuenta del plan. Al terminar recarga el plan. El error se le deja al que llama.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} cuenta { id (opcional), code, name, type, parent_id, is_postable, is_active }
		 * @returns {Promise}
		 */
		guardar_cuenta({ commit, dispatch }, cuenta) {
			commit('auth/setMessage', 'Guardando la cuenta', { root: true })
			commit('auth/setLoading', true, { root: true })
			let cuerpo = {
				code: cuenta.code,
				name: cuenta.name,
				type: cuenta.type,
				parent_id: cuenta.parent_id || null,
				is_postable: cuenta.is_postable ? 1 : 0,
				is_active: cuenta.is_active ? 1 : 0,
			}
			let opciones = { skip_global_error_event: true, skip_global_validation_toast: true }
			let pedido = cuenta.id
				? axios.put(BASE_API + 'cuentas/' + cuenta.id, Object.assign({ id: cuenta.id }, cuerpo), opciones)
				: axios.post(BASE_API + 'cuentas', cuerpo, opciones)
			return pedido
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return dispatch('cargar_cuentas').then(function() {
					return res.data.model
				})
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				throw err
			})
		},

		/**
		 * Borra una cuenta sin movimientos. Al terminar recarga el plan. El error se le deja al que llama.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} cuenta_id
		 * @returns {Promise}
		 */
		borrar_cuenta({ commit, dispatch }, cuenta_id) {
			commit('auth/setMessage', 'Borrando la cuenta', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.delete(BASE_API + 'cuentas/' + cuenta_id, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return dispatch('cargar_cuentas')
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				throw err
			})
		},

		/**
		 * Cambia a qué cuenta va una operación. Sólo afecta a los asientos nuevos. Al terminar recarga los roles.
		 * El error se le deja al que llama.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} payload { id, accounting_account_id }
		 * @returns {Promise}
		 */
		guardar_rol({ commit, dispatch }, payload) {
			commit('auth/setMessage', 'Guardando la cuenta de la operación', { root: true })
			commit('auth/setLoading', true, { root: true })
			return axios.put(BASE_API + 'roles/' + payload.id, { accounting_account_id: payload.accounting_account_id }, { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function() {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return dispatch('cargar_roles')
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				throw err
			})
		},

		/* ---- Libros de IVA, estados contables y ejercicios (misión contabilidad-libros-cierre, b2) ---- */

		/**
		 * Pide el libro de IVA de un mes.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} pedido { libro: 'ventas' | 'compras', mes: 'AAAA-MM' }
		 * @returns {Promise} Cuerpo del libro, o null si falló.
		 */
		cargar_libro_de_iva({ commit }, pedido) {
			return leer_con_carga(commit, 'Armando el libro de IVA', 'libro-iva/' + pedido.libro, { mes: pedido.mes })
		},

		/**
		 * Pide la posición de IVA mensual (con el arrastre de los meses anteriores) hasta un mes.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {String} mes 'AAAA-MM'
		 * @returns {Promise} Cuerpo con los meses, o null si falló.
		 */
		cargar_posicion_de_iva({ commit }, mes) {
			return leer_con_carga(commit, 'Calculando la posición de IVA', 'posicion-iva', { mes: mes })
		},

		/**
		 * Guarda los datos fiscales de un comprobante de compra o gasto (o lo excluye del libro).
		 * El error se le deja al modal.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} cuerpo { source_type, source_id, cbte_tipo, punto_venta, cbte_numero, doc_tipo, doc_numero, denominacion, net_amount?, vat_rate_code?, excluded }
		 * @returns {Promise} Cuerpo de la respuesta ({ model }).
		 */
		guardar_documento_de_compra({ commit }, cuerpo) {
			return escribir_con_carga(commit, 'Guardando los datos del comprobante', 'put', 'libro-iva/compras/documento', cuerpo)
		},

		/**
		 * Baja uno de los TXT del Libro IVA Digital. Se pide como archivo; si la API contesta 422 (comprobantes
		 * incompletos) el error trae `detalle` = { message, incompletos } ya leído.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} pedido { libro, archivo: 'comprobantes' | 'alicuotas', mes }
		 * @returns {Promise} { datos: contenido, nombre: nombre del archivo }
		 */
		descargar_txt_de_iva({ commit }, pedido) {
			commit('auth/setMessage', 'Preparando el archivo para ARCA', { root: true })
			commit('auth/setLoading', true, { root: true })
			let opciones = {
				params: { mes: pedido.mes, archivo: pedido.archivo },
				responseType: 'blob',
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			}
			return axios.get(BASE_API + 'libro-iva/' + pedido.libro + '/txt', opciones)
			.then(function(res) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				return { datos: res.data, nombre: nombre_de_archivo_txt(pedido.libro, pedido.archivo, pedido.mes) }
			})
			.catch(function(err) {
				commit('auth/setLoading', false, { root: true })
				commit('auth/setMessage', '', { root: true })
				let datos = err && err.response ? err.response.data : null
				return leer_texto_de_blob(datos).then(function(texto) {
					err.detalle = leer_error_de_descarga(texto)
					throw err
				})
			})
		},

		/**
		 * Pide el estado de resultados de un rango (con el mismo rango del año anterior si se pide comparativo).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} pedido { desde, hasta, comparar: Boolean, centro: null|0|id (filtro de centro de costo),
		 *                          unidad: null|0|id (filtro de unidad de negocio, cuentas por unidad) }
		 * @returns {Promise} Cuerpo del estado, o null si falló.
		 */
		cargar_estado_de_resultados({ commit }, pedido) {
			let parametros = { desde: pedido.desde, hasta: pedido.hasta, comparar: pedido.comparar ? 1 : undefined }
			// Filtro por centro de costo: sólo viaja si el usuario eligió uno (0 = renglones sin centro).
			if (pedido.centro !== null && pedido.centro !== undefined) {
				parametros.cost_center_id = pedido.centro
			}
			// Filtro por unidad de negocio: sólo viaja si se eligió una (0 = asientos sin unidad).
			if (pedido.unidad !== null && pedido.unidad !== undefined) {
				parametros.business_unit_id = pedido.unidad
			}
			return leer_con_carga(commit, 'Armando el estado de resultados', 'estado-de-resultados', parametros)
		},

		/**
		 * Pide el balance a una fecha (con la misma fecha del año anterior si se pide comparativo).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} pedido { fecha, comparar: Boolean }
		 * @returns {Promise} Cuerpo del balance, o null si falló.
		 */
		cargar_balance({ commit }, pedido) {
			return leer_con_carga(commit, 'Armando el balance', 'balance', { fecha: pedido.fecha, comparar: pedido.comparar ? 1 : undefined })
		},

		/**
		 * Pide los ejercicios y el historial de cierres y reaperturas.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @returns {Promise} { models, logs }, o null si falló.
		 */
		cargar_ejercicios({ commit }) {
			return leer_con_carga(commit, 'Cargando los ejercicios', 'ejercicios')
		},

		/**
		 * Pide la vista previa del cierre de un ejercicio (no cierra nada).
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} ejercicio_id
		 * @returns {Promise} { puede_cerrar, checks, resultado, ... }, o null si falló.
		 */
		cargar_vista_previa_de_ejercicio({ commit }, ejercicio_id) {
			return leer_con_carga(commit, 'Revisando el ejercicio', 'ejercicios/' + ejercicio_id + '/vista-previa')
		},

		/**
		 * Cambia las fechas de un ejercicio abierto. El error se le deja al que llama.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} ejercicio { id, start_date, end_date }
		 * @returns {Promise} Cuerpo de la respuesta ({ model }).
		 */
		guardar_fechas_de_ejercicio({ commit }, ejercicio) {
			return escribir_con_carga(commit, 'Guardando las fechas del ejercicio', 'put', 'ejercicios/' + ejercicio.id, { start_date: ejercicio.start_date, end_date: ejercicio.end_date })
		},

		/**
		 * Cierra un ejercicio (revaluación, refundición, cierre, apertura y asignación). El error (422 con el
		 * chequeo que falló) se le deja al modal.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Number} ejercicio_id
		 * @returns {Promise} Cuerpo de la respuesta ({ model }).
		 */
		cerrar_ejercicio({ commit }, ejercicio_id) {
			return escribir_con_carga(commit, 'Cerrando el ejercicio', 'post', 'ejercicios/' + ejercicio_id + '/cerrar', {})
		},

		/**
		 * Reabre un ejercicio cerrado (sólo el dueño; con contraasientos). El error se le deja al modal.
		 *
		 * @param {Object} contexto Contexto de Vuex.
		 * @param {Object} pedido { id, motivo }
		 * @returns {Promise} Cuerpo de la respuesta ({ model }).
		 */
		reabrir_ejercicio({ commit }, pedido) {
			return escribir_con_carga(commit, 'Reabriendo el ejercicio', 'post', 'ejercicios/' + pedido.id + '/reabrir', { motivo: pedido.motivo })
		},
	},
}
