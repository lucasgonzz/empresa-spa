/**
 * Texto y color del estado de una sincronización (columna "Estado" y fondo de la fila).
 *
 * Funciones puras, sin imports, para poder probarlas solas: `src/mixins/model_functions.js` delega
 * acá. El color lo comparten las pantallas de sincronización de Mercado Libre, Tienda Nube y las
 * sugerencias de stock; los demás modelos no traen `error_corregido`, así que para ellos nada cambia.
 * Los tonos están en src/sass/_estados_sincronizacion.sass.
 */

/**
 * `true` si la fila terminó en error pero después el artículo se sincronizó bien. La marca la
 * calcula la API (`SyncToMeliArticle::sql_error_corregido`): la SPA no ve las filas de otros días.
 *
 * @param {Object} model La sincronización.
 * @returns {Boolean}
 */
function es_error_corregido(model) {
	return model.status == 'error' && !!model.error_corregido
}

/**
 * Estado legible de una publicación saliente. Una exitosa con un aviso en el detalle (por ejemplo,
 * subió el stock pero no el precio) se dice "Con aviso" para que no se lea como que salió todo bien.
 * Las etiquetas son cortas para que no se corten en la celda.
 *
 * 🔴 Los textos coinciden con `SyncToMeliArticle::columnas_mostradas_para_filtros()` de la API (la
 * lupa de la columna busca por lo que se ve): si se cambia uno, cambiar el otro.
 *
 * @param {Object|null} model La sincronización.
 * @returns {String}
 */
export function texto_estado_sync_meli(model) {
	if (!model) {
		return ''
	}
	if (model.status == 'pendiente') {
		return 'En cola'
	}
	if (model.status == 'en_progreso') {
		return 'Enviando'
	}
	if (model.status == 'exitosa') {
		let con_aviso = typeof model.error_message == 'string' && model.error_message.indexOf('Aviso:') === 0
		return con_aviso ? 'Con aviso' : 'Actualizada'
	}
	if (es_error_corregido(model)) {
		return 'Error corregido'
	}
	if (model.status == 'error') {
		return 'Con error'
	}
	return model.status || ''
}

/**
 * Clase de color de la fila según el estado: amarillo en cola o enviando, verde si salió bien, azul
 * si tuvo un error ya corregido y rojo si el error sigue sin corregir.
 *
 * @param {Object} model La sincronización.
 * @returns {String|undefined} `undefined` para un estado desconocido.
 */
export function clase_color_sync_meli(model) {
	if (model.status == 'pendiente' || model.status == 'en_progreso') {
		return 'sync-meli-warning'
	}
	if (model.status == 'exitosa' || model.status == 'terminado') {
		return 'sync-meli-success'
	}
	if (es_error_corregido(model)) {
		return 'sync-meli-primary'
	}
	if (model.status == 'error') {
		return 'sync-meli-danger'
	}
}
