<template>
	<div class="lote-trazabilidad">

		<div
		v-if="cargando"
		class="text-center m-t-10 m-b-10">
			<b-spinner small></b-spinner>
		</div>

		<div
		v-else
		class="lote-trazabilidad__columnas">

			<!-- De dónde vino: compras, stock anterior a los lotes, ajustes de conciliación. -->
			<section class="lote-trazabilidad__bloque">
				<h6 class="lote-trazabilidad__titulo">De dónde vino</h6>
				<p
				v-if="!de_donde_vino.length"
				class="lote-trazabilidad__vacio">
					Todavía no hay entradas registradas para este lote.
				</p>
				<ul
				v-else
				class="lote-trazabilidad__lista"
				data-testid="lote-de-donde-vino">
					<li
					v-for="(fila, index) in de_donde_vino"
					:key="'vino-' + index"
					class="lote-trazabilidad__fila">
						<div class="lote-trazabilidad__detalle">
							<div>{{ descripcion(fila) }}</div>
							<div class="lote-trazabilidad__fecha">{{ fecha_de(fila) }}</div>
							<!-- Producción: con qué insumos y de qué lotes se hizo este lote (hacia atrás). -->
							<ul
							v-if="fila.tipo == 'produccion' && fila.inputs && fila.inputs.length"
							class="lote-trazabilidad__insumos"
							data-testid="lote-produccion-insumos">
								<li
								v-for="(insumo, indice) in fila.inputs"
								:key="'insumo-' + indice">
									{{ texto_de_insumo(insumo) }}
								</li>
							</ul>
						</div>
						<strong class="lote-trazabilidad__cantidad lote-trazabilidad__cantidad--entra">
							{{ cantidad_con_signo(fila.amount) }}
						</strong>
					</li>
				</ul>
			</section>

			<!-- A dónde fue: ventas con su cliente, transferencias, bajas y ajustes. -->
			<section class="lote-trazabilidad__bloque">
				<h6 class="lote-trazabilidad__titulo">A dónde fue</h6>
				<p
				v-if="!a_donde_fue.length"
				class="lote-trazabilidad__vacio">
					Todavía no salió nada de este lote.
				</p>
				<ul
				v-else
				class="lote-trazabilidad__lista"
				data-testid="lote-a-donde-fue">
					<li
					v-for="(fila, index) in a_donde_fue"
					:key="'fue-' + index"
					class="lote-trazabilidad__fila">
						<div class="lote-trazabilidad__detalle">
							<div>{{ descripcion(fila) }}</div>
							<div class="lote-trazabilidad__fecha">{{ fecha_de(fila) }}</div>
						</div>
						<strong
						class="lote-trazabilidad__cantidad"
						:class="Number(fila.amount) < 0 ? 'lote-trazabilidad__cantidad--sale' : 'lote-trazabilidad__cantidad--entra'">
							{{ cantidad_con_signo(fila.amount) }}
						</strong>
					</li>
				</ul>
			</section>

		</div>

	</div>
</template>
<script>
import moment from 'moment'
import { descripcion_de_trazabilidad_de_produccion, fecha_corta, formatear_cantidad } from '@/utils/formulas_produccion'
import { descripcion_de_trazabilidad_de_remito, es_trazabilidad_de_remito } from '@/utils/remitos'

