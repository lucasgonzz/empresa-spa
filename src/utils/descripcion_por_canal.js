// Envío de las descripciones por canal del artículo (misión descripcion-articulo-por-canal).
//
// Con la API nueva el formulario reenviaba el modelo completo: un artículo cacheado offline antes de la
// unificación traía general_description=null y el servidor borraba la Categoría recién migrada. Ahora sólo
// viajan los campos HTML que la persona editó en esta sesión del formulario.

/** Claves HTML de descripción por canal. */
export const CLAVES_DESCRIPCION = ['general_description', 'online_store_description', 'meli_description_html']

/** Copias de texto plano que con la API nueva quedaron ocultas en el formulario. */
export const COPIAS_PLANAS = ['descripcion', 'meli_descripcion']

/** HTML explícito de «vacío editado»: Laravel convierte '' en null y la API distingue la edición. */
export const HTML_VACIO = '<p><br></p>'

const MARCA = '__descripciones_editadas'

/**
 * Marca una clave como editada por la persona. La marca vive en una propiedad NO enumerable del
 * artículo: no se envía (el spread del modelo la ignora) y se pierde al reabrir con otro objeto.
 *
 * @param {object} model Artículo del formulario.
 * @param {string} key Clave de descripción editada.
 * @returns {void}
 */
export function marcar_descripcion_editada(model, key) {
	if (!model || CLAVES_DESCRIPCION.indexOf(key) == -1) {
		return
	}
	if (!Object.prototype.hasOwnProperty.call(model, MARCA)) {
		Object.defineProperty(model, MARCA, { value: {}, enumerable: false, writable: true, configurable: true })
	}
	model[MARCA][key] = true
}

/** @returns {string[]} Claves marcadas como editadas en el artículo. */
export function descripciones_editadas(model) {
	return model && model[MARCA] ? Object.keys(model[MARCA]) : []
}

function es_flag_de_descripcion(key) {
	return CLAVES_DESCRIPCION.some(base => key.indexOf(base + '_') === 0)
}

function esta_vacio(html) {
	return typeof html != 'string' || html.replace(/<(?!img)[^>]*>/gi, '').replace(/&nbsp;/g, ' ').trim() === ''
}

/**
 * Arma el payload con la API nueva: sin HTML no editado, sin flags de naturaleza y sin las copias
 * planas. Un HTML editado y vacío viaja explícito (`<p><br></p>`).
 *
 * @param {object} payload Modelo a enviar (se copia, no se muta).
 * @param {object} model Artículo del formulario (lleva las marcas).
 * @returns {object}
 */
export function payload_con_descripciones_editadas(payload, model) {
	const editadas = descripciones_editadas(model)
	const resultado = { ...payload }
	Object.keys(resultado).forEach(key => {
		if (es_flag_de_descripcion(key) || COPIAS_PLANAS.indexOf(key) != -1) {
			delete resultado[key]
		}
	})
	CLAVES_DESCRIPCION.forEach(key => {
		if (editadas.indexOf(key) == -1) {
			delete resultado[key]
		} else {
			resultado[key] = esta_vacio(payload[key]) ? HTML_VACIO : payload[key]
		}
	})
	return resultado
}
