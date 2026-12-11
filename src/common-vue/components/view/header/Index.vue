<template>
	<!--
		View-header en 3 zonas con CSS Grid (NO el grid de 12 columnas de Bootstrap, que era lo que
		wrappeaba feo en pantallas chicas).
		Izquierda (acciones): grupo primario (ojo + crear) + grupo de estado (grupo-estado), separados por margen.
		Centro: buscador general, centrado y con ancho acotado en desktop.
		Derecha (módulo): botones propios del módulo (slot horizontal_nav_center) + display-nav de fechas.

		Regla crítica: la zona derecha NUNCA se oculta con CSS en ningún breakpoint. Los botones de
		módulo (Inventario/Depósitos) se auto-ocultan en teléfono por su clase toolbar-btn--desde-md
		(misión 35: reemplaza al par d-none d-md-block, que con su display:block !important pisaba el
		inline-flex con el que se centra el ícono — ver la nota en src/sass/_toolbar_botones.sass);
		el display-nav de fechas de Ventas (change_from_dates_option) se ve SIEMPRE, en todos los tamaños.

		En escritorio, si la píldora del buscador (300px) más sus filtros no entran en la columna central, el
		centro pasa a fila propia (--fila-propia), con la misma disposición que en tablet.
	-->
	<div
	class="view-header-toolbar view-header p-t-15"
	:class="{ 'view-header--fila-propia': buscador_en_fila_propia }">

		<!-- ZONA IZQUIERDA — acciones: dos grupos semánticos separados por margen -->
		<div class="view-header__left">

			<!-- Grupo 1 (siempre visible): props-to-show (ojo) + crear (excel-drop-down o btn-create) -->
			<div class="view-header__group">

				<props-to-show
				v-if="show_btn_props_to_show"
				:preference_scope="table_preference_scope"
				:model_name="model_name"></props-to-show>

				<!--
					Slot para los botones propios del modulo que van del lado de las ACCIONES, pegados
					al de propiedades para mostrar (mision 34). Nace para el boton de Excel de
					Comprobantes, que vivia a la derecha del buscador general.

					Va vacio por defecto, asi que ningun modulo cambia por existir: los que montan sus
					botones en `horizontal_nav_center` --la zona derecha-- siguen exactamente igual.
				-->
				<slot name="acciones_izquierda"></slot>

				<slot name="btn_create">
					<excel-drop-down
					v-if="show_excel_drop_down"
					:check_permissions="check_permissions"
					:can_create="can_create"
					:has_permission_create_dropdown="has_permission_create_dropdown"
					:model_name="model_name">
						<template #excel_drop_down_options>
							<slot name="excel_drop_down_options"></slot>
						</template>
					</excel-drop-down>

					<btn-create
					v-else-if="show_btn_create && can_create"
					:with_margin="false"
					:block="false"
					button_size="sm"
					:model_name="model_name"></btn-create>
				</slot>
			</div>

			<!-- Grupo 2 (estado): seleccionar / filtrados-selección / limpiar filtros / restaurar papelera. -->
			<!-- En teléfono colapsa dentro de un dropdown de overflow (⋯); lógica encapsulada en grupo-estado. -->
			<div class="view-header__group">
				<grupo-estado
				:model_name="model_name"
				:papelera="papelera"
				:ask_selectable="ask_selectable"
				:check_permissions="check_permissions"
				:show_actualizar_option="show_actualizar_option">
					<template #options_drop_down>
						<slot name="options_drop_down"></slot>
					</template>

					<template #options_drop_down_seleccion>
						<slot name="options_drop_down_seleccion"></slot>
					</template>

					<template #options_drop_down_filtro>
						<slot name="options_drop_down_filtro"></slot>
					</template>
				</grupo-estado>
			</div>
		</div>

		<!-- ZONA CENTRO — buscador general (montado por default; se puede apagar con show_buscador_general) -->
		<div
		v-if="show_buscador_general"
		class="view-header__center">
			<buscador-general
			:model_name="model_name"
			:extra_filters="extra_filters"
			:default_extra_props="default_extra_props"
			:filtros_fijos_por_defecto="filtros_fijos_por_defecto">
				<!-- Slot para que cada módulo inyecte filtros propios (ej: categoría/stock del listado) -->
				<template #search_extra>
					<slot name="search_extra"></slot>
				</template>
			</buscador-general>
		</div>

		<!-- ZONA DERECHA — módulo. ⚠️ NUNCA se oculta con CSS (ver comentario del template). -->
		<!-- Los botones de módulo se auto-ocultan en teléfono por su clase toolbar-btn--desde-md. -->
		<!-- El display-nav de fechas es visible en todos los breakpoints; en teléfono baja a fila propia. -->
		<div
		class="view-header__right"
		:class="{ 'view-header__right--fechas': change_from_dates_option }">

			<slot name="horizontal_nav_center"></slot>

			<!--
				Control unico de fecha (mision 3): absorbe el nav de dias, el boton "Por fecha" y el
				selector "Por fecha / Historico" que antes vivian en una fila propia arriba de la
				tabla mas el display-nav de aca. Se muestra cuando el modulo declara alguna de las
				dos cosas: modo (change_from_dates_option) o dias (mostrar_dias_en_header).
			-->
			<control-fecha
			v-if="change_from_dates_option || mostrar_dias_en_header"
			:model_name="model_name"
			:model_name_for_get_models="model_name_for_get_models"
			:change_from_dates_option="change_from_dates_option"
			:mostrar_dias="mostrar_dias_en_header"
			:check_permissions="check_permissions_previus_days"></control-fecha>
		</div>
	</div>
