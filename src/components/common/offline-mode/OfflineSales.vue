<template>
<!--
	Sección "Ventas offline": resumen, botón "Sincronizar todas las pendientes" y la lista paginada
	de a 20 (las que esperan subir primero, después el historial de las ya subidas).
-->
<section
class="offline-sales"
data-testid="offline-ventas">

	<h5 class="offline-sales__titulo">
		Ventas offline
	</h5>

	<div class="offline-sales__barra">

		<p
		class="offline-sales__resumen"
		data-testid="offline-resumen">
			Esperando subir: <b>{{ resumen.pendientes }}</b>
			· Con error: <b>{{ resumen.con_error }}</b>
			· Rechazadas: <b>{{ resumen.rechazadas }}</b>
			· Sincronizadas: <b>{{ resumen.sincronizadas }}</b>
		</p>

		<b-button
		variant="primary"
		data-testid="offline-sincronizar-todas"
		:disabled="!puede_sincronizar_todas"
		:title="motivo_sin_sincronizar"
		@click="sincronizar_todas">
			<b-spinner
			v-if="sincronizando && !uuid_sincronizando"
			small></b-spinner>
			Sincronizar todas las pendientes
		</b-button>
	</div>

	<p
	v-if="cargando && !filas.length"
	class="offline-sales__vacio">
		Leyendo las ventas de esta computadora...
	</p>

	<p
	v-else-if="!filas.length"
	class="offline-sales__vacio"
	data-testid="offline-vacio">
		Todavía no hay ventas guardadas sin conexión en esta computadora.
	</p>

	<div
	v-else
	class="offline-sales__lista">

		<offline-sale-row
		v-for="fila in pagina_actual.filas"
		:key="fila.offline_uuid"
		:fila="fila"
		:sincronizando="sincronizando"
		:sincronizando_esta="uuid_sincronizando === fila.offline_uuid"
		:puede_sincronizar_ahora="puede_sincronizar_ahora"
		:motivo_sin_sincronizar="motivo_sin_sincronizar"
		@sincronizar="sincronizar_una"></offline-sale-row>
	</div>

	<b-pagination
	v-if="pagina_actual.total_paginas > 1"
	class="offline-sales__paginacion"
	v-model="pagina"
	:total-rows="pagina_actual.total"
	:per-page="20"
	align="center"
	data-testid="offline-paginacion"></b-pagination>
</section>
</template>
<script>
import sync_sales, { queue_sales_for_invoicing } from '@/offline/sync_sales'
import { build_modal_rows, summarize_rows, paginate } from '@/offline/offline_sales_history'

/**
 * Sección de ventas del modal "Offline".
 *
 * Mezcla `@/offline/sync_sales` para subir con el mismo código que usa el reintento periódico (con el
 * candado entre pestañas y el historial). La facturación de lo recién subido se reusa con
 * queue_sales_for_invoicing(): el modal de facturación se abre solo cuando el store tiene ventas.
 *
 * Eventos: `recargar` (cuando terminó una subida: Index.vue vuelve a leer IndexedDB).
 */
