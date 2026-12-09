import axios from 'axios'
import __base_store from '@/store/__base_store'

/**
 * Store de rendimiento de inventario (modelo `inventory_performance`) construido desde el factory común.
 *
 * Extiende el store base con el estado necesario para el flujo "stale-while-revalidate":
 * el reporte puede estar generándose en segundo plano (job en background) y el paginado
 * de artículos bajo el stock mínimo se pide por separado (no viene junto al reporte).
 */
export default __base_store({
	state: {
		model_name: 'inventory_performance',

		// Indica si hay un job calculando el reporte en este momento (backend: ProcessInventoryPerformanceJob).
		generating: false,
		// Página actual de artículos bajo el stock mínimo (paginada, no la lista completa).
		articles_stock_minimo: [],
		// Total de artículos bajo el mínimo, informado por el paginador del backend.
		total_stock_minimo: 0,
		// Página solicitada al endpoint paginado de artículos con stock mínimo.
		page: 1,
		// Cantidad de artículos por página del mismo endpoint.
		per_page: 25,
		// Texto de búsqueda para filtrar artículos con stock mínimo.
		search: '',
		address_id: null,
		stock_minimo_scope: null,
		stock_minimo_summary: null,
		articles_request: 0,
		// Flag de carga específico del listado paginado (independiente del `loading` genérico del store).
		loading_articles: false,
		articles_error: false,
		// Filtro «Ver los que no avisan»: lista los artículos con «Avisar» apagado para poder reactivarlos.
		// Es local a la solapa Alertas: el modal de inicio lo limpia y nunca lo hereda.
		solo_apagados: false,
		// Cantidad de guardados de «Avisar»/mínimo en vuelo. Mientras sea > 0 no se vuelve a pedir la lista,
		// para que una respuesta vieja no pise la fila que otro guardado todavía está cambiando.
		guardados_pendientes: 0,
	},
	mutations: {
		/**
		 * Prende/apaga el filtro «Ver los que no avisan»: vuelve a la primera página, descarta lo que
		 * viniera en vuelo y vacía la lista para no mostrar filas del otro modo mientras llega la nueva.
		 * El resumen (chips) no se toca: dentro y fuera del filtro se muestra siempre el normal.
		 * @param {Object} state
		 * @param {Boolean} value
		 */
		set_solo_apagados(state, value) {
			state.articles_request++
			state.loading_articles = false
			state.solo_apagados = !!value
			state.page = 1
			state.articles_stock_minimo = []
			state.total_stock_minimo = 0
		},
		/**
		 * Descarta cualquier pedido de lista en vuelo (su respuesta ya no se aplica) y apaga el spinner.
		 * Se usa al empezar un guardado: la lista que está por llegar no incluye ese cambio.
		 * @param {Object} state
		 */
		invalidar_pedidos_de_lista(state) {
			state.articles_request++
			state.loading_articles = false
		},
		/**
		 * Suma (o resta) un guardado en vuelo.
		 * @param {Object} state
		 * @param {Number} delta 1 al empezar, -1 al terminar
		 */
		sumar_guardados_pendientes(state, delta) {
			state.guardados_pendientes = Math.max(0, state.guardados_pendientes + delta)
		},
		/**
		 * Saca de la página actual todas las filas del artículo (el mismo artículo puede estar en varias
		 * sucursales) y descuenta el total. Devuelve en `payload.quitadas` lo quitado, con su posición,
		 * para poder restituirlo si el guardado falla.
		 * @param {Object} state
		 * @param {Object} payload { article_id, quitadas: Array } (quitadas se completa acá)
		 */
		quitar_filas_de_articulo(state, payload) {
			let id = payload.article_id
			let restantes = []
			state.articles_stock_minimo.forEach(function (row, index) {
				if (row.id == id) {
					payload.quitadas.push({ index: index, row: row })
				} else {
					restantes.push(row)
				}
			})
			state.articles_stock_minimo = restantes
			state.total_stock_minimo = Math.max(0, state.total_stock_minimo - payload.quitadas.length)
		},
		/**
		 * Vuelve a poner filas quitadas por `quitar_filas_de_articulo` (guardado fallido), en su posición
		 * original y sin duplicar las que ya hubieran vuelto con una lista nueva.
		 * @param {Object} state
		 * @param {Array} quitadas [{ index, row }] en orden ascendente de posición
		 */
		restituir_filas_quitadas(state, quitadas) {
			let lista = state.articles_stock_minimo.slice()
			let repuestas = 0
			quitadas.forEach(function (item) {
				let ya_esta = lista.some(function (row) {
					return row.id == item.row.id && (row.pivot ? row.pivot.address_id : null) == (item.row.pivot ? item.row.pivot.address_id : null)
				})
				if (!ya_esta) {
					lista.splice(Math.min(item.index, lista.length), 0, item.row)
					repuestas++
				}
			})
			state.articles_stock_minimo = lista
			state.total_stock_minimo += repuestas
		},
		set_stock_minimo_scope(state, value) {
			state.stock_minimo_scope = value
		},
		set_stock_minimo_summary(state, value) {
			state.stock_minimo_summary = value
		},
		set_address_id(state, value) {
			state.articles_request++
			state.loading_articles = false
			state.address_id = value || null
			state.page = 1
			state.articles_stock_minimo = []
			state.stock_minimo_summary = null
		},
		next_articles_request(state) {
			state.articles_request++
		},
		/**
		 * Marca si hay un job generando el reporte de inventario en este momento.
		 * @param {Object} state
		 * @param {Boolean} value
		 */
		set_articles_error(state, value) {
			state.articles_error = value
		},
		set_generating(state, value) {
			state.generating = value
		},
		/**
		 * Guarda la página actual de artículos bajo el stock mínimo.
		 * @param {Object} state
		 * @param {Array} value
		 */
		set_articles_stock_minimo(state, value) {
			state.articles_stock_minimo = value
		},
		/**
		 * Guarda el total de artículos bajo el stock mínimo (para la paginación).
		 * @param {Object} state
		 * @param {Number} value
		 */
		set_total_stock_minimo(state, value) {
			state.total_stock_minimo = value
		},
		/**
		 * Setea la página solicitada al endpoint paginado.
		 * @param {Object} state
		 * @param {Number} value
		 */
		set_page(state, value) {
			state.page = value
		},
		/**
		 * Setea la cantidad de resultados por página del endpoint paginado.
		 * @param {Object} state
		 * @param {Number} value
		 */
		set_per_page(state, value) {
			state.per_page = value
		},
		/**
		 * Setea el texto de búsqueda usado para filtrar artículos con stock mínimo.
		 * @param {Object} state
		 * @param {String} value
		 */
		set_search(state, value) {
			state.search = value
		},
		/**
		 * Marca si el listado paginado de artículos con stock mínimo está cargando.
		 * @param {Object} state
		 * @param {Boolean} value
		 */
		set_loading_articles(state, value) {
			state.loading_articles = value
		},
	},
	actions: {
		/**
		 * Pide el reporte de inventario (solo contadores, sin la lista de artículos) junto con
		 * el flag `generating`, que indica si el backend está calculando el reporte en background.
		 *
		 * IMPORTANTE: el backend puede devolver `models: [null]` cuando todavía no existe ningún
		 * reporte generado para el owner. Hay que filtrar los `null` antes de commitear para que
		 * `models.length` no quede en 1 con un elemento vacío (rompería cualquier acceso a
		 * `models[0].stock_minimo`).
		 *
		 * @param {Object} context commit
		 * @returns {Promise}
		 */
		get_models_con_estado({commit}) {
			return axios.get('/api/inventory-performance')
			.then(res => {
				// Filtro los `null` que puede traer `models` cuando aún no hay reporte generado.
				let models = (res.data.models || []).filter(model => model)
				commit('setModels', models)
				commit('set_generating', !!res.data.generating)
				commit('set_stock_minimo_scope', res.data.stock_minimo_scope || null)
			})
			.catch(err => {
				console.log(err)
			})
		},

		/**
		 * Pide al backend que vuelva a calcular el reporte de inventario del owner, ahora.
		 *
		 * Desde la 4.0.24 el reporte ya no se recalcula solo al entrar (se calcula una vez por
		 * noche): este es el camino para el que no quiere esperar a mañana. El backend encola el
		 * job y contesta `{ generating: true }`; si ya había uno en curso, contesta lo mismo sin
		 * encolar otro, así que llamar dos veces no duplica trabajo. El aviso de que llegó el
		 * reporte nuevo entra por broadcast (ver `escuchar_inventory_performance` del mixin).
		 *
		 * Contra una API anterior a la 4.0.24 el endpoint no existe (404): cae al `catch`, se
		 * loguea, el interceptor global de axios muestra su aviso de error genérico (como con
		 * cualquier request que falla) y `generating` queda como estaba. La pantalla no se rompe
		 * y no queda ningún listener colgado, porque el mixin se suscribe al canal solo cuando
		 * `generating` quedó en true.
		 *
		 * `generating` se marca con lo que contesta la API y no con un `true` fijo: si mañana el
		 * backend contestara `false` (por ejemplo, un owner sin artículos), el botón no quedaría
		 * deshabilitado esperando un broadcast que nunca llega.
		 *
		 * @param {Object} context commit
		 * @returns {Promise}
		 */
		generar({commit}) {
			return axios.post('/api/inventory-performance/generate')
			.then(res => {
				commit('set_generating', !!(res.data && res.data.generating))
			})
			.catch(err => {
				console.log(err)
			})
		},

		/**
		 * Pide la página actual de artículos bajo el stock mínimo (endpoint paginado).
		 * Usa `page`, `per_page` y `search` del state del propio módulo.
		 *
		 * @param {Object} context commit, state
		 * @returns {Promise}
		 */
		get_articles_stock_minimo({commit, state}) {
			commit('next_articles_request')
			let request_id = state.articles_request
			commit('set_loading_articles', true)
			commit('set_articles_error', false)
			return axios.get('/api/inventory-performance/articles-stock-minimo', {
				params: {
					page: state.page,
					per_page: state.per_page,
					search: state.search,
					address_id: state.address_id,
					// Sólo se manda con el filtro prendido: sin él el pedido queda idéntico al de siempre.
					solo_apagados: state.solo_apagados ? 1 : undefined,
				},
			})
			.then(res => {
				if (request_id !== state.articles_request) { return }
				commit('set_stock_minimo_scope', res.data.scope || null)
				// El resumen es siempre el normal: con el filtro de apagados prendido no se reemplaza.
				if (!state.solo_apagados) {
					commit('set_stock_minimo_summary', res.data.summary || null)
				}
				// Si todavía no hay reporte generado, el backend devuelve `models: []`: dejo lista vacía y total 0.
				let models = res.data.models
				if (models && models.data) {
					commit('set_articles_stock_minimo', models.data)
					commit('set_total_stock_minimo', models.total)
				} else {
					commit('set_articles_stock_minimo', [])
					commit('set_total_stock_minimo', 0)
				}
			})
			.catch(err => {
				if (request_id === state.articles_request) {
					commit('set_articles_stock_minimo', [])
					commit('set_total_stock_minimo', 0)
					if (!state.solo_apagados) {
						commit('set_stock_minimo_summary', null)
					}
					commit('set_articles_error', true)
				}
				console.log(err)
			})
			.finally(() => {
				if (request_id === state.articles_request) {
					commit('set_loading_articles', false)
				}
			})
		},

		/**
		 * Guarda de forma parcial y persistente un cambio de la alerta de un artículo:
		 *  - `alertar_stock_minimo` (boolean): «Avisar» prendido/apagado.
		 *  - `stock_min` (entero o '' / null): el mínimo; en blanco se manda `null` (no 0). Va siempre con
		 *    `address_id` (null = mínimo general, número = mínimo de esa sucursal), que es el origen que la
		 *    fila de la alerta está usando.
		 * Sólo se envían las claves recibidas: una clave ausente significa «no se toca». Contra una API
		 * anterior a esta función el PUT da 404 y la promesa se rechaza para que quien llama restituya la fila.
		 *
		 * @param {Object} context commit
		 * @param {Object} payload { article_id, address_id?, alertar_stock_minimo?, stock_min? }
		 * @returns {Promise} Con `{ model, en_alerta }`; se rechaza si el guardado falla.
		 */
		guardar_stock_minimo_alerta({commit}, payload) {
			let body = {}
			if (typeof payload.alertar_stock_minimo != 'undefined') {
				body.alertar_stock_minimo = !!payload.alertar_stock_minimo
			}
			if (typeof payload.stock_min != 'undefined') {
				body.stock_min = (payload.stock_min === '' || payload.stock_min === null) ? null : Number(payload.stock_min)
				body.address_id = payload.address_id || null
			}
			commit('invalidar_pedidos_de_lista')
			commit('sumar_guardados_pendientes', 1)
			return axios.put('/api/inventory-performance/articles-stock-minimo/' + payload.article_id, body)
			.then(res => {
				commit('sumar_guardados_pendientes', -1)
				return res.data
			})
			.catch(err => {
				commit('sumar_guardados_pendientes', -1)
				throw err
			})
		},

		/**
		 * Después de guardar: si ya no queda ningún guardado en vuelo, vuelve a pedir la página (rellena el
		 * hueco, saca la fila que dejó de estar bajo el mínimo y actualiza los chips) y el reporte (contador
		 * del menú). Si todavía hay otro guardado en curso no hace nada: lo refrescará el último en terminar.
		 *
		 * @param {Object} context dispatch, state
		 * @returns {Promise}
		 */
		refrescar_tras_guardar({dispatch, state}) {
			if (state.guardados_pendientes > 0) {
				return Promise.resolve()
			}
			return Promise.all([
				dispatch('get_articles_stock_minimo'),
				dispatch('get_models_con_estado'),
			])
		},
	},
})
