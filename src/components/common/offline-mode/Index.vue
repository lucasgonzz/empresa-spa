<template>
<!--
	Modal "Offline" (misión ventas-offline-ante-errores, 10/12/2026). Se abre desde el ítem "Offline"
	del menú lateral (common-vue/components/nav-vertical/UserInfo.vue) y muestra, de ESTA computadora:
	los artículos que se sincronizaron para trabajar sin conexión y las ventas guardadas en el equipo
	(las que esperan subir y el historial de las ya subidas).

	Este archivo sólo arma el layout, lee los datos locales al abrirse y registra los subcomponentes.
	Cerrado no escucha nada (cero costo): todo se lee en @show.
-->
<b-modal
id="modo-offline"
size="xl"
title="Modo offline"
scrollable
@show="al_abrir">

	<div
	class="offline-mode"
	data-testid="offline-modal">

		<!-- Parte 1: artículos descargados en esta computadora. -->
		<synced-articles
		:cantidad="cantidad_de_articulos"
		:sync_at="sync_at"
		:marca="marca"
		:modo_activo="modo_activo"></synced-articles>

		<!-- Parte 2: ventas guardadas en esta computadora. Avisa con `recargar` cuando cambia algo. -->
		<offline-sales
		:ventas_del_equipo="ventas_del_equipo"
		:historial="historial"
		:cargando="cargando"
		@recargar="cargar_datos"></offline-sales>
	</div>

	<template #modal-footer>
		<b-button
		variant="secondary"
		data-testid="offline-cerrar"
		@click="$bvModal.hide('modo-offline')">
			Cerrar
		</b-button>
	</template>
</b-modal>
</template>
<script>
import db from '@/offline/db'
import { read_modal_data } from '@/offline/offline_sales_history_db'

/**
 * Orquestador del modal "Offline": lee IndexedDB al abrirse y reparte los datos a sus dos secciones.
 */
export default {
	components: {
		SyncedArticles: () => import('@/components/common/offline-mode/SyncedArticles'),
		OfflineSales: () => import('@/components/common/offline-mode/OfflineSales'),
	},
	data() {
		return {
			/** true mientras se leen los datos locales. */
			cargando: false,
			/** Cuántos artículos hay descargados en esta computadora. */
			cantidad_de_articulos: 0,
			/** Momento real (ISO) de la última sincronización de artículos en esta máquina, o null. */
			sync_at: null,
			/** Marca de la descarga incremental ('YYYY-MM-DD HH:mm:ss'), respaldo si no hay `sync_at`. */
			marca: null,
			/** Ventas que siguen en el equipo (`db.sales`). */
			ventas_del_equipo: [],
			/** Filas del historial local. */
			historial: [],
		}
	},
	computed: {
		/**
		 * ¿El dueño tiene prendido el modo sin conexión de artículos? (General → Módulo de VENDER).
		 *
		 * @returns {boolean}
		 */
		modo_activo() {
			return Boolean(this.owner && this.owner.sync_offline_articles)
		},
	},
	methods: {
		/**
		 * Al abrirse el modal: lee todo lo local.
		 *
		 * @returns {void}
		 */
		al_abrir() {
			this.cargar_datos()
		},
		/**
		 * Lee de IndexedDB la cantidad y la hora de los artículos, las ventas del equipo y el historial.
		 * Nunca rechaza: si algo no se puede leer, esa parte queda vacía.
		 *
		 * @returns {Promise<void>}
		 */
		cargar_datos() {
			let self = this
			self.cargando = true

			return Promise.all([
				read_modal_data(db),
				self.leer_articulos(),
			])
			.then(resultados => {
				self.ventas_del_equipo = resultados[0].ventas_del_equipo
				self.historial = resultados[0].historial
			})
			.catch(err => {
				console.log('No se pudieron leer los datos del modal Offline', err)
			})
			.then(() => {
				self.cargando = false
			})
		},
		/**
		 * Lee la cantidad de artículos y las dos marcas de su sincronización.
		 *
		 * @returns {Promise<void>} Nunca rechaza.
		 */
		leer_articulos() {
			let self = this

			return Promise.all([
				db.articles.count(),
				db.meta.get('last_articles_sync_at'),
				db.meta.get('last_articles_sync'),
			])
			.then(resultados => {
				self.cantidad_de_articulos = resultados[0]
				self.sync_at = resultados[1] ? resultados[1].value : null
				self.marca = resultados[2] ? resultados[2].value : null
			})
			.catch(err => {
				console.log('No se pudieron leer los artículos del equipo', err)
			})
		},
	},
}
</script>
<style lang="sass">
// Va sin color propio: el modal hereda los tokens de _modals.sass. Sólo separa las dos secciones.
.offline-mode
	display: flex
	flex-direction: column
	gap: 24px
</style>
