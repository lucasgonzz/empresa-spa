/**
 * Reglas puras (sin Vue ni store) de «Recalcular precios» al editar una VENTA que vino de un pedido web
 * (misión soporte-t205-m68, ticket #205). Reutiliza el mecanismo de presupuestos de la m62
 * (utils/budget_repricing.js) sin modificar su comportamiento.
 *
 * Diferencia central con el presupuesto: acá un renglón que no tiene precio comprobable en la lista
 * elegida BLOQUEA todo el cambio (estado 'blocked') en vez de conservarse, porque una venta registrada
 * impacta la cuenta corriente y un renglón a otra lista dentro de la venta sería un cambio parcial. La
 * regla de «precio comprobable» la decide el SERVIDOR (campo `precio_en_lista` de la respuesta): acá no
 * se duplica.
 */
import { classify_row, build_repriced_row } from '@/utils/budget_repricing'

/**
 * Textos (en español, se muestran tal cual) de por qué un renglón bloquea el cambio de lista.
 *
 * @type {Object<string, string>}
 */
const SALE_REASONS = {
	sin_precio: 'No tiene precio en esta lista: cargáselo o sacalo de la venta.',
	articulo_no_encontrado: 'El artículo ya no está en el catálogo: sacalo de la venta.',
	variante_no_encontrada: 'La variante ya no existe: sacala de la venta.',
	combo: 'Los combos no se pasan de lista: sacalo de la venta, aplicá la lista y volvé a agregarlo.',
}

/**
 * Textos de los renglones que se conservan sin bloquear.
 *
 * @type {Object<string, string>}
 */
const KEPT_REASONS = {
	custom_price: 'Tiene un precio escrito a mano: se conservó.',
	multiple_prices: 'Tiene varios precios escritos a mano: se conservaron.',
	service: 'Sin precio de lista: se conserva.',
	promotion: 'Sin precio de lista: se conserva.',
}

/**
 * Tipos de renglón que se consultan al servidor (todos los de artículo).
 *
 * @type {string[]}
 */
const REQUESTED_KINDS = ['saved_article', 'new_article', 'custom_price', 'multiple_prices']

/**
 * Indica si la acción está disponible: sólo editando una venta ya guardada que viene de un pedido web, que
 * se puede editar y cuando el usuario puede cambiar la lista. No hay presupuesto de por medio (ése es el
 * modo de la m62).
 *
 * @param {Object} context
 * @param {Object|null} context.budget Presupuesto abierto en VENDER (debe ser null/undefined).
 * @param {boolean} context.editando_venta_previa true si se edita una venta ya guardada.
 * @param {Object|null} context.previus_sale Venta guardada que se edita (trae `order_id`).
 * @param {boolean} context.sale_is_editable true si la venta admite edición (regla de «Actualizar venta»).
 * @param {boolean} context.list_locked true si el usuario tiene prohibido cambiar la lista.
 * @returns {boolean}
 */
export function sale_repricing_available({ budget, editando_venta_previa, previus_sale, sale_is_editable, list_locked }) {
	if (budget || !editando_venta_previa) {
		return false
	}

	if (!previus_sale || !previus_sale.id) {
		return false
	}

	// order_id puede llegar como texto desde la base: sólo cuenta un pedido real (> 0).
	if (!(Number(previus_sale.order_id) > 0)) {
		return false
	}

	return Boolean(sale_is_editable) && !list_locked
}

/**
 * Renglones que hay que pedir al servidor: todos los de artículo (guardados, nuevos y con precio a mano o
 * varios precios), en el orden del remito. Se piden todos porque el servidor exige precio en la lista en
 * cada renglón de artículo.
 *
 * @param {Object[]} items Renglones del remito.
 * @returns {Array<{article_id: number, article_variant_id: number}>}
 */
export function sale_repricing_request_rows(items) {
	let request_rows = []

	items.forEach(item => {
		if (REQUESTED_KINDS.includes(classify_row(item))) {
			request_rows.push({
				article_id: item.id,
				// La variante viaja como número: puede venir como texto o sólo como is_variant + variant_id.
				article_variant_id: Number(item.article_variant_id || (item.is_variant ? item.variant_id : 0) || 0),
			})
		}
	})

	return request_rows
}

/**
 * Aplica la respuesta del servidor a los renglones de la venta, con la tabla del plan (§2.3).
 *
 * @param {Object[]} items Renglones actuales (no se modifica el arreglo ni los renglones).
 * @param {Object[]} response_rows Campo `renglones` de la API, una entrada por cada renglón de
 *        sale_repricing_request_rows y en el mismo orden: {article_id, article_variant_id, articulo, motivo,
 *        precio_en_lista}.
 * @returns {{items: Object[], rows: Object[], blocked_count: number}} `items` es un arreglo NUEVO (los
 *          renglones que no se re-arman quedan como el mismo objeto); `rows` tiene una entrada por renglón:
 *          {index, name, variant_description, amount, kind, status ('repriced'|'kept'|'review'|'blocked'),
 *          reason}.
 */
export function apply_sale_repricing(items, response_rows) {
	let new_items = []
	let rows = []
	let blocked_count = 0
	// Posición de la próxima entrada de la respuesta a consumir.
	let response_index = 0

	items.forEach((item, index) => {
		let kind = classify_row(item)
		let status = 'kept'
		let reason = ''
		let result_item = item

		if (REQUESTED_KINDS.includes(kind)) {
			let response = response_rows[response_index]
			response_index++

			// Sin respuesta, con motivo o sin precio comprobable en la lista: se bloquea todo el cambio.
			if (!response || response.motivo || response.precio_en_lista !== true) {
				status = 'blocked'
				reason = SALE_REASONS[response && response.motivo] || SALE_REASONS.sin_precio
			} else if (kind == 'saved_article') {
				result_item = build_repriced_row(item, response.articulo)
				status = 'repriced'
			} else if (kind == 'new_article') {
				// Agregado en esta edición: ya se precia con la lista elegida.
				status = 'repriced'
			} else {
				// Precio a mano o varios precios: se conserva y se marca para revisar.
				status = 'review'
				reason = KEPT_REASONS[kind]
			}
		} else if (kind == 'combo') {
			// En Vender el combo se precia por lista y acá no se puede re-preciar: bloquea.
			status = 'blocked'
			reason = SALE_REASONS.combo
		} else {
			// service / promotion: no tienen precio de lista.
			reason = KEPT_REASONS[kind]
		}

		if (status == 'blocked') {
			blocked_count++
		}

		new_items.push(result_item)
		rows.push({
			index: index,
			name: item.name,
			// Nombre de la variante del renglón (vacío si no tiene), para distinguirla en la tabla del resultado.
			variant_description: item.variant_description || '',
			amount: item.amount,
			kind: kind,
			status: status,
			reason: reason,
		})
	})

	return { items: new_items, rows: rows, blocked_count: blocked_count }
}
