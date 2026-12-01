<template>
	<!-- Viñeta de progreso del agente (misión whatsapp-progreso-modo-inicial): ocupa, como una burbuja
	SALIENTE (a la derecha, con los mismos tokens `--wa-burbuja-out*` que MessageBubble y por lo tanto con
	contraste en tema claro y oscuro), el lugar donde en un rato va a estar la respuesta del agente.

	- Esperando: «Esperando N s antes de responder». Al llegar a 0 pasa a «Esperando que el agente empiece…»
	  y ahí se queda: pasar a "generando" lo decide únicamente el servidor (fase `generando`).
	- Generando: spinner + «Armando la respuesta…» con un brillo que la recorre. Sólo con `generando` confirmado.

	Mismo lenguaje de animación que `asistente-ia/PensandoIndicator.vue` (que no se toca ni se reusa porque
	depende de tokens `--ia-*` del asistente y anima `background-position`): acá sólo se animan `transform` y
	`opacity`, y bajo prefers-reduced-motion queda el texto fijo.

	Si no hay nada que mostrar (modo manual, sin progreso, estado vencido) no se dibuja ni un nodo. -->
	<div
	v-if="visible"
	class="whatsapp-bubble whatsapp-bubble--out whatsapp-progreso-ia"
	:class="{'whatsapp-progreso-ia--generando': visible.tipo == 'generando'}"
	role="status"
	aria-live="polite">
		<span
		v-if="visible.tipo == 'generando'"
		class="whatsapp-progreso-ia__spinner"
		aria-hidden="true"></span>
		<span
		v-if="visible.tipo == 'generando'"
		class="whatsapp-progreso-ia__texto">Armando la respuesta…</span>
		<span
		v-else-if="visible.segundos > 0"
		class="whatsapp-progreso-ia__texto">Esperando {{ visible.segundos }} s antes de responder</span>
		<span
		v-else
		class="whatsapp-progreso-ia__texto">Esperando que el agente empiece…</span>
	</div>
</template>
<script>
import { progreso_visible } from '@/utils/whatsapp_progreso_ia'
export default {
	props: {
		// Chat de la bandeja (el store lo trae con `ai_progress`, `ai_progress_deadline_ms`, etc.).
		chat: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			// Hora (ms) con la que se calcula la cuenta. La cuenta sale del deadline que guarda el store, no de
			// cuándo se montó este componente: al cambiar de chat y volver sigue contando desde donde iba.
			ahora: Date.now(),
			// Id del intervalo de 1 s que actualiza `ahora` (null = apagado).
			intervalo: null,
		}
	},
	computed: {
		/**
		 * Lo que hay que dibujar: `{tipo, segundos}` o null (ver `progreso_visible`).
		 *
		 * @returns {Object|null}
		 */
		visible() {
			return progreso_visible(this.chat, this.ahora)
		},
		/**
		 * ¿Hay algo visible? Es lo que prende y apaga el reloj: sin viñeta no hay intervalo corriendo.
		 *
		 * @returns {boolean}
		 */
		hay_progreso() {
			return this.visible !== null
		},
	},
	watch: {
		/**
		 * Prende el reloj cuando aparece la viñeta y lo apaga cuando se va (fin del turno, modo manual,
		 * cambio a un chat sin progreso, TTL vencido).
		 *
		 * @param {boolean} hay Si hay viñeta.
		 */
		hay_progreso(hay) {
			if (hay) {
				this.arrancar_reloj()
			} else {
				this.frenar_reloj()
			}
		},
		/**
		 * Al cambiar de chat se recalcula la hora en el acto: la cuenta del chat nuevo no puede arrancar con
		 * una hora vieja de hasta 1 s.
		 */
		'chat.id'() {
			this.ahora = Date.now()
		},
	},
	mounted() {
		if (this.hay_progreso) {
			this.arrancar_reloj()
		}
	},
	beforeDestroy() {
		this.frenar_reloj()
	},
	methods: {
		/**
		 * Abre el intervalo de 1 s que mueve la cuenta. Idempotente: si ya corre no abre otro.
		 *
		 * @returns {void}
		 */
		arrancar_reloj() {
			if (this.intervalo !== null) {
				return
			}
			this.ahora = Date.now()
			this.intervalo = setInterval(() => {
				this.ahora = Date.now()
			}, 1000)
		},
		/**
		 * Cierra el intervalo si hay uno abierto.
		 *
		 * @returns {void}
		 */
		frenar_reloj() {
			if (this.intervalo !== null) {
				clearInterval(this.intervalo)
				this.intervalo = null
			}
		},
	},
}
</script>
<style lang="sass">
// Burbuja saliente (clases globales de MessageBubble.vue): acá sólo lo propio de la viñeta. El brillo es un
// ::after que se desplaza con translateX, por eso `overflow: hidden` y `position: relative`.
.whatsapp-progreso-ia
	position: relative
	overflow: hidden
	display: flex
	align-items: center
	gap: 8px
	// El texto es el de la saliente (`--wa-burbuja-out-texto`, contraste en los dos temas); el brillo no lo tapa.
	width: max-content
	max-width: 92%

	&__texto
		position: relative
		z-index: 1
		min-width: 0
		overflow-wrap: anywhere
		font-size: .92rem

	// Spinner reconocible: aro con un tramo marcado que gira (sólo transform), en el color del texto.
	&__spinner
		position: relative
		z-index: 1
		flex: 0 0 auto
		width: 14px
		height: 14px
		border-radius: 50%
		border: 2px solid rgba(127, 127, 127, .35)
		border-top-color: currentColor
		animation: whatsapp-progreso-ia-giro .9s linear infinite

	// Brillo que recorre la viñeta mientras se arma la respuesta: gradiente translúcido en el color del texto.
	&--generando::after
		content: ''
		position: absolute
		top: 0
		bottom: 0
		left: 0
		width: 60%
		background: linear-gradient(90deg, transparent 0%, currentColor 50%, transparent 100%)
		opacity: .12
		pointer-events: none
		animation: whatsapp-progreso-ia-brillo 2.2s linear infinite

@keyframes whatsapp-progreso-ia-giro
	0%
		transform: rotate(0deg)
	100%
		transform: rotate(360deg)

@keyframes whatsapp-progreso-ia-brillo
	0%
		transform: translateX(-100%)
	100%
		transform: translateX(260%)

// Movimiento reducido: sin giro ni brillo; queda el spinner quieto y el texto fijo.
@media (prefers-reduced-motion: reduce)
	.whatsapp-progreso-ia__spinner
		animation: none

	.whatsapp-progreso-ia::after
		animation: none
		display: none
</style>
