<template>
	<div class="facturas-de-credito">

		<resumen-de-alertas
		:resumen="resumen"
		:alerta_activa="alerta"
		@elegir="elegir_alerta"></resumen-de-alertas>

		<b-alert v-if="error" show variant="danger" data-testid="fce-error-lista">{{ error }}</b-alert>

		<tabla-de-facturas
		:filas="filas"
		:filtros="filtros"
		:paginacion="paginacion"
		@filtrar="filtrar"
		@pagina="cargar_lista"
		@ver="ver"></tabla-de-facturas>

		<!-- Modal de la venta: lo abre el botón «Ver venta» de la tabla (show_model). -->
		<sale-modal></sale-modal>

		<modal-de-seguimiento
		:fila_inicial="fila_elegida"
		@guardado="recargar"></modal-de-seguimiento>

	</div>
</template>
<script>
import ResumenDeAlertas from '@/components/facturas-de-credito/ResumenDeAlertas'
import TablaDeFacturas from '@/components/facturas-de-credito/TablaDeFacturas'
import ModalDeSeguimiento from '@/components/facturas-de-credito/ModalDeSeguimiento'
import { mensaje_de_error } from '@/utils/formulas_produccion'

/*
	Orquestador de "Facturas de crédito": pide el resumen y la lista (`GET api/fce-trackings/summary` y
	`GET api/fce-trackings`), guarda los filtros y abre el modal de seguimiento. Solo layout y datos: lo que se
	ve vive en los tres componentes.
*/
export default {
	components: {
		ResumenDeAlertas,
		TablaDeFacturas,
		ModalDeSeguimiento,
		SaleModal: () => import('@/components/common/SaleModal'),
	},
	data() {
		return {
			/* Resumen de alertas de la API. */
			resumen: {},
			/* Filas de la página actual. */
			filas: [],
			/* Filtros de la tabla. */
			filtros: { acceptance: '', collection: '', from: '', until: '' },
			/* Alerta elegida en las tarjetas ('' = ninguna). */
			alerta: '',
			/* Paginación de la lista. */
			paginacion: { page: 1, per_page: 25, total: 0 },
			/* Fila abierta en el modal. */
			fila_elegida: null,
			/* Error de la API al listar. */
			error: '',
		}
	},
	created() {
		this.recargar()
	},
	methods: {
		/**
		 * Vuelve a pedir el resumen y la página actual.
		 *
		 * @returns {void}
		 */
		recargar() {
			this.cargar_resumen()
			this.cargar_lista(this.paginacion.page)
		},
		/**
		 * Pide el resumen de alertas.
		 *
		 * @returns {void}
		 */
		cargar_resumen() {
			let self = this
			this.$store.commit('auth/setMessage', 'Cargando el resumen de alertas')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fce-trackings/summary', { skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.resumen = res.data
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
			})
		},
		/**
		 * Pide una página de la lista con los filtros actuales.
		 *
		 * @param {Number} pagina Número de página.
		 * @returns {void}
		 */
		cargar_lista(pagina) {
			let self = this
			let params = { page: pagina }
			;['acceptance', 'collection', 'from', 'until'].forEach(function(clave) {
				if (self.filtros[clave]) {
					params[clave] = self.filtros[clave]
				}
			})
			if (this.alerta) {
				params.alert = this.alerta
			}
			this.error = ''
			this.$store.commit('auth/setMessage', 'Cargando las facturas de crédito')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('fce-trackings', { params: params, skip_global_error_event: true, skip_global_validation_toast: true })
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.filas = res.data.models || []
				self.paginacion = { page: res.data.current_page || pagina, per_page: res.data.per_page || 25, total: res.data.total || 0 }
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Aplica nuevos filtros y vuelve a la primera página.
		 *
		 * @param {Object} filtros
		 * @returns {void}
		 */
		filtrar(filtros) {
			this.filtros = filtros
			this.cargar_lista(1)
		},
		/**
		 * Filtra por una de las alertas del resumen.
		 *
		 * @param {String} alerta '' para quitar el filtro.
		 * @returns {void}
		 */
		elegir_alerta(alerta) {
			this.alerta = alerta
			this.cargar_lista(1)
		},
		/**
		 * Abre el modal de seguimiento de una factura.
		 *
		 * @param {Object} fila
		 * @returns {void}
		 */
		ver(fila) {
			let self = this
			// Copia: así abrir la misma factura dos veces vuelve a cargar su historial.
			this.fila_elegida = Object.assign({}, fila)
			this.$nextTick(function() {
				self.$bvModal.show('fce-seguimiento')
			})
		},
	},
}
</script>
