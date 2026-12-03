<template>
	<div class="remitos-lotes">

		<!-- Lo que se va a sacar de cada lote: la propuesta del sistema o lo que se eligió a mano. -->
		<ul
		v-if="!editando && linea.lots.length"
		class="remitos-lotes__resumen"
		data-testid="remito-lotes-resumen">
			<li
			v-for="(parte, indice) in linea.lots"
			:key="'resumen-' + indice"
			class="remitos-lotes__parte">
				<strong>{{ parte.code || 'Sin identificar' }}</strong>
				<span v-if="parte.expiration_date"> · vence {{ fecha(parte.expiration_date) }}</span>
				· {{ numero(parte.amount) }}
			</li>
		</ul>

		<p
		v-if="!editando && !linea.lots.length"
		class="remitos-lotes__vacio">
			Sin lotes elegidos: se descuenta del que vence antes.
		</p>

		<p
		v-if="linea.faltante_de_lotes > 0 && !editando"
		class="remitos-lotes__faltante"
		data-testid="remito-lotes-faltante">
			Los lotes con saldo no alcanzan: faltan {{ numero(linea.faltante_de_lotes) }}.
		</p>

		<b-button
		v-if="!editando"
		size="sm"
		variant="link"
		class="remitos-lotes__cambiar"
		data-testid="remito-lotes-cambiar"
		@click="empezar_a_editar">
			Cambiar lotes
		</b-button>

		<!-- Edición: lote y cantidad por parte, para poder repartir un renglón entre varios lotes. -->
		<div
		v-if="editando"
		class="remitos-lotes__edicion">

			<div
			v-for="(parte, indice) in linea.lots"
			:key="'parte-' + indice"
			class="remitos-lotes__fila"
			data-testid="remito-lotes-parte">
				<b-form-select
				size="sm"
				class="remitos-lotes__select"
				:value="parte.article_lot_id"
				:options="opciones_para_select"
				data-testid="remito-lotes-select"
				@change="cambiar_lote(indice, $event)"></b-form-select>
				<b-form-input
				size="sm"
				type="number"
				min="0"
				step="any"
				class="remitos-lotes__cantidad"
				:value="parte.amount"
				data-testid="remito-lotes-cantidad"
				@change="cambiar_cantidad(indice, $event)"></b-form-input>
				<b-button
				size="sm"
				variant="outline-danger"
				title="Sacar este lote"
				@click="quitar(indice)">
					<i class="bi bi-x-lg"></i>
				</b-button>
			</div>

			<p
			v-if="cargando_opciones"
			class="remitos-lotes__vacio">
				Buscando los lotes con saldo…
			</p>
			<p
			v-else-if="!opciones.length"
			class="remitos-lotes__faltante">
				No hay lotes con saldo de este artículo en el depósito.
			</p>

			<div class="remitos-lotes__acciones">
				<b-button
				size="sm"
				variant="outline-secondary"
				data-testid="remito-lotes-agregar"
				@click="agregar">
					Agregar lote
				</b-button>
				<b-button
				size="sm"
				variant="outline-secondary"
				data-testid="remito-lotes-propuesta"
				@click="volver_a_la_propuesta">
					Volver a la propuesta
				</b-button>
				<b-button
				size="sm"
				variant="outline-primary"
				data-testid="remito-lotes-listo"
				@click="editando = false">
					Listo
				</b-button>
			</div>

		</div>

	</div>
</template>
<script>
import {
	agregar_parte_de_lote,
	cambiar_cantidad_de_parte,
	cambiar_lote_de_parte,
	cantidad_de_renglon,
	normalizar_opciones_de_lote,
	pedir_lotes_con_saldo,
	quitar_parte_de_lote,
	suma_de_lotes,
} from '@/utils/remitos'
import { fecha_corta, formatear_numero } from '@/utils/formulas_produccion'

