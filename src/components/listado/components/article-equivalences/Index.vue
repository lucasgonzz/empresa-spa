<template>
	<section aria-label="Equivalencias" class="article-equivalences">
		<!--
			Modal del equivalente: fuera de los v-if de carga de abajo, para que no se destruya mientras
			se recargan las equivalencias. No se monta dentro del propio modal (ver `in_equivalent_view_modal`).
		-->
		<article-view-modal
		v-if="!in_equivalent_view_modal"
		ref="view_modal"
		@opened="view_open = true"
		@saved="on_equivalent_saved"
		@closed="on_view_closed"></article-view-modal>
		<p v-if="!has_id" class="text-muted">Guardá el artículo para cargar equivalencias.</p>
		<p v-else-if="loading" class="text-muted" role="status">Cargando equivalencias…</p>
		<div v-else-if="load_failed" role="alert">
			<p class="mb-2">No se pudieron cargar las equivalencias.</p>
			<b-button size="sm" variant="outline-primary" @click="load_equivalences">Reintentar</b-button>
		</div>
		<div v-else>
			<p v-if="request_error" class="text-danger small" role="alert">{{ request_error }}</p>
			<reference-codes
				:reference_codes="reference_codes"
				:can_edit="can_edit"
				@add="add_code"
				@remove="remove_code"></reference-codes>
			<equivalent-articles
				:equivalents="equivalents"
				:model="model"
				:can_edit="can_edit"
				:same_article_warning="same_article_warning"
				@view="open_view"
				@add="add_equivalent"
				@remove="remove_equivalent"></equivalent-articles>
		</div>
	</section>
</template>
<script>
/**
 * Orquestador del bloque de equivalencias de la ficha del artículo.
 *
 * Es el único que llama a la API (contrato PLAN §2.7). Los sub-componentes son de presentación y
 * emiten eventos. Las equivalencias salen de los códigos de referencia compartidos entre artículos.
 */
