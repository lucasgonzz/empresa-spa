<template>
	<!--
		«Videos para anuncios» del Asistente (misión meta-campanas-agente, etapa E4). Sólo lo ve el dueño.

		Orquestador: arma el layout y reparte el trabajo. No sube ni dibuja filas:
		  - SubidaDeVideo.vue: elegir el archivo crudo, la etapa y el guion, la barra de progreso y retomar una subida cortada.
		  - ListaDeVideos.vue: los videos ya subidos con su estado y, cuando Lucas devuelve el editado, la vista previa.

		La lista se pide a empresa-api (GET api/meta-videos) al abrir y cada vez que termina una subida. Mientras algún video
		está en el circuito de edición (subiendo, en cola o editando) se vuelve a pedir cada 30 segundos, para que el
		«Listo» aparezca solo sin tener que cerrar y abrir la pantalla.
	-->
	<section class="videos-anuncios" aria-label="Videos para anuncios">
		<header class="videos-anuncios__cabecera">
			<div>
				<h2>Videos para anuncios</h2>
				<p>Subí el video crudo, lo editamos y vuelve acá listo para usarlo en un anuncio o publicarlo.</p>
			</div>
			<button type="button" class="videos-anuncios__volver" @click="$emit('cerrar')">Volver al chat</button>
		</header>

		<p v-if="no_disponible" class="videos-anuncios__aviso" role="status">La subida de videos todavía no está disponible.</p>
		<template v-else>
			<subida-de-video :retomar_video="video_a_retomar" @subido="al_terminar_la_subida" @no-disponible="no_disponible = true"></subida-de-video>
			<lista-de-videos
			:videos="videos"
			:cargando="cargando"
			:error="error"
			@actualizar="cargar_videos"
			@retomar="retomar"></lista-de-videos>
		</template>
	</section>
</template>

<script>
import SubidaDeVideo from '@/components/asistente-ia/videos/SubidaDeVideo'
import ListaDeVideos from '@/components/asistente-ia/videos/ListaDeVideos'

// Cada cuántos milisegundos se vuelve a pedir la lista mientras hay videos en el circuito de edición.
const REFRESCO_MS = 30000

// Estados en los que el video todavía puede cambiar solo (el admin lo avanza).
const ESTADOS_EN_CURSO = ['subiendo', 'en_cola', 'editando']

export default {
	components: { SubidaDeVideo, ListaDeVideos },
	data() {
		return {
			// Los videos del dueño, tal cual los devuelve empresa-api.
			videos: [],
			// true mientras se pide la lista.
			cargando: false,
			// Mensaje si no se pudo pedir la lista ('' = sin error).
			error: '',
			// true si el servidor responde 503: el admin todavía no tiene la subida (se muestra el aviso en vez de la pantalla).
			no_disponible: false,
			// Video cuya subida se quiere retomar (lo elige la persona en la lista; la subida le pide el mismo archivo).
			video_a_retomar: null,
			// Temporizador del refresco automático.
			temporizador: null,
		}
	},
	created() {
		this.cargar_videos()
	},
	beforeDestroy() {
		clearTimeout(this.temporizador)
	},
	methods: {
		/**
		 * Pide la lista de videos a empresa-api y programa el próximo refresco si algún video sigue en curso.
		 *
		 * @param {Boolean} [silencioso=false] true en los refrescos automáticos: no tapa la pantalla con el cargando global.
		 * @returns {void}
		 */
		cargar_videos(silencioso) {
			let self = this
			clearTimeout(this.temporizador)
			if (silencioso !== true) {
				this.$store.commit('auth/setMessage', 'Cargando tus videos')
				this.$store.commit('auth/setLoading', true)
			}
			this.cargando = true
			this.$axios.get('/api/meta-videos', { skip_global_error_event: true, skip_navigation_cancel: true })
				.then(res => {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.cargando = false
					self.error = ''
					self.videos = self.normalizar_lista(res.data)
					self.completar_avance_de_subidas()
					self.programar_refresco()
				})
				.catch(error => {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.cargando = false
					if (error && error.response && error.response.status === 503) {
						self.no_disponible = true
						return
					}
					self.error = 'No pudimos cargar tus videos.'
				})
		},
		/**
		 * La lista puede venir como arreglo, como `{ models }` o como `{ videos }`: se deja siempre un arreglo.
		 *
		 * @param {Object|Array} datos Cuerpo de la respuesta.
		 * @returns {Array}
		 */
		normalizar_lista(datos) {
			if (Array.isArray(datos)) return datos
			if (datos && Array.isArray(datos.models)) return datos.models
			if (datos && Array.isArray(datos.videos)) return datos.videos
			if (datos && Array.isArray(datos.data)) return datos.data
			return []
		},
		/**
		 * La lista no trae las partes que ya recibió el servidor: para los videos que siguen `subiendo` se pide el
		 * detalle (GET api/meta-videos/{uuid}) y se completa la fila, así la barra muestra el avance real.
		 *
		 * @returns {void}
		 */
		completar_avance_de_subidas() {
			let self = this
			this.videos.forEach((video, posicion) => {
				if (video.estado !== 'subiendo') return
				this.$axios.get('/api/meta-videos/' + video.uuid, { skip_global_error_event: true, skip_navigation_cancel: true })
					.then(res => {
						const detalle = res.data || {}
						const fila_actual = self.videos[posicion]
						if (!fila_actual || fila_actual.uuid !== video.uuid || !Array.isArray(detalle.partes_recibidas)) return
						self.$set(self.videos, posicion, Object.assign({}, fila_actual, { partes_recibidas: detalle.partes_recibidas, partes_totales: detalle.partes_totales || fila_actual.partes_totales }))
					})
					.catch(() => {})
			})
		},
		/**
		 * Vuelve a pedir la lista en 30 segundos si algún video sigue en el circuito de edición.
		 *
		 * @returns {void}
		 */
		programar_refresco() {
			let self = this
			const hay_en_curso = this.videos.some(video => ESTADOS_EN_CURSO.indexOf(video.estado) !== -1)
			if (hay_en_curso) {
				this.temporizador = setTimeout(() => self.cargar_videos(true), REFRESCO_MS)
			}
		},
		/**
		 * Termina una subida: se actualiza la lista y se limpia el video que se estaba retomando.
		 *
		 * @returns {void}
		 */
		al_terminar_la_subida() {
			this.video_a_retomar = null
			this.cargar_videos(true)
		},
		/**
		 * La persona tocó «Retomar» en una fila: la subida le pide volver a elegir ese mismo archivo.
		 *
		 * @param {Object} video Fila de la lista.
		 * @returns {void}
		 */
		retomar(video) {
			this.video_a_retomar = video
		},
	},
}
</script>

<style lang="sass" scoped>
.videos-anuncios
	flex: 1
	min-height: 0
	overflow-y: auto
	box-sizing: border-box
	padding: 16px
	display: flex
	flex-direction: column
	gap: 16px
	color: var(--ia-texto)
	&__cabecera
		display: flex
		align-items: flex-start
		justify-content: space-between
		flex-wrap: wrap
		gap: 8px 16px
		h2
			margin: 12px 0 4px
			font-size: 1.1rem
			font-weight: 700
		p
			margin: 0
			color: var(--ia-texto-2)
			font-size: .85rem
	&__volver
		padding: 0
		border: 0
		background: transparent
		color: var(--ia-primario)
		font-size: .85rem
	&__aviso
		margin: 0
		padding: 12px
		border-radius: 12px
		background: var(--ia-bg-sutil)
		color: var(--ia-texto-2)
</style>
