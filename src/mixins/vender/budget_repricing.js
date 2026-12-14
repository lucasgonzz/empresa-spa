import vender_set_total from '@/mixins/vender_set_total'
import article_price_range from '@/mixins/vender/article_price_range'
import {
	repricing_request_rows,
	apply_repricing,
	summarize_repricing,
} from '@/utils/budget_repricing'

/**
 * Acción «Recalcular precios» de un presupuesto reabierto en VENDER (misión soporte-t205-m62).
 *
 * Pide al catálogo los artículos vigentes de los renglones guardados, los re-arma como si se agregaran
 * ahora (utils/budget_repricing.js), pone la lista elegida y recalcula con setTotal(). Nada se guarda: el
 * presupuesto original (el del listado) no se muta y se puede deshacer hasta «Guardar presupuesto».
 */
export default {
	mixins: [vender_set_total, article_price_range],
	data() {
		return {
			// Foto de antes de aplicar: {items (mismo arreglo), price_type, total}. null si no hay nada que deshacer.
			repricing_snapshot: null,
			// Resultado para mostrar: filas con antes/ahora, conteos y totales. null hasta aplicar.
			repricing_summary: null,
		}
	},
	methods: {
		/**
		 * Re-precia los artículos guardados del presupuesto con la lista indicada.
		 *
		 * @param {Object} price_type Lista de precios elegida ({id, name}).
		 * @returns {void}
		 */
		reprice_budget(price_type) {
			let self = this
			let store_state = this.$store.state.vender
			let items_before = store_state.items

			// Foto para deshacer: el mismo arreglo (mismas referencias), la lista y el total de antes.
			let snapshot = {
				items: items_before,
				price_type: store_state.price_type,
				total: store_state.total,
			}

			// Precio de cada renglón antes de aplicar (por índice).
			let prices_before = []
			items_before.forEach(item => {
				prices_before.push(item.price_vender)
			})

			let request_rows = repricing_request_rows(items_before)

			// Sin artículos guardados que pedir no hay red: sólo se pone la lista y se recalcula.
			if (!request_rows.length) {
				this.apply_budget_repricing(snapshot, price_type, [], prices_before)
				return
			}

			this.$store.commit('auth/setMessage', 'Trayendo los precios vigentes de la lista')
			this.$store.commit('auth/setLoading', true)

			this.$api.post('vender/articulos-para-recalcular-precios', { renglones: request_rows })
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')

				self.apply_budget_repricing(snapshot, price_type, res.data.renglones, prices_before)
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')

				/*
					Si el back mandó un mensaje (422) o fue un corte de red, ya lo muestra el handler global
					de main.js: acá no se duplica. En los demás casos (p. ej. API vieja con 404) se avisa.
					No se toca nada del presupuesto.
				*/
				let hay_mensaje_del_back = Boolean(err && err.response && err.response.data && err.response.data.message)
				let es_corte_de_red = Boolean(err && err.isAxiosError && !err.response)

				if (!hay_mensaje_del_back && !es_corte_de_red) {
					self.$toast.error('No se pudieron traer los precios vigentes. El presupuesto no cambió.')
				}
			})
		},
		/**
		 * Aplica la respuesta del catálogo: renglones nuevos, lista, recálculo y resumen.
		 *
		 * @param {Object} snapshot Foto de antes ({items, price_type, total}).
		 * @param {Object} price_type Lista elegida.
		 * @param {Object[]} response_rows Campo `renglones` de la API.
		 * @param {Array} prices_before price_vender de cada renglón antes.
		 * @returns {void}
		 */
		apply_budget_repricing(snapshot, price_type, response_rows, prices_before) {
			let result = apply_repricing(snapshot.items, response_rows)

			// La oferta por cantidad se resuelve igual que al agregar un artículo (add_item_to_sale).
			let new_items = []
			result.items.forEach((item, index) => {
				// Sólo los renglones re-armados (objeto nuevo) pasan por la oferta; el resto queda igual.
				new_items.push(item === snapshot.items[index] ? item : this.check_price_range(item))
			})

			this.$store.commit('vender/setPriceType', price_type)
			this.$store.commit('vender/setItems', new_items)
			this.setTotal()

			let prices_after = []
			this.$store.state.vender.items.forEach(item => {
				prices_after.push(item.price_vender)
			})

			this.repricing_snapshot = snapshot
			this.repricing_summary = summarize_repricing(
				result.rows,
				prices_before,
				prices_after,
				snapshot.total,
				this.$store.state.vender.total
			)
		},
		/**
		 * Deshace la acción: vuelven los mismos renglones, la lista y el total de antes.
		 *
		 * @returns {void}
		 */
		undo_budget_repricing() {
			if (!this.repricing_snapshot) {
				return
			}

			this.$store.commit('vender/setItems', this.repricing_snapshot.items)
			this.$store.commit('vender/setPriceType', this.repricing_snapshot.price_type)
			this.setTotal()

			this.repricing_snapshot = null
			this.repricing_summary = null
		},
	},
}
