<template>
	<!--
		Modal de configuración del asistente personal (misión config-asistente-consumo-plan, 14/12/2026).

		Tiene el mismo diseño que el de configuración del agente de WhatsApp (whatsapp/config/Index.vue):
		un menú vertical a la izquierda con las secciones y, a la derecha, el contenido de la elegida.
		Las secciones son siete, en este orden: Cómo trabaja (confianza y pensamiento), Conexiones (el MCP
		para Claude; ChatGPT, próximamente), Uso del plan (cuánto se gastó del saldo en dólares) y el detalle
		por rubro: Tokens de agentes, Búsquedas (Serper), Imágenes generadas y Embeddings.

		Este archivo es sólo el orquestador: arma el layout y registra las secciones. Cada una vive en su
		componente de esta carpeta.

		Se monta UNA sola vez (colgado del anfitrión del asistente, Anfitrion.vue) y se abre por id desde los
		dos accesos: el engranaje de la sidebar del panel del chat y el botón al lado de «Tu mostrador».
		Con una sola instancia no hay dos <b-modal> con el mismo id peleándose por el $bvModal.show.

		Es `lazy`: el contenido se arma al abrir y se destruye al cerrar. Eso es lo que hace que la clave
		de conexión MCP (que se muestra una sola vez) se olvide al cerrar, y que cada apertura pida datos
		frescos.
	-->
	<b-modal id="configuracion-agente" hide-header hide-footer size="xl" lazy content-class="config-asistente-shell" @show="al_abrir">
		<div class="config-asistente">
			<nav class="config-asistente__nav" aria-label="Configuración del asistente">
				<div class="config-asistente__brand"><span>✦</span><div>Tu asistente<small>Personal</small></div></div>
				<button v-for="item in secciones" :key="item.key" type="button" :data-asistente-section="item.key" :aria-label="item.label" :class="{ 'is-active': tab === item.key }" :aria-current="tab === item.key ? 'page' : null" @click="tab = item.key"><i :class="item.icon"></i><span>{{ item.label }}</span></button>
			</nav>
			<main class="config-asistente__contenido">
				<header class="config-asistente__header">
					<div><small>CONFIGURACIÓN DEL ASISTENTE</small><h2>{{ seccion.label }}</h2><p>{{ seccion.descripcion }}</p></div>
					<button type="button" aria-label="Cerrar configuración" @click="$bvModal.hide('configuracion-agente')"><i class="bi bi-x-lg"></i></button>
				</header>
				<!-- Cómo trabaja y Conexiones se esconden con v-show: al cambiar de sección no se pierde la elección sin guardar ni la clave recién generada. -->
				<work-settings v-show="tab === 'como_trabaja'"></work-settings>
				<connections v-if="puede_configurar_mcp" v-show="tab === 'conexiones'"></connections>
				<!-- Las cinco de uso se arman al entrar: piden el detalle del plan al montarse. -->
				<plan-usage v-if="tab === 'uso_plan'" @ir-a="tab = $event"></plan-usage>
				<agent-tokens v-if="tab === 'tokens'"></agent-tokens>
				<serper-searches v-if="tab === 'busquedas'"></serper-searches>
				<generated-images v-if="tab === 'imagenes'"></generated-images>
				<embeddings v-if="tab === 'embeddings'"></embeddings>
			</main>
		</div>
	</b-modal>
