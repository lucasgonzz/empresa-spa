<template>
	<div
	class="sistema-bloqueado"
	data-testid="sistema-bloqueado">
		<!--
			Pantalla del sistema bloqueado por cobranza (misión cobranza-sincronia-y-bloqueo, 30/11/2026). Es una
			ruta PÚBLICA: se llega por el 403 `sistema_bloqueado` que contesta la API (en cualquier ruta con sesión
			o en el login) y no hay usuario autenticado detrás: el servidor ya cerró la sesión. A propósito no hay
			botón para insistir: se desbloquea desde administración, no volviendo a probar.
		-->
		<div class="sistema-bloqueado__tarjeta">
			<i class="bi bi-lock-fill sistema-bloqueado__icono" aria-hidden="true"></i>
			<h1 class="sistema-bloqueado__titulo">Tu sistema fue bloqueado</h1>
			<p class="sistema-bloqueado__texto">Contactate con administración para restablecerlo.</p>
			<a
			v-if="link_whatsapp"
			:href="link_whatsapp"
			target="_blank"
			rel="noopener"
			data-testid="sistema-bloqueado-whatsapp"
			class="btn btn-success btn-lg sistema-bloqueado__whatsapp">
				<i class="bi bi-whatsapp" aria-hidden="true"></i>
				Escribir a administración por WhatsApp
			</a>
			<router-link
			:to="{ name: 'login' }"
			class="sistema-bloqueado__volver">
				Ir al inicio de sesión
			</router-link>
		</div>
	</div>
</template>
<script>
export default {
	name: 'SistemaBloqueado',
	computed: {
		/**
		 * WhatsApp de administración que mandó la API con la marca (o null si no hay).
		 *
		 * @returns {string|null}
		 */
		whatsapp_soporte() {
			return this.$store.state.sistema_bloqueado.whatsapp_soporte
		},
		/**
		 * Link de wa.me con el número de administración (sólo dígitos) y el primer mensaje escrito.
		 * Sin número válido devuelve null y la pantalla no dibuja el botón.
		 *
		 * @returns {string|null}
		 */
		link_whatsapp() {
			if (!this.whatsapp_soporte) {
				return null
			}
			// Número sin signos ni espacios, como lo pide wa.me.
			let digitos = String(this.whatsapp_soporte).replace(/\D/g, '')
			if (!digitos) {
				return null
			}
			let texto = encodeURIComponent('Hola, mi sistema de ComercioCity figura bloqueado y quiero restablecerlo.')
			return 'https://wa.me/' + digitos + '?text=' + texto
		},
	},
}
</script>
<style lang="sass">
.sistema-bloqueado
	display: flex
	align-items: center
	justify-content: center
	min-height: 100vh
	padding: 1rem
	background: var(--bg-card, #ffffff)

.sistema-bloqueado__tarjeta
	display: flex
	flex-direction: column
	align-items: center
	text-align: center
	max-width: 520px
	width: 100%
	padding: 2rem 1.5rem

.sistema-bloqueado__icono
	font-size: 3rem
	color: var(--color-text-secondary, #6b7280)
	margin-bottom: 0.5rem

.sistema-bloqueado__titulo
	font-size: 1.75rem
	font-weight: 700
	color: var(--color-text-primary, #111827)
	margin-bottom: 0.75rem

.sistema-bloqueado__texto
	font-size: 1rem
	color: var(--color-text-primary, #111827)
	margin-bottom: 1.5rem

.sistema-bloqueado__whatsapp
	display: inline-flex
	align-items: center
	gap: 0.5rem
	width: 100%
	justify-content: center

.sistema-bloqueado__volver
	margin-top: 1rem
	font-size: 0.875rem
	color: var(--color-text-secondary, #6b7280)
</style>
