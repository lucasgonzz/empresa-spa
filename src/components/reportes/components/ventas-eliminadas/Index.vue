<template>
	<!--
		Ventas eliminadas del período de Reportes. Se muestra sólo en Estado de Resultados y a quien
		puede ver ventas. Es una tarjeta compacta (cantidad y total) que abre una lista con el motivo
		de cada baja; desde la lista se abre cada venta en modo lectura.

		Usa el MISMO selector de fechas que el resto de Reportes: se entera del cambio de período
		mirando el rango en el store (el botón "Buscar" de seleccionar-fecha no es de esta unidad).
	-->
	<div
	v-if="visible"
	class="reporte-ventas-eliminadas m-t-20">

		<tarjeta
		:cantidad="cantidad"
		:total_pesos="total_pesos"
		:total_dolares="total_dolares"
		:cargando="cargando"
		@abrir="abrir_lista"></tarjeta>

		<modal-lista
		:ventas="ventas"></modal-lista>

	</div>
</template>
<script>
import axios from 'axios'
import { fecha_moneda_params } from '@/store/reportes/index'
export default {
	name: 'VentasEliminadas',
	components: {
		Tarjeta: () => import('@/components/reportes/components/ventas-eliminadas/Tarjeta'),
		ModalLista: () => import('@/components/reportes/components/ventas-eliminadas/ModalLista'),
	},
	data() {
		return {
			// Cantidad de ventas eliminadas del período.
			cantidad: 0,
			// Total en pesos de las ventas eliminadas.
			total_pesos: 0,
			// Total en dólares de las ventas eliminadas (0 si no hubo ventas en USD).
			total_dolares: 0,
			// Ventas eliminadas del período (contrato de GET reportes/ventas-eliminadas).
			ventas: [],
			// true mientras viaja el pedido.
			cargando: false,
			// Temporizador del respiro al tipear fechas a mano.
			timeout_rango: null,
		}
	},
	computed: {
		/**
		 * true sólo en Estado de Resultados y con permiso para ver ventas.
		 *
		 * @returns {boolean}
		 */
		visible() {
			return this.view == 'estado-de-resultados' && this.can('sale.index')
		},
		/**
		 * Período elegido en el selector de Reportes ("desde|hasta"); cambia cuando cambia el rango.
		 * Depende de rango_temporal, mes_inicio y mes_fin, que son los que lee fecha_moneda_params.
		 *
		 * @returns {string}
		 */
		rango() {
			const reportes = this.$store.state.reportes
			return reportes.rango_temporal + '|' + reportes.mes_inicio + '|' + reportes.mes_fin
		},
	},
	watch: {
		/** Al entrar a Estado de Resultados desde otra solapa se pide el reporte. */
		visible() {
			if (this.visible) {
				this.pedir()
			}
		},
		/** Al cambiar el período se vuelve a pedir, con un respiro para no pedir una vez por tecla. */
		rango() {
			if (this.timeout_rango) {
				clearTimeout(this.timeout_rango)
			}
			this.timeout_rango = setTimeout(() => {
				this.pedir()
			}, 400)
		},
	},
	created() {
		// Reportes monta la sección siempre; pedir() no hace nada si no corresponde.
		this.pedir()
	},
	beforeDestroy() {
		if (this.timeout_rango) {
			clearTimeout(this.timeout_rango)
		}
	},
	methods: {
		/**
		 * Pide las ventas eliminadas del período con el indicador global de carga.
		 *
		 * @returns {void}
		 */
		pedir() {
			if (!this.visible) {
				return
			}
			const params = fecha_moneda_params(this.$store.state.reportes, false)
			// Rango inválido (desde posterior a hasta): lo avisa el selector de fechas, acá no se pide.
			if (!params.desde || !params.hasta || params.desde > params.hasta) {
				return
			}
			this.cargando = true
			this.$store.commit('auth/setMessage', 'Cargando ventas eliminadas')
			this.$store.commit('auth/setLoading', true)
			axios.get('/api/reportes/ventas-eliminadas', { params: params })
			.then(res => {
				this.cargando = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
				this.cantidad = res.data.cantidad
				this.total_pesos = res.data.total_pesos
				this.total_dolares = res.data.total_dolares
				this.ventas = res.data.ventas
			})
			.catch(err => {
				console.log(err)
				this.cargando = false
				this.$store.commit('auth/setLoading', false)
				this.$store.commit('auth/setMessage', '')
			})
		},
		/**
		 * Abre la lista de ventas eliminadas.
		 *
		 * @returns {void}
		 */
		abrir_lista() {
			this.$bvModal.show('ventas-eliminadas-lista')
		},
	},
}
</script>
<style lang="sass">
// Mismo ancho y centrado que la tarjeta de Estado de Resultados (.cascada-card: 720px).
.reporte-ventas-eliminadas
	max-width: 720px
	margin-left: auto
	margin-right: auto
</style>
