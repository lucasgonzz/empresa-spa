<template>
	<b-modal
	id="prueba-primer-recorrido"
	title="ComercioCity: Primer recorrido"
	title-sr-only
	header-close-label="Cerrar el video"
	header-class="prueba-recorrido__encabezado"
	dialog-class="prueba-recorrido__dialogo"
	content-class="prueba-recorrido__contenido"
	body-class="prueba-recorrido__cuerpo"
	centered
	hide-footer
	no-close-on-backdrop
	@hide="al_cerrar"
	@hidden="al_quedar_oculto">
		<video
		ref="video"
		class="prueba-recorrido__video"
		:src="recorrido.url"
		aria-label="ComercioCity: Primer recorrido"
		controls
		playsinline
		preload="metadata"
		@loadedmetadata="al_cargar_video"
		@seeked="al_terminar_salto"
		@timeupdate="al_cambiar_tiempo"
		@pause="guardar"
		@ended="guardar"></video>
		<div class="prueba-recorrido__capitulos" role="group" aria-label="Capítulos del video">
			<button
			v-for="capitulo in capitulos"
			:key="capitulo.ms"
			type="button"
			:aria-current="capitulo === capitulo_actual ? 'true' : null"
			@click="ir_al_capitulo(capitulo.ms)">
				<span>{{ tiempo_visible(capitulo.ms) }}</span>
				{{ capitulo.titulo }}
			</button>
		</div>
	</b-modal>
</template>

<script>
import {
	CAPITULOS, tiempo_visible, posicion_en_ms, posicion_para_retomar, tramos_reproducidos, fusionar_tramos, restar_tramos,
} from '@/components/prueba/primer-recorrido'
import { env } from '@/runtime_config'

/* Coincide con el máximo de tramos del endpoint. */
const MAX_TRAMOS = 120
const INTERVALO_GUARDADO = 12000
const ALMACENES_COLA = ['localStorage', 'sessionStorage']

