<template>
	<a
	v-if="recap"
	class="acceso-recap"
	:class="{ 'acceso-recap--movil': movil }"
	:href="recap.url"
	target="_blank"
	rel="noopener noreferrer"
	:aria-label="movil ? 'Ver tu recap ' + recap.year : null"
	:title="'Tu ' + recap.year + ' en ComercioCity · Se abre en otra pestaña'"
	data-testid="acceso-recap"
	@click="al_hacer_clic">
		<span v-if="!movil" class="acceso-recap__textos">
			<span class="acceso-recap__titulo">Tu {{ recap.year }}</span>
			<span class="acceso-recap__detalle">Mirá tu resumen del año</span>
		</span>
		<span class="acceso-recap__icono" aria-hidden="true">
			<i class="bi bi-stars"></i>
		</span>
	</a>
</template>

<script>
/**
 * Ítem especial «Tu {año}» de la barra de navegación (misión recap-anual-link, CA14 y CA15).
 *
 * Es el primer renglón de la barra (ranuras `nav_top` y `nav_top_mobile` de nav/Index.vue) y lleva
 * al recap anual del negocio, que vive en una página pública del admin. Se muestra sólo al dueño
 * real con sesión propia mientras `user.recap_anual` (contrato C3, lo arma la API) traiga el año y
 * la url: la API ya lo manda en null para empleados, soporte, login maestro y recap ya visto.
 * Acá se repiten esas condiciones por si el usuario viene de una API anterior o de un reemplazo.
 *
 * Es un enlace común (`<a target="_blank">`) y no una ventana abierta por código: así no lo frena el
 * bloqueador de ventanas emergentes. Tras el clic se oculta en la sesión (`auth/hide_recap_anual`), diferido
 * para no sacar el enlace del DOM antes de que el navegador navegue. Si lo abrió y no lo empezó,
 * vuelve a aparecer en el próximo ingreso (el servidor sigue diciendo «no visto»).
 */
export default {
	props: {
		/** Versión compacta (sólo el ícono) para la cabecera fija del teléfono. */
		movil: Boolean,
	},
	computed: {
		/**
		 * Recap a mostrar `{year, url}`, o null si no corresponde dibujar el ítem.
		 *
		 * @returns {{year: number, url: string}|null}
		 */
		recap() {
			const auth = this.$store.state.auth
			const demo = this.$store.state.demo
			const user = auth.user
			if (!auth.authenticated || !user || auth.version_bloqueada || auth.sesion_sin_conexion) return null
			if (user.owner_id || user.es_sesion_soporte || user.es_acceso_maestro || user.es_sesion_demo) return null
			if (demo && demo.es_demo) return null
			const recap = user.recap_anual
			if (!recap || !recap.year || typeof recap.url !== 'string' || !/^https?:\/\//i.test(recap.url)) return null
			return recap
		},
	},
	methods: {
		/**
		 * Programa el ocultamiento del ítem. No frena el evento: el enlace tiene que abrirse.
		 *
		 * @returns {void}
		 */
		al_hacer_clic() {
			const store = this.$store
			// Se usa el store capturado: el componente puede destruirse antes de que venza el plazo.
			setTimeout(function () {
				store.commit('auth/hide_recap_anual')
			}, 300)
		},
	},
}
</script>

<style lang="sass" scoped>
// La barra es siempre oscura (NavVertical, $nav_bg #16181d), en tema claro y oscuro.
.acceso-recap
	position: relative
	display: flex
	align-items: center
	justify-content: space-between
	flex: 0 0 auto
	gap: .5rem
	width: calc(100% - 16px)
	min-height: 44px
	margin: 4px 8px
	padding: 4px 6px 4px 12px
	color: #fff
	text-decoration: none
	background: linear-gradient(135deg, rgba(11, 132, 248, .30), rgba(58, 49, 252, .30))
	border: 1px solid rgba(139, 148, 255, .35)
	border-radius: 8px
	animation: acceso-recap-entrada .35s ease-out both
	// Único acento cálido: un punto naranja en la esquina, como un confeti.
	&::after
		content: ''
		position: absolute
		top: 5px
		right: 5px
		width: 7px
		height: 7px
		border-radius: 50%
		background: #FA7E06
	&:hover, &:focus-visible
		color: #fff
		text-decoration: none
		background: linear-gradient(135deg, rgba(11, 132, 248, .48), rgba(58, 49, 252, .48))
	&:focus-visible
		outline: 2px solid #a5b4fc
		outline-offset: -2px
	&__textos
		display: flex
		flex-direction: column
		align-items: flex-start
		text-align: left
		min-width: 0
		line-height: 1.15
	&__titulo
		font-size: .9rem
		font-weight: 600
	&__detalle
		overflow: hidden
		white-space: nowrap
		text-overflow: ellipsis
		font-size: .72rem
		color: rgba(255, 255, 255, .72)
	// Con la barra contraída sólo se ven los 56 px de la derecha: el ícono va ahí.
	&__icono
		display: grid
		place-items: center
		width: 30px
		height: 30px
		flex: 0 0 auto
		font-size: 1rem
		border-radius: 10px
		background: linear-gradient(135deg, #0B84F8, #3A31FC)
	&--movil
		width: 44px
		min-height: 44px
		margin: 0 0 0 auto
		padding: 6px
		justify-content: center
		&::after
			top: 4px
			right: 4px

@keyframes acceso-recap-entrada
	from
		opacity: 0
		transform: translateY(-4px)
	to
		opacity: 1
		transform: none

@media (prefers-reduced-motion: reduce)
	.acceso-recap
		animation: none
</style>
