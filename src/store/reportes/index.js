import axios from 'axios'
import { env } from '@/runtime_config'
axios.defaults.withCredentials = true
axios.defaults.baseURL = env('VUE_APP_API_URL')

import moment from 'moment'
import article_performance from '@/store/reportes/article_performance'
import font from '@/store/reportes/font'
import article_purchase from '@/store/reportes/article_purchase'

/**
 * Arma los parametros `desde`/`hasta` (y opcionalmente `moneda`) para los endpoints contables nuevos
 * (estado-resultados, flujo-caja, detalle), en base al selector superior de rango de fechas.
 *
 * En modo 'dia-actual' no hay rango elegido por el usuario, asi que se manda el dia de hoy como
 * unico dia del rango (desde == hasta). En 'rango-de-fechas' se mandan las fechas elegidas.
 *
 * @param {Object} state - state del modulo reportes
 * @param {Boolean} incluir_moneda - si el endpoint acepta dimension de moneda (desde la mision iva-posicion-fiscal-pv la posicion fiscal tambien: filtra las operaciones por su moneda)
 * @returns {Object} parametros listos para pasar como `params` de axios
 *
 * Se exporta (ademas de usarse aca adentro) para que la solapa Articulos arme sus fechas con el
 * mismo criterio que el resto de Reportes: en «Hoy» busca hoy–hoy (10/10/2026).
 */
export function fecha_moneda_params(state, incluir_moneda) {
	let params

	if (state.rango_temporal == 'rango-de-fechas') {
		params = {
			desde: state.mes_inicio,
			hasta: state.mes_fin,
		}
	} else {
		let hoy = moment().format('YYYY-MM-DD')
		params = {
			desde: hoy,
			hasta: hoy,
		}
	}

	if (incluir_moneda) {
		params.moneda = state.moneda
	}

	return params
}

/**
 * Separa la clave de un punto de venta ('CUIT-PUNTO', por ejemplo '20111111112-7') en sus dos partes.
 * La clave vacia ('') es "Todos los puntos de venta".
 *
 * El CUIT puede venir vacio (un punto de venta visto en comprobantes viejos sin CUIT de emisor): en ese
 * caso solo se manda el punto de venta.
 *
 * @param {String} clave - state.punto_venta_clave
 * @returns {{punto_venta: String, cuit: String}|null} null si no hay un punto de venta elegido
 */
export function partes_de_punto_venta(clave) {
	if (!clave) {
		return null
	}

	let posicion = String(clave).lastIndexOf('-')
	let punto_venta = posicion >= 0 ? String(clave).substring(posicion + 1) : String(clave)
	let cuit = posicion >= 0 ? String(clave).substring(0, posicion) : ''

	return { punto_venta: punto_venta, cuit: cuit }
}

/**
 * Suma a unos params ya armados el punto de venta elegido (`punto_venta` y, si lo hay, `cuit`).
 * Con "Todos" no agrega nada: el servidor interpreta la ausencia como todos los puntos de venta.
 *
 * @param {Object} params - params de axios
 * @param {Object} state - state del modulo reportes
 * @returns {Object} los mismos params, para encadenar
 */
export function sumar_punto_venta(params, state) {
	let partes = partes_de_punto_venta(state.punto_venta_clave)

	if (partes) {
		params.punto_venta = partes.punto_venta

		if (partes.cuit) {
			params.cuit = partes.cuit
		}
	}

	return params
}

/**
 * Lee un Blob como texto. Un error de un pedido con responseType 'blob' trae el JSON del servidor
 * adentro de un Blob: hay que leerlo para saber que paso.
 *
 * @param {Blob} blob
 * @returns {Promise<String>} el texto ('' si no se pudo leer)
 */
function leer_blob_como_texto(blob) {
	if (blob && typeof blob.text == 'function') {
		return blob.text().catch(() => '')
	}

	return new Promise(resolve => {
		let lector = new FileReader()
		lector.onload = () => resolve(String(lector.result))
		lector.onerror = () => resolve('')
		lector.readAsText(blob)
	})
}

/**
 * Mensaje de un error de la exportacion a Excel. El cuerpo del error es un Blob con el JSON del servidor
 * (por ejemplo el 422 de "rango de mas de 366 dias"): se lee y se pasa por el mismo criterio que el resto
 * de los reportes (nunca un "Server Error" crudo).
 *
 * @param {Object} err - error de axios
 * @returns {Promise<String>} mensaje en castellano para el usuario
 */
