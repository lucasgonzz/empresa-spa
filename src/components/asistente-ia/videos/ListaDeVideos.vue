<template>
	<!--
		Lista de los videos del dueño (misión meta-campanas-agente, etapa E4): guion, estado, avance de la subida, retomar y,
		cuando el editado ya volvió, la vista previa con un <video> sobre la URL firmada que pide empresa-api (que la
		pide al admin: el editado no se copia al comercio). La URL vence a las 6 horas; si vence, se pide otra.
	-->
	<section class="lista-de-videos" aria-label="Tus videos">
		<div class="lista-de-videos__cabecera">
			<h3>Tus videos</h3>
			<button type="button" class="lista-de-videos__actualizar" :disabled="cargando" @click="$emit('actualizar')">Actualizar</button>
		</div>

		<p v-if="error" class="lista-de-videos__vacio" role="status">{{ error }}</p>
		<p v-else-if="cargando && !videos.length" class="lista-de-videos__vacio" role="status">Buscando tus videos…</p>
		<p v-else-if="!videos.length" class="lista-de-videos__vacio">Todavía no subiste ningún video. Cuando subas uno, lo vas a ver acá.</p>

		<ul v-else class="lista-de-videos__items">
			<li v-for="video in videos" :key="video.uuid" class="lista-de-videos__item">
				<div class="lista-de-videos__principal">
					<div class="lista-de-videos__titulo">
						<strong>{{ video.nombre_archivo }}</strong>
						<span class="lista-de-videos__estado" :class="'lista-de-videos__estado--' + video.estado">{{ etiqueta_de(video.estado) }}</span>
					</div>
					<small v-if="video.etapa || video.bytes">
						<template v-if="video.etapa">Etapa: {{ video.etapa }}</template>
						<template v-if="video.etapa && video.bytes"> · </template>
						<template v-if="video.bytes">{{ megas(video.bytes) }} MB</template>
					</small>
					<p v-if="texto_del_guion(video)" class="lista-de-videos__guion">{{ texto_del_guion(video) }}</p>
					<p v-if="video.estado === 'rechazado' && video.nota" class="lista-de-videos__nota">Motivo: {{ video.nota }}</p>

					<!-- Barra de progreso de lo que ya llegó al servidor, mientras el video está en la subida. -->
					<div v-if="video.estado === 'subiendo'" class="lista-de-videos__progreso">
						<progress max="100" :value="porcentaje_de(video)" :aria-label="'Avance de ' + video.nombre_archivo"></progress>
						<small>{{ porcentaje_de(video) }}% llegó al servidor</small>
					</div>
				</div>

				<div class="lista-de-videos__acciones">
					<b-button v-if="video.estado === 'subiendo'" size="sm" variant="outline-primary" @click="$emit('retomar', video)">
						Retomar
					</b-button>
					<b-button v-if="video.estado === 'abandonado'" size="sm" variant="outline-secondary" @click="$emit('retomar', video)">
						Empezar de nuevo
					</b-button>
					<b-button v-if="video.estado === 'editado'" size="sm" variant="primary" :disabled="(vistas[video.uuid] || {}).cargando" @click="ver_editado(video)">
						{{ (vistas[video.uuid] || {}).url ? 'Actualizar vista previa' : 'Ver video listo' }}
					</b-button>
				</div>

				<!-- Vista previa del editado: la URL firmada admite rangos, así que el navegador lo reproduce sin bajarlo entero. -->
				<div v-if="vistas[video.uuid] && vistas[video.uuid].url" class="lista-de-videos__vista">
					<video
					controls
					playsinline
					preload="metadata"
					:src="vistas[video.uuid].url"
					@error="vista_vencida(video)"></video>
				</div>
				<p v-if="vistas[video.uuid] && vistas[video.uuid].error" class="lista-de-videos__nota" role="status">{{ vistas[video.uuid].error }}</p>
			</li>
		</ul>
	</section>
</template>

<script>
// Etiqueta que ve la persona por cada estado que informa el admin.
const ETIQUETAS = {
	subiendo: 'Subiendo',
	en_cola: 'En cola de edición',
	editando: 'Editando',
	editado: 'Listo',
	rechazado: 'Rechazado',
	abandonado: 'Abandonado',
}

