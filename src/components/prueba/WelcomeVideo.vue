<template>
	<div class="welcome-video">
		<button type="button" class="welcome-video__play" title="Continuar con Lucas" @click="open_video">
			<span>Continuar con Lucas<strong v-if="position">Desde {{ position }}</strong></span>
			<i class="bi bi-play-circle-fill" aria-hidden="true"></i>
		</button>
		<button type="button" class="welcome-video__remove" :disabled="saving" @click="remove_video">
			{{ saving ? 'Quitando…' : 'Quitar de la barra' }}
		</button>
	</div>
</template>
<script>
import { recorrido_del_dueno, posicion_para_retomar, tiempo_visible, save_welcome_action } from './primer-recorrido'

export default {
	data() {
		return { saving: false }
	},
	computed: {
		/** Muestra la posición que corresponde a la reproducción, incluidos los saltos entre capítulos. */
		position() {
			const ms = posicion_para_retomar(recorrido_del_dueno(this.$store.state.auth.user))
			return ms > 0 ? tiempo_visible(ms) : ''
		},
	},
	methods: {
		/** Reutiliza el video con su cola de reanudación y capítulos. */
		open_video() {
			if (!this.saving) this.$bvModal.show('prueba-primer-recorrido')
		},
		/** El acceso desaparece solo si el servidor confirmó el retiro para esta cuenta. */
		remove_video() {
			if (this.saving) return
			this.saving = true
			let self = this
			return save_welcome_action(this, 'quitar').then(function (saved) {
				self.saving = false
				if (!saved && !self._isDestroyed) self.$toast.error('No pudimos quitar el video. Volvé a intentar.')
			})
		},
	},
}
</script>

<style lang="sass" scoped>
.welcome-video
	flex: none
	margin: 6px 8px
	border-radius: 10px
	background: #253455
	color: white
	button
		background: transparent
		border: 0
		text-align: left
		color: inherit
		&:hover, &:focus-visible
			text-decoration: underline
		&:focus-visible
			outline: 2px solid #abcfff
			outline-offset: -2px
	&__play
		display: flex
		align-items: center
		justify-content: space-between
		width: 100%
		padding: 9px 8px 4px 12px
		font-size: .875rem
		line-height: 1.3
		strong
			display: block
			font-size: .8rem
			color: #b9d8ff
		i
			font-size: 1.4rem
			width: 24px
			flex: none
			color: #adcfff
	&__remove
		margin-left: 4px
		padding: 4px 8px 8px
		font-size: .8rem
		opacity: .85
</style>
