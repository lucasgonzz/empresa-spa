<template>
	<b-modal
	id="contabilidad-cuenta-form"
	modal-class="contab-cuenta-form"
	:title="titulo"
	@show="preparar_formulario">

		<b-form-group
		label="Cuenta padre"
		description="La cuenta dentro de la que va esta. Dejala vacía para una cuenta de primer nivel.">
			<b-form-select
			v-model="parent_id"
			:options="opciones_padre"
			data-testid="contabilidad-cuenta-padre"
			@change="al_elegir_padre"></b-form-select>
		</b-form-group>

		<b-form-group
		label="Código"
		:description="sugerencia_de_codigo ? 'Te sugerimos ' + sugerencia_de_codigo + ', el siguiente libre dentro de la cuenta padre.' : ''">
			<b-form-input
			v-model="code"
			maxlength="30"
			placeholder="Por ejemplo: 1.1.07"
			data-testid="contabilidad-cuenta-codigo"></b-form-input>
		</b-form-group>

		<b-form-group label="Nombre">
			<b-form-input
			v-model="name"
			maxlength="120"
			placeholder="Por ejemplo: Anticipos a proveedores"
			data-testid="contabilidad-cuenta-nombre"></b-form-input>
		</b-form-group>

		<b-form-group label="Tipo">
			<b-form-select
			v-model="type"
			:options="tipos"
			data-testid="contabilidad-cuenta-tipo"></b-form-select>
		</b-form-group>

		<b-form-checkbox
		v-model="is_postable"
		switch
		class="contab-cuenta-form__interruptor"
		data-testid="contabilidad-cuenta-imputable">
			Se puede asentar directamente en esta cuenta
		</b-form-checkbox>
		<small class="contab-cuenta-form__ayuda">
			Apagalo si la cuenta sólo agrupa a otras (como «Caja y bancos»): los asientos van a sus cuentas hijas.
		</small>

		<b-form-checkbox
		v-model="is_active"
		switch
		class="contab-cuenta-form__interruptor"
		data-testid="contabilidad-cuenta-activa">
			Cuenta activa
		</b-form-checkbox>
		<small class="contab-cuenta-form__ayuda">
			Una cuenta con movimientos no se puede borrar: desactivala y deja de ofrecerse en los asientos nuevos.
		</small>

		<!-- Error textual de la API (código repetido, cuenta padre inválida...). -->
		<b-alert
		v-if="error_de_la_api"
		show
		variant="danger"
		class="contab-cuenta-form__error"
		data-testid="contabilidad-cuenta-error">
			{{ error_de_la_api }}
		</b-alert>

		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide('contabilidad-cuenta-form')">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			data-testid="contabilidad-cuenta-guardar"
			:disabled="!formulario_completo || guardando"
			@click="guardar">
				Guardar cuenta
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import { TIPOS_DE_CUENTA, mensaje_de_error } from '@/store/accounting'