</template>
<script>
import { ancho_en_una_linea, necesita_fila_propia } from './ancho_del_buscador'

/** Desde acá hay una sola fila de tres zonas; por debajo manda el CSS (mismo corte que el @media). */
const CONSULTA_ESCRITORIO = '(min-width: 1200px)'

export default {
	/**
	 * ViewHeader — orquestador del encabezado de las vistas de listado (view-component).
	 * Solo compone las 3 zonas (acciones / buscador / módulo) y reparte props y slots hacia
	 * los sub-componentes (grupo-estado, buscador-general). La lógica de estado (selección,
	 * filtrados, papelera) vive en grupo-estado; la de búsqueda en buscador-general.
	 */
	components: {
		PropsToShow: () => import('@/common-vue/components/view/header/props-to-show/Index'),
		BtnCreate: () => import('@/common-vue/components/BtnCreate'),
		GrupoEstado: () => import('@/common-vue/components/view/header/grupo-estado/Index'),
		BuscadorGeneral: () => import('@/common-vue/components/view/header/buscador-general/Index'),

		// De horizontal-nav original
		ControlFecha: () => import('@/common-vue/components/previus-days/ControlFecha'),
		ExcelDropDown: () => import('@/common-vue/components/horizontal-nav/ExcelDropDown'),
	},
	props: {
		model_name: String,
		papelera: {
			type: Boolean,
			default: false,
		},
		ask_selectable: Boolean,
		show_excel_drop_down: {
			type: Boolean,
			default: false,
		},
		check_permissions: {
			type: Boolean,
			default: false,
		},
		show_btn_create: {
			type: Boolean,
			default: false,
		},
		has_permission_create_dropdown: {
			type: Boolean,
			default: false,
		},
		change_from_dates_option: {
			type: Boolean,
			default: false,
		},
		show_btn_props_to_show: {
			type: Boolean,
			default: true,
		},
		show_actualizar_option: Boolean,
		/**
		 * Si la vista fuerza que se vean (o no) las celdas de dia. Llega desde la vista y NO se
		 * recalcula aca: views/Ventas.vue lo decide con una regla propia (la extension sales.hide,
		 * que deja los dias solo en la ruta VentasAll). Si el encabezado lo dedujera por su cuenta,
		 * esa extension se romperia en silencio para los clientes que la tengan. En null, manda el
		 * from_dates del store.
		 */
		show_previus_days: {
			type: Boolean,
			default: null,
		},
		/** Modelo contra el que se piden los dias, cuando no es el mismo del listado (Caja vieja). */
		model_name_for_get_models: {
			type: String,
			default: null,
		},
		check_permissions_previus_days: {
			type: Boolean,
			default: true,
		},
		/**
		 * Muestra el buscador general en la zona centro. Se puede apagar en un módulo puntual
		 * donde no aplique. Default true.
		 */
		show_buscador_general: {
			type: Boolean,
			default: true,
		},
		/**
		 * Filtros extra propios del módulo que el header le pasa al buscador general
		 * (ej: categoría/stock del listado). Formato: [{ key, operator, value }].
		 */
		extra_filters: {
			type: Array,
			default: function () {
				return []
			},
		},
		/**
		 * Keys extra que se suman a 'name' en el default del buscador general (ver buscador-general).
		 */
		default_extra_props: {
			type: Array,
			default: function () {
				return []
			},
		},
		/**
		 * Filtros fijos por defecto que el módulo quiere sembrar la primera vez que un usuario usa
		 * el buscador general (ver buscador-general/Index.vue, filtros_fijos_por_defecto).
		 */
		filtros_fijos_por_defecto: {
			type: Array,
			default: function () {
				return []
			},
		},
		/**
		 * Ámbito de vista de la tabla (ej. 'por_entregar'), para que el botón de columnas guarde
		 * una preferencia propia de esa pantalla. Ver la prop homónima en view/Index.vue.
		 */
		table_preference_scope: {
			type: String,
			default: null,
		},
	},
	data() {
		return {
			// True si el buscador general no entra en la columna central y baja a su propia fila.
			buscador_en_fila_propia: false,
		}
	},
	mounted() {
		this.observar_el_ancho()
	},
	beforeDestroy() {
		this.dejar_de_observar_el_ancho()
	},
	methods: {
		/**
		 * Engancha todo lo que puede cambiar la cuenta: el tamaño del encabezado y de la ventana, y los
		 * cambios del contenido (componentes de carga diferida, filtros que se agregan o quitan, opciones de los
		 * selects que llegan después, botones que se muestran u ocultan).
		 *
		 * @returns {void}
		 */
		observar_el_ancho() {
			// Los observadores no van en data(): Vue no tiene por qué hacerlos reactivos.
			this.cuadro_pendiente = null
			if (typeof window.ResizeObserver === 'function') {
				this.observador_de_tamanos = new window.ResizeObserver(this.programar_medicion)
				this.observador_de_tamanos.observe(this.$el)
			}
			if (typeof window.MutationObserver === 'function') {
				this.observador_de_cambios = new window.MutationObserver(this.programar_medicion)
				this.observador_de_cambios.observe(this.$el, {
					childList: true,
					subtree: true,
					characterData: true,
					attributes: true,
					attributeFilter: ['class', 'style', 'hidden'],
				})
			}
			window.addEventListener('resize', this.programar_medicion)
			this.programar_medicion()
		},

		/**
		 * Junta varios avisos seguidos en una sola medición, en el próximo cuadro.
		 *
		 * @returns {void}
		 */
		programar_medicion() {
			if (this.cuadro_pendiente !== null) {
				return
			}
			let self = this
			this.cuadro_pendiente = window.requestAnimationFrame(function () {
				self.cuadro_pendiente = null
				self.medir_el_buscador()
			})
		},

		/**
		 * Mide las tres zonas y decide si el buscador va en fila propia. Con el encabezado oculto no
		 * cambia nada (ver necesita_fila_propia).
		 *
		 * @returns {void}
		 */
		medir_el_buscador() {
			if (!this.show_buscador_general || !window.matchMedia(CONSULTA_ESCRITORIO).matches) {
				this.buscador_en_fila_propia = false
				return
			}
			let raiz = this.$el
			/** Estilo calculado, como lo pide ancho_en_una_linea. */
			let estilo_de = function (elemento) {
				return window.getComputedStyle(elemento)
			}
			let estilo = estilo_de(raiz)
			let necesita = necesita_fila_propia({
				ancho_total: raiz.clientWidth - (parseFloat(estilo.paddingLeft) || 0) - (parseFloat(estilo.paddingRight) || 0),
				ancho_izquierda: ancho_en_una_linea(raiz.querySelector('.view-header__left'), estilo_de),
				ancho_derecha: ancho_en_una_linea(raiz.querySelector('.view-header__right'), estilo_de),
				separacion_columnas: parseFloat(estilo.columnGap) || 0,
				anchos_filtros: [
					ancho_en_una_linea(raiz.querySelector('.view-header__center .filtros-fijos'), estilo_de),
					// El contenedor del slot search_extra no envuelve, pero se achica: se suman sus hijos.
					ancho_en_una_linea(raiz.querySelector('.view-header__center .buscador-general__extra'), estilo_de, true),
				],
				// El gap de .buscador-general__row.
				separacion_filtros: 10,
			})
			if (necesita !== null) {
				this.buscador_en_fila_propia = necesita
			}
		},

		/**
		 * Suelta los observadores, el listener de la ventana y la medición pendiente.
		 *
		 * @returns {void}
		 */
		dejar_de_observar_el_ancho() {
			if (this.observador_de_tamanos) {
				this.observador_de_tamanos.disconnect()
			}
			if (this.observador_de_cambios) {
				this.observador_de_cambios.disconnect()
			}
			window.removeEventListener('resize', this.programar_medicion)
			if (this.cuadro_pendiente !== null) {
				window.cancelAnimationFrame(this.cuadro_pendiente)
				this.cuadro_pendiente = null
			}
		},
	},
	watch: {
		/**
		 * Si el módulo prende o apaga el buscador, se vuelve a medir.
		 *
		 * @returns {void}
		 */
		show_buscador_general() {
			this.programar_medicion()
		},
	},
	computed: {
		/**
		 * Condicion para mostrar las celdas de dia. Es la misma que hoy vive repartida entre
		 * view/List.vue y las vistas, sin inventar una nueva: manda la prop si la vista la declara,
		 * y si no el from_dates del store; y en los dos casos, una busqueda activa las apaga.
		 *
		 * @returns {boolean}
		 */
		mostrar_dias_en_header() {
			var por_fecha = this.show_previus_days !== null
				? this.show_previus_days
				: this.$store.state[this.model_name].from_dates

			return !!por_fecha && !this.$store.state[this.model_name].is_filtered
		},
		/**
		 * Indica si el usuario puede crear registros del modelo (según permisos, si se chequean).
		 *
		 * @returns {boolean}
		 */
		can_create() {
			if (this.check_permissions) {
				return this.can(this.model_name+'.store')
			}
			return true
		},
	},
}
</script>

