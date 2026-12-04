<template>
	<b-modal
	id="orden-detalle"
	size="lg"
	scrollable
	:title="titulo"
	@show="cargar">

		<div
		v-if="cargando"
		class="text-center m-t-10 m-b-10">
			<b-spinner small></b-spinner>
		</div>

		<b-alert
		v-else-if="error"
		show
		variant="danger"
		data-testid="orden-detalle-error">
			{{ error }}
		</b-alert>

		<div
		v-else-if="orden"
		class="fp-detalle">

			<div class="fp-detalle__resumen">
				<div class="fp-detalle__dato">
					<span>Producto</span>
					<strong>{{ orden.article_name }}</strong>
				</div>
				<div class="fp-detalle__dato">
					<span>Fecha</span>
					<strong>{{ fecha(orden.production_date) }}</strong>
				</div>
				<div class="fp-detalle__dato">
					<span>Unidades obtenidas</span>
					<strong>{{ cantidad(orden.obtained_amount) }}</strong>
				</div>
				<div class="fp-detalle__dato">
					<span>Lote</span>
					<strong>{{ orden.lot_code || '—' }}</strong>
				</div>
				<div class="fp-detalle__dato">
					<span>Vence</span>
					<strong>{{ fecha(orden.expiration_date) || '—' }}</strong>
				</div>
				<div class="fp-detalle__dato">
					<span>Estado</span>
					<b-badge :variant="variante_de_estado">{{ orden.estado }}</b-badge>
				</div>
			</div>

			<!-- Orden planificada desde pedidos: todavía no consumió nada; se muestra para qué pedidos es. -->
			<template v-if="orden.pedidos.length">
				<h6 class="fp-detalle__titulo">Pedidos que cubre</h6>
				<ul
				class="fp-detalle__pedidos"
				data-testid="orden-detalle-pedidos">
					<li
					v-for="pedido in orden.pedidos"
					:key="'pedido-' + pedido.sale_id">
						Venta N° {{ pedido.num }} · {{ pedido.client_name }} · {{ cantidad(pedido.amount) }}
					</li>
				</ul>
			</template>

			<p
			v-if="orden.planificada"
			class="fp-detalle__planificada"
			data-testid="orden-detalle-planificada">
				Esta orden está planificada: todavía no descontó insumos ni dio de alta el producto. Al
				producirla se usan los insumos y los lotes que vencen antes.
			</p>

			<h6
			v-if="!orden.planificada"
			class="fp-detalle__titulo">Insumos consumidos</h6>
			<div
			v-if="!orden.planificada"
			class="fp-detalle__contenedor">
				<table
				class="fp-detalle__tabla"
				data-testid="orden-detalle-insumos">
					<thead>
						<tr>
							<th>Insumo</th>
							<th class="fp-detalle__numero">Cantidad</th>
							<th>Lotes</th>
							<th class="fp-detalle__numero">Costo real</th>
						</tr>
					</thead>
					<tbody>
						<tr
						v-for="(insumo, index) in orden.inputs"
						:key="'insumo-' + index">
							<td>{{ insumo.name }}</td>
							<td class="fp-detalle__numero">{{ cantidad(insumo.amount) }}</td>
							<td>
								<div
								v-for="(lote, indice) in insumo.lots"
								:key="'lote-' + indice"
								class="fp-detalle__lote">
									<strong>{{ lote.code || 'Sin identificar' }}</strong>
									<span v-if="lote.expiration_date"> · vence {{ fecha(lote.expiration_date) }}</span>
									· {{ cantidad(lote.amount) }}
								</div>
							</td>
							<td class="fp-detalle__numero">{{ plata(insumo.cost) }}</td>
						</tr>
					</tbody>
				</table>
			</div>

			<div
			v-if="!orden.planificada"
			class="fp-detalle__totales">
				<div class="fp-detalle__total">
					<span>Insumos</span>
					<strong>{{ plata(orden.materials_cost) }}</strong>
				</div>
				<div class="fp-detalle__total">
					<span>Con costos fijos</span>
					<strong>{{ plata(orden.total_cost) }}</strong>
				</div>
				<div class="fp-detalle__total fp-detalle__total--principal">
					<span>Costo real por unidad</span>
					<strong>{{ plata(orden.unit_cost) }}</strong>
				</div>
			</div>

			<b-alert
			v-if="error_al_anular"
			show
			variant="danger"
			class="m-t-10 m-b-0"
			data-testid="orden-anular-error">
				{{ error_al_anular }}
			</b-alert>

		</div>

		<template #modal-footer>
			<b-button
			variant="outline-secondary"
			@click="$bvModal.hide('orden-detalle')">
				Cerrar
			</b-button>
			<b-button
			v-if="orden && !orden.anulada"
			variant="outline-secondary"
			data-testid="orden-imprimir-parte"
			@click="imprimir_parte(false)">
				Imprimir parte
			</b-button>
			<b-button
			v-if="orden && !orden.anulada"
			variant="outline-secondary"
			data-testid="orden-imprimir-parte-del-dia"
			@click="imprimir_parte(true)">
				Parte del día
			</b-button>
			<b-button
			v-if="orden && orden.planificada"
			variant="primary"
			data-testid="orden-producir"
			@click="producir">
				Producir
			</b-button>
			<b-button
			v-if="orden && !orden.anulada"
			variant="outline-danger"
			data-testid="orden-anular"
			:disabled="anulando"
			@click="confirmar_anulacion">
				Anular orden
			</b-button>
		</template>

	</b-modal>
