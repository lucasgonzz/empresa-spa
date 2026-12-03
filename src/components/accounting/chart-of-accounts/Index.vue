<template>
	<div class="contab-plan">

		<section class="contab-plan__seccion">
			<div class="contab-plan__cabecera">
				<h5 class="contab-plan__titulo">Cuentas</h5>
				<b-button
				v-if="puede_editar"
				variant="primary"
				class="btn-modulo"
				data-testid="contabilidad-cuenta-nueva"
				@click="abrir_formulario(null, null)">
					Nueva cuenta
				</b-button>
			</div>

			<b-alert
			v-if="cuentas_cargadas && !cuentas.length"
			show
			variant="info"
			data-testid="contabilidad-plan-vacio">
				Todavía no hay cuentas. El plan se arma solo la primera vez que se activa la contabilidad.
			</b-alert>

			<account-tree
			v-else
			:cuentas="cuentas"
			:puede_editar="puede_editar"
			@nueva="alta_de_subcuenta"
			@editar="abrir_formulario($event, null)"
			@borrar="confirmar_borrado"></account-tree>
		</section>

		<section class="contab-plan__seccion">
			<h5 class="contab-plan__titulo">A qué cuenta va cada operación</h5>
			<operation-roles></operation-roles>
		</section>

		<account-form
		:cuenta="cuenta_elegida"
		:padre_inicial="padre_elegido"></account-form>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/store/accounting'

/*
	Orquestador del "Plan de cuentas": el árbol de cuentas con su alta, edición y borrado, y la tabla
	"A qué cuenta va cada operación". Solo layout y registro de sub-componentes; las llamadas a la API
	viven en el store `accounting`.
*/
export default {
	components: {
		AccountTree: () => import('@/components/accounting/chart-of-accounts/AccountTree'),
		AccountForm: () => import('@/components/accounting/chart-of-accounts/AccountForm'),
		OperationRoles: () => import('@/components/accounting/chart-of-accounts/OperationRoles'),
	},
	data() {
		return {
			/* Cuenta que está editando el modal (null: se está creando una). */
			cuenta_elegida: null,
			/* Cuenta padre con la que arranca una cuenta nueva (null: de primer nivel). */
			padre_elegido: null,
		}
	},
	computed: {
		/**
		 * ¿El usuario puede escribir en la contabilidad (permiso `contabilidad.editar`)? El dueño siempre puede.
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('contabilidad.editar')
		},
		cuentas() {
			return this.$store.state.accounting.cuentas
		},
		cuentas_cargadas() {
			return this.$store.state.accounting.cuentas_cargadas
		},
	},
	created() {
		this.$store.dispatch('accounting/cargar_cuentas')
	},
	methods: {
		/**
		 * Abre el modal de cuenta.
		 *
		 * 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma sincrónica y el
		 * modal tiene que haber recibido ya la cuenta por la prop (misma trampa documentada en
		 * components/lotes/Index.vue::abrir_detalle).
		 *
		 * @param {Object|null} cuenta Cuenta a editar; null para una nueva.
		 * @param {Object|null} padre Cuenta padre de la nueva; null si no hay.
		 * @returns {void}
		 */
		abrir_formulario(cuenta, padre) {
			let self = this
			this.cuenta_elegida = cuenta
			this.padre_elegido = padre
			this.$nextTick(function() {
				self.$bvModal.show('contabilidad-cuenta-form')
			})
		},
		/**
		 * Botón «+ Subcuenta» de una cuenta agrupadora.
		 *
		 * @param {Object} padre Cuenta dentro de la que va la nueva.
		 * @returns {void}
		 */
		alta_de_subcuenta(padre) {
			this.abrir_formulario(null, padre)
		},
		/**
		 * Pide confirmación y borra una cuenta. Si tiene movimientos la API contesta con su mensaje
		 * («desactivala en lugar de borrarla»), que se muestra textual.
		 *
		 * @param {Object} cuenta Cuenta a borrar.
		 * @returns {void}
		 */
		confirmar_borrado(cuenta) {
			let self = this
			this.$bvModal.msgBoxConfirm(
				'Se va a borrar la cuenta ' + cuenta.code + ' · ' + cuenta.name + '. Si ya tiene movimientos no se puede borrar y conviene desactivarla.',
				{
					title: 'Borrar cuenta',
					okTitle: 'Borrar',
					cancelTitle: 'Cancelar',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.borrar(cuenta)
				}
			})
		},
		/**
		 * Borra la cuenta (el store recarga el plan).
		 *
		 * @param {Object} cuenta Cuenta a borrar.
		 * @returns {void}
		 */
		borrar(cuenta) {
			let self = this
			this.$store.dispatch('accounting/borrar_cuenta', cuenta.id)
			.then(function() {
				self.$toast.success('Cuenta borrada')
			})
			.catch(function(err) {
				self.$toast.error(mensaje_de_error(err, 'No se pudo borrar la cuenta'))
			})
		},
	},
}
</script>
<style lang="sass">
.contab-plan
	&__seccion
		margin-bottom: 28px

	&__cabecera
		display: flex
		flex-wrap: wrap
		justify-content: space-between
		align-items: center
		gap: 8px
		margin-bottom: 10px

	&__titulo
		margin: 0 0 10px
		color: var(--color-text-primary)

	&__cabecera &__titulo
		margin-bottom: 0
</style>
