<template>
	<!--
		Subida de un video crudo (misión meta-campanas-agente, etapa E4).

		La persona elige el archivo, la etapa del embudo y, si quiere, el guion; el video se sube por partes de 5 MB a
		empresa-api (que las reenvía al admin). Si se corta (mala señal, cerró la pestaña), la subida queda guardada en
		el navegador: al volver a elegir EL MISMO archivo sólo se suben las partes que faltan. El navegador no permite
		conservar el archivo entre sesiones, por eso hay que volver a elegirlo.
	-->
	<form class="subida-de-video" @submit.prevent="subir">
		<h3>Subir un video</h3>
		<p v-if="pendiente_a_la_vista" class="subida-de-video__retomar" role="status">
			Tenés una subida sin terminar de «{{ pendiente_a_la_vista }}». Elegí ese mismo archivo para retomarla donde quedó.
		</p>

		<div class="subida-de-video__campo">
			<label for="subida-de-video-archivo">Archivo (mp4, mov o webm, hasta 1,5 GB)</label>
			<input
			id="subida-de-video-archivo"
			ref="archivo"
			type="file"
			class="form-control"
			accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
			:disabled="subiendo"
			@change="elegir_archivo">
		</div>

		<div class="subida-de-video__fila">
			<div class="subida-de-video__campo">
				<label for="subida-de-video-etapa">Etapa del embudo</label>
				<select id="subida-de-video-etapa" v-model="etapa" class="custom-select" :disabled="subiendo || !!retomar_video">
					<option value="">Sin definir</option>
					<option value="frio">Frío</option>
					<option value="remarketing">Remarketing</option>
					<option value="carrito">Carrito</option>
					<option value="contenido">Contenido</option>
				</select>
			</div>
		</div>

		<div class="subida-de-video__campo">
			<label for="subida-de-video-guion">Guion (opcional)</label>
			<textarea
			id="subida-de-video-guion"
			v-model="guion"
			class="form-control"
			rows="3"
			maxlength="5000"
			placeholder="Qué dice el video y qué querés que resalte la edición"
			:disabled="subiendo || !!retomar_video"></textarea>
		</div>

		<div v-if="subiendo || hechas > 0" class="subida-de-video__progreso" role="status" aria-live="polite">
			<div class="subida-de-video__barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="porcentaje">
				<div class="subida-de-video__barra-llena" :style="{ width: porcentaje + '%' }"></div>
			</div>
			<small>{{ subiendo ? 'Subiendo' : 'Subido' }}: parte {{ hechas }} de {{ total }} ({{ porcentaje }}%). No cierres esta pantalla.</small>
		</div>

		<p v-if="mensaje" class="subida-de-video__mensaje" :class="{ 'subida-de-video__mensaje--ok': mensaje_ok }" role="status">{{ mensaje }}</p>

		<div class="subida-de-video__acciones">
			<b-button type="submit" variant="primary" size="sm" :disabled="subiendo || !archivo">
				{{ boton_texto }}
			</b-button>
			<b-button v-if="abandonado" type="button" variant="outline-secondary" size="sm" :disabled="subiendo" @click="subir_de_nuevo">
				Empezar de nuevo
			</b-button>
		</div>
	</form>
</template>

<script>
import { subir_video, leer_pendiente, es_el_mismo_archivo } from '@/utils/subida_por_partes'

