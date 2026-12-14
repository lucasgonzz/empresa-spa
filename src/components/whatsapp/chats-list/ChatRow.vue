<template>
	<button
	type="button"
	:aria-pressed="is_active"
	class="whatsapp-chat-row"
	:class="{
		'whatsapp-chat-row--active': is_active,
		'whatsapp-chat-row--sin-responder': chat.estado_pendiente == 'sin_responder',
		'whatsapp-chat-row--pendiente': chat.estado_pendiente == 'esperando_aprobacion',
		// El pedido o la consulta del agente (misión senal-pedidos-y-consultas-del-agente) solo pinta la fila
		// cuando no hay rojo ni amarillo: esos dos son más urgentes (el cliente está esperando YA), y el
		// chip de abajo avisa del seguimiento igual, siempre.
		'whatsapp-chat-row--seguimiento': chat.follow_up && !chat.estado_pendiente,
	}"
	@click="$emit('select', chat)"
	@contextmenu.prevent="$emit('contextmenu', { chat: chat, event: $event })">
		<span class="whatsapp-chat-row__main">
			<span class="whatsapp-chat-row__name">
				<!-- Badge con el modo de la IA en este chat (Auto / Semi / Manual). Reemplaza al puntito
				que sólo avisaba del modo manual: ahora se ve el modo de todos los chats. -->
				<span
				class="whatsapp-chat-row__modo"
				:class="'whatsapp-chat-row__modo--' + modo_ia"
				:title="modo_ia_titulo">
					{{ modo_ia_etiqueta }}
				</span>
				<!-- El nombre en un <span> propio: el contenedor es flex (por el badge del
				modo) y ahí `text-overflow: ellipsis` no dibuja los puntos, corta a filo. -->
				<span class="whatsapp-chat-row__name-texto">
					{{ chat_name }}
				</span>
			</span>
			<span
			v-if="chat.last_message_at"
			class="whatsapp-chat-row__time">
				{{ format_time(chat.last_message_at) }}
			</span>
		</span>
		<span class="whatsapp-chat-row__sub">
			<span class="whatsapp-chat-row__phone">
				{{ chat.is_test ? 'Chat de prueba' : chat.phone }}
				<!-- El último entrante de este chat fue simulado: los envíos hacia WhatsApp
				están frenados. Sale de `whatsapp_chats.last_inbound_simulated`, que llega con
				el listado; el broadcast en vivo NO manda esa columna, así que si el cliente
				escribe de verdad la marca se apaga recién al recargar la bandeja o al abrir el
				chat (adentro de la conversación el dato se saca del último mensaje y siempre
				está al día). -->
				<span
				v-if="chat.last_inbound_simulated == 1 && !chat.is_test"
				class="whatsapp-chat-row__sim"
				title="Chat en simulación: el último mensaje entrante lo simulaste vos y los envíos están frenados.">
					<i class="bi bi-cone-striped"></i>
					SIM
				</span>
			</span>
			<!-- Lo que el agente dejó para que una persona atienda: un pedido armado o un «lo consulto
			y te confirmo». Va siempre que el chat lo tenga, también si la fila está en rojo o amarillo.
			La nota que escribió el modelo está en el `title`. -->
			<span
			v-if="chat.follow_up"
			class="whatsapp-chat-row__seguimiento"
			:class="'whatsapp-chat-row__seguimiento--' + chat.follow_up"
			:title="titulo_seguimiento">
				<i
				class="bi"
				:class="chat.follow_up == 'pedido' ? 'bi-bag-check-fill' : 'bi-question-circle-fill'"></i>
				{{ chat.follow_up == 'pedido' ? 'Pedido' : 'Consulta' }}
			</span>
			<b-badge
			v-if="chat.unread_count > 0"
			class="whatsapp-chat-row__unread"
			variant="success"
			pill>
				{{ chat.unread_count }}
			</b-badge>
		</span>
	</button>
