<template>
	<div class="fp-pedidos">

		<p class="fp-pedidos__ayuda">
			Elegí los pedidos que faltan entregar y el sistema calcula cuánto hay que producir de cada
			producto, restando lo que ya hay en stock y lo que ya está planificado. Con un clic crea las
			órdenes planificadas del día (todavía no descuentan nada) y desde cada una se imprime el
			parte de producción.
		</p>

		<!-- Sin la extensión de remitos no hay pedidos de donde partir: se dice qué activar. -->
		<b-alert
		v-if="falta_remitos"
		show
		variant="info"
		data-testid="pedidos-sin-remitos">
			Para producir desde pedidos activá la extensión Remitos y entregas: los pedidos salen de las
			ventas que se entregan por remitos.
		</b-alert>

		<template v-else>

			<pedidos-pendientes
			:ventas="ventas"
			:cargado="cargado"
			:seleccion="seleccion"
			:trabajando="trabajando"
			@cambio="al_cambiar_seleccion"
			@analizar="analizar"></pedidos-pendientes>

			<b-alert
			v-if="error"
			show
			variant="danger"
			class="m-t-10"
			data-testid="pedidos-error">
				{{ error }}
			</b-alert>

			<analisis-de-produccion
			v-if="analisis"
			:analisis="analisis"
			:production_date.sync="production_date"
			:trabajando="trabajando"
			@generar="generar"></analisis-de-produccion>

		</template>

	</div>
</template>
<script>
import PedidosPendientes from '@/components/formulas-produccion/pedidos/PedidosPendientes'
import AnalisisDeProduccion from '@/components/formulas-produccion/pedidos/AnalisisDeProduccion'
import { armar_payload_plan, generar_client_token_de_plan, mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Solapa "Desde pedidos": orquestador (solo layout y estado compartido).

	1. Pide los pedidos pendientes (`GET api/production-plans/pending-orders`); todos arrancan tildados.
	2. "Calcular qué producir" pide el análisis (`POST api/production-plans/analyze`, no escribe).
	3. "Crear órdenes planificadas" manda las cantidades editadas (`POST api/production-plans`). El
	   `client_token` se genera al calcular: si se aprieta dos veces la API devuelve las mismas órdenes.
*/
export default {
	components: {
		PedidosPendientes,
		AnalisisDeProduccion,
	},
	data() {
		return {
			/* Pedidos (ventas por remitos con pendiente) de la API. */
			ventas: [],
			/* Ids de las ventas tildadas. */
			seleccion: [],
			/* Si la lista de pedidos ya se pidió (para no decir "no hay pedidos" antes de tiempo). */
			cargado: false,
			/* La API avisó que falta la extensión de remitos. */
			falta_remitos: false,
			/* Análisis vigente (null: todavía no se calculó o cambió la selección). */
			analisis: null,
			/* Fecha de producción de las órdenes (vacío = hoy). */
			production_date: '',
			/* Identificador anti doble clic del pedido de órdenes. */
			client_token: '',
			/* Error de la API. */
			error: '',
			/* Hay un pedido en curso. */
			trabajando: false,
		}
	},
	created() {
		this.cargar_pedidos()
	},
	methods: {
		/**
		 * Pide los pedidos pendientes y los deja todos tildados.
		 *
		 * @returns {void}
		 */
		cargar_pedidos() {
			let self = this
			this.$store.dispatch('formulas_produccion/cargar_pedidos')
			.then(function(resultado) {
				self.cargado = true
				self.falta_remitos = !!resultado.requires_extension
				self.ventas = resultado.sales
				self.seleccion = []
				resultado.sales.forEach(function(venta) {
					self.seleccion.push(venta.sale_id)
				})
			})
			.catch(function(err) {
				self.cargado = true
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Cambió la selección de pedidos: el análisis anterior ya no vale.
		 *
		 * @param {Array} seleccion Ids de las ventas tildadas.
		 * @returns {void}
		 */
		al_cambiar_seleccion(seleccion) {
			this.seleccion = seleccion
			this.analisis = null
			this.error = ''
		},
		/**
		 * Calcula qué producir para los pedidos tildados.
		 *
		 * @returns {void}
		 */
		analizar() {
			let self = this
			if (this.trabajando) {
				return
			}
			this.error = ''
			this.trabajando = true
			this.client_token = generar_client_token_de_plan()
			this.$store.dispatch('formulas_produccion/analizar_pedidos', this.seleccion)
			.then(function(analisis) {
				self.trabajando = false
				self.analisis = analisis
			})
			.catch(function(err) {
				self.trabajando = false
				self.analisis = null
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Crea las órdenes planificadas con las cantidades que se vieron (y editaron).
		 *
		 * @returns {void}
		 */
		generar() {
			let self = this
			if (this.trabajando || !this.analisis) {
				return
			}
			this.error = ''
			this.trabajando = true
			let payload = armar_payload_plan(this.seleccion, this.production_date, this.analisis.productos, this.client_token)
			this.$store.dispatch('formulas_produccion/generar_ordenes_planificadas', payload)
			.then(function(resultado) {
				self.trabajando = false
				self.$toast.success('Se crearon ' + resultado.ordenes.length + ' órdenes planificadas')
				self.analisis = null
				self.cargar_pedidos()
				self.$router.replace({ name: 'formulas_produccion', params: { view: 'ordenes' } }).catch(function() {})
			})
			.catch(function(err) {
				self.trabajando = false
				self.error = mensaje_de_error(err)
			})
		},
	},
}
</script>
<style lang="sass">
.fp-pedidos
	&__ayuda
		margin: 0 0 14px
		color: var(--color-text-secondary)
		font-size: 0.9rem
</style>
