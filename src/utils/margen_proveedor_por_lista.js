import { usa_precio_manual } from '@/utils/criterio_de_precio'

/**
 * Obtiene el margen vigente del proveedor del artículo, priorizando su lista asignada.
 * @param {Object} article
 * @returns {Number|null} Incluye el cero explícito; null si no hay un margen válido.
 */
export function margen_proveedor_actual(article) {
	const lista = article.provider_price_list
	const proveedor = article.provider
	const proveedor_id = article.provider_id
	let valor = null
	if (proveedor_id) {
		if (lista && lista.provider_id == proveedor_id && lista.percentage != null && lista.percentage !== '') {
			valor = lista.percentage
		} else if (proveedor && proveedor.id == proveedor_id) {
			valor = proveedor.percentage_gain
		}
	}
	return valor != null && String(valor).trim() !== '' && Number.isFinite(Number(valor))
		? Number(valor)
		: null
}

/**
 * Detecta el modo manual de la lista sin modificar los importes.
 * En listas con varias monedas, el proveedor todavía puede aportar el margen de
 * cualquier moneda que se calcule por margen y no se cotice desde otra.
 * @param {Object} article
 * @param {Object} price_type
 * @param {Object} pivot
 * @returns {Boolean}
 */
function precio_manual_de_lista(article, price_type, pivot) {
	if (Number(price_type.es_precio_final) === 1) {
		return usa_precio_manual(article)
	}
	const monedas = (article.price_type_monedas || []).filter(moneda => moneda.price_type_id == price_type.id
		&& Number(moneda.cotizar_desde_otra_moneda) !== 1)
	if (monedas.length) {
		return monedas.every(moneda => Number(moneda.setear_precio_final) === 1)
	}
	return Number(pivot.setear_precio_final) === 1 && pivot.final_price != null && pivot.final_price !== ''
}

/**
 * Decide si corresponde iniciar el interruptor por el default de la lista en un alta.
 * Una preferencia explícita del pivote siempre prima (también false) y el valor ausente
 * de la configuración de lista equivale a apagado.
 * @param {Object} article
 * @param {Object} price_type
 * @param {Object} pivot
 * @param {Boolean} permiso
 * @returns {Boolean}
 */
export function margen_proveedor_por_defecto(article, price_type, pivot, permiso) {
	const configuracion = price_type.default_use_provider_margin
	return !article.id
		&& permiso
		&& price_type.supports_article_price_type_provider_margin === true
		&& (configuracion === true || configuracion === 1 || configuracion === '1')
		&& pivot.use_provider_margin == null
		&& margen_proveedor_actual(article) !== null
		&& !precio_manual_de_lista(article, price_type, pivot)
}

/**
 * Agrega al envío del alta manual los mismos defaults que muestra cada tarjeta.
 * No depende de haber abierto la solapa Precios ni convierte un default en una
 * elección manual dentro del formulario.
 * @param {Object} article Payload de la ficha.
 * @param {Array} price_types Listas disponibles en el comercio actual.
 * @param {Boolean} permiso
 * @returns {Object}
 */
export function payload_con_margen_proveedor_por_defecto(article, price_types, permiso) {
	if (article.id || !permiso) {
		return article
	}

	let filas = (article.price_types || []).slice()
	let hubo_cambios = false
	price_types.forEach(price_type => {
		const index = filas.findIndex(fila => fila.id == price_type.id)
		const fila = index !== -1 ? filas[index] : { id: price_type.id, pivot: {} }
		const pivot = fila.pivot || {}
		if (margen_proveedor_por_defecto(article, price_type, pivot, permiso)) {
			// Conservar todos los campos existentes, entre ellos el modo de precio manual.
			// Para una lista sin fila alcanza el interruptor; el motor usa sus defaults habituales.
			const nueva_fila = {
				...fila,
				pivot: { ...pivot, use_provider_margin: true },
			}
			if (index !== -1) {
				filas[index] = nueva_fila
			} else {
				filas.push(nueva_fila)
			}
			hubo_cambios = true
		}
	})
	return hubo_cambios ? { ...article, price_types: filas } : article
}
