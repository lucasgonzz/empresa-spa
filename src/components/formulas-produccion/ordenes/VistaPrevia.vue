<template>
	<div
	class="fp-previa"
	data-testid="orden-vista-previa">

		<h6 class="fp-previa__titulo">
			Qué se va a usar
			<small
			v-if="vista_previa.tandas !== null"
			class="fp-previa__tandas">
				({{ numero(vista_previa.tandas) }} tandas)
			</small>
		</h6>

		<!-- Avisos de redondeo: ámbar, no frenan la orden. -->
		<b-alert
		v-for="(aviso, index) in vista_previa.warnings"
		:key="'aviso-' + index"
		show
		variant="warning"
		class="fp-previa__aviso"
		data-testid="orden-aviso">
			{{ aviso }}
		</b-alert>

		<!-- Errores bloqueantes: la orden no se puede confirmar hasta corregirlos. -->
		<b-alert
		v-for="(error, index) in vista_previa.errors"
		:key="'error-' + index"
		show
		variant="danger"
		class="fp-previa__aviso"
		data-testid="orden-error-bloqueante">
			{{ error }}
		</b-alert>

		<!-- Falta stock: se puede confirmar igual dejando el stock en negativo, pero hay que decirlo. -->
		<b-alert
		v-if="faltantes.length"
		show
		variant="danger"
		class="fp-previa__aviso"
		data-testid="orden-faltantes">
			<div
			v-for="(faltante, index) in faltantes"
			:key="'faltante-' + index">
				{{ faltante }}
			</div>
			<b-form-checkbox
			class="m-t-10"
			:checked="confirmar_igual"
			data-testid="orden-confirmar-igual"
			@change="$emit('update:confirmar_igual', $event)">
				Confirmar igual (el stock de esos insumos queda en negativo)
			</b-form-checkbox>
		</b-alert>

		<!-- El scroll lateral en teléfono es de la tabla, no de la página. -->
		<div class="fp-previa__contenedor">
			<table class="fp-previa__tabla">
				<thead>
					<tr>
						<th>Insumo</th>
						<th class="fp-previa__numero">Cantidad</th>
						<th>Lotes que se usan</th>
						<th>Elegir lote</th>
						<th class="fp-previa__numero">Costo</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="insumo in vista_previa.inputs"
					:key="insumo.article_id"
					data-testid="orden-insumo">
						<td class="fp-previa__nombre">{{ insumo.name }}</td>
						<td class="fp-previa__numero">{{ cantidad_de(insumo) }}</td>
						<td class="fp-previa__lotes">
							<div
							v-for="(lote, indice) in insumo.lots"
							:key="'lote-' + indice"
							class="fp-previa__lote"
							data-testid="orden-insumo-lote">
								<strong>{{ lote.code || 'Sin identificar' }}</strong>
								<span v-if="lote.expiration_date"> · vence {{ fecha(lote.expiration_date) }}</span>
								· {{ numero(lote.amount) }}
							</div>
							<div
							v-if="!insumo.lots.length"
							class="fp-previa__sin-lotes">
								Sin lotes
							</div>
							<div
							v-if="insumo.shortage > 0"
							class="fp-previa__faltante">
								Faltan {{ texto_de_faltante(insumo) }}
							</div>
						</td>
						<td>
							<b-form-select
							v-if="hay_lotes_para_elegir(insumo)"
							size="sm"
							class="fp-previa__select"
							:value="elegido_de(insumo)"
							:options="opciones_de_lote(insumo)"
							data-testid="orden-insumo-elegir-lote"
							@change="elegir_lote(insumo, $event)"></b-form-select>
						</td>
						<td class="fp-previa__numero">{{ plata(insumo.cost) }}</td>
					</tr>
				</tbody>
			</table>
		</div>

		<!-- Totales alineados a la derecha. -->
		<div
		class="fp-previa__totales"
		data-testid="orden-totales">
			<div class="fp-previa__total">
				<span>Insumos</span>
				<strong>{{ plata(vista_previa.materials_cost) }}</strong>
			</div>
			<div class="fp-previa__total">
				<span>Con costos fijos</span>
				<strong>{{ plata(vista_previa.total_cost) }}</strong>
			</div>
			<div class="fp-previa__total fp-previa__total--principal">
				<span>Costo por unidad</span>
				<strong data-testid="orden-costo-unitario">{{ plata(vista_previa.unit_cost) }}</strong>
			</div>
		</div>

		<!-- Lote del producto: el código y el vencimiento sugeridos se pueden cambiar. -->
		<h6 class="fp-previa__titulo m-t-15">Lote del producto</h6>
		<div class="fp-previa__producto">
			<b-form-group
			class="fp-previa__campo"
			label="Código del lote">
				<b-form-input
				maxlength="60"
				:value="lot_code"
				:placeholder="vista_previa.lot_code"
				data-testid="orden-codigo-lote"
				@input="$emit('update:lot_code', $event)"></b-form-input>
			</b-form-group>
			<b-form-group
			class="fp-previa__campo"
			label="Vence"
			:description="descripcion_de_vencimiento">
				<b-form-input
				type="date"
				:value="expiration_date"
				data-testid="orden-vencimiento"
				@input="$emit('update:expiration_date', $event)"></b-form-input>
			</b-form-group>
		</div>

	</div>
