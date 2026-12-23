<template>
	<b-row
	class="j-start p-t-15">
		<b-col
		cols="12">
			<h4
			class="text-left">
				Fecha de entrega
			</h4>
			<!-- Ayuda de una línea: qué se ve con las fechas vacías. -->
			<p
			class="text-left text-muted m-b-10">
				Sin fechas se ven todas las ventas por entregar: atrasadas, de hoy y futuras.
			</p>
			<!-- Error de rango inválido o de carga (texto claro, nunca el «Server Error» de Laravel). -->
			<b-alert
			variant="danger"
			show
			v-if="error_por_entregar != ''">
				{{ error_por_entregar }}
			</b-alert>
		</b-col>
		<b-col
		class="align-end"
		lg="3">
			<b-form-group
			class="m-0 w-100"
			label="Desde">
				<b-form-input
				v-model="from_date"
				type="date"></b-form-input>
			</b-form-group>
		</b-col>
		<b-col
		class="align-end"
		lg="3">
			<b-form-group
			class="m-0 w-100"
			label="Hasta">
				<b-form-input
				v-model="to_date"
				type="date"></b-form-input>
			</b-form-group>
		</b-col>
		<!--
			Buscar y el boton de columnas van juntos en la misma celda, en fila: el boton de columnas
			abre el modal de la tabla de abajo con su propio ambito (`por_entregar`), y como esta
			vista no monta el view-header, este es su lugar. En una columna aparte quedaba huerfano
			por debajo de lg, apilado solo bajo Buscar (medido en 900 y 375 el 14/9/2026).
		-->
		<b-col
		class="align-end"
		lg="3">
			<div class="rango-fechas__acciones">
				<b-button
				variant="primary"
				@click="buscar">
					Buscar
				</b-button>
				<!-- Sólo aparece con alguna fecha cargada: vuelve a la lista entera. -->
				<b-button
				variant="outline-secondary"
				v-if="from_date != '' || to_date != ''"
				@click="ver_todas">
					Ver todas
				</b-button>
				<props-to-show
				model_name="sale"
				preference_scope="por_entregar"></props-to-show>
			</div>
		</b-col>
	</b-row>
</template>
<script>
import { validar_rango } from '@/utils/rango_por_entregar'
export default {
	components: {
		PropsToShow: () => import('@/common-vue/components/view/header/props-to-show/Index'),
	},
	computed: {
		/** Fecha Desde: lee y escribe el rango guardado en el store (se conserva al cambiar de pantalla). */
		from_date: {
			get() {
				return this.$store.state.sale.por_entregar_desde
			},
			set(value) {
				this.$store.commit('sale/set_rango_por_entregar', {
					desde: value,
					hasta: this.$store.state.sale.por_entregar_hasta,
				})
			},
		},
		/** Fecha Hasta: lee y escribe el rango guardado en el store. */
		to_date: {
			get() {
				return this.$store.state.sale.por_entregar_hasta
			},
			set(value) {
				this.$store.commit('sale/set_rango_por_entregar', {
					desde: this.$store.state.sale.por_entregar_desde,
					hasta: value,
				})
			},
		},
		/** Texto de error de rango o de carga ('' = ninguno). */
		error_por_entregar() {
			return this.$store.state.sale.error_por_entregar
		},
	},
	// Este componente no pide al montarse: el único pedido inicial es el de ventas/Index.vue (así no compiten dos pedidos).
	methods: {
		/**
		 * Botón Buscar: valida el rango y, si es válido, pide por el store (mismo camino que la carga
		 * inicial). Con un rango inválido sólo muestra el texto y no pide nada.
		 */
		buscar() {
			// Se lee el rango directo del store (es de donde lo toma también `_getModels`).
			let error = validar_rango(this.$store.state.sale.por_entregar_desde, this.$store.state.sale.por_entregar_hasta)
			if (error) {
				this.$store.commit('sale/set_error_por_entregar', error)
				return
			}
			this.$store.commit('sale/set_error_por_entregar', '')
			this.$store.dispatch('sale/getModels')
		},
		/** Botón «Ver todas»: vacía las dos fechas y pide de nuevo la lista entera. */
		ver_todas() {
			this.$store.commit('sale/set_rango_por_entregar', { desde: '', hasta: '' })
			this.buscar()
		},
	},
}
</script>
<style lang="sass" scoped>
// Buscar y el boton de columnas en una fila, alineados abajo como los inputs de fecha. El boton
// de columnas es un btn-sm y el de Buscar no: align-items center los deja a la misma altura.
.rango-fechas__acciones
	display: flex
	align-items: center
	gap: 10px
</style>
