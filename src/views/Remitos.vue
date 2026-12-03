<template>
	<div class="remitos">

		<div class="remitos__encabezado">
			<h4 class="remitos__titulo">Remitos</h4>

			<!-- La muestra baja stock sin venta: hace falta además el permiso `remitos.muestras`. -->
			<b-button
			v-if="tiene_acceso && puede_emitir_muestras"
			variant="primary"
			class="btn-modulo"
			data-testid="remitos-nueva-muestra"
			@click="abrir_muestra">
				Remito de muestra
			</b-button>
		</div>

		<!-- Sin la extensión (o sin el permiso) no hay nada que mostrar: ni siquiera se piden datos a la API. -->
		<b-alert
		v-if="!tiene_acceso"
		show
		variant="info"
		data-testid="remitos-sin-acceso">
			Esta función no está habilitada para tu comercio o tu usuario.
		</b-alert>

		<template v-else>

			<!--
				Mismo control que usa el resto del sistema para alternar vistas de un módulo (ver
				contexto/estilo_interfaz_empresa.md §5), en modo autónomo: la URL decide qué se ve.
			-->
			<horizontal-nav
			class="remitos__nav"
			:items="nav_items"
			:selected_item_value="vista"
			:show_display="false"
			emitir_setSelected_al_inicio
			@setSelected="al_elegir_vista"></horizontal-nav>

			<!-- Remitos emitidos: filtros, tabla y paginación. -->
			<div v-if="vista == 'emitidos'">

				<div class="remitos__filtros">
					<b-form-group
					class="remitos__filtro"
					label="Desde">
						<b-form-input
						type="date"
						v-model="filtros.from"
						data-testid="remitos-filtro-desde"
						@change="cargar_pagina(1)"></b-form-input>
					</b-form-group>
					<b-form-group
					class="remitos__filtro"
					label="Hasta">
						<b-form-input
						type="date"
						v-model="filtros.until"
						data-testid="remitos-filtro-hasta"
						@change="cargar_pagina(1)"></b-form-input>
					</b-form-group>
					<b-form-group
					class="remitos__filtro"
					label="Tipo">
						<b-form-select
						v-model="filtros.type"
						:options="opciones_de_tipo"
						data-testid="remitos-filtro-tipo"
						@change="cargar_pagina(1)"></b-form-select>
					</b-form-group>
				</div>

				<b-alert
				v-if="error"
				show
				variant="danger"
				data-testid="remitos-error">
					{{ error }}
				</b-alert>

				<b-alert
				v-else-if="cargado && !remitos.length"
				show
				variant="info"
				data-testid="remitos-vacio">
					No hay remitos con estos filtros.
				</b-alert>

				<tabla-remitos
				v-else-if="remitos.length"
				:remitos="remitos"
				@anulado="cargar_pagina(paginacion.page)"></tabla-remitos>

				<b-pagination
				v-if="paginacion.total > paginacion.per_page"
				class="m-t-15"
				:value="paginacion.page"
				:total-rows="paginacion.total"
				:per-page="paginacion.per_page"
				@change="cargar_pagina"></b-pagination>

			</div>

			<!-- Facturar remitos: una factura electrónica por lo entregado en varios remitos de un cliente. -->
			<facturar-remitos
			v-else-if="vista == 'facturar'"
			@facturado="recargar"></facturar-remitos>

			<pendientes-de-remitir
			v-else
			ref="pendientes"
			@remitir="abrir_remitos_de_venta"></pendientes-de-remitir>

		</template>

		<!--
			Los dos modales se abren desde afuera ($bvModal.show), por eso se importan directo. Viven FUERA
			del <template v-else>: ahí adentro se destruyen y se vuelven a crear cada vez que `tiene_acceso`
			cambia (los permisos y extensiones del usuario se refrescan después de cargar la pantalla), y un
			b-modal que se monta o se recrea justo después del primer `show` no llega a abrirse (el primer clic
			en «Remito de muestra» se perdía y el segundo funcionaba). Acá montan una sola vez con la pantalla.
		-->
		<remito-de-muestra @emitida="recargar"></remito-de-muestra>

		<remitos-de-la-venta
		:sale="venta_elegida"
		@emitido="recargar"></remitos-de-la-venta>

	</div>
