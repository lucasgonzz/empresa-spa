<template>
	<div class="lote-datos">

		<div class="lote-datos__resumen">
			<div>
				<div class="lote-datos__etiqueta">Saldo total</div>
				<strong data-testid="lote-saldo-total">{{ numero_es(lote.saldo_total) }}</strong>
			</div>
			<div v-if="lote.expiration_date">
				<div class="lote-datos__etiqueta">Vencimiento</div>
				<strong>{{ fecha_corta(lote.expiration_date) }}</strong>
				<span
				class="lote-datos__dias"
				:class="'lote-datos__dias--' + lote.estado">
					{{ texto_de_dias(lote.dias) }}
				</span>
			</div>
		</div>

		<!-- Saldo por depósito: solo con más de una sucursal. -->
		<div
		v-if="muestra_sucursales && lote.saldos.length"
		class="lote-datos__depositos">
			<span
			v-for="saldo in lote.saldos"
			:key="'lote-saldo-' + saldo.address_id"
			class="lote-datos__deposito">
				{{ saldo.address_name || 'Sin depósito' }}: <strong>{{ numero_es(saldo.amount) }}</strong>
			</span>
		</div>

		<!-- El lote «Sin identificar» no se edita: es el saldo anterior a los lotes. -->
		<div
		v-if="!lote.is_unidentified"
		class="lote-datos__form">

			<b-form-group
			class="lote-datos__campo"
			label="Lote">
				<b-form-input
				v-model="code"
				maxlength="60"
				data-testid="lote-editar-codigo"></b-form-input>
			</b-form-group>

			<b-form-group
			class="lote-datos__campo"
			label="Vence">
				<b-form-input
				type="date"
				v-model="expiration_date"
				data-testid="lote-editar-vencimiento"></b-form-input>
			</b-form-group>

			<b-form-group
			class="lote-datos__campo lote-datos__campo--ancho"
			label="Observaciones">
				<b-form-textarea
				v-model="notes"
				rows="2"
				data-testid="lote-editar-observaciones"></b-form-textarea>
			</b-form-group>

			<btn-loader
			class="lote-datos__guardar"
			@clicked="guardar"
			:loader="guardando"
			text="Guardar cambios"></btn-loader>

		</div>

	</div>
</template>
<script>
import { fecha_corta, texto_de_dias } from '@/store/article_lot'

/*
	Datos del lote en el detalle: saldo, vencimiento y el formulario para corregir el código, la
	fecha de vencimiento y las observaciones (`PUT api/article-lots/{id}`). Corregir un dato no
	mueve stock: los saldos no se tocan.
*/
export default {
	components: {
		BtnLoader: () => import('@/common-vue/components/BtnLoader'),
	},
	props: {
		lote: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			/* Copias editables de los datos del lote. */
			code: '',
			expiration_date: '',
			notes: '',
			/* Hay un guardado en vuelo. */
			guardando: false,
		}
	},
	watch: {
		/* Se abre el detalle de otro lote: el formulario arranca con sus datos. */
		'lote.id'() {
			this.cargar_formulario()
		},
	},
	created() {
		this.cargar_formulario()
	},
	methods: {
		/**
		 * @param {String|null} fecha
		 * @returns {String} Fecha en DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
		/**
		 * @param {Number|null} dias
		 * @returns {String} Cuánto falta (o cuánto pasó) del vencimiento.
		 */
		texto_de_dias(dias) {
			return texto_de_dias(dias)
		},
		/**
		 * Copia los datos del lote al formulario.
		 *
		 * @returns {void}
		 */
		cargar_formulario() {
			this.code = this.lote.code || ''
			this.expiration_date = this.lote.expiration_date ? String(this.lote.expiration_date).substring(0, 10) : ''
			this.notes = this.lote.notes || ''
		},
		/**
		 * Guarda el código, el vencimiento y las observaciones del lote.
		 *
		 * @returns {void}
		 */
		guardar() {
			if (this.guardando) {
				return
			}
			if (!String(this.code).trim()) {
				this.$toast.error('Indicá el código del lote')
				return
			}
			let self = this
			this.guardando = true
			this.$store.commit('auth/setMessage', 'Guardando el lote')
			this.$store.commit('auth/setLoading', true)
			this.$api.put('article-lots/' + this.lote.id, {
				code: this.code,
				expiration_date: this.expiration_date ? this.expiration_date : null,
				notes: this.notes,
			})
			.then(function() {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success('Lote guardado')
				self.$emit('guardado')
			})
			.catch(function(err) {
				console.log(err)
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
			})
		},
	},
}
</script>
<style lang="sass">
.lote-datos
	margin-bottom: 18px

	&__resumen
		display: flex
		flex-wrap: wrap
		gap: 24px
		margin-bottom: 10px

	&__etiqueta
		font-size: 0.8rem
		color: var(--color-text-secondary)

	&__dias
		margin-left: 8px
		font-size: 0.85rem
		color: var(--color-text-secondary)
		&--vencido
			color: var(--color-text-danger-strong, #9c3a36)
			font-weight: 600
		&--por_vencer
			color: var(--color-text-warning-strong, #7a5b00)
			font-weight: 600

	&__depositos
		display: flex
		flex-wrap: wrap
		gap: 8px
		margin-bottom: 12px

	&__deposito
		padding: 4px 10px
		border-radius: 8px
		background: var(--bg-section)
		border: 1px solid var(--color-border-secondary)
		font-size: 0.85rem

	&__form
		display: flex
		flex-wrap: wrap
		gap: 0 12px
		align-items: flex-end
		padding: 12px
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-section)

	&__campo
		flex: 1 1 200px
		&--ancho
			flex-basis: 100%

	&__guardar
		margin-bottom: 1rem
</style>