</template>
<script>
import WorkSettings from '@/components/asistente-ia/config/WorkSettings'
import Connections from '@/components/asistente-ia/config/Connections'
import PlanUsage from '@/components/asistente-ia/config/PlanUsage'
import AgentTokens from '@/components/asistente-ia/config/AgentTokens'
import SerperSearches from '@/components/asistente-ia/config/SerperSearches'
import GeneratedImages from '@/components/asistente-ia/config/GeneratedImages'
import Embeddings from '@/components/asistente-ia/config/Embeddings'
export default {
	components: { WorkSettings, Connections, PlanUsage, AgentTokens, SerperSearches, GeneratedImages, Embeddings },
	data() {
		return {
			// Sección elegida: arranca (y vuelve en cada apertura) en «Cómo trabaja».
			tab: 'como_trabaja',
		}
	},
	computed: {
		/**
		 * La conexión MCP maneja una clave: no se ofrece en una sesión de soporte.
		 *
		 * @returns {Boolean}
		 */
		puede_configurar_mcp() {
			const usuario = this.$store.state.auth.user
			return !!(usuario && !usuario.es_sesion_soporte)
		},
		/**
		 * Las secciones del menú, en orden. Cada una lleva la clave, el nombre, el ícono y la frase que
		 * va en el header. «Conexiones» sólo existe si se puede configurar el MCP.
		 *
		 * @returns {Array} [{ key, label, icon, descripcion }]
		 */
		secciones() {
			const lista = [
				{ key: 'como_trabaja', label: 'Cómo trabaja', icon: 'bi bi-sliders', descripcion: 'Elegí cuánta confianza le tenés a tu asistente y cómo querés que piense.' },
				{ key: 'conexiones', label: 'Conexiones', icon: 'bi bi-plug', descripcion: 'Conectá tu asistente a Claude u otras apps.' },
				{ key: 'uso_plan', label: 'Uso del plan', icon: 'bi bi-wallet2', descripcion: 'Cuánto gastaste de tu saldo mensual en dólares y en qué se fue.' },
				{ key: 'tokens', label: 'Tokens de agentes', icon: 'bi bi-cpu', descripcion: 'Lo que consumió tu asistente personal y lo que consumió tu agente de WhatsApp.' },
				{ key: 'busquedas', label: 'Búsquedas (Serper)', icon: 'bi bi-search', descripcion: 'Todas las búsquedas en internet que se hicieron con tu cuenta.' },
				{ key: 'imagenes', label: 'Imágenes generadas', icon: 'bi bi-image', descripcion: 'Las imágenes que tu asistente generó con ChatGPT.' },
				{ key: 'embeddings', label: 'Embeddings', icon: 'bi bi-diagram-3', descripcion: 'La búsqueda inteligente de tus artículos.' },
			]
			const puede = this.puede_configurar_mcp
			return lista.filter(function (item) {
				return puede || item.key !== 'conexiones'
			})
		},
		/**
		 * La sección elegida (o la primera si la clave no existe).
		 *
		 * @returns {Object}
		 */
		seccion() {
			const self = this
			return this.secciones.filter(function (item) {
				return item.key === self.tab
			})[0] || this.secciones[0]
		},
	},
	methods: {
		/**
		 * Al abrir: vuelve a «Cómo trabaja» y descarta el detalle de consumo de la apertura anterior, para
		 * que las secciones de uso pidan el del mes actual.
		 */
		al_abrir() {
			this.tab = 'como_trabaja'
			this.$store.commit('ai_chat/setConsumoDetalle', null)
			this.$store.commit('ai_chat/setConsumoPeriodo', null)
		},
	},
}
</script>
<style lang="sass">
// 🔴 MISMO MOTIVO Y MISMO ESCALÓN que el modal de cuenta corriente del chat
// (CuentaCorrienteDeMencion.vue): BootstrapVue le mide al div externo del modal un z-index
// inline (~1040) que lo dejaría DETRÁS del panel del chat (overlay 1055). Este modal se abre
// desde el engranaje de la sidebar del panel y desde el título del mostrador, así que tiene
// que ganarle al panel. Comparte el 1066 del modal de cuenta corriente porque los dos nunca
// están abiertos a la vez (mientras un modal bloquea el fondo no se puede disparar el otro), y
// queda ABAJO de los toasts (1067), que avisan si el guardado salió o no. Renumerado el
// 21/9/2026 por mostrador-fotos-y-modales, que insertó tres modales nuevos más abajo en el
// escalón (ver el comentario completo en InformeAbierto.vue).
//
// El id lo arma bootstrap-vue a partir del id del <b-modal>: si cambia uno, cambia el otro.
#configuracion-agente___BV_modal_outer_
	z-index: 1066 !important

// Las medidas son las del modal de configuración del agente de WhatsApp (whatsapp/config/Index.vue);
// los colores salen de tokens del tema (los --config-panel-* de _dark_theme.sass y los generales), así
// el modo oscuro anda solo.
.config-asistente-shell
	border: 0 !important
	border-radius: 22px !important
	overflow: hidden
	.modal-body
		padding: 0
.config-asistente
	display: flex
	min-height: 620px
	background: var(--bg-card)
.config-asistente__nav
	width: 220px
	flex: 0 0 220px
	padding: 26px 14px
	background: var(--config-panel-nav-bg)
	border-right: 1px solid var(--color-border-secondary)
	> button
		display: flex
		align-items: center
		gap: 12px
		width: 100%
		border: 0
		border-radius: 10px
		background: transparent
		color: var(--color-text-secondary)
		padding: 12px 14px
		text-align: left
		font-size: 13px
		margin-bottom: 5px
		cursor: pointer
		box-shadow: none
		&.is-active
			background: var(--config-panel-activo-bg)
			color: var(--config-panel-activo-texto)
			font-weight: 700
		&:hover
			background: var(--config-panel-nav-hover)
		&.is-active:hover
			background: var(--config-panel-activo-bg)
