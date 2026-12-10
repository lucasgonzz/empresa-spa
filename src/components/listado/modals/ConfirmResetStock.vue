<template>
    <confirm
    @resetStock="resetStock"
    not_show_delete_text
    :text="confirm_text"
    btn_text="Resetear"
    emit="resetStock"
    id="confirm-reset-stock"></confirm>
</template>
<script>
import listado_articles_source from '@/mixins/listado/listado_articles_source'
import {
	build_reset_request,
	counting_text,
	filtered_confirm_text,
	selection_confirm_text,
	should_send_filters,
} from '@/utils/stock_reset_request'

/** Id del modal de confirmación que abre el menú de «Resetear Stock a 0». */
const MODAL_ID = 'confirm-reset-stock'

export default {
	mixins: [listado_articles_source],
	components: {
		Confirm: () => import('@/common-vue/components/Confirm'),
	},
	data() {
		return {
			// Filtros activos con los que se abrió el modal en modo «todos los filtrados».
			active_filters: [],
			// Total real de artículos del filtro, que responde el back (null = todavía no se sabe).
			filtered_total: null,
			// true mientras se espera el total del back.
			counting: false,
		}
	},
	computed: {
		/**
		 * Origen guardado al abrir el modal desde el dropdown de filtrados o seleccionados.
		 *
		 * @return {boolean}
		 */
		use_filtered_source() {
			return this.remembered_options_from_filter()
		},
		/**
		 * true si hay que mandar los filtros al back (filtrados y la tabla recortada sólo por filtros de columna).
		 * Con el flag `filtered_without_filter_form` del store se usa el camino de siempre (ids de lo descargado).
		 *
		 * @return {boolean}
		 */
		send_filters() {
			let module_state = this.$store.state.article || {}
			return should_send_filters(this.use_filtered_source, module_state.filtered_without_filter_form)
		},
		/**
		 * Texto que muestra el modal: el de siempre sin filtros; en filtrados, "Contando…" y después el total real.
		 *
		 * @return {string}
		 */
		confirm_text() {
			if (!this.send_filters) {
				return selection_confirm_text
			}
			if (this.counting || this.filtered_total === null) {
				return counting_text
			}
			return filtered_confirm_text(this.filtered_total)
		},
	},
	mounted() {
		// bootstrap-vue avisa por $root cada vez que se abre un modal: se usa para pedir el total al abrir éste.
		this.$root.$on('bv::modal::show', this.on_modal_show)
	},
	beforeDestroy() {
		this.$root.$off('bv::modal::show', this.on_modal_show)
	},
	methods: {
		/**
		 * Al abrirse este modal con filtros de columna como único recorte, pide al back cuántos artículos coinciden
		 * con el filtro. Sin filtros activos avisa y cancela la apertura. Con selección o con la tabla recortada por
		 * algo que no viaja en los filtros no hace nada (se usan los ids de lo descargado).
		 *
		 * @param {Object} bv_event Evento de bootstrap-vue.
		 * @param {string} modal_id Id del modal que se abre.
		 * @return {void}
		 */
		on_modal_show(bv_event, modal_id) {
			if (modal_id !== MODAL_ID || !this.send_filters) {
				return
			}
			let self = this
			this.filtered_total = null
			this.active_filters = this.resolve_active_filters_for_export() || []
			if (!this.active_filters.length) {
				this.$toast.error('No hay filtros activos: aplicá un filtro para poner el stock en cero.')
				// Cancela la apertura del modal (y por las dudas lo cierra si ya estuviera visible).
				if (bv_event && typeof bv_event.preventDefault === 'function') {
					bv_event.preventDefault()
				}
				this.$bvModal.hide(MODAL_ID)
				return
			}

			this.counting = true
			this.$store.commit('auth/setMessage', 'Contando los artículos filtrados')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('article/reset-stock/to-0/filtrados/contar', {
				filters: this.active_filters,
			})
			.then(res => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.counting = false
				self.filtered_total = Number(res.data.total) || 0
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.counting = false
				self.$toast.error(self.error_message(err))
				self.$bvModal.hide(MODAL_ID)
			})
		},
		/**
		 * Resetea stock a 0: con filtros de columna como único recorte manda los filtros y el back trabaja en segundo
		 * plano; en cualquier otro caso (selección manual o tabla recortada por buscador/sucursal) manda los ids de
		 * lo que resuelve resolve_articles(), como siempre.
		 *
		 * @return {void}
		 */
		resetStock() {
			if (this.send_filters) {
				this.reset_filtered()
				return
			}
			this.reset_selected()
		},
		/**
		 * Manda los filtros al back para poner en cero TODOS los artículos filtrados (no sólo los descargados).
		 * No usa resolve_articles() ni el aviso de «solo se tienen en cuenta los descargados».
		 *
		 * @return {void}
		 */
		reset_filtered() {
			let self = this
			let total = this.filtered_total
			let request = build_reset_request(true, this.active_filters, [])

			this.$store.commit('auth/setMessage', 'Iniciando el reseteo de stock')
			this.$store.commit('auth/setLoading', true)
			this.$api.post(request.url, request.body)
			.then(() => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success('Se está poniendo en cero el stock de ' + total + ' artículos. Podés seguir trabajando; te avisamos cuando termine.')
				self.$bvModal.hide(MODAL_ID)
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.error(self.error_message(err))
			})
		},
		/**
		 * Resetea el stock de los artículos seleccionados o descargados (ids, PUT, con el aviso de «sólo los descargados»
		 * de resolve_articles) y recarga cada uno.
		 *
		 * @return {void}
		 */
		reset_selected() {
			let self = this
			let articles = this.resolve_articles()
			if (!articles || !articles.length) {
				return
			}

			let ids = []
			articles.forEach(function (article) {
				ids.push(article.id)
			})

			let request = build_reset_request(false, [], ids)
			this.$store.commit('auth/setMessage', 'Reseteando el stock')
			this.$store.commit('auth/setLoading', true)
			this.$api.put(request.url, request.body)
			.then(() => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success('Stock reseteado')
				ids.forEach(id => {
					self.loadModel('article', id)
				})
			})
			.catch(err => {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.error('Hubo un error')
				self.$toast.error(err)
			})
		},
		/**
		 * Mensaje legible de un error de la API (el del back si lo trae: 409 y 422 explican qué pasó).
		 *
		 * @param {Object} err Error de axios.
		 * @return {string}
		 */
		error_message(err) {
			if (err && err.response && err.response.data && err.response.data.message) {
				return err.response.data.message
			}
			return 'Hubo un error'
		},
	}
}
</script>
