<template>
	<!--
		🔴 El discriminante del data-testid es is_from_search_modal y NO select_mode == 'single'.
		Es la misma correccion que ya lleva escrita display/TableComponent.vue (ver rowAttrs) y que
		aca habia quedado sin hacer.

		select_mode vale 'single' en los dos casos cuando el store no es seleccionable, asi que con
		el criterio viejo CUALQUIER tabla de una sola seleccion se llamaba "search-result-row". El
		caso concreto que lo destapo: la grilla de articulos de una compra. Apenas se cargaba el
		primer articulo, su fila pasaba a llamarse "search-result-row" igual que un resultado de
		busqueda, y como esa grilla esta antes en el DOM que el modal, un
		[data-testid="search-result-row"] se resolvia a la fila de la compra --que ademas queda
		TAPADA por el modal abierto-- en vez de al resultado. Medido el 15/8/2026: al buscar el
		segundo articulo habia una sola fila con ese testid en todo el documento y era
		"Martillo acero", el articulo ya cargado.
	-->
	<tr
	@click="onRowSelected(model)"
	:data-testid="is_from_search_modal ? 'search-result-row' : (model_name + '-row-' + model.id)"
	:class="rowClass(model)">
		<!--
			data-testid de la CELDA: "celda-<model_name>-<key>-<id>". Es la unica forma de leer por
			testid un valor que la tabla muestra como TEXTO (costo real, precio final, stock, saldo);
			los otros dos testids de esta misma tabla apuntan a inputs -- PivotProp.vue usa
			<model>-<key>-<id> y la celda editable de mas abajo usa <model>-<key>-<id>-editable.

			🔴 El discriminante va como PREFIJO y no como sufijo, y eso no es cuestion de gusto.
			Los specs seleccionan la fila recien agregada de un pivote con selectores de prefijo
			--[data-testid^="article-amount-"], para encontrarla sin saber su id-- y un sufijo
			"-celda" tambien empieza con "article-amount-": la primera version de esto uso el sufijo
			y puso en rojo a alta-articulo-desde-buscador.spec.js, que de golpe veia 2 elementos
			donde habia 1 (medido el 19/8/2026, corrida completa de la suite). Cualquier testid
			nuevo que comparta el comienzo con uno existente rompe esos selectores en silencio.

			Va en el <td> y no en el <div> de adentro porque el <td> es el unico elemento que existe
			siempre, sea cual sea el camino de render de la celda (slot, imagenes, boton, texto).
		-->
		<td
		v-for="(prop, index) in props"
		:key="prop.key + '-' + index"
		v-if="showProperty(prop)"
		:data-testid="'celda-' + model_name + '-' + prop.key + '-' + model.id"
		:data-column-key="prop.key"
		:style="column_style(prop)">
			<div 
			:class="get_cell_classes(prop, index)"
			:style="left_options_content_style(prop)"
			class="cont-tr">
				<!--
					El slot personalizado también queda dentro de `cont-tr` para
					heredar recorte/ellipsis y evitar superposición con la celda siguiente.
				-->
				<slot :name="prop.key">
					<pivot-prop
					v-if="prop.is_pivot_prop"
					:cont_table_id="cont_table_id"
					:pivot_parent_model="pivot_parent_model"
					:model="model"
					:index="index"
					:model_name="model_name"
					:prop="prop"></pivot-prop>

					<table-thumbnail-images
					v-else-if="isImageProp(prop) && hasTableImages(model, prop)"
					:key="'thumb-' + model.id + '-' + prop.key"
					:model="model"
					:prop="prop"
					:preview_enabled="true"></table-thumbnail-images>


					<!--
						Celda que se edita en linea porque el modelo todavia esta incompleto
						(show_in_input_if). El data-testid lleva el sufijo "-editable" para no
						chocar con el de PivotProp.vue, que usa exactamente el mismo
						<model>-<key>-<id> para las columnas del pivote: la misma key puede existir
						como propiedad del modelo y como columna del pivote (ver el manejo de
						colisiones "(pivot)" en form/BelongsToManyTable.vue).

						Sin esto, un test no tiene forma de leer el valor de esta celda por
						data-testid: el texto de la fila no incluye el value de un input, asi que
						una asercion sobre el <tr> ve la celda vacia con la interfaz andando bien.
					-->
					<div
					v-else-if="showInput(prop, model)">
						<b-form-textarea
						v-if="prop.type == 'textarea'"
						:class="getInputSize(prop)"
						:data-testid="model_name+'-'+prop.key+'-'+model.id+'-editable'"
						:placeholder="propertyText(model, prop)"
						v-model="model[prop.key]"></b-form-textarea>

						<b-form-input
						v-if="prop.type == 'text'"
						:class="getInputSize(prop)"
						:data-testid="model_name+'-'+prop.key+'-'+model.id+'-editable'"
						:placeholder="propertyText(model, prop)"
						v-model="model[prop.key]"></b-form-input>

						<p
						v-if="prop.type == 'checkbox'">
							<span
							v-if="model[prop.key]">
								Si
							</span>
							<span
							v-else>
								No
							</span>
						</p>
					</div>

					<b-button
					v-else-if="showProperty(prop, model) && prop.button"
					:variant="prop.button.variant"
					@click.stop="callMethod(prop, model)">
						<i
						v-if="prop.button.icon"
						:class="'icon-'+prop.button.icon"></i>

						<span
						v-else-if="prop.button.button_text">
							{{ prop.button.button_text }}
						</span>
						
						<span
						v-else>
							{{ propertyText(model, prop) }}
						</span>
					</b-button>
					

					<template
					v-else-if="prop.is_relation_column">
						{{ relationColumnValue(model, prop) }}
					</template>

					<!--
						Stock de una columna que declara `null_es_sin_control` (hoy solo el Stock del combo):
						la misma regla que TableComponent.vue (buscador de Vender). null = ningun componente
						lleva stock, se ve "-" en gris y NO en rojo; 0 o menos va en rojo; positivo en negrita.
						Es opt-in: sin la clave, una columna `is_stock` cae en la rama de texto de abajo
						exactamente como antes, asi que ninguna otra columna de stock cambia.
					-->
					<template
					v-else-if="prop.is_stock && prop.null_es_sin_control">
						<span
						v-if="stock_sin_control(model, prop)"
						class="text-muted">
							-
						</span>
						<span
						v-else
						:class="{
							'text-danger font-weight-bold': valor_numerico_crudo(model, prop) <= 0,
							'font-weight-bold': valor_numerico_crudo(model, prop) > 0,
						}">
							{{ propertyText(model, prop) }}
						</span>
					</template>

					<!--
						Texto que trae saltos de línea propios y tiene que verse en renglones (opt-in con
						`table_preserve_lines` en la prop). El span va pegado a las llaves a propósito: con
						`white-space: pre-line`, los saltos del template aparecerían como renglones vacíos.
						Sólo aplica con la columna en modo salto de línea (`table_wrap_content`).
					-->
					<span
					v-else-if="prop.table_preserve_lines && prop.table_wrap_content && !prop.is_pivot_prop && !prop.from_pivot && prop.key != 'table_right_options'"
					class="cell-preserve-lines">{{ propertyText(model, prop) }}</span>

					<template
					v-else-if="!prop.is_pivot_prop">
						<template
						v-if="prop.from_pivot">
							{{ propertyText(model.pivot, prop) }}
						</template>
						<template
						v-else>
							{{ propertyText(model, prop) }}
						</template>
					</template>
					<template
					v-if="prop.key == 'table_right_options'">
					<!-- <template
					v-if="index == props.length-1"> -->
						<slot name="table_right_options" :model="model">
							&nbsp;
						</slot>
					</template>
				</slot>
			</div>
		</td>
		<!--
			Celda de relleno: acompaña a la columna de relleno del encabezado (ver table/Index.vue). Es la única
			columna sin ancho y con contenido, así que se lleva todo el sobrante de la tabla y cada columna
			configurada mide exactamente su ancho.
		-->
		<td
		v-if="with_filler_cell"
		class="col-filler">&nbsp;</td>
		<!-- <td>
			<span
			v-if="!pivot">
				{{ date(model.updated_at) }}
			</span>
		</td> -->
		<!-- <td>
			<slot name="table_right_options" :model="model">
				&nbsp
			</slot>
		</td> -->
	</tr>
