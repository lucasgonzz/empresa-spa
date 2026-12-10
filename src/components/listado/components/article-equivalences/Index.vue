<template>
	<section aria-label="Equivalencias" class="article-equivalences">
		<h6 class="mb-2">Equivalencias</h6>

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
	components: {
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
