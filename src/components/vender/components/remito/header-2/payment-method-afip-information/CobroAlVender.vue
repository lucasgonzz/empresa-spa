<template>
	<fieldset
		v-if="habilitado || hay_cobro"
		class="cobro-al-vender"
		data-testid="cobro-al-vender">
		<legend class="cobro-al-vender__titulo">Cobrar una parte ahora</legend>
		<p v-if="habilitado" class="mb-2 text-muted">Se cobran estos importes ahora y el resto queda en la cuenta corriente.</p>
		<div v-else class="mb-2" role="status">
			<p class="mb-1 text-danger">{{ motivo_inhabilitado }}</p>
			<button
				v-if="puede_volver_a_consultar"
				type="button"
				class="btn btn-link p-0"
				:disabled="$store.state.puntos.loading"
				@click="consultar_programa">
				Volver a consultar
			</button>
		</div>

		<div v-for="(renglon, indice) in renglones" :key="renglon.id" class="cobro-al-vender__renglon">
			<div class="cobro-al-vender__campos">
				<b-form-group label="Medio de pago" :label-for="id_del_campo('medio', renglon.id)">
					<b-form-select
						:id="id_del_campo('medio', renglon.id)"
						:value="renglon.current_acount_payment_method_id"
						:options="medios"
						:disabled="!habilitado"
						@change="actualizar_campo(renglon.id, 'current_acount_payment_method_id', $event)" />
				</b-form-group>

				<b-form-group label="Importe a cobrar" :label-for="id_del_campo('importe', renglon.id)">
					<b-form-input
						:id="id_del_campo('importe', renglon.id)"
						type="number"
						min="0.01"
						step="0.01"
						:value="renglon.amount"
						:disabled="!habilitado"
						@input="actualizar_campo(renglon.id, 'amount', $event)" />
				</b-form-group>

				<b-form-group
					v-if="hay_cajas || renglon.caja_id"
					label="Caja"
					:label-for="id_del_campo('caja', renglon.id)"
					:description="cajas.length === 1 ? 'No hay cajas abiertas disponibles para esta venta.' : ''">
					<b-form-select
						:id="id_del_campo('caja', renglon.id)"
						:value="renglon.caja_id"
						:options="cajas"
						:disabled="!habilitado"
						@change="actualizar_campo(renglon.id, 'caja_id', $event)" />
				</b-form-group>
			</div>

			<button
				v-if="hay_cobro || renglones.length > 1"
				type="button"
				class="btn btn-link p-0"
				:aria-label="'Quitar el cobro ' + (indice + 1)"
				@click="quitar_cobro(renglon.id)">
				Quitar este cobro
			</button>
		</div>

		<button
			v-if="habilitado"
			type="button"
			class="btn btn-link p-0 mt-2"
			@click="agregar_cobro">
			Agregar otro medio de pago
		</button>
	</fieldset>
</template>

<script>
import { opcion_activa as cobros_por_entregar_activa } from '@/utils/cobros_por_entregar'

export default {
	computed: {
		/**
		 * Opción del comercio «contar en la caja del día lo cobrado de las ventas pendientes de entrega»
		 * (misión soporte-t211-m85): con ella el panel funciona sin programa de puntos.
		 * El empleado toma la opción de su dueño (lo resuelve la util).
		 */
		cobros_por_entregar_prendida() {
			return cobros_por_entregar_activa(this.$store.state.auth.user)
		},
		/**
		 * Cliente de la venta para el que puede aparecer el panel: con la extensión de puntos o con la opción
		 * de cobros por entregar. Es lo único que habilita el panel; la consulta al programa de puntos sigue
		 * saliendo de `cliente_para_consultar`, sólo con la extensión.
		 */
		cliente_del_cobro() {
			const venta = this.$store.state.vender
			const admite_cobro = this.hasExtencion('puntos_clientes') || this.cobros_por_entregar_prendida
			return admite_cobro && venta.client ? venta.client.id : null
		},
		cliente_para_consultar() {
			const venta = this.$store.state.vender
			return this.hasExtencion('puntos_clientes') && venta.client ? venta.client.id : null
		},
		dueno_para_consultar() {
			const usuario = this.$store.state.auth.user
			return usuario?.owner_id || usuario?.id || null
		},
		identidad_para_consultar() {
			return this.cliente_para_consultar ? this.dueno_para_consultar + ':' + this.cliente_para_consultar : null
		},
		habilitado() {
			return Boolean(this.cliente_del_cobro
				&& this.$store.getters['vender/puede_registrar_cobro_al_vender'])
		},
		hay_cobro() {
			return this.$store.getters['vender/hay_datos_de_cobro_al_vender']
		},
		motivo_inhabilitado() {
			return this.$store.getters['vender/motivo_cobro_al_vender_inhabilitado']
		},
		puede_volver_a_consultar() {
			const puntos = this.$store.state.puntos
			return this.cliente_para_consultar && (puntos.disponible_client_id != this.cliente_para_consultar
				|| puntos.disponible_owner_id != this.dueno_para_consultar)
		},
		renglones() {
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
			return this.get_caja_options(null, venta.address_id, venta.moneda_id)
		},
	},
	watch: {
		identidad_para_consultar: {
			immediate: true,
			handler(identidad) {
				// Este panel también funciona sin el elemento opcional «Puntos del cliente».
				if (identidad && this.puede_volver_a_consultar) {
					this.consultar_programa()
				}
			},
		},
		cajas(opciones) {
			this.renglones.forEach(renglon => {
				if (renglon.caja_id && !opciones.some(opcion => opcion.value == renglon.caja_id)) {
					this.actualizar_campo(renglon.id, 'caja_id', 0)
				}
			})
		},
	},
	methods: {
		id_del_campo(campo, id) {
			return 'cobro-al-vender-' + campo + (id === 1 ? '' : '-' + id)
		},
		consultar_programa() {
			this.$store.dispatch('puntos/getDisponible', this.cliente_para_consultar)
		},
		actualizar_campo(id, campo, valor) {
			this.$store.commit('vender/actualizar_cobro_al_vender', { id, campo, valor, owner_id: this.dueno_para_consultar })
		},
		agregar_cobro() {
			this.$store.commit('vender/agregar_cobro_al_vender')
		},
		quitar_cobro(id) {
			this.$store.commit('vender/quitar_cobro_al_vender', id)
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

html.dark-mode .cobro-al-vender .btn-link
	color: var(--color-primary)

.cobro-al-vender__renglon + .cobro-al-vender__renglon
	margin-top: 12px

.cobro-al-vender__campos
	display: grid
	grid-template-columns: repeat(auto-fit, minmax(145px, 1fr))
	column-gap: 12px
</style>
