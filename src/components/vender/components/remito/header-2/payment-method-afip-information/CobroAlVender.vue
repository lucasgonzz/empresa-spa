<template>
	<fieldset
		v-if="habilitado"
		class="cobro-al-vender"
		data-testid="cobro-al-vender">
		<legend class="cobro-al-vender__titulo">Cobrar una parte ahora</legend>
		<p class="mb-2 text-muted">Se cobra ahora y el resto queda en la cuenta corriente.</p>

		<div class="cobro-al-vender__campos">
			<b-form-group label="Medio de pago" label-for="cobro-al-vender-medio">
				<b-form-select
					id="cobro-al-vender-medio"
					:value="renglon.current_acount_payment_method_id"
					:options="medios"
					@change="actualizar_campo('current_acount_payment_method_id', $event)" />
			</b-form-group>

			<b-form-group label="Importe a cobrar" label-for="cobro-al-vender-importe">
				<b-form-input
					id="cobro-al-vender-importe"
					type="number"
					min="0.01"
					step="0.01"
					:value="renglon.amount"
					@input="actualizar_campo('amount', $event)" />
			</b-form-group>

			<b-form-group
				v-if="hay_cajas"
				label="Caja"
				label-for="cobro-al-vender-caja"
				:description="cajas.length === 1 ? 'No hay cajas abiertas disponibles para esta venta.' : ''">
				<b-form-select
					id="cobro-al-vender-caja"
					:value="renglon.caja_id"
					:options="cajas"
					@change="actualizar_campo('caja_id', $event)" />
			</b-form-group>
		</div>

		<button
			v-if="renglon.current_acount_payment_method_id || renglon.amount"
			type="button"
			class="btn btn-link p-0"
			@click="quitar_cobro">
			Quitar este cobro
		</button>
	</fieldset>
</template>

<script>
export default {
	computed: {
		cliente_para_consultar() {
			const venta = this.$store.state.vender
			return this.hasExtencion('puntos_clientes') && venta.client ? venta.client.id : null
		},
		habilitado() {
			return this.cliente_para_consultar
				&& this.$store.getters['vender/puede_registrar_cobro_al_vender']
		},
		renglon() {
			return this.$store.state.vender.cobro_al_vender
		},
		medios() {
			const opciones = [{ value: 0, text: 'Seleccione medio de pago' }]
			this.$store.state.current_acount_payment_method.models.forEach(medio => {
				if (!medio.type || !['cheque', 'retencion'].includes(medio.type.slug)) {
					opciones.push({ value: medio.id, text: medio.name })
				}
			})
			return opciones
		},
		hay_cajas() {
			return this.$store.state.caja.models.length > 0
		},
		cajas() {
			const venta = this.$store.state.vender
			return this.get_caja_options(this.renglon.current_acount_payment_method_id, venta.address_id, venta.moneda_id)
		},
	},
	watch: {
		cliente_para_consultar: {
			immediate: true,
			handler(client_id) {
				// El panel opcional de canje puede faltar en un diseño de Vender. Ambos
				// usan la misma consulta en el store cuando están montados.
				if (client_id && this.$store.state.puntos.disponible_client_id != client_id) {
					this.$store.dispatch('puntos/getDisponible', client_id)
				}
			},
		},
		cajas(opciones) {
			if (this.renglon.caja_id && !opciones.some(opcion => opcion.value == this.renglon.caja_id)) {
				this.actualizar_campo('caja_id', 0)
			}
		},
	},
	methods: {
		actualizar_campo(campo, valor) {
			this.$store.commit('vender/set_cobro_al_vender', { ...this.renglon, [campo]: valor })
		},
		quitar_cobro() {
			this.$store.commit('vender/reset_cobro_al_vender')
		},
	},
}
</script>

<style lang="sass" scoped>
.cobro-al-vender
	width: 100%
	min-width: 0
	margin-bottom: 12px

.cobro-al-vender__titulo
	font-size: 1rem
	font-weight: 600

.cobro-al-vender__campos
	display: grid
	grid-template-columns: repeat(auto-fit, minmax(145px, 1fr))
	column-gap: 12px
</style>
