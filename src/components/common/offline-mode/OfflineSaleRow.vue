<template>
<!--
	Una fila de la lista del modal "Offline": cuándo se hizo la venta en esta máquina, cuánto fue, de
	qué cliente, por qué quedó en el equipo, en qué estado está y, si sigue en el equipo, el botón para
	subirla. En pantallas angostas la fila se apila como tarjeta.
-->
<div
class="offline-row"
:class="'offline-row--' + clase_de_estado"
data-testid="offline-fila"
:data-estado="fila.estado">

	<div class="offline-row__hora">
		<span class="offline-row__etiqueta">Hecha el</span>
		{{ texto_fecha(fila.capturada_at) }}
	</div>

	<div class="offline-row__total">
		{{ price(fila.total) }}
	</div>

	<div class="offline-row__cliente">
		{{ fila.cliente_nombre || 'Consumidor final' }}
		<span class="offline-row__motivo">
			{{ motivo_label(fila.motivo) }}
		</span>
	</div>

	<div class="offline-row__estado">
		<span
		class="offline-row__chip"
		data-testid="offline-estado">
			{{ estado_label(fila.estado) }}
		</span>

		<span
		v-if="detalle"
		class="offline-row__detalle"
		:title="detalle">
			{{ detalle }}
		</span>
	</div>

	<div class="offline-row__accion">
		<b-button
		v-if="fila.puede_sincronizar"
		variant="outline-primary"
		size="sm"
		data-testid="offline-sincronizar"
		:disabled="sincronizando || !puede_sincronizar_ahora"
		:title="motivo_sin_sincronizar"
		@click="$emit('sincronizar', fila.offline_uuid)">
			<b-spinner
			v-if="sincronizando_esta"
			small></b-spinner>
			{{ fila.estado === 'rechazada' ? 'Reintentar' : 'Sincronizar' }}
		</b-button>
	</div>
</div>
</template>
<script>
import { motivo_label, estado_label } from '@/offline/offline_sales_history'

/**
 * Fila del modal "Offline". Sólo muestra; la subida la hace OfflineSales.vue.
 *
 * Eventos: `sincronizar(offline_uuid)`.
 */