</template>
<script>
import {
	cantidad_con_etiqueta,
	faltantes_de_vista_previa,
	fecha_corta,
	texto_de_faltante,
	formatear_numero,
	formatear_plata,
} from '@/utils/formulas_produccion'

/*
	Vista previa de una orden de producción: qué insumos y qué lotes va a consumir antes de tocar el
	stock, con avisos de redondeo (ámbar), faltantes y errores (rojo), costo y el lote del producto.

	Props:
	- vista_previa: resultado de `normalizar_vista_previa`.
	(Los lotes para elegir a mano salen de `insumo.lot_options`: los calcula la API para el depósito de la orden.)
	- lotes_elegidos: { article_id: article_lot_id } de lo elegido a mano.
	- lot_code, expiration_date: lo que escribió la persona (vacío = el sugerido por la API).
	- confirmar_igual: si aceptó dejar el stock en negativo.

	Eventos:
	- elegir-lote: { article_id, article_lot_id } (article_lot_id vacío = automático).
	- update:lot_code, update:expiration_date, update:confirmar_igual (para `.sync`).
*/
export default {
	props: {
		vista_previa: {
			type: Object,
			required: true,
		},
		lotes_elegidos: {
			type: Object,
			default: function() {
				return {}
			},
		},
		lot_code: {
			type: String,
			default: '',
		},
		expiration_date: {
			type: String,
			default: '',
		},
		confirmar_igual: {
			type: Boolean,
			default: false,
		},
	},
	computed: {
		/**
		 * @returns {Array} Textos de los insumos a los que les falta stock.
		 */
		faltantes() {
			return faltantes_de_vista_previa(this.vista_previa)
		},
		/**
		 * @returns {String} Ayuda bajo el campo de vencimiento: qué pasa si se deja vacío.
		 */
		descripcion_de_vencimiento() {
			if (this.vista_previa.expiration_date) {
				return 'Si lo dejás vacío vence el ' + fecha_corta(this.vista_previa.expiration_date) + '.'
			}
			return 'Opcional. El producto no tiene vida útil cargada.'
		},
	},
	methods: {
		/**
		 * @param {Object} insumo Línea de la vista previa.
		 * @returns {String} Cantidad a descontar con la etiqueta de la unidad ("17,40 l", "0,03 bolsa (25 kg) (0,80 kg)").
		 */
		cantidad_de(insumo) {
			return cantidad_con_etiqueta(insumo.amount, insumo)
		},
		/**
		 * @param {Object} insumo Línea de la vista previa.
		 * @returns {String} Lo que falta, con unidad y equivalencia.
		 */
		texto_de_faltante(insumo) {
			return texto_de_faltante(insumo)
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Número con coma decimal y hasta 4 decimales.
		 */
		numero(valor) {
			return formatear_numero(valor, 0, 4)
		},
		/**
		 * @param {Number|null} valor
		 * @returns {String} Importe en pesos, o un guion si no hay.
		 */
		plata(valor) {
			let texto = formatear_plata(valor)
			return texto === '' ? '—' : texto
		},
		/**
		 * @param {String} valor Fecha AAAA-MM-DD.
		 * @returns {String} DD/MM/AAAA.
		 */
		fecha(valor) {
			return fecha_corta(valor)
		},
		/**
		 * ¿Hay lotes para ofrecer en el select de este insumo? Solo si la API mandó opciones.
		 *
		 * @param {Object} insumo Línea de la vista previa.
		 * @returns {Boolean}
		 */
		hay_lotes_para_elegir(insumo) {
			return insumo.lot_options.length > 0
		},
		/**
		 * @param {Object} insumo Línea de la vista previa.
		 * @returns {Number|String} Lote elegido a mano, o '' si es automático.
		 */
		elegido_de(insumo) {
			return this.lotes_elegidos[insumo.article_id] || ''
		},
		/**
		 * Opciones del select: automático (el que vence antes) o uno de los lotes con saldo.
		 *
		 * @param {Object} insumo Línea de la vista previa.
		 * @returns {Array} [{ value, text }]
		 */
		opciones_de_lote(insumo) {
			let opciones = [{ value: '', text: 'Automático (vence antes)' }]
			insumo.lot_options.forEach(function(lote) {
				let vence = lote.expiration_date ? ' · vence ' + fecha_corta(lote.expiration_date) : ''
				opciones.push({
					value: lote.id,
					text: lote.code + vence + ' · hay ' + formatear_numero(lote.saldo, 0, 4),
				})
			})
			return opciones
		},
		/**
		 * @param {Object} insumo Línea de la vista previa.
		 * @param {Number|String} article_lot_id Lote elegido ('' = automático).
		 * @returns {void}
		 */
		elegir_lote(insumo, article_lot_id) {
			this.$emit('elegir-lote', { article_id: insumo.article_id, article_lot_id: article_lot_id })
		},
	},
}
</script>
<style lang="sass">
.fp-previa
	&__titulo
		margin: 8px 0
		color: var(--color-text-primary)

	&__tandas
		color: var(--color-text-secondary)

	&__aviso
		margin-bottom: 8px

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

	&__nombre
		min-width: 120px

	&__lotes
		min-width: 220px

	&__lote
		white-space: nowrap

	&__sin-lotes
		color: var(--color-text-secondary)

	&__faltante
		color: var(--color-text-danger-strong, #9c3a36)
		font-weight: 600

	&__select
		min-width: 200px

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

	&__producto
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__campo
		flex: 1 1 200px
		min-width: 0
</style>
