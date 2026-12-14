<template>
	<!--
		Resumen compacto de saldos acumulados de los registros filtrados (clientes o proveedores).
		Se muestra en la barra horizontal del listado, junto al buscador rápido.

		Genérico por `model_name`: ambos modelos comparten las mismas columnas `saldo_pesos` /
		`saldo_dolares`, alimentadas por el mismo CurrentAcountHelper del backend, y el mismo
		mecanismo de filtro (runGlobalSearch / globalSearch()) que ya persiste el total en el store.
	-->
	<div
	class="saldos-filtrados"
	v-if="saldos_filtrados && filtered_count">

		<!-- Chip de suma de saldos en pesos -->
		<div class="saldos-filtrados__chip saldos-filtrados__chip--ars">
			<div class="saldos-filtrados__icon-wrap">
				<i
				class="bi bi-currency-dollar"
				aria-hidden="true"></i>
			</div>
			<div class="saldos-filtrados__body">
				<span class="saldos-filtrados__label">Saldos en pesos</span>
				<span class="saldos-filtrados__value">{{ suma_saldos_pesos }}</span>
				<span class="saldos-filtrados__meta">{{ filtered_count_label }}</span>
			</div>
		</div>

		<!-- Chip de suma de saldos en dólares (misión venta-en-dolares: con la configuración o con plata en dólares) -->
		<div
		v-if="mostrar_chip_dolares"
		class="saldos-filtrados__chip saldos-filtrados__chip--usd">
			<div class="saldos-filtrados__icon-wrap">
				<i
				class="bi bi-currency-exchange"
				aria-hidden="true"></i>
			</div>
			<div class="saldos-filtrados__body">
				<span class="saldos-filtrados__label">Saldos en dólares</span>
				<span class="saldos-filtrados__value">{{ suma_saldos_dolares }}</span>
				<span class="saldos-filtrados__meta">{{ filtered_count_label }}</span>
			</div>
		</div>

	</div>
</template>
<script>
export default {
	props: {
		// Nombre del modelo en snake_case ('client' o 'provider'), igual al namespace del store y
		// al que usan BtnCurrentAcounts/ComercioCityUser para el mismo tipo de componente compartido.
		model_name: {
			type: String,
			required: true,
		},
	},
	computed: {
		/**
		 * Suma de saldos que calculó el backend sobre TODOS los registros que matchean el filtro
		 * vigente (SUM en SQL, sin paginar) — no solo los de la página que se ve en pantalla.
		 * `null` mientras no corrió ninguna búsqueda todavía.
		 *
		 * @returns {Object|null} `{ saldo_pesos, saldo_dolares }`
		 */
		saldos_filtrados() {
			return this.$store.state[this.model_name].saldos_filtrados
		},

		/**
		 * Cantidad total de registros que matchean el filtro vigente (todos, no solo los de la
		 * página actual).
		 *
		 * @returns {number}
		 */
		filtered_count() {
			return this.$store.state[this.model_name].total_filter_results || 0
		},

		/**
		 * Texto descriptivo de cuántos registros suman los totales mostrados, en español y en
		 * minúscula ("1 cliente filtrado" / "3 proveedores filtrados").
		 *
		 * @returns {string}
		 */
		filtered_count_label() {
			if (this.filtered_count === 1) {
				return '1 ' + this.singular(this.model_name).toLowerCase() + ' filtrado'
			}
			return this.filtered_count + ' ' + this.plural(this.model_name).toLowerCase() + ' filtrados'
		},

		/**
		 * ¿Se dibuja el chip de saldos en dólares? Con «Vendo en dólares» prendido, o apagado pero con una
		 * suma en dólares distinta de cero (apagar la configuración nunca esconde plata).
		 *
		 * @returns {boolean}
		 */
		mostrar_chip_dolares() {
			if (this.hasExtencion('ventas_en_dolares')) {
				return true
			}
			let suma = this.saldos_filtrados ? Number(this.saldos_filtrados.saldo_dolares) : 0
			return !isNaN(suma) && suma != 0
		},

		/**
		 * Suma de saldos en pesos de todos los registros filtrados.
		 *
		 * @returns {string}
		 */
		suma_saldos_pesos() {
			return this.price(Number(this.saldos_filtrados.saldo_pesos))
		},

		/**
		 * Suma de saldos en dólares de todos los registros filtrados.
		 *
		 * @returns {string}
		 */
		suma_saldos_dolares() {
			return this.price(Number(this.saldos_filtrados.saldo_dolares))
		},
	},
}
</script>
<style scoped lang="sass">
@import '@/sass/_custom.scss'

// Acentos visuales por moneda (alineados con IconCards)
$accent-ars: #d97706
$accent-usd: #0891b2

.saldos-filtrados
	display: flex
	flex-wrap: wrap
	align-items: center
	gap: 10px
	margin-right: 15px

	&__chip
		display: flex
		align-items: center
		gap: 10px
		padding: 8px 12px
		border-radius: 10px
		border: 1px solid var(--color-border, #e2e8f0)
		background: var(--bg-card, #fff)
		box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06)
		transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease
		min-width: 0

		&:hover
			transform: translateY(-1px)
			box-shadow: 0 6px 16px rgba(15, 23, 42, 0.08)
			border-color: var(--color-border, #cbd5e1)

		&--ars
			.saldos-filtrados__icon-wrap
				background: rgba($accent-ars, 0.12)
				color: $accent-ars

			.saldos-filtrados__value
				color: darken($accent-ars, 8%)

		&--usd
			.saldos-filtrados__icon-wrap
				background: rgba($accent-usd, 0.12)
				color: $accent-usd

			.saldos-filtrados__value
				color: darken($accent-usd, 8%)

	&__icon-wrap
		flex-shrink: 0
		width: 34px
		height: 34px
		border-radius: 8px
		display: flex
		align-items: center
		justify-content: center

		i
			font-size: 1rem
			line-height: 1

	&__body
		display: flex
		flex-direction: column
		min-width: 0
		gap: 1px

	&__label
		font-size: 0.68rem
		font-weight: 600
		color: var(--color-text-secondary, #64748b)
		text-transform: uppercase
		letter-spacing: 0.04em
		line-height: 1.2
		white-space: nowrap

	&__value
		font-size: 1rem
		font-weight: 700
		line-height: 1.2
		white-space: nowrap

	&__meta
		font-size: 0.68rem
		color: var(--color-text-secondary, #94a3b8)
		line-height: 1.2
		white-space: nowrap

	@media screen and (max-width: 576px)
		gap: 8px
		margin-right: 0
		width: 100%

		&__chip
			flex: 1 1 100%

		&__value
			font-size: 0.92rem
</style>
