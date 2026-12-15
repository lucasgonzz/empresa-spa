<template>
	<div class="whatsapp-learnings">
		<!-- La API todavía no tiene esta función (instalación sin actualizar). -->
		<p
		v-if="not_available"
		class="text-muted">
			No disponible todavía en tu sistema.
		</p>
		<div v-else>
			<p class="whatsapp-learnings__fixed">
				Las reglas fijas del sistema (no inventar precios ni stock, no confirmar pagos) siempre ganan sobre estos aprendizajes.
			</p>
			<p
			v-if="loading && !data"
			class="text-muted">
				Cargando...
			</p>
			<div v-if="data">
				<proposed-rules
				:rules="data.propuestas"
				@accept="cambiar_estado($event, 'activa', 'Regla aceptada')"
				@reject="cambiar_estado($event, 'rechazada', 'Regla rechazada')"
				@edit="editar_texto"></proposed-rules>
				<active-rules
				:rules="data.activas"
				:inactive_rules="data.inactivas"
				:activas_count="data.activas_count"
				:tope="data.tope"
				@deactivate="cambiar_estado($event, 'desactivada', 'Regla desactivada')"
				@reactivate="cambiar_estado($event, 'activa', 'Regla reactivada')"
				@edit="editar_texto"></active-rules>
				<data-notices
				:notices="data.avisos_de_datos"
				:unprocessed="data.sin_procesar"
				@resolve="resolver_aviso"
				@retry="reintentar"></data-notices>
				<learning-history
				:events="data.historial"></learning-history>
			</div>
		</div>
	</div>
</template>
<script>
import ActiveRules from '@/components/whatsapp/config/aprendizajes/ActiveRules'
import DataNotices from '@/components/whatsapp/config/aprendizajes/DataNotices'
import LearningHistory from '@/components/whatsapp/config/aprendizajes/LearningHistory'
import ProposedRules from '@/components/whatsapp/config/aprendizajes/ProposedRules'

/**
 * Sección «Aprendizajes» de la configuración del agente de WhatsApp (sólo dueño): orquesta las reglas
 * propuestas, las activas, los avisos de datos y el historial. Los hijos sólo muestran y avisan lo que el
 * usuario hizo; las acciones (con su indicador de carga y su mensaje de error) las ejecuta este componente.
 */
export default {
	components: { ActiveRules, DataNotices, LearningHistory, ProposedRules },
	computed: {
		/**
		 * Todo lo que trajo el GET de aprendizajes (null hasta la primera carga).
		 *
		 * @returns {Object|null}
		 */
		data() {
			return this.$store.state.whatsapp_agent_learning.data
		},
		/**
		 * La pantalla está cargando.
		 *
		 * @returns {boolean}
		 */
		loading() {
			return this.$store.state.whatsapp_agent_learning.loading
		},
		/**
		 * La API todavía no tiene la función.
		 *
		 * @returns {boolean}
		 */
		not_available() {
			return this.$store.state.whatsapp_agent_learning.not_available
		},
	},
	created() {
		// Si el modal ya cargó los datos al abrirse no se vuelve a pedir.
		if (!this.data) {
			this.$store.dispatch('whatsapp_agent_learning/fetch').catch(this.mostrar_error)
		}
	},
	methods: {
		/**
		 * Acepta, rechaza, desactiva o reactiva una regla.
		 *
		 * @param {Object} rule Regla.
		 * @param {string} status Estado nuevo ('activa' | 'rechazada' | 'desactivada').
		 * @param {string} mensaje Aviso de éxito.
		 */
		cambiar_estado(rule, status, mensaje) {
			let self = this
			this.$store.dispatch('whatsapp_agent_learning/setRuleStatus', { id: rule.id, status: status })
				.then(function () {
					self.$toast.success(mensaje)
				})
				.catch(this.mostrar_error)
		},
		/**
		 * Guarda el texto editado de una regla.
		 *
		 * @param {Object} payload `{ rule, text }`.
		 */
		editar_texto(payload) {
			let self = this
			this.$store.dispatch('whatsapp_agent_learning/updateRuleText', { id: payload.rule.id, text: payload.text })
				.then(function () {
					self.$toast.success('Regla guardada')
				})
				.catch(this.mostrar_error)
		},
		/**
		 * Da por resuelto un aviso de dato.
		 *
		 * @param {Object} item Corrección con el aviso.
		 */
		resolver_aviso(item) {
			this.$store.dispatch('whatsapp_agent_learning/resolveNotice', item.id).catch(this.mostrar_error)
		},
		/**
		 * Reintenta una corrección que no se pudo procesar.
		 *
		 * @param {Object} item Corrección.
		 */
		reintentar(item) {
			let self = this
			this.$store.dispatch('whatsapp_agent_learning/retryCorrection', item.id)
				.then(function () {
					self.$toast.success('Reintentando')
				})
				.catch(this.mostrar_error)
		},
		/**
		 * Muestra el error de un pedido: el mensaje de la API si lo trae.
		 *
		 * @param {Object} err Error de axios.
		 */
		mostrar_error(err) {
			let data = err && err.response && err.response.data
			this.$toast.error((data && data.message) || 'No se pudo completar la acción.')
		},
	},
}
</script>
<style lang="sass">
.whatsapp-learnings
	&__fixed
		background: #f4f6fb
		border-radius: 10px
		padding: 10px 12px
		margin-bottom: 20px
		font-size: .85rem
		color: #667086
.learning-block
	margin-bottom: 28px
	h3
		font-size: 15px
		font-weight: 700
		color: #26324d
		margin: 12px 0
	&__empty
		font-size: .85rem
		color: #8993aa
		margin: 0
	&__toggle
		padding-left: 0
.learning-rule
	border: 1px solid #e9ecf4
	border-radius: 12px
	padding: 14px 16px
	margin-bottom: 12px
	background: #fbfcff
	&--inactive
		opacity: .8
	&__text
		font-weight: 700
		color: #26324d
		margin: 0 0 6px
	&__times
		display: inline-block
		font-size: .72rem
		font-weight: 700
		color: #4d5dbb
		background: #e4e8fd
		border-radius: 20px
		padding: 2px 10px
		margin-bottom: 4px
	&__actions
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-top: 12px
.learning-history
	list-style: none
	padding: 0
	margin: 0
	li
		padding: 8px 0
		border-bottom: 1px solid #eff1f7
</style>