export default {
	props: {
		// Videos del dueño, tal cual los devuelve empresa-api.
		videos: {
			type: Array,
			default: () => [],
		},
		// true mientras Index.vue pide la lista.
		cargando: Boolean,
		// Mensaje si no se pudo cargar la lista ('' = sin error).
		error: {
			type: String,
			default: '',
		},
	},
	data() {
		return {
			// Vista previa por uuid: { url, cargando, error }. Se arma al tocar «Ver video listo».
			vistas: {},
		}
	},
	methods: {
		/**
		 * Texto del estado para la persona.
		 *
		 * @param {String} estado Estado del video.
		 * @returns {String}
		 */
		etiqueta_de(estado) {
			return ETIQUETAS[estado] || estado
		},
		/**
		 * El guion de la fila: empresa-api lo manda como objeto `{ id, titulo, texto, etapa }` (o null si no hay uno
		 * asociado); también se acepta un texto suelto.
		 *
		 * @param {Object} video Fila de la lista.
		 * @returns {String} Título del guion y su texto, o '' si no tiene.
		 */
		texto_del_guion(video) {
			const guion = video.guion
			if (!guion) return ''
			if (typeof guion === 'string') return guion
			return [guion.titulo, guion.texto].filter(parte => !!parte).join('\n')
		},
		/**
		 * Tamaño en MB con un decimal.
		 *
		 * @param {Number} bytes
		 * @returns {String}
		 */
		megas(bytes) {
			return (Number(bytes) / (1024 * 1024)).toFixed(1)
		},
		/**
		 * Porcentaje de partes que ya recibió el servidor (si la fila trae partes_recibidas y partes_totales).
		 *
		 * @param {Object} video Fila de la lista.
		 * @returns {Number} 0 a 100.
		 */
		porcentaje_de(video) {
			const recibidas = Array.isArray(video.partes_recibidas) ? video.partes_recibidas.length : Number(video.partes_recibidas) || 0
			const totales = Number(video.partes_totales) || 0
			return totales > 0 ? Math.min(100, Math.round((recibidas / totales) * 100)) : 0
		},
		/**
		 * Pide la URL firmada del editado y la deja lista para el <video>.
		 *
		 * @param {Object} video Fila de la lista (estado `editado`).
		 * @returns {void}
		 */
		ver_editado(video) {
			let self = this
			this.$set(this.vistas, video.uuid, { url: '', cargando: true, error: '' })
			this.$store.commit('auth/setMessage', 'Preparando la vista previa')
			this.$store.commit('auth/setLoading', true)
			this.$axios.post('/api/meta-videos/' + video.uuid + '/enlace', {}, { skip_global_error_event: true, skip_navigation_cancel: true })
				.then(res => {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					self.$set(self.vistas, video.uuid, { url: res.data && res.data.url ? res.data.url : '', cargando: false, error: res.data && res.data.url ? '' : 'No pudimos preparar la vista previa.' })
				})
				.catch(error => {
					self.$store.commit('auth/setLoading', false)
					self.$store.commit('auth/setMessage', '')
					const status = error && error.response ? error.response.status : 0
					const texto = status === 409 ? 'El video todavía no está listo.' : 'No pudimos preparar la vista previa. Probá de nuevo en un rato.'
					self.$set(self.vistas, video.uuid, { url: '', cargando: false, error: texto })
				})
		},
		/**
		 * El <video> no pudo leer la URL (venció a las 6 horas o se cortó): se pide una nueva.
		 *
		 * @param {Object} video Fila de la lista.
		 * @returns {void}
		 */
		vista_vencida(video) {
			const vista = this.vistas[video.uuid]
			if (vista && vista.url && !vista.cargando) this.ver_editado(video)
		},
	},
}
</script>

<style lang="sass" scoped>
.lista-de-videos
	display: flex
	flex-direction: column
	gap: 8px
	&__cabecera
		display: flex
		align-items: center
		justify-content: space-between
		gap: 8px
		h3
			margin: 0
			font-size: .95rem
			font-weight: 700
	&__actualizar
		padding: 0
		border: 0
		background: transparent
		color: var(--ia-primario)
		font-size: .85rem
		&:disabled
			opacity: .5
	&__vacio
		margin: 0
		padding: 12px
		border-radius: 12px
		background: var(--ia-bg-sutil)
		color: var(--ia-texto-2)
		font-size: .85rem
	&__items
		display: flex
		flex-direction: column
		gap: 8px
		margin: 0
		padding: 0
		list-style: none
	&__item
		display: flex
		flex-wrap: wrap
		align-items: flex-start
		justify-content: space-between
		gap: 8px 12px
		padding: 12px
		border: 1px solid var(--ia-borde)
		border-radius: 12px
		background: var(--ia-bg-elevado)
	&__principal
		display: flex
		flex-direction: column
		gap: 4px
		flex: 1 1 220px
		min-width: 0
		small
			color: var(--ia-texto-2)
	&__titulo
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 4px 8px
		strong
			min-width: 0
			overflow-wrap: anywhere
	&__estado
		padding: 2px 8px
		border-radius: 999px
		background: var(--ia-bg-activo)
		color: var(--ia-texto)
		font-size: .75rem
		font-weight: 600
		white-space: nowrap
		&--editado
			background: var(--ia-primario-tinte-fuerte)
			color: var(--ia-ok)
		&--rechazado, &--abandonado
			background: var(--ia-peligro-tinte)
			color: var(--ia-peligro)
	&__guion
		margin: 0
		color: var(--ia-texto-2)
		font-size: .85rem
		white-space: pre-line
		overflow-wrap: anywhere
	&__nota
		flex-basis: 100%
		margin: 0
		color: var(--ia-peligro)
		font-size: .85rem
	&__progreso
		display: flex
		flex-direction: column
		gap: 2px
		progress
			width: 100%
	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
	&__vista
		flex-basis: 100%
		video
			display: block
			width: 100%
			max-width: 420px
			max-height: 60vh
			border-radius: 12px
			background: #000
</style>
