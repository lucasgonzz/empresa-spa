<template>
	<div>
		<!--
			Paginación fuera de .cont-table: ese contenedor tiene overflow y thead sticky (top: 0).
			Si la barra va dentro, sticky se superpone al header; aquí queda fija arriba de la zona scrolleable.
		-->
		<pagination
		v-if="!loading && !pivot"
		@filtrar="filtrar"
		:papelera="papelera"
		:model_name="model_name"></pagination>
		<!--
			Wrapper que recorta las barras de scroll: el border-radius de .cont-table no recorta
			sus propias scrollbars (spec del navegador que no las considera parte del contenido
			recortable del propio elemento). Un contenedor externo con overflow:hidden es la
			unica forma de recortarlas. NO position:relative/absolute/sticky aca: offsetTop de
			setHeight() se mide contra el offsetParent (ancestro posicionado mas cercano); si
			este wrapper fuera posicionado pasaria a serlo y el alto calculado se rompe.
		-->
		<column-editor
		ref="column_editor"
		:active="column_editing_active"
		:rows="column_editing_rows"
		:drag_state="drag_state"
		:resize_state="resize_state"
		@list_drag_start="on_list_drag_start">
		<div class="cont-table-wrapper">
			<div
			:id="id"
			ref="cont_table"
			class="cont-table"
			:class="{ 'cont-table--loading': loading }"
			@pointerdown="on_table_pointerdown"
			@dragstart="on_table_dragstart">
				<table
				:id="'table-'+model_name"
				class="common-table"
				:class="{ 'common-table--editing': column_editing_active }"
				:data-tour="ancla_tour">
					<thead>
						<tr>
							<th
							v-for="field in fields"
							:key="field.key"
							:data-column-key="field.key"
							:class="header_column_classes(field)"
							:style="column_style(field)"
							@mouseenter="on_header_th_mouseenter(field, $event)">
	
								<div class="cont-th">
									<span
									class="cont-th-label"
									:title="header_plain_label(field)"
									v-html="header_label(field)"></span>

									<!--
										Controles del modo edición: interruptor de salto de línea y manija del ancho. Sólo para
										las columnas con fila editable (la de acciones de la derecha sin contenido no la tiene).
									-->
									<header-edit-controls
									v-if="column_editing_active && column_editing_has_row(field.key)"
									:column_key="field.key"
									:wrap_content="column_editing_wrap_of(field.key)"
									@toggle_wrap="on_toggle_wrap(field.key)"
									@resize_start="on_resize_start($event, field.key)"></header-edit-controls>
	
									<div
									v-if="!column_editing_active && !pivot && usar_filtros && !is_from_has_many"
									class="cont-filter-buttons"
									:class="{ 'force-show': filter_is_used(field.key) }">
										
										<ordenar
										@filtrar="filtrar"
										:model_name="model_name"
										:key="field.key"
										:field="field"></ordenar>	
	
										<!-- Boton de la lupa con el boton de borrar -->
										<btn-filter
										:model_name="model_name"
										@toggleFilter="toggleFilter"
										:field="field"></btn-filter>
									</div>
	
								</div>	
								<div
								v-if="pivot && field.header_action && header_action_visible(field)"
								class="cont-th-action">
									<b-button
									size="sm"
									variant="link"
									class="btn-header-action"
									:data-testid="'header-action-' + model_name + '-' + field.key"
									@click.stop="run_header_action(field)">
										{{ field.header_action.text }}
									</b-button>
								</div>
							</th>
							<!--
								Columna de relleno: la única columna sin ancho y con contenido, así se lleva todo el sobrante de la
								tabla y cada columna configurada mide exactamente el ancho elegido (el resto no se estira).
							-->
							<th
							class="col-filler"
							aria-hidden="true">&nbsp;</th>
						</tr>
					</thead>
					<!-- Filas skeleton: una barra por celda, reutilizando column_style() para que el ancho coincida con la tabla real. -->
					<tbody
					v-if="loading">
						<tr
						v-for="skeleton_row in skeleton_rows_count"
						:key="'skeleton-row-' + skeleton_row"
						class="skeleton-row">
							<td
							v-for="field in fields"
							:key="field.key"
							:style="column_style(field)">
								<!-- Mismo wrapper que usa la fila real (Tr.vue): hereda el padding y alto de celda real. -->
								<div class="cont-tr cont-tr-skeleton">
									<!-- Columna de imagen: recuadro cuadrado animado, no una barrita fina. -->
									<b-skeleton
									v-if="field.is_image"
									class="skeleton-thumb"
									width="56px"
									height="56px"
									animation="wave"></b-skeleton>
									<!-- Columnas de opciones (izq/der): simulan el grupo de botones con 3 cuadraditos. -->
									<div
									v-else-if="is_options_column(field)"
									class="skeleton-options">
										<b-skeleton
										v-for="n in 3"
										:key="n"
										width="24px"
										height="24px"
										animation="wave"></b-skeleton>
									</div>
									<!-- Resto de columnas: barrita simple, como antes. -->
									<b-skeleton
									class="skeleton-text"
									v-else
									animation="wave"></b-skeleton>
								</div>
							</td>
							<td class="col-filler">&nbsp;</td>
						</tr>
					</tbody>
					<tbody
					v-else-if="models.length">
						<template
						v-if="order_list_by">
							<template
							v-for="list in lists">
								<tr
								:key="'list-title-' + list.name"
								class="list-title">
									<td
									:colspan="props.length + 2">
										{{ list.name }} 
										<b-badge
										v-if="list.models.length"
										variant="danger"
										class="m-l-10">
											{{ list.models.length }}
										</b-badge>
									</td>
								</tr>	
								<tr-component
								v-for="model in list.models"
								:key="relation_row_key(model, model.id)"
								@onRowSelected="onRowSelected"
								:pivot_parent_model="pivot_parent_model"
								:model="model"
								:pivot="pivot"
								:select_mode="_select_mode"
								:model_name="model_name"
								:props="props"
								:set_model_on_row_selected="set_model_on_row_selected"
								:disable_cell_fade="disable_cell_fade"
								:column_editing="column_editing_active"
								:with_filler_cell="true">
									<template v-slot:table_left_options>
										<slot name="table_left_options" :model="model"></slot>
									</template>
	
									<template v-slot:table_right_options>
										<slot name="table_right_options" :model="model"></slot>
									</template>
									
									<template
									v-for="prop in properties_with_cell_slots"
									v-slot:[prop.key]>
										<slot :model="model" :name="'table-prop-'+prop.key"></slot>
									</template>
								</tr-component>
							</template>
						</template>
						<template
						v-else>
	
							<template
							v-for="(model, i) in models">
								<tr-component
								:pivot_parent_model="pivot_parent_model"
								:key="relation_row_key(model, i)"
								:model="model"
								:pivot="pivot"
								:select_mode="_select_mode"
								:model_name="model_name"
								:props="props"
								@onRowSelected="onRowSelected"
								:set_model_on_row_selected="set_model_on_row_selected"
								:disable_cell_fade="disable_cell_fade"
								:column_editing="column_editing_active"
								:with_filler_cell="true"
								:cont_table_id="id">
									<template v-slot:table_left_options>
										<slot name="table_left_options" :model="model"></slot>
									</template>
									<template v-slot:table_right_options>
										<slot name="table_right_options" :model="model"></slot>
									</template>
									<template
									v-for="prop in properties_with_cell_slots"
									v-slot:[prop.key]>
										<slot :model="model" :name="'table-prop-'+prop.key"></slot>
									</template>
								</tr-component>
								<!--
									Equivalentes de la búsqueda (sólo Listado de artículos con Autopartes): filas de presentación debajo
									de su original. Son de selección individual (`select_mode="single"`: nunca van a `selected`), no
									tocan el modelo del store y emiten la misma `onRowSelected` que cualquier fila; quien escucha
									`clicked` decide qué hacer con las que traen `equivalente_de`. Sin mapa no se dibuja nada.
								-->
								<tr-component
								v-for="equivalente in equivalentes_de(model)"
								class="fila-anexa"
								:pivot_parent_model="pivot_parent_model"
								:key="'eq-' + model.id + '-' + equivalente.id"
								:model="equivalente"
								:pivot="pivot"
								select_mode="single"
								:model_name="model_name"
								:props="props"
								@onRowSelected="onRowSelected"
								:set_model_on_row_selected="false"
								:disable_cell_fade="disable_cell_fade"
								:column_editing="column_editing_active"
								:with_filler_cell="true"
								:cont_table_id="id">
									<template v-slot:table_left_options>
										<button
										type="button"
										class="marca-equivalente"
										:title="'Equivalente de ' + equivalente.equivalente_de.name"
										@click.stop="onRowSelected(equivalente)">
											Equivalente
											<span class="sr-only">de {{ equivalente.equivalente_de.name }}</span>
										</button>
									</template>
									<template v-slot:table_right_options>
										<slot name="table_right_options" :model="equivalente"></slot>
									</template>
									<template
									v-for="prop in properties_with_cell_slots"
									v-slot:[prop.key]>
										<slot :model="equivalente" :name="'table-prop-'+prop.key"></slot>
									</template>
								</tr-component>
							</template>
	
							<!-- <div 
							v-if="busy">
								Cargando...
							</div>
	
							<div v-infinite-scroll="loadMore" infinite-scroll-disabled="busy" infinite-scroll-distance="10"></div> -->
						</template>
					</tbody>
					<!--
						El estado vacío va como fila de la tabla y no como bloque suelto debajo: con un td de
						colspan completo, el fondo cubre el ancho REAL de la tabla incluso cuando hay scroll
						horizontal, y las esquinas inferiores redondeadas de tbody tr:last-child aplican solas.
						Como <p> hermano de la tabla no heredaba nada de eso: quedaba transparente y, al scrollear
						de costado, cortado.
					-->
					<tbody
					v-else-if="show_empty_text">
						<tr
						class="empty-state-row">
							<td
							:colspan="fields.length + 1">
								<!--
									El td mide el ancho REAL de la tabla (colspan completo), y eso es lo que
									queremos para el FONDO. Pero el contenido centrado sobre ese ancho cae a
									mitad del scroll: en Ventas la tabla mide varias pantallas y el mensaje
									quedaba dibujado fuera de lo visible. Este envoltorio sticky se ancla al
									borde izquierdo del área visible y mide lo que se ve (ancho medido por JS
									en medir_ancho_visible), así que su contenido queda centrado en pantalla y
									sigue ahí al scrollear de costado. El sticky va en el DIV y no en el td:
									si fuera el td, el fondo se movería con él y dejaría un hueco al costado.
								-->
								<div
								class="empty-state-sticky"
								:style="empty_state_sticky_style">
									<empty-state
									:title="empty_state_title"
									:hint="empty_state_hint"></empty-state>
								</div>
							</td>
						</tr>
					</tbody>
					<slot name="btn_add_to_show"></slot>
				</table>
				<!-- <div
				v-if="models.length && show_buttons_scroll"
				class="scroll-buttons">
					<div 
					@click="scrollLeft"
					class="scroll-button">
						<i class="icon-left"></i>
					</div>
					<div 
					@click="scrollRight"
					class="scroll-button">
						<i class="icon-right"></i>
					</div>
				</div> -->
			</div>

		</div>
		</column-editor>
		<!--
			Modal de filtros por columna (un solo modal por tabla).

			🔴 Este @filtrar va a on_filtrar_desde_columna y NO a filtrar() a secas, que es lo que
			usan el <pagination> y el <ordenar> de mas arriba. Es el unico punto del componente por
			donde el USUARIO confirma un criterio de columna, y por eso es el unico que puede apagar
			la busqueda del buscador general (exclusion mutua, Lucas 28/8/2026). Si el apagado
			viviera adentro de filtrar(), paginar u ordenar borrarian la busqueda general.
		-->
		<filter-modal
		v-if="!pivot && usar_filtros"
		:field="filter_modal_field"
		:model_name="model_name"
		:modal_id="filter_modal_id"
		@filtrar="on_filtrar_desde_columna"
		@agregar_filtro="on_agregar_filtro"
		@closed="close_filter_modal"></filter-modal>
	</div>
