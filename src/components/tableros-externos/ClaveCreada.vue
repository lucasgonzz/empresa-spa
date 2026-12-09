<template>
	<b-modal
	:visible="!!clave"
	title="Tu clave está lista"
	hide-footer
	no-close-on-backdrop
	no-close-on-esc
	modal-class="clave-creada"
	@hidden="cerrar">

		<b-alert show variant="warning">
			Guardala ahora: es la única vez que se muestra. Si la perdés, revocala y creá otra.
		</b-alert>

		<p v-if="nombre" class="clave-creada__nombre">Clave «{{ nombre }}»</p>

		<div class="clave-creada__caja">
			<code class="clave-creada__clave" data-testid="tableros-externos-clave-creada">{{ clave }}</code>
		</div>

		<div class="clave-creada__acciones">
			<b-button variant="primary" @click="copiar">{{ copiada ? 'Copiada' : 'Copiar' }}</b-button>
			<b-button variant="outline-secondary" @click="cerrar">Ya la guardé</b-button>
		</div>

	</b-modal>
</template>
<script>
/*
	Modal de la clave recién creada. Muestra la clave en claro UNA vez, con su botón Copiar. No la guarda en ningún
	lado: al cerrarse avisa al orquestador (`cerrar`), que la borra de la memoria.
*/
export default {
	props: {
		/* Clave en claro; vacía/null = modal cerrado. */
		clave: { type: String, default: null },
		/* Nombre de la clave, para el encabezado. */
		nombre: { type: String, default: '' },
	},
	data() {
		return {
			/* true un momento después de copiar. */
			copiada: false,
		}
	},
	methods: {
		/**
		 * Copia la clave al portapapeles (con una alternativa para navegadores sin la API moderna).
		 *
		 * @returns {void}
		 */
		copiar() {
			let self = this
			let texto = this.clave || ''
			let listo = function() {
				self.copiada = true
				setTimeout(function() {
					self.copiada = false
				}, 2000)
			}
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(texto).then(listo).catch(function() {
					self.copiar_con_seleccion(texto, listo)
				})
				return
			}
			this.copiar_con_seleccion(texto, listo)
		},
		/**
		 * Alternativa de copia: un campo temporal seleccionado y `execCommand('copy')`.
		 *
		 * @param {String} texto
		 * @param {Function} listo Se llama si se pudo copiar.
		 * @returns {void}
		 */
		copiar_con_seleccion(texto, listo) {
			let campo = document.createElement('textarea')
			campo.value = texto
			document.body.appendChild(campo)
			campo.select()
			if (document.execCommand('copy')) {
				listo()
			}
			document.body.removeChild(campo)
		},
		/**
		 * Cierra el modal: el orquestador borra la clave.
		 *
		 * @returns {void}
		 */
		cerrar() {
			this.copiada = false
			this.$emit('cerrar')
		},
	},
}
</script>
<style lang="sass">
.clave-creada
	&__nombre
		margin: 0 0 6px
		font-weight: 600
	&__caja
		overflow-x: auto
		padding: 10px
		border-radius: 6px
		background: var(--color-surface-muted, #f1f3f5)
	&__clave
		white-space: nowrap
		user-select: all
	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-top: 12px
</style>