.config-asistente__brand
	display: flex
	align-items: center
	gap: 12px
	margin: 0 10px 30px
	font-size: 16px
	font-weight: 700
	color: var(--color-text-primary)
	> span
		font-size: 32px
		color: var(--config-panel-marca)
	small
		display: block
		font-size: 11px
		font-weight: 400
		color: var(--color-text-secondary)
.config-asistente__contenido
	flex: 1
	min-width: 0
	padding: 32px
	max-height: 80vh
	overflow-y: auto
.config-asistente__header
	display: flex
	justify-content: space-between
	align-items: flex-start
	gap: 12px
	margin-bottom: 26px
	small
		font-size: 9px
		letter-spacing: .12em
		color: var(--color-text-secondary)
		font-weight: 700
	h2
		font-size: 24px
		font-weight: 700
		color: var(--color-text-primary)
		margin: 8px 0
	p
		color: var(--color-text-secondary)
		font-size: 13px
		margin: 0
	button
		background: var(--bg-section)
		border: 0
		border-radius: 9px
		width: 32px
		height: 32px
		color: var(--color-text-secondary)
		flex-shrink: 0
		box-shadow: none

// Piezas compartidas por las cinco secciones de uso (Uso del plan, Tokens, Búsquedas, Imágenes y
// Embeddings): la tarjeta, las cifras grandes, la lista de renglones y los avisos. Cada sección sólo
// agrega lo suyo en su propio archivo.
.config-uso
	display: flex
	flex-direction: column
	gap: 14px
	min-width: 0

	&__estado
		font-size: .9rem
		color: var(--color-text-secondary)

		p
			margin: 0

	// Un botón que se lee como texto (Reintentar): sin fondo, sin borde y sin la sombra que el sistema le pone a todo <button>.
	&__link
		background: none
		border: none
		padding: 0
		box-shadow: none
		font-size: .85rem
		color: var(--color-primary)

		&:hover
			text-decoration: underline

	// El selector de mes: la etiqueta y el select, pegados a la izquierda.
	&__periodo
		display: flex
		align-items: center
		gap: 10px

		label
			margin: 0
			font-size: .85rem
			font-weight: 600
			color: var(--color-text-secondary)

		.custom-select
			max-width: 240px

	&__tarjeta
		min-width: 0
		padding: 16px
		border-radius: 12px
		border: 1.5px solid var(--color-border)
		background: var(--bg-card)

	&__subtitulo
		font-size: .98rem
		font-weight: 700
		color: var(--color-text-primary)
		margin: 0 0 10px 0

	// La cifra principal de una tarjeta (los dólares) y, debajo, su detalle atenuado.
	&__cifra
		font-size: 1.6rem
		font-weight: 700
		line-height: 1.2
		color: var(--color-text-primary)
		margin: 0

	&__cifra-detalle
		font-size: .85rem
		color: var(--color-text-secondary)
		margin: 2px 0 0 0

	// Lista de renglones: a la izquierda el texto (que se parte donde haga falta) y a la derecha el valor.
	&__lista
		list-style: none
		margin: 14px 0 0 0
		padding: 0
		min-width: 0

	&__fila
		display: grid
		grid-template-columns: minmax(0, 1fr) auto
		gap: 12px
		align-items: start
		padding: 10px 0
		border-top: 1px solid var(--color-border-secondary)

	&__fila-texto
		min-width: 0
		font-size: .88rem
		color: var(--color-text-primary)
		overflow-wrap: anywhere

		small
			display: block
			font-size: .75rem
			color: var(--color-text-secondary)

	&__fila-valor
		font-size: .85rem
		font-weight: 600
		text-align: right
		color: var(--color-text-primary)

	&__vacio
		font-size: .85rem
		color: var(--color-text-secondary)
		margin: 12px 0 0 0

	&__nota
		font-size: .8rem
		line-height: 1.4
		color: var(--color-text-secondary)
		margin: 0

@media (max-width: 991px)
	.config-asistente__nav
		width: 180px
		flex-basis: 180px
		padding: 24px 9px
	.config-asistente__contenido
		padding: 24px
@media (max-width: 600px)
	.config-asistente
		min-height: 500px
	.config-asistente__nav
		width: 66px
		flex-basis: 66px
		padding: 18px 7px
		> button
			justify-content: center
			padding: 13px 5px
			font-size: 18px
			span
				display: none
	.config-asistente__brand
		margin: 0 0 24px
		justify-content: center
		div
			display: none
	.config-asistente__contenido
		padding: 18px 13px
	.config-asistente__header h2
		font-size: 20px
</style>