<style lang="sass">

/* Layout de 3 zonas con CSS Grid. Máx. 2 filas (+ fila fechas en teléfono) */
.view-header
	display: grid
	align-items: center
	column-gap: 12px
	row-gap: 10px
	/* Desktop (≥1200px): una sola fila — izquierda | buscador centrado | derecha */
	grid-template-columns: 1fr auto 1fr
	grid-template-areas: "left center right"

.view-header__left
	grid-area: left
	display: flex
	align-items: center
	flex-wrap: wrap
	justify-self: start
	/* Separación entre el grupo primario y el grupo de estado: solo margen, sin línea divisoria */
	gap: 10px

/* Grupo semántico de botones (primario o de estado) */
.view-header__group
	display: flex
	align-items: center
	flex-wrap: wrap

/* Zona centro: buscador centrado (1fr auto 1fr) y de ancho acotado */
.view-header__center
	grid-area: center
	justify-self: center
	width: 100%
	max-width: 520px

/* Zona derecha (módulo). NUNCA se oculta con CSS. Vacía colapsa sin hueco */
.view-header__right
	grid-area: right
	display: flex
	align-items: center
	flex-wrap: wrap
	justify-content: flex-end
	justify-self: end

// Desktop cuando el buscador con sus filtros no entra en el centro (ver ancho_del_buscador.js): misma
// disposición que en el ancho intermedio. Acotado a ≥1200px para no pisar las reglas de teléfono.
@media (min-width: 1200px)
	.view-header.view-header--fila-propia
		grid-template-columns: 1fr auto
		grid-template-areas: "left right" "center center"

		.view-header__center
			justify-self: stretch
			max-width: none

