<template>
	<b-modal
	id="transferencia-enviar"
	:title="'Enviar la transferencia N° ' + (transfer ? transfer.num : '')"
	size="lg"
	hide-footer
	@show="armar_renglones">

		<b-alert v-if="error" show variant="danger" data-testid="transferencia-enviar-error">{{ error }}</b-alert>

		<p v-if="transfer" class="tr-envio__aviso">El stock sale de <strong>{{ transfer.from_address ? transfer.from_address.street : '' }}</strong> al enviar.</p>

		<div v-for="renglon in renglones" :key="renglon.clave" class="tr-envio__renglon" data-testid="transferencia-envio-renglon">

			<div class="tr-envio__cabecera">
				<span class="tr-envio__nombre">{{ renglon.article_name }}</span>
				<span class="tr-envio__pedido">Pedido {{ numero(renglon.pedido) }}</span>
				<b-form-input
				v-model="renglon.amount"
				type="number"
				min="0"
				step="any"
				size="sm"
				class="tr-envio__cantidad"
				data-testid="transferencia-envio-cantidad"
				@change="proponer_lotes(renglon)"></b-form-input>
			</div>

			<!-- Con lotes y vencimientos: se propone el que vence antes y se puede cambiar. -->
			<selector-de-lotes
			v-if="usa_lotes && renglon.usa_lotes"
			:linea="renglon"
			:address_id="transfer ? transfer.from_address_id : null"
			@cambiar-lotes="cambiar_lotes(renglon, $event)"
			@volver-a-la-propuesta="proponer_lotes(renglon)"></selector-de-lotes>

		</div>

		<b-form-group label="Nota del envío">
			<b-form-textarea v-model="notes" rows="2"></b-form-textarea>
		</b-form-group>

		<div class="tr-envio__acciones">
			<b-button variant="primary" data-testid="transferencia-confirmar-envio" @click="enviar">Enviar</b-button>
		</div>

	</b-modal>
</template>
<script>
import SelectorDeLotes from '@/components/remitos/SelectorDeLotes'
import { aplicar_propuesta_a_linea, pedir_propuesta_fefo } from '@/utils/remitos'
import { formatear_numero } from '@/utils/formulas_produccion'
import { mensaje_de_error } from '@/store/unit_transfer'
import { armar_payload_envio, validar_envio } from '@/utils/transferencias_entre_unidades'

/*
	Envío de un pedido: por artículo, lo pedido y lo que se envía (total o parcial). Con la extensión de lotes y vencimientos y un
	artículo que controla lotes, se propone el lote que vence antes (el mismo selector de los remitos, que acá solo se usa) y se
	puede cambiar a mano; sin lotes elegidos el sistema descuenta del que vence antes.

	Props: transfer (detalle con `articles`). Eventos: enviada.
*/
export default {
	components: {
		SelectorDeLotes,
	},
	props: {
		transfer: {
			type: Object,
			default: null,
		},
	},
	data() {
		return {
			/* Renglones del envío: [{ clave, article_id, article_name, article_variant_id, pedido, amount, usa_lotes, lots }]. */
			renglones: [],
			notes: '',
			error: '',
		}
	},
	computed: {
		/**
		 * @returns {Boolean} ¿El comercio tiene la extensión de lotes y vencimientos?
		 */
		usa_lotes() {
			return !!this.hasExtencion('lotes_vencimientos')
		},
	},
	methods: {
		/**
		 * @param {Number|String} valor
		 * @returns {String} Cantidad con coma decimal.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 2)
		},
		/**
		 * " · Talle M" si el renglón del pedido es de una variante; vacío si no.
		 *
		 * @param {Object} articulo Artículo del pedido (con `pivot` y `article_variants`).
		 * @returns {String}
		 */
		texto_de_variante(articulo) {
			let variante_id = articulo.pivot.article_variant_id
			let texto = ''
			;(articulo.article_variants || []).forEach(function(variante) {
				if (variante.id == variante_id) {
					texto = ' · ' + variante.variant_description
				}
			})
			return texto
		},
		/**
		 * Arma los renglones desde los artículos del pedido (se propone enviar todo lo pedido).
		 *
		 * @returns {void}
		 */
		armar_renglones() {
			let self = this
			this.error = ''
			this.notes = ''
			this.renglones = []
			if (!this.transfer) {
				return
			}
			;(this.transfer.articles || []).forEach(function(articulo) {
				let renglon = {
					clave: articulo.id + ':' + (articulo.pivot.article_variant_id || 0),
					article_id: articulo.id,
					article_name: articulo.name + self.texto_de_variante(articulo),
					article_variant_id: articulo.pivot.article_variant_id,
					pedido: articulo.pivot.amount,
					amount: articulo.pivot.amount,
					usa_lotes: !!articulo.usa_lotes && !articulo.pivot.article_variant_id,
					lots: [],
					lots_manual: false,
					faltante_de_lotes: 0,
				}
				self.renglones.push(renglon)
				self.proponer_lotes(renglon)
			})
		},
		/**
		 * Pide la propuesta de lotes (el que vence antes) para la cantidad del renglón.
		 *
		 * @param {Object} renglon
		 * @returns {void}
		 */
		proponer_lotes(renglon) {
			let self = this
			if (!this.usa_lotes || !renglon.usa_lotes || !(Number(renglon.amount) > 0)) {
				return
			}
			pedir_propuesta_fefo(this.$api, renglon.article_id, this.transfer.from_address_id, Number(renglon.amount))
			.then(function(res) {
				let actualizado = aplicar_propuesta_a_linea(renglon, res.data)
				renglon.lots = actualizado.lots
				renglon.lots_manual = false
				renglon.faltante_de_lotes = actualizado.faltante_de_lotes
			})
			.catch(function(err) {
				console.log(err)
			})
		},
		/**
		 * Se eligieron lotes a mano para un renglón.
		 *
		 * @param {Object} renglon
		 * @param {Array} lotes Partes nuevas.
		 * @returns {void}
		 */
		cambiar_lotes(renglon, lotes) {
			renglon.lots = lotes
			renglon.lots_manual = true
			renglon.faltante_de_lotes = 0
		},
		/**
		 * Valida y manda el envío.
		 *
		 * @returns {void}
		 */
		enviar() {
			let self = this
			this.error = ''
			let renglones = this.renglones.filter(function(renglon) {
				return Number(renglon.amount) > 0
			})
			if (!renglones.length) {
				this.error = 'Agregá al menos un artículo con cantidad mayor a cero.'
				return
			}
			let error = validar_envio(renglones)
			if (error) {
				this.error = error
				return
			}
			this.$store.dispatch('unit_transfer/enviar', { id: this.transfer.id, payload: armar_payload_envio(renglones, this.notes) })
			.then(function() {
				self.$bvModal.hide('transferencia-enviar')
				self.$emit('enviada')
			})
			.catch(function(err) {
				self.error = mensaje_de_error(err, 'No se pudo enviar la transferencia')
			})
		},
	},
}
</script>
<style lang="sass">
.tr-envio
	&__aviso
		color: var(--color-text-secondary)

	&__renglon
		margin-bottom: 12px
		padding-bottom: 8px
		border-bottom: 1px solid var(--color-border, #e5e5ea)

	&__cabecera
		display: flex
		align-items: center
		gap: 8px

	&__nombre
		flex: 1
		font-weight: 600

	&__cantidad
		width: 110px

	&__acciones
		display: flex
		justify-content: flex-end
</style>
