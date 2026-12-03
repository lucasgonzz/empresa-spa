<template>
	<article
	class="contab-asiento"
	:class="{
		'contab-asiento--anulado': asiento.status == 'reversed',
		'contab-asiento--contraasiento': asiento.is_reversal,
	}"
	:data-testid="'contabilidad-asiento-' + asiento.id">

		<header class="contab-asiento__cabecera">
			<div class="contab-asiento__titulo">
				<strong>Asiento N° {{ asiento.num }}</strong>
				<span class="contab-asiento__fecha">{{ fecha_corta(asiento.date) }}</span>
				<b-badge
				v-if="asiento.is_manual"
				variant="info">
					Manual
				</b-badge>
				<b-badge
				v-else
				variant="light">
					Automático
				</b-badge>
				<!-- Estado en castellano: Vigente, Anulado (lo contrarrestó un contraasiento) o Contraasiento. -->
				<b-badge
				:variant="asiento.status == 'reversed' ? 'secondary' : (asiento.is_reversal ? 'warning' : 'success')"
				:data-testid="'contabilidad-asiento-estado-' + asiento.id">
					{{ estado }}
				</b-badge>
				<b-badge
				v-if="asiento.version > 1"
				variant="light">
					Versión {{ asiento.version }}
				</b-badge>
			</div>

			<!-- Los asientos manuales vigentes se pueden corregir; los automáticos se regeneran solos. -->
			<div
			v-if="se_puede_editar"
			class="contab-asiento__acciones">
				<b-button
				size="sm"
				variant="outline-secondary"
				class="btn-modulo btn-modulo--fila"
				:data-testid="'contabilidad-asiento-editar-' + asiento.id"
				@click="$emit('editar', asiento)">
					Editar
				</b-button>
				<b-button
				size="sm"
				variant="outline-danger"
				class="btn-modulo btn-modulo--fila"
				:data-testid="'contabilidad-asiento-borrar-' + asiento.id"
				@click="$emit('borrar', asiento)">
					Borrar
				</b-button>
			</div>
		</header>

		<p class="contab-asiento__descripcion">
			{{ asiento.description }}
			<small
			v-if="origen"
			class="contab-asiento__origen">
				({{ origen }})
			</small>
			<small
			v-if="asiento.is_reversal && asiento.reversed_entry_id"
			class="contab-asiento__origen">
				(anula el asiento #{{ asiento.reversed_entry_id }})
			</small>
		</p>

		<!-- Tabla propia con scroll interno para que en tablet y teléfono no desborde la página. -->
		<div class="contab-asiento__tabla-caja">
			<table class="contab-asiento__tabla">
				<thead>
					<tr>
						<th>Cuenta</th>
						<th class="contab-asiento__importe">Debe</th>
						<th class="contab-asiento__importe">Haber</th>
					</tr>
				</thead>
				<tbody>
					<tr
					v-for="(linea, index) in asiento.lines"
					:key="'linea-' + asiento.id + '-' + index">
						<td>
							<span
							class="contab-asiento__cuenta"
							:class="{ 'contab-asiento__cuenta--haber': linea.credit > 0 && linea.debit == 0 }">
								<span class="contab-asiento__codigo">{{ linea.code }}</span>
								{{ linea.name }}
							</span>
							<!-- Centro de costo del renglón (sólo con la extensión `centros_de_costo`). -->
							<b-badge
							v-if="linea.cost_center_id && centro_de(linea)"
							variant="light"
							class="contab-asiento__centro"
							:data-testid="'contabilidad-asiento-centro-' + asiento.id + '-' + index">
								{{ centro_de(linea) }}
							</b-badge>
						</td>
						<td class="contab-asiento__importe">{{ linea.debit ? importe(linea.debit) : '' }}</td>
						<td class="contab-asiento__importe">{{ linea.credit ? importe(linea.credit) : '' }}</td>
					</tr>
				</tbody>
				<tfoot>
					<tr>
						<th>Totales</th>
						<th class="contab-asiento__importe">{{ importe(asiento.total_debe) }}</th>
						<th class="contab-asiento__importe">{{ importe(asiento.total_haber) }}</th>
					</tr>
				</tfoot>
			</table>
		</div>

	</article>
</template>
<script>
import { formato_importe, fecha_corta, etiqueta_de_origen, etiqueta_de_estado } from '@/store/accounting'

/*
	Un asiento del libro diario: fecha, número, descripción y renglones con código y nombre de
	cuenta, más los totales. Los revertidos se ven en gris y los contraasientos con su marca.

	Eventos:
	- editar: se pidió editar el asiento (sólo asientos manuales vigentes).
	- borrar: se pidió borrar el asiento (sólo asientos manuales vigentes).
*/
export default {
	props: {
		/* ¿El usuario puede editar la contabilidad? Sin eso no se ofrecen Editar ni Borrar. */
		puede_editar: {
			type: Boolean,
			default: false,
		},
		/* Asiento ya normalizado por el store (con lines, total_debe y total_haber). */
		asiento: {
			type: Object,
			required: true,
		},
	},
	created() {
		// Los centros se piden una sola vez; sin la extensión la tarjeta no muestra ni pide nada de centros.
		if (this.hasExtencion('centros_de_costo')) {
			this.$store.dispatch('cost_center/cargar')
		}
	},
	computed: {
		/**
		 * ¿Se puede editar o borrar? Sólo con permiso de edición y en los manuales que no fueron anulados.
		 *
		 * @returns {Boolean}
		 */
		se_puede_editar() {
			return this.puede_editar && this.asiento.is_manual && this.asiento.status == 'active'
		},
		/**
		 * Estado del asiento en castellano.
		 *
		 * @returns {String} 'Vigente' | 'Anulado' | 'Contraasiento'
		 */
		estado() {
			return etiqueta_de_estado(this.asiento.status)
		},
		/**
		 * Texto del documento que originó el asiento ('Venta #12'); vacío en los manuales.
		 *
		 * @returns {String}
		 */
		origen() {
			return etiqueta_de_origen(this.asiento.source_type, this.asiento.source_id)
		},
	},
	methods: {
		/**
		 * Código y nombre del centro de costo de un renglón.
		 *
		 * @param {Object} linea Renglón normalizado.
		 * @returns {String} '' si no hay extensión o el centro no está en la lista.
		 */
		centro_de(linea) {
			if (!this.hasExtencion('centros_de_costo')) {
				return ''
			}
			let centro = this.$store.state.cost_center.centros.find(function(c) {
				return Number(c.id) == Number(linea.cost_center_id)
			})
			return centro ? centro.code + ' · ' + centro.name : ''
		},
		/**
		 * @param {Number} valor
		 * @returns {String} Importe con coma decimal y punto de miles.
		 */
		importe(valor) {
			return formato_importe(valor)
		},
		/**
		 * @param {String} fecha
		 * @returns {String} Fecha como DD/MM/AAAA.
		 */
		fecha_corta(fecha) {
			return fecha_corta(fecha)
		},
	},
}
</script>
<style lang="sass">
.contab-asiento
	margin-bottom: 12px
	padding: 12px 14px
	border-radius: 12px
	border: 1px solid var(--color-border)
	background: var(--bg-card)

	// Anulado por un contraasiento: se ve apagado y con el texto tachado en la descripción.
	&--anulado
		opacity: 0.6
		background: var(--bg-section)
		.contab-asiento__descripcion
			text-decoration: line-through

	&--contraasiento
		border-style: dashed

	&__cabecera
		display: flex
		flex-wrap: wrap
		justify-content: space-between
		align-items: center
		gap: 8px

	&__titulo
		display: flex
		flex-wrap: wrap
		align-items: center
		gap: 8px
		color: var(--color-text-primary)

	&__fecha
		color: var(--color-text-secondary)

	&__acciones
		display: flex
		gap: 6px

	&__descripcion
		margin: 6px 0 8px
		color: var(--color-text-primary)

	&__origen
		color: var(--color-text-secondary)

	&__tabla-caja
		overflow-x: auto

	&__tabla
		width: 100%
		min-width: 300px
		font-size: 0.875rem
		color: var(--color-text-primary)
		th, td
			padding: 4px 8px
			border-top: 1px solid var(--color-border-secondary)
		thead th
			border-top: none
			color: var(--color-text-secondary)
			font-weight: 600
		tfoot th
			border-top: 2px solid var(--color-border)

	&__importe
		text-align: right
		white-space: nowrap
		font-variant-numeric: tabular-nums

	&__codigo
		margin-right: 6px
		color: var(--color-text-secondary)
		font-variant-numeric: tabular-nums

	// Convención de los libros: la cuenta que va al haber se escribe con sangría.
	&__cuenta--haber
		padding-left: 24px
		display: inline-block
</style>
