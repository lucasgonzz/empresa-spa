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
 * @returns {Object} { accounting_account_id, code, name, debit, credit, detail }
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
	},
}