</template>
<script>
import { left_options_content_style, left_options_width } from '@/common-vue/helpers/table_left_options'
export default {
	props: {
		model: Object,
		pivot: Object,
		props: Array,
		model_name: String,
		select_mode: String,
		// Si esta fila es un RESULTADO del modal de busqueda. Solo eso puede llamarse
		// "search-result-row" (ver el comentario del template). Hoy el modal de busqueda renderiza
		// por display/TableComponent.vue y no por esta tabla, asi que en la practica queda en
		// false: la prop existe para que el dia que alguien monte esta tabla adentro del modal,
		// tenga como decirlo, y para no volver a inferirlo de select_mode.
		is_from_search_modal: {
			type: Boolean,
			default: false,
		},
		set_model_on_row_selected: Boolean,
		cont_table_id: String,
		pivot_parent_model: Object,
		disable_cell_fade: {
			type: Boolean,
			default: false,
		},
		// Modo edición de columnas: la fila no se puede clickear ni seleccionar (para que arrastrar no abra nada).
		column_editing: {
			type: Boolean,
			default: false,
		},
		// Agrega al final la celda de relleno que absorbe el sobrante de ancho de la tabla.
		with_filler_cell: {
			type: Boolean,
			default: false,
		},
	},
	components: {
		PivotProp: () => import('@/common-vue/components/display/table/PivotProp'),
		TableThumbnailImages: () => import('@/common-vue/components/display/table/TableThumbnailImages'),
	},
	methods: {
		left_options_content_style,
		rowClass(model) {
			let color = ''
			if (this.model_name && this.hasColor(this.model_name)) {
				let fun_name = this.model_name+'GetColor'
				console.log('fun_name: '+fun_name)
				color += this[fun_name](model)
			}
			if (this.isSelected(model)) {
				color += ' selected-row'
			}
			return color 
		},
		isSelected(model) {
			let is_selecteable = this.$store.state[this.model_name].is_selecteable
			if (typeof is_selecteable != 'undefined' && is_selecteable) {
				let index = this.$store.state[this.model_name].selected.findIndex(_model => {
					return _model.id == model.id 
				})
				if (index != -1) {
					return true 
				}
			}
			return false
		},
		onRowSelected(model) {
			// En modo edición de columnas la tabla no dispara acciones de fila.
			if (this.column_editing) {
				return
			}
			if (this.select_mode == 'single') {
				console.log('se emitio onRowSelected desde tr')
				console.log(model)
				this.$emit('onRowSelected', model)
				if (this.set_model_on_row_selected) {
					this.setModel(model, this.model_name)
				}
			} else {
				this.$store.commit(this.model_name+'/addSelected', model)
			}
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
		width(prop) {
			if (prop.table_width && prop.table_width == 'lg') {
				return 'width-300'
			}
			return ''
		},
		propsToSet(prop) {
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
		/**
		 * Obtiene el valor de pivote para una columna dinámica de relación.
		 *
		 * @param {Object} model - El modelo de la fila (ej: article)
		 * @param {Object} prop - La prop de columna generada dinámicamente, con:
		 *   - relation {string}: nombre de la relación en el model (ej: 'addresses')
		 *   - related_model_id {number}: id del ítem relacionado que corresponde a esta columna
		 *   - pivot_value_prop {string}: prop del objeto pivot a mostrar (ej: 'amount')
		 * @returns {string|number} El valor del pivot, o cadena vacía si no aplica
		 */
		relationColumnValue(model, prop) {
			// Obtener los ítems de la relación del model
			let related_items = model[prop.relation]
			if (!related_items || !related_items.length) {
				return ''
			}
			// Buscar el ítem que corresponde a la columna por su id
			let related = related_items.find(item => item.id == prop.related_model_id)
			if (!related || !related.pivot) {
				return ''
			}
			return related.pivot[prop.pivot_value_prop]
		},
		column_style(prop) {
			// Las columnas de opciones laterales se ajustan al contenido sin recortes.
			if (this.is_options_column(prop) && !prop.table_width) {
				return {
					width: '1%',
					minWidth: 'auto',
					maxWidth: 'none',
					whiteSpace: 'nowrap',
				}
			}
			if (prop.table_width && Number(prop.table_width) > 0) {
				// Las dos columnas de acciones (izquierda y derecha) comparten la regla: sin salto de línea el
				// ancho elegido es un mínimo y crece hasta que entren todos los botones.
				let width = this.is_options_column(prop)
					? left_options_width(prop.table_width, prop.table_wrap_content)
					: Number(prop.table_width)
				return {
					width: width + 'px',
					minWidth: width + 'px',
					maxWidth: this.is_options_column(prop) && !prop.table_wrap_content ? 'none' : width + 'px',
				}
			}
			return {}
		},
		get_cell_classes(prop, index) {
			/**
			 * Lista de clases que controlan recorte y comportamiento de texto en la celda.
			 */
			let classes = []
			if (index == this.props.length - 1) {
				classes.push('cont-tr-full-width')
			}
			if (this.is_options_column(prop)) {
				classes.push('cell-options')
				if (prop.table_width) {
					classes.push('cell-options-configured')
				}
				if (prop.table_wrap_content) {
					classes.push('cell-options-wrap')
				}
				return classes
			}
			if (prop.table_wrap_content) {
				classes.push('cell-wrap')
			} else {
				classes.push('cell-nowrap')
				if (this.disable_cell_fade) {
					classes.push('cell-no-fade')
				}
			}
			return classes
		},
		/**
		 * Determina si la celda corresponde a una columna de opciones laterales.
		 *
		 * @param {Object} prop - Definición de propiedad de la columna.
		 * @returns {Boolean} true cuando es table_left_options o table_right_options.
		 */
		is_options_column(prop) {
			return prop
				&& (
					prop.key === 'table_left_options'
					|| prop.key === 'table_right_options'
				)
		},
	}
}
</script>
<style lang="sass">
@import '@/sass/_custom'
@import '@/common-vue/sass/_table_left_options'

.cont-tr
	width: 100%
	display: flex 
	flex-direction: row 
	justify-content: flex-start // Cambia a flex-start para permitir que el contenido ocupe el espacio disponible
	align-items: center
	white-space: nowrap // Esto evitará que el texto se rompa en múltiples líneas
	overflow: hidden // Asegúrate de que el contenido no sobresalga
	text-overflow: ellipsis // Para agregar puntos suspensivos si el texto es demasiado largo
	position: relative

.cell-wrap
	white-space: normal !important
	overflow: visible !important
	text-overflow: initial !important
	word-break: break-word
	overflow-wrap: anywhere
	align-items: flex-start

// Respeta los saltos de línea del texto (opt-in `table_preserve_lines`) y sigue cortando las líneas largas.
.cell-preserve-lines
	white-space: pre-line

.cell-nowrap
	white-space: nowrap
	overflow: hidden
	text-overflow: ellipsis
	/*
		Difuminado del contenido sin capa visible sobre el fondo del td.
		La máscara evita el "rectángulo" al hacer hover en filas. */
	-webkit-mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) calc(100% - 26px), rgba(0, 0, 0, 0) 100%)
	mask-image: linear-gradient(to right, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 1) calc(100% - 26px), rgba(0, 0, 0, 0) 100%)

