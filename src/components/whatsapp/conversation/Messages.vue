<template>
	<div
	id="whatsapp-messages-container"
	class="whatsapp-messages-container"
	@scroll="on_scroll"
	ref="container">
		<p
		v-if="loading"
		class="text-center text-muted m-t-20">
			Cargando mensajes...
		</p>
		<div
		v-else
		class="whatsapp-messages">
			<p
			v-if="loading_more"
			class="text-center text-muted whatsapp-messages__loading-more">
				Cargando mensajes anteriores...
			</p>
			<p
			v-if="!messages.length && !simulando_en_vivo"
			class="text-center text-muted m-t-20">
				Todavía no hay mensajes en esta conversación
			</p>
			<message-bubble
			v-for="message in messages"
			:key="message.id"
			:message="message"
			@corregir="abrir_correccion"></message-bubble>

			<!-- Progreso del agente (espera, armando la respuesta): una burbuja saliente al final del
			flujo, antes de la viñeta de simulación. Se dibuja sola sólo si hay algo en curso. -->
			<agent-progress-bubble
			:chat="chat"></agent-progress-bubble>

			<!-- Viñeta de "modo simulación": va COMO SI fuera el próximo mensaje del cliente,
			así que tiene que quedar al final del flujo, después del último real. Su propio
			v-if (en el interruptor "Simulación" del header) decide si se dibuja. -->
			<simulated-message-composer
			:chat="chat"></simulated-message-composer>
		</div>

		<!-- Modal de «Corregir» una respuesta del agente (una instancia por Messages: el sidebar y la vista completa
		no chocan porque el id lleva el _uid). -->
		<correction-modal
		ref="correction_modal"></correction-modal>
	</div>