</template>
<script>
import HorizontalNav from '@/common-vue/components/horizontal-nav/Index'
import RemitoDeMuestra from '@/components/remitos/modal-muestra/Index'
import RemitosDeLaVenta from '@/components/remitos/modal-venta/Index'
import FacturarRemitos from '@/components/remitos/facturar/Index'
import PendientesDeRemitir from '@/components/remitos/listado/PendientesDeRemitir'
import TablaRemitos from '@/components/remitos/listado/TablaRemitos'
import { mensaje_de_error } from '@/utils/remitos'

/*
	Pantalla "Remitos" (extensión `remitos_entregas`). Dos pestañas:

	- Remitos emitidos: todos los remitos (entregas y muestras), con filtros por fecha y tipo, para
	  imprimirlos (con o sin precios) o anularlos.
	- Pendientes de remitir: las ventas por remitos que todavía tienen unidades por entregar; con
	  «Remitir» se abre el modal de esa venta.
	- Facturar remitos: una factura electrónica por lo entregado en varios remitos de un cliente.

	El botón «Remito de muestra» (sólo con el permiso `remitos.muestras`) abre el modal de la muestra.

	La vista activa se refleja en la URL (/remitos/emitidos, /remitos/pendientes, /remitos/facturar).
*/
const VISTAS_VALIDAS = ['emitidos', 'pendientes', 'facturar']