function mensaje_de_error_de_exportacion(err) {
	let respuesta = err && err.response
	let datos = respuesta ? respuesta.data : null

	if (!datos || typeof datos != 'object' || typeof datos.size != 'number') {
		return Promise.resolve(mensaje_de_error_de_reporte(err))
	}

	return leer_blob_como_texto(datos).then(texto => {
		let cuerpo = null

		try {
			cuerpo = JSON.parse(texto)
		} catch (e) {
			cuerpo = null
		}

		return mensaje_de_error_de_reporte({ response: { status: respuesta.status, data: cuerpo } })
	})
}

/* Texto genérico para cuando el servidor no explicó el problema (5xx, red caída, timeout) */
export const MENSAJE_GENERICO_REPORTE = 'No pudimos calcular el reporte para esas fechas. Probá de nuevo en un momento; si sigue pasando, avisanos por soporte.'

/* Sesión vencida o sin permiso (401/403): texto en castellano que se muestra en pantalla y en el aviso
   de la búsqueda (nunca el «Unauthenticated.» en inglés del servidor). El store no despacha errorEvent. */
export const MENSAJE_SESION_REPORTE = 'Tu sesión venció o no tenés permiso para ver este reporte. Volvé a ingresar y probá de nuevo.'

/**
 * Texto que se muestra cuando falla un pedido de reportes. Nunca devuelve el «Server Error» crudo
 * de Laravel: si el servidor explicó el problema (4xx con mensaje, p. ej. un 422 por fechas
 * inválidas) se usa su texto, y para todo lo demás un texto genérico.
 *
 * @param {Object} err - error de axios (puede no tener `response`)
 * @returns {String} mensaje en castellano para el usuario
 */
export function mensaje_de_error_de_reporte(err) {
	let respuesta = err && err.response
	let datos = respuesta && respuesta.data

	if (respuesta && (respuesta.status === 401 || respuesta.status === 403)) {
		return MENSAJE_SESION_REPORTE
	}

	if (!respuesta || respuesta.status < 400 || respuesta.status >= 500 || !datos) {
		return MENSAJE_GENERICO_REPORTE
	}

	/* Con `errors` (validación) el primer mensaje es el que dice qué hacer */
	let mensaje = ''
	if (datos.errors && typeof datos.errors == 'object') {
		Object.keys(datos.errors).forEach(campo => {
			let lista = [].concat(datos.errors[campo])
			if (!mensaje && lista.length && lista[0]) {
				mensaje = String(lista[0])
			}
		})
	}
	if (!mensaje && datos.message) {
		mensaje = String(datos.message)
	}

	if (!mensaje || /server error/i.test(mensaje)) {
		return MENSAJE_GENERICO_REPORTE
	}
	return mensaje
}

/**
 * Banderas de axios para los pedidos de reportes: el aviso lo arma el store/`buscar()` (uno solo por
 * búsqueda) en vez de que el interceptor global apile un toast por cada pedido que falla.
 */
const CONFIG_SIN_AVISO_GLOBAL = {
	skip_global_error_event: true,
	skip_global_validation_toast: true,
}