</template>
<script>
import { env } from '@/runtime_config'
import { fecha_corta, formatear_cantidad, formatear_plata, mensaje_de_error, ruta_del_parte } from '@/utils/formulas_produccion'

/*
	Detalle de una orden de producción (modal): los datos de lo producido, los insumos que se
	consumieron con sus lotes y el costo real, y el botón "Anular orden". Anular devuelve los
	insumos a los mismos lotes; si del lote del producto ya salió mercadería, la API no deja y
	explica cuánto salió.

	Props:
	- orden_id: id de la orden a mostrar.

	Eventos:
	- anulada: la orden se anuló (el listado se vuelve a pedir).
	- producir: se pidió producir una orden planificada (recibe la orden normalizada).
*/
export default {
	props: {
		orden_id: {
			default: null,
		},
	},
	data() {
		return {
			/* Orden cargada de la API. */
			orden: null,
			/* Hay un pedido de detalle en curso. */
			cargando: false,
			/* Hay una anulación en curso. */
			anulando: false,
			/* Error al cargar la orden. */
			error: '',
			/* Motivo por el que la API no dejó anular. */
			error_al_anular: '',
		}
	},
	computed: {
		/**
		 * @returns {String} Título del modal con el número de orden.
		 */
		titulo() {
			return this.orden ? 'Orden de producción N° ' + this.orden.run_number : 'Orden de producción'
		},
		/**
		 * @returns {String} Color del badge de estado.
		 */
		variante_de_estado() {
			if (!this.orden) {
				return 'success'
			}
			return this.orden.anulada ? 'secondary' : (this.orden.planificada ? 'info' : 'success')
		},
	},
	methods: {
		/**
		 * Abre el parte de producción (PDF) en una pestaña nueva.
		 *
		 * @param {Boolean} del_dia true = el parte de todas las órdenes del día.
		 * @returns {void}
		 */
		imprimir_parte(del_dia) {
			window.open(env('VUE_APP_API_URL') + ruta_del_parte(this.orden.id, del_dia))
		},
		/**
		 * Pide producir la orden planificada: el listado abre el formulario con sus datos.
		 *
		 * @returns {void}
		 */
		producir() {
			this.$emit('producir', this.orden)
			this.$bvModal.hide('orden-detalle')
		},
		/**
		 * Pide la orden al abrirse el modal.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.orden = null
			this.error = ''
			this.error_al_anular = ''
			if (!this.orden_id) {
				return
			}
			this.cargando = true
			this.$store.dispatch('formulas_produccion/cargar_orden', this.orden_id)
			.then(function(orden) {
				self.cargando = false
				self.orden = orden
			})
			.catch(function(err) {
				self.cargando = false
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Pide confirmación (anular mueve stock) y anula.
		 *
		 * @returns {void}
		 */
		confirmar_anulacion() {
			let self = this
			if (this.anulando) {
				return
			}
			this.$bvModal.msgBoxConfirm(
				this.orden.planificada
				? 'La orden todavía no movió stock: se anula y deja de contar como producción planificada.'
				: 'Los insumos vuelven a los mismos lotes de donde salieron y el producto sale del stock. Si ya se vendió parte del lote, no se puede anular.',
				{
					title: 'Anular la orden N° ' + this.orden.run_number,
					okTitle: 'Anular orden',
					cancelTitle: 'Volver',
					okVariant: 'danger',
					centered: true,
				}
			)
			.then(function(confirmado) {
				if (confirmado) {
					self.anular()
				}
			})
		},
		/**
		 * Anula la orden y recarga su detalle para ver el estado nuevo.
		 *
		 * @returns {void}
		 */
		anular() {
			let self = this
			this.error_al_anular = ''
			this.anulando = true
			this.$store.dispatch('formulas_produccion/anular_orden', this.orden.id)
			.then(function() {
				self.anulando = false
				self.$toast.success('Orden anulada')
				self.$emit('anulada')
				self.cargar()
			})
			.catch(function(err) {
				self.anulando = false
				self.error_al_anular = mensaje_de_error(err)
			})
		},
		/**
		 * @param {String|null} valor Fecha AAAA-MM-DD.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(valor) {
			return fecha_corta(valor)
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		cantidad(valor) {
			return formatear_cantidad(valor)
		},
		/**
		 * @param {Number|null} valor
		 * @returns {String} Importe en pesos, o un guion si no hay.
		 */
		plata(valor) {
			let texto = formatear_plata(valor)
			return texto === '' ? '—' : texto
		},
	},
}
</script>
<style lang="sass">
.fp-detalle
	&__pedidos
		margin: 0 0 12px
		padding-left: 18px

	&__planificada
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__resumen
		display: flex
		flex-wrap: wrap
		gap: 12px 24px
		margin-bottom: 14px

	&__dato
		display: flex
		flex-direction: column
		min-width: 0
		/* Solo la etiqueta (primer hijo): un selector `span` pelado también pintaba el texto del badge de Estado. */
		> span:first-child
			color: var(--color-text-secondary)
			font-size: 0.8rem
		/* El badge conserva su ancho: en un flex en columna se estiraba como una barra. */
		.badge
			align-self: flex-start

	&__titulo
		margin: 8px 0
		color: var(--color-text-primary)

	/* El scroll lateral es de la tabla, no de la página. */
	&__contenedor
		overflow-x: auto
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__tabla
		width: 100%
		border-collapse: collapse
		th, td
			padding: 8px 10px
			border-top: 1px solid var(--color-border-secondary)
			vertical-align: top
		th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
			font-size: 0.85rem
			white-space: nowrap

	&__lote
		white-space: nowrap

	&__numero
		text-align: right
		white-space: nowrap

	&__totales
		display: flex
		flex-direction: column
		align-items: flex-end
		gap: 4px
		margin-top: 14px

	&__total
		display: flex
		justify-content: space-between
		gap: 24px
		min-width: 260px
		color: var(--color-text-secondary)
		&--principal
			padding-top: 6px
			border-top: 1px solid var(--color-border-secondary)
			color: var(--color-text-primary)
			font-size: 1.1rem
</style>
