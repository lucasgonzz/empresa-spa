<template>
<div class="third-party-list">

	<p
	v-if="!cargando && !terceros.length"
	class="third-party-list__vacio">
		Este cliente todavía no tiene terceros cargados. Buscá un cliente arriba o cargá los datos a mano.
	</p>

	<p
	v-if="terceros.length"
	class="third-party-list__titulo">
		Terceros de este cliente
	</p>

	<!-- Un clic en la fila elige al tercero; el lápiz edita y el tacho borra. -->
	<b-list-group class="third-party-list__grupo">
		<b-list-group-item
		v-for="tercero in terceros"
		:key="tercero.id"
		button
		class="third-party-list__fila"
		data-testid="tercero-fila"
		@click="$emit('elegir', tercero)">
			<span class="third-party-list__datos">
				<strong class="third-party-list__nombre">{{ tercero.name }}</strong>
				<span class="third-party-list__detalle">{{ detalle(tercero) }}</span>
			</span>
			<span class="third-party-list__iconos">
				<b-button
				variant="link"
				class="third-party-list__icono"
				title="Editar tercero"
				@click.stop="$emit('editar', tercero)">
					<i class="bi bi-pencil"></i>
				</b-button>
				<b-button
				variant="link"
				class="third-party-list__icono third-party-list__icono--borrar"
				title="Borrar tercero"
				@click.stop="$emit('borrar', tercero)">
					<i class="bi bi-trash"></i>
				</b-button>
			</span>
		</b-list-group-item>
	</b-list-group>

	<b-button
	variant="outline-primary"
	class="third-party-list__nuevo"
	data-testid="tercero-nuevo"
	@click="$emit('nuevo')">
		{{ terceros.length ? 'Cargar otro tercero' : 'Cargar los datos a mano' }}
	</b-button>

</div>
</template>
<script>
import { TIPOS_DE_DOCUMENTO } from '@/utils/billing_third_party'

export default {
	props: {
		// Terceros del cliente (BillingThirdParty serializados).
		terceros: {
			type: Array,
			default: () => [],
		},
		// true mientras se está trayendo la lista (para no mostrar «sin terceros» de más).
		cargando: {
			type: Boolean,
			default: false,
		},
	},
	methods: {
		/**
		 * Línea gris de la fila: documento e IVA («CUIT 30712345671 · Responsable inscripto»).
		 *
		 * @param {Object} tercero
		 * @returns {String}
		 */
		detalle(tercero) {
			let tipo = TIPOS_DE_DOCUMENTO.find(item => item.value == Number(tercero.doc_type))
			let partes = [(tipo ? tipo.text + ' ' : '') + tercero.doc_number]
			if (tercero.iva_condition && tercero.iva_condition.name) {
				partes.push(tercero.iva_condition.name)
			}
			return partes.join(' · ')
		},
	},
}
</script>
<style lang="sass">
.third-party-list
	&__vacio
		font-size: 0.9rem
		color: var(--color-text-secondary)

	// Subtítulo que separa el buscador de la lista de terceros.
	&__titulo
		margin: 0 0 6px
		font-size: 0.8rem
		font-weight: 600
		color: var(--color-text-secondary)

	&__fila
		display: flex
		align-items: center
		justify-content: space-between
		gap: 8px
		min-height: 56px
		border-color: var(--color-border)
		background: var(--bg-section)
		color: var(--color-text-primary)

	&__datos
		display: flex
		flex-direction: column
		min-width: 0
		text-align: left

	&__nombre
		font-weight: 700
		overflow-wrap: anywhere

	&__detalle
		font-size: 0.8rem
		color: var(--color-text-secondary)

	&__iconos
		display: flex
		flex-shrink: 0

	// Área táctil de al menos 44 px en teléfono.
	&__icono
		min-width: 44px
		min-height: 44px
		padding: 0
		display: inline-flex
		align-items: center
		justify-content: center
		color: var(--color-text-secondary)

		&--borrar
			color: var(--btn-peligro-texto)

	&__nuevo
		margin-top: 14px
		min-height: 38px
		border-radius: 10px
		font-weight: 600
</style>
