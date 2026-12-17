<template>
	<div
	class="m-t-15">
		<div
		v-if="!loading">
		<column-editor
		v-if="models.length"
		ref="column_editor"
		class="column-editor--compact"
		:class="{ 'column-editor--fill': is_from_search_modal }"
		:active="column_editing_active"
		:rows="column_editing_rows || []"
		:drag_state="drag_state"
		:resize_state="resize_state"
		@list_drag_start="on_list_drag_start">
		<div
		ref="tabla_contenedor" 
		class="table-component-scroll"
		:class="{ 'table-component-scroll--editing': column_editing_active }"
		@pointerdown="on_table_pointerdown"
		@dragstart="on_table_dragstart"
		:style="container_style"
		:id="'cont-table-results-'+model_name">
				<b-table
				:dusk="'table-results-'+model_name"
				:class="table_component_table_class"
				head-variant="dark"
				:striped="_striped"
				:fields="fields"
				:items="items"
				:hover="hover"
				:selectable="!column_editing_active"
				ref="tableComponent"
				:select-mode="_select_mode"
				:tbody-tr-class="rowClass"
				:tbody-tr-attr="rowAttrs"
				@row-selected="onRowSelected">
					<!--
						Modo edición de columnas (sólo cuando se pide): el título lleva el interruptor de salto de línea y la
						manija del ancho, y se corta con "…" si no entra. Fuera de edición el encabezado es el de siempre.
					-->
					<template
					v-if="column_editing_active"
					#head()="data">
						<div class="table-component-th">
							<span
							class="table-component-th__label"
							:title="data.label">{{ data.label }}</span>
							<header-edit-controls
							v-if="column_editing_has_row(data.column)"
							:column_key="data.column"
							:wrap_content="column_editing_wrap_of(data.column)"
							@toggle_wrap="on_toggle_wrap(data.column)"
							@resize_start="on_resize_start($event, data.column)"></header-edit-controls>
						</div>
					</template>
					<template
					v-for="(prop, prop_index) in visible_properties_for_table"
					v-slot:[toCellName(prop.key)]="data">
						<div
						:key="prop.key + '-' + prop_index"
						:class="get_cell_classes(prop, prop_index)"
						:title="cell_inner_title(prop, models[data.index])"
						:style="left_options_content_style(prop, 10)"
						class="cont-tr table-component-cell-inner">
							<!--
								Marca opcional de fila (slot `row_marker`, opt-in): se dibuja al comienzo de la primera columna útil.
								Sin ese slot la celda es la de siempre.
							-->
							<slot
							v-if="is_row_marker_cell(prop, prop_index)"
							name="row_marker"
							:model="models[data.index]"></slot>
							<slot
							v-if="prop.key === 'table_left_options'"
							name="table_left_options"
							:model="models[data.index]"></slot>
							<table-thumbnail-images
							v-else-if="isImageProp(prop) && hasTableImages(models[data.index], prop)"
							:key="'thumb-' + models[data.index].id + '-' + prop.key"
							:model="models[data.index]"
							:prop="prop"
							:preview_enabled="true"></table-thumbnail-images>
							<div
							v-else-if="showInput(prop, models[data.index])">
								<b-form-textarea
								v-if="prop.type == 'textarea'"
								:class="getInputSize(prop)"
								:placeholder="propertyText(models[data.index], prop)"
								v-model="models[data.index][prop.key]"></b-form-textarea>
								<b-form-input
								v-if="prop.type == 'text'"
								:class="getInputSize(prop)"
								:placeholder="propertyText(models[data.index], prop)"
								v-model="models[data.index][prop.key]"></b-form-input>
								<p
								v-if="prop.type == 'checkbox'">
									<span
									v-if="models[data.index][prop.key]">
										Si
									</span>
									<span
									v-else>
										No
									</span>
								</p>
							</div>
							<b-button
							v-else-if="showProperty(prop, models[data.index]) && prop.button"
							:variant="prop.button.variant"
							@click="callMethod(prop, models[data.index])">
								<i
								v-if="prop.button.icon"
								:class="'icon-'+prop.button.icon"></i>
								<span
								v-else-if="prop.button.button_text">
									{{ prop.button.button_text }}
								</span>
								<span
								v-else>
									{{ propertyText(models[data.index], prop) }}
								</span>
							</b-button>
							<span
							:class="width(prop)"
							v-else>
								<span
								v-if="prop.from_pivot">
									{{ propertyText(models[data.index].pivot, prop) }}
								</span>
								<!--
									Stock "sin control" (opt-in con `null_es_sin_control` en la prop): el valor es null
									porque no hay nada que contar, NO porque el stock sea cero. Sin esta rama la celda
									caia en la de abajo, donde null se lee como 0 y se pinta de rojo como si no hubiera
									stock. Hoy lo declara el combo cuando ningun componente lleva stock (combos-calculados).
								-->
								<span
								v-else-if="prop.is_stock && stock_sin_control(models[data.index], prop)"
								class="text-muted">
									-
								</span>
								<span
								v-else-if="prop.is_stock"
	                :class="{
	                  'text-danger font-weight-bold': valor_numerico_crudo(models[data.index], prop) <= 0,
	                  'font-weight-bold': valor_numerico_crudo(models[data.index], prop) > 0,

	                }"
	              >
									{{ propertyText(models[data.index], prop) }}
								</span>
								<span
								v-else>
									{{ propertyText(models[data.index], prop) }}
								</span>
							</span>
						</div>
					</template>

					<template #cell(updated_at)="data">
						<span>
							{{ date(models[data.index].updated_at) }}
						</span>
					</template>

					<!-- <template
					v-for="(prop, index) in propsToSet()"
					v-slot:[toCellName(prop.key)]="data">
						<table-pivot-props-to-set
						:prop="prop"
						:model="models[data.index]"></table-pivot-props-to-set>
					</template> -->

					<template #cell(pivot_created_at)="data">
						<span
						v-if="models[data.index].pivot">
							{{ date(models[data.index].pivot.created_at) }}
						</span>
					</template>


					<template #cell(edit)="data">
						<div class="cont-edit">
							<slot
							name="btn-edit"
							:model="models[data.index]"></slot>
							<div
							class="cont-pivot-inputs"
							v-if="pivot && pivot.properties_to_set">
								<div
								v-for="(prop, index) in propsToSet()"
								:key="'props-to-set-' + index">
									<b-form-group
									v-if="prop.type == 'text' || prop.type == 'textarea' || prop.type == 'number' || prop.type == 'select' || prop.type == 'checkbox' || prop.type == 'date'"
									:key="'pivot-prop-'+index"
									class="pivot-input"
									:label="propText(prop)">
										<p
										v-if="prop.only_show">
											{{ propertyText(models[data.index], prop, true) }}
										</p>
										<div
										v-else>
											<b-form-textarea
											:class="getInputSize(prop)"
											v-if="prop.type == 'textarea'"
											:type="prop.type"
											:placeholder="'Ingrese '+propText(prop)"
											v-model="models[data.index].pivot[prop.key]"></b-form-textarea>
											<b-form-select
											v-else-if="prop.type == 'select'"
											v-model="models[data.index].pivot[prop.key]"
											:class="getInputSize(prop)"
											:options="getOptions({key: prop.key, text: propText(prop), select_prop_name: prop.select_prop_name})"></b-form-select>
											<b-form-checkbox
											v-else-if="prop.type == 'checkbox'"
											:value="1"
											:unchecked-value="0"
											v-model="models[data.index].pivot[prop.key]">
											</b-form-checkbox>
											<b-form-input
											v-else
											:type="prop.type"
											:class="getInputSize(prop)"
											:placeholder="'Ingrese '+propText(prop)"
											v-model="models[data.index].pivot[prop.key]"></b-form-input>
										</div>
									</b-form-group>
									<b-button
									v-else-if="prop.type == 'button'"
									@click="callMethod(prop, models[data.index])"
									variant="primary"
									size="sm">
										{{ propText(prop) }}
									</b-button>
									<div
									v-else-if="prop.function">
										asd
										<p>
											{{ prop.text }}
										</p>
										{{ getFunctionValue(prop, models[data.index]) }}
									</div>
								</div>
							</div>
							<slot :model="models[data.index]"></slot>
						</div>
					</template>
				</b-table>
				<!-- <btn-add-to-show
				:model_name="model_name"></btn-add-to-show> -->
			</div>
			</column-editor>
			<!--
				Estado vacio de la tabla, ahora reemplazable por quien la usa.

				🔴 El contenido por defecto del slot es EXACTAMENTE el que habia hasta el
				21/8/2026 (el `.text-with-icon` con el ojo tachado), asi que ninguna de las
				pantallas que montan esta tabla cambia si no llena el slot. Vue 2 usa el
				contenido del <slot> como fallback cuando el padre no lo provee: no hace falta
				ningun v-if adicional.

				El unico envoltorio nuevo es este <div>, que existe para poder colgarle el
				v-else-if de la cadena --el <p> lo llevaba puesto y un <slot> no puede llevarlo--.
				El <p> de adentro conserva su clase, asi que su centrado y su margen no cambian.

				Lo llena hoy el modal de cuenta corriente
				(components/common/current-acounts/List.vue).
			-->
			<div
			v-else-if="!models.length && model_name && (!is_mobile || downloadOnMobile(model_name))">
				<slot name="estado_vacio">
					<p
					class="text-with-icon">
						<i class="icon-eye-slash"></i>
						No hay {{ plural(model_name) }}
					</p>
				</slot>
			</div>
			<div
			v-else>
				<p
				class="text-with-icon">
					<i class="icon-exclamation"></i>
					No se descargaron {{ plural(model_name) }} para optimizar el rendimiento en este dispositivo
				</p>
				<p>
					Si lo prefiere, puede descargarlos
				</p>
				<b-button
				@click="download"
				block
				variant="primary">
					Descargar {{ plural(model_name) }}
				</b-button>
			</div>
		</div>
		<b-skeleton-table
		class="s-2 b-r-1 animate__animated animate__fadeIn"
		v-else
		:rows="10"
		:columns="columns"
		:table-props="skeleton_props"
		></b-skeleton-table>
	</div>