/*
	Lotes de un renglón del remito. Muestra de qué lote(s) va a salir lo que se remite (la propuesta
	del sistema: primero el que vence antes) y deja cambiarlo: elegir otro lote, repartir el renglón
	entre varios o volver a la propuesta.

	Los lotes con saldo del artículo se piden recién al empezar a editar (no al abrir el remito):
	casi nadie cambia la propuesta.

	Props:
	- linea: renglón del remito { article_id, amount, lots, faltante_de_lotes }.
	- address_id: depósito de donde sale la mercadería (null: el de la venta).

	Eventos:
	- cambiar-lotes: las partes nuevas (lista de { article_lot_id, amount, code, expiration_date }).
	- volver-a-la-propuesta: hay que pedirle de nuevo el reparto al sistema.
*/
export default {
	props: {
		linea: {
			type: Object,
			required: true,
		},
		address_id: {
			type: Number,
			default: null,
		},
	},
	data() {
		return {
			/* Si se están editando las partes. */
			editando: false,
			/* Lotes con saldo del artículo en el depósito: [{ id, code, expiration_date, saldo }]. */
			opciones: [],
			/* Hay un pedido de lotes en curso. */
			cargando_opciones: false,
		}
	},
	computed: {
		/**
		 * @returns {Array} Opciones del select: "Elegí un lote" y cada lote con su vencimiento y saldo.
		 */
		opciones_para_select() {
			let self = this
			let lista = [{ value: null, text: 'Elegí un lote' }]
			this.opciones.forEach(function(lote) {
				let nombre = lote.sin_identificar ? 'Sin identificar' : lote.code
				let vence = lote.expiration_date ? ' · vence ' + self.fecha(lote.expiration_date) : ''
				lista.push({ value: lote.id, text: nombre + vence + ' · hay ' + self.numero(lote.saldo) })
			})
			return lista
		},
	},
	watch: {
		/* Cambió el depósito o el artículo: las opciones que se habían pedido ya no valen. */
		address_id() {
			this.opciones = []
			if (this.editando) {
				this.pedir_opciones()
			}
		},
	},
	methods: {
		/**
		 * @param {Number|String} valor
		 * @returns {String} Número con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * @param {String} valor Fecha AAAA-MM-DD.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(valor) {
			return fecha_corta(valor)
		},
		/**
		 * Pasa a edición y pide los lotes con saldo del depósito.
		 *
		 * @returns {void}
		 */
		empezar_a_editar() {
			this.editando = true
			this.pedir_opciones()
		},
		/**
		 * Pide los lotes con saldo del artículo en el depósito.
		 *
		 * @returns {void}
		 */
		pedir_opciones() {
			let self = this
			this.cargando_opciones = true
			this.$store.commit('auth/setMessage', 'Buscando los lotes con saldo')
			this.$store.commit('auth/setLoading', true)
			pedir_lotes_con_saldo(this.$api, this.linea.article_id, this.address_id)
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando_opciones = false
				self.opciones = normalizar_opciones_de_lote(res.data)
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando_opciones = false
			})
		},
		/**
		 * @param {Number} indice Parte que cambia.
		 * @param {Number|null} article_lot_id Lote elegido.
		 * @returns {void}
		 */
		cambiar_lote(indice, article_lot_id) {
			this.$emit('cambiar-lotes', cambiar_lote_de_parte(this.linea.lots, indice, article_lot_id, this.opciones))
		},
		/**
		 * @param {Number} indice Parte que cambia.
		 * @param {String} cantidad Lo que se escribió.
		 * @returns {void}
		 */
		cambiar_cantidad(indice, cantidad) {
			this.$emit('cambiar-lotes', cambiar_cantidad_de_parte(this.linea.lots, indice, cantidad))
		},
		/**
		 * Agrega una parte con lo que todavía falta cubrir del renglón.
		 *
		 * @returns {void}
		 */
		agregar() {
			let falta = cantidad_de_renglon(this.linea) - suma_de_lotes(this.linea.lots)
			this.$emit('cambiar-lotes', agregar_parte_de_lote(this.linea.lots, falta))
		},
		/**
		 * @param {Number} indice Parte que se saca.
		 * @returns {void}
		 */
		quitar(indice) {
			this.$emit('cambiar-lotes', quitar_parte_de_lote(this.linea.lots, indice))
		},
		/**
		 * Deja de editar y le pide al sistema el reparto automático otra vez.
		 *
		 * @returns {void}
		 */
		volver_a_la_propuesta() {
			this.editando = false
			this.$emit('volver-a-la-propuesta')
		},
	},
}
</script>
<style lang="sass">
.remitos-lotes
	min-width: 220px

	&__resumen
		list-style: none
		margin: 0
		padding: 0

	&__parte
		white-space: nowrap

	&__vacio
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.85rem

	&__faltante
		margin: 4px 0
		color: var(--color-text-danger-strong, #9c3a36)
		font-size: 0.85rem
		font-weight: 600

	&__cambiar
		padding: 0
		font-size: 0.85rem

	&__fila
		display: flex
		align-items: center
		gap: 6px
		margin-bottom: 6px

	&__select
		flex: 1 1 auto
		min-width: 0

	&__cantidad
		flex: 0 0 80px
		width: 80px

	&__acciones
		display: flex
		flex-wrap: wrap
		gap: 6px
		margin-top: 6px
</style>
