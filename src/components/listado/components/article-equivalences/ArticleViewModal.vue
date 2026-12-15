<template>
	<!--
		Modal del artículo equivalente. Se monta siempre (nunca dentro de un v-if de carga) para que no se
		destruya mientras se recargan las equivalencias. El modal genérico de common-vue sólo se dibuja
		cuando ya hay un artículo para mostrar.
	-->
	<div class="article-view-modal">
		<model-component
		v-if="modal_ready"
		model_name="article"
		:modal_id="modal_id"
		:show_btn_delete="false"
		:show_btn_pdf="false"
		check_permissions
		@modelSaved="on_model_saved"></model-component>
	</div>
</template>
<script>
import ModelComponent from '@/common-vue/components/model/Index'

/** Id propio del b-modal: nunca 'article' a secas, porque la ficha del padre ya usa ese id. */
const MODAL_ID = 'article-equivalent-view'

/**
 * Modal para ver y editar un artículo equivalente sin salir de la ficha del artículo padre.
 *
 * 🔴 POR QUÉ SE INTERCAMBIA EL STORE. Más de 35 componentes de la ficha de artículo (nombre, stock,
 * precios, listas, variantes...) leen `$store.state.article.model` en vez del modelo que reciben, así que
 * `model_prop` del modal genérico mostraría y editaría el artículo PADRE. Por eso, al abrir, se hace
 * `article/setModel` con una copia del equivalente y, al cerrar, se devuelve al store la MISMA referencia
 * que tenía el padre (con sus ediciones sin guardar). `article/setModel` sólo asigna `state.model` cuando
 * `properties` viene vacío, así que ese es todo el estado que hay que restaurar.
 *
 * 🔴 LISTENER `article:save-retry`. El modal genérico escucha `$root` `article:save-retry` y la ficha del
 * padre también: ante un reintento tras un 422 con ese evento, se guardarían los dos formularios. Es un
 * caso raro (sólo pantallas que emiten `article:save-error`); no se toca common-vue.
 *
 * Eventos: `opened` (ya se intercambió el store: el padre no debe recargar), `closed` (ya se restauró el
 * store) y `saved` (se guardó el equivalente; payload: modelo guardado).
 */
export default {
	components: {
		ModelComponent,
	},
	/* Marca para que la ficha del equivalente (que trae su propio bloque de equivalencias) no monte otro modal igual. */
	provide() {
		return {
			in_equivalent_view_modal: true,
		}
	},
	data() {
		return {
			modal_id: MODAL_ID,
			/* El modal genérico ya se puede dibujar. */
			modal_ready: false,
			/* Hay una apertura en curso (evita dos clics seguidos). */
			opening: false,
			/* Modelo del padre que estaba en el store antes del intercambio (se devuelve al cerrar). */
			original_model: null,
			/* El store tiene el equivalente en vez del padre. */
			swapped: false,
			/* Se guardó algo mientras estuvo abierto. */
			saved_something: false,
		}
	},
	mounted() {
		this.$root.$on('bv::modal::hidden', this.on_modal_hidden)
	},
	beforeDestroy() {
		this.$root.$off('bv::modal::hidden', this.on_modal_hidden)
		// Si el componente se destruye con el modal abierto, no se deja el equivalente en el store.
		this.restore_store()
	},
	methods: {
		/**
		 * Abre el modal con un artículo equivalente.
		 *
		 * @param {Object|null} article Modelo completo si la API ya lo trajo (puede ser null).
		 * @param {number} article_id Id del artículo, para pedirlo si `article` no vino.
		 * @returns {Promise|undefined}
		 */
		open(article, article_id) {
			if (this.opening || this.swapped) {
				return
			}
			if (article && article.id) {
				this.show_article(article)
				return
			}
			let self = this
			this.opening = true
			this.$store.commit('auth/setMessage', 'Cargando artículo')
			this.$store.commit('auth/setLoading', true)
			return this.$api.get('article/' + article_id)
				.then(function (res) {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.opening = false
					self.show_article(res.data.model)
				})
				.catch(function (err) {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.opening = false
					console.log(err)
					self.$toast.error('No pudimos abrir este artículo')
				})
		},
		/**
		 * Verifica el dueño, intercambia el modelo del store y muestra el modal.
		 *
		 * @param {Object} article Modelo completo del equivalente.
		 */
		show_article(article) {
			if (!article || !article.id || !this.is_from_owner(article)) {
				this.$toast.error('No pudimos abrir este artículo')
				return
			}
			let self = this
			this.saved_something = false
			// Primero se avisa al padre (no debe recargar equivalencias al cambiar su modelo).
			this.$emit('opened')
			// Referencia original, no copia: conserva lo que el usuario tenía sin guardar.
			this.original_model = this.$store.state.article.model
			this.swapped = true
			// Copia profunda: lo que se edita acá no toca la fila de la tabla hasta guardar.
			this.$store.commit('article/setModel', { model: JSON.parse(JSON.stringify(article)), properties: [] })
			this.modal_ready = true
			this.$nextTick(function () {
				self.$bvModal.show(MODAL_ID)
			})
		},
		/**
		 * `GET article/{id}` no scopea por dueño: se verifica acá, como AbrirArticuloDesdeInforme.
		 *
		 * @param {Object} article
		 * @returns {boolean}
		 */
		is_from_owner(article) {
			let auth_user = this.$store.state.auth.user
			if (!auth_user) {
				return false
			}
			let owner_id = auth_user.owner ? auth_user.owner.id : auth_user.id
			return !!owner_id && article.user_id == owner_id
		},
		/**
		 * Devuelve al store el modelo original del padre (si estaba intercambiado).
		 */
		restore_store() {
			if (!this.swapped) {
				return
			}
			this.swapped = false
			if (this.original_model) {
				this.$store.commit('article/setModel', { model: this.original_model, properties: [] })
			}
			this.original_model = null
		},
		/**
		 * Al cerrarse el b-modal propio: restaura el store y avisa al padre.
		 *
		 * @param {Object} bv_event Evento de bootstrap-vue.
		 * @param {string} modal_id Id del modal que se cerró.
		 */
		on_modal_hidden(bv_event, modal_id) {
			if (modal_id !== MODAL_ID) {
				return
			}
			this.restore_store()
			this.modal_ready = false
			let saved = this.saved_something
			this.saved_something = false
			let self = this
			// Después del commit, para que el padre vea el modelo original cuando se libera su bloqueo.
			this.$nextTick(function () {
				self.$emit('closed', saved)
			})
		},
		/**
		 * El modal guardó el equivalente.
		 *
		 * @param {Object} model Modelo guardado.
		 */
		on_model_saved(model) {
			this.saved_something = true
			this.$emit('saved', model)
		},
	},
}
</script>
