<template>
	<div class="tr">

		<b-alert v-if="error" show variant="danger" data-testid="transferencias-error">{{ error }}</b-alert>

		<div class="tr__barra">

			<!-- Abiertas: pedido, en camino o con faltante pendiente. Cerradas: el resto (con rango de fechas). -->
			<b-button-group size="sm" class="tr__filtro">
				<b-button
				:variant="estado == 'abiertas' ? 'primary' : 'outline-secondary'"
				data-testid="transferencias-filtro-abiertas"
				@click="elegir_estado('abiertas')">Abiertas</b-button>
				<b-button
				:variant="estado == 'cerradas' ? 'primary' : 'outline-secondary'"
				data-testid="transferencias-filtro-cerradas"
				@click="elegir_estado('cerradas')">Cerradas</b-button>
			</b-button-group>

			<div v-if="estado == 'cerradas'" class="tr__fechas">
				<b-form-input v-model="desde" type="date" size="sm" class="tr__fecha" data-testid="transferencias-desde" @change="cargar"></b-form-input>
				<b-form-input v-model="hasta" type="date" size="sm" class="tr__fecha" data-testid="transferencias-hasta" @change="cargar"></b-form-input>
			</div>

			<b-button
			v-if="puede_enviar"
			variant="primary"
			class="btn-modulo tr__nueva"
			data-testid="transferencias-nueva"
			@click="abrir_nueva">Nueva transferencia</b-button>

		</div>

		<!-- Lo enviado y todavía no resuelto: no está en ningún depósito. -->
		<div v-if="en_camino.length" class="tr__en-camino" data-testid="transferencias-en-camino">
			<div class="tr__en-camino-titulo">
				En camino · {{ en_camino.length }} {{ en_camino.length == 1 ? 'artículo' : 'artículos' }}
				<b-button size="sm" variant="link" data-testid="transferencias-en-camino-ver" @click="ver_en_camino = !ver_en_camino">
					{{ ver_en_camino ? 'ocultar' : 'ver' }}
				</b-button>
			</div>
			<ul v-if="ver_en_camino" class="tr__en-camino-lista">
				<li v-for="(fila, indice) in en_camino" :key="'camino-' + indice">
					{{ fila.article_name }}<span v-if="fila.lot_code"> · lote {{ fila.lot_code }}</span> · {{ cantidad(fila.amount) }}
				</li>
			</ul>
		</div>

		<transfers-table
		:transfers="transfers"
		:puede_enviar="puede_enviar"
		:puede_recibir="puede_recibir"
		:unidades="unidades"
		@enviar="abrir_envio"
		@recibir="abrir_recepcion"
		@resolver="abrir_resolucion"
		@borrar="borrar"></transfers-table>

		<new-transfer-modal @guardada="despues_de_guardar" @enviar-ahora="abrir_envio"></new-transfer-modal>

		<send-modal :transfer="elegida" @enviada="despues_de_guardar"></send-modal>

		<receive-modal :transfer="elegida" @recibida="despues_de_guardar"></receive-modal>

		<resolve-missing-modal :transfer="elegida" @resuelta="despues_de_guardar"></resolve-missing-modal>

	</div>
</template>
<script>
import { mensaje_de_error } from '@/store/unit_transfer'
import { formatear_numero } from '@/utils/formulas_produccion'