export default {
	mixins: [sync_sales],
	components: {
		OfflineSaleRow: () => import('@/components/common/offline-mode/OfflineSaleRow'),
	},
	props: {
		/** Registros de `db.sales` (lo que sólo existe en esta máquina). */
		ventas_del_equipo: {
			type: Array,
			default: () => [],
		},
		/** Filas del historial local. */
		historial: {
			type: Array,
			default: () => [],
		},
		/** true mientras Index.vue lee IndexedDB. */
		cargando: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			/** Página que se está viendo (de a 20). */
			pagina: 1,
			/** true mientras corre una subida pedida desde acá. */
			sincronizando: false,
			/** uuid de la venta que se está subiendo, o null si es "todas". */
			uuid_sincronizando: null,
			/** ¿El navegador dice que hay red? (se mantiene con los eventos online/offline). */
			en_linea: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
		}
	},
	computed: {
		/**
		 * Todas las filas (las del equipo primero), ya filtradas por el dueño de la sesión.
		 *
		 * @returns {Array}
		 */
		filas() {
			return build_modal_rows(this.ventas_del_equipo, this.historial, this.owner_id)
		},
		/**
		 * Totales del resumen.
		 *
		 * @returns {Object}
		 */
		resumen() {
			return summarize_rows(this.filas)
		},
		/**
		 * La página que se muestra (acotada si cambió la cantidad de filas).
		 *
		 * @returns {Object} `{filas, pagina, total_paginas, total}`.
		 */
		pagina_actual() {
			return paginate(this.filas, this.pagina, 20)
		},
		/**
		 * ¿Se puede pedir una subida ahora? Hace falta red y que la sesión sea la del servidor (no la
		 * restaurada desde el equipo).
		 *
		 * @returns {boolean}
		 */
		puede_sincronizar_ahora() {
			return this.en_linea && !this.$store.state.auth.sesion_sin_conexion
		},
		/**
		 * Texto del `title` de los botones cuando no se puede sincronizar (o vacío).
		 *
		 * @returns {string}
		 */
		motivo_sin_sincronizar() {
			if (!this.en_linea) {
				return 'Sin conexión a internet: no se puede subir ahora.'
			}
			if (this.$store.state.auth.sesion_sin_conexion) {
				return 'La sesión todavía no se confirmó con el servidor: no se puede subir ahora.'
			}
			if (this.resumen.en_equipo === 0) {
				return 'No hay ventas esperando subir.'
			}
			return ''
		},
		/**
		 * ¿Está habilitado "Sincronizar todas las pendientes"?
		 *
		 * @returns {boolean}
		 */
		puede_sincronizar_todas() {
			return this.resumen.en_equipo > 0 && this.puede_sincronizar_ahora && !this.sincronizando
		},
	},
	watch: {
		/**
		 * Si la página en la que estaba ya no existe (se subieron ventas), vuelve a la última.
		 */
		'pagina_actual.pagina'(nueva) {
			if (nueva !== this.pagina) {
				this.pagina = nueva
			}
		},
	},
	mounted() {
		window.addEventListener('online', this.al_cambiar_la_conexion)
		window.addEventListener('offline', this.al_cambiar_la_conexion)
	},
	beforeDestroy() {
		window.removeEventListener('online', this.al_cambiar_la_conexion)
		window.removeEventListener('offline', this.al_cambiar_la_conexion)
	},
	methods: {
		/**
		 * Actualiza `en_linea` cuando el navegador avisa que cambió la red.
		 *
		 * @returns {void}
		 */
		al_cambiar_la_conexion() {
			this.en_linea = navigator.onLine !== false
		},
		/**
		 * Sube sólo una venta (botón "Sincronizar" / "Reintentar" de su fila), aunque esté rechazada o en pausa.
		 *
		 * @param {string} offline_uuid Identificador de la venta.
		 * @returns {void}
		 */
		sincronizar_una(offline_uuid) {
			this.sincronizar({ solo_offline_uuids: [offline_uuid] }, offline_uuid)
		},
		/**
		 * Sube todas las ventas del equipo (rechazadas incluidas, igual que el evento `online`).
		 *
		 * @returns {void}
		 */
		sincronizar_todas() {
			this.sincronizar(undefined, null)
		},
		/**
		 * Corre la subida con el mismo código del reintento periódico. Con el spinner local (no el
		 * indicador global): el candado entre pestañas puede hacer esperar a una subida periódica en curso.
		 * Al terminar deja la facturación de lo subido en el store y avisa para recargar.
		 *
		 * @param {Object|undefined} opciones Para `sync_pending_sales()`.
		 * @param {string|null} uuid La venta que se sube (null = todas).
		 * @returns {Promise<void>}
		 */
		sincronizar(opciones, uuid) {
			let self = this
			if (self.sincronizando) {
				return Promise.resolve()
			}
			self.sincronizando = true
			self.uuid_sincronizando = uuid

			return self.sync_pending_sales(opciones)
			.then(ventas_sincronizadas => {
				queue_sales_for_invoicing(self.$store, ventas_sincronizadas)
			})
			.catch(err => {
				console.log('No se pudo sincronizar desde el modal Offline', err)
				self.$toast.error('No se pudo sincronizar. Probá de nuevo en un momento.')
			})
			.then(() => {
				self.sincronizando = false
				self.uuid_sincronizando = null
				self.$emit('recargar')
			})
		},
	},
}
</script>
<style lang="sass">
.offline-sales
	color: var(--color-text-primary)

	&__titulo
		margin: 12px 0

	&__barra
		display: flex
		flex-wrap: wrap
		align-items: center
		justify-content: space-between
		gap: 12px
		margin-bottom: 12px

	&__resumen
		margin: 0

	&__vacio
		margin: 16px 0
		color: var(--color-text-secondary)

	&__lista
		border: 1px solid var(--color-border)
		border-radius: 12px
		overflow: hidden

	&__paginacion
		margin: 16px 0 0

@media (max-width: 767px)
	.offline-sales__barra .btn
		width: 100%
</style>
