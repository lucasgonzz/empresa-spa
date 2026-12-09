<template>
	<div class="un-lista">

		<!-- Aviso si hay recursos sin unidad. -->
		<b-alert v-if="aviso_sin_unidad" show variant="warning" data-testid="unidades-de-negocio-aviso-sin-unidad">
			{{ aviso_sin_unidad }}
		</b-alert>

		<b-alert v-if="error" show variant="danger" data-testid="unidades-de-negocio-error">{{ error }}</b-alert>

		<!-- Qué separa una unidad hoy (el filtro de listados y la tesorería por unidad llegan más adelante). -->
		<div class="un-lista__ayuda" data-testid="unidades-de-negocio-que-separa">
			Hoy una unidad separa las sucursales, cajas y puntos de venta que se ofrecen en Vender y el tablero de ventas y cajas.
			Los listados (ventas, compras, gastos, Tesorería y Reportes), los clientes y los productos siguen siendo de todo el negocio.
		</div>

		<div v-if="puede_editar" class="un-lista__acciones">
			<b-button variant="primary" class="btn-modulo" data-testid="unidades-de-negocio-nueva" @click="nueva">Nueva unidad</b-button>
		</div>

		<b-table-simple responsive small>
			<b-thead>
				<b-tr>
					<b-th>Unidad</b-th>
					<b-th>Contiene</b-th>
					<b-th v-if="puede_editar"></b-th>
				</b-tr>
			</b-thead>
			<b-tbody>
				<b-tr v-for="unidad in unidades" :key="unidad.id" :data-testid="'unidad-' + unidad.id">
					<b-td>
						<span class="un-lista__punto" :style="{ background: unidad.color || '#8e8e93' }"></span>
						{{ unidad.name }}
					</b-td>
					<b-td>{{ resumen(unidad) }}</b-td>
					<b-td v-if="puede_editar" class="text-right">
						<b-button size="sm" variant="outline-secondary" @click="editar(unidad)">Editar</b-button>
						<b-button size="sm" variant="outline-danger" :disabled="unidades.length < 2" @click="borrar(unidad)">Borrar</b-button>
					</b-td>
				</b-tr>
			</b-tbody>
		</b-table-simple>

		<unit-form :unidad="en_edicion" :unidades="unidades" @guardada="cargar"></unit-form>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/store/business_unit'

/*
	Lista de unidades de negocio con el conteo de sucursales, cajas y puntos de venta de cada una, y el formulario
	modal para crear o editar. Escribir pide el permiso `unidades_negocio.editar`.
*/
export default {
	components: {
		UnitForm: () => import('@/components/business-units/UnitForm'),
	},
	data() {
		return {
			/* Unidad que se edita (null = alta). */
			en_edicion: null,
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Array} Unidades del dueño.
		 */
		unidades() {
			return this.$store.state.business_unit.unidades
		},
		/**
		 * @returns {Boolean} ¿Puede crear, editar y borrar?
		 */
		puede_editar() {
			return !!this.can('unidades_negocio.editar')
		},
		/**
		 * Texto del aviso de lo que no está en ninguna unidad ("1 caja no está en ninguna unidad").
		 *
		 * @returns {String} '' si no hay nada sin unidad.
		 */
		aviso_sin_unidad() {
			let sin = this.$store.state.business_unit.sin_unidad
			let partes = []
			if (sin.address_ids.length) {
				partes.push(sin.address_ids.length + (sin.address_ids.length == 1 ? ' sucursal' : ' sucursales'))
			}
			if (sin.caja_ids.length) {
				partes.push(sin.caja_ids.length + (sin.caja_ids.length == 1 ? ' caja' : ' cajas'))
			}
			if (sin.afip_information_ids.length) {
				partes.push(sin.afip_information_ids.length + (sin.afip_information_ids.length == 1 ? ' punto de venta' : ' puntos de venta'))
			}
			if (!partes.length) {
				return ''
			}
			return partes.join(', ') + (partes.length == 1 && sin.address_ids.length + sin.caja_ids.length + sin.afip_information_ids.length == 1 ? ' no está' : ' no están') + ' en ninguna unidad.'
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Trae las unidades.
		 *
		 * @returns {void}
		 */
		cargar() {
			this.$store.dispatch('business_unit/cargar')
		},
		/**
		 * "2 sucursales · 3 cajas · 1 punto de venta".
		 *
		 * @param {Object} unidad
		 * @returns {String}
		 */
		resumen(unidad) {
			let a = unidad.address_ids.length
			let c = unidad.caja_ids.length
			let p = unidad.afip_information_ids.length
			return a + (a == 1 ? ' sucursal' : ' sucursales') + ' · ' + c + (c == 1 ? ' caja' : ' cajas') + ' · ' + p + (p == 1 ? ' punto de venta' : ' puntos de venta')
		},
		/**
		 * Abre el formulario en blanco.
		 *
		 * @returns {void}
		 */
		nueva() {
			this.en_edicion = null
			this.$nextTick(() => {
				this.$bvModal.show('unidad-de-negocio-form')
			})
		},
		/**
		 * Abre el formulario con una unidad.
		 *
		 * @param {Object} unidad
		 * @returns {void}
		 */
		editar(unidad) {
			this.en_edicion = unidad
			this.$nextTick(() => {
				this.$bvModal.show('unidad-de-negocio-form')
			})
		},
		/**
		 * Borra una unidad tras confirmar; muestra el texto del 422 si no se puede.
		 *
		 * @param {Object} unidad
		 * @returns {void}
		 */
		borrar(unidad) {
			let self = this
			if (!window.confirm('¿Borrar la unidad «' + unidad.name + '»? Sus sucursales, cajas y puntos de venta quedan sin unidad.')) {
				return
			}
			this.error = ''
			this.$store.dispatch('business_unit/borrar', unidad.id)
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo borrar la unidad')
			})
		},
	},
}
</script>
<style lang="sass">
.un-lista
	&__acciones
		margin-bottom: 10px

	&__ayuda
		margin-bottom: 12px
		font-size: 13px
		color: var(--color-text-secondary)

	&__punto
		display: inline-block
		width: 10px
		height: 10px
		border-radius: 50%
		margin-right: 6px
</style>
