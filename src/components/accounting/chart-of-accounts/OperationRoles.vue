<template>
	<div class="contab-roles">

		<p class="contab-roles__ayuda">
			Cada operación del sistema se asienta en una cuenta. Si cambiás la cuenta de una operación, vale
			<strong>sólo para los asientos nuevos</strong>: los que ya están hechos no se tocan.
			<span v-if="!puede_editar">Para cambiarlas hace falta el permiso para editar la contabilidad.</span>
		</p>

		<div
		v-if="!filas.length"
		class="contab-roles__vacio">
			<b-spinner small></b-spinner>
		</div>

		<ul
		v-else
		class="contab-roles__lista">
			<li
			v-for="fila in filas"
			:key="'rol-' + fila.rol.id"
			class="contab-roles__fila"
			:data-testid="'contabilidad-rol-' + fila.rol.id">

				<div class="contab-roles__operacion">
					<strong>{{ fila.titulo }}</strong>
					<small
					v-if="fila.referencia"
					class="contab-roles__referencia">
						{{ fila.referencia }}
					</small>
				</div>

				<b-form-select
				class="contab-roles__cuenta"
				:value="fila.rol.accounting_account_id"
				:options="opciones_de(fila.rol)"
				:disabled="!puede_editar || guardando_id == fila.rol.id"
				:data-testid="'contabilidad-rol-cuenta-' + fila.rol.id"
				@change="cambiar_cuenta(fila.rol, $event)"></b-form-select>

			</li>
		</ul>

	</div>
</template>
<script>
import { etiqueta_de_rol, mensaje_de_error } from '@/store/accounting'

/*
	"A qué cuenta va cada operación": una fila por rol (ventas, deudores, caja de cada banco, gasto de
	cada concepto...) con la cuenta imputable a la que se asienta. Al elegir otra cuenta se guarda en
	el acto (`PUT contabilidad/roles/{id}`); vale sólo para los asientos nuevos.
*/
export default {
	data() {
		return {
			/* Rol que se está guardando (deshabilita su select mientras viaja el pedido). */
			guardando_id: null,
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
		/**
		 * Filas ordenadas: primero los roles generales y después los de cada caja o concepto.
		 *
		 * @returns {Array}
		 */
		filas() {
			let self = this
			let filas = []
			this.$store.state.accounting.roles.forEach(function(rol) {
				filas.push({
					rol: rol,
					titulo: etiqueta_de_rol(rol.role),
					referencia: self.texto_de_referencia(rol),
					orden: rol.reference_type ? 1 : 0,
				})
			})
			filas.sort(function(a, b) {
				if (a.orden != b.orden) {
					return a.orden - b.orden
				}
				return String(a.titulo + a.referencia).localeCompare(String(b.titulo + b.referencia))
			})
			return filas
		},
	},
	created() {
		this.$store.dispatch('accounting/cargar_roles')
	},
	methods: {
		/**
		 * Texto del renglón específico de un rol: la caja o el concepto de gasto al que corresponde.
		 *
		 * @param {Object} rol Rol tal como lo devuelve la API (con `reference_name`).
		 * @returns {String} Por ejemplo 'Caja: Banco Nación'; vacío en los roles generales.
		 */
		texto_de_referencia(rol) {
			if (!rol.reference_type) {
				return ''
			}
			let prefijo = 'Detalle'
			if (rol.reference_type == 'caja') {
				prefijo = 'Caja'
			} else if (rol.reference_type == 'expense_concept') {
				prefijo = 'Concepto de gasto'
			}
			/* La API manda el nombre de la caja o del concepto en `reference_name`. */
			return prefijo + ': ' + (rol.reference_name || '#' + rol.reference_id)
		},
		/**
		 * Opciones del select de un rol: las cuentas imputables activas, más la cuenta que tiene hoy
		 * (aunque esté desactivada, para que el select no quede en blanco).
		 *
		 * @param {Object} rol
		 * @returns {Array}
		 */
		opciones_de(rol) {
			let opciones = []
			this.$store.state.accounting.cuentas.forEach(function(cuenta) {
				let imputable = Number(cuenta.is_postable) == 1
				let activa = Number(cuenta.is_active) == 1
				if (imputable && (activa || cuenta.id == rol.accounting_account_id)) {
					opciones.push({ value: cuenta.id, text: cuenta.code + ' · ' + cuenta.name })
				}
			})
			return opciones
		},
		/**
		 * Guarda la cuenta nueva de la operación. Si la API la rechaza (por ejemplo, una cuenta agrupadora)
		 * se muestra su mensaje y se recarga la lista para que el select vuelva a lo que vale.
		 *
		 * @param {Object} rol Rol a cambiar.
		 * @param {Number} cuenta_id Cuenta elegida.
		 * @returns {void}
		 */
		cambiar_cuenta(rol, cuenta_id) {
			let self = this
			if (cuenta_id == rol.accounting_account_id) {
				return
			}
			this.guardando_id = rol.id
			this.$store.dispatch('accounting/guardar_rol', { id: rol.id, accounting_account_id: cuenta_id })
			.then(function() {
				self.guardando_id = null
				self.$toast.success('Listo: los asientos nuevos de esta operación van a la cuenta elegida')
			})
			.catch(function(err) {
				self.guardando_id = null
				self.$toast.error(mensaje_de_error(err, 'No se pudo cambiar la cuenta de la operación'))
				self.$store.dispatch('accounting/cargar_roles')
			})
		},
	},
}
</script>
<style lang="sass">
.contab-roles
	&__ayuda
		margin-bottom: 12px
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__vacio
		padding: 14px
		text-align: center

	&__lista
		list-style: none
		margin: 0
		padding: 0
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__fila
		display: flex
		flex-wrap: wrap
		align-items: center
		justify-content: space-between
		gap: 6px 16px
		padding: 8px 12px
		border-top: 1px solid var(--color-border-secondary)
		color: var(--color-text-primary)
		&:first-child
			border-top: none

	&__operacion
		flex: 1 1 260px
		display: flex
		flex-direction: column

	&__referencia
		color: var(--color-text-secondary)

	&__cuenta
		flex: 1 1 280px
		max-width: 460px

// Teléfono: el select ocupa todo el ancho debajo del nombre de la operación.
@media (max-width: 575.98px)
	.contab-roles
		&__cuenta
			flex: 1 0 100%
			max-width: none
</style>