/* Intermedio (≤1199px): buscador a fila propia; arriba acciones | módulo */
@media (max-width: 1199px)
	.view-header
		grid-template-columns: 1fr auto
		grid-template-areas: "left right" "center center"

	.view-header__center
		justify-self: stretch
		max-width: none

/* Teléfono (<768px): columna única. Zona derecha NO se oculta */
@media (max-width: 767px)
	.view-header
		grid-template-columns: 1fr
		grid-template-areas: "left" "center" "right"
		/* Sin row-gap: separación con margin para no reservar espacio en zonas vacías */
		row-gap: 0

	.view-header__left
		justify-self: stretch
		justify-content: flex-start

	.view-header__center
		margin-top: 10px

	/* Zona derecha centrada; NO se oculta. Sin display-nav colapsa sin hueco */
	.view-header__right
		justify-self: stretch
		justify-content: center
		// La separacion con el buscador general la pone la zona derecha, y va en el selector SIN
		// modificador (mision 32). El buscador quedaba pegado a lo que sigue en telefono porque el
		// unico margen que existia era el de --fechas, y esa clase cuelga de
		// change_from_dates_option, que en Ventas es false -- justamente el modulo donde se reporto
		// el defecto.
		//
		// 🔴 Va aca y no como margin-bottom del buscador: los margenes de items de grid NO colapsan,
		// asi que un margen de este lado mas el de --fechas de abajo daban 20px en los modulos que si
		// tienen selector de modo (Compras, notas de credito, Mercado Libre, Tienda Nube, depositos).
		// Declarado en el selector base, el modificador redeclara el mismo valor y no se suma.
		margin-top: 10px

	/* Con display-nav de fechas (Ventas): separación de su fila propia */
	.view-header__right--fechas
		margin-top: 10px
		// min-width: 0 SOLO en la zona de fechas (misión mercado-libre-pruebas, 27/10/2026). Como
		// item de grilla tenía min-width: auto y la columna `1fr` crecía hasta el ancho natural de la
		// tira de días de ControlFecha (hecha para achicarse y scrollear adentro): 394px en un teléfono
		// de 375, y la página entera scrolleaba de costado (Mercado Libre → Pedidos). No se cambió la
		// columna de toda la grilla a minmax(0, 1fr) a propósito: Caja tiene una fila de chips que no
		// envuelve y, con la columna fija, le quedaba el total cortado del lado izquierdo.
		min-width: 0

// La altura, el radio, el color y el espaciado de los controles de esta barra ya NO se declaran
// aca: viven en src/sass/_toolbar_botones.sass, que es global y los define una sola vez para todos
// los modulos. Lo que habia en este lugar era el bloque que los achicaba a la metrica de btn-sm
// (~31px) mientras el pill del buscador media 40, que era justamente la desalineacion que la
// mision 13 vino a cerrar. No reponerlo: dos lugares declarando la misma altura es como empezo
// este problema.
.view-header-toolbar
	/* Buscador listado en horizontal_nav_center: input alineado con btn-sm */
	::v-deep .buscador-listado
		.cont-search
			align-items: stretch

		.icon
			font-size: 0.875rem
			width: 32px

		.input-search
			height: auto !important
			padding: 0.25rem 0.5rem
			font-size: 0.875rem
			line-height: 1.5

	/* Buscador general zona centro: input alineado con altura de btn-sm */
	::v-deep .buscador-general
		input.form-control
			height: auto !important
			padding: 0.25rem 0.5rem
			font-size: 0.875rem
			line-height: 1.5

</style>
