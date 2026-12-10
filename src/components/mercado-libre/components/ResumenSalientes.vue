<template>
	<div class="meli-resumen-salientes">
		<div class="meli-resumen-salientes__chips">
			<button
			type="button"
			class="totales-chip meli-resumen-salientes__chip meli-resumen-salientes__chip--errores"
			:class="{
				'meli-resumen-salientes__chip--con-errores': hay_errores,
				'meli-resumen-salientes__chip--activo': modo_errores,
			}"
			:disabled="!hay_errores && !modo_errores"
			:aria-pressed="modo_errores ? 'true' : 'false'"
			data-testid="meli-salientes-chip-errores"
			@click="alternar_errores">
				<span class="totales-chip__icon-wrap">
					<i class="icon-exclamation"></i>
				</span>
				<span class="totales-chip__body">
					<span class="totales-chip__label">Publicaciones con error</span>
					<span class="totales-chip__value">{{ numero(resumen.errores_vigentes) }}</span>
				</span>
			</button>

			<div
			class="totales-chip totales-chip--positivo meli-resumen-salientes__chip"
			data-testid="meli-salientes-chip-sincronizados">
				<span class="totales-chip__icon-wrap">
					<i class="icon-check"></i>
				</span>
				<span class="totales-chip__body">
					<span class="totales-chip__label">Sincronizados con Mercado Libre</span>
					<span class="totales-chip__value">{{ numero(resumen.publicaciones_sincronizadas) }}</span>
				</span>
			</div>
		</div>

		<p
		v-if="modo_errores"
		class="meli-resumen-salientes__aviso">
			Mostrando las publicaciones con error sin corregir de todas las fechas.
			<b-button
			variant="link"
			size="sm"
			class="meli-resumen-salientes__volver"
			data-testid="meli-salientes-volver-hoy"
			@click="volver_a_hoy">
				Volver a las de hoy
			</b-button>
		</p>
	</div>
</template>
<script>
/**
 * Tarjetas de arriba de la tabla de Publicaciones (salientes): errores sin corregir (al tocarla
 * muestra todos, de cualquier fecha) y productos sincronizados con Mercado Libre.
 *
 * Los números se piden al montarse, o sea cada vez que se entra a la solapa.
 */
export default {
	name: 'MeliResumenSalientes',
	computed: {
		resumen() {
			return this.$store.state.sync_to_meli_article.resumen_salientes
		},
		modo_errores() {
			return this.$store.state.sync_to_meli_article.modo_errores
		},
		hay_errores() {
			return Number(this.resumen.errores_vigentes) > 0
		},
	},
	created() {
		this.$store.dispatch('sync_to_meli_article/get_resumen')
	},
	methods: {
		/**
		 * Un número con separador de miles, o "—" mientras no llegó.
		 *
		 * @param {Number|null} valor
		 * @returns {String}
		 */
		numero(valor) {
			if (valor === null || typeof valor == 'undefined') {
				return '—'
			}
			return Number(valor).toLocaleString('es-AR')
		},
		/**
		 * Entra al listado de errores o, si ya está en él, vuelve a las publicaciones de hoy. Al
		 * entrar se refresca el número para que coincida con lo que se lista.
		 *
		 * @returns {void}
		 */
		alternar_errores() {
			if (this.modo_errores) {
				this.volver_a_hoy()
				return
			}
			this.$store.dispatch('sync_to_meli_article/ver_errores_vigentes')
			this.$store.dispatch('sync_to_meli_article/get_resumen')
		},
		volver_a_hoy() {
			this.$store.dispatch('sync_to_meli_article/volver_a_hoy')
		},
	},
}
</script>
<style lang="sass">
.meli-resumen-salientes
	margin: 12px 0

.meli-resumen-salientes__chips
	display: flex
	flex-wrap: wrap
	gap: 10px

.meli-resumen-salientes__chip
	min-width: 220px
	// El de errores es un botón y el otro un div: sin esto, en teléfono el div queda centrado
	justify-content: flex-start
	text-align: left

// El chip de errores es un botón: toma la letra de la página
button.meli-resumen-salientes__chip
	font: inherit
	cursor: pointer

	&:disabled
		cursor: default

.meli-resumen-salientes__chip--con-errores
	.totales-chip__icon-wrap
		background: var(--fila-sync-error-bg)
		color: var(--fila-sync-error-acento)

	.totales-chip__value
		color: var(--fila-sync-error-acento)

.meli-resumen-salientes__chip--activo
	border-color: var(--fila-sync-error-acento)
	box-shadow: 0 0 0 1px var(--fila-sync-error-acento)

.meli-resumen-salientes__aviso
	margin: 8px 0 0
	color: var(--color-text-secondary)

.meli-resumen-salientes__volver
	padding: 0 0 0 6px
	vertical-align: baseline

@media (max-width: 576px)
	.meli-resumen-salientes__chips
		flex-direction: column
</style>