export default {
	name: 'PruebaPrimerRecorridoModal',
	props: {
		recorrido: { type: Object, required: true },
		clave_de_sesion: { type: String, required: true },
	},
	data() {
		return {
			/* Los datos del reproductor son locales a la cuenta actual, incluso si cambia de ruta. */
			capitulos: CAPITULOS,
			posicion_actual: 0,
			ultima_posicion: null,
			restaurando: false,
			confirmados: [],
			pendiente: null,
			guardando: null,
			intervalo: null,
		}
	},
	computed: {
		/** Último capítulo cuyo inicio ya alcanzó el cabezal, aunque haya llegado por un salto. */
		capitulo_actual() {
			return this.capitulos.reduce((actual, capitulo) => capitulo.ms <= this.posicion_actual ? capitulo : actual)
		},
		/** Aísla el último lote sin confirmar por dueño, video e instancia del sistema. */
		clave_guardado() {
			const instancia = new URL(env('VUE_APP_API_URL') || window.location.origin, window.location.href).origin
			return 'prueba:primer-recorrido:' + instancia + ':' + this.clave_de_sesion
		},
	},
	mounted() {
		/* Recupera un guardado interrumpido por una recarga o por el cierre de la página. */
		this.leer_pendiente_local()
		this.guardar()
		this.$store.dispatch('prueba/registrar_guardador_recorrido', this.guardar_antes_de_salir)
		this.intervalo = window.setInterval(() => this.guardar(), INTERVALO_GUARDADO)
		window.addEventListener('pagehide', this.guardar)
		document.addEventListener('visibilitychange', this.al_ocultar_pagina)
	},
	beforeDestroy() {
		this.$store.dispatch('prueba/quitar_guardador_recorrido', this.guardar_antes_de_salir)
		clearInterval(this.intervalo)
		window.removeEventListener('pagehide', this.guardar)
		document.removeEventListener('visibilitychange', this.al_ocultar_pagina)
	},
	methods: {
		tiempo_visible,
		/** Al abrir el mismo video, usa el dato más nuevo entre la API y un guardado local sin confirmar. */
		al_cargar_video() {
			const video = this.$refs.video
			const posicion = posicion_para_retomar(this.recorrido, this.pendiente)
			const segundos = Number(posicion) / 1000 || 0
			/* Reproducir desde el final no tiene efecto. Al reabrir un video terminado puede verse de nuevo. */
			this.restaurando = !this.recorrido.completo && segundos > 0 && segundos < video.duration - 0.5
			this.ultima_posicion = this.restaurando ? posicion_en_ms(segundos) : 0
			this.posicion_actual = this.ultima_posicion
			if (this.restaurando) {
				video.currentTime = segundos
			} else {
				this.reproducir()
			}
		},
		/** Espera que el navegador vuelva al punto guardado antes de reproducir. */
		al_terminar_salto() {
			if (this.restaurando) {
				this.restaurando = false
				this.reproducir()
			} else {
				this.guardar()
			}
		},
		/** Si el navegador requiere un segundo clic, quedan visibles los controles nativos del video. */
		reproducir() {
			const intento = this.$refs.video.play()
			if (intento) intento.catch(() => {})
		},
		/** Mueve el cabezal al comienzo exacto del capítulo elegido. */
		ir_al_capitulo(ms) {
			const video = this.$refs.video
			if (video && video.readyState) video.currentTime = ms / 1000
		},
		/** Mantiene la selección visual del capítulo al alcanzar otro tramo. */
		al_cambiar_tiempo() {
			this.posicion_actual = posicion_en_ms(this.$refs.video.currentTime)
		},
		/** Recoge el punto actual y los tramos cuya reproducción todavía no confirmó el servidor. */
		capturar() {
			const video = this.$refs.video
			if (!video || this.restaurando || this.ultima_posicion === null || this.recorrido.completo) return

			const posicion = posicion_en_ms(video.currentTime)
			const cambio_posicion = posicion !== this.ultima_posicion
			const nuevos = restar_tramos(tramos_reproducidos(video.played), this.confirmados)
			if (!cambio_posicion && !nuevos.length) return

			/* El tiempo observado acompaña a la posición, para que un reintento tardío nunca gane por llegar último. */
			const anterior = this.pendiente
			this.pendiente = {
				posicion_ms: posicion,
				observado_en_ms: cambio_posicion || !anterior ? Date.now() : anterior.observado_en_ms,
				tramos: fusionar_tramos((anterior ? anterior.tramos : []).concat(nuevos)),
			}
			this.ultima_posicion = posicion
			this.persistir_pendiente_local()
		},
		/** Envía un lote por vez y retira solo los tramos que el servidor confirmó. */
		guardar() {
			this.capturar()
			if (this.guardando) return this.guardando
			if (!this.pendiente) return

			const enviado = this.pendiente
			const tramos = enviado.tramos.slice(0, MAX_TRAMOS)
			this.guardando = this.$api.post('prueba/primer-recorrido/progreso', {
				video_id: this.recorrido.video_id,
				posicion_ms: enviado.posicion_ms,
				observado_en_ms: enviado.observado_en_ms,
				tramos: tramos,
			}, {
				skip_navigation_cancel: true,
				skip_global_error_event: true,
				timeout: 10000,
			}).then(respuesta => {
				const actualizado = respuesta.data && respuesta.data.primer_recorrido
				if (this._isDestroyed || !actualizado || actualizado.video_id !== this.recorrido.video_id) return

				this.confirmados = fusionar_tramos(this.confirmados.concat(tramos))
				const actual = this.pendiente
				const restantes = restar_tramos(actual.tramos, tramos)
				const hay_posicion_nueva = actual.observado_en_ms > enviado.observado_en_ms || actual.posicion_ms !== enviado.posicion_ms
				this.pendiente = restantes.length || hay_posicion_nueva
					? Object.assign({}, actual, { tramos: restantes })
					: null
				this.persistir_pendiente_local()
				this.$emit('progreso', actualizado)
				/* Si el video terminó durante un envío, se confirma el último tramo sin esperar otro intervalo. */
				if (this.pendiente && this.$refs.video && this.$refs.video.ended) {
					this.guardando = null
					return this.guardar()
				}
			}).catch(() => {
				/* El lote queda pendiente y se vuelve a intentar sin perder los tramos anteriores. */
			}).finally(() => {
				this.guardando = null
			})
			return this.guardando
		},
		/** Espera la confirmación de un envío en curso y agrega el avance capturado al cerrar sesión. */
		guardar_antes_de_salir() {
			if (this.$refs.video) this.$refs.video.pause()
			return Promise.resolve(this.guardando).then(() => this.guardar())
		},
		/** Guarda también al pasar a otra pestaña, mientras el navegador todavía permite enviar el pedido. */
		al_ocultar_pagina() {
			if (document.hidden) this.guardar()
		},
		/** Pausa antes de que el modal quite el video del DOM y guarda el avance que queda. */
		al_cerrar() {
			if (this.$refs.video) this.$refs.video.pause()
			this.guardar()
		},
		/** La próxima apertura recibe un elemento de video nuevo y espera sus metadatos. */
		al_quedar_oculto() {
			this.ultima_posicion = null
			this.restaurando = false
		},
		/** Recupera el último lote del equipo al volver a abrir la aplicación. */
		leer_pendiente_local() {
			ALMACENES_COLA.forEach(nombre => {
				try {
					const datos = JSON.parse(window[nombre].getItem(this.clave_guardado))
					if (!datos || !Array.isArray(datos.tramos)) return
					const anterior = this.pendiente
					const reciente = anterior && anterior.observado_en_ms > datos.observado_en_ms ? anterior : datos
					this.pendiente = Object.assign({}, reciente, {
						tramos: fusionar_tramos((anterior ? anterior.tramos : []).concat(datos.tramos)),
					})
				} catch (error) {
					/* El navegador puede deshabilitar alguno de los dos almacenes. */
				}
			})
		},
		/** Persiste solo lotes pendientes de la cuenta actual hasta confirmar su recepción. */
		persistir_pendiente_local() {
			/* El almacén local permite cerrar la pestaña. El de la pestaña sobrevive al borrado del almacén
			 * local al cerrar sesión, por si el último guardado quedó sin confirmar. */
			ALMACENES_COLA.forEach(nombre => {
				try {
					if (this.pendiente) {
						window[nombre].setItem(this.clave_guardado, JSON.stringify(this.pendiente))
					} else {
						window[nombre].removeItem(this.clave_guardado)
					}
				} catch (error) {
					/* Si el navegador no admite guardado local, el lote sigue pendiente en memoria. */
				}
			})
		},
	},
}
</script>