export default {
	props: {
		/** Fila de build_modal_rows(). */
		fila: {
			type: Object,
			required: true,
		},
		/** true mientras corre cualquier subida (deshabilita los botones). */
		sincronizando: {
			type: Boolean,
			default: false,
		},
		/** true si la subida en curso es de ESTA fila (muestra el spinner). */
		sincronizando_esta: {
			type: Boolean,
			default: false,
		},
		/** ¿Hay red y sesión confirmada? */
		puede_sincronizar_ahora: {
			type: Boolean,
			default: true,
		},
		/** `title` del botón cuando no se puede subir. */
		motivo_sin_sincronizar: {
			type: String,
			default: '',
		},
	},
	computed: {
		/**
		 * Clase de color del chip según el estado (por token, ver el sass).
		 *
		 * @returns {string} pendiente | fallo | rechazada | sincronizada
		 */
		clase_de_estado() {
			if (this.fila.estado === 'sincronizada_sin_detalle') {
				return 'sincronizada'
			}
			if (this.fila.estado === 'sin_confirmar' || this.fila.estado === 'esperando_caja') {
				return 'fallo'
			}
			return this.fila.estado
		},
		/**
		 * Línea de detalle según el estado: intentos y último error, motivo del rechazo o cuándo y con qué
		 * número de venta se subió.
		 *
		 * @returns {string}
		 */
		detalle() {
			let fila = this.fila
			if (fila.estado === 'fallo') {
				return fila.intentos + (fila.intentos === 1 ? ' intento' : ' intentos') + ' · último error: ' + (fila.ultimo_error || 'sin detalle')
			}
			if (fila.estado === 'esperando_caja') {
				return 'Motivo: ' + (fila.ultimo_error || 'sin detalle') + ' · se sube sola cuando se abra la caja'
			}
			if (fila.estado === 'rechazada') {
				return 'Motivo: ' + (fila.ultimo_error || 'sin detalle')
			}
			if (fila.estado === 'sin_confirmar') {
				return 'El servidor no confirmó la venta: revisá en Ventas.'
			}
			if (fila.estado === 'sincronizada') {
				let texto = 'Sincronizada el ' + this.texto_fecha(fila.sincronizada_at)
				if (fila.sale_num) {
					texto += ' · Venta N° ' + fila.sale_num
				}
				if (fila.venta_ya_existia) {
					texto += ' · ya estaba en el servidor, no se duplicó'
				}
				return texto
			}
			if (fila.estado === 'sincronizada_sin_detalle') {
				return 'Ya subió (desde otra pestaña de esta computadora); no quedó el detalle.'
			}
			return ''
		},
	},
	methods: {
		/**
		 * Texto del motivo (ver offline_sales_history.js).
		 *
		 * @param {string} motivo
		 * @returns {string}
		 */
		motivo_label(motivo) {
			return motivo_label(motivo)
		},
		/**
		 * Texto del estado (ver offline_sales_history.js).
		 *
		 * @param {string} estado
		 * @returns {string}
		 */
		estado_label(estado) {
			return estado_label(estado)
		},
		/**
		 * "dd/mm/aa a las HH:mm" en la hora de esta máquina (usa los helpers globales `date` y `hour`).
		 *
		 * @param {string|null} iso
		 * @returns {string}
		 */
		texto_fecha(iso) {
			if (!iso) {
				return '-'
			}
			return this.date(iso) + ' a las ' + this.hour(iso)
		},
	},
}
</script>
<style lang="sass">
// Colores siempre por token (el modal cuelga de <body>, fuera de #app: un hex lo deja roto en modo oscuro).
.offline-row
	display: grid
	grid-template-columns: 170px 110px 1fr 1.4fr 130px
	align-items: center
	gap: 10px
	padding: 10px 12px
	border-bottom: 1px solid var(--color-border-secondary)
	color: var(--color-text-primary)

	&:last-child
		border-bottom: none

	&__etiqueta
		display: block
		font-size: 0.75rem
		color: var(--color-text-secondary)

	&__total
		font-weight: 600
		text-align: right

	&__motivo
		display: block
		font-size: 0.75rem
		color: var(--color-text-secondary)

	&__estado
		min-width: 0

	&__chip
		display: inline-block
		padding: 3px 10px
		border-radius: 999px
		font-size: 0.75rem
		font-weight: 600
		white-space: nowrap
		background: var(--bg-section)
		color: var(--color-text-secondary)

	&__detalle
		display: block
		margin-top: 4px
		font-size: 0.75rem
		color: var(--color-text-secondary)
		overflow: hidden
		text-overflow: ellipsis
		white-space: nowrap

	&__accion
		text-align: right

	// Pendiente: gris (el chip por defecto). Falló: amarillo. Rechazada: rojo. Sincronizada: verde.
	&--fallo &__chip
		background: var(--bg-warning-soft, var(--bg-section))
		color: var(--color-text-warning-strong, var(--warning))

	&--rechazada &__chip
		background: var(--btn-peligro-fondo)
		color: var(--btn-peligro-texto)

	&--sincronizada &__chip
		background: var(--caja-abierta-fondo)
		color: var(--caja-abierta-texto)

// Tablet: la fila entra en dos líneas como mucho.
@media (max-width: 1024px)
	.offline-row
		grid-template-columns: 150px 100px 1fr 120px

		&__estado
			grid-column: 1 / 4
			order: 5

		&__accion
			grid-column: 4
			order: 4

// Teléfono: tarjeta apilada de una columna, el botón a todo el ancho.
@media (max-width: 767px)
	.offline-row
		grid-template-columns: 1fr

		&__total,
		&__accion
			text-align: left

		&__estado,
		&__accion
			grid-column: 1
			order: 0

		&__detalle
			white-space: normal

		&__accion .btn
			width: 100%
</style>