</template>
<script>
import { left_options_width } from '@/common-vue/helpers/table_left_options'
import ColumnEditor from '@/common-vue/components/display/column-editor/Index'
import HeaderEditControls from '@/common-vue/components/display/column-editor/HeaderEditControls'
import column_editing_table from '@/common-vue/mixins/column_editing_table'
import {
	ensure_right_options_row,
	flatten_rows_for_save,
	is_options_column_key,
	props_to_show_restore_commit,
	rows_changed,
	snapshot_props_to_show,
	table_key,
} from '@/common-vue/helpers/column_editing'
import {
	amend_session_rows,
	close_session,
	get_session,
	register_editable_table,
	set_session_preview_props,
	set_session_rows,
	unregister_editable_table,
} from '@/common-vue/helpers/column_editing_session'
import {
	apply_column_preference_rows_to_module_store,
	bootstrap_module_column_preferences_if_needed,
	module_supports_props_to_show,
} from '@/common-vue/helpers/column_preferences_helper'
import { bind_row_hover_expand, collapse_all, unbind_row_hover_expand } from '@/common-vue/helpers/row_hover_expand'
import infiniteScroll from 'vue-infinite-scroll'
import filters from '@/common-vue/mixins/filters'
import { ANCLA_TABLA, ancla_de } from '@/common-vue/tours/anclas-por-modelo'