<style lang="sass">
// El sistema asigna a la bandeja un nivel superior al de un modal normal de BootstrapVue.
#prueba-primer-recorrido___BV_modal_outer_
	z-index: 1065 !important

.modal-dialog.prueba-recorrido__dialogo
	width: calc(100% - 1rem)
	max-width: 1440px !important
	margin-left: auto
	margin-right: auto

.prueba-recorrido__contenido
	border: 0
	border-radius: 16px
	background: #101721
	overflow: hidden

.prueba-recorrido__encabezado
	position: absolute
	inset: 0 0 auto auto
	z-index: 1
	padding: .5rem
	border: 0
	.close
		margin: 0
		padding: .125rem .5rem
		border-radius: 8px
		color: #fff
		background: #172333
		opacity: 1
		text-shadow: none

.prueba-recorrido__cuerpo
	padding: 0

.prueba-recorrido__video
	display: block
	width: 100%
	max-height: calc(100vh - 7rem)
	aspect-ratio: 16 / 9
	background: #000
	object-fit: contain

.prueba-recorrido__capitulos
	display: flex
	gap: .5rem
	padding: .6rem .75rem
	overflow-x: auto
	button
		flex: 0 0 auto
		padding: .45rem .6rem
		border: 1px solid #425469
		border-radius: 8px
		color: #e4eaf1
		background: #182331
		text-align: left
		white-space: nowrap
		font-size: .85rem
		span
			margin-right: .25rem
			color: #adc4df
			font-variant-numeric: tabular-nums
		&:hover, &[aria-current="true"]
			background: #253f5c
			border-color: #9abcdc
		&:focus-visible
			outline: 2px solid #a2d6ff
			outline-offset: 2px

@media (max-width: 767.98px)
	.prueba-recorrido__video
		height: calc(100vh - 5.5rem)
		height: calc(100dvh - 5.5rem)
		max-height: none
</style>
