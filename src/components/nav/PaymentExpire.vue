<template>
	<div
	class="p-t-50 scale-up-center"
	show
	v-if="user && mostrar_cartel">

	    <confirm
	    not_show_delete_text
	    emit="-"
	    backdrop
	    btn_text="Entendido"
	    :text="payment_notice.modal"
	    id="aviso-vencido">
	    	<template #footer>
	    		<b-button
	    		@click="update"
	    		block 
	    		class="m-t-15"
	    		variant="outline-primary">
	    			Ya pagué
	    		</b-button>
	    	</template>
	    </confirm>

		<div
		class="p-l-15"
		v-if="days_before_expire > 0">
			{{ payment_notice.line }} El total a pagar es de: <strong>{{ price(total_a_pagar) }}</strong>
		</div>
		<div
		class="payment-expire-card s-2"
		v-else>
			<img src="@/assets/pago.png" alt="">
			<div>
				<div class="tiempo-de-pagar">
					<p>
						El total a pagar es de: <strong>{{ price(total_a_pagar) }}</strong>
					</p>
					<p>
						<strong>{{ payment_notice.line }}</strong>
					</p>
				</div>

				<p
				v-if="owner.plan">
					Licencia de uso para tu plan {{ owner.plan.name }}: <strong>{{ price(owner.total_a_pagar) }}</strong>
				</p>

				<p>
					Podés hacer el pago con una transferencia a nuestro alias: <strong>comerciocity</strong>
				</p>
			</div>
		</div>
	</div>
</template>
<script>
import { debe_mostrar_cartel_de_pago, debe_abrir_aviso_vencido, dias_para_vencer, payment_notice_texts } from '@/components/nav/payment_expire_reglas'
import { create_payment_notice_timer } from '@/components/nav/payment_expire_timer'
export default {
	/**
	 * Crea el temporizador del aviso (uno solo por componente; no reactivo a propósito).
	 */
	created() {
		// Temporizador con dueño: un solo intervalo, cancelado al cerrar sesión o destruir el componente.
		this.payment_notice_timer = create_payment_notice_timer({
			// Abre sólo con sesión iniciada y usuario cargado, y si la regla lo pide con los datos actuales.
			should_open: () => {
				// Primero se refresca el reloj reactivo: texto y apertura usan el mismo instante.
				if (typeof this.refresh_now === 'function') {
					this.refresh_now()
				}
				if (!(this.authenticated && this.user)) {
					return false
				}
				// Instante de la evaluación (el reloj reactivo; sin él, el actual).
				const hoy = this.now || new Date()
				// Red de seguridad: nunca se abre un modal en blanco.
				if (!payment_notice_texts(this.owner, hoy).modal) {
					return false
				}
				return debe_abrir_aviso_vencido(this.user, this.owner, hoy)
			},
			// El reloj reactivo ya se refrescó en should_open dentro del mismo tick, y Vue dibuja
			// el texto nuevo y el modal en la misma pasada de render: no hace falta $nextTick.
			// Además evita abrir el modal después de un cierre de sesión.
			open: () => this.$bvModal.show('aviso-vencido'),
			close: () => this.$bvModal.hide('aviso-vencido'),
		})
	},
	/**
	 * Cubre el remontaje ya autenticado (p. ej. al desbloquear la versión): el watch no dispara.
	 */
	mounted() {
		this.payment_notice_timer.sync(!!this.authenticated)
	},
	/**
	 * Cancela el temporizador al destruir el componente.
	 */
	beforeDestroy() {
		this.payment_notice_timer.stop()
	},
	watch: {
		/**
		 * Inicio o cierre de sesión: programa o cancela el temporizador.
		 *
		 * @param {Boolean} value Si hay sesión iniciada.
		 */
		authenticated(value) {
			this.payment_notice_timer.sync(!!value)
		},
		/**
		 * Cambió el vencimiento: si ya no corresponde el modal, se cierra.
		 */
		'owner.payment_expired_at'() {
			this.payment_notice_timer.revalidate()
		},
		/**
		 * Cambió el usuario (rotación de sesión): se revalida.
		 */
		'user.id'() {
			this.payment_notice_timer.revalidate()
		},
	},
	components: {
		Confirm: () => import('@/common-vue/components/Confirm'),
	},
	/**
	 * Reloj reactivo del aviso: del que dependen los textos y el cartel (los computed no ven new Date()).
	 *
	 * @returns {{now: Date}}
	 */
	data() {
		return {
			// Instante actual; el temporizador lo refresca en cada vuelta.
			now: new Date(),
		}
	},
	methods: {
		/**
		 * Actualiza el reloj reactivo al instante actual (lo llama cada vuelta del temporizador).
		 */
		refresh_now() {
			this.now = new Date()
		},
		update() {
			location.reload()
		},
	},
	computed: {
		/**
		 * ¿Se dibuja el cartel de pago? Falso durante la prueba gratuita vigente.
		 */
		mostrar_cartel() {
			return debe_mostrar_cartel_de_pago(this.user, this.owner, this.now || new Date())
		},
		dolar() {
			return this.$store.state.dolar.promedio 
		},
		employees() {
			return this.$store.state.employee.models 
		},
		total_a_pagar() {
			if (!this.owner) {
				return 0
			}
			return this.owner.total_mensualidad
			let total = (Number(this.employees.length) + 1) * Number(this.owner.precio_por_cuenta)

			return total 
		},
		days_before_expire() {
			return dias_para_vencer(this.owner, this.now || new Date())
		},
		/**
		 * Textos del aviso (línea del cartel y texto del modal) según los días calendario que faltan.
		 */
		payment_notice() {
			return payment_notice_texts(this.owner, this.now || new Date())
		},
		total() {
			let total = this.owner.plan.price 
			this.employees.forEach(employee => {
				total += this.owner.plan.user_price
			})
			if (this.owner.online) {
				total += this.owner.plan.e_commerce 
			}
			if (this.owner.plan_discount) {
				total -= total * this.owner.plan_discount / 100 
			}
			return total
		}
	},
}
</script>
<style lang="sass">
@import '@/sass/_custom'
.payment-expire-card
	max-width: 700px
	border: 5px solid $red
	margin: 0 auto
	border-radius: 8px
	display: flex 
	flex-direction: row 
	justify-content: flex-start
	align-items: flex-start
	padding: 10px 0 
	img 
		width: 200px
	p 
		margin-bottom: 10px
		text-align: left

// .scale-up-center 
// 	-webkit-animation: scale-up-center 2s ease-in infinite alternate forwards
// 	animation: scale-up-center 2s ease-in infinite alternate forwards

// @-webkit-keyframes scale-up-center 
// 	0% 
// 		-webkit-transform: scale(0.7)
// 		transform: scale(0.7)

// 	10% 
// 		-webkit-transform: scale(1)
// 		transform: scale(1)


@keyframes scale-up-center 
	0% 
		-webkit-transform: scale(0.7)
		transform: scale(0.7)

	10% 
		-webkit-transform: scale(1)
		transform: scale(1)
  



</style>