export default {
	components: {
		HorizontalNav,
		RemitoDeMuestra,
		RemitosDeLaVenta,
		PendientesDeRemitir,
		FacturarRemitos,
		TablaRemitos,
	},
	data() {
		return {
			/* Vista activa: 'emitidos' | 'pendientes'. */
			vista: 'emitidos',
			/* Remitos de la página actual. */
			remitos: [],
			/* Filtros de la lista. */
			filtros: { from: '', until: '', type: '' },
			/* Datos de paginación de la lista. */
			paginacion: { page: 1, per_page: 20, total: 0 },
			/* Venta elegida en "Pendientes de remitir" (para el modal de remitos). */
			venta_elegida: { id: null },
			/* Hay un pedido en curso / ya se pidió una vez / error de la API. */
			cargando: false,
			cargado: false,
			error: '',
		}
	},
	computed: {
		/**
		 * ¿El comercio tiene la extensión y el usuario el permiso de ver ventas?
		 *
		 * @returns {Boolean}
		 */
		tiene_acceso() {
			return !!this.hasExtencion('remitos_entregas') && !!this.can('sale.index')
		},
		/**
		 * @returns {Boolean} Si el usuario puede emitir remitos de muestra.
		 */
		puede_emitir_muestras() {
			return !!this.can('remitos.muestras')
		},
		/**
		 * Items del horizontal-nav: `route_value` coincide con VISTAS_VALIDAS para que la pestaña
		 * activa quede sincronizada con la URL sin traducir nombres.
		 *
		 * @returns {Array}
		 */
		nav_items() {
			return [
				{ name: 'Remitos emitidos', route_value: 'emitidos', testid: 'remitos-vista-emitidos' },
				{ name: 'Pendientes de remitir', route_value: 'pendientes', testid: 'remitos-vista-pendientes' },
				{ name: 'Facturar remitos', route_value: 'facturar', testid: 'remitos-vista-facturar' },
			]
		},
		/**
		 * @returns {Array} Opciones del filtro de tipo.
		 */
		opciones_de_tipo() {
			return [
				{ value: '', text: 'Todos' },
				{ value: 'delivery', text: 'Entregas' },
				{ value: 'sample', text: 'Muestras' },
			]
		},
	},
	watch: {
		/* La URL manda: un clic en el menú estando en la otra pestaña tiene que cambiar la vista. */
		'$route.params.view'(view) {
			this.aplicar_vista_de_la_url(view)
		},
	},
	created() {
		this.aplicar_vista_de_la_url(this.$route.params.view)
		if (this.tiene_acceso && this.vista == 'emitidos') {
			this.cargar_pagina(1)
		}
	},
	methods: {
		/**
		 * Deja activa una vista; si es la de emitidos y antes no lo era, vuelve a pedir la lista.
		 *
		 * @param {String} vista 'emitidos' | 'pendientes'.
		 * @returns {void}
		 */
		poner_vista(vista) {
			if (vista == this.vista) {
				return
			}
			this.vista = vista
			if (vista == 'emitidos' && this.tiene_acceso) {
				this.cargar_pagina(1)
			}
		},
		/**
		 * @param {String|undefined} view Segmento de la URL; lo que no sea una vista válida cae en emitidos.
		 * @returns {void}
		 */
		aplicar_vista_de_la_url(view) {
			this.poner_vista(VISTAS_VALIDAS.indexOf(view) != -1 ? view : 'emitidos')
		},
		/**
		 * Cambia de vista y la refleja en la URL sin agregar historial. El catch vacío es por el
		 * NavigationDuplicated de vue-router 3 cuando la URL ya es esa: no es un error del usuario.
		 *
		 * @param {Object} item Item elegido del horizontal-nav.
		 * @returns {void}
		 */
		al_elegir_vista(item) {
			let vista = item && item.route_value ? item.route_value : 'emitidos'
			this.poner_vista(vista)
			if (this.$route.params.view != vista) {
				this.$router.replace({ name: 'remitos', params: { view: vista } }).catch(function() {})
			}
		},
		/**
		 * Pide una página de remitos con los filtros actuales (`GET api/delivery-notes`).
		 *
		 * @param {Number} pagina Número de página.
		 * @returns {void}
		 */
		cargar_pagina(pagina) {
			let self = this
			let params = { page: pagina }
			;['from', 'until', 'type'].forEach(function(clave) {
				if (self.filtros[clave]) {
					params[clave] = self.filtros[clave]
				}
			})
			this.cargando = true
			this.error = ''
			this.$store.commit('auth/setMessage', 'Cargando los remitos')
			this.$store.commit('auth/setLoading', true)
			this.$api.get('delivery-notes', {
				params: params,
				skip_global_error_event: true,
				skip_global_validation_toast: true,
			})
			.then(function(res) {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.cargado = true
				self.leer_pagina(res.data, pagina)
			})
			.catch(function(err) {
				console.log(err)
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.cargando = false
				self.cargado = true
				self.error = mensaje_de_error(err)
			})
		},
		/**
		 * Lee la lista de la API: un paginador de Laravel (`models.data`) o una lista plana.
		 *
		 * @param {Object} datos Respuesta de `GET api/delivery-notes`.
		 * @param {Number} pagina Página pedida.
		 * @returns {void}
		 */
		leer_pagina(datos, pagina) {
			let modelos = datos && datos.models ? datos.models : []
			if (Array.isArray(modelos)) {
				this.remitos = modelos
				this.paginacion = { page: 1, per_page: modelos.length || 20, total: modelos.length }
				return
			}
			this.remitos = Array.isArray(modelos.data) ? modelos.data : []
			this.paginacion = {
				page: modelos.current_page || pagina,
				per_page: modelos.per_page || 20,
				total: modelos.total || this.remitos.length,
			}
		},
		/**
		 * Vuelve a pedir lo que se está viendo (después de emitir o anular algo).
		 *
		 * @returns {void}
		 */
		recargar() {
			if (this.vista == 'emitidos') {
				this.cargar_pagina(this.paginacion.page)
			} else if (this.$refs.pendientes) {
				this.$refs.pendientes.cargar()
			}
		},
		/**
		 * Abre el modal del remito de muestra.
		 *
		 * @returns {void}
		 */
		abrir_muestra() {
			let self = this
			/* En el próximo tick, igual que `abrir_remitos_de_venta`: deja que el modal termine de montarse. */
			this.$nextTick(function() {
				self.$bvModal.show('remito-muestra')
			})
		},
		/**
		 * Abre el modal de remitos de una venta pendiente.
		 *
		 * @param {Object} venta Venta de "Pendientes de remitir".
		 * @returns {void}
		 */
		abrir_remitos_de_venta(venta) {
			let self = this
			this.venta_elegida = { id: venta.sale_id, num: venta.num }
			this.$nextTick(function() {
				self.$bvModal.show('remitos-venta')
			})
		},
	},
}
</script>
<style lang="sass">
.remitos
	&__encabezado
		display: flex
		flex-wrap: wrap
		align-items: center
		justify-content: space-between
		gap: 8px
		margin-bottom: 12px

	&__titulo
		margin: 0
		color: var(--color-text-primary)

	&__nav
		margin-bottom: 14px

	&__filtros
		display: flex
		flex-wrap: wrap
		gap: 0 16px

	&__filtro
		flex: 1 1 160px
		max-width: 240px
		min-width: 0
</style>