.cell-no-fade
	-webkit-mask-image: none !important
	mask-image: none !important

// Celda de relleno al final de cada fila: sin ancho, sin padding y sin el mínimo que otros estilos
// le ponen a las celdas (por ejemplo `.form-group .cont-table td`).
.common-table td.col-filler
	// !important: otros estilos de celda (td de 800px, :last-child, .form-group) le ganan por especificidad o por orden.
	width: auto !important
	min-width: 0 !important
	max-width: none !important
	padding: 0 !important
	white-space: nowrap

.selected-row
	font-weight: bold 
	// color: #FFF !important
	td 
		background: $yellow !important


.cont-tr-full-width
	white-space: nowrap

	.input-sm 
		width: 70px !important
	.input-md 
		width: 150px !important
	.input-lg
		width: 350px !important

.img-fluid
	// El contenedor de carga debe ocupar todo el ancho disponible de la celda.
	width: 100%

.article-thumbnail
	// La imagen se renderiza al ancho completo del contenedor de la celda.
	display: block
	width: 100%
	max-width: none
	cursor: zoom-in
	// Esquinas redondeadas para acompañar el estilo de la tabla.
	border-radius: 10px
	// Sombra sutil, consistente con el resto de las miniaturas de la tabla.
	box-shadow: rgba(99, 99, 99, 0.25) 0px 1px 4px 0px

</style>