/*
	Trazabilidad de un lote en los dos sentidos (`GET api/article-lots/{id}/trazabilidad`):
	"De dónde vino" (compra con proveedor y número, stock anterior a los lotes, ajustes) y "A dónde
	fue" (venta con cliente y número, movimiento entre depósitos, baja, ajuste). Las cantidades
	vienen con signo.

	Con la extensión `formulas_produccion` aparecen dos tipos más: `produccion` (de dónde vino: la
	orden y los insumos con su lote y vencimiento) y `consumo_produccion` (a dónde fue: la orden y el
	producto y lote en los que terminó).

	Con la extensión `remitos_entregas` aparecen tres más (a dónde fue): `remito` ("Remito N° 1 a
	Heladería Sur"), `remito_muestra` ("Muestra N° 3 a ...") y `anulacion_remito` ("Anulación del
	remito N° 1", la mercadería que volvió al lote).
*/
export default {
	props: {
		lote: {
			type: Object,
			required: true,
		},
	},
	data() {
		return {
			/* Filas de "De dónde vino". */
			de_donde_vino: [],
			/* Filas de "A dónde fue". */
			a_donde_fue: [],
			/* Hay un pedido en vuelo. */
			cargando: false,
			/* Número del último pedido: una respuesta de otro lote que llega tarde se descarta. */
			secuencia: 0,
		}
	},
	watch: {
		/* Se abre el detalle de otro lote: se vuelve a pedir su trazabilidad. */
		'lote.id'() {
			this.cargar()
		},
	},
	created() {
		this.cargar()
	},
	methods: {
		/**
		 * Pide la trazabilidad del lote.
		 *
		 * @returns {void}
		 */
		cargar() {
			let self = this
			this.secuencia++
			let secuencia = this.secuencia
			this.cargando = true
			this.$store.commit('auth/setMessage', 'Cargando la trazabilidad del lote')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('article-lots/' + this.lote.id + '/trazabilidad')
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				if (secuencia != self.secuencia) {
					return
				}
				self.cargando = false
				self.de_donde_vino = res.data.de_donde_vino || []
				self.a_donde_fue = res.data.a_donde_fue || []
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				if (secuencia == self.secuencia) {
					self.cargando = false
				}
			})
		},
		/**
		 * Frase que cuenta qué fue cada movimiento del lote.
		 *
		 * @param {Object} fila Fila de trazabilidad (`tipo`, `numero`, `provider_name`, `client_name`...).
		 * @returns {String}
		 */
		descripcion(fila) {
			let numero = fila.numero ? ' N° ' + fila.numero : ''
			/* Remitos y entregas: el remito, la muestra o la anulación, con su número y a quién fue. */
			if (es_trazabilidad_de_remito(fila)) {
				return descripcion_de_trazabilidad_de_remito(fila)
			}
			if (fila.tipo == 'compra') {
				return 'Compra' + numero + (fila.provider_name ? ' a ' + fila.provider_name : '')
			}
			if (fila.tipo == 'venta') {
				return 'Venta' + numero + ' a ' + (fila.client_name ? fila.client_name : 'cliente sin nombre')
			}
			if (fila.tipo == 'activacion') {
				return 'Stock que ya había al activar los lotes'
			}
			if (fila.tipo == 'conciliacion') {
				return 'Ajuste automático para igualar el stock'
			}
			if (fila.tipo == 'transferencia') {
				let origen = fila.from_address_name || ''
				let destino = fila.to_address_name || ''
				return 'Movimiento entre depósitos' + (origen && destino ? ': ' + origen + ' → ' + destino : '')
			}
			if (fila.tipo == 'baja') {
				return 'Baja del lote'
			}
			if (fila.tipo == 'ajuste') {
				return 'Ajuste manual de stock'
			}
			/* Fórmulas y producción: de qué orden salió el lote, o en qué orden se usó. */
			if (fila.tipo == 'produccion' || fila.tipo == 'consumo_produccion') {
				return descripcion_de_trazabilidad_de_produccion(fila)
			}
			return fila.tipo ? String(fila.tipo) : 'Movimiento'
		},
		/**
		 * Línea de un insumo de la producción: "Leche · lote L1 · vence 10/01/2027 · 3,00".
		 *
		 * @param {Object} insumo { article_name, lot_code, expiration_date, amount }
		 * @returns {String}
		 */
		texto_de_insumo(insumo) {
			let partes = [insumo.article_name || 'Insumo']
			partes.push(insumo.lot_code ? 'lote ' + insumo.lot_code : 'sin lote')
			if (insumo.expiration_date) {
				partes.push('vence ' + fecha_corta(insumo.expiration_date))
			}
			partes.push(formatear_cantidad(insumo.amount))
			return partes.join(' · ')
		},
		/**
		 * Fecha y hora del movimiento, si la API la manda.
		 *
		 * @param {Object} fila Fila de trazabilidad.
		 * @returns {String} 'DD/MM/AAAA HH:mm', o vacío.
		 */
		fecha_de(fila) {
			let crudo = fila.created_at || fila.fecha || fila.date
			if (!crudo) {
				return ''
			}
			let momento = moment(crudo)
			return momento.isValid() ? momento.format('DD/MM/YYYY HH:mm') : ''
		},
		/**
		 * Cantidad con su signo (+12 / −30).
		 *
		 * @param {Number|String} cantidad
		 * @returns {String}
		 */
		cantidad_con_signo(cantidad) {
			let numero = Number(cantidad || 0)
			return (numero > 0 ? '+' : '') + this.numero_es(numero)
		},
	},
}
</script>
<style lang="sass">
.lote-trazabilidad
	margin-bottom: 18px

	&__columnas
		display: flex
		flex-wrap: wrap
		gap: 16px

	&__bloque
		flex: 1 1 280px
		min-width: 0
		padding: 12px
		border-radius: 12px
		border: 1px solid var(--color-border)
		background: var(--bg-card)

	&__titulo
		margin-bottom: 8px
		color: var(--color-text-primary)

	&__vacio
		margin: 0
		color: var(--color-text-secondary)
		font-size: 0.9rem

	&__lista
		list-style: none
		margin: 0
		padding: 0

	&__fila
		display: flex
		justify-content: space-between
		gap: 12px
		padding: 8px 0
		border-top: 1px solid var(--color-border-secondary)
		&:first-child
			border-top: none

	&__detalle
		min-width: 0
		overflow-wrap: anywhere

	&__fecha
		font-size: 0.8rem
		color: var(--color-text-secondary)

	&__insumos
		margin: 4px 0 0
		padding-left: 18px
		font-size: 0.85rem
		color: var(--color-text-secondary)

	&__cantidad
		white-space: nowrap
		&--entra
			color: var(--caja-abierta-texto, #1e6047)
		&--sale
			color: var(--color-text-danger-strong, #9c3a36)
</style>
