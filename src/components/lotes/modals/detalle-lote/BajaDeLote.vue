<template>
	<div
	v-if="depositos_con_saldo.length"
	class="lote-baja">

		<h6 class="lote-baja__titulo">Dar de baja el saldo</h6>
		<p class="lote-baja__ayuda">
			Saca del stock lo que le queda a este lote (por ejemplo, mercadería vencida). Queda registrado
			como «Baja de lote» y no se puede deshacer desde acá.
		</p>

		<div class="lote-baja__form">

			<!-- Con un solo depósito con saldo no hay nada que elegir. -->
			<b-form-group
			v-if="depositos_con_saldo.length > 1"
			class="lote-baja__campo"
			label="Depósito">
				<b-form-select
				v-model="address_id"
				:options="opciones_deposito"
				data-testid="lote-baja-deposito"></b-form-select>
			</b-form-group>

			<b-form-group
			class="lote-baja__campo lote-baja__campo--ancho"
			label="Observaciones">
				<b-form-input
				v-model="observations"
				placeholder="Motivo de la baja (opcional)"
				data-testid="lote-baja-observaciones"></b-form-input>
			</b-form-group>

			<b-button
			variant="outline-danger"
			class="btn-modulo lote-baja__boton"
			data-testid="lote-baja-confirmar"
			:disabled="guardando"
			@click="confirmar">
				Dar de baja {{ numero_es(saldo_elegido) }}
			</b-button>

		</div>

	</div>
</template>
<script>
/*
	Baja de lote (`POST api/article-lots/{id}/baja`): saca del stock de UN depósito todo el saldo
	del lote, con el concepto «Baja de lote». La API está protegida contra el doble clic (una
	segunda llamada responde 200 sin mover nada), y acá además se deshabilita el botón mientras
	viaja el pedido.

	Eventos:
	- baja: la baja se registró (el padre cierra el detalle y recarga la lista).
*/
export default {
	props: {
		lote: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			/* Depósito del que sale la baja. */
			address_id: null,
			/* Motivo opcional. */
			observations: '',
			/* Hay un pedido en vuelo (candado del doble clic). */
			guardando: false,
		}
	},
	computed: {
		/**
		 * Depósitos donde el lote tiene saldo para dar de baja.
		 *
		 * @returns {Array}
		 */
		depositos_con_saldo() {
			return this.lote.saldos.filter(function(saldo) {
				return Number(saldo.amount) > 0
			})
		},
		/**
		 * Opciones del select de depósito, con el saldo de cada uno.
		 *
		 * @returns {Array}
		 */
		opciones_deposito() {
			let self = this
			let opciones = []
			this.depositos_con_saldo.forEach(function(saldo) {
				opciones.push({
					value: saldo.address_id,
					text: (saldo.address_name || 'Sin depósito') + ' (' + self.numero_es(saldo.amount) + ')',
				})
			})
			return opciones
		},
		/**
		 * Cantidad que se va a dar de baja: el saldo del depósito elegido.
		 *
		 * @returns {Number}
		 */
		saldo_elegido() {
			let address_id = this.address_id
			let elegido = this.depositos_con_saldo.filter(function(saldo) {
				return saldo.address_id == address_id
			})
			return elegido.length ? elegido[0].amount : 0
		},
	},
	watch: {
		/* Se abre el detalle de otro lote: se vuelve a elegir el depósito. */
		'lote.id'() {
			this.elegir_deposito_inicial()
		},
	},
	created() {
		this.elegir_deposito_inicial()
	},
	methods: {
		/**
		 * Deja elegido el primer depósito con saldo y limpia el motivo.
		 *
		 * @returns {void}
		 */
		elegir_deposito_inicial() {
			this.observations = ''
			this.address_id = this.depositos_con_saldo.length ? this.depositos_con_saldo[0].address_id : null
		},
		/**
		 * Pide confirmación (la baja saca stock) y la registra.
		 *
		 * @returns {void}
		 */
		confirmar() {
			if (this.guardando) {
				return
			}
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Se van a sacar ' + this.numero_es(this.saldo_elegido) + ' unidades del stock por la baja de este lote.',
				{
					title: 'Dar de baja el lote',
					okTitle: 'Dar de baja',
					cancelTitle: 'Cancelar',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.dar_de_baja()
				}
			})
		},
		/**
		 * Registra la baja del lote en el depósito elegido.
		 *
		 * @returns {void}
		 */
		dar_de_baja() {
			let self = this
			this.guardando = true
			this.$store.commit('auth/setMessage', 'Dando de baja el lote')
			this.$store.commit('auth/setLoading', true)
			this.$api.post('article-lots/' + this.lote.id + '/baja', {
				address_id: this.address_id,
				observations: this.observations,
			})
			.then(function() {
				self.guardando = false
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success('Baja registrada')
				self.$emit('baja')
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
.lote-baja
	padding: 12px
	border-radius: 12px
	border: 1px solid var(--btn-peligro-borde, var(--color-border))
	background: var(--btn-peligro-fondo, var(--bg-section))

	&__titulo
		margin-bottom: 4px
		color: var(--color-text-primary)

	&__ayuda
		margin-bottom: 10px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__form
		display: flex
		flex-wrap: wrap
		gap: 0 12px
		align-items: flex-end

	&__campo
		flex: 1 1 200px
		&--ancho
			flex: 2 1 260px

	&__boton
		margin-bottom: 1rem
</style>
