<template>
	<b-modal
	id="lote-detalle"
	size="lg"
	modal-class="lote-detalle"
	scrollable
	:title="titulo">

		<template v-if="lote">

			<datos-del-lote
			:lote="lote"
			@guardado="al_guardar_datos"></datos-del-lote>

			<trazabilidad :lote="lote"></trazabilidad>

			<baja-de-lote
			:lote="lote"
			@baja="al_dar_de_baja"></baja-de-lote>

		</template>

		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide('lote-detalle')">
				Cerrar
			</b-button>
		</template>

	</b-modal>
</template>
<script>
/*
	Detalle de un lote (modal): sus datos editables, la trazabilidad en los dos sentidos (de dónde
	vino y a dónde fue) y la baja del saldo que le queda. Orquestador: solo layout y registro de
	sub-componentes; cada uno pide y guarda lo suyo.

	Eventos:
	- lote-modificado: cambió algo que afecta a la lista (datos guardados o baja hecha).
*/
export default {
	components: {
		DatosDelLote: () => import('@/components/lotes/modals/detalle-lote/DatosDelLote'),
		Trazabilidad: () => import('@/components/lotes/modals/detalle-lote/Trazabilidad'),
		BajaDeLote: () => import('@/components/lotes/modals/detalle-lote/BajaDeLote'),
	},
	props: {
		/* Lote (ya normalizado) que se está mirando; null con el modal cerrado. */
		lote: {
			type: Object,
			default: null,
		},
	},
	computed: {
		/**
		 * Título del modal: el artículo y el lote.
		 *
		 * @returns {String}
		 */
		titulo() {
			if (!this.lote) {
				return 'Lote'
			}
			let nombre_lote = this.lote.is_unidentified ? 'Sin identificar' : this.lote.code
			return this.lote.article_name + ' · ' + nombre_lote
		},
	},
	methods: {
		/**
		 * Se guardaron los datos del lote: se avisa para recargar la lista.
		 *
		 * @returns {void}
		 */
		al_guardar_datos() {
			this.$emit('lote-modificado')
		},
		/**
		 * Se dio de baja el lote: se cierra el detalle y se avisa para recargar la lista.
		 *
		 * @returns {void}
		 */
		al_dar_de_baja() {
			this.$bvModal.hide('lote-detalle')
			this.$emit('lote-modificado')
		},
	},
}
</script>
<style lang="sass">
// Mismo trato de inputs que el resto de los modales prolijos (contexto/estilo_interfaz_empresa.md §3).
#lote-detalle
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

// Teléfono: el detalle ocupa toda la pantalla.
@media (max-width: 575.98px)
	.lote-detalle
		.modal-dialog
			margin: 0
			max-width: none
			height: 100%
		.modal-content
			min-height: 100%
			border-radius: 0
</style>