export default {
	/* true si este bloque vive dentro del modal de un equivalente (no se anida otro modal igual). */
	inject: {
		in_equivalent_view_modal: {
			default: false,
		},
	},
	components: {
		ArticleViewModal: () => import('@/components/listado/components/article-equivalences/ArticleViewModal'),
		ReferenceCodes: () => import('@/components/listado/components/article-equivalences/ReferenceCodes'),
		EquivalentArticles: () => import('@/components/listado/components/article-equivalences/EquivalentArticles'),
	},
	props: {
		/* Artículo que se está editando (sin id mientras es un alta). */
		model: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			/* Códigos de referencia del artículo: [{id, code, source}]. */
			reference_codes: [],
			/* Artículos equivalentes: [{article_id, name, brand, provider_code, final_price, stock, shared_codes}]. */
			equivalents: [],
			/* Lectura inicial en curso. */
			loading: false,
			/* La lectura inicial falló (API anterior o sin red): se ofrece reintentar. */
			load_failed: false,
			/* Se intentó equivaler un artículo consigo mismo: aviso sin llamar a la API. */
			same_article_warning: false,
			/* Mensaje de la última escritura rechazada por la API (422). */
			request_error: '',
			/* Descarta respuestas tardías de otro artículo. */
			load_version: 0,
			/*
			 * El modal del equivalente está abierto: mientras tanto el store de artículo tiene el
			 * equivalente (cambia `model.id`) y no hay que recargar las equivalencias del padre.
			 */
			view_open: false,
		}
	},
	computed: {
		/* Sólo un artículo ya guardado puede tener equivalencias. */
		has_id() {
			return Boolean(this.model && this.model.id)
		},
		/* Los botones de edición los ve sólo quien puede actualizar artículos. */
		can_edit() {
			return this.can('article.update')
		},
	},
	watch: {
		'model.id': {
			immediate: true,
			/* Vuelve a leer al cambiar de artículo (o cuando el alta recibe su id). */
			handler() {
				if (this.view_open) {
					return
				}
				this.load_equivalences()
			},
		},
	},
	/* Una respuesta tardía no debe tocar el componente destruido. */
	beforeDestroy() {
		this.load_version++
	},
	methods: {
		/**
		 * Prende el indicador global de carga.
		 *
		 * @param {string} message Qué se está haciendo.
		 */
		start_loading(message) {
			this.$store.commit('auth/setMessage', message)
			this.$store.commit('auth/setLoading', true)
		},
		/* Apaga el indicador global (se llama en .then y en .catch). */
		stop_loading() {
			this.$store.commit('auth/setLoading', false)
			this.$store.commit('auth/setMessage', '')
		},
		/**
		 * Copia a la pantalla el payload {reference_codes, equivalents} que devuelve la API.
		 *
		 * @param {Object} data Respuesta de la API.
		 */
		apply_payload(data) {
			this.reference_codes = Array.isArray(data && data.reference_codes) ? data.reference_codes : []
			this.equivalents = Array.isArray(data && data.equivalents) ? data.equivalents : []
		},
		/**
		 * Abre el modal del equivalente (usa el modelo completo del payload o lo pide a la API).
		 *
		 * @param {Object} item Equivalente de la tabla.
		 */
		open_view(item) {
			if (this.$refs.view_modal) {
				this.$refs.view_modal.open(item.article, item.article_id)
			}
		},
		/**
		 * Se guardó el equivalente: actualiza su fila de inmediato con el modelo guardado.
		 *
		 * @param {Object} model Modelo guardado.
		 */
		on_equivalent_saved(model) {
			const item = this.equivalents.find(candidate => Number(candidate.article_id) === Number(model.id))
			if (item) {
				this.$set(item, 'article', JSON.parse(JSON.stringify(model)))
			}
		},
		/**
		 * El modal del equivalente se cerró y el store ya tiene otra vez el artículo del padre.
		 * Se libera el bloqueo del watcher recién después de que éste corrió, y si se guardó algo se
		 * refresca la lista en silencio (sin el flag `loading`, que destruiría la tabla).
		 *
		 * @param {boolean} saved Se guardó algo en el modal.
		 */
		on_view_closed(saved) {
			const self = this
			this.$nextTick(function () {
				self.view_open = false
				if (saved) {
					self.refresh_equivalences_silently()
				}
			})
		},
		/**
		 * Vuelve a leer las equivalencias sin tocar `loading` ni el indicador global.
		 *
		 * @returns {Promise|undefined}
		 */
		refresh_equivalences_silently() {
			if (!this.has_id) {
				return
			}
			const version = ++this.load_version
			return this.$api.get('article/' + this.model.id + '/equivalences', { skip_global_error_event: true })
				.then(({ data }) => {
					if (version === this.load_version) {
						this.apply_payload(data)
					}
				})
				.catch(() => {})
		},
		/**
		 * Lee códigos y equivalentes del artículo (GET article/{id}/equivalences).
		 *
		 * @returns {Promise|undefined}
		 */
		load_equivalences() {
			if (!this.has_id) {
				return
			}

			const version = ++this.load_version
			this.loading = true
			this.load_failed = false
			this.request_error = ''
			this.start_loading('Cargando equivalencias')
			return this.$api.get('article/' + this.model.id + '/equivalences', { skip_global_error_event: true })
				.then(({ data }) => {
					this.stop_loading()
					if (version !== this.load_version) {
						return
					}
					this.apply_payload(data)
					this.loading = false
				})
				.catch(() => {
					this.stop_loading()
					if (version === this.load_version) {
						this.loading = false
						this.load_failed = true
					}
				})
		},
		/**
		 * Ejecuta una escritura y refresca con el payload de la respuesta.
		 *
		 * @param {string} message Texto del indicador global.
		 * @param {Function} request Función que devuelve la promesa de la API.
		 * @returns {Promise}
		 */
		write(message, request) {
			this.request_error = ''
			this.start_loading(message)
			return request()
				.then(({ data }) => {
					this.stop_loading()
					this.apply_payload(data)
				})
				.catch(error => {
					this.stop_loading()
					const response = error && error.response && error.response.data
					this.request_error = (response && response.message) || 'No se pudo guardar el cambio.'
				})
		},
		/**
		 * Agrega un código de referencia al artículo.
		 *
		 * @param {string} code Código como lo escribió el usuario.
		 * @returns {Promise|undefined}
		 */
		add_code(code) {
			if (!this.has_id || !String(code || '').trim()) {
				return
			}
			return this.write('Agregando código de referencia', () =>
				this.$api.post('article/' + this.model.id + '/reference-codes', { code: code }, { skip_global_error_event: true }))
		},
		/**
		 * Quita un código de referencia del artículo.
		 *
		 * @param {number} code_id Id del código.
		 * @returns {Promise|undefined}
		 */
		remove_code(code_id) {
			if (!this.has_id) {
				return
			}
			return this.write('Quitando código de referencia', () =>
				this.$api.delete('article/' + this.model.id + '/reference-codes/' + code_id, { skip_global_error_event: true }))
		},
		/**
		 * Vincula otro artículo como equivalente. Elegir el mismo artículo no llama a la API.
		 *
		 * @param {number} article_id Artículo a vincular.
		 * @param {number} [reference_code_id] Código propio a compartir (opcional).
		 * @returns {Promise|undefined}
		 */
		add_equivalent(article_id, reference_code_id) {
			if (!this.has_id) {
				return
			}
			this.same_article_warning = false
			if (Number(article_id) === Number(this.model.id)) {
				this.same_article_warning = true
				return
			}

			const body = { article_id: article_id }
			if (reference_code_id) {
				body.reference_code_id = reference_code_id
			}
			return this.write('Vinculando equivalente', () =>
				this.$api.post('article/' + this.model.id + '/equivalents', body, { skip_global_error_event: true }))
		},
		/**
		 * Desvincula un artículo equivalente.
		 *
		 * @param {number} other_id Artículo a desvincular.
		 * @returns {Promise|undefined}
		 */
		remove_equivalent(other_id) {
			if (!this.has_id) {
				return
			}
			return this.write('Quitando equivalente', () =>
				this.$api.delete('article/' + this.model.id + '/equivalents/' + other_id, { skip_global_error_event: true }))
		},
	},
}
</script>
