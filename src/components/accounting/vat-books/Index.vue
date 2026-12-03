<template>
	<div class="contab-iva">

		<div class="contab-iva__barra">

			<!-- Mes del libro: dos selectores (un <input type="month"> no existe en todos los navegadores). -->
			<b-form-group
			class="contab-iva__campo"
			label="Mes">
				<b-form-select
				v-model="mes_numero"
				:options="opciones_de_mes"
				data-testid="contabilidad-iva-mes"></b-form-select>
			</b-form-group>

			<b-form-group
			class="contab-iva__campo contab-iva__campo--anio"
			label="Año">
				<b-form-select
				v-model="anio"
				:options="opciones_de_anio"
				data-testid="contabilidad-iva-anio"></b-form-select>
			</b-form-group>

			<horizontal-nav
			class="contab-iva__nav"
			:items="nav_items"
			:selected_item_value="subvista"
			:show_display="false"
			emitir_setSelected_al_inicio
			@setSelected="al_elegir_subvista"></horizontal-nav>

		</div>

		<!-- La clave vuelve a montar la vista (y a pedir sus datos) cuando cambia el mes, el libro o se guarda un comprobante. -->
		<vat-book-table
		v-if="subvista == 'ventas' || subvista == 'compras'"
		:key="subvista + '-' + mes + '-' + refresco"
		:libro="subvista"
		:mes="mes"
		:puede_editar="puede_editar"
		@completar-documento="abrir_documento"></vat-book-table>

		<vat-position
		v-else
		:key="'posicion-' + mes + '-' + refresco"
		:mes="mes"></vat-position>

		<purchase-document-modal
		:renglon="renglon_elegido"
		@guardado="al_guardar_documento"></purchase-document-modal>

	</div>
</template>
<script>
import moment from 'moment'
import { nombre_de_mes } from '@/store/accounting'
import PurchaseDocumentModal from '@/components/accounting/vat-books/PurchaseDocumentModal'

/*
	Orquestador de la solapa «IVA» de Contabilidad: solo layout y registro de sub-componentes.

	- Libro de ventas y libro de compras de un mes, con descarga de los TXT del Libro IVA Digital.
	- Posición de IVA mensual con arrastre.
	- Modal para completar los datos fiscales de una compra o un gasto (necesita `contabilidad.editar`).
*/
export default {
	components: {
		HorizontalNav: () => import('@/common-vue/components/horizontal-nav/Index'),
		VatBookTable: () => import('@/components/accounting/vat-books/VatBookTable'),
		VatPosition: () => import('@/components/accounting/vat-books/VatPosition'),
		PurchaseDocumentModal,
	},
	data() {
		return {
			/* Sub-vista activa: 'ventas' | 'compras' | 'posicion'. */
			subvista: 'ventas',
			/* Año y mes elegidos (por defecto, el mes en curso). */
			anio: Number(moment().format('YYYY')),
			mes_numero: Number(moment().format('M')),
			/* Renglón del libro de compras que se está completando en el modal. */
			renglon_elegido: null,
			/* Contador que se suma cada vez que hay que volver a pedir los datos de la vista activa. */
			refresco: 0,
		}
	},
	computed: {
		/**
		 * ¿El usuario puede escribir en la contabilidad (`contabilidad.editar`)? El dueño siempre puede.
		 *
		 * @returns {Boolean}
		 */
		puede_editar() {
			return !!this.can('contabilidad.editar')
		},
		/**
		 * Mes elegido como 'AAAA-MM', que es lo que pide la API.
		 *
		 * @returns {String}
		 */
		mes() {
			return this.anio + '-' + String(this.mes_numero).padStart(2, '0')
		},
		nav_items() {
			return [
				{ name: 'Libro de ventas', route_value: 'ventas', testid: 'contabilidad-iva-vista-ventas' },
				{ name: 'Libro de compras', route_value: 'compras', testid: 'contabilidad-iva-vista-compras' },
				{ name: 'Posición de IVA', route_value: 'posicion', testid: 'contabilidad-iva-vista-posicion' },
			]
		},
		/**
		 * Opciones del selector de mes con su nombre.
		 *
		 * @returns {Array}
		 */
		opciones_de_mes() {
			let opciones = []
			for (let numero = 1; numero <= 12; numero++) {
				let nombre = nombre_de_mes('2000-' + String(numero).padStart(2, '0'))
				opciones.push({ value: numero, text: nombre.replace(' 2000', '') })
			}
			return opciones
		},
		/**
		 * Opciones del selector de año: de seis años atrás a uno adelante.
		 *
		 * @returns {Array}
		 */
		opciones_de_anio() {
			let actual = Number(moment().format('YYYY'))
			let opciones = []
			for (let anio = actual + 1; anio >= actual - 6; anio--) {
				opciones.push({ value: anio, text: String(anio) })
			}
			return opciones
		},
	},
	methods: {
		/**
		 * Cambia de sub-vista.
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_subvista(item) {
			this.subvista = item && item.route_value ? item.route_value : 'ventas'
		},
		/**
		 * Abre el modal de datos fiscales con el renglón elegido.
		 *
		 * 🔴 El show() va en un $nextTick: `$bvModal.show` emite `show` de forma sincrónica y el modal tiene
		 * que haber recibido ya el renglón por la prop (misma trampa que el asiento manual).
		 *
		 * @param {Object} renglon Renglón del libro de compras.
		 * @returns {void}
		 */
		abrir_documento(renglon) {
			let self = this
			this.renglon_elegido = renglon
			this.$nextTick(function() {
				self.$bvModal.show('contabilidad-documento-compra')
			})
		},
		/**
		 * El modal guardó: se vuelve a pedir el libro, que ahora puede cuadrar y dejar bajar el TXT.
		 *
		 * @returns {void}
		 */
		al_guardar_documento() {
			this.refresco++
		},
	},
}
</script>
<style lang="sass">
.contab-iva
	&__barra
		display: flex
		flex-wrap: wrap
		align-items: flex-end
		gap: 0 12px
		margin-bottom: 8px

	// Selectores como un filtro: ancho acotado y en un mismo renglón (el .form-group global los estira a todo el ancho).
	&__barra &__campo
		flex: 0 0 180px
		width: 180px
		max-width: 100%
		min-width: 0
		&--anio
			flex-basis: 120px
			width: 120px

	&__nav
		flex: 1 1 320px
		margin-bottom: 1rem

// Teléfono: el mes y el año comparten renglón; la sub-navegación baja entera.
@media (max-width: 575.98px)
	.contab-iva
		&__barra &__campo
			flex: 1 1 40%
			width: auto
		&__nav
			flex: 1 0 100%
</style>