export default {
	namespaced: true,
	state: {
		rango_temporal: 'dia-actual',

		loading: false,

		/* Fechas del rango en formato YYYY-MM-DD; usadas cuando rango_temporal == 'rango-de-fechas' */
		mes_inicio: moment().subtract(30, 'days').format('YYYY-MM-DD'),
		mes_fin: moment().format('YYYY-MM-DD'),

		/* Moneda unica que aplica a Estado de Resultados, Flujo de Caja y Posicion Fiscal (grupo 227) */
		moneda: 'pesos',

		/**
		 * Cola de encadenado de los 4 fetches de esta pantalla (company-performance +
		 * estado-resultados + flujo-caja + posicion-fiscal), usada SOLO mientras hay un
		 * arranque de sesion en curso (auth/arranque_en_curso). Fuera de ese caso queda en
		 * null y no se usa para nada -- ver encolar_fetch_de_widget().
		 */
		cadena_widgets: null,

		/* Mensaje de error de cada pedido ('' = sin error). Se muestran con AvisoErrorReporte en lugar
		   de los totales, que en un error se limpian para no confundir con los del período anterior. */
		error_reportes: '',
		error_estado_resultados: '',
		error_posicion_fiscal: '',
		error_flujo_caja: '',

		/* Estado de Resultados devengado (api/reportes/estado-resultados) */
		estado_resultados: {},
		estado_resultados_loading: false,

		/* Posicion fiscal: IVA / IIBB / Ganancias (api/reportes/posicion-fiscal) */
		posicion_fiscal: {},
		posicion_fiscal_loading: false,

		/* Punto de venta de ARCA elegido en la barra de Posicion Fiscal: '' = Todos; si no, la clave
		   'CUIT-PUNTO' (por ejemplo '20111111112-7'). Se manda como punto_venta + cuit. */
		punto_venta_clave: '',

		/* Puntos de venta del negocio (api/reportes/posicion-fiscal/puntos-de-venta):
		   [{clave, cuit, punto_venta, nombre, etiqueta, configurado}] */
		puntos_de_venta: [],

		/* Flujo de caja percibido (api/reportes/flujo-caja) */
		flujo_caja: {},
		flujo_caja_loading: false,

		/* Drill-down paginado por concepto (api/reportes/detalle), usado por el modal de detalle */
		detalle: {
			concepto: null,
			total: 0,
			registros: [],
			paginacion: {
				page: 1,
				per_page: 50,
				total_registros: 0,
			},
			loading: false,
		},

		model: {},
		meses_anteriores: [],
				
		total_vendido		  : 0,
		pagado_en_mostrador   : 0,
		a_cuentas_corrientes  : 0,
		ingresos_pagos_de_cuentas_corrientes  : 0,
		gastos				  : 0,
		rentabilidad		  : 0,
		articulos_vendidos	  : 0,
		cantidad_ventas		  : 0,


		ventas_por_mes: [],
		gastos_por_mes: [],
		metodos_de_pago: [],
	},
	mutations: {
		setLoading(state, value) {
			state.loading = value 
		},
		setModel(state, value) {
			state.model = value 
		},
		setMesesAnteriores(state, value) {
			state.meses_anteriores = value 
		},

		setRangoTemporal(state, value) {
			state.rango_temporal = value 
		},
		setMesInicio(state, value) {
			state.mes_inicio = value 
		},
		setMesFin(state, value) {
			state.mes_fin = value
		},

		/* Moneda unica: 'pesos' | 'dolares' | 'consolidado' (grupo 227) */
		setMoneda(state, value) {
			state.moneda = value
		},

		/* Cola de encadenado de los widgets de esta pantalla. Ver el comentario de cadena_widgets en el state. */
		setCadenaWidgets(state, value) {
			state.cadena_widgets = value
		},

		setErrorReportes(state, value) {
			state.error_reportes = value
		},
		setErrorEstadoResultados(state, value) {
			state.error_estado_resultados = value
		},
		setErrorPosicionFiscal(state, value) {
			state.error_posicion_fiscal = value
		},
		setErrorFlujoCaja(state, value) {
			state.error_flujo_caja = value
		},

		setEstadoResultados(state, value) {
			state.estado_resultados = value
		},
		setEstadoResultadosLoading(state, value) {
			state.estado_resultados_loading = value
		},

		setPosicionFiscal(state, value) {
			state.posicion_fiscal = value
		},
		setPosicionFiscalLoading(state, value) {
			state.posicion_fiscal_loading = value
		},

		/* Punto de venta elegido ('' = Todos, o 'CUIT-PUNTO') */
		setPuntoVentaClave(state, value) {
			state.punto_venta_clave = value
		},
		/* Lista de puntos de venta del negocio para la barra de Posicion Fiscal */
		setPuntosDeVenta(state, value) {
			state.puntos_de_venta = value
		},

		setFlujoCaja(state, value) {
			state.flujo_caja = value
		},
		setFlujoCajaLoading(state, value) {
			state.flujo_caja_loading = value
		},

		/* Carga la pagina de detalle recibida del backend (reemplaza registros y paginacion) */
		setDetalle(state, value) {
			state.detalle.concepto = value.concepto
			state.detalle.total = value.total
			state.detalle.registros = value.registros
			state.detalle.paginacion = value.paginacion
		},
		setDetalleLoading(state, value) {
			state.detalle.loading = value
		},
		/* Limpia el detalle al cerrar el modal, para no mostrar datos de un concepto anterior mientras carga el nuevo */
		resetDetalle(state) {
			state.detalle = {
				concepto: null,
				total: 0,
				registros: [],
				paginacion: {
					page: 1,
					per_page: 50,
					total_registros: 0,
				},
				loading: false,
			}
		},

		setTotalVendido(state, value) {
			state.total_vendido = value 
		},
		setPagadoEnMostrador(state, value) {
			state.pagado_en_mostrador = value 
		},
		setACuentasCorrientes(state, value) {
			state.a_cuentas_corrientes = value 
		},
		setIngresosPagosDeCuentasCorrientes(state, value) {
			state.ingresos_pagos_de_cuentas_corrientes = value 
		},
		setGastos(state, value) {
			state.gastos = value 
		},
		setRentabilidad(state, value) {
			state.rentabilidad = value 
		},
		setArticulosVendidos(state, value) {
			state.articulos_vendidos = value 
		},
		setCantidadVentas(state, value) {
			state.cantidad_ventas = value 
		},


		setVentasPorMes(state, value) {
			state.ventas_por_mes = value 
		},
		setGastosPorMes(state, value) {
			state.gastos_por_mes = value 
		},
		setMetodosDePago(state, metodos_de_pago) {
			let metodos_de_pago_array = []
			Object.values(metodos_de_pago).forEach(metodo_de_pago => {
				metodos_de_pago_array.push({
					nombre: metodo_de_pago.nombre,
					total: Number(metodo_de_pago.total),
				})
			})
			state.metodos_de_pago = metodos_de_pago_array 
			console.log('setMetodosDePago:')
			console.log(state.metodos_de_pago)
		},
	},
	actions: {
		/**
		 * Punto de entrada unico de los 4 fetches de la pantalla de Reportes (company-performance
		 * en Reportes.vue + estado-resultados/flujo-caja/posicion-fiscal en sus 3 hijos). Cada uno
		 * llama a esto en su propio created() en vez de despachar su accion directo.
		 *
		 * - Si HAY un arranque de sesion en curso (auth/arranque_en_curso, seteado por el watch de
		 *   `authenticated` en App.vue): esta pantalla es el aterrizaje por defecto tras un login,
		 *   asi que el fetch se encola detras de ese arranque Y detras del widget anterior que ya
		 *   se haya encolado -- los 4 terminan saliendo uno atras de otro, no en paralelo, que es
		 *   justamente lo que esta mision vino a evitar (ver plan 20260911-arranque-secuencial).
		 * - Si NO hay arranque en curso: es navegacion normal a Reportes durante el dia (el caso
		 *   de siempre, que no se puede romper), y el fetch sale de inmediato, sin encolarse.
		 *
		 * @param {String} nombre_accion Accion de este mismo modulo a disparar (ej. 'getFlujoCaja').
		 * @returns {Promise}
		 */
		encolar_fetch_de_widget({state, commit, dispatch, rootState}, nombre_accion) {
			let arranque = rootState.auth.arranque_en_curso

			if (!arranque) {
				return dispatch(nombre_accion)
			}

			let cola = (state.cadena_widgets || arranque)
			.then(() => dispatch(nombre_accion))
			.catch(err => console.log(err))

			commit('setCadenaWidgets', cola)

			return cola
		},

		/**
		 * Estado de Resultados devengado. Usa el rango de fechas del selector superior (dia actual
		 * o rango elegido) y la moneda unica (pesos/dolares/consolidado).
		 */
		getEstadoResultados({state, commit}) {
			commit('setEstadoResultadosLoading', true)
			commit('setErrorEstadoResultados', '')

			// El return es necesario: encolar_fetch_de_widget encadena sobre esta promesa
			// para que el siguiente widget espere la respuesta HTTP real, no el tick en que
			// arranca el pedido (sin return, Vuex resuelve el dispatch al toque).
			return axios.get('api/reportes/estado-resultados', Object.assign({params: fecha_moneda_params(state, true)}, CONFIG_SIN_AVISO_GLOBAL))
			.then(res => {
				commit('setEstadoResultadosLoading', false)
				commit('setEstadoResultados', res.data.estado_resultados)
			})
			.catch(err => {
				console.log(err)
				commit('setEstadoResultadosLoading', false)
				// Sin datos viejos a la vista: se limpia y se deja el mensaje para AvisoErrorReporte
				commit('setEstadoResultados', {})
				commit('setErrorEstadoResultados', mensaje_de_error_de_reporte(err))
			})
		},

		/**
		 * Posicion fiscal (IVA / IIBB / Ganancias). Manda la moneda de la barra (filtra las operaciones
		 * por su moneda; para declarar se usa Consolidado) y, si se eligio un punto de venta de ARCA,
		 * `punto_venta` y `cuit`. Con "Todos" no manda ninguno de los dos.
		 */
		getPosicionFiscal({state, commit}) {
			commit('setPosicionFiscalLoading', true)
			commit('setErrorPosicionFiscal', '')

			// Return necesario -- ver comentario de getEstadoResultados, misma razon.
			return axios.get('api/reportes/posicion-fiscal', Object.assign({params: sumar_punto_venta(fecha_moneda_params(state, true), state)}, CONFIG_SIN_AVISO_GLOBAL))
			.then(res => {
				commit('setPosicionFiscalLoading', false)
				commit('setPosicionFiscal', res.data.posicion_fiscal)
			})
			.catch(err => {
				console.log(err)
				commit('setPosicionFiscalLoading', false)
				commit('setPosicionFiscal', {})
				commit('setErrorPosicionFiscal', mensaje_de_error_de_reporte(err))
			})
		},

		/**
		 * Puntos de venta de ARCA del negocio, para la barra de Posicion Fiscal. Si falla deja la lista
		 * vacia: la barra no aparece y la pantalla sigue mostrando "Todos" (no es un error que corte nada).
		 *
		 * Si el punto de venta elegido (state.punto_venta_clave) ya no esta en la lista recargada (o la lista
		 * quedo vacia y la barra se oculta), vuelve a "Todos" y pide de nuevo la posicion fiscal: asi nunca
		 * queda un filtro aplicado que el usuario no puede ver ni cambiar.
		 */
		getPuntosDeVenta({commit, state, dispatch}) {
			let reconciliar_clave = (lista) => {
				let clave_elegida = state.punto_venta_clave
				if (!clave_elegida) {
					return
				}
				let sigue_en_la_lista = false
				lista.forEach(punto => {
					if (punto.clave == clave_elegida) {
						sigue_en_la_lista = true
					}
				})
				if (!sigue_en_la_lista) {
					commit('setPuntoVentaClave', '')
					dispatch('getPosicionFiscal')
				}
			}
			return axios.get('api/reportes/posicion-fiscal/puntos-de-venta', CONFIG_SIN_AVISO_GLOBAL)
			.then(res => {
				let lista = res.data.puntos_de_venta || []
				commit('setPuntosDeVenta', lista)
				reconciliar_clave(lista)
			})
			.catch(err => {
				console.log(err)
				commit('setPuntosDeVenta', [])
				reconciliar_clave([])
			})
		},

		/**
		 * Exporta la posicion fiscal a Excel con los mismos parametros que la pantalla (rango, moneda y
		 * punto de venta). Enciende el indicador global de carga mientras el servidor arma el archivo y lo
		 * apaga en exito y en error.
		 *
		 * No descarga nada por su cuenta (el store no toca el DOM): devuelve el blob para que el boton lo
		 * baje. El error nunca rechaza: devuelve el mensaje en castellano (el 422 del servidor, leido del blob).
		 *
		 * @returns {Promise<{ok: Boolean, blob: Blob, nombre: String}|{ok: Boolean, message: String}>}
		 */
		exportarPosicionFiscal({state, commit}) {
			commit('auth/setMessage', 'Generando el Excel de la posición fiscal', {root: true})
			commit('auth/setLoading', true, {root: true})

			let params = sumar_punto_venta(fecha_moneda_params(state, true), state)

			return axios.get('api/reportes/posicion-fiscal/exportar', Object.assign({params: params, responseType: 'blob'}, CONFIG_SIN_AVISO_GLOBAL))
			.then(res => {
				commit('auth/setLoading', false, {root: true})
				commit('auth/setMessage', '', {root: true})

				return {
					ok: true,
					blob: res.data,
					nombre: 'posicion-fiscal_' + params.desde + '_' + params.hasta + '.xlsx',
				}
			})
			.catch(err => {
				console.log(err)
				commit('auth/setLoading', false, {root: true})
				commit('auth/setMessage', '', {root: true})

				return mensaje_de_error_de_exportacion(err).then(mensaje => {
					return { ok: false, message: mensaje }
				})
			})
		},

		/**
		 * Flujo de caja percibido (ingresos/egresos/flujo neto + plata en transito).
		 */
		getFlujoCaja({state, commit}) {
			commit('setFlujoCajaLoading', true)
			commit('setErrorFlujoCaja', '')

			// Return necesario -- ver comentario de getEstadoResultados, misma razon.
			return axios.get('api/reportes/flujo-caja', Object.assign({params: fecha_moneda_params(state, true)}, CONFIG_SIN_AVISO_GLOBAL))
			.then(res => {
				commit('setFlujoCajaLoading', false)
				commit('setFlujoCaja', res.data.flujo_caja)
			})
			.catch(err => {
				console.log(err)
				commit('setFlujoCajaLoading', false)
				commit('setFlujoCaja', {})
				commit('setErrorFlujoCaja', mensaje_de_error_de_reporte(err))
			})
		},

		/**
		 * Drill-down paginado de un concepto (usado por el modal de detalle). `concepto` tiene que
		 * ser uno de los 13 valores de la whitelist que acepta el backend.
		 *
		 * @param {String} payload.concepto
		 * @param {Number} payload.page numero de pagina a pedir (por defecto 1, nueva busqueda)
		 */
		getDetalle({state, commit}, payload) {
			commit('setDetalleLoading', true)

			let params = fecha_moneda_params(state, true)

			// El IVA debito y el de notas de credito dependen del punto de venta: el detalle manda el mismo
			// que la tarjeta para que sus filas sumen lo que ella muestra. Compras, percepciones y retenciones
			// son del negocio entero y no lo llevan.
			if (payload.concepto == 'iva_debito' || payload.concepto == 'iva_notas_credito') {
				sumar_punto_venta(params, state)
			}

			params.concepto = payload.concepto
			params.page = payload.page || 1
			params.per_page = state.detalle.paginacion.per_page

			axios.get('api/reportes/detalle', {params})
			.then(res => {
				commit('setDetalleLoading', false)
				commit('setDetalle', {
					concepto: payload.concepto,
					total: res.data.total,
					registros: res.data.registros,
					paginacion: res.data.paginacion,
				})
			})
			.catch(err => {
				console.log(err)
				commit('setDetalleLoading', false)
			})
		},

		/**
		 * @param {Object} context
		 * @param {Object} [opciones] - { forzar: true } regenera el snapshot del dia sin esperar
		 *                              DURACION_REPORTES (boton Actualizar). Solo aplica en 'dia-actual':
		 *                              el modo rango ya se calcula en vivo en cada pedido.
		 */
		getReportes({state, commit}, opciones) {

			console.log(state.rango_temporal)

			commit('setLoading', true)
			commit('setErrorReportes', '')

			let link = 'api/company-performance'

			/* En rango de fechas se envían ambas fechas (YYYY-MM-DD) como parámetros de ruta */
			if (state.rango_temporal == 'rango-de-fechas') {

				link += '/'+state.mes_inicio+'/'+state.mes_fin

			}

			let params = {}

			if (state.rango_temporal != 'rango-de-fechas' && opciones && opciones.forzar) {
				params.forzar = 1
			}

			// Return necesario -- ver comentario de getEstadoResultados, misma razon.
			return axios.get(link, Object.assign({params}, CONFIG_SIN_AVISO_GLOBAL))
			.then(res => {
				console.log('reportes/getReportes')
				console.log(res.data)

				commit('setLoading', false)

				commit('setModel', res.data.model)
				commit('setMesesAnteriores', res.data.meses_anteriores)

				// commit('setTotalVendido', res.data.total_vendido)
				// commit('setPagadoEnMostrador', res.data.pagado_en_mostrador)
				// commit('setACuentasCorrientes', res.data.a_cuentas_corrientes)
				// commit('setIngresosPagosDeCuentasCorrientes', res.data.ingresos_pagos_de_cuentas_corrientes)

				// commit('setGastos', res.data.gastos)
				// commit('setRentabilidad', res.data.rentabilidad)
				// commit('setArticulosVendidos', res.data.articulos_vendidos)
				// commit('setCantidadVentas', res.data.cantidad_ventas)

				// commit('setMetodosDePago', res.data.metodos_de_pago)

				// if (state.rango_temporal == 'rango-de-fechas') {
				// 	commit('setVentasPorMes', res.data.ventas_por_mes)
				// 	commit('setGastosPorMes', res.data.gastos_por_mes)
				// }
			})
			.catch(err => {
				console.log(err)
				commit('setLoading', false)
				commit('setModel', {})
				commit('setMesesAnteriores', [])
				commit('setErrorReportes', mensaje_de_error_de_reporte(err))
			})
		}
	},
	modules: {
		article_performance,
		font,
		article_purchase,
	}
}