</template>
<script>
import AgentProgressBubble from '@/components/whatsapp/conversation/AgentProgressBubble'
import CorrectionModal from '@/components/whatsapp/conversation/CorrectionModal'
import MessageBubble from '@/components/whatsapp/conversation/MessageBubble'
import SimulatedMessageComposer from '@/components/whatsapp/conversation/SimulatedMessageComposer'
export default {
	components: {
		AgentProgressBubble,
		CorrectionModal,
		MessageBubble,
		SimulatedMessageComposer,
	},
	data() {
		return {
			// Alto del contenedor antes de anteponer una página vieja, para restaurar el scroll
			// exactamente donde estaba el usuario (si no, el scroll "saltaría" al tope).
			scroll_height_before_prepend: 0,
			// Id del último mensaje entrante con el que ya se reconcilió la conversación contra
			// la base (ver `reconciliar_pendiente_tras_entrante`). Evita el bucle de recargas.
			ultimo_entrante_reconciliado: null,
			seguir_ultimo_mensaje: true,
			observador_tamano: null,
		}
	},
	computed: {
		chat_id() {
			return this.$store.state.whatsapp_chat.selected_chat_id
		},
		// El getter ya existía; este computed está copiado byte por byte también en
		// Header.vue y en Composer.vue.
		chat() {
			return this.$store.getters['whatsapp_chat/selected_chat']
		},
		simulando_en_vivo() {
			return this.is_owner && (Boolean(this.chat && this.chat.is_test) || this.$store.state.whatsapp_chat.simulando_en_vivo)
		},
		messages() {
			return this.$store.state.whatsapp_chat.messages
		},
		loading() {
			return this.$store.state.whatsapp_chat.loading_messages
		},
		loading_more() {
			return this.$store.state.whatsapp_chat.loading_more_messages
		},
		messages_page() {
			return this.$store.state.whatsapp_chat.messages_page
		},
		messages_last_page() {
			return this.$store.state.whatsapp_chat.messages_last_page
		},
		has_more_pages() {
			return this.messages_last_page && this.messages_page < this.messages_last_page
		},
	},
	watch: {
		/**
		 * Al prender el interruptor de simulación, la viñeta nueva se dibuja al final del
		 * flujo (ver el template): sin este scroll, en una conversación larga quedaba fuera
		 * de la vista hasta que el operador bajara a mano.
		 */
		simulando_en_vivo(activo) {
			if (!activo) {
				return
			}
			this.$nextTick(() => {
				this.scrollToBottom()
			})
		},
		/**
		 * La viñeta del agente aparece, cambia de fase o se va: si el usuario viene siguiendo el último
		 * mensaje se baja el scroll para que la viñeta quede a la vista; si está leyendo mensajes viejos no se
		 * le mueve nada.
		 */
		'chat.ai_progress'() {
			if (!this.seguir_ultimo_mensaje) {
				return
			}
			this.$nextTick(() => {
				this.scrollToBottom()
			})
		},
		chat_id() {
			this.seguir_ultimo_mensaje = true
			// Al abrir un chat nuevo, arranca siempre desde abajo (mensaje más reciente).
			this.$nextTick(() => {
				this.scrollToBottom()
			})
			this.ultimo_entrante_reconciliado = null
		},
		'messages.length'(new_length, old_length) {
			// Si se agregó un mensaje nuevo al final (no una página vieja anteponiéndose) y el
			// usuario ya estaba abajo, se sigue el scroll con la conversación.
			if (new_length > old_length && !this.loading_more) {
				this.$nextTick(() => {
					this.scrollToBottom()
				})
				this.reconciliar_pendiente_tras_entrante()
			}
		},
		loading_more(is_loading_more) {
			if (is_loading_more) {
				this.scroll_height_before_prepend = this.$refs.container ? this.$refs.container.scrollHeight : 0
			} else {
				// Terminó de cargar la página vieja: restaura el scroll para que no "salte" al tope.
				this.$nextTick(() => {
					if (this.$refs.container) {
						this.$refs.container.scrollTop = this.$refs.container.scrollHeight - this.scroll_height_before_prepend
					}
				})
			}
		},
	},
	mounted() {
		if (typeof ResizeObserver !== 'undefined') {
			this.observador_tamano = new ResizeObserver(() => {
				if (this.seguir_ultimo_mensaje) {
					this.scrollToBottom()
				}
			})
			this.observador_tamano.observe(this.$refs.container)
		}
	},
	beforeDestroy() {
		if (this.observador_tamano) {
			this.observador_tamano.disconnect()
		}
	},
	methods: {
		/**
		 * Abre el modal de «Corregir» para la respuesta del agente que tocó el usuario.
		 *
		 * @param {Object} message Mensaje del agente que se quiere corregir.
		 */
		abrir_correccion(message) {
			if (this.$refs.correction_modal) {
				this.$refs.correction_modal.abrir(message)
			}
		},
		scrollToBottom() {
			if (this.$refs.container) {
				this.seguir_ultimo_mensaje = true
				this.$refs.container.scrollTop = this.$refs.container.scrollHeight
			}
		},
		/**
		 * Cuando el cliente vuelve a escribir, el backend BORRA la respuesta del agente que
		 * estaba esperando confirmación (`WhatsappChatHelper::discard_pending_ai_messages()`),
		 * y el broadcast de ese borrado viaja SIN mensaje adjunto a propósito: no hay ninguna
		 * fila que actualizar, el front tiene que recargar los mensajes del chat.
		 *
		 * Sin esto, la conversación se quedaba mostrando un globo "esperando tu aprobación" de
		 * un mensaje que en la base ya no existe: el operador lo veía evaporarse recién al
		 * recargar la pantalla.
		 *
		 * 🔴 No se saca el globo a ojo del lado del front porque el descarte NO es
		 * incondicional: el backend solo lo hace si el bot está activo Y el chat tiene la IA
		 * prendida. Adivinarlo mal escondería una respuesta que sigue viva y que se va a
		 * enviar sola. Se vuelve a pedir la página 1 (en silencio, sin parpadear la
		 * conversación) y se muestra lo que la base diga.
		 *
		 * El `ultimo_entrante_reconciliado` es lo que evita el bucle: si el pendiente
		 * sobrevivió, la recarga deja todo igual y esto volvería a dispararse solo.
		 */
		reconciliar_pendiente_tras_entrante() {
			let ultimo = this.messages[this.messages.length - 1]
			if (!ultimo || ultimo.direction != 'in' || ultimo.id == this.ultimo_entrante_reconciliado) {
				return
			}
			if (!this.messages.some(m => m.ai_status == 'a_confirmar')) {
				return
			}
			this.ultimo_entrante_reconciliado = ultimo.id
			this.$store.dispatch('whatsapp_chat/getMessages', {
				chat_id: this.chat_id,
				page: 1,
				silent: true,
			})
		},
		/**
		 * Scroll infinito hacia arriba: cuando el usuario se acerca al tope del contenedor,
		 * pide la página anterior de mensajes (si hay y no hay otra carga en curso).
		 */
		on_scroll(event) {
			const panel = event.target
			this.seguir_ultimo_mensaje = panel.scrollHeight - panel.clientHeight - panel.scrollTop < 36
			if (event.target.scrollTop < 80 && this.has_more_pages && !this.loading_more && !this.loading) {
				this.$store.dispatch('whatsapp_chat/getMessages', {
					chat_id: this.chat_id,
					page: this.messages_page + 1,
				})
			}
		},
	},
}
</script>
<style lang="sass">
.whatsapp-messages-container
	flex: 1
	min-height: 0
	overflow-y: auto
	overflow-anchor: none
	padding: 14px
	// El fondo del panel de mensajes es el unico color del modulo sin equivalente en el sistema:
	// WhatsApp usa un beige propio en claro y un azul casi negro en oscuro, y es la mitad de lo
	// que hace que la conversacion se lea como una conversacion. Sale del token, no de un hex.
	background: var(--wa-fondo-chat)
	background-image: url('./fondo-chat.svg')
	color: var(--wa-texto)
.whatsapp-messages
	display: flex
	flex-direction: column
	&__loading-more
		font-size: .8rem
		margin-bottom: 8px
</style>