/*
	Orquestador de "Transferencias" (solapa de Unidades de negocio): solo layout, filtro y registro de sub-componentes.

	- Lista de transferencias abiertas o cerradas y la tarjeta «En camino».
	- Los cuatro modales (nueva, enviar, recibir y resolver faltante) se abren con la transferencia elegida.
	Escribir pide `unidades_transferencias.enviar` (pedir, borrar, enviar) o `unidades_transferencias.recibir` (recibir,
	rechazar y resolver faltantes).
*/
export default {
	components: {
		TransfersTable: () => import('@/components/business-units/transfers/TransfersTable'),
		NewTransferModal: () => import('@/components/business-units/transfers/NewTransferModal'),
		SendModal: () => import('@/components/business-units/transfers/SendModal'),
		ReceiveModal: () => import('@/components/business-units/transfers/ReceiveModal'),
		ResolveMissingModal: () => import('@/components/business-units/transfers/ResolveMissingModal'),
	},
	data() {
		return {
			/* 'abiertas' o 'cerradas'. */
			estado: 'abiertas',
			/* Rango de las cerradas, cargado con el mismo que usa la API por defecto: los últimos 30 días. */
			desde: this.fecha_iso(-30),
			hasta: this.fecha_iso(0),
			/* Transferencia sobre la que se abrió un modal. */
			elegida: null,
			/* Si se ve el detalle de «En camino». */
			ver_en_camino: false,
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Array} Transferencias del último listado.
		 */
		transfers() {
			return this.$store.state.unit_transfer.transferencias
		},
		/**
		 * @returns {Array} Lo que está en camino por artículo y lote.
		 */
		en_camino() {
			return this.$store.state.unit_transfer.en_camino
		},
		/**
		 * @returns {Array} Unidades de negocio (para el color de cada sucursal).
		 */
		unidades() {
			return this.$store.state.business_unit.unidades
		},
		/**
		 * @returns {Boolean} ¿Puede pedir, borrar y enviar?
		 */
		puede_enviar() {
			return !!this.can('unidades_transferencias.enviar')
		},
		/**
		 * @returns {Boolean} ¿Puede recibir, rechazar y resolver faltantes?
		 */
		puede_recibir() {
			return !!this.can('unidades_transferencias.recibir')
		},
	},
	created() {
		this.cargar()
		/* Las unidades dan el color de cada lado; sin el permiso del tablero no se piden (queda sin color). */
		if (this.can('unidades_negocio.index')) {
			this.$store.dispatch('business_unit/cargar')
		}
	},
	methods: {
		/**
		 * Fecha de hoy más (o menos) unos días, como la espera un input date.
		 *
		 * @param {Number} dias Desplazamiento respecto de hoy (negativo = hacia atrás).
		 * @returns {String} AAAA-MM-DD en hora local.
		 */
		fecha_iso(dias) {
			let fecha = new Date()
			fecha.setDate(fecha.getDate() + dias)
			let mes = ('0' + (fecha.getMonth() + 1)).slice(-2)
			let dia = ('0' + fecha.getDate()).slice(-2)
			return fecha.getFullYear() + '-' + mes + '-' + dia
		},
		/**
		 * @param {Number|String} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		cantidad(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * Trae el listado del filtro actual y lo que está en camino.
		 *
		 * @returns {void}
		 */
		cargar() {
			this.error = ''
			this.$store.dispatch('unit_transfer/cargar', { estado: this.estado, desde: this.desde || undefined, hasta: this.hasta || undefined })
			this.$store.dispatch('unit_transfer/cargar_en_camino')
		},
		/**
		 * @param {String} estado 'abiertas' o 'cerradas'.
		 * @returns {void}
		 */
		elegir_estado(estado) {
			this.estado = estado
			this.cargar()
		},
		/**
		 * Después de crear, enviar, recibir o resolver: recarga todo.
		 *
		 * @returns {void}
		 */
		despues_de_guardar() {
			this.cargar()
		},
		/**
		 * Abre el modal de un pedido nuevo.
		 *
		 * @returns {void}
		 */
		abrir_nueva() {
			this.$bvModal.show('transferencia-nueva')
		},
		/**
		 * Trae el detalle (con renglones) y abre el modal elegido.
		 *
		 * @param {Object} transfer Fila de la lista.
		 * @param {String} modal Id del modal.
		 * @returns {void}
		 */
		abrir_con_detalle(transfer, modal) {
			let self = this
			this.error = ''
			this.$store.dispatch('unit_transfer/detalle', transfer.id)
			.then(function(detalle) {
				self.elegida = detalle
				self.$nextTick(function() {
					self.$bvModal.show(modal)
				})
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo abrir la transferencia')
			})
		},
		/**
		 * @param {Object} transfer
		 * @returns {void}
		 */
		abrir_envio(transfer) {
			this.abrir_con_detalle(transfer, 'transferencia-enviar')
		},
		/**
		 * @param {Object} transfer
		 * @returns {void}
		 */
		abrir_recepcion(transfer) {
			this.abrir_con_detalle(transfer, 'transferencia-recibir')
		},
		/**
		 * @param {Object} transfer
		 * @returns {void}
		 */
		abrir_resolucion(transfer) {
			this.abrir_con_detalle(transfer, 'transferencia-resolver')
		},
		/**
		 * Borra un pedido tras confirmar.
		 *
		 * @param {Object} transfer
		 * @returns {void}
		 */
		borrar(transfer) {
			let self = this
			if (!window.confirm('¿Borrar el pedido N° ' + transfer.num + '?')) {
				return
			}
			this.error = ''
			this.$store.dispatch('unit_transfer/borrar', transfer.id)
			.then(function() {
				self.cargar()
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo borrar el pedido')
			})
		},
	},
}
</script>
<style lang="sass">
.tr
	&__barra
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px
		margin-bottom: 12px

	&__fechas
		display: flex
		flex-wrap: wrap
		gap: 6px
		min-width: 0
		max-width: 100%

	&__fecha
		flex: 1 1 140px
		min-width: 0
		max-width: 100%

	&__nueva
		margin-left: auto

	&__en-camino
		margin-bottom: 12px
		padding: 10px 14px
		border-radius: 12px
		background: var(--color-bg-secondary, #f5f5f7)

	&__en-camino-titulo
		font-weight: 600

	&__en-camino-lista
		margin: 6px 0 0
		padding-left: 18px
		font-size: 13px

@media (max-width: 575px)
	.tr__fechas
		width: 100%
</style>
