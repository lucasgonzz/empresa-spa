<template>
	<b-modal
	:id="modal_id"
	title="Corregir la respuesta del agente"
	hide-footer
	@hidden="reiniciar">
		<!-- Lo que dijo el agente: es el «antes» de la corrección. -->
		<p class="whatsapp-correction__label">
			El agente respondió:
		</p>
		<p class="whatsapp-correction__agent">
			{{ texto_del_agente }}
		</p>

		<div class="form-group">
			<label :for="id_del_texto">
				¿Cómo te hubiese gustado la respuesta o qué estuvo mal?
			</label>
			<textarea
			:id="id_del_texto"
			v-model="text"
			class="form-control"
			rows="4"
			maxlength="2000"
			placeholder="Ej.: tendría que haber ofrecido separar el producto"></textarea>
		</div>

		<!-- Las dos opciones arrancan SIN elegir: hay que decidir si vale para siempre o sólo para este caso. -->
		<fieldset class="form-group">
			<legend class="whatsapp-correction__legend">
				¿Para siempre o sólo este caso?
			</legend>
			<div class="custom-control custom-radio">
				<input
				:id="id_del_texto + '-siempre'"
				v-model="scope"
				type="radio"
				class="custom-control-input"
				value="siempre">
				<label
				class="custom-control-label"
				:for="id_del_texto + '-siempre'">
					Para siempre (el agente lo aprende cuando el dueño lo apruebe)
				</label>
			</div>
			<div class="custom-control custom-radio">
				<input
				:id="id_del_texto + '-caso'"
				v-model="scope"
				type="radio"
				class="custom-control-input"
				value="caso">
				<label
				class="custom-control-label"
				:for="id_del_texto + '-caso'">
					Sólo este caso
				</label>
			</div>
		</fieldset>

		<p class="text-muted whatsapp-correction__hint">
			Al cliente no se le manda nada.
		</p>

		<div class="whatsapp-correction__actions">
			<b-button
			variant="outline-secondary"
			:disabled="guardando"
			@click="$bvModal.hide(modal_id)">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			:disabled="!puede_guardar || guardando"
			@click="guardar">
				Guardar
			</b-button>
		</div>
	</b-modal>
</template>
<script>
/**
 * Modal de «Corregir» una respuesta del agente de WhatsApp que ya se envió (misión aprendizajes-agente-wpp).
 *
 * El usuario escribe cómo le hubiese gustado la respuesta (o qué estuvo mal) y elige si vale para siempre
 * (el agente lo puede aprender, con la aprobación del dueño) o sólo para este caso (se guarda pero no genera
 * aprendizaje). Guarda por `whatsapp_agent_learning/createCorrection`. No manda nada al cliente final.
 *
 * Sin imports a propósito (sólo usa lo que le da Vue): lo prueban los tests de node.
 */
export default {
	data() {
		return {
			// Mensaje del agente que se está corrigiendo (null con el modal cerrado).
			message: null,
			// Lo que escribió la persona.
			text: '',
			// Alcance elegido: null (sin elegir) | 'siempre' | 'caso'. Arranca SIN valor por defecto.
			scope: null,
			// Está guardando (evita el doble clic).
			guardando: false,
		}
	},
	computed: {
		/**
		 * Id único del modal por instancia (el sidebar y la vista completa tienen cada uno su `Messages`).
		 *
		 * @returns {string}
		 */
		modal_id() {
			return 'whatsapp-correction-' + this._uid
		},
		/**
		 * Prefijo de los ids de los controles del formulario.
		 *
		 * @returns {string}
		 */
		id_del_texto() {
			return this.modal_id + '-texto'
		},
		/**
		 * Lo que dijo el agente en el mensaje que se corrige.
		 *
		 * @returns {string}
		 */
		texto_del_agente() {
			return this.message ? this.message.body : ''
		},
		/**
		 * Se puede guardar cuando hay texto (no sólo espacios) y se eligió el alcance.
		 *
		 * @returns {boolean}
		 */
		puede_guardar() {
			return String(this.text).trim() !== '' && (this.scope === 'siempre' || this.scope === 'caso')
		},
	},
	methods: {
		/**
		 * Abre el modal para corregir un mensaje del agente.
		 *
		 * @param {Object} message Mensaje del agente ya enviado.
		 */
		abrir(message) {
			this.reiniciar()
			this.message = message
			this.$bvModal.show(this.modal_id)
		},
		/**
		 * Deja el formulario como nuevo (texto vacío y alcance sin elegir).
		 */
		reiniciar() {
			this.message = null
			this.text = ''
			this.scope = null
			this.guardando = false
		},
		/**
		 * Guarda la corrección. Con «para siempre» avisa que el dueño la tiene que aprobar; con «sólo este caso»
		 * aclara que no genera aprendizaje.
		 */
		guardar() {
			if (!this.puede_guardar || this.guardando || !this.message) {
				return
			}
			let self = this
			let alcance_elegido = this.scope
			this.guardando = true
			this.$store.dispatch('whatsapp_agent_learning/createCorrection', {
				message_id: this.message.id,
				text: String(this.text).trim(),
				scope: alcance_elegido,
			})
				.then(function () {
					self.guardando = false
					self.$bvModal.hide(self.modal_id)
					self.$toast.success(alcance_elegido === 'siempre'
						? 'Corrección guardada. El agente la aprende cuando el dueño la apruebe.'
						: 'Corrección guardada. Vale sólo para este caso.')
				})
				.catch(function (err) {
					self.guardando = false
					let status = err && err.response && err.response.status
					let data = err && err.response && err.response.data
					if (status == 404 || status == 409) {
						self.$toast.error('Esta función todavía no está disponible en tu sistema.')
						return
					}
					self.$toast.error((data && data.message) || 'No se pudo guardar la corrección.')
				})
		},
	},
}
</script>
<style lang="sass">
.whatsapp-correction
	&__label
		font-weight: 600
		margin-bottom: 4px
	&__legend
		font-size: 1rem
		font-weight: 400
		line-height: 1.5
		margin-bottom: .5rem
		width: auto
	&__agent
		background: #f4f6fb
		border-radius: 10px
		padding: 10px 12px
		white-space: pre-wrap
		word-break: break-word
	&__hint
		font-size: .85rem
	&__actions
		display: flex
		justify-content: flex-end
		gap: 8px
		flex-wrap: wrap
</style>