export default {
	props: {
		// Fila de la lista que la persona quiere retomar (o null): sólo cambia el aviso de arriba y fija etapa y guion.
		retomar_video: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			// Archivo elegido en el selector.
			archivo: null,
			// Etapa del embudo ('' = sin definir).
			etapa: '',
			// Guion asociado al video.
			guion: '',
			// true mientras se suben partes.
			subiendo: false,
			// Partes ya subidas (incluye las que el servidor ya tenía) y partes totales.
			hechas: 0,
			total: 0,
			// Mensaje de resultado o de error.
			mensaje: '',
			mensaje_ok: false,
			// true cuando el admin descartó la subida: se ofrece empezar de nuevo con un uuid nuevo.
			abandonado: false,
			// Nombre del archivo de una subida cortada que quedó guardada en este navegador ('' = ninguna).
			pendiente_a_la_vista: '',
		}
	},
	computed: {
		/**
		 * Avance de la subida, de 0 a 100.
		 *
		 * @returns {Number}
		 */
		porcentaje() {
			return this.total > 0 ? Math.round((this.hechas / this.total) * 100) : 0
		},
		/**
		 * Texto del botón principal según haya o no una subida para retomar.
		 *
		 * @returns {String}
		 */
		boton_texto() {
			if (this.subiendo) return 'Subiendo…'
			return this.pendiente_a_la_vista || this.retomar_video ? 'Retomar subida' : 'Subir video'
		},
	},
	watch: {
		retomar_video(video) {
			this.mensaje = ''
			this.abandonado = false
			if (video) {
				this.etapa = video.etapa || ''
				// El guion de la fila puede ser un objeto asociado ({ titulo, texto }): se toma su texto.
				this.guion = typeof video.guion === 'string' ? video.guion : (video.guion && video.guion.texto) || ''
			}
		},
	},
	created() {
		this.revisar_pendiente()
	},
	methods: {
		/**
		 * Mira si en este navegador quedó una subida sin terminar y, de ser así, avisa de qué archivo era.
		 *
		 * @returns {void}
		 */
		revisar_pendiente() {
			const pendiente = leer_pendiente(window.localStorage)
			this.pendiente_a_la_vista = pendiente ? pendiente.nombre : ''
		},
		/**
		 * Se eligió un archivo: se avisa si coincide con la subida pendiente (se va a retomar, no a empezar de cero).
		 *
		 * @param {Event} evento Cambio del <input type="file">.
		 * @returns {void}
		 */
		elegir_archivo(evento) {
			const archivos = evento.target.files
			this.archivo = archivos && archivos.length ? archivos[0] : null
			this.mensaje = ''
			this.abandonado = false
			this.hechas = 0
			this.total = 0
			if (this.archivo && es_el_mismo_archivo(leer_pendiente(window.localStorage), this.archivo)) {
				this.mensaje = 'Es el mismo archivo de la subida cortada: sólo se van a subir las partes que faltan.'
				this.mensaje_ok = true
			}
		},
		/**
		 * Sube el archivo elegido (o retoma la subida cortada si es el mismo archivo).
		 *
		 * @returns {void}
		 */
		subir() {
			this.iniciar_subida(false)
		},
		/**
		 * Descarta la subida que el admin abandonó y arranca otra con un uuid nuevo.
		 *
		 * @returns {void}
		 */
		subir_de_nuevo() {
			this.iniciar_subida(true)
		},
		/**
		 * Corre la subida y deja en pantalla el resultado: terminada, cortada (retomable), abandonada o sin servicio.
		 *
		 * La barra de progreso propia reemplaza al cargando global: una subida de cientos de MB dura minutos y el
		 * overlay global taparía la pantalla (y el aviso de «no cierres») durante todo ese rato.
		 *
		 * @param {Boolean} empezar_de_nuevo true para ignorar la subida pendiente.
		 * @returns {void}
		 */
		iniciar_subida(empezar_de_nuevo) {
			let self = this
			if (!this.archivo || this.subiendo) return
			this.subiendo = true
			this.abandonado = false
			this.mensaje = ''
			subir_video({
				api: this.$axios,
				archivo: this.archivo,
				almacen: window.localStorage,
				etapa: this.etapa || null,
				guion: this.guion || null,
				meta_guion_id: this.retomar_video && this.retomar_video.meta_guion_id ? this.retomar_video.meta_guion_id : null,
				empezar_de_nuevo: empezar_de_nuevo,
				al_avanzar: (hechas, total) => {
					self.hechas = hechas
					self.total = total
				},
			})
				.then(() => {
					self.subiendo = false
					self.mensaje = 'Listo: el video llegó y quedó en la cola de edición.'
					self.mensaje_ok = true
					self.archivo = null
					self.guion = ''
					self.etapa = ''
					self.hechas = 0
					self.total = 0
					if (self.$refs.archivo) self.$refs.archivo.value = ''
					self.revisar_pendiente()
					self.$emit('subido')
				})
				.catch(error => {
					self.subiendo = false
					self.mensaje_ok = false
					self.mensaje = error && error.message ? error.message : 'No pudimos subir el video.'
					self.abandonado = !!(error && error.codigo === 'abandonado')
					if (error && error.codigo === 'no_disponible') self.$emit('no-disponible')
					self.revisar_pendiente()
				})
		},
	},
}
</script>

<style lang="sass" scoped>
.subida-de-video
	display: flex
	flex-direction: column
	gap: 12px
	padding: 16px
	border: 1px solid var(--ia-borde)
	border-radius: 16px
	background: var(--ia-bg-elevado)
	h3
		margin: 0
		font-size: .95rem
		font-weight: 700
	&__campo
		display: flex
		flex-direction: column
		gap: 4px
		min-width: 0
		label
			margin: 0
			color: var(--ia-texto-2)
			font-size: .8rem
			font-weight: 600
	&__fila
		display: grid
		grid-template-columns: minmax(0, 260px)
	&__retomar
		margin: 0
		padding: 10px 12px
		border-radius: 12px
		background: var(--ia-primario-tinte)
		color: var(--ia-texto)
		font-size: .85rem
	&__progreso
		display: flex
		flex-direction: column
		gap: 4px
		small
			color: var(--ia-texto-2)
	&__barra
		width: 100%
		height: 8px
		overflow: hidden
		border-radius: 999px
		background: var(--ia-bg-activo)
	&__barra-llena
		height: 100%
		border-radius: 999px
		background: var(--ia-primario)
		transition: width .2s ease
	&__mensaje
		margin: 0
		color: var(--ia-peligro)
		font-size: .85rem
		&--ok
			color: var(--ia-ok)
	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
</style>