export default {
	mixins: [filters, column_editing_table],
	directives: {infiniteScroll},
	components: {
		ColumnEditor,
		HeaderEditControls,
		TrComponent: () => import('@/common-vue/components/display/table/Tr'),
		FilterModal: () => import('@/common-vue/components/display/table/filter/FilterModal'),
		Ordenar: () => import('@/common-vue/components/display/table/Ordenar'),
		BtnFilter: () => import('@/common-vue/components/display/table/BtnFilter'),
		Pagination: () => import('@/common-vue/components/display/table/pagination/Index'),
		EmptyState: () => import('@/common-vue/components/display/EmptyState'),
	},
	props: {
		properties: {
			type: Array,
			default: () => {
				return []
			}
		},
		order_list_by: {
			type: String,
			default: null
		},
		is_from_has_many: {
			type: Boolean,
			default: false,
		},
		order_list_from_pivot: {
			type: Boolean,
			default: false,
		},
		select_mode: {
			type: String,
			default: 'single',
		},
		set_model_on_row_selected: {
			type: Boolean,
			default: true,
		},
		pivot: {
			type: Object,
			default: null
		},
		table_height_para_restar: {
			type: Number,
			default: null
		},
		set_table_height: {
			type: Boolean,
			default: true,
		},
		show_actualizado: {
			type: Boolean,
			default: true,
		},
		models: Array,
		loading: Boolean,
		model_name: String,
		set_model_on_click: Boolean,
		on_click_set_property: String,
		show_empty_text: {
			type: Boolean,
			default: true,
		},
		usar_filtros: {
			type: Boolean,
			default: true,
		},
		add_created_at: {
			type: Boolean,
			default: false,
		},
		papelera: {
			type: Boolean,
			default: false,
		},
		pivot_parent_model: {
			type: Object,
			default: null,
		},
		disable_scroll: {
			type: Boolean,
			default: false,
		},
		disable_cell_fade: {
			type: Boolean,
			default: false,
		},
		/**
		 * Ámbito de la preferencia de columnas (ej. 'por_entregar'). Junto con model_name identifica a la tabla
		 * ante el botón de columnas (modo edición sobre la tabla). null = el listado principal del modelo.
		 */
		preference_scope: {
			type: String,
			default: null,
		},
		/**
		 * Opt-in: sólo las tablas que están debajo del botón de columnas pasan true. Con true, el botón edita las
		 * columnas directamente sobre esta tabla en lugar de abrir la ventana.
		 */
		column_editing_enabled: {
			type: Boolean,
			default: false,
		},
	},
	mounted() {
		let that = this
		that.update_all_header_filter_fit()
		this.observar_ancho_visible()
		// Edición de columnas sobre la tabla: se anota como tabla editable y se engancha el hover que despliega la fila.
		this.sync_column_editing_registration()
		this.bind_hover_expand()
		setTimeout(() => {

			this.scroll_margenes()

		}, 1000)
	},
	created() {
		/* Identidad local de las filas editables, incluidos modelos repetidos con pivotes distintos. */
		this._relation_row_keys = new WeakMap()
		this._next_relation_row_key = 0
		// console.log('se creo tabla')
		this.setHeight()
		// Primer cálculo de filas del skeleton contra el alto real disponible.
		this.update_skeleton_rows_count()
		let that = this
		window.addEventListener('resize', function(event) {
			that.setHeight()
			that.update_all_header_filter_fit()
			// El alto disponible cambió: recalcular cuántas filas de skeleton entran.
			that.update_skeleton_rows_count()
		}, true);

		this.set_fields()
	},
	beforeDestroy() {
		// Evita leaks de listeners de mousemove/mouseleave si el componente se destruye con la tabla enganchada.
		this.unbind_scroll_margenes()
		// Y del observer del ancho visible: una tabla que se destruye no tiene que seguir midiéndose.
		this.dejar_de_observar_ancho_visible()
		// Edición de columnas: la tabla que se destruye sale del registro de tablas editables (si no, el botón de
		// columnas de la pantalla pasaría a "Listo" sin tabla que editar) y suelta el hover que despliega la fila.
		this.unbind_hover_expand()
		if (this.column_editing_registered_key) {
			unregister_editable_table(this.column_editing_registered_key)
			this.column_editing_registered_key = null
		}
	},
	data() {
		return {
			index_to_show: 1,
			busy: false,
			show_buttons_scroll: false,
			intentos: 0,
			fields: [],
			// Columna cuyo filtro se edita en el modal; null si el modal está cerrado.
			filter_modal_field: null,
			/**
			 * Por key de columna: true si el ancho actual del th ya alcanza para los botones de filtro
			 * sin necesidad de ensanchar la celda al hacer hover.
			 */
			header_filter_fits_by_key: {},
			// Elemento .cont-table al que están enganchados actualmente los listeners de scroll_margenes.
			scroll_bound_el: null,
			// Handler de mousemove enganchado a scroll_bound_el (para poder removerlo).
			scroll_move_handler: null,
			// Handler de mouseleave enganchado a scroll_bound_el (para poder removerlo).
			scroll_leave_handler: null,
			// Frena el bucle de auto-scroll por hover (cancela el cuadro pendiente) al desenganchar.
			scroll_stop_handler: null,
			// Cantidad de filas placeholder del skeleton. Arranca en 12 como fallback del primer frame
			// (antes de poder medir el DOM); update_skeleton_rows_count() la recalcula contra el alto real.
			skeleton_rows_count: 12,
			// Alto aproximado (px) de una fila real con botones de opciones: padding del td (5px arriba
			// y abajo) + alto del .cont-tr con los botones (~56px). Debe coincidir con el min-height
			// de .cont-tr-skeleton en el bloque de estilos de más abajo.
			skeleton_row_height_px: 68,
			// Ancho visible (px) de .cont-table, para que el estado vacío se centre respecto de lo que
			// se ve y no del ancho real de la tabla. null mientras no se pudo medir: ahí el envoltorio
			// no lleva width y se comporta como antes de este cambio.
			ancho_visible_cont_table: null,
			// ResizeObserver de .cont-table (se desconecta en beforeDestroy).
			observer_ancho_visible: null,
			// Clave con la que esta tabla está anotada como editable (null si no lo está).
			column_editing_registered_key: null,
			// Manija del hover que despliega la fila (null si no hay mouse).
			hover_expand_handle: null,
			// true mientras un gesto de edición tiene apagado el auto-scroll por hover.
			hover_scroll_paused: false,
		}
	},
	computed: {
	/**
	 * Clave de esta tabla para el botón de columnas: modelo + ámbito.
	 *
	 * @returns {string}
	 */
	column_editing_key() {
		return table_key(this.model_name, this.preference_scope)
	},
	/**
	 * Si esta tabla puede editarse en el lugar: opt-in del padre, no es pivote ni has-many ni papelera y el
	 * módulo guarda preferencias de columnas.
	 *
	 * @returns {boolean}
	 */
	column_editing_eligible() {
		return !!(
			this.column_editing_enabled
			&& !this.pivot
			&& !this.is_from_has_many
			&& !this.papelera
			&& this.model_name
			&& module_supports_props_to_show(this.$store, this.model_name, this.preference_scope)
		)
	},
	/**
	 * Sesión de edición abierta por el botón (filas inicial y de trabajo), o null.
	 *
	 * @returns {Object|null}
	 */
	column_editing_session() {
		if (!this.column_editing_eligible) {
			return null
		}
		return get_session(this.column_editing_key)
	},
	/**
	 * true mientras la tabla está en modo edición.
	 *
	 * @returns {boolean}
	 */
	column_editing_active() {
		return !!this.column_editing_session
	},
	/**
	 * Filas de la preferencia en edición (propias y bloques de relación).
	 *
	 * @returns {Array}
	 */
	column_editing_rows() {
		return this.column_editing_session ? this.column_editing_session.rows : []
	},
		/**
		 * Ancla `data-tour` de la tabla, segun el modelo que se este dibujando.
		 *
		 * Sale del mapa de `@/common-vue/tours/anclas-por-modelo` en vez de un ternario encadenado: esta
		 * misma tabla la usan articulos, ventas, compras, pedidos y presupuestos, y con una rama
		 * por modelo el template dejaba de leerse.
		 *
		 * @returns {String|null}
		 */
		ancla_tour() {
			return ancla_de(ANCLA_TABLA, this.model_name)
		},
		/**
		 * Ancho del envoltorio sticky del estado vacío: el del área visible, para que el mensaje
		 * quede centrado en la pantalla y no a mitad del scroll horizontal de la tabla.
		 *
		 * Devuelve null mientras no se pudo medir: sin width, el div ocupa el ancho del td y se ve
		 * igual que antes de este cambio. En una tabla sin scroll horizontal las dos medidas
		 * coinciden, así que ahí tampoco cambia nada.
		 *
		 * @return {Object|null}
		 */
		empty_state_sticky_style() {
			if (!this.ancho_visible_cont_table) {
				return null
			}

			return {
				width: this.ancho_visible_cont_table + 'px',
			}
		},
		// models_to_show() {
		// 	let to_show = this.models.slice(0, (this.cant_models_to_show * this.index_to_show))
		// 	return to_show
		// },
		_select_mode() {
			if (this.model_name) {
				let is_selecteable = this.$store.state[this.model_name].is_selecteable
				if (typeof is_selecteable != 'undefined' && is_selecteable) {
					return 'multi'
				}
				return 'single'
			}
			return this.select_mode
		},
		id() {
			return Math.random()+'-'+this.model_name
		},
		/**
		 * Id único del modal de filtros de esta tabla.
		 *
		 * @returns {string}
		 */
		filter_modal_id() {
			return 'filter-modal-' + this.model_name
		},
		properties_with_cell_slots() {
			// Los slots laterales ya se declaran arriba: recrearlos como una celda de datos
			// vacía pisa el slot de acciones cuando ésta entra a props_to_show.
			return this.properties.filter(prop => !this.is_options_column(prop))
		},
		props() {
			// console.log('calculando props')
			let props = []

			 if (this.properties.length) {

				props = this.propertiesToShow(this.properties, true)

				// console.log('1:')
				// console.log(props)

				if (this.papelera) {
					props.splice(1, 0, {
						text: 'Eliminado',
						key: 'deleted_at',
						type: 'date',
						is_date: true,
					})
				}

			} else if (
				!this.pivot 
				|| (this.pivot && !this.pivot.props_to_show)
				) {
			 	props = this.propertiesToShow(this.modelPropertiesFromName(this.model_name), true)

				// console.log('propertiesToShow:')
				// console.log(props)
				if (this.add_created_at) {

					props.push({
						key: 'created_at',
						text: 'Creado',
						type: 'date',
						is_date: true,
					})
					props.push({
						key: 'updated_at',
						text: 'Actualizado',
						type: 'date',
						is_date: true,
					})
				}
			}
			if (this.pivot) {
				if (this.pivot.props_to_show) {
					this.pivot.props_to_show.forEach(prop_to_show => {

						// Entrada de columnas dinámicas: se expande en una columna
						// por cada ítem único de la relación indicada, tomando los datos
						// de this.models para construir los headers y las keys de celda
						if (prop_to_show.type == 'relation_columns') {

							// Recolectar todos los ítems únicos de la relación
							// a través de todos los modelos de la tabla
							let unique_related_items = []
							this.models.forEach(model => {
								let related_items = model[prop_to_show.relation]
								if (related_items && related_items.length) {
									related_items.forEach(related_item => {
										// Agregar solo si no fue agregado antes (por id)
										let already_added = unique_related_items.find(item => item.id == related_item.id)
										if (!already_added) {
											unique_related_items.push(related_item)
										}
									})
								}
							})

							// Generar una prop de columna por cada ítem relacionado único
							unique_related_items.forEach(related_item => {
								props.push({
									key: 'relation_col_' + prop_to_show.relation + '_' + related_item.id,
									text: related_item[prop_to_show.header_prop],
									is_relation_column: true,
									relation: prop_to_show.relation,
									pivot_value_prop: prop_to_show.pivot_value_prop,
									related_model_id: related_item.id,
									table_preference_order: prop_to_show.table_preference_order,
								})
							})

						} else if (prop_to_show.if_has_extencion) {

							if (this.hasExtencion(prop_to_show.if_has_extencion)) {

								props.push(prop_to_show)
							}
						} else {

							props.push(prop_to_show)
						}
					})
				}
				if (this.pivot.pivot_props_to_show) {
					this.pivot.pivot_props_to_show.forEach(prop_to_show => {
						props.push({
							...prop_to_show,
							is_pivot_prop: true,
							only_show: true,
						})
					})
				}
				if (this.pivot.properties_to_set) {
					this.pivot.properties_to_set.forEach(prop_to_set => {


						if (prop_to_set.if_has_extencion) {

							if (this.hasExtencion(prop_to_set.if_has_extencion)) {

								props.push({
									...prop_to_set,
									table_width: prop_to_set.table_width ? prop_to_set.table_width : 150,
									is_pivot_prop: true,
								})
							}
						} else {

							props.push({
								...prop_to_set,
								table_width: prop_to_set.table_width ? prop_to_set.table_width : 300,
								is_pivot_prop: true,
							})
						}
						
					})
				}
			} 

			// console.log(props)

			
			// BTM reconstruye modelo y pivots en arrays separados. El orden elegido es
			// global (también para Acciones entre/después de pivots), por eso se aplica
			// después de ensamblarlos. Sin preferencia explícita no hay marcadores.
			if (this.pivot && props.some(prop => typeof prop.table_preference_order !== 'undefined')) {
				props = props.slice().sort((a, b) => {
					let a_order = typeof a.table_preference_order === 'undefined' ? Infinity : a.table_preference_order
					let b_order = typeof b.table_preference_order === 'undefined' ? Infinity : b.table_preference_order
					return a_order - b_order
				})
			}

			// Una preferencia explícita ya trae las acciones en su posición elegida.
			// BTM también puede declararlas: sólo conservar el agregado histórico si faltan.
			if (!props.some(prop => prop.key === 'table_left_options')) {
				props.unshift({
					key: 'table_left_options',
					text: '',
					no_usar_en_filtros: true,
				})
			}

			// La columna de acciones de la derecha ya viene en su posición si el usuario la acomodó; si no, va al final.
			if (!props.some(prop => prop.key === 'table_right_options')) {
				props.push({
					key: 'table_right_options',
					text: '',
					no_usar_en_filtros: true,
				})
			}
			
			return props 
		},
		// fields() {
		// 	let fields = []
		// 	this.props.forEach(prop => {
		// 		fields.push({
		// 			key: prop.key,
		// 			label: this.propText(prop, true, true),
		// 			sortable: prop.sortable,
		// 			type: prop.type_to_update ? prop.type_to_update : prop.type
		// 		})
		// 	})

		// 	return fields 
		// },
		/**
		 * Pendiente de armar filtros + búsqueda inicial en papelera vía POST search.
		 */
		pending_papelera_search_flag() {
			if (!this.papelera || !this.model_name) {
				return false
			}
			return this.$store.state.papelera[this.model_name].pending_default_papelera_search
		},
		lists() {
			if (this.order_list_by) {
				let models_from_order_by = this.$store.state[this.order_list_by].models
				let lists = []
				let list
				models_from_order_by.forEach(model => {
					list = {}
					if (this.idiom == 'es') {
						list.name = model.nombre
					} else {
						list.name = model.name
					}
					list.models = this.models.filter(_model => {
						if (this.order_list_from_pivot) {
							return _model.pivot[this.order_list_by+'_id'] == model.id 
						} else {
							return _model[this.order_list_by+'_id'] == model.id 
						}
					})
					lists.push(list)
				})

				// Sin asignar
				list = {}
				list.name = 'Sin asignar'
				list.models = this.models.filter(_model => {
					if (this.order_list_from_pivot) {
						return _model.pivot[this.order_list_by+'_id'] == null || _model.pivot[this.order_list_by+'_id'] == 0
					} else {
						return _model[this.order_list_by+'_id'] == null || _model[this.order_list_by+'_id'] == 0 
					}
				})
				if (list.models.length) {
					lists.push(list)
				}
				return lists
			} 
		},
		/**
		 * Firma de columnas con filtro activo; al cambiar, el ancho de botones (p. ej. borrar) puede variar.
		 *
		 * @returns {string}
		 */
		table_filters_signature() {
			if (!this.model_name || !this.$store.state[this.model_name]) {
				return ''
			}
			let filters = this.$store.state[this.model_name].filters || []
			let used_keys = []
			let idx = 0
			for (idx = 0; idx < filters.length; idx++) {
				if (this.filter_is_used(filters[idx].key)) {
					used_keys.push(filters[idx].key)
				}
			}
			return used_keys.join(',')
		},
		/**
		 * Título del estado vacío. Cambia según haya o no filtros aplicados: "no hay nada" y
		 * "tu búsqueda no encontró nada" son situaciones distintas y el usuario necesita
		 * distinguirlas para saber si tiene que limpiar filtros o cargar datos.
		 */
		empty_state_title() {
			if (this.table_filters_signature !== '') {
				return 'No se encontraron resultados'
			}
			return 'No hay ' + this.plural(this.model_name)
		},
		/**
		 * Ayuda secundaria: solo cuando hay filtros activos. Sin filtros el título ya lo dice todo
		 * y una línea extra sería ruido.
		 */
		empty_state_hint() {
			if (this.table_filters_signature !== '') {
				return 'Probá con otros filtros o limpiá los que tenés aplicados.'
			}
			return null
		},
	},
	watch: {
	/**
	 * Entra o sale del modo edición de columnas: se pliegan las filas desplegadas por hover, la lista lateral y la
	 * línea de ayuda cambian el alto disponible (se recalcula) y se ofrece la columna de acciones de la derecha si
	 * la tabla la usa.
	 */
	column_editing_active(is_active) {
		if (is_active) {
			collapse_all(this.hover_expand_handle)
			// La vista previa aplica ya las filas de la sesión (orden, visibilidad, anchos), aunque props_to_show esté vacío.
			this.preview_column_editing_session()
		}
		let self = this
		this.$nextTick(function () {
			self.setHeight()
			self.update_all_header_filter_fit()
			self.detect_right_options_for_editing()
		})
	},
	column_editing_key() {
		this.sync_column_editing_registration()
	},
	column_editing_eligible() {
		this.sync_column_editing_registration()
	},
		fields() {
			this.update_all_header_filter_fit()
		},
		table_filters_signature() {
			this.update_all_header_filter_fit()
		},
		loading() {
			this.setHeight()
			if (this.loading) {
				// Vuelve a mostrarse el skeleton: recalcular filas contra el alto real actual.
				this.update_skeleton_rows_count()
			}
			if (!this.loading) {
				this.update_all_header_filter_fit()
				// El elemento .cont-table se recreó (estaba detrás de v-if="!loading"): re-enganchar el auto-scroll de márgenes.
				this.$nextTick(() => {
					this.scroll_margenes()
				})
			}
		},
		model_name() {
			this.set_fields()
		},
		props() {
			this.set_fields(true)
		},
		models() {
			// Las filas se reutilizan (key por índice): lo desplegado por hover ya no corresponde.
			collapse_all(this.hover_expand_handle)
			// Si se está editando y llegaron filas, se vuelve a mirar si la tabla usa acciones a la derecha.
			if (this.column_editing_active) {
				let self = this
				this.$nextTick(function () {
					self.detect_right_options_for_editing()
				})
			}
			this.setHeight()
		},
		/**
		 * getModels en papelera solo marca pending; si la tabla ya estaba montada (p. ej. tras restaurar), disparamos el bootstrap aquí.
		 */
		pending_papelera_search_flag(val) {
			if (val && this.papelera && this.model_name) {
				let that = this
				this.$nextTick(function () {
					if (that.$store.state.papelera[that.model_name].pending_default_papelera_search) {
						that.bootstrap_papelera_default_search_from_props()
					}
				})
			}
		},
	},
	methods: {
		/** Conserva el DOM y los editores de cada fila al insertar otra al inicio. */
		/**
		 * Equivalentes de un artículo para dibujar debajo de su fila: salen de `equivalentes_de_busqueda` del store del
		 * modelo, que sólo existe en el de `article` y sólo con una búsqueda vigente (no en la carga por defecto).
		 * Cualquier otro módulo, otra ruta, tabla con pivote o de detalle, o sin mapa, devuelve [] y la tabla es la de siempre.
		 *
		 * @param {Object} model Fila directa.
		 * @returns {Array} Filas equivalentes del artículo, en el orden de la API.
		 */
		equivalentes_de(model) {
			// Sólo la tabla principal de artículos del Listado (ruta `article`): ni otras pantallas ni las tablas con
			// datos de pivote (pedido, combo, presupuesto…) ni las de detalle (has many) dibujan equivalentes.
			if (!this.$route || this.$route.name !== 'article' || this.model_name !== 'article') {
				return []
			}
			if (this.pivot || this.pivot_parent_model || this.is_from_has_many) {
				return []
			}
			const modulo = this.$store.state[this.model_name]
			if (!modulo || !modulo.equivalentes_de_busqueda || !modulo.is_filtered || modulo.listado_por_defecto) {
				return []
			}
			return modulo.equivalentes_de_busqueda[model.id] || []
		},
		relation_row_key(model, fallback) {
			if (!this.pivot && !this.is_from_has_many) {
				return fallback
			}

			if (!this._relation_row_keys.has(model)) {
				this._relation_row_keys.set(model, 'relation-' + this._next_relation_row_key++)
			}
			return this._relation_row_keys.get(model)
		},
		/**
		 * Determina si una columna corresponde a slots de opciones laterales.
		 *
		 * @param {Object} field - Definición del field del header.
		 * @returns {Boolean} true cuando la columna es table_left_options o table_right_options.
		 */
		is_options_column(field) {
			return !!field && is_options_column_key(field.key)
		},
		/**
		 * Devuelve clases CSS para controlar columnas especiales del header.
		 *
		 * @param {Object} field - Definición del field del header.
		 * @returns {Array} Clases a aplicar en el <th>.
		 */
		header_column_classes(field) {
			/**
			 * Clases de estado para columnas con ancho especial.
			 */
			let classes = []
			if (this.is_options_column(field)) {
				classes.push('th-options-column')
			}
			// Ancho explícito en una columna de datos: ancho exacto y título recortado con "…". Sin ancho se ve como siempre.
			if (!this.is_options_column(field) && Number(field.width) > 0) {
				classes.push('th-fixed-width')
			}
			// En edición las columnas de acciones muestran un título ("Acciones (derecha)") que no existe fuera de ella:
			// se recorta con "…" para que no ensanche la columna (su ancho es el elegido, o el de sus botones si no hay).
			if (this.column_editing_active && this.is_options_column(field)) {
				classes.push('th-fixed-width')
			}
			if (this.header_filter_fits_by_key[field.key]) {
				classes.push('th-filter-fits')
			}
			return classes
		},
		/**
		 * Indica si la acción del encabezado de una columna se muestra con el estado actual de la tabla.
		 * Sin visible_when en la acción se muestra siempre.
		 *
		 * @param {Object} field - Campo del header que declara header_action.
		 * @returns {boolean}
		 */
		header_action_visible(field) {
			let action = field && field.header_action
			if (!action) {
				return false
			}
			if (typeof action.visible_when !== 'function') {
				return true
			}
			return !!action.visible_when(this.models || [], this.pivot_parent_model)
		},
		/**
		 * Ejecuta la acción del encabezado de una columna sobre los renglones de la tabla.
		 * Le pasa los modelos, el modelo padre del pivote y this.$set para que asigne con reactividad.
		 *
		 * @param {Object} field - Campo del header que declara header_action.
		 * @returns {void}
		 */
		run_header_action(field) {
			let action = field && field.header_action
			if (!action || typeof action.run !== 'function') {
				return
			}
			action.run(this.models || [], this.pivot_parent_model, this.$set.bind(this))
		},
		/**
		 * Recalcula en todos los th si los botones de filtro caben sin ensanchar la columna.
		 */
		update_all_header_filter_fit() {
			let that = this
			if (that.pivot || !that.usar_filtros || that.is_from_has_many) {
				return
			}
			that.$nextTick(function () {
				let table = document.getElementById('table-' + that.model_name)
				if (!table) {
					return
				}
				let th_list = table.querySelectorAll('thead tr th')
				let idx = 0
				for (idx = 0; idx < th_list.length; idx++) {
					let field = that.fields[idx]
					if (!field) {
						continue
					}
					that.measure_and_set_header_filter_fit(field, th_list[idx])
				}
			})
		},
		/**
		 * Al entrar con el mouse, mide el th concreto (por si el layout cambió desde el último batch).
		 *
		 * @param {Object} field - Field del header.
		 * @param {Event} event - mouseenter del th.
		 */
		on_header_th_mouseenter(field, event) {
			if (!field || !event || !event.currentTarget) {
				return
			}
			this.measure_and_set_header_filter_fit(field, event.currentTarget)
		},
		/**
		 * Mide si el ancho actual del th deja lugar para los controles de filtro y guarda el resultado.
		 *
		 * @param {Object} field - Field del header.
		 * @param {HTMLElement} th_element - Celda thead.
		 */
		measure_and_set_header_filter_fit(field, th_element) {
			if (
				!field
				|| !th_element
				|| this.pivot
				|| !this.usar_filtros
				|| this.is_from_has_many
				|| this.is_options_column(field)
			) {
				return
			}
			let cont_th = th_element.querySelector('.cont-th')
			let filter_cont = th_element.querySelector('.cont-filter-buttons')
			if (!cont_th || !filter_cont) {
				return
			}
			let label_el = cont_th.querySelector('span')
			let label_width = label_el ? label_el.offsetWidth : 0
			let cont_th_style = window.getComputedStyle(cont_th)
			let padding_horizontal = parseFloat(cont_th_style.paddingLeft) + parseFloat(cont_th_style.paddingRight)
			let buttons_width = this.measure_filter_buttons_width(filter_cont)
			/**
			 * Margen de tolerancia por redondeos de subpíxeles en flex/table layout.
			 */
			let fit_tolerance_px = 2
			let available_width = th_element.clientWidth - label_width - padding_horizontal
			let fits = available_width + fit_tolerance_px >= buttons_width
			this.$set(this.header_filter_fits_by_key, field.key, fits)
			if (fits) {
				th_element.classList.add('th-filter-fits')
			} else {
				th_element.classList.remove('th-filter-fits')
			}
		},
		/**
		 * Ancho natural de .cont-filter-buttons (ordenar + lupa + borrar si aplica).
		 *
		 * @param {HTMLElement} filter_cont - Contenedor de botones del header.
		 * @returns {number}
		 */
		measure_filter_buttons_width(filter_cont) {
			let saved_max_width = filter_cont.style.maxWidth
			let saved_overflow = filter_cont.style.overflow
			let saved_visibility = filter_cont.style.visibility
			let saved_position = filter_cont.style.position
			let saved_opacity = filter_cont.style.opacity
			let saved_pointer_events = filter_cont.style.pointerEvents

			filter_cont.style.maxWidth = 'none'
			filter_cont.style.overflow = 'visible'
			filter_cont.style.visibility = 'hidden'
			filter_cont.style.position = 'absolute'
			filter_cont.style.opacity = '1'
			filter_cont.style.pointerEvents = 'none'

			let width = filter_cont.scrollWidth

			filter_cont.style.maxWidth = saved_max_width
			filter_cont.style.overflow = saved_overflow
			filter_cont.style.visibility = saved_visibility
			filter_cont.style.position = saved_position
			filter_cont.style.opacity = saved_opacity
			filter_cont.style.pointerEvents = saved_pointer_events

			return width
		},
		filtrar(opciones) {
			/**
			 * Ejecuta (o re-ejecuta) el filtrado usando una única fuente de verdad (store).
			 * Esto permite refrescar luego de operaciones masivas (ej: eliminar) sin duplicar requests en componentes.
			 */
			this.close_filter_modal()

			// En papelera, el store es específico y ya tiene una acción dedicada.
			if (this.papelera) {
				return this.$store.dispatch('papelera/' + this.model_name + '/run_papelera_search_from_store')
			}

			// Paginación del listado del día (Ventas, 14/9/2026): si el evento lo emitió la barra de
			// paginación y el store está mostrando el día PAGINADO por la API sin filtro activo
			// (`paginado_por_fecha`, ver src/store/sale/index.js), la página se le pide al endpoint
			// del día (`from-date` con `per_page`/`page`) y no a global-search, que busca en TODAS
			// las fechas y devolvería otra cosa. La barra ya escribió la página en `filter_page`.
			//
			// 🔴 Se mira `origen` y no `resetear_pagina`: ordenar (<ordenar>) y cambiar el "por
			// página" emiten los dos `filtrar` sin `resetear_pagina`, y solo el segundo es
			// paginación. Con un filtro activo, o en un store que no declara el modo (para los demás
			// la clave es undefined), sigue todo por el camino de siempre, incluida la paginación
			// del modo filtrado.
			if (opciones && opciones.origen == 'paginacion') {
				let store_del_modelo = this.$store.state[this.model_name]
				if (store_del_modelo && store_del_modelo.paginado_por_fecha && !store_del_modelo.is_filtered) {
					return this.$store.dispatch(this.model_name + '/cambiar_pagina_por_fecha')
				}
			}

			// Un solo camino para todos los filtrados del listado: global-search compone el criterio de
			// texto del buscador general (payload persistido en el store) con los filtros de columna
			// (state.filters, que runGlobalSearch adjunta en cada request). Antes había una bifurcación
			// según si existía global_search_payload, y como el listado por defecto lo deja seteado
			// siempre, la rama de runFilter quedaba inalcanzable y los filtros de columna no se
			// aplicaban nunca (bug del 30/7/2026).
			//
			// Paginación real (resetear_pagina: false) NO vuelve a la página 1: la paginación ya escribió
			// la página clickeada en el store antes de emitir este evento, y ese es justamente el valor
			// que state.filter_page tiene en este momento. Ordenar y filtrar (y cualquier emisor que no
			// mande opciones) sí resetean, porque cambian el conjunto de resultados.
			let resetear_pagina = !(opciones && opciones.resetear_pagina === false)
			let payload = resetear_pagina ? { page: 1 } : {}
			return this.$store.dispatch(this.model_name + '/runGlobalSearch', payload)
		},
		/**
		 * Apaga la busqueda del buscador general que estuviera puesta, porque el usuario acaba de
		 * elegir el otro criterio: los filtros de columna.
		 *
		 * Es la mitad "columnas" de la exclusion mutua que pidio Lucas el 28/8/2026 ("o busca por
		 * el buscador general o busca por las columnas... no se deben de poder combinar"). La otra
		 * mitad la hace el buscador general al buscar.
		 *
		 * 🔴 En papelera la regla NO aplica y se sale antes de tocar nada: el store de papelera es
		 * otro (src/store/papelera/*.js, escritos a mano y NO por el factory de __base_store.js),
		 * no tiene ni global_search_payload ni estas actions, asi que el dispatch reventaria con
		 * "unknown action type". La papelera se filtra por su propio camino
		 * (run_papelera_search_from_store) y no tiene buscador general con el que competir.
		 *
		 * @return {void}
		 */
		apagar_busqueda_general_por_filtro_de_columna() {
			if (this.papelera) {
				return
			}
			this.$store.dispatch(this.model_name + '/aplicar_filtros_de_columna_exclusivos')
		},
		/**
		 * Handler del boton "Filtrar" del modal de columna: apaga la busqueda general y despues
		 * filtra.
		 *
		 * 🔴 Vive separado de filtrar() a proposito. filtrar() lo emiten tambien <pagination> y
		 * <ordenar>: si el apagado estuviera adentro, pasar a la pagina 2 o cambiar el orden de una
		 * columna borraria la busqueda del buscador general, que es un efecto que nadie pidio y que
		 * el usuario leeria como un bug.
		 *
		 * @return {Promise}
		 */
		on_filtrar_desde_columna() {
			this.apagar_busqueda_general_por_filtro_de_columna()
			return this.filtrar()
		},
		/**
		 * Abre el modal de filtro para la columna indicada por la lupa.
		 *
		 * @param {string} field_key
		 */
		toggleFilter(field_key) {
			let field = this.fields.find(_field => _field.key == field_key)
			if (!field) {
				return
			}
			this.filter_modal_field = field
			this.$bvModal.show(this.filter_modal_id)
		},
		/**
		 * Cierra el modal sin ejecutar búsqueda; el filtro queda guardado en store.
		 *
		 * 🔴 NO apaga el buscador general, y eso es a proposito: la exclusion mutua se aplica cuando
		 * la busqueda se EJECUTA, no cuando se guarda un criterio. Este boton guarda y cierra sin
		 * buscar, asi que apagarlo aca dejaba la pantalla mintiendo: el input y los chips se vaciaban
		 * mientras la tabla seguia mostrando las filas de la busqueda de texto. Y si el usuario
		 * despues paginaba, la pagina 1 era el resultado de "coca" y la 2 salia de un payload vacio:
		 * dos paginas de consultas distintas.
		 *
		 * Que los dos criterios convivan hasta la proxima ejecucion NO reabre el agujero de la
		 * masiva: `runGlobalSearch` apaga `set_filtered_without_filter_form` tambien cuando el
		 * payload trae criterio de texto (ver su `.then()` en src/store/__base_store.js).
		 */
		on_agregar_filtro() {
			this.close_filter_modal()
		},
		/**
		 * Limpia la columna activa del modal (al cerrar o tras filtrar).
		 */
		close_filter_modal() {
			if (this.filter_modal_id) {
				this.$bvModal.hide(this.filter_modal_id)
			}
			this.filter_modal_field = null
		},
		/**
		 * Indica si la columna tiene algún filtro activo en el store.
		 *
		 * @param {string} field_key
		 * @returns {boolean}
		 */
		filter_is_used(field_key) {
			let filters = (this.$store.state[this.model_name] && this.$store.state[this.model_name].filters) ? this.$store.state[this.model_name].filters : []
			let has_active = false

			filters.forEach(filter => {
				if (!has_active && filter.key === field_key && this.filter_has_active_values(filter)) {
					has_active = true
				}
			})

			return has_active
		},
		/**
		 * Copia criterios activos de filtros existentes sobre la plantilla nueva de columna.
		 *
		 * @param {Object} template_filter Plantilla vacía generada desde props.
		 * @param {Array}  existing_filters  Filtros previos con la misma key.
		 * @returns {Object}
		 */
		apply_active_filter_values_to_template(template_filter, existing_filters) {
			let merged_filter = Object.assign({}, template_filter)

			existing_filters.forEach(existing_filter => {
				if (!this.filter_has_active_values(existing_filter)) {
					return
				}

				let fields_to_copy = ['que_contenga', 'igual_que', 'menor_que', 'mayor_que', 'checkbox', 'en_blanco', 'no_en_blanco', 'ordenar_de']
				fields_to_copy.forEach(field_key => {
					if (typeof existing_filter[field_key] !== 'undefined') {
						merged_filter[field_key] = existing_filter[field_key]
					}
				})

				/* Compatibilidad con filtros del modal horizontal (value / number_type). */
				if (typeof existing_filter.value !== 'undefined' && existing_filter.value !== '' && existing_filter.value !== null) {
					if (existing_filter.type === 'text' || existing_filter.type === 'textarea') {
						merged_filter.que_contenga = existing_filter.value
					} else if (existing_filter.type === 'select' || existing_filter.type === 'search') {
						if (existing_filter.value !== 0) {
							merged_filter.igual_que = existing_filter.value
						}
					} else if (existing_filter.type === 'number') {
						if (existing_filter.number_type === 'min') {
							merged_filter.menor_que = existing_filter.value
						} else if (existing_filter.number_type === 'equal') {
							merged_filter.igual_que = existing_filter.value
						} else if (existing_filter.number_type === 'max') {
							merged_filter.mayor_que = existing_filter.value
						}
					} else if (existing_filter.type === 'boolean' && existing_filter.value !== -1) {
						merged_filter.checkbox = existing_filter.value
					}
				}
			})

			return merged_filter
		},
		/**
		 * Reconstruye la plantilla de filtros conservando criterios activos del store.
		 *
		 * @param {Array} new_filters      Plantilla según columnas visibles.
		 * @param {Array} existing_filters Filtros actuales del módulo.
		 * @returns {Array}
		 */
		merge_table_filters_preserving_active_values(new_filters, existing_filters) {
			let merged_filters = []

			new_filters.forEach(new_filter => {
				let same_key_filters = []
				existing_filters.forEach(existing_filter => {
					if (existing_filter.key === new_filter.key) {
						same_key_filters.push(existing_filter)
					}
				})

				if (!same_key_filters.length) {
					merged_filters.push(new_filter)
					return
				}

				merged_filters.push(this.apply_active_filter_values_to_template(new_filter, same_key_filters))
			})

			return merged_filters
		},
		set_fields(cambiaron_las_props = false) {

			// console.log('set_fields:')

			this.fields = []
			/**
			 * Registro de keys ya agregadas al header.
			 * Evita columnas duplicadas (ej: created_at) que disparan warnings de Vue
			 * y pueden provocar inconsistencias al actualizar el DOM.
			 */
			let used_field_keys = {}
			this.props.forEach(prop => {
				if (this.showProperty(prop)) {
					if (used_field_keys[prop.key]) {
						return
					}
					used_field_keys[prop.key] = true

					this.fields.push({
						key: prop.key,
						label: this.propText(prop, true, true),
						sortable: prop.sortable,
						type: prop.type_to_update ? prop.type_to_update : prop.type,
						width: this.is_options_column(prop)
							? left_options_width(prop.table_width, prop.table_wrap_content)
							: (prop.table_width ? Number(prop.table_width) : null),
						wrap_content: !!prop.table_wrap_content,
						// Si true, el filtro date no muestra hora (solo día calendario).
						filter_date_only: prop.filter_date_only === true,
						// Calculado desde la prop original (no desde field.type, que puede venir
						// pisado por type_to_update) para saber si el skeleton de esta columna
						// debe mostrar el recuadro cuadrado de imagen en vez de una barrita.
						is_image: this.isImageProp(prop),
						// Acción opcional del encabezado (opt-in): null si la prop no la declara.
						header_action: prop.header_action || null,
						// Opt-in: pide la opción «Ver todas» en el buscador del filtro de esta columna.
						ver_todas_en_filtro: prop.ver_todas_en_filtro === true,
					})
				}
			})
			// console.log('fields:')
			// console.log(this.fields)

			this.set_filters(cambiaron_las_props)

			this.update_all_header_filter_fit()

			// this.restart_filtereds()
		},
		restart_filtereds() {
			this.$store.commit(this.model_name+'/setIsFiltered', false)
			this.$store.commit(this.model_name+'/setFiltered', [])
			this.$store.commit(this.model_name+'/setFilterPage', 1)
			this.$store.commit(this.model_name+'/setTotalFilterPages', 1)
		},
		filtros_ya_iniciados() {
			return this.$store.state[this.model_name].filters && this.$store.state[this.model_name].filters.length
		},
		set_filters(cambiaron_las_props) {

			if (this.pivot) {
				return
			}

			if (this.papelera && this.model_name && this.$store.state.papelera[this.model_name].pending_default_papelera_search) {
				this.bootstrap_papelera_default_search_from_props()
				return
			}

			let new_filters = this.build_table_filters_from_props(this.props)

			let existing_filters = this.$store.state[this.model_name].filters || []
			let new_keys = new_filters.map(filter => filter.key).sort()
			let existing_keys = existing_filters.map(filter => filter.key).sort()

			// Reconstruimos si:
			// - no hay filtros inicializados
			// - cambiaron las props (columns)
			// - cambiaron las keys incluidas
			let should_rebuild =
				!existing_filters.length
				|| cambiaron_las_props
				|| existing_filters.length !== new_filters.length
				|| existing_keys.join('|') !== new_keys.join('|')

			if (!should_rebuild) {
				return
			}

			/* Al cambiar columnas (p. ej. depósitos o listas de precio al iniciar), no perder criterios activos. */
			let merged_filters = this.merge_table_filters_preserving_active_values(new_filters, existing_filters)
			this.sembrar_orden_por_defecto(merged_filters)
			this.$store.commit(this.model_name+'/setFilters', merged_filters)
		},
		/**
		 * Deja marcado en los filtros el orden con el que el listado por defecto ya viene ordenado:
		 * id DESC. Sin esto, el header no muestra ninguna flecha activa aunque la tabla esté
		 * ordenada, porque Ordenar.vue decide qué flecha pinta leyendo SOLO `filter.ordenar_de`,
		 * y runListadoPorDefecto manda el orden como dos campos sueltos del payload de
		 * global-search (`order_by` / `order_direction`) que nunca tocan state.filters. Son dos
		 * mecanismos que nunca se hablaron.
		 *
		 * 🔴 Va acá, en la construcción de los filtros, y NO adentro de runListadoPorDefecto: esa
		 * action la dispara view/Index.vue en su created(), y en Vue el created del padre corre
		 * ANTES que el del hijo, así que en ese momento state.filters todavía está vacío y el
		 * sembrado se perdería. Es el mismo patrón que ya usa
		 * bootstrap_papelera_default_search_from_props() para deleted_at.
		 *
		 * Si el usuario ya eligió un orden a mano, no se toca nada: ese orden manda sobre el
		 * default y no se puede volver a pisar (Ordenar.vue limpia el ordenar_de de los demás
		 * filtros al setear el suyo, y merge_table_filters_preserving_active_values lo conserva
		 * cuando los filtros se reconstruyen).
		 *
		 * Si el modelo no declara una prop `id` no hay ninguna columna que prender, y eso está
		 * bien: no se inventa una.
		 *
		 * @param {Array} filters Filtros ya construidos, se modifican en el lugar.
		 * @return {void}
		 */
		sembrar_orden_por_defecto(filters) {
			if (this.papelera || !filters || !filters.length) {
				return
			}

			let hay_orden_elegido = false
			filters.forEach(filter => {
				if (filter.ordenar_de) {
					hay_orden_elegido = true
				}
			})

			if (hay_orden_elegido) {
				return
			}

			filters.forEach(filter => {
				if (filter.key === 'id') {
					filter.ordenar_de = 'DESC'
				}
			})
		},
		/**
		 * Entrada a papelera: reconstruye filtros desde columnas, orden único deleted_at DESC y POST search+papelera.
		 */
		bootstrap_papelera_default_search_from_props() {
			if (!this.papelera || !this.model_name) {
				return
			}
			if (!this.$store.state.papelera[this.model_name].pending_default_papelera_search) {
				return
			}
			this.$store.commit('papelera/' + this.model_name + '/setPendingDefaultPapeleraSearch', false)
			let new_filters = this.build_table_filters_from_props(this.props)
			let idx = 0
			for (idx = 0; idx < new_filters.length; idx++) {
				new_filters[idx].ordenar_de = null
			}
			let deleted_filter = null
			for (idx = 0; idx < new_filters.length; idx++) {
				if (new_filters[idx].key === 'deleted_at') {
					deleted_filter = new_filters[idx]
					break
				}
			}
			if (deleted_filter) {
				deleted_filter.ordenar_de = 'DESC'
			} else {
				new_filters.push({
					key: 'deleted_at',
					type: 'date',
					label: 'Eliminado',
					text: 'Eliminado',
					checkbox: -1,
					en_blanco: 0,
					no_en_blanco: 0,
					que_contenga: '',
					igual_que: '',
					menor_que: '',
					mayor_que: '',
					ordenar_de: 'DESC',
				})
			}
			this.$store.commit(this.model_name + '/setFilters', new_filters)
			this.$store.dispatch('papelera/' + this.model_name + '/run_papelera_search_from_store')
		},
		/**
		 * Texto del encabezado: el de siempre, salvo en edición donde las acciones muestran su nombre (hoy su título es &nbsp)
		 * y sólo si la columna existe de verdad en la sesión; un th de acciones sin fila no es una columna editable.
		 *
		 * @param {Object} field Field del header.
		 * @returns {string} HTML del título.
		 */
		header_label(field) {
			if (this.column_editing_active && this.is_options_column(field)) {
				// Sin fila en la sesión el th es sólo un destino de arrastre: sin título.
				if (!this.column_editing_has_row(field.key)) {
					return field.label
				}
				return field.key === 'table_left_options' ? 'Acciones' : 'Acciones (derecha)'
			}
			return field.label
		},
		/**
		 * Título del encabezado como texto plano (atributo `title`: se ve entero aunque la columna lo corte con "…").
		 *
		 * @param {Object} field Field del header.
		 * @returns {string}
		 */
		header_plain_label(field) {
			return String(this.header_label(field) || '').replace(/<[^>]*>/g, '').replace(/&nbsp;?/g, ' ').trim()
		},
		/**
		 * Elemento que scrollea (lo usa el mixin de edición de columnas).
		 *
		 * @returns {HTMLElement|null}
		 */
		column_editing_container() {
			return this.$refs.cont_table || null
		},
		/**
		 * Elemento de la lista lateral de propiedades disponibles (destino de "sacar una columna").
		 *
		 * @returns {HTMLElement|null}
		 */
		column_editing_list_element() {
			return this.$refs.column_editor ? this.$refs.column_editor.get_list_element() : null
		},
		/**
		 * Aplica las filas editadas: las guarda en la sesión y las lleva al store del módulo para que la tabla se
		 * vea al instante (vista previa). Va por el store y no por un cálculo propio para que cada pantalla siga
		 * aplicando su propia lógica sobre las columnas (Cheques filtra por solapa).
		 *
		 * @param {Array} rows Filas nuevas.
		 * @returns {void}
		 */
		apply_column_editing_rows(rows) {
			set_session_rows(this.column_editing_key, rows)
			apply_column_preference_rows_to_module_store(this.$store, this.model_name, flatten_rows_for_save(rows), this.preference_scope)
			// Se recuerda qué props_to_show quedó en el store: al salir sin cambios la foto sólo se devuelve si nadie lo reemplazó.
			let preview = snapshot_props_to_show(this.$store.state[this.model_name], this.preference_scope)
			set_session_preview_props(this.column_editing_key, preview ? preview.props : null)
		},
		/**
		 * Lleva al store del módulo las filas de la sesión recién abierta, para que la tabla muestre de inmediato el
		 * orden, la visibilidad y los anchos que se van a editar (si no, con props_to_show vacío la vista previa
		 * recién aplicaba al primer cambio).
		 *
		 * @returns {void}
		 */
		preview_column_editing_session() {
			if (!this.column_editing_active || !this.column_editing_rows || !this.column_editing_rows.length) {
				return
			}
			this.apply_column_editing_rows(this.column_editing_rows)
		},
		/**
		 * Si la tabla se destruye en plena edición y no hay cambios sin guardar, cierra la sesión y devuelve al store del
		 * módulo las columnas que tenía antes de la vista previa, SÓLO si el store todavía tiene lo que puso la vista
		 * previa (si otro escribió en el medio, eso es más nuevo que la foto). Con cambios no toca nada: los guarda el
		 * botón de columnas al destruirse, igual que "Listo".
		 *
		 * @returns {boolean} true si descartó la sesión (no había cambios), false si no había sesión o tenía cambios.
		 */
		discard_unchanged_column_editing_session() {
			let session = get_session(this.column_editing_key)
			if (!session || rows_changed(session.initial_rows, session.rows)) {
				return false
			}
			let restore = props_to_show_restore_commit(
				session.store_snapshot,
				this.preference_scope,
				this.$store.state ? this.$store.state[this.model_name] : undefined,
				session.preview_props
			)
			close_session(this.column_editing_key)
			if (restore) {
				this.$store.commit(this.model_name + '/' + restore.mutation, restore.payload)
			}
			return true
		},
		/**
		 * Vuelve a correr el arranque normal de preferencias del módulo (el mismo de download-resources y del modal):
		 * si el módulo quedó sin columnas y el caché de preferencias y las dependencias ya están listos Y hay una
		 * preferencia guardada, la aplica (pudo llegar mientras se editaba). Sin preferencia guardada no aplica nada. Si el módulo ya tiene columnas no hace nada.
		 *
		 * @returns {void}
		 */
		reapply_saved_column_preferences() {
			let preference_type = this.preference_scope ? 'table_' + this.preference_scope : 'table'
			bootstrap_module_column_preferences_if_needed(this.$store, this.model_name, preference_type, { only_when_saved: true })
		},
		/**
		 * Si la tabla usa la columna de acciones de la derecha (trae botones o texto en las primeras filas), la suma
		 * como columna editable, también a las filas iniciales para que "no tocar nada" no cuente como cambio.
		 *
		 * @returns {void}
		 */
		detect_right_options_for_editing() {
			if (!this.column_editing_active || this.column_editing_has_row('table_right_options')) {
				return
			}
			if (this.column_editing_right_options_has_content()) {
				amend_session_rows(this.column_editing_key, ensure_right_options_row)
			}
		},
		/**
		 * Evita que el navegador arrastre imágenes o enlaces de las celdas mientras se edita.
		 *
		 * @param {DragEvent} event Evento dragstart.
		 * @returns {void}
		 */
		on_table_dragstart(event) {
			if (this.column_editing_active) {
				event.preventDefault()
			}
		},
		/**
		 * Apaga el auto-scroll por hover mientras dura un gesto de edición (el gesto trae el suyo).
		 *
		 * @returns {void}
		 */
		pause_hover_edge_scroll() {
			this.hover_scroll_paused = true
			this.unbind_scroll_margenes()
		},
		/**
		 * Vuelve a enganchar el auto-scroll por hover al terminar el gesto.
		 *
		 * @returns {void}
		 */
		resume_hover_edge_scroll() {
			this.hover_scroll_paused = false
			this.scroll_margenes()
		},
		/**
		 * Anota (o saca) esta tabla en el registro de tablas editables según pueda editarse y su clave actual.
		 *
		 * @returns {void}
		 */
		sync_column_editing_registration() {
			let should_register = this.column_editing_eligible
			if (this.column_editing_registered_key && (!should_register || this.column_editing_registered_key !== this.column_editing_key)) {
				unregister_editable_table(this.column_editing_registered_key)
				this.column_editing_registered_key = null
			}
			if (should_register && !this.column_editing_registered_key) {
				register_editable_table(this.column_editing_key)
				this.column_editing_registered_key = this.column_editing_key
			}
		},
		/**
		 * Engancha el hover que despliega la fila (sólo fuera de edición y sin carga).
		 *
		 * @returns {void}
		 */
		bind_hover_expand() {
			let self = this
			this.unbind_hover_expand()
			this.hover_expand_handle = bind_row_hover_expand(this.$refs.cont_table, {
				is_enabled: function () {
					return !self.column_editing_active && !self.loading && !self.pivot && !self.is_from_has_many
				},
			})
		},
		/**
		 * Desengancha el hover que despliega la fila.
		 *
		 * @returns {void}
		 */
		unbind_hover_expand() {
			unbind_row_hover_expand(this.hover_expand_handle)
			this.hover_expand_handle = null
		},
		onRowSelected(model) {
			this.$emit('onRowSelected', model)
		},
		column_style(field) {
			// Las columnas de acciones laterales no deben forzar ancho mínimo.
			if (this.is_options_column(field) && !field.width) {
				return {
					width: '1%',
					minWidth: 'auto',
					whiteSpace: 'nowrap',
				}
			}
			if (field.width && Number(field.width) > 0) {
				let width = Number(field.width) + 'px'
				// Acciones (izquierda y derecha) sin salto de línea: el ancho elegido es un mínimo, crece hasta que entren los botones.
				if (this.is_options_column(field)) {
					return {
						width: width,
						minWidth: width,
						maxWidth: field.wrap_content ? width : 'none',
					}
				}
				// Ancho exacto: ni el título ni el contenido ensanchan la columna, y el sobrante lo absorbe la columna de relleno.
				return {
					width: width,
					minWidth: width,
					maxWidth: width,
				}
			}
			return {}
		},
		// scrollLeft() {
		// 	if (!this.disable_scroll) {
		// 		let table = document.getElementById(this.id)
		// 		table.scrollLeft -= 300
		// 	}
		// },
		// scrollRight() {
		// 	if (!this.disable_scroll) {
		// 		let table = document.getElementById(this.id)
		// 		table.scrollLeft += 300
		// 	}
		// },
		loadMore($state) {
			if (this.models_to_show.length < this.models.length) {
				this.busy = true;

				setTimeout(() => {
					this.index_to_show++
					this.busy = false;
				}, 300);
			}
		},
		setHeight() {
			// Se aplica también mientras loading es true: así el bloque skeleton ocupa el mismo alto
			// que ocuparía la tabla real y no hay salto de tamaño al terminar de cargar.
			if (this.set_table_height) {
				let table = document.getElementById(this.id)
				if (table) {
					setTimeout(() => {
						// Margen de seguridad para que el redondeo de subpíxeles nunca genere scroll vertical de página.
						let bottom_safety = 12
						let height = window.innerHeight - Number(table.offsetTop) - bottom_safety
						if (this.table_height_para_restar) {
							height -= this.table_height_para_restar
						}
						// Piso de 500px: si el espacio disponible calculado es menor, igual garantizamos
						// un alto minimo razonable para la zona de la tabla.
						if (height < 500) {
							height = 500
						}
						// Antes se aplicaba como 'height' fijo, asi que el contenedor siempre ocupaba
						// TODO el alto disponible aunque tuviera pocas filas (quedaba espacio vacio abajo,
						// con la sombra/bordes redondeados al final de ese espacio vacio en vez de al
						// final de la ultima fila real). Ahora se aplica como TOPE (max-height) + height
						// auto: el contenedor se ajusta al contenido real y solo llega a este tope (y
						// scrollea, gracias al overflow-y:auto que ya tiene .cont-table) cuando las filas
						// no entran en ese espacio.
						table.style.maxHeight = height + 'px'
						table.style.height = 'auto'

						this.setShowButtonsScroll()
					}, 500)
				} else {
					this.volver_a_llamar_set_height()
				}
			}
		},
		volver_a_llamar_set_height() {

			setTimeout(() => {
				if (this.intentos < 5) {
					this.intentos++
					this.setHeight()
				}
			}, 300)
		},
		/**
		 * Calcula cuántas filas de skeleton hacen falta para llenar el alto real disponible de la
		 * tabla, y lo guarda en skeleton_rows_count. Reusa la misma formula de alto que setHeight()
		 * (sin modificar setHeight ni depender de ella) para que ambos cálculos no se desincronicen.
		 */
		update_skeleton_rows_count() {
			// Margen de seguridad, igual al que usa setHeight().
			let bottom_safety = 12
			// Alto disponible calculado desde window.innerHeight, igual que en setHeight().
			let available_height
			let table = document.getElementById(this.id)
			if (table) {
				available_height = window.innerHeight - Number(table.offsetTop) - bottom_safety
				if (this.table_height_para_restar) {
					available_height -= this.table_height_para_restar
				}
				// Mismo piso de 500px que aplica setHeight().
				if (available_height < 500) {
					available_height = 500
				}
			} else {
				// El elemento todavía no está en el DOM (el skeleton se dibuja antes que nada):
				// no podemos abortar, así que estimamos con un porcentaje del alto de la ventana.
				available_height = window.innerHeight * 0.7
			}

			// El thead es sticky y no scrollea: no cuenta como espacio disponible para filas.
			// Se busca dentro de "table" (ya resuelto por getElementById arriba) en vez de armar un
			// selector con this.id, porque ese id puede contener un punto (viene de Math.random()) y
			// un punto en un selector CSS se interpreta como clase, no como parte del id.
			let thead_height = 47
			if (table) {
				let thead_el = table.querySelector('thead')
				if (thead_el && thead_el.offsetHeight) {
					thead_height = thead_el.offsetHeight
				}
			}
			let usable_height = available_height - thead_height

			// Redondear para arriba y sumar 3 filas de sobra: quedarse corto se ve mal (queda un
			// hueco vacío abajo), pasarse es seguro porque .cont-table--loading recorta el sobrante
			// con overflow-y: hidden contra el borde inferior redondeado.
			let rows = Math.ceil(usable_height / this.skeleton_row_height_px) + 3

			// Clamp para que pantallas muy chicas o muy grandes (4K) no generen una cantidad
			// absurda (o insuficiente) de nodos de skeleton.
			if (rows < 8) {
				rows = 8
			}
			if (rows > 60) {
				rows = 60
			}

			this.skeleton_rows_count = rows
		},
		setShowButtonsScroll() {
			let cont_table =  document.getElementById(this.id)
			if (cont_table) {
				let table = cont_table.firstChild
				if (cont_table.offsetWidth < table.offsetWidth) {
					this.show_buttons_scroll = true 
				} else {
					this.show_buttons_scroll = false
				}
			}
		},
		/**
		 * Engancha el auto-scroll horizontal de márgenes sobre .cont-table.
		 * Idempotente: si ya está enganchado al mismo elemento no vuelve a enganchar; si el elemento
		 * se recreó (v-if="!loading" lo destruye/recrea), limpia los listeners viejos antes de re-enganchar.
		 */
		scroll_margenes() {
			if (
				this.is_mobile
				|| !this.owner.scroll_en_tablas
				|| this.disable_scroll
				// Durante un gesto de edición de columnas el controlador trae su propio auto-scroll.
				|| this.hover_scroll_paused
			) {
				// console.log('scroll_en_tablas:')
				// console.log(this.owner.scroll_en_tablas)
				return
			}
		    const contTable = document.getElementById(this.id);
		    if (!contTable) return;

		    // Ya enganchado a este mismo elemento: no duplicar listeners.
		    if (this.scroll_bound_el === contTable) return;
		    // Elemento viejo (tabla recreada por el v-if de loading): limpiar antes de re-enganchar.
		    this.unbind_scroll_margenes();

		    const MARGIN = 70;      // Ancho de la zona de scroll de los márgenes (NO cambia).
		    const MAX_SPEED = 20;   // Velocidad máxima (la actual), al borde de la zona útil.

		    let scrollDirection = null;
		    let scrollSpeed = 0;
		    let isScrolling = false;
		    // Id del cuadro de animación pendiente (null si no hay), para poder cancelarlo al desenganchar.
		    let frame_id = null;

		    const startScroll = () => {
		        if (isScrolling) return; // Evita duplicar la animación

		        isScrolling = true;
		        const scroll = () => {
		            if (!scrollDirection || scrollSpeed <= 0) {
		                isScrolling = false;
		                return; // Detiene si no hay dirección o velocidad
		            }
		            contTable.scrollLeft += scrollDirection === 'right' ? scrollSpeed : -scrollSpeed;
		            frame_id = requestAnimationFrame(scroll);
		        };
		        scroll();
		    };

		    const stopScroll = () => {
		        scrollDirection = null;
		        scrollSpeed = 0;
		    };

		    // Frena el bucle de verdad (dirección, velocidad y cuadro pendiente): si sólo se sacaran los listeners,
		    // un bucle ya iniciado seguiría scrolleando solo al empezar un gesto de edición de columnas.
		    const destroyScroll = () => {
		        stopScroll();
		        if (frame_id !== null) {
		            cancelAnimationFrame(frame_id);
		            frame_id = null;
		        }
		        isScrolling = false;
		    };

		    const handleMouseMove = (e) => {
		        const rect = contTable.getBoundingClientRect();
		        const left = rect.left;
		        const right = rect.right;
		        const x = e.clientX;
		        // Ancho real de la scrollbar vertical (a la derecha). 0 si no hay.
		        const scrollbar_width = contTable.offsetWidth - contTable.clientWidth;

		        // Sobre la barra de scroll vertical: no auto-scroll (para poder usar la barra).
		        if (scrollbar_width > 0 && x > right - scrollbar_width) {
		            stopScroll();
		            return;
		        }

		        if (x < left + MARGIN) {
		            // Margen izquierdo: cuanto más cerca del borde, más rápido.
		            let distance = x - left;                    // 0 en el borde, MARGIN en el límite interno
		            let proximity = (MARGIN - distance) / MARGIN;
		            if (proximity < 0) proximity = 0;
		            if (proximity > 1) proximity = 1;
		            scrollDirection = 'left';
		            scrollSpeed = MAX_SPEED * proximity;
		            startScroll();
		        } else if (x > right - MARGIN) {
		            // Margen derecho (excluyendo la scrollbar): cuanto más cerca del borde usable, más rápido.
		            let distance = right - x;                   // pequeño cerca del borde
		            let usable = MARGIN - scrollbar_width;      // zona útil sin la scrollbar
		            if (usable <= 0) usable = MARGIN;
		            // proximity = 1 justo al lado de la scrollbar (máxima velocidad), 0 en el límite interno.
		            let proximity = (MARGIN - distance) / usable;
		            if (proximity < 0) proximity = 0;
		            if (proximity > 1) proximity = 1;
		            scrollDirection = 'right';
		            scrollSpeed = MAX_SPEED * proximity;
		            startScroll();
		        } else {
		            stopScroll();
		        }
		    };

		    contTable.addEventListener('mousemove', handleMouseMove);
		    contTable.addEventListener('mouseleave', stopScroll);

		    this.scroll_bound_el = contTable;
		    this.scroll_move_handler = handleMouseMove;
		    this.scroll_leave_handler = stopScroll;
		    this.scroll_stop_handler = destroyScroll;
		},
		/**
		 * Empieza a observar el ancho visible de .cont-table.
		 *
		 * Se resolvió midiendo por JS y no solo con CSS porque el envoltorio sticky del estado vacío
		 * necesita un ancho concreto —el del área visible— y no hay forma de expresarlo en CSS acá:
		 * `100%` mide el td (o sea el ancho real de la tabla, que es justo el problema) y `100vw` mide
		 * la ventana entera, que es más ancha que el contenedor porque el menú lateral está a la
		 * izquierda. Este archivo ya mide alturas por JS, así que es coherente con lo que hay.
		 *
		 * Va con ResizeObserver y no con el resize de window porque el ancho también cambia al
		 * abrir/cerrar el menú lateral, y eso no dispara ningún resize de la ventana.
		 *
		 * @return {void}
		 */
		observar_ancho_visible() {
			this.medir_ancho_visible()

			// Sin ResizeObserver (navegador viejo) queda la medición del mounted, que alcanza mientras
			// el ancho no cambie. Ojo que si ESA medición dio 0 —contenedor todavía oculto— no hay
			// nada que la corrija después y el estado vacío se comporta como antes de este cambio.
			if (typeof ResizeObserver == 'undefined') {
				return
			}

			let cont_table = this.$refs.cont_table
			if (!cont_table) {
				return
			}

			// Idempotente: si esto se llamara dos veces, el observer anterior quedaría observando
			// para siempre porque la referencia se pisa.
			this.dejar_de_observar_ancho_visible()

			let that = this
			this.observer_ancho_visible = new ResizeObserver(function() {
				that.medir_ancho_visible()
			})
			this.observer_ancho_visible.observe(cont_table)
		},
		/**
		 * Guarda el ancho visible de .cont-table (clientWidth, o sea sin la barra de scroll vertical).
		 *
		 * @return {void}
		 */
		medir_ancho_visible() {
			let cont_table = this.$refs.cont_table
			if (!cont_table) {
				return
			}

			this.ancho_visible_cont_table = cont_table.clientWidth
		},
		/**
		 * Desconecta el observer del ancho visible.
		 *
		 * @return {void}
		 */
		dejar_de_observar_ancho_visible() {
			if (this.observer_ancho_visible) {
				this.observer_ancho_visible.disconnect()
			}

			this.observer_ancho_visible = null
		},
		/**
		 * Remueve los listeners de scroll_margenes del elemento al que estén enganchados actualmente.
		 */
		unbind_scroll_margenes() {
			if (this.scroll_bound_el) {
				if (this.scroll_move_handler) {
					this.scroll_bound_el.removeEventListener('mousemove', this.scroll_move_handler);
				}
				if (this.scroll_leave_handler) {
					this.scroll_bound_el.removeEventListener('mouseleave', this.scroll_leave_handler);
				}
			}
			// Si el bucle de auto-scroll estaba corriendo, se frena (no queda ningún cuadro vivo).
			if (this.scroll_stop_handler) {
				this.scroll_stop_handler();
			}
			this.scroll_stop_handler = null;
			this.scroll_bound_el = null;
			this.scroll_move_handler = null;
			this.scroll_leave_handler = null;
		},
	}
}
</script>
<style lang="sass">
@import '@/sass/_custom'
// Equivalentes de la búsqueda del Listado (filas anexas debajo de su original, con la marca visible «Equivalente»).
.fila-anexa
	background: rgba(23, 162, 184, 0.08)
	.marca-equivalente
		display: inline-block
		padding: 0 6px
		border: 0
		border-radius: 3px
		font-size: 0.8em
		font-weight: bold
		white-space: nowrap
		color: #0c5460
		background: #d1ecf1
		cursor: pointer