</template>
<script>
import BtnAddToShow from '@/common-vue/components/BtnAddToShow'
import { fallback_column_width_px } from '@/common-vue/config/column_preference_defaults'
import { left_options_content_style, left_options_width } from '@/common-vue/helpers/table_left_options'
import { bind_edge_auto_scroll, unbind_edge_auto_scroll } from '@/common-vue/helpers/edge_auto_scroll'
import ColumnEditor from '@/common-vue/components/display/column-editor/Index'
import HeaderEditControls from '@/common-vue/components/display/column-editor/HeaderEditControls'
import column_editing_table from '@/common-vue/mixins/column_editing_table'
import { bind_row_hover_expand, collapse_all, unbind_row_hover_expand } from '@/common-vue/helpers/row_hover_expand'


export default {
mixins: [column_editing_table],
	components: {
		BtnAddToShow,
		ColumnEditor,
		HeaderEditControls,
		TablePivotPropsToSet: () => import('@/common-vue/components/display/TablePivotPropsToSet'),
		TableThumbnailImages: () => import('@/common-vue/components/display/table/TableThumbnailImages'),
	},
	props: {
		loading: {
			type: Boolean,
			default: false,
		},
		no_hacer_seleccion: {
			type: Boolean,
			default: false,
		},
		models: Array,
		model_name: {
			type: String,
			default: null,
		},
		properties: {
			type: Array,
			default() {
				return require('@/models/'+this.model_name).default.properties
			}
		},
		set_model_on_row_selected: {
			type: Boolean,
			default: true,
		},
		on_click_set_property: String,
		pivot: {
			type: Object,
			default: null,
		},
		pivot_model: {
			type: Object,
			default: null,
		},
		set_selected_models: {
			type: Boolean,
			default: true,
		},
		selected_index: {
			type: Number,
			default: 0,
		},
		select_mode: {
			type: String,
			default: null,
		},
		has_many_parent_model: {
			type: Object,
			default: null,
		},
		striped: {
			type: Boolean,
			default: true,
		},
		// Se usa porque en search modal se autoselecciona la primer fila y se s
		is_from_search_modal: {
			type: Boolean,
			default: false,
		},
		show_pivot_created_at: {
			type: Boolean,
			default: false,
		},
		show_created_at: {
			type: Boolean,
			default: true,
		},
		hover: {
			type: Boolean,
			default: true
		},
		prop_to_check: {
			type: String,
			default: 'id',
		},
		emit_selected_with_model_empty: {
			type: Boolean,
			default: false
		},
		// Permite a un consumidor apagar el auto-scroll horizontal por bordes (misma semantica que en los listados).
		disable_scroll: {
			type: Boolean,
			default: false,
		},
		// Modo edición de columnas (opt-in, lo prende el buscador): lista lateral, controles en los títulos y gestos.
		column_editing: {
			type: Boolean,
			default: false,
		},
		// Filas de la preferencia en edición (propias, sin bloques); el padre las mantiene y las recibe por evento.
		column_editing_rows: {
			type: Array,
			default: null,
		},
		// La fila con celdas cortadas se despliega al pasar el mouse; `false` lo apaga en una tabla puntual.
		expand_truncated_rows_on_hover: {
			type: Boolean,
			default: true,
		},
	},
	data() {
		return {
			last_selection: [],
			is_from_keydown: false,
			// Altura disponible calculada dinámicamente desde el top del contenedor hasta el borde inferior de la ventana
			available_height: null,
			// Handle de los listeners de auto-scroll por bordes. Se guarda para poder desengancharlos
			// cuando el contenedor se recrea (v-if) o cuando se destruye el componente.
			edge_scroll_handle: null,
			// Manija del hover que despliega la fila (null si no está enganchado).
			hover_expand_handle: null,
			// true mientras dura un gesto de edición de columnas: el auto-scroll por hover queda pausado
			// aunque cambien los models (el watcher vuelve a llamar a enganchar_scroll_margenes).
			hover_scroll_paused: false,
		}
	},
	mounted() {
		this.recalcular_altura()
		window.addEventListener('resize', this.recalcular_altura)
		this.enganchar_scroll_margenes()
		this.bind_hover_expand()
	},
	beforeDestroy() {
		window.removeEventListener('resize', this.recalcular_altura)
		this.desenganchar_scroll_margenes()
		this.unbind_hover_expand()
	},
	watch: {
		/**
		 * Selecciona la fila que indica selected_index (navegacion por teclado y autoseleccion de
		 * la primera fila del modal de busqueda).
		 *
		 * 🔴 is_from_keydown se baja en el $nextTick y NO con un setTimeout de 500 ms, y ese cambio
		 * es el arreglo del hallazgo 20260810-modal-de-busqueda-ignora-el-click-los-primeros-500ms.
		 *
		 * Que hace la guarda: selectRow() de b-table dispara su propio evento row-selected, que
		 * llega a onRowSelected() igual que si el usuario hubiera clickeado. Sin la guarda, mover
		 * la seleccion con las flechas equivaldria a elegir el resultado, y el modal se cerraria
		 * solo apenas apretas una flecha. La guarda existe para tapar ESA emision, la que provoca
		 * la linea de arriba, y nada mas.
		 *
		 * Por que 500 ms estaba mal: la emision de selectRow() sale en el mismo ciclo de flush de
		 * watchers que esta linea, o sea muchisimo antes de esos 500 ms. Lo que quedaba tapado el
		 * resto del tiempo eran los clicks REALES del usuario: onRowSelected() descarta el evento
		 * entero, asi que clickear el resultado apenas aparece no seleccionaba nada y el modal
		 * quedaba abierto tapando el formulario. Le pasa a cualquiera que clickee rapido, que es lo
		 * normal cuando ya sabe lo que estaba buscando.
		 *
		 * Por que $nextTick alcanza y no se pasa de corto: el callback de $nextTick corre despues
		 * de que termina el flush de watchers en curso, y el watcher de selectedRows de b-table
		 * --el que emite row-selected-- se encola en ese mismo flush. O sea que la emision
		 * programatica ya paso cuando la guarda se baja. Un click del usuario, en cambio, llega en
		 * una tarea posterior, con la guarda ya abajo.
		 */
		selected_index() {
			if (this.selected_index != -1 && this.selected_index <= (this.items.length - 1)) {
				this.is_from_keydown = true
				this.$refs.tableComponent.selectRow(this.selected_index)
				this.$nextTick(() => {
					this.is_from_keydown = false
				})

				this.scroll_to_selected()
			}
		},
		models() {
			// El alto disponible depende de donde arranca la tabla, y eso se mueve cuando cambia el
			// contenido de arriba (titulo de resultados, paginacion) o cuando el contenedor se
			// recrea por el v-if. Sin esto, el modal conserva el tope de la busqueda anterior.
			this.recalcular_altura()
			// El contenedor .table-component-scroll tambien se recrea (v-if="models.length"), asi
			// que hay que re-enganchar el auto-scroll de margenes despues de cada busqueda/pagina.
			this.enganchar_scroll_margenes()
			// Las filas se reutilizan: lo desplegado por hover ya no corresponde, y el contenedor puede haberse recreado.
			collapse_all(this.hover_expand_handle)
			this.bind_hover_expand()
		},
		/**
		 * Entra o sale de la edición de columnas: se pliegan las filas desplegadas y cambia el alto disponible
		 * (la línea de ayuda corre la tabla hacia abajo).
		 */
		column_editing_active(is_active) {
			if (is_active) {
				collapse_all(this.hover_expand_handle)
			}
			this.recalcular_altura()
		},
	},
	computed: {
	/**
	 * true mientras se editan las columnas sobre la tabla (lo pide el padre por prop).
	 *
	 * @returns {boolean}
	 */
	column_editing_active() {
		return !!this.column_editing
	},
		/**
		 * Estilos inline del wrapper scroll.
		 * En un listado la tabla ocupa un alto fijo hasta el borde inferior de la ventana.
		 * En el modal de busqueda (is_from_search_modal) NO se fija height: solo un maxHeight, para
		 * que la tabla mida lo que miden sus filas — con 6 resultados no puede quedar un hueco de
		 * media pantalla — y recien scrollee cuando los resultados pasan el alto disponible.
		 * Fallback a 70vh hasta que recalcular_altura() calcule available_height.
		 */
		container_style() {
			var height = this.available_height
				? Math.max(200, this.available_height) + 'px'
				: '70vh'
			if (this.is_from_search_modal) {
				// Sin alto calculado: el tope de alto lo pone la cadena flex del modal de busqueda
				// (search/Modal.vue, .search-modal-content). El maxHeight de antes se medía con el modal
				// todavia animando su entrada y sin contar los margenes del modal, y lo dejaba pasar
				// el alto de la ventana. Solo aplica con is_from_search_modal: los listados no cambian.
				return {
					overflowY: 'auto',
					overflowX: 'auto',
				}
			}
			return {
				height: height,
				maxHeight: height,
				overflowY: 'auto',
				overflowX: 'auto',
			}
		},
		table_component_table_class() {
			const classes = ['s-2', 'b-r-1', 'table-component-b-table']
			if (!this.is_from_search_modal) {
				classes.push('animate__animated', 'animate__fadeIn')
			}
			return classes
		},
		visible_properties_for_table() {
			return this.propertiesToShow(this.properties, true)
		},
		/**
		 * Índice (dentro de las columnas visibles) de la primera columna útil: la primera que no es de opciones ni de
		 * imágenes. Es donde se dibuja el slot `row_marker`. -1 si no hay ninguna.
		 *
		 * @returns {Number}
		 */
		row_marker_prop_index() {
			return this.visible_properties_for_table.findIndex(prop => {
				return prop.key !== 'table_left_options' && !this.isImageProp(prop)
			})
		},
		skeleton_props() {
			if (this.theme_dark) {
				return { bordered: false, striped: false }
			}
			return { bordered: true, striped: true }
		},
		_striped() {
			if (!this.striped) {
				return false
			}
			if (this.app_theme == 'light') {
				return true
			}
			return false
		},
		columns() {
			let props = this.propertiesToShow(this.properties, true)
			if (props.length) {
				if (props.length > 6) {
					return 6
				}
				return props.length
			}
			return 2
		},
		_select_mode() {
			if (this.model_name) {
				let is_selecteable = this.$store.state[this.model_name].is_selecteable
				if (this.select_mode === null) {
					if (typeof is_selecteable != 'undefined') {
						if (is_selecteable) {
							return 'multi'
						}
					}
					return 'single'
				}
			}
			return this.select_mode
		},
		fields() {
			let fields = []
			this.propertiesToShow(this.properties, true).forEach(prop => {
				fields.push({
					key: prop.key,
					label: this.propText(prop, true, true),
					sortable: prop.sortable,
					thStyle: this.column_style(prop),
					tdStyle: this.column_style(prop),
					// data-testid de la celda, MISMA convencion que display/table/Tr.vue:
					// "celda-<model_name>-<key>-<id>".
					//
					// 🔴 El sistema tiene DOS tablas: esta (b-table) y display/table/Index.vue +
					// Tr.vue. Cual se usa depende del modulo --el listado de articulos usa la
					// segunda, la cuenta corriente usa esta-- y desde afuera no se distinguen.
					// Un data-testid que exista en una sola de las dos es peor que no tenerlo: el
					// test funciona en un modulo y en el de al lado se va en timeout buscando una
					// celda que en ese camino de render nunca existio (medido el 19/8/2026:
					// celda-current_acount-debe-4). Si se toca uno de los dos, se toca el otro.
					tdAttr: this.cellAttrs(prop.key),
					// En edición de columnas el título dice a qué columna pertenece (el arrastre lo lee del DOM).
					thAttr: this.column_editing_active ? { 'data-column-key': prop.key } : {},
				})
			})

			if (this.show_created_at) {
				fields.push({
					key: 'updated_at',
					label: 'Actualizado',
				})
			}

			if (this.show_pivot_created_at) {
				fields.push({
					key: 'pivot_created_at',
					label: 'Agregado',
				})
			}
			fields.push({
				key: 'edit',
				label: '',
			})
			return fields
		},
		items() {
			let items = []
			let index = 0
			let item = {}
			this.models.forEach(model => {
				item = {}
				item.id = model.id
				this.propertiesToShow(this.properties).forEach(prop => {
					if (prop.function) {
						item[prop.key] = this.getFunctionValue(prop, model)
					} else if (prop.key) {
						item[prop.key] = this.propertyText(model, prop)
					}
				})
				item._rowVariant = this.getColor(model)
				items.push(item)
			})
			return items
		},
	},
	methods: {
		/**
		 * Indica si la celda es la de la primera columna útil y quien usa la tabla pasó el slot `row_marker`.
		 *
		 * @param {Object} prop Propiedad (columna) de la celda.
		 * @param {Number} prop_index Posición de la columna entre las visibles.
		 * @returns {Boolean}
		 */
		is_row_marker_cell(prop, prop_index) {
			return !!this.$scopedSlots.row_marker && prop_index === this.row_marker_prop_index
		},
		left_options_content_style,
		/**
		 * Recalcula la altura disponible del contenedor de tabla según su posición en viewport.
		 * Resta un margen inferior para evitar scroll residual en la página.
		 */
		recalcular_altura: function() {
			var self = this
			self.$nextTick(function() {
				var el = self.$refs.tabla_contenedor
				if (el) {
					var top = el.getBoundingClientRect().top
					// Margen inferior: 8px alcanza en un listado (la tabla llega hasta abajo de
					// todo). Dentro del modal se deja mas aire para que el modal respire y no
					// quede pegado al borde de la ventana.
					var margen = self.is_from_search_modal ? 40 : 8
					var height = window.innerHeight - top - margen
					self.available_height = height
				}
			})
		},
		/**
		 * Engancha el auto-scroll horizontal de margenes sobre el contenedor de la tabla.
		 * Idempotente: si ya esta enganchado al mismo elemento no vuelve a enganchar; si el
		 * contenedor se recreo (el v-if de models/loading lo destruye y lo vuelve a crear), limpia
		 * los listeners viejos antes de re-enganchar.
		 */
		enganchar_scroll_margenes() {
			if (
				this.is_mobile
				|| !this.owner
				|| !this.owner.scroll_en_tablas
				|| this.disable_scroll
				// Durante un gesto de edición de columnas el controlador trae su propio auto-scroll.
				|| this.hover_scroll_paused
			) {
				return
			}
			var self = this
			self.$nextTick(function() {
				var el = self.$refs.tabla_contenedor
				if (!el) {
					self.desenganchar_scroll_margenes()
					return
				}
				if (self.edge_scroll_handle && self.edge_scroll_handle.el === el) {
					return
				}
				self.desenganchar_scroll_margenes()
				self.edge_scroll_handle = bind_edge_auto_scroll(el)
			})
		},
		/**
		 * Remueve los listeners de auto-scroll de margenes del elemento al que esten enganchados.
		 */
		desenganchar_scroll_margenes() {
			unbind_edge_auto_scroll(this.edge_scroll_handle)
			this.edge_scroll_handle = null
		},
		scroll_to_selected() {
			const filas = this.$refs.tabla_contenedor.querySelectorAll('tbody tr')
      const fila = filas[this.selected_index]
      if (fila) {
          fila.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
		},
		rowClass(item, type) {
			if (this.model_name && this.hasColor(this.model_name)) {
				return this[this.model_name+'GetColor'](this.models.find(model => model.id == item.id))
			}
		},
		/**
		 * data-testid de cada fila, con la MISMA convencion que documenta e2e/README.md y que ya
		 * aplica display/table/Tr.vue: "search-result-row" para una fila del modal de busqueda,
		 * "<model_name>-row-<id>" para una fila de listado.
		 *
		 * Por que hace falta aca tambien, y por que no alcanzaba con Tr.vue: son dos tablas
		 * distintas. Tr.vue es la tabla propia de display/table/Index.vue; ESTE componente renderiza
		 * con <b-table> de bootstrap-vue, que arma sus <tr> por su cuenta y nunca pasa por Tr.vue.
		 * El modal de busqueda usa este camino, asi que la fila de resultado salia SIN ningun
		 * data-testid: la busqueda encontraba al proveedor, la fila se veia en pantalla, y el test
		 * igual moria esperando [data-testid="search-result-row"]. Medido el 10/8/2026 volcando el
		 * DOM real de la fila: clases "b-table-row-selected table-active", atributo data-testid
		 * ausente. Es tambien el motivo por el que faltaba "provider_order-row-<id>" en el listado.
		 *
		 * El discriminante es is_from_search_modal (lo pasa search/Modal.vue) y NO _select_mode:
		 * _select_mode vale 'single' en los dos casos cuando el store no es seleccionable, asi que
		 * usarlo dejaria las filas de un listado comun llamandose "search-result-row".
		 *
		 * Solo agrega un atributo: no cambia el render ni el comportamiento de la tabla.
		 *
		 * @param {object} item Fila tal como la arma el computed items() (siempre trae id).
		 * @param {string} type Tipo de fila de b-table ('row' | 'row-details').
		 * @returns {object} Atributos extra para el <tr>.
		 */
		rowAttrs(item, type) {
			if (type != 'row' || !item) {
				return {}
			}
			if (this.is_from_search_modal) {
				return { 'data-testid': 'search-result-row' }
			}
			if (this.model_name && typeof item.id != 'undefined') {
				return { 'data-testid': this.model_name + '-row-' + item.id }
			}
			return {}
		},
		/**
		 * Devuelve la funcion `tdAttr` de una columna: le pone a cada <td> el data-testid de celda
		 * con la convencion "celda-<model_name>-<key>-<id>" (ver el comentario en fields()).
		 *
		 * @param {string} key Key de la propiedad/columna.
		 * @returns {Function} (value, key, item) => atributos del <td>, como los pide b-table.
		 */
		cellAttrs(key) {
			let self = this
			let model_name = this.model_name
			return function (value, cell_key, item) {
				if (!item || typeof item.id == 'undefined') {
					return {}
				}
				let attrs = { 'data-testid': 'celda-' + model_name + '-' + key + '-' + item.id }
				// En edición de columnas la celda dice a qué columna pertenece (el arrastre lo lee del DOM).
				if (self.column_editing_active) {
					attrs['data-column-key'] = key
				}
				return attrs
			}
		},
		download() {
			this.$store.dispatch(this.model_name+'/getModels')
		},
		width(prop) {
			if (prop.table_width && prop.table_width == 'lg') {
				return 'width-300'
			}
			return ''
		},
		column_style(prop) {
			let width_px = null
			if (prop.table_width && Number(prop.table_width) > 0) {
				width_px = prop.key === 'table_left_options'
					? left_options_width(prop.table_width, prop.table_wrap_content, 10)
					: Number(prop.table_width)
			} else if (prop.table_width === 'lg') {
				width_px = 300
			} else if (this.is_from_search_modal) {
				width_px = fallback_column_width_px(prop.key)
			}
			if (width_px === null) {
				return {}
			}
			return {
				width: width_px + 'px',
				minWidth: width_px + 'px',
				maxWidth: prop.key === 'table_left_options' && !prop.table_wrap_content ? 'none' : width_px + 'px',
			}
		},
		/**
		 * Si la columna tiene un ancho PROPIO del modal de busqueda que hay que respetar de verdad:
		 * estamos en el modal, la prop declara `search_modal_width` (opt-in) y hay un ancho efectivo
		 * (`table_width`, que Modal.vue ya resolvio contra la preferencia del usuario).
		 *
		 * Sin `search_modal_width` esto es siempre false y ninguna otra tabla ni buscador cambia.
		 *
		 * @param {Object} prop definicion de la columna.
		 * @returns {boolean}
		 */
		tiene_ancho_de_modal(prop) {
			return !!this.is_from_search_modal
				&& !!prop
				&& Number(prop.search_modal_width) > 0
				&& Number(prop.table_width) > 0
		},
		/**
		 * `title` de la celda de una columna con ancho de modal: el texto se corta con puntos
		 * suspensivos dentro de ese ancho, asi que el valor completo queda legible con el mouse.
		 * null (sin atributo) para cualquier otra columna.
		 *
		 * @param {Object} prop definicion de la columna.
		 * @param {Object} model fila de la tabla.
		 * @returns {string|null}
		 */
		cell_inner_title(prop, model) {
			if (!this.tiene_ancho_de_modal(prop) || !model || this.isImageProp(prop) || prop.button) {
				return null
			}
			const texto = this.propertyText(model, prop)
			if (texto === null || typeof texto == 'undefined' || texto === '') {
				return null
			}
			return String(texto)
		},
		get_cell_classes(prop, index) {
			const classes = []
			if (prop.key === 'table_left_options') {
				classes.push('cell-options')
				if (prop.table_width) {
					classes.push('cell-options-configured')
				}
				if (prop.table_wrap_content) {
					classes.push('cell-options-wrap')
				}
				return classes
			}
			const props_visible = this.visible_properties_for_table
			if (index == props_visible.length - 1) {
				classes.push('cont-tr-full-width')
			}
			if (this.tiene_ancho_de_modal(prop)) {
				classes.push('cell-ancho-de-modal')
			}
			if (prop.table_wrap_content) {
				classes.push('cell-wrap')
			} else {
				classes.push('cell-nowrap')
			}
			return classes
		},
		getColor(model) {
			if (this.model_name) {
				let prop = this.getBorderColorProperty(this.model_name)
				if (prop && model[this.modelNameFromRelationKey(prop)]) {
					let color = model[this.modelNameFromRelationKey(prop)].color
					console.log(color.variant)
					return color.variant
				}
			}
			return ''
		},
		/**
		 * Elemento que scrollea (lo usa el mixin de edición de columnas).
		 *
		 * @returns {HTMLElement|null}
		 */
		column_editing_container() {
			return this.$refs.tabla_contenedor || null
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
		 * Avisa al padre (el buscador) las filas nuevas: él las guarda y las pasa de vuelta por prop, así la
		 * tabla se ve al instante.
		 *
		 * @param {Array} rows Filas nuevas.
		 * @returns {void}
		 */
		apply_column_editing_rows(rows) {
			this.$emit('column-editing-rows-change', rows)
		},
		/**
		 * Apaga el auto-scroll por hover mientras dura un gesto de edición (el gesto trae el suyo).
		 *
		 * @returns {void}
		 */
		pause_hover_edge_scroll() {
			this.hover_scroll_paused = true
			this.desenganchar_scroll_margenes()
		},
		/**
		 * Vuelve a enganchar el auto-scroll por hover al terminar el gesto.
		 *
		 * @returns {void}
		 */
		resume_hover_edge_scroll() {
			this.hover_scroll_paused = false
			this.enganchar_scroll_margenes()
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
		 * Engancha el hover que despliega la fila sobre el contenedor actual (sólo si el padre lo pidió).
		 * Idempotente: si ya está enganchado al mismo contenedor no vuelve a enganchar.
		 *
		 * @returns {void}
		 */
		bind_hover_expand() {
			if (!this.expand_truncated_rows_on_hover) {
				return
			}
			let self = this
			this.$nextTick(function () {
				let element = self.$refs.tabla_contenedor
				if (!element) {
					self.unbind_hover_expand()
					return
				}
				if (self.hover_expand_handle && self.hover_expand_handle.container === element) {
					return
				}
				self.unbind_hover_expand()
				self.hover_expand_handle = bind_row_hover_expand(element, {
					is_enabled: function () {
						return !self.column_editing_active && !self.loading
					},
				})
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
		onRowSelected(items) {
			// En edición de columnas la tabla no dispara acciones de fila (arrastrar no puede elegir un resultado).
			if (this.column_editing_active) {
				return
			}
			console.log('onRowSelected items:')
			console.log(items)
			console.log('is_from_keydown')
			console.log(this.is_from_keydown)
			if (!this.is_from_keydown && !this.no_hacer_seleccion) {
				if (this._select_mode == 'single' && items.length) {
					console.log('items')
					console.log(items[0])
					let model = this.models.find(_model => {
						return _model[this.prop_to_check] == items[0][this.prop_to_check]
					})
					console.log(model)
					this.$emit('onRowSelected', model)
					if (this.set_model_on_row_selected) {
						this.$refs.tableComponent.clearSelected()
						this.setModel(model, this.model_name)
					}
				} else if (this._select_mode == 'single' && !items.length) {
					console.log('onRowSelected table component')

					if (this.emit_selected_with_model_empty) {
						this.$emit('onRowSelected', null)
					} else {
						this.$emit('onRowSelected', this.models[0])
					}

				} else if (this._select_mode == 'multi' && !this.isTheSameSelection(items) && !this.is_from_keydown) {
					console.log(2)
					if (this.set_selected_models) {
						let items_to_set = []
						let item_to_add = []
						items.forEach(item => {
							item_to_add = this.models.find(_model => _model.id == item.id)
							items_to_set.push(item_to_add)
						})
						this.$store.commit(this.model_name+'/setSelected', items_to_set)
					}
					this.last_selection = items
				}
			}
		},
		isTheSameSelection(items) {
			if (this.last_selection.length == items.length) {
				return true
			} else {
				return false
			}
		},
		propsToSet() {
			let props = []
			if (this.pivot) {
				this.pivot.properties_to_set.forEach(prop => {
					if (!prop.can || (prop.can && this.can(prop.can))) {
						if (prop.from_store) {
							let models = this.modelsStoreFromName(prop.store)
							models.forEach(model => {
								props.push({
									type: prop.type,
									text: model.name,
									key: prop.store+'_'+model.id,
									size: prop.size,
								})
							})
						} else {
							props.push(prop)
						}
					}
				})
			}
			return props
		},
		toCellName(slot) {
			return `cell(${slot})`
		},
		showInput(prop, model) {
			if (prop.show_in_input_if) {
				if (prop.show_in_input_if[1] == '<') {
					return model[prop.show_in_input_if[0]] < prop.show_in_input_if[2]
				} else if (prop.show_in_input_if[1] == '=') {
					return model[prop.show_in_input_if[0]] == prop.show_in_input_if[2]
				} else if (prop.show_in_input_if[1] == '>') {
					return model[prop.show_in_input_if[0]] > prop.show_in_input_if[2]
				}
			}
		},
		showBtn(prop, model) {
			return prop.button_to
		},
		// clicked(model) {
		// 		console.log(1)
		// 	if (this.set_model_on_row_selected) {
		// 		console.log(2)
		// 		if (this.on_click_set_property) {
		// 			this.setModel(model[this.on_click_set_property], this.model_name, this.properties)
		// 		} else {
		// 			if (this.has_many_parent_model) {
		// 				this.$store.commit(this.model_name+'/setSelectedModel', this.has_many_parent_model)
		// 			}
		// 			this.setModel(model, this.model_name, this.properties)
		// 		}
		// 	} else {
		// 		console.log(3)
		// 		this.$emit('clicked', model)
		// 	}
		// },
	}
}
</script>
<style lang="sass">
@import '@/common-vue/sass/_table_left_options'
@import '@/sass/_custom.scss'

.table-component-scroll
	overflow: auto
	width: 100%
	text-align: left

	// sticky thead via CSS (reemplaza sticky-header de b-table)
	thead th
		position: sticky
		top: 0
		z-index: 5

	// 7/9/2026: el contorno de la tabla vive ACA.
	//
	// Hasta hoy lo dibujaba, sin querer, el `tbody { border: 2px solid #DDDDDD }` de
	// common-vue/sass/_tables.sass -- un borde de 2px por DENTRO del radio, que es la linea suelta
	// que Lucas reporto ("hay una linea que esta debajo, antes del final de la tabla"). Ese borde
	// se saco, y su pedido fue explicito: "quiero que el unico borde de la tabla sea el que esta
	// redondeado y que tiene sombra".
	//
	// El problema es que este contenedor tenia el radio pero NINGUNA sombra ni borde, asi que sin
	// esto las tablas que pasan por aca --y no por display/table/Index.vue, que ya trae su
	// .cont-table-wrapper con radio y sombra-- se quedaban sin contorno en los DOS modos. Se le da
	// el mismo tratamiento que a ese wrapper, con el mismo token: en claro es el gris de siempre y
	// en oscuro tiene que ser negro, porque un gris claro sobre fondo oscuro no se ve.
	box-shadow: var(--shadow-color, rgba(99, 99, 99, 0.2)) 0px 2px 8px 0px
	border-radius: 10px 10px 10px 0

	.table.table-component-b-table,
	table.table
		// Redondeo global de 3 esquinas para todas las tablas basadas en b-table.
		border-radius: 10px 10px 10px 0
		overflow: hidden
		// width: max-content
		// max-width: 100%
		width: 100%
		margin-left: 0
		margin-right: auto

// Modo edición de columnas del buscador: manito en celdas y títulos, sin acciones en las filas, y título que se
// corta con "…" en lugar de ensanchar la columna.
.table-component-scroll--editing
	th[data-column-key], td[data-column-key]
		cursor: grab

	th[data-column-key]
		touch-action: none

	tbody td .cont-tr, tbody td .cont-tr *
		pointer-events: none

	th[data-column-key]:hover
		box-shadow: inset 0 -3px 0 0 var(--color-primary)

.table-component-th
	// Sin position: relative a propósito: los controles de edición (interruptor y manija del ancho) se anclan al th
	// (sticky), así la manija queda sobre el borde de la columna y no 5 px adentro / 10 px más abajo por el padding del th.
	display: flex
	flex-direction: row
	align-items: center
	justify-content: space-between
	// Con width 0 + min-width 100% el título no cuenta para el ancho de la columna (la columna mide lo que se eligió).
	width: 0
	min-width: 100%
	box-sizing: border-box

	.table-component-th__label
		flex: 0 1 auto
		min-width: 0
		overflow: hidden
		text-overflow: ellipsis
		white-space: nowrap

.table
	// background: #FFF
	.table-component-cell-inner.cont-tr
		width: 100%
		display: flex
		flex-direction: row
		justify-content: flex-start
		align-items: center
		white-space: nowrap
		overflow: hidden
		text-overflow: ellipsis
		position: relative
		&.cell-wrap
			white-space: normal !important
			overflow: visible !important
			text-overflow: initial !important
			word-break: break-word
			overflow-wrap: anywhere
			align-items: flex-start
		&.cell-nowrap
			white-space: nowrap
			overflow: hidden
			text-overflow: ellipsis
		&.cont-tr-full-width
			white-space: nowrap
		// Columna con ancho propio del modal de busqueda (`search_modal_width`, opt-in).
		//
		// El ancho del <th>/<td> (width/min/max) NO alcanza: la tabla es de layout automatico y en
		// ese layout el ancho de la columna lo fija el contenido, que es nowrap -> un nombre de 33
		// caracteres estiraba la columna a 286 px en vez de 130 y empujaba el Stock fuera de
		// pantalla en un telefono (medido el 30/9/2026). `width: 0` + `min-width: 100%` es la tecnica
		// clasica para que el contenido NO cuente en el ancho intrinseco de la celda pero igual se
		// estire hasta el ancho que le da la columna. Y como adentro hay un flex, el ellipsis tiene
		// que vivir en el hijo directo (el <span> del texto), no en este contenedor.
		&.cell-ancho-de-modal
			width: 0
			min-width: 100%
			> *
				min-width: 0
				overflow: hidden
				text-overflow: ellipsis
				white-space: nowrap
	img
		width: 100px
		&.article-thumbnail
			cursor: zoom-in
			// Esquinas redondeadas para acompañar el estilo de la tabla.
			border-radius: 10px
			// Sombra sutil, consistente con el resto de las miniaturas de la tabla.
			box-shadow: rgba(99, 99, 99, 0.25) 0px 1px 4px 0px
	input, textarea
		width: 200px
	th, td
		text-align: left
		@if ($table_font_small)
			font-size: 1em
			padding: 5px !important

	th
		white-space: nowrap

	tr
		// Antes esto era un `@if ($theme == 'dark') ... @else color: #000`. La rama dark NUNCA
		// compilo --$theme esta fijo en 'light' en _custom.scss--, asi que lo unico que llegaba al
		// navegador era el negro duro del @else, y le pegaba al texto de TODAS las tablas del
		// sistema: en modo oscuro eso es negro sobre una fila oscura. Ahora sale del token, que en
		// oscuro es #e8eaed. El fallback es el literal viejo, para el caso de que la custom property
		// no llegue; en modo claro el token vale #212529 (el gris casi negro de bootstrap) en vez de
		// #000, que es la unica diferencia visible y es del orden de lo imperceptible.
		color: var(--color-text-primary, #000)

	.b-table-row-selected
		border: 2px solid $blue !important
		td
			color: #FFF !important
			background-color: rgba(0,0,0,.7) !important


	// th, td
	// 	white-space: nowrap
	// 	font-weight: bold
	// 	text-align: left

		th
			padding: 10px 15px
			font-size: 17px
			position: sticky
			top: 0px
			// Aca habia un `@if ($theme == 'dark')` (gris claro sobre #2C2C2C, con bordes blancos al
			// 20%) que era codigo muerto. Se saca sin reemplazo: la contraparte viva del modo oscuro
			// para el header ya la declara `html.dark-mode table thead th` en _dark_theme.sass.
			// El gris de abajo, que era el @else, se deja TAL CUAL y no se cambia por
			// --bg-table-header: ese token vale #2C2C2C tambien en :root, asi que tokenizarlo pintaria
			// de casi negro en modo claro un header que hoy es gris.
			background: rgb(189, 189, 189)


		td
			padding: 5px 15px
			line-height: 25px
			span
				word-wrap: break-word
				// max-width: 200px



			// Mismo caso que el th de arriba: la rama dark era codigo muerto y su contraparte viva es
			// `html.dark-mode table tbody td` en _dark_theme.sass. El gris del @else queda igual para
			// no mover el modo claro; en la practica no se ve, porque `.b-table-row-selected td` (unas
			// lineas mas arriba) pinta la misma celda con `background-color: rgba(0,0,0,.7)
			// !important`, que le gana a cualquier declaracion normal.
			background: rgb(189, 189, 189)


	.width-300
		display: inline-block
		width: 300px

	.cont-edit
		display: flex
		flex-direction: row
		justify-content: center
		align-items: center
		.cont-pivot-inputs
			display: flex
			& > div
				margin-left: 1em
				display: flex
				flex-direction: column
				align-items: center
				justify-content: center
			// .pivot-input
			// 	width: 200px
	.input-sm
		width: 70px !important
	.input-md
		width: 150px !important
	.input-lg
		width: 300px !important

</style>