/*
	Modal de alta y edición de una cuenta del plan. Al elegir la cuenta padre sugiere el código
	siguiente libre y hereda su tipo; la API valida el resto (código repetido, cuenta con movimientos...)
	y su mensaje se muestra textual dentro del modal.

	Eventos:
	- guardado: la cuenta se guardó (el orquestador ya recargó el plan en el store).
*/
export default {
	props: {
		/* Cuenta a editar; null para una nueva. */
		cuenta: {
			type: Object,
			default: null,
		},
		/* Cuenta padre con la que arranca una cuenta nueva (el botón «+ Subcuenta»); null si no hay. */
		padre_inicial: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Tipos para el select. */
			tipos: TIPOS_DE_CUENTA,
			parent_id: null,
			code: '',
			name: '',
			type: 'asset',
			is_postable: true,
			is_active: true,
			/* Mensaje textual de la API del último intento fallido. */
			error_de_la_api: '',
			/* Hay un pedido en vuelo (candado del doble clic). */
			guardando: false,
			/* Último código sugerido: sirve para saber si el usuario ya lo tocó a mano. */
			ultimo_codigo_sugerido: '',
		}
	},
	computed: {
		titulo() {
			return this.cuenta ? 'Editar cuenta ' + this.cuenta.code : 'Nueva cuenta'
		},
		/**
		 * Opciones de cuenta padre: las agrupadoras, sin la propia cuenta ni sus descendientes (no se
		 * puede colgar una cuenta de sí misma).
		 *
		 * @returns {Array}
		 */
		opciones_padre() {
			let propia = this.cuenta
			let opciones = [{ value: null, text: 'Sin cuenta padre (primer nivel)' }]
			this.$store.getters['accounting/cuentas_agrupadoras'].forEach(function(candidata) {
				let es_descendiente = propia && (candidata.id == propia.id || String(candidata.code).indexOf(propia.code + '.') === 0)
				if (!es_descendiente) {
					opciones.push({ value: candidata.id, text: candidata.code + ' · ' + candidata.name })
				}
			})
			return opciones
		},
		/**
		 * Código siguiente libre dentro de la cuenta padre elegida (o entre las de primer nivel).
		 *
		 * @returns {String}
		 */
		sugerencia_de_codigo() {
			return this.siguiente_codigo_libre(this.parent_id)
		},
		/**
		 * ¿Están los datos mínimos (código, nombre y tipo)?
		 *
		 * @returns {Boolean}
		 */
		formulario_completo() {
			return !!String(this.code).trim() && !!String(this.name).trim() && !!this.type
		},
	},
	methods: {
		/**
		 * Se abre el modal: carga la cuenta a editar o arma una nueva (con la cuenta padre que vino del botón).
		 *
		 * @returns {void}
		 */
		preparar_formulario() {
			this.error_de_la_api = ''
			this.guardando = false
			if (this.cuenta) {
				this.parent_id = this.cuenta.parent_id || null
				this.code = this.cuenta.code
				this.name = this.cuenta.name
				this.type = this.cuenta.type
				this.is_postable = Number(this.cuenta.is_postable) == 1
				this.is_active = Number(this.cuenta.is_active) == 1
				this.ultimo_codigo_sugerido = ''
				return
			}
			this.parent_id = this.padre_inicial ? this.padre_inicial.id : null
			this.type = this.padre_inicial ? this.padre_inicial.type : 'asset'
			this.name = ''
			this.is_postable = true
			this.is_active = true
			this.code = this.siguiente_codigo_libre(this.parent_id)
			this.ultimo_codigo_sugerido = this.code
		},
		/**
		 * Busca el siguiente código libre bajo una cuenta padre: el mayor último tramo numérico de sus
		 * hijas más uno, con dos dígitos (1.1 con hijas 1.1.01 a 1.1.06 sugiere 1.1.07).
		 *
		 * @param {Number|null} padre_id Cuenta padre; null para las de primer nivel.
		 * @returns {String}
		 */
		siguiente_codigo_libre(padre_id) {
			let padre = null
			let mayor = 0
			let cuentas = this.$store.state.accounting.cuentas
			cuentas.forEach(function(cuenta) {
				if (padre_id && cuenta.id == padre_id) {
					padre = cuenta
				}
			})
			cuentas.forEach(function(cuenta) {
				if ((cuenta.parent_id || null) == (padre_id || null)) {
					let tramos = String(cuenta.code).split('.')
					let ultimo = parseInt(tramos[tramos.length - 1], 10)
					if (!isNaN(ultimo) && ultimo > mayor) {
						mayor = ultimo
					}
				}
			})
			let siguiente = mayor + 1
			if (!padre) {
				return String(siguiente)
			}
			return padre.code + '.' + (siguiente < 10 ? '0' + siguiente : String(siguiente))
		},
		/**
		 * Al cambiar la cuenta padre en una cuenta nueva: hereda su tipo y, si el código todavía es el
		 * que sugerimos nosotros (no lo tocó el usuario), lo actualiza.
		 *
		 * @param {Number|null} padre_id
		 * @returns {void}
		 */
		al_elegir_padre(padre_id) {
			if (this.cuenta) {
				return
			}
			let padre = null
			this.$store.state.accounting.cuentas.forEach(function(cuenta) {
				if (padre_id && cuenta.id == padre_id) {
					padre = cuenta
				}
			})
			if (padre) {
				this.type = padre.type
			}
			if (!String(this.code).trim() || this.code == this.ultimo_codigo_sugerido) {
				this.code = this.siguiente_codigo_libre(padre_id)
				this.ultimo_codigo_sugerido = this.code
			}
		},
		/**
		 * Guarda la cuenta. Con error muestra el mensaje textual de la API sin cerrar el modal.
		 *
		 * @returns {void}
		 */
		guardar() {
			if (!this.formulario_completo || this.guardando) {
				return
			}
			let self = this
			this.guardando = true
			this.error_de_la_api = ''
			this.$store.dispatch('accounting/guardar_cuenta', {
				id: this.cuenta ? this.cuenta.id : null,
				code: String(this.code).trim(),
				name: String(this.name).trim(),
				type: this.type,
				parent_id: this.parent_id,
				is_postable: this.is_postable,
				is_active: this.is_active,
			})
			.then(function() {
				self.guardando = false
				self.$toast.success('Cuenta guardada')
				self.$bvModal.hide('contabilidad-cuenta-form')
				self.$emit('guardado')
			})
			.catch(function(err) {
				self.guardando = false
				self.error_de_la_api = mensaje_de_error(err, 'No se pudo guardar la cuenta. Revisá los datos e intentá de nuevo.')
			})
		},
	},
}
</script>
<style lang="sass">
// Inputs del modal con el trato de los modales prolijos del sistema (ver contexto/estilo_interfaz_empresa.md §3).
#contabilidad-cuenta-form
	.form-control,
	.custom-select,
	textarea.form-control
		border-radius: var(--metodo-pago-input-radius)
		border-width: 1px
		&:focus
			border-color: var(--color-primary)
			box-shadow: 0 0 0 3px var(--metodo-pago-focus-ring)

.contab-cuenta-form
	&__interruptor
		margin-top: 8px

	&__ayuda
		display: block
		margin: 2px 0 8px 2.5rem
		color: var(--color-text-secondary)

	&__error
		margin: 12px 0 0
</style>
