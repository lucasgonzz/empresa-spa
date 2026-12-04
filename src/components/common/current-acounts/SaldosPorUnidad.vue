<template>
<div
v-if="fichas.length"
class="saldos-por-unidad"
data-testid="saldos-por-unidad">
	<button
	v-for="ficha in fichas"
	:key="ficha.clave"
	type="button"
	:disabled="ficha.es_total"
	:class="['saldos-por-unidad__ficha', {
		'saldos-por-unidad__ficha--total': ficha.es_total,
		'saldos-por-unidad__ficha--activa': ficha.unidad_id !== null && ficha.unidad_id === filtro,
	}]"
	:title="ficha.es_total ? 'Saldo de la cuenta entera' : 'Tocá para ver sólo los movimientos de ' + ficha.nombre"
	@click="alternar(ficha)">
		<span
		v-if="!ficha.es_total"
		class="saldos-por-unidad__punto"
		:style="{ background: ficha.color || 'var(--color-text-secondary)' }"></span>
		{{ ficha.nombre }} <b>{{ price(ficha.saldo) }}</b>
	</button>
</div>
</template>
<script>
import current_acounts from '@/mixins/current_acounts'
import { filas_de_saldos } from '@/utils/cuentas_por_unidad'

/**
 * Fichas de saldo por unidad de la cuenta corriente abierta ("Fábrica $ 700 · Local $ 500 · Total $ 1.200").
 *
 * Misión cuentas-por-unidad (c3). Sólo con la extensión `multiempresa` (lo decide el Index que lo monta). Pide los saldos al
 * abrir la cuenta y cada vez que cambian los movimientos (después de un cobro, una nota o un saldo inicial); tocar una ficha
 * filtra la lista (el filtro vive en el store, que también lee List.vue) y tocarla otra vez lo saca.
 */
export default {
	name: 'SaldosPorUnidad',
	mixins: [current_acounts],
	created() {
		this.pedir()
	},
	watch: {
		/** Otra cuenta abierta: se pide de nuevo y se saca el filtro. */
		'from_credit_account.id'() {
			this.$store.commit('business_unit/set_unidad_filtro_cuenta', null)
			this.pedir()
		},
		/** Los movimientos se recargaron (pago, NC, ND, saldo inicial, borrado): los saldos cambiaron. */
		current_acounts() {
			this.pedir()
		},
	},
	computed: {
		/** Respuesta de la API de saldos. */
		saldos() {
			return this.$store.state.business_unit.saldos_de_cuenta
		},
		/** Unidad filtrada en la lista (null = ninguna). */
		filtro() {
			return this.$store.state.business_unit.unidad_filtro_cuenta
		},
		/**
		 * Fichas a dibujar: las filas de `filas_de_saldos` con el id de unidad que filtra cada una (0 = sin unidad).
		 *
		 * @returns {Array}
		 */
		fichas() {
			if (!this.saldos || !this.from_credit_account || this.saldos.credit_account_id !== this.from_credit_account.id) {
				return []
			}
			let ids = this.saldos.unidades.map(function(unidad) {
				return unidad.id
			})
			return filas_de_saldos(this.saldos).map(function(fila, indice) {
				let unidad_id = null
				if (!fila.es_total) {
					unidad_id = indice < ids.length ? ids[indice] : 0
				}
				return Object.assign({ clave: fila.nombre + '-' + indice, unidad_id: unidad_id }, fila)
			})
		},
	},
	methods: {
		/**
		 * Pide los saldos por unidad de la cuenta abierta.
		 *
		 * @returns {void}
		 */
		pedir() {
			if (this.from_credit_account && this.from_credit_account.id) {
				this.$store.dispatch('business_unit/pedir_saldos_de_cuenta', this.from_credit_account.id)
			}
		},
		/**
		 * Tocar una ficha filtra la lista por esa unidad; tocarla otra vez saca el filtro. El total no filtra.
		 *
		 * @param {Object} ficha
		 * @returns {void}
		 */
		alternar(ficha) {
			if (ficha.es_total) {
				return
			}
			let nuevo = this.filtro === ficha.unidad_id ? null : ficha.unidad_id
			this.$store.commit('business_unit/set_unidad_filtro_cuenta', nuevo)
		},
	},
	beforeDestroy() {
		this.$store.commit('business_unit/set_unidad_filtro_cuenta', null)
	},
}
</script>
<style lang="sass">
// Fichas en una fila (escritorio); en teléfono se apilan en una grilla de 2. Tokens de color, nunca hexadecimales: el modal
// cuelga de body, fuera de #app, y un hex rompe el modo oscuro.
.saldos-por-unidad
	display: flex
	flex-wrap: wrap
	gap: 8px
	padding: 8px 20px
	background: var(--bg-card)
	border-bottom: 1px solid var(--color-border)
	font-size: 0.875rem

	&__ficha
		display: inline-flex
		align-items: center
		gap: 6px
		padding: 4px 12px
		border-radius: 999px
		border: 1px solid var(--color-border)
		background: var(--bg-card)
		color: var(--color-text-primary)
		cursor: pointer

		&:hover:not(:disabled)
			background: var(--bg-hover)

		&:disabled
			cursor: default

		&--activa
			border-color: var(--color-text-primary)
			font-weight: 600

		&--total
			margin-left: auto

	&__punto
		width: 10px
		height: 10px
		border-radius: 50%
		display: inline-block

@media (max-width: 575px)
	.saldos-por-unidad
		display: grid
		grid-template-columns: 1fr 1fr

		&__ficha--total
			margin-left: 0
</style>