.form-group
	.cont-table

		th, td 
			min-width: 150px

/* Envuelve a .cont-table para recortar sus barras de scroll (spec: el border-radius de un */
/* elemento no recorta sus propias scrollbars, hace falta un contenedor externo con overflow:hidden). */
.cont-table-wrapper
	box-sizing: border-box
	width: 100%
	/* Margen superior movido acá (antes vivía en .cont-table): si quedara adentro del wrapper con */
	/* overflow:hidden, el margin-top deja de colapsar hacia afuera y se ve como espacio vacío */
	/* dentro de la caja, corriendo el box-shadow 15px de más. */
	margin-top: 15px
	/* Esquinas redondeadas del conjunto tabla + scrollbars. */
	border-radius: 12px
	/* Recorta las barras de scroll de .cont-table contra este radio (lo que arregla este prompt). */
	overflow: hidden
	/* Sombra sutil movida acá (antes vivía en .cont-table) para que siga pegada al borde real de la tabla. */
	/* El color va por token (declarado en los dos bloques de _dark_theme.sass): este gris claro es */
	/* invisible sobre fondo oscuro, donde la sombra tiene que ser negra para leerse. */
	box-shadow: var(--shadow-color, rgba(99, 99, 99, 0.2)) 0px 2px 8px 0px
	/* OJO: nunca poner position:relative/absolute/sticky acá. setHeight() calcula */
	/* window.innerHeight - table.offsetTop, y offsetTop se mide contra el offsetParent (el ancestro */
	/* posicionado más cercano). Si este wrapper quedara posicionado, pasaría a ser el offsetParent */
	/* de .cont-table, offsetTop se iría casi a 0 y la tabla se saldría de la pantalla. */