</template>
<script>
import moment from 'moment'
export default {
	props: {
		chat: {
			type: Object,
			required: true,
		},
		is_active: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		/**
		 * Nombre a mostrar: cliente vinculado > display_name (nombre que reporta WhatsApp) > teléfono.
		 */
		chat_name() {
			if (this.chat.client && this.chat.client.name) {
				return this.chat.client.name
			}
			if (this.chat.display_name) {
				return this.chat.display_name
			}
			return this.chat.is_test ? 'Cliente de prueba' : this.chat.phone
		},
		/**
		 * Modo de la IA del chat: `ai_mode` si viene; si falta (API anterior), lo deriva del booleano
		 * `ai_enabled` con la misma regla que tenía el puntito (true -> automatic, false -> manual).
		 *
		 * @returns {string} 'automatic' | 'semi_automatic' | 'manual'
		 */
		modo_ia() {
			if (this.chat.ai_mode) {
				return this.chat.ai_mode
			}
			return this.chat.ai_enabled ? 'automatic' : 'manual'
		},
		/**
		 * Texto corto del badge del modo.
		 *
		 * @returns {string} 'Auto' | 'Semi' | 'Manual'
		 */
		modo_ia_etiqueta() {
			if (this.modo_ia === 'automatic') {
				return 'Auto'
			}
			if (this.modo_ia === 'semi_automatic') {
				return 'Semi'
			}
			return 'Manual'
		},
		/**
		 * Tooltip del badge del modo: nombre completo del modo.
		 *
		 * @returns {string}
		 */
		modo_ia_titulo() {
			if (this.modo_ia === 'automatic') {
				return 'Modo Automático: la IA responde sola'
			}
			if (this.modo_ia === 'semi_automatic') {
				return 'Modo Semiautomático: la IA deja la respuesta para confirmar'
			}
			return 'Modo Manual: la IA no responde'
		},
		/**
		 * Texto del tooltip del chip de seguimiento: qué dejó el agente y, si lo escribió, el detalle.
		 *
		 * @returns {string}
		 */
		titulo_seguimiento() {
			let titulo = this.chat.follow_up == 'pedido'
				? 'Pedido para confirmar: el agente lo armó y falta que una persona lo confirme.'
				: 'Consulta pendiente: el agente le prometió al cliente que lo consulta y le confirma.'
			if (this.chat.follow_up_note) {
				titulo += ' ' + this.chat.follow_up_note
			}
			return titulo
		},
	},
	methods: {
		/**
		 * Hora si es de hoy, o fecha corta si es de otro día (mismo criterio visual que WhatsApp).
		 *
		 * @param {string} datetime
		 * @returns {string}
		 */
		format_time(datetime) {
			let m = moment(datetime)
			if (m.isSame(moment(), 'day')) {
				return m.format('HH:mm')
			}
			return m.format('DD/MM/YY')
		},
	},
}
</script>
<style lang="sass">
.whatsapp-chat-row
	width: 100%
	text-align: left
	background: transparent
	border: 0
	padding: 10px 14px
	cursor: pointer
	border-bottom: 1px solid var(--wa-borde)
	color: var(--wa-texto)
	transition: background .12s ease
	&:hover
		background: var(--wa-hover)
	&:focus-visible
		outline: 2px solid var(--wa-verde)
		outline-offset: -2px
	// La fila abierta se marca con el verde de la marca en velo, no con un gris: es la unica
	// pista de en que conversacion esta parado el operador cuando el sidebar tapa media pantalla.
	//
	// 🔴 Dos cosas que parecen de mas y no lo son. Una: el velo sale de --wa-verde y no de un
	// rgba fijo, para que siga al verde del tema (en oscuro el verde es #00a884, no #25d366); el
	// rgba de arriba queda como respaldo para el navegador que no tenga color-mix. Dos: la clase
	// repetida --(0,2,0)-- para ganarle al `:hover` de arriba, que empata en dos clases; sin eso,
	// pasar el mouse por la fila abierta la pintaba de gris y borraba la unica pista de en que
	// conversacion esta parado el operador.
	&--active,
	&--active:hover
		background: rgba(37, 211, 102, .12)
		background: color-mix(in srgb, var(--wa-verde) 14%, transparent)
	// Resaltado de "sin responder" / "esperando aprobación" (misión whatsapp-tablero-clientes):
	// borde izquierdo + fondo sutil, mismos tokens que las tarjetas del tablero. Va como borde y
	// no como velo de fondo fuerte para poder convivir con `--active` (el velo verde de la fila
	// abierta) sin que los dos compitan por el mismo canal visual.
	&--sin-responder
		background: var(--wa-sin-responder-bg)
		border-left: 3px solid var(--wa-sin-responder-borde)
		&:hover
			background: var(--wa-sin-responder-bg)
	&--pendiente
		background: var(--wa-pendiente-bg)
		border-left: 3px solid var(--wa-pendiente-borde)
		&:hover
			background: var(--wa-pendiente-bg)
	// Pedido o consulta que el agente dejó para atender (misión senal-pedidos-y-consultas-del-agente).
	&--seguimiento
		background: var(--wa-seguimiento-bg)
		border-left: 3px solid var(--wa-seguimiento-borde)
		&:hover
			background: var(--wa-seguimiento-bg)
	// La fila abierta gana el velo verde por encima del resaltado de estado: el operador ya está
	// mirando esa conversación, así que "dónde estoy parado" pesa más que "qué le falta a esta
	// fila". El borde izquierdo de color se conserva igual (es otro canal, no compite).
	&--active.whatsapp-chat-row--sin-responder,
	&--active.whatsapp-chat-row--pendiente,
	&--active.whatsapp-chat-row--seguimiento,
	&--active.whatsapp-chat-row--sin-responder:hover,
	&--active.whatsapp-chat-row--pendiente:hover,
	&--active.whatsapp-chat-row--seguimiento:hover
		background: rgba(37, 211, 102, .12)
		background: color-mix(in srgb, var(--wa-verde) 14%, transparent)
	&__main
		display: flex
		flex-direction: row
		justify-content: space-between
		align-items: center
		gap: 8px
	&__name
		font-weight: 600
		font-size: .95rem
		display: flex
		align-items: center
		// `min-width: 0` es lo que deja que el item flex se achique debajo de su contenido: sin
		// esto un nombre largo empujaba la hora fuera de la fila. El recorte con puntos lo hace el
		// <span> de adentro, porque este contenedor es flex y ahi `text-overflow` corta a filo.
		min-width: 0
		overflow: hidden
	&__name-texto
		min-width: 0
		overflow: hidden
		text-overflow: ellipsis
		white-space: nowrap
	// Badge del modo de la IA (Auto / Semi / Manual): mismo formato que el chip SIM, con los tokens
	// del módulo. Auto en verde de la marca, Semi en el ámbar de «pendiente» y Manual neutro.
	&__modo
		flex-shrink: 0
		font-size: .62rem
		font-weight: 700
		letter-spacing: .03em
		line-height: 1.5
		border: 1px solid transparent
		border-radius: 4px
		padding: 0 4px
		margin-right: 6px
		&--automatic
			color: var(--wa-verde-texto)
			border-color: var(--wa-verde)
			// Velo del verde de la marca; el rgba es respaldo para navegadores sin color-mix.
			background: rgba(37, 211, 102, .18)
			background: color-mix(in srgb, var(--wa-verde) 22%, transparent)
		&--semi_automatic
			color: var(--wa-pendiente-texto)
			background: var(--wa-pendiente-bg)
			border-color: var(--wa-pendiente-borde)
		&--manual
			color: var(--wa-texto)
			opacity: var(--wa-texto-tenue-op)
			background: var(--wa-hover)
			border-color: var(--wa-borde)
	&__time
		font-size: .75rem
		opacity: var(--wa-texto-muy-tenue-op)
		flex-shrink: 0
	&__sub
		display: flex
		flex-direction: row
		// `text-align: left` porque la lista hereda `center` y, con el chip en medio, un teléfono que pasa a la
		// línea de abajo se veía centrado.
		text-align: left
		// Antes space-between (teléfono a la izquierda, badge a la derecha); con el chip de seguimiento en el
		// medio, el badge se pega a la derecha con margin-left: auto y el chip baja de línea si no entra.
		justify-content: flex-start
		flex-wrap: wrap
		align-items: center
		margin-top: 2px
		gap: 8px
	// 🔴 El teléfono se destiñe con `color` y NO con `opacity`, aunque el resto del módulo use
	// opacidad para el texto secundario: la marca SIM cuelga ADENTRO de este span (ver el
	// template), y `opacity` crea un contexto de composición que se aplica al subárbol entero. Un
	// `opacity: 1` en el hijo no lo deshace —el hijo se compone dentro del padre ya translúcido—,
	// así que la marca quedaba desteñida también, y en modo oscuro casi invisible.
	&__phone
		font-size: .8rem
		color: var(--color-text-secondary)
	&__sim
		display: inline-flex
		align-items: center
		gap: 3px
		font-size: .62rem
		font-weight: 700
		letter-spacing: .03em
		color: var(--wa-sim-texto)
		background: var(--wa-sim-bg)
		border-radius: 4px
		padding: 0 4px
		margin-left: 5px
	&__unread
		margin-left: auto
	// Chip «Pedido» / «Consulta»: misma forma que la marca SIM de arriba, con los tokens del seguimiento.
	&__seguimiento
		display: inline-flex
		align-items: center
		gap: 3px
		font-size: .66rem
		font-weight: 700
		letter-spacing: .02em
		color: var(--wa-seguimiento-texto)
		background: var(--wa-seguimiento-bg)
		border: 1px solid var(--wa-seguimiento-borde)
		border-radius: 4px
		padding: 0 5px
		white-space: nowrap
</style>