.cont-table
	box-sizing: border-box
	width: 100%
	overflow-x: auto
	overflow-y: auto
	margin-left: 0
	margin-right: 0
	/* El margen ahora lo pone .cont-table-wrapper (ver arriba). */
	margin-top: 0
	position: relative
	/* El redondeo visible ahora lo garantiza .cont-table-wrapper (overflow:hidden recorta acá */
	/* adentro). Se deja igual acá para que el contenido siga recortado si algún uso llegara a */
	/* faltarle el wrapper. */
	border-radius: 12px

	/* Mientras carga (skeleton con cantidad fija de filas) se oculta el scroll vertical: si sobran */
	/* filas respecto al alto visible, quedan recortadas prolijamente por el borde inferior redondeado. */
	&.cont-table--loading
		overflow-y: hidden

	/* Scrollbar de ancho normal para la tabla (el global _scroll_bar.sass la deja en 8px, muy fina). */
	&::-webkit-scrollbar
		width: 15px
		height: 15px

	/* Track transparente: se ve el fondo de la tabla, no una franja de color detrás de la píldora. */
	&::-webkit-scrollbar-track
		background: transparent

	/* Cuadradito donde se cruzan las dos barras (esquina inferior derecha): transparente para que */
	/* no quede un rectángulo azul pegado ahí. */
	&::-webkit-scrollbar-corner
		background: transparent

	/* Píldora redondeada separada del borde: el border transparente + background-clip:padding-box */
	/* "empuja" el color hacia adentro sin agrandar el grosor visual de la barra. */
	&::-webkit-scrollbar-thumb
		background: $blue
		border-radius: 8px
		border: 3px solid transparent
		background-clip: padding-box

	&::before,
	&::after 
		content: ''
		position: absolute
		// top: 0
		// height: calc(100% + 30px)
		width: 70px /* Ancho de los márgenes */
		z-index: 1000
		background: rgba(0,0,0,.3)
	

	&::before 
		left: 50px
		cursor: w-resize
	

	&::after 
		right: 0
		cursor: e-resize
	

	.b-skeleton-table
		// 7/9/2026: el @if/@else se fue. $theme es una variable de COMPILACION fijada en 'light'
		// (_custom.scss), asi que la rama oscura --background: rgba(0,0,0,.8)-- nunca se emitio y
		// solo hacia ruido. Queda lo que ya estaba vivo y resuelto:
		// Token con fallback para que el skeleton de carga no destelle blanco en modo oscuro.
		background: var(--bg-card, rgba(255,255,255,.8))
	
	.common-table
		// El redondeo (arriba y abajo) lo recorta .cont-table, que es el que scrollea de verdad.
		// OJO: nunca poner "overflow" (hidden/auto/scroll) acá. Por spec, position:sticky se ancla
		// al ancestro scrolleable más cercano, y overflow en la propia <table> la convierte a ELLA
		// en ese ancestro (aunque nunca llegue a scrollear). Resultado: el header sticky del th deja
		// de estar anclado a .cont-table y se pierde apenas se hace scroll vertical. Bug real, 16/7/2026.
		border-radius: 0 0 12px 12px
		position: relative
		border-spacing: 0px
		width: 100%

		thead 
			position: relative
			z-index: 900

		// El cuerpo forma su propio contexto de apilamiento (z-index 0) por debajo del thead
		// (900). Sin esto, en el telefono los elementos de las celdas que el navegador promueve a
		// capa propia al scrollear --botones con borde y sombra, avatares con overflow:hidden y
		// radio, celdas con mask-image-- se dibujaban POR ENCIMA del header sticky. Los desplegables
		// de una fila siguen apilandose normal contra las filas de abajo: comparten este contexto.
		tbody
			position: relative
			z-index: 0

		thead, tbody 
			min-width: 100%

		tr 
			// 7/9/2026: era un @if/@else sobre $theme, variable de COMPILACION fijada en 'light'
			// (_custom.scss). La rama oscura no se emitia nunca, asi que las filas de esta tabla
			// --la que se dibuja adentro de una propiedad has_many del modal, tipo "Ofertas para
			// vender" o "Descuentos"-- salian con letra negra sobre el fondo oscuro de la fila.
			// El token resuelve los dos modos y el #000 de hoy queda de fallback, asi que el modo
			// claro no se mueve.
			color: var(--color-text-primary, #000)

			&:hover
				// font-weight: bold
				td
					/* El negro translucido estaba pensado para filas blancas: sobre fondo oscuro */
					/* oscurece cuando deberia aclarar. El token resuelve los dos modos, y va aca */
					/* adentro porque el selector del componente le gana por especificidad al tema. */
					background: var(--bg-hover, rgba(0, 0, 0, .2))

		th, td 
			// white-space: nowrap
			text-align: left
			// min-width: 150px

		th.th-options-column
			min-width: auto
			width: 1%

		th  
			position: sticky
			top: 0px
			/* Fondo en el th sticky (no solo en .cont-th): evita que se vea tbody al scrollear por el padding nativo del th. */
			padding: 0
			/* Token con fallback al literal viejo, por el mismo motivo de especificidad que el td: el */
			/* arreglo tiene que vivir adentro del componente. Es --bg-table-header y NO --bg-section: */
			/* el header va oscuro en los DOS modos (decision de Lucas, 5/8/2026), y --bg-section en */
			/* claro es casi blanco, con lo cual el header le cambiaria a todos los clientes que hoy */
			/* usan modo claro. */
			background: var(--bg-table-header, #2C2C2C)
			/* Sombra hacia arriba: tapa el hueco de 1–2px por redondeo de subpíxeles al componer capas sticky. */
			box-shadow: 0 -2px 0 0 var(--bg-table-header, #2C2C2C)

			&:first-child
				border-top-left-radius: 12px
				overflow: hidden
				.cont-th
					border-top-left-radius: 12px

			&:last-child
				border-top-right-radius: 12px
				overflow: hidden
				.cont-th
					border-top-right-radius: 12px

			&:hover
				// Sube el th sobre sus vecinos: en una columna angosta la flecha y la lupa (que desbordan) se ven enteras.
				z-index: 3
				.cont-filter-buttons
					opacity: 1
					pointer-events: auto

			// Solo ensanchamos la columna en hover si no hay espacio libre suficiente en el th actual.
			&:not(.th-filter-fits):hover
				.cont-filter-buttons
					max-width: 220px

			&.th-filter-fits:hover
				.cont-filter-buttons
					max-width: fit-content

			// Columna con ancho EXPLÍCITO (clase th-fixed-width): el ancho elegido es exacto, el título se corta con "…"
			// (el texto entero está en el atributo title) y no ensancha la columna. Una columna sin ancho configurado
			// no lleva esta clase y se ve como siempre: el título da el ancho mínimo.
			// Las columnas de acciones la llevan sólo en edición (header_column_classes): su título "Acciones" no ensancha.
			&.th-fixed-width
				.cont-th-label
					flex: 0 1 auto
					min-width: 0
					overflow: hidden
					text-overflow: ellipsis

				// Con width 0 + min-width 100% el contenido del título no cuenta para el ancho de la columna
				// (si no, un título largo la ensancharía por encima del ancho configurado).
				.cont-th
					width: 0
					min-width: 100%
					box-sizing: border-box

			// La columna de relleno: sin ancho, con contenido (&nbsp;) para que se lleve todo el sobrante de la tabla.
			&.col-filler
				width: auto !important
				min-width: 0 !important
				max-width: none !important
				border-bottom: 1px solid rgba(0, 0, 0, .6)
				pointer-events: none

			/* Acción opcional del encabezado (header_action): va sobre el th oscuro en claro y oscuro, de ahí el celeste literal. */
			.cont-th-action
				padding: 0 15px 8px
				background: var(--bg-table-header, #2C2C2C)
				white-space: nowrap
				.btn-header-action
					padding: 0
					font-size: 13px
					font-weight: normal
					color: #8ec5ff
					text-decoration: underline
					&:hover, &:focus
						color: #cfe6ff

			.cont-th
				position: relative
				display: flex
				flex-direction: row
				justify-content: space-between
				align-items: center
				white-space: nowrap
				padding: 10px 15px
				font-size: 17px
				font-weight: bold
				/* Mismo criterio que el th que lo contiene: token adentro del componente con el */
				/* literal viejo de fallback, que es lo unico que le gana a la especificidad de */
				/* .cont-table .common-table. */
				background: var(--bg-table-header, #2C2C2C)
				/* El texto queda con el literal claro: va sobre un header oscuro en los dos modos, */
				/* asi que --color-text-primary no sirve aca (en claro es #212529 y no se leeria). */
				color: #f1f3f4
				
				// 7/9/2026: habia un @if/@else sobre $theme (variable de COMPILACION fijada en
				// 'light' en _custom.scss). La rama oscura --bordes en rgba(255,255,255,.2) y dos
				// &:first-child/&:last-child con border-left: 0-- nunca se emitio y se BORRO.
				//
				// No se convierte a token: este borde va sobre --bg-table-header, que es OSCURO en
				// los dos modos (decision de Lucas, 5/8/2026, igual que el color del texto de dos
				// lineas mas arriba). Un --color-border aca resolveria a #dee2e6 en claro, o sea
				// una linea casi blanca donde hoy hay uno negro: cambiaria el modo claro para
				// todos los clientes. El literal se queda como esta.
				border-bottom: 1px solid rgba(0,0,0,.6)


				&.hovered .filter-component
					opacity: 1
					pointer-events: auto

		td
			padding: 5px 15px
			line-height: 25px
			font-size: 1em
			width: 800px
			max-width: 800px
			overflow-wrap: break-word
			&:last-child
				white-space: nowrap
				max-width: 2000px
			// 7/9/2026: el @if/@else se fue. La rama oscura --background: #1d1d1d, border-bottom
			// en rgba(255,255,255,.2) y un font-weight: bold-- nunca se emitio, porque $theme es
			// una variable de COMPILACION fijada en 'light' (_custom.scss). El negrita tampoco se
			// repone: no lo eligio nadie para el modo claro, y no hay motivo para que la misma
			// tabla cambie de peso tipografico segun el tema. Queda lo que ya estaba vivo:
			/* Token con el literal viejo de fallback, y NO una regla en _dark_theme.sass: este */
			/* selector (.cont-table .common-table td) pesa (0,2,1) y el del tema */
			/* (html.dark-mode table tbody tr) pesa (0,1,4) — dos clases le ganan a una clase por */
			/* mas elementos que traiga, asi que el tema global no puede vencer al componente sin */
			/* !important. El fallback deja el modo claro igual, porque :root define el mismo valor. */
			/* Con el #FFF suelto la tabla quedaba blanca con letras casi blancas en modo oscuro. */
			border-bottom: 1px solid var(--color-border, rgba(0,0,0,.2))
			// background: #f1f3f4
			background: var(--bg-card, #FFF)

		tbody
			tr:last-child
				td:first-child
					/* Esquina inferior izquierda de la última fila de datos. */
					border-bottom-left-radius: 12px
					overflow: hidden
				td:last-child
					/* Esquina inferior derecha de la última fila de datos. */
					border-bottom-right-radius: 12px
					overflow: hidden

			tr.empty-state-row
				td
					/* El td trae width/max-width de 800px y padding de celda pensados para datos: */
					/* acá estorban, el contenido lo centra el propio componente. */
					width: auto
					max-width: none
					padding: 0
					border-bottom: 0
					/* El mismo blanco que tienen las filas reales y las del skeleton (en modo */
					/* oscuro, la superficie equivalente). Es lo que faltaba: el <p> viejo vivía */
					/* fuera de la tabla y no heredaba ningún fondo. */
					background: var(--bg-card, #FFF)
					/* 🔴 NO cambiar a hidden: esta fila es tr:last-child del tbody, así que la regla */
					/* de las esquinas redondeadas de más arriba le pone overflow: hidden, y un */
					/* ancestro con overflow distinto de visible se convierte en el contenedor de */
					/* anclaje del position: sticky de adentro. Con hidden, el mensaje se ancla al */
					/* PROPIO td —que no scrollea— y viaja con la tabla: medido en la aplicación el */
					/* 12/8/2026, con scrollLeft 1642 el mensaje quedaba en left: -1569, o sea fuera */
					/* de la pantalla, que es exactamente el defecto que esta misión vino a arreglar. */
					/* El redondeo del fondo no se pierde: border-radius sigue aplicando, hidden solo */
					/* recortaba contenido, y acá el contenido no llega a las esquinas. */
					/* Va con :first-child/:last-child y no a secas: sin ellos este selector pesa */
					/* menos que el que pone el hidden (tbody tr:last-child td:first-child) y no */
					/* aplicaba — medido, el computed del td seguía en hidden. */
					/* 🔴 Con ellos QUEDA EMPATADO, no le gana: los dos selectores compilados pesan */
					/* (0,4,3) contando los ancestros. Esta regla se impone porque va DESPUÉS en el */
					/* archivo, así que mover este bloque arriba del de las esquinas redondeadas lo */
					/* rompe en silencio y vuelve el defecto. Lo agarra el primer test de */
					/* e2e/tests/estado-vacio-centrado.spec.js, que es la red que queda. */
					&:first-child,
					&:last-child
						overflow: visible

					.empty-state-sticky
						/* Anclado al borde izquierdo del área visible: el mensaje queda centrado en */
						/* la pantalla y sigue ahí mientras el usuario scrollea de costado, en vez de */
						/* quedar dibujado a mitad del ancho real de la tabla y fuera de lo visible. */
						/* El ancho lo pone JS (empty_state_sticky_style): tiene que ser el del área */
						/* visible, y eso no se puede expresar en CSS acá — 100% mide el td y 100vw */
						/* mide la ventana, que es más ancha porque el menú lateral está a la izquierda. */
						/* OJO: el sticky va acá y NO en el td. Si fuera el td, el fondo blanco se */
						/* movería con el mensaje y al scrollear quedaría un tramo transparente al */
						/* costado, que es exactamente lo que el td con colspan vino a resolver. */
						position: sticky
						left: 0
				/* No es una fila clickeable: el realce de hover de las filas de datos no aplica. */
				&:hover
					td
						background: var(--bg-card, #FFF)

			tr.skeleton-row
				td
					.cont-tr-skeleton
						/* Sube la fila de ~36px (una barrita sola) a ~68px, para que se parezca a la */
						/* fila real con botones. Este min-height tiene que coincidir con */
						/* skeleton_row_height_px del script: si se cambia uno, cambiar el otro. */
						display: flex
						flex-direction: row
						align-items: center
						min-height: 58px
					/* bootstrap-vue le pone margin-bottom por default al b-skeleton; lo sacamos */
					/* para que no infle la altura calculada por skeleton_row_height_px. */
					.cont-tr-skeleton .b-skeleton
						margin-bottom: 0

		.skeleton-thumb
			/* Mismo radio que va a tener la miniatura real (prompt 02 de este grupo). */
			border-radius: 10px
			flex: 0 0 auto
			/* Misma sombra sutil que las miniaturas reales, para que no haya salto visual al cargar. */
			box-shadow: rgba(99, 99, 99, 0.25) 0px 1px 4px 0px

		.skeleton-text
			/* Fuerza un ancho fijo sin depender de porcentajes dentro de un flex item */
			/* (bootstrap-vue solo pone width inline si se le pasa como prop). */
			flex: 0 0 auto
			width: 65%
			height: 14px

		.skeleton-options
			display: flex
			flex-direction: row
			align-items: center
			/* Separación entre los 3 cuadraditos: margin-right en vez de gap, para no depender */
			/* del soporte de flex-gap del navegador target. */
			.b-skeleton
				margin-right: 6px
				&:last-child
					margin-right: 0

		.cont-filter-buttons
			display: flex
			flex-direction: row
			align-items: center
			gap: 4px
			// No se achica: al aparecer, el título es el que cede (se corta con "…") y la columna no se ensancha.
			flex: 0 0 auto
			// Colapsamos el ancho por defecto para que el `th` muestre solo el título.
			// Al hacer hover, expandimos el contenedor para que quepan los botones.
			max-width: 0
			opacity: 0
			// OJO (Prompt 07, Grupo 273): este overflow: hidden es lo que hace posible el colapso
			// animado (max-width 0 -> 220px en hover) -- no se puede sacar. Por eso Ordenar.vue y
			// BtnFilter.vue NUNCA pueden pintar nada fuera de su propio border-box (ej. un
			// box-shadow de foco a lo Bootstrap): cualquier cosa que se pinte afuera cae justo en
			// este borde de recorte y se ve cortada. Si en el futuro alguien "mejora" el foco de
			// esos botones, que no sea con box-shadow externo.
			overflow: hidden
			pointer-events: none
			transition: max-width 0.2s ease, opacity 0.2s ease

		.cont-filter-buttons.force-show
			max-width: 220px
			opacity: 1
			pointer-events: auto

		th.th-filter-fits .cont-filter-buttons.force-show
			max-width: fit-content



		// Modo edición de columnas: manito en celdas y títulos, filas sin acciones y el título resalta al pasar el mouse.
		&.common-table--editing
			th[data-column-key], tbody td[data-column-key]
				cursor: grab

			// Con el dedo se arrastra desde el título; el cuerpo sigue scrolleando.
			th[data-column-key]
				touch-action: none

			// Los botones y enlaces de las celdas no responden: arrastrar no tiene que abrir nada.
			tbody td .cont-tr, tbody td .cont-tr *
				pointer-events: none

			th[data-column-key]:hover .cont-th
				box-shadow: inset 0 -3px 0 0 var(--color-primary)

			th.col-filler, td.col-filler
				cursor: default

		.list-title td
			position: sticky
			top: 46.5px
			text-align: left
			font-weight: bold
			margin-top: 15px
			z-index: 300
			/* Esta regla estaba adentro de un @if ($theme == 'dark'), o sea que hoy no se emitia y */
			/* estas filas de titulo quedaban sin fondo propio: son un td sticky, y sin fondo se les */
			/* transparenta el contenido de la tabla al scrollear. Sale del @if y queda siempre */
			/* activa, con token y el literal viejo de fallback. */
			color: var(--color-text-primary, rgba(255,255,255,.9))
			background: var(--bg-section, #2C2C2C)
			@media screen and (max-width: 768px)
				padding-left: 15px	

		img 
			width: 100px

	.scroll-buttons
		position: relative 
		bottom: 40px
		right: 40px
		display: flex 
		flex-direction: row 
		justify-content: center 
		z-index: 2000
		.scroll-button	
			width: 30px
			height: 30px
			background: $blue 
			border-radius: 50%
			margin-right: 10px
			color: #FFF
			display: flex 
			flex-direction: row 
			justify-content: center 
			align-items: center 



.modal-content
	/* Ancho y margen del conjunto (antes vivían en .cont-table); repartido acá porque el wrapper */
	/* es ahora el que tiene margin-top. */
	.cont-table-wrapper
		width: 98%
		margin-top: 15px
	.cont-table
		width: 100%
		min-height: 300px
		max-height: 50vh
		// margin-left: -15px
		margin-top: 0



</style>
