<template>
<b-modal
:title="title"
size="xl"
hide-footer
content-class="search-modal-content"
body-class="search-modal-body"
:id="modal_id"
:data-tour="ancla_tour"
:ignore-enforce-focus-selector="ancla_tour ? '.demo-guia-robot, .tour-soporte' : null"
@show="onModalShow"
@hide="onModalHide"
@hidden="onModalHidden">
	<div
	class="search-component-modal">
		<div class="header">
			<!--
				Buscador general embebido (tarea 2, prompt 08 del grupo 179): reemplaza el
				b-form-input + boton de lupa de siempre. modo="modal" hace que buscar()/limpiar()
				no toquen el store, solo emitan eventos (ver Index.vue del buscador general). El
				input_id preserva el mismo id que usaban los document.getElementById repartidos por
				este archivo y por search/Index.vue, asi ninguno se rompe.
			-->
			<!--
				🔴 criterio_inicial: el input que se ve dentro del modal NO es el del campo, es el de
				este buscador, que tiene su propio query_value en data. Sin esto abria vacio aunque el
				campo de abajo mostrara el nombre del articulo que se esta editando (Lucas, 8/9/2026).

				Va por PROP y no llamando a un metodo del buscador desde onModalShow(). El b-modal
				destruye su contenido al cerrar --sin `static`, su render devuelve h() mientras
				isHidden este arriba (bootstrap-vue 2.23.1, modal.js:1015-1021)--, asi que este
				componente nace de nuevo en cada apertura y su created() lee la prop ya bajada.
				Empujarlo por $refs desde el evento `show` no alcanzaba: `show` es SINCRONICO y este
				componente es async (el import de abajo), asi que en la PRIMERA apertura de cada carga
				de pagina el chunk todavia no resolvio, el ref no existe y la siembra se salteaba en
				silencio -- justo la apertura que Lucas reporto.
			-->
			<buscador-general
			ref="buscador_general"
			:criterio_inicial="query"
			:shortcuts_enabled="supports_fixed_filter_shortcuts"
			:model_name="model_name"
			modo="modal"
			:input_id="_id+'-search-modal-input'"
			:placeholder="_placeholder"
			:mostrar_aviso_enter="!saving_if_not_exist && !!(loading || results.length)"
			@estado-criterio="onEstadoCriterio"
			@keydown.native="reset_ya_se_busco"
			@input.native="al_cambiar_texto_sin_teclado"
			@keydown.native.up="selectUp"
			@keydown.native.down="selectDown"
			@buscar="onBuscarDesdeBuscadorGeneral"
			@enter-sin-criterio="onEnterSinCriterio"
			@criterios-cambiaron="onCriteriosCambiaron"
			@limpiar="onLimpiarDesdeBuscadorGeneral"></buscador-general>

			<slot name="search_input_right"></slot>

			<!--
				Botón de columnas: con resultados en pantalla edita las columnas directamente sobre la tabla
				(y pasa a ser "Listo", que guarda); sin resultados, o en teléfono, abre la ventana de siempre.
			-->
			<button
			type="button"
			class="search-modal-columnas-btn"
			:class="{ 'search-modal-columnas-btn--editando': column_editing }"
			:title="column_editing ? 'Guardar las columnas y salir de la edicion' : 'Elegir que propiedades se ven en los resultados'"
			data-testid="search-modal-columnas-btn"
			@click="toggle_columns_editing">
				<template v-if="column_editing">
					<i class="bi bi-check-lg"></i>
					<span>Listo</span>
				</template>
				<template v-else>
					<i class="icon-eye"></i>
					<i class="icon-list"></i>
				</template>
			</button>

			<btn-create-model
			v-if="show_btn_create && prop && (!prop.has_many || (prop.has_many && !prop.has_many.models_from_parent_prop))"
			@callSearchModal="callSearchModal"
			:model="model"
			:prop="prop"
			:model_name="model_name"></btn-create-model>
		</div>
		<div
		class="search-modal-cuerpo"
		v-if="!saving_if_not_exist">
			<div
			class="search-modal-lista"
			v-if="loading || results.length">

				<!--
					Encabezado de la lista, entre el input y la tabla. Antes era un titulo en negrita
					de 1.2em con el contador entre parentesis y detras de un v-if de total_results > 0
					-- o sea que con la lista precargada (total_results vale 0 hasta que se busca) el
					usuario veia "Resultados" pelado, sin saber cuantos hay ni de donde salieron.
				-->
				<div class="search-modal-resultados m-t-15">

					<div class="search-modal-resultados__info">
						<span class="search-modal-resultados__titulo">
							{{ resultados_titulo }}
						</span>
						<span
						v-if="!loading"
						class="search-modal-resultados__contador">
							{{ resultados_cantidad }}
						</span>
						<span
						v-if="!loading && duracion_busqueda_texto"
						class="search-modal-resultados__tiempo">
							{{ duracion_busqueda_texto }}
						</span>
						<button
						v-if="ofrecer_ver_todas && !viendo_todas && !loading"
						type="button"
						class="search-modal-ver-todas"
						data-testid="search-modal-ver-todas"
						@click="ver_todas">
							Ver todas
						</button>
					</div>

					<pagination
					:total_pages="total_pages"
					:total_results="total_results"
					:per_page="per_page"
					:current_page="current_page"
					:loading="loading"
					@setCurrentPage="setCurrentPage"></pagination>	
				</div>

				<table-component
				class="search-modal-tabla"
				:data-tour="ancla_tour && busqueda_realizada && !loading && results.length ? 'vender.resultados_buscador_articulos' : null"
				:properties="properties"
				:selected_index="selected_index"
				select_mode="single"
				:loading="loading"
				:models="results"
				:model_name="model_name"
				:striped="false"
				:set_model_on_row_selected="false"
				:no_hacer_seleccion="no_hacer_seleccion"
				:is_from_search_modal="true"
				:column_editing="column_editing"
				:column_editing_rows="search_config_rows"
				:expand_truncated_rows_on_hover="true"
				@column-editing-rows-change="on_column_editing_rows_change"
				@onRowSelected="onRowSelected">
					<!--
						Marca de las filas que la API agrega como equivalentes de otro resultado (Vender con Autopartes):
						texto visible en la primera columna útil, también en el teléfono.
					-->
					<template #row_marker="{ model }">
						<span
						v-if="model && model.equivalente_de"
						class="search-modal-equivalente"
						:title="'Equivalente de ' + model.equivalente_de.name">
							<span aria-hidden="true">↳</span>
							Equivalente
						</span>
					</template>
				</table-component>
			</div>
			<div
			v-else
			class="search-modal-estado"
			:data-tour="ancla_tour && busqueda_realizada ? 'vender.busqueda_sin_resultados' : null"
			:data-testid="busqueda_realizada ? 'search-no-results' : 'search-sin-criterio'">
				<div class="search-modal-estado__icono">
					<i :class="estado_icono"></i>
				</div>
				<p class="search-modal-estado__titulo">
					{{ estado_titulo }}
				</p>
				<p class="search-modal-estado__detalle">
					{{ estado_detalle }}
				</p>
				<button
				v-if="ofrecer_ver_todas"
				type="button"
				class="search-modal-ver-todas"
				data-testid="search-modal-ver-todas"
				@click="ver_todas">
					Ver todas
				</button>
				<div
				v-if="estado_hint"
				class="search-modal-estado__hint">
					<span class="search-modal-estado__tecla">ENTER</span>
					{{ estado_hint }}
				</div>
				<div
				v-else-if="busqueda_realizada && no_exist_message"
				class="search-modal-estado__hint">
					{{ no_exist_message }}
				</div>
			</div>
		</div>
		<div
		class="all-center-md"
		v-if="saving_if_not_exist">
			<b-spinner
			variant="primary"></b-spinner>
			<span
			class="p-l-15">
				Guardando {{ singular(model_name) }}
			</span>
		</div>
	</div>

	<b-modal
	:id="modal_id + '-columns-config'"
	title="Propiedades en resultados de busqueda"
	size="lg"
	modal-class="props-to-show-modal"
	body-class="props-to-show-body"
	footer-class="props-to-show-footer">
		<columns-preferences-config-modal
		:config_rows="search_config_rows"></columns-preferences-config-modal>
		<template #modal-footer>
			<b-button
			variant="secondary"
			@click="$bvModal.hide(modal_id + '-columns-config')">
				Cancelar
			</b-button>
			<b-button
			variant="primary"
			@click="saveSearchColumnsPreference">
				Listo
			</b-button>
		</template>
	</b-modal>
</b-modal>
</template>
<script>
import TableComponent from '@/common-vue/components/display/TableComponent'
import { aviso_busqueda_pendiente, TEXTO_BUSCADOR_VACIO } from '@/utils/textos_busqueda'
import {
	criterio_para_buscar,
	debe_ofrecer_ver_todas,
	estado_de_paginado_al_abrir,
	lista_para_ver_todas,
	pagina_de_resultados,
	texto_de_cantidad,
	titulo_de_resultados,
	total_de_paginas,
} from '@/common-vue/components/search/paginado_del_modal'
import ColumnsPreferencesConfigModal from '@/common-vue/components/view/header/props-to-show/ColumnsPreferencesConfigModal.vue'
import {
	default_column_width_for_property,
	fallback_column_width_px,
} from '@/common-vue/config/column_preference_defaults'
import { choose_button_action, rows_changed } from '@/common-vue/helpers/column_editing'
export default {
	components: {
		ColumnsPreferencesConfigModal,
		TableComponent,
		BtnCreateModel: () => import('@/common-vue/components/search/BtnCreateModel'),
		Pagination: () => import('@/common-vue/components/search/Pagination'),
		BuscadorGeneral: () => import('@/common-vue/components/view/header/buscador-general/Index'),
	},
	props: {
		_id: String,
		query_value: String,
		prop: Object,
		show_btn_create: Boolean,
		model_name: String,
		model: Object,
		models_to_search: Array,
		/**
		 * Desde el 23/7/2026 (Lucas) esta prop YA NO se usa como bloqueo de la busqueda: search()
		 * y callSearch() no exigen ningun minimo de caracteres. Queda solo como umbral del
		 * debounce de tipeo de callSearch(), que hoy no esta enganchado a ningun handler del
		 * template (ver comentario en ese metodo). Se mantiene por compatibilidad con los
		 * consumidores que ya la pasan (ArticleName.vue, Combos.vue, PromocionVinoteca.vue).
		 */
		str_limint: {
			type: Number,
			default: 1,
		},
		auto_select: Boolean,
		placeholder: {
			type: String,
		},
		preview_results: {
			type: Array,
		},
		save_if_not_exist: {
			type: Boolean,
			default: true,
		},
		no_exist_message: {
			type: String,
		},
		props_to_show: {
			type: Array,
			default: null,
		},
		search_modal_extra_properties: {
			type: Array,
			default() {
				return []
			},
		},
		search_modal_omit_property_keys: {
			type: Array,
			default() {
				return []
			},
		},
		props_to_filter: {
			type: Array,
		},
		search_from_api: Boolean,
		search_function: {
			type: String,
			default: null,
		},
		limpiar_resultados_de_busqueda: {
			type: Boolean,
			default: true,
		},
		set_first_row_selected: {
			type: Boolean,
		},
		props_extras: {
			type: Array,
			default: () => {
				return  []
			}
		},
		props_to_send_to_api: Array,
		emit_selected_with_null: Boolean,
		function_props_to_send_to_api: String,
		/**
		 * Si es true y el modelo es client, con criterio solo dígitos (CUIT 11 o DNI 7–8),
		 * el segundo Enter sin resultados dispara consulta AFIP en lugar de crear cliente por nombre.
		 */
		tax_id_afip_lookup_on_second_enter: {
			type: Boolean,
			default: false,
		},
		/**
		 * Contexto del modulo que declara la busqueda (tarea 3/4, prompt 08 del grupo 179):
		 * 'vender', 'provider_order' o 'recipe'. Se manda al backend (global-search) para que
		 * aplique la logica propia de ese contexto (ej: insumos en pedido a proveedor / receta,
		 * exclusion de insumos y codigo de barras exacto en Vender). Si viene null, global-search
		 * no aplica ninguna logica especial. Ningun consumidor que sea un listado debe declararlo.
		 */
		contexto: {
			type: String,
			default: null,
		},
		/**
		 * Ambito de la preferencia de columnas de los resultados (13/8/2026).
		 *
		 * La preferencia se guarda como `table-column-preference/<modelo>/<tipo>`. Con el tipo fijo
		 * en 'search', TODOS los buscadores del mismo modelo comparten una sola configuracion: el de
		 * Vender, el de Compras y el de movimientos de deposito escriben y leen la misma fila. Eso
		 * funcionaba mientras cada uno solo podia guardar sus propias columnas declaradas, pero desde
		 * que el selector ofrece todas las propiedades del modelo, lo que uno guarda le aparece al
		 * otro.
		 *
		 * Cuando el consumidor declara sus propias `props_to_show` --o sea, cuando su conjunto de
		 * columnas NO es el del modelo-- pasa un ambito y la preferencia queda separada, con el mismo
		 * criterio que ya usa la tabla de la relacion (`btm_<modelo padre>_<relacion>`). Los
		 * buscadores que usan las columnas del modelo no pasan nada y siguen compartiendo 'search',
		 * que es lo correcto: tienen todos el mismo conjunto.
		 */
		preference_scope: {
			type: String,
			default: null,
		},
		// Si se ofrece el boton «Ver todas» (lista completa de models_to_search, paginada en memoria).
		// Opt-in: sólo lo prende el filtro de columna del Listado; con false el modal no cambia.
		mostrar_ver_todas: {
			type: Boolean,
			default: false,
		},
	},
	data() {
		return {
			loading: false,
			interval: 0,
			waiting_time: 1,
			searching: false,
			results: [],
			selected_index: -1,
			saving_if_not_exist: false,
			esperando: false,
			no_hacer_seleccion: false,
			// Si el b-modal esta en pantalla. Lo llevan onModalShow/onModalHidden y lo usa
			// emitSetSelected para no levantar una guarda que despues nadie podria bajar.
			modal_visible: false,

			// Si la lista en pantalla es la completa de «Ver todas» (no sugerencias ni una busqueda).
			viendo_todas: false,

			per_page: 50,
			current_page: null,
			total_pages: null,
			total_results: 0,

			// True cuando la API acoto el conteo (criterio muy corto con mas coincidencias que el
			// tope): total_results es entonces "tope + 1" y el contador dice «Más de N». Ausente en la
			// respuesta (API anterior, o cualquier busqueda que no sea la de Vender) cuenta como false.
			total_es_minimo: false,

			// Busqueda SIN conexion: lista completa ya filtrada y ordenada. `results` muestra solo la
			// pagina visible (per_page filas) y cambiar de pagina re-corta esta lista sin volver a
			// filtrar. Null cuando la ultima busqueda fue contra la API (ahi pagina el servidor).
			resultados_sin_conexion_completos: null,

			ya_se_busco: true,

			// True recien despues de una busqueda terminada. Distingue "todavia no buscaste" (modal
			// recien abierto) de "buscaste y no hubo resultados". Ojo: NO reutilizar ya_se_busco, que
			// es del flujo del doble Enter (pulso_enter / reset_ya_se_busco).
			busqueda_realizada: false,

			// El usuario movio la seleccion EL MISMO, con las flechas. Mientras este arriba, el Enter
			// toma esa fila en vez de buscar (ver pulso_enter). Es lo que separa "esta fila esta
			// resaltada porque la autoseleccion la puso ahi" de "esta fila esta resaltada porque el
			// usuario la eligio", que es la distincion que le faltaba al modal para poder elegir un
			// resultado precargado sin haber buscado antes.
			//
			// Solo las flechas: el clic sobre una fila no pasa por aca. onRowSelected() llama derecho
			// a emitSetSelected() y cierra el modal, asi que no hay ningun Enter posterior que guiar.
			seleccion_manual: false,

			// Cronometro de la busqueda: se sella al arrancar search() y se cierra en finishSearch().
			// Se mide con Date.now() y no con performance.now() a proposito -- lo que se muestra son
			// decimas de segundo, no microbenchmarks, y Date.now() no depende de un origen de tiempo
			// por documento.
			busqueda_inicio_ms: null,
			duracion_busqueda_ms: null,

			search_config_rows: [],
			search_preference_columns: [],

			// Edicion de columnas directamente sobre la tabla de resultados (ver toggle_columns_editing).
			column_editing: false,
			// Copia de las filas al entrar en edicion: sirve para saber si hay algo que guardar al salir.
			column_editing_initial_rows: [],

			// Ultimo payload recibido del evento 'buscar' del buscador general embebido (props/
			// relaciones tildadas, conector, extra_filters). Se reusa tal cual en las busquedas que
			// dispara la paginacion (tarea 5, prompt 08 del grupo 179), para que la pagina 2 tenga
			// las mismas props/modo/filtros que la 1.
			ultima_busqueda_buscador_general: null,
			// Evita repetir el aviso de "los filtros no se aplican sin conexion" en cada tecla
			// (tarea 3): se muestra una sola vez por instancia del modal.
			aviso_filtros_offline_mostrado: false,

			// Criterio tipeado en este modal, disponible en el MISMO tick en que se escribe. Existe
			// porque `query` es una computed sobre la prop `query_value`: su setter emite 'setQuery'
			// al padre y el valor recien vuelve como prop en el proximo ciclo de render. Cualquier
			// lectura de `query` en el mismo tick (lo que hace pulso_enter -> search) leia el valor
			// viejo, y el primer Enter no buscaba nunca (bug del 30/7/2026). `null` significa "no hay
			// nada tipeado aca, mandan las props".
			query_local: null,
			generacion_busqueda: 0,

			// Lo que hay escrito en el buscador general embebido y si falta buscarlo (evento
			// 'estado-criterio'). El texto tipeado vive en ese componente y aca recien llega con el
			// Enter; esto es lo unico que deja al estado vacio decir «Apretá Enter para buscar
			// «martillo»» en vez de pedir que se escriba algo que ya esta escrito (ronda 6, 15/11/2026).
			estado_criterio: { texto: '', pendiente: false, automatica_pendiente: false },
		}
	},
	watch: {
		proveedor_de_compra() {
			// Un resultado del proveedor anterior no puede conservar su código al cambiar la compra.
			if (this.es_busqueda_de_compra) {
				this.generacion_busqueda++
				this.results = []
				this.selected_index = -1
				this.busqueda_realizada = false
				this.loading = false
				this.searching = false
				this.no_hacer_seleccion = false
			}
		},
		preview_results() {
			console.log('seteando con preview_results')
			this.results = this.preview_results
		},
		set_first_row_selected() {
			this.setFirstSelectedRow()
		},
		model_name() {
			this.loadSearchColumnsPreference()
		},
		preference_scope() {
			this.loadSearchColumnsPreference()
		},
		query_value() {
			// El padre ya tiene el valor: se suelta la copia local para no quedar pisando una
			// limpieza hecha desde afuera (ej. clear_query).
			this.query_local = null
		},
		query(nuevo_valor) {
			// Si el criterio queda vacio, el modal vuelve al estado inicial: no tiene sentido
			// seguir diciendo "no se encontraron resultados" de una busqueda que ya no existe.
			if (!('' + nuevo_valor).trim().length) {
				this.busqueda_realizada = false
			}
		},
	},
	async created() {
		await this.loadSearchColumnsPreference()
	},
	computed: {
		es_busqueda_de_compra() {
			return this.model_name === 'article' && this._id === 'provider_order-articles'
		},
		proveedor_de_compra() {
			return this.es_busqueda_de_compra && this.model ? this.model.provider_id : null
		},
		properties() {
			const base_properties = this.getBaseSearchProperties()
			// Editando las columnas sobre la tabla, se ve lo que se va armando (vista previa en vivo).
			if (this.column_editing) {
				return this.searchRowsToProperties(this.search_config_rows, base_properties)
			}
			return this.applySearchPreferenceToProperties(base_properties)
		},
		modal_id() {
			return this._id+'-search-modal'
		},
		/**
		 * Ancla `data-tour` del modal, para el tour guiado de la demo.
		 *
		 * 🔴 Condicionada a proposito, y con DOS gates. Este componente es el modal de busqueda de
		 * TODO el sistema —clientes, proveedores, articulos en compras, en recetas, en reportes—,
		 * asi que un valor fijo aca pondria el mismo `data-tour` en una docena de buscadores
		 * distintos y el tour terminaria senalando el primero que encuentre en el DOM.
		 *
		 * - `_id === 'search-article'` deja afuera a todos los buscadores que no son de articulos.
		 * - `contexto === 'vender'` deja afuera a los que SI son de articulos pero viven en otro
		 *   modulo: `buscador-articulos/Index.vue` manda 'provider_order' fuera de Vender, y el
		 *   buscador de rendimiento de Reportes no manda contexto ninguno.
		 *
		 * Devuelve null y no '' porque Vue omite el atributo con null, y un `data-tour=""` el
		 * validador lo cuenta como anclaje presente.
		 *
		 * @returns {String|null}
		 */
		ancla_tour() {
			if (this._id === 'search-article' && this.contexto === 'vender') {
				return 'vender.modal_buscador_articulos'
			}

			return null
		},
		/**
		 * Tipo de preferencia con el que se guardan y leen las columnas de los resultados.
		 * Ver la prop preference_scope.
		 *
		 * @returns {String}
		 */
		search_preference_type() {
			if (this.preference_scope) {
				return 'search_' + this.preference_scope
			}
			return 'search'
		},
		title() {
			if (this.prop) {
				return 'Buscar '+this.propText(this.prop)
			}
			return 'Buscar'
		},
		query: {
			get() {
				if (this.query_local !== null) {
					return this.query_local
				}
				return this.query_value
			},
			set(value) {
				this.query_local = value
				this.$emit('setQuery', value)
			}
		},
		/**
		 * Texto libre de la búsqueda vigente. Los atajos se mantienen editables en query.
		 *
		 * @returns {String}
		 */
		search_text() {
			// El criterio puede cambiar por fuera del buscador entre aperturas del modal.
			const last_search = this.ultima_busqueda_buscador_general
			if (last_search && typeof last_search.raw_query_value === 'string' && last_search.raw_query_value === this.query) {
				return last_search.query_value
			}
			return this.query
		},

		/**
		 * Identifica los consumidores que deben conservar su ruta especializada.
		 *
		 * @returns {Boolean}
		 */
		usa_route_to_search_propio() {
			return !!(this.prop && this.prop.route_to_search && !this.contexto && !this.es_busqueda_de_compra)
		},

		/**
		 * Pueden aplicar atajos el catálogo general y la búsqueda de artículos de Recetas y Balanza.
		 *
		 * @returns {Boolean}
		 */
		supports_fixed_filter_shortcuts() {
			if (this.usa_route_to_search_propio) {
				return this.model_name === 'article' && this.prop.route_to_search === 'vender/buscar-articulo-por-nombre/1'
			}
			return !this.search_function || !!this.contexto || this.search_from_api
		},
		_placeholder() {
			if (this.placeholder) {
				return this.placeholder
			} else if (this.prop) {
				return 'Buscar '+this.propText(this.prop)
			}
		},
		/**
		 * CUIT normalizado: 11 dígitos; DNI: 7 u 8 (solo se cuentan dígitos del criterio).
		 */
		query_matches_client_afip_document_pattern() {
			let digits_only = ('' + this.search_text).replace(/\D/g, '')
			let len = digits_only.length
			return len === 11 || (len >= 7 && len <= 8)
		},
		/**
		 * Texto de ayuda cuando el flujo de AFIP por CUIT/DNI aplica al segundo Enter.
		 */
		show_afip_second_enter_hint() {
			return this.tax_id_afip_lookup_on_second_enter
				&& this.model_name === 'client'
				&& this.query_matches_client_afip_document_pattern
		},
		prop_to_filter() {
			return this.propToFilter(this.model_name)
		},
		/**
		 * Titulo del encabezado de la lista. Distingue las listas que el modal muestra en el mismo
		 * lugar y que hasta ahora se llamaban todas igual:
		 *
		 * - "Buscando" mientras la consulta esta en vuelo. Sin esto el titulo decia "Sugerencias"
		 *   durante toda la primera busqueda, porque busqueda_realizada recien sube al terminar.
		 * - "Resultados" para lo que devolvio una busqueda.
		 * - "Sugerencias" para los modelos que ya estaban descargados en el store y se precargan al
		 *   abrir (setPreviewResults en search/Index.vue). Es un atajo, no un resultado.
		 *
		 * 🔴 Con limpiar_resultados_de_busqueda en false --Vender y Compras, que eligen articulos uno
		 * atras del otro sobre los mismos resultados-- la lista que sobrevive a la reapertura es la
		 * de la busqueda anterior, no una precarga: setPreviewResults() sale sin tocar nada y
		 * onModalShow() baja busqueda_realizada pero no toca results. Llamarla "Sugerencias" ahi
		 * seria mentir en los dos modales mas usados del sistema.
		 */
		resultados_titulo() {
			return titulo_de_resultados({
				loading: this.loading,
				viendo_todas: this.viendo_todas,
				busqueda_realizada: this.busqueda_realizada,
				conserva_resultados: !this.limpiar_resultados_de_busqueda,
			})
		},
		/**
		 * Si hay que mostrar el boton «Ver todas»: prop prendida y mas modelos que las sugerencias.
		 * Se recalcula solo cuando cambia models_to_search (en cada apertura).
		 */
		ofrecer_ver_todas() {
			return debe_ofrecer_ver_todas({
				habilitado: this.mostrar_ver_todas,
				cantidad_modelos: (this.models_to_search || []).length,
			})
		},
		/**
		 * Cantidad, siempre visible. Con una busqueda hecha manda total_results, que es el total de
		 * la consulta (puede ser mayor que lo que entra en la pagina). Sin buscar todavia, el total
		 * de la API no existe --vale 0-- y lo que corresponde contar es lo que hay en pantalla.
		 *
		 * Va sin la palabra "resultados" porque el titulo de al lado ya la dice: repetirla daria
		 * "Resultados / 12 resultados".
		 *
		 * El fallback a results.length no es cosmetico: total_results sale de `response.total`, y un
		 * consumidor con route_to_search propio que no devuelva esa clave imprimiria "undefined".
		 */
		resultados_cantidad() {
			// «Ver todas»: el total es el de la lista completa (112), no lo que entra en la pagina (50).
			if (this.viendo_todas) {
				return texto_de_cantidad(this.total_results, false)
			}
			// Tambien cuenta como "hay total" la lista conservada entre aperturas (Vender/Compras):
			// onModalShow() baja busqueda_realizada pero el total y el paginado siguen siendo los de
			// esa lista, y mostrar 50 (lo que entra en la pagina) contradeciria al paginador.
			let hay_total = this.busqueda_realizada
				|| (!this.limpiar_resultados_de_busqueda && this.total_results > 0)
			if (hay_total && typeof this.total_results === 'number') {
				return texto_de_cantidad(this.total_results, this.total_es_minimo)
			}
			return this.results.length
		},
		/**
		 * Cuanto tardo la ultima busqueda, en segundos con dos decimales y coma decimal (es el
		 * separador de todo el sistema). Null cuando todavia no se busco nada: la lista precargada
		 * sale del store y no tiene tiempo de busqueda que mostrar.
		 */
		duracion_busqueda_texto() {
			if (!this.busqueda_realizada || this.duracion_busqueda_ms === null) {
				return null
			}
			return (this.duracion_busqueda_ms / 1000).toFixed(2).replace('.', ',') + ' s'
		},
		/**
		 * Icono del estado vacio segun el momento: lupa antes de buscar, informacion despues de una
		 * busqueda sin resultados.
		 */
		estado_icono() {
			if (!this.busqueda_realizada || this.estado_criterio.pendiente) {
				return 'icon-search'
			}
			return 'icon-info-o'
		},
		/**
		 * Título del estado vacío. Con texto pendiente avisa si la búsqueda está programada o
		 * espera el Enter; con el campo vacío pide que se escriba.
		 *
		 * El pendiente le gana tambien a «No se encontraron resultados»: si el usuario cambio el texto
		 * despues de una busqueda vacia, ese cartel habla de una busqueda que ya no es la que ve.
		 */
		estado_titulo() {
			if (this.estado_criterio.pendiente) {
				if (this.estado_criterio.automatica_pendiente) {
					return 'Buscando…'
				}
				return aviso_busqueda_pendiente(this.estado_criterio.texto, '')
			}
			if (!this.busqueda_realizada) {
				return TEXTO_BUSCADOR_VACIO
			}
			return 'No se encontraron resultados'
		},
		estado_detalle() {
			if (!this.busqueda_realizada || this.estado_criterio.pendiente) {
				return 'Buscamos por las propiedades tildadas en el filtro del buscador.'
			}
			return 'Proba con otras palabras, o revisa las propiedades tildadas en el filtro del buscador.'
		},
		/**
		 * Texto de la accion de teclado disponible, o null si no hay ninguna. Mismas condiciones
		 * que tenia el template antes de este prompt.
		 */
		estado_hint() {
			// Con texto nuevo sin buscar, el proximo Enter BUSCA (reset_ya_se_busco): ofrecer
			// «ENTER para crear» seria prometer lo que esa tecla no va a hacer.
			if (this.estado_criterio.pendiente) {
				return null
			}
			if (!this.busqueda_realizada || !this.query.length) {
				return null
			}
			if (this.prop && this.save_if_not_exist && this.show_afip_second_enter_hint) {
				return 'para consultar en AFIP / ARCA'
			}
			if (this.prop && this.save_if_not_exist) {
				return 'para crear ' + this.singular(this.model_name)
			}
			return null
		},
	},
	methods: {
		codigo_de_proveedor_de_compra(article) {
			if (!this.proveedor_de_compra) {
				return null
			}
			let relacion = (article.providers || []).find(provider => {
				return provider.id == this.proveedor_de_compra
			})
			if (relacion && relacion.pivot && relacion.pivot.provider_code) {
				return relacion.pivot.provider_code
			}
			return article.provider_id == this.proveedor_de_compra ? article.provider_code : null
		},
		valor_para_buscar(article, key) {
			if (!this.es_busqueda_de_compra || key !== 'provider_code') {
				return article[key] == null ? '' : '' + article[key]
			}
			if (this.proveedor_de_compra) {
				return '' + (this.codigo_de_proveedor_de_compra(article) || '')
			}
			return [article.provider_code || ''].concat((article.providers || []).map(provider => {
				return provider.pivot ? provider.pivot.provider_code || '' : ''
			})).join(' ')
		},
		/**
		 * Estado limpio cada vez que se abre el modal: todavia no se busco nada.
		 *
		 * 🔴 No toca this.results, y NO se puede agregar aca `this.results = this.preview_results`
		 * aunque parezca el lugar obvio. $bvModal.show() emite el evento `show` de forma SINCRONICA
		 * (bootstrap-vue 2.23.1: bv-modal.js:200-204 -> modal.js:697 -> modal.js:423), asi que este
		 * handler corre ANTES de que Vue le baje al modal el preview_results que el padre acaba de
		 * asignar en callSearchModal() de search/Index.vue: leeria el de la apertura anterior. Es
		 * exactamente la familia del informe 20260831-modales-que-abren-antes-de-que-baje-el-prop.md.
		 *
		 * Los resultados precargados entran por el watch de preview_results (mas arriba en este
		 * archivo), que es el mecanismo seguro para un dato que viaja por prop.
		 */
		onModalShow() {
			this.modal_visible = true
			// Al reabrir se vuelve a las sugerencias iniciales.
			this.viendo_todas = false
			this.busqueda_realizada = false
			// El buscador embebido nace de nuevo en esta apertura y vuelve a avisar su estado.
			this.estado_criterio = { texto: '', pendiente: false, automatica_pendiente: false }

			// 🔴 En esta apertura todavia no se busco nada, asi que el proximo Enter tiene que BUSCAR,
			// no seleccionar. Sin esta linea, ya_se_busco quedaba en true desde la apertura anterior
			// (arranca en true en data() y solo lo baja reset_ya_se_busco al tipear) y el primer Enter
			// caia en seleccionar_resultado(): con la lista precargada eso elige el primer modelo del
			// store, que no tiene nada que ver con lo que el usuario ve escrito en el input. Pasa
			// igual con filtros fijos guardados y el input vacio, donde buscar() del buscador general
			// emite igual (ver su guarda de criterio vacio).
			//
			// Hasta el 8/9/2026 esta explicacion agregaba que el criterio "sobrevive al cierre porque
			// el b-modal no es lazy y no se destruye". Eso es FALSO --ver el bloque de mas abajo, en
			// este mismo metodo--: el contenido se destruye en cada cierre. El input arranca con lo
			// que corresponda porque el modal se lo pasa en la prop criterio_inicial, no porque haya
			// sobrevivido.
			//
			// No rompe el atajo del doble Enter: primer Enter busca, segundo selecciona, que es el
			// diseño. Y con el input vacio y sin filtros fijos el buscador general ni siquiera emite.
			this.ya_se_busco = false

			// Nadie eligio nada todavia en esta apertura: si hay una fila resaltada es la que puso la
			// autoseleccion, no el usuario.
			this.seleccion_manual = false

			// 🔴 El paginado se resetea SOLO si la lista tambien se va. Vender y Compras conservan
			// `results` entre aperturas (limpiar_resultados_de_busqueda=false) para elegir un articulo
			// atras del otro sobre la misma busqueda; si aca se bajaba total_results/current_page a
			// cero, al reabrir quedaban 50 filas sin paginador ni contador (reporte de Lucas,
			// 22/11/2026). Las reglas estan en paginado_del_modal.js, con sus tests.
			const paginado = estado_de_paginado_al_abrir({
				conserva_resultados: !this.limpiar_resultados_de_busqueda,
				cantidad_resultados: this.results.length,
				total_results: this.total_results,
				current_page: this.current_page,
				total_pages: this.total_pages,
			})
			this.total_results = paginado.total_results
			this.current_page = paginado.current_page
			this.total_pages = paginado.total_pages
			if (paginado.total_results === 0) {
				// Sin paginado conservado tampoco hay bandera de tope ni lista completa sin conexion.
				this.total_es_minimo = false
				this.resultados_sin_conexion_completos = null
			}
			this.duracion_busqueda_ms = null
			this.busqueda_inicio_ms = null
			// Un criterio tipeado en una apertura anterior no debe ganarle a lo que traiga el padre
			// en esta apertura nueva (ver query_local en data()).
			this.query_local = null

			// El criterio con el que abre el input del modal NO se empuja desde aca: viaja como prop
			// criterio_inicial al buscador general, que nace de nuevo en cada apertura (ver el
			// comentario del template). Empujarlo aca seria imposible igual: `show` es sincronico y
			// en este punto el contenido del modal todavia no se renderizo.
			//
			//   ⚠️ Ojo con el informe 20260904-precarga-resultados-search-modal.md: afirma que "el
			//   b-modal no es lazy" y que por eso su contenido sobrevive al cierre. Es falso --lazy
			//   solo se consulta en la rama `static`, que este modal no usa-- y se dedujo sin abrir
			//   el archivo de bootstrap-vue. Verificado el 8/9/2026 contra el paquete instalado.
		},
		/**
		 * El modal termino de cerrarse: se libera la guarda que impide reabrirlo.
		 *
		 * Ver emitSetSelected para el motivo por el que la guarda existe y por que se baja aca y no
		 * con un temporizador.
		 */
		/**
		 * El buscador embebido informa qué texto falta buscar y si ya programó la búsqueda.
		 *
		 * @param {Object} estado { texto: String, pendiente: Boolean, automatica_pendiente: Boolean }
		 * @return {void}
		 */
		onEstadoCriterio(estado) {
			this.estado_criterio = {
				texto: estado && estado.texto ? estado.texto : '',
				pendiente: !!(estado && estado.pendiente),
				automatica_pendiente: !!(estado && estado.automatica_pendiente),
			}
		},
		/**
		 * Descarta la búsqueda automática al empezar el cierre, antes de que termine la transición.
		 * @returns {void}
		 */
		onModalHide() {
			if (this.$refs.buscador_general) {
				this.$refs.buscador_general.cancelar_busqueda_automatica()
			}
		},
		onModalHidden() {
			// Cerrar el modal editando las columnas guarda, igual que tocar "Listo".
			this.finish_columns_editing()
			this.modal_visible = false
			this.$emit('setNotShowModel', false)
			this.$emit('search-hidden')
		},
		/**
		 * El usuario toco el boton de limpiar del pill (icono de deshacer). El buscador general ya
		 * vacio su input y sus filtros; acá se limpia lo del modal y se vuelve al estado inicial.
		 */
		onLimpiarDesdeBuscadorGeneral() {
			this.viendo_todas = false
			// Invalida respuestas y autoselecciones que siguen en curso al limpiar.
			this.generacion_busqueda++
			this.loading = false
			this.searching = false
			this.ya_se_busco = false
			this.no_hacer_seleccion = false
			this.query = ''
			this.results = []
			this.total_results = 0
			this.total_es_minimo = false
			this.resultados_sin_conexion_completos = null
			this.current_page = null
			this.total_pages = null
			this.selected_index = -1
			this.busqueda_realizada = false
			this.seleccion_manual = false
			this.duracion_busqueda_ms = null
			this.busqueda_inicio_ms = null
			this.ultima_busqueda_buscador_general = null
			this.foco_en_input()
		},
		/**
		 * Boton «Ver todas»: muestra todos los models_to_search ordenados (nombre, desempate por id) y
		 * paginados en memoria. La pagina siguiente la resuelve setCurrentPage, que ya re-corta
		 * resultados_sin_conexion_completos sin ir a la API.
		 *
		 * No recibe parametros ni devuelve nada; no muta models_to_search.
		 */
		ver_todas() {
			// Invalida busquedas y autoselecciones en vuelo (mismo criterio que onLimpiarDesdeBuscadorGeneral).
			this.generacion_busqueda++
			this.loading = false
			this.searching = false
			this.viendo_todas = true
			this.busqueda_realizada = false
			this.ya_se_busco = false
			this.seleccion_manual = false
			this.total_es_minimo = false
			this.duracion_busqueda_ms = null
			// Lista completa ya ordenada y sin repetidos.
			let lista_completa = lista_para_ver_todas(
				this.models_to_search,
				(this.prop_to_filter && this.prop_to_filter.key) || 'name'
			)
			this.resultados_sin_conexion_completos = lista_completa
			this.total_results = lista_completa.length
			this.total_pages = total_de_paginas(lista_completa.length, this.per_page)
			this.current_page = 1
			this.results = pagina_de_resultados(lista_completa, 1, this.per_page)
			this.setFirstSelectedRow()
			this.foco_en_input()
		},
		getModelSearchProperties() {
			return this.propsToShowInSearchModal(this.model_name)
		},
		/**
		 * Propiedades que el consumidor (o el modelo) declara para la tabla de resultados. Son las
		 * que arrancan visibles cuando el usuario todavia no configuro nada, y mandan sobre la
		 * definicion del modelo porque pueden traer texto, function o ancho propios.
		 *
		 * @returns {Array}
		 */
		getDeclaredSearchProperties() {
			if (this.props_to_show) {
				return this.props_to_show
			}
			return this.getModelSearchProperties()
		},
		/**
		 * Universo completo de propiedades del modelo, el mismo que ofrece el listado.
		 *
		 * Existe porque hasta el 13/8/2026 la configuracion de "Propiedades en resultados de
		 * busqueda" solo listaba las props declaradas en `belongs_to_many.props_to_show` del modelo
		 * padre (en Compras eran 5), y el usuario no tenia forma de mostrar ninguna otra propiedad
		 * del articulo. Lo declarado ahora define la visibilidad por defecto, no el universo.
		 *
		 * Se descartan las props que no son columnas: separadores de grupo, botones y relaciones.
		 *
		 * @returns {Array}
		 */
		getAllModelProperties() {
			let props
			try {
				props = this.modelPropertiesFromName(this.model_name)
			} catch (error) {
				return []
			}
			props = props.filter(prop => {
				return prop
					&& typeof prop.group_title == 'undefined'
					&& typeof prop.no_mostrar_nunca == 'undefined'
					&& typeof prop.key != 'undefined'
					&& prop.key !== null
					&& prop.key !== ''
					&& !prop.button
					&& prop.type != 'button'
					// Las relaciones se declaran con las claves has_many / belongs_to_many, NO con
					// type: ningun modelo del sistema usa type: 'has_many'. Filtrar por type era
					// filtrar nada, y el selector terminaba ofreciendo columnas como "Descripciones"
					// u "Ofertas para VENDER", que el buscador ni siquiera trae.
					&& !prop.has_many
					&& !prop.belongs_to_many
			})
			return this.check_extencions(props)
		},
		/**
		 * Visibilidad por defecto de una propiedad en los resultados de busqueda.
		 *
		 * `default_hidden_in_search` lo marca getBaseSearchProperties() sobre las props que entran
		 * solo para poder elegirse: estan disponibles en la configuracion, pero apagadas, para que
		 * la tabla de resultados siga viendose igual que antes hasta que el usuario decida otra cosa.
		 *
		 * @param {Object} prop
		 * @returns {Boolean}
		 */
		defaultVisibleInSearch(prop) {
			if (prop.default_hidden_in_search) {
				return false
			}
			return typeof prop.not_show == 'undefined' ? true : !prop.not_show
		},
		appendSearchModalExtraProperties(base_properties) {
			const merged = (base_properties || []).filter(prop => prop && prop.key)
			const key_to_index = {}
			merged.forEach((prop, index) => {
				key_to_index[prop.key] = index
			})
			;(this.search_modal_extra_properties || []).forEach(extra => {
				if (!extra || !extra.key) {
					return
				}
				if (typeof key_to_index[extra.key] != 'undefined') {
					const index = key_to_index[extra.key]
					// Una prop declarada como extra por el consumidor es siempre una prop pedida:
					// aunque el modelo la haya aportado apagada, aca se prende.
					merged[index] = { ...merged[index], ...extra, default_hidden_in_search: false }
				} else {
					key_to_index[extra.key] = merged.length
					merged.push(extra)
				}
			})
			return merged
		},
		/**
		 * Si la prop es un slot del formulario sin dato que mostrar en una columna (editor propio de la ficha, como
		 * Equivalencias o Vehículos compatibles): `not_show_on_table` y sin `type`. Las `not_show_on_table` CON `type`
		 * (descripciones con formato, selects) se dibujan con dato en la tabla de resultados y no entran acá.
		 *
		 * @param {Object} prop
		 * @returns {Boolean}
		 */
		isFormSlotWithoutData(prop) {
			return !!prop.not_show_on_table && typeof prop.type == 'undefined'
		},
		/**
		 * Si el consumidor pidió la prop a propósito (`props_to_show` o `search_modal_extra_properties`): lo pedido
		 * explícitamente no se saca.
		 *
		 * @param {String} key
		 * @returns {Boolean}
		 */
		isExplicitSearchProperty(key) {
			const explicit = (this.props_to_show || []).concat(this.search_modal_extra_properties || [])
			return explicit.some(prop => prop && prop.key === key)
		},
		/**
		 * Grupos de la ficha del modelo buscado (los mismos del listado), para organizar la lista de columnas en
		 * tarjetas. Las propiedades que el modelo no tiene (extras del consumidor) caen en "Datos generales"; un
		 * modelo sin grupos da null para todo (una sola tarjeta sin título).
		 *
		 * @returns {{group_of_key: Function}}
		 */
		getSearchPropertyGroups() {
			// require perezoso (como hace el propio helper con los modelos): el helper arrastra los generals de la app y
			// no hace falta cargarlo hasta que se abre la configuración de columnas.
			const { build_property_group_resolver } = require('@/common-vue/helpers/column_preferences_helper')
			let model_properties = []
			try {
				model_properties = this.modelPropertiesFromName(this.model_name)
			} catch (error) {
				model_properties = []
			}
			return build_property_group_resolver(model_properties, entries => this.check_extencions(entries))
		},
		getBaseSearchProperties() {
			/* Primero lo declarado, en su orden: es lo que se ve por defecto en los resultados. */
			const merged = []
			const key_to_index = {}
			;(this.getDeclaredSearchProperties() || []).forEach(prop => {
				if (!prop || !prop.key || typeof key_to_index[prop.key] != 'undefined') {
					return
				}
				key_to_index[prop.key] = merged.length
				merged.push(prop)
			})

			/*
			 * Despues el resto del modelo, disponible para elegir pero apagado.
			 *
			 * Si la propiedad ya venia declarada NO se toca: la declaracion del modelo padre puede
			 * omitir a proposito cosas que si estan en el modelo relacionado (una `function` de
			 * display, un `not_show`, un `type` distinto), y mezclarlas cambiaria como se dibuja
			 * una columna que hoy se ve bien.
			 */
			this.getAllModelProperties().forEach(model_prop => {
				if (typeof key_to_index[model_prop.key] != 'undefined') {
					return
				}
				key_to_index[model_prop.key] = merged.length
				merged.push({ ...model_prop, default_hidden_in_search: true })
			})

			const omit = this.search_modal_omit_property_keys || []
			const filtered = merged.filter(prop => {
				if (!prop || !prop.key || omit.includes(prop.key)) {
					return false
				}
				return !this.isFormSlotWithoutData(prop) || this.isExplicitSearchProperty(prop.key)
			})

			return this.appendSearchModalExtraProperties(filtered)
		},
		openColumnsConfig() {
			this.buildSearchConfigRows()
			this.$bvModal.show(this.modal_id + '-columns-config')
		},
		/**
		 * Ancho por defecto de una columna de resultados.
		 *
		 * Delega en el helper compartido: antes este metodo repetia la cuenta pero sin el caso de
		 * las columnas angostas (id, num), asi que el selector mostraba 100 px y la tabla dibujaba
		 * 200 para la misma columna, y el primer "Listo" guardaba el 100 que el usuario nunca eligio.
		 *
		 * @param {Object} prop
		 * @returns {Number}
		 */
		search_modal_default_width(prop) {
			/*
				Ancho propio del MODAL DE BUSQUEDA (opt-in con `search_modal_width` en la prop).
				`table_width` no sirve para esto: lo leen tambien la tabla del ABM y las demas, asi
				que achicar una columna para que entre en el modal de un telefono la achicaria
				tambien en el listado. Sin la clave, todo sigue como antes. Primer uso: el modal de
				combos de Vender (Nombre, Precio y Stock tienen que entrar juntos en 325 px).
			*/
			if (prop && Number(prop.search_modal_width) > 0) {
				return Number(prop.search_modal_width)
			}
			return default_column_width_for_property(prop)
		},
		buildSearchConfigRows() {
			const base_properties = this.getBaseSearchProperties()
				.filter(prop => prop && prop.key)
			const groups = this.getSearchPropertyGroups()
			const defaults = base_properties.map((prop, index) => {
				// Grupo de la ficha (sólo interfaz: no se guarda). Puede ser null si el modelo no tiene grupos.
				const group = groups.group_of_key(prop.key)
				return {
					key: prop.key,
					label: this.propText(prop),
					visible: this.defaultVisibleInSearch(prop),
					order: index,
					width: this.search_modal_default_width(prop),
					wrap_content: !!prop.table_wrap_content,
					property_group: group ? group.label : null,
					property_group_order: group ? group.order : null,
				}
			})
			this.search_config_rows = this.normalizeSearchPreferenceRows(this.search_preference_columns, defaults)
		},
		normalizeSearchPreferenceRows(rows, defaults) {
			const defaults_by_key = {}
			defaults.forEach(item => {
				defaults_by_key[item.key] = item
			})

			let normalized = []
			if (rows && rows.length) {
				normalized = rows
					.filter(item => item && item.key && defaults_by_key[item.key])
					.sort((a, b) => Number(a.order) - Number(b.order))
					.map((item, index) => ({
						key: item.key,
						label: defaults_by_key[item.key].label,
						visible: !!item.visible,
						order: index,
						width: item.width || defaults_by_key[item.key].width || fallback_column_width_px(item.key),
						wrap_content: !!item.wrap_content,
						// El grupo sale siempre del modelo, no de lo guardado.
						property_group: defaults_by_key[item.key].property_group,
						property_group_order: defaults_by_key[item.key].property_group_order,
					}))
			}

			defaults.forEach(default_item => {
				const exists = normalized.find(item => item.key == default_item.key)
				if (!exists) {
					normalized.push({
						...default_item,
						order: normalized.length,
					})
				}
			})

			return normalized
		},
		applySearchPreferenceToProperties(base_properties) {
			const defaults = base_properties
				.filter(prop => prop && prop.key)
				.map((prop, index) => ({
					key: prop.key,
					label: this.propText(prop),
					visible: this.defaultVisibleInSearch(prop),
					order: index,
					width: this.search_modal_default_width(prop),
					wrap_content: !!prop.table_wrap_content,
				}))

			const rows = this.normalizeSearchPreferenceRows(this.search_preference_columns, defaults)
			return this.searchRowsToProperties(rows, base_properties)
		},
		/**
		 * Convierte filas de preferencia (visibles, ordenadas, con ancho y salto de linea) en las
		 * propiedades que dibuja la tabla de resultados.
		 *
		 * @param {Array} rows Filas normalizadas ({key, visible, order, width, wrap_content}).
		 * @param {Array} base_properties Propiedades base de la busqueda.
		 * @returns {Array} Propiedades de la tabla, en el orden de las filas.
		 */
		searchRowsToProperties(rows, base_properties) {
			const by_key = {}
			base_properties.forEach(prop => {
				if (prop && prop.key) {
					by_key[prop.key] = prop
				}
			})
			return rows
				.filter(row => row.visible)
				.sort((a, b) => Number(a.order) - Number(b.order))
				.map(row => {
					const base = by_key[row.key]
					if (!base) {
						return null
					}
					return {
						...base,
						not_show: false,
						table_width: row.width || fallback_column_width_px(row.key),
						table_wrap_content: !!row.wrap_content,
					}
				})
				.filter(Boolean)
		},
		async loadSearchColumnsPreference() {
			const store_rows = this.tableColumnPreferenceColumnsFromStore(this.model_name, this.search_preference_type)
			if (store_rows && store_rows.length) {
				this.search_preference_columns = store_rows
				return
			}
			try {
				const res = await this.$api.get('table-column-preference/' + this.model_name + '/' + this.search_preference_type)
				if (res.data && res.data.model && Array.isArray(res.data.model.columns)) {
					this.search_preference_columns = res.data.model.columns
				} else {
					this.search_preference_columns = []
				}
			} catch (error) {
				this.search_preference_columns = []
			}
		},
		/**
		 * Claves que esta preferencia tiene derecho a guardar.
		 *
		 * La preferencia de busqueda se guarda por MODELO (`table-column-preference/article/search`),
		 * asi que la comparten todos los buscadores del mismo modelo: el de Compras, el de Vender, el
		 * de movimientos de deposito. Desde que el selector ofrece TODAS las propiedades del modelo,
		 * guardar la lista entera significaria escribir `visible: false` para las ~75 propiedades que
		 * este consumidor no declara, y esos false apagarian columnas en los otros buscadores, que si
		 * las declaran. Por eso solo se persiste lo que este consumidor declara, lo que el usuario
		 * dejo prendido, y lo que ya estaba guardado de antes: el resto simplemente no existe en la
		 * preferencia y cada buscador le sigue aplicando su propio default.
		 *
		 * @returns {Object} Mapa key -> true.
		 */
		savableSearchPreferenceKeys() {
			const keys = {}
			;(this.getDeclaredSearchProperties() || []).forEach(prop => {
				if (prop && prop.key) {
					keys[prop.key] = true
				}
			})
			;(this.search_modal_extra_properties || []).forEach(prop => {
				if (prop && prop.key) {
					keys[prop.key] = true
				}
			})
			;(this.search_preference_columns || []).forEach(row => {
				if (row && row.key) {
					keys[row.key] = true
				}
			})
			return keys
		},
		/**
		 * Guarda las filas de columnas de la busqueda: mismo PUT de siempre, y sólo las claves que este
		 * consumidor tiene derecho a guardar (ver savableSearchPreferenceKeys).
		 *
		 * @param {Array} rows Filas de la configuracion ({key, visible, order, width, wrap_content, ...}).
		 * @returns {Promise<boolean>} true si se guardo; false si fallo (ya avisó con un toast).
		 */
		save_search_rows(rows) {
			let self = this
			const savable_keys = this.savableSearchPreferenceKeys()
			const rows_to_save = rows
				.filter(row => row.key)
				.filter(row => row.visible || savable_keys[row.key])
				.map((row, index) => ({
					key: row.key,
					visible: !!row.visible,
					order: index,
					width: row.width ? Number(row.width) : null,
					wrap_content: !!row.wrap_content,
				}))
			this.$store.commit('auth/setMessage', 'Guardando')
			this.$store.commit('auth/setLoading', true)
			return this.$api.put('table-column-preference/' + this.model_name + '/' + this.search_preference_type, {
				columns: rows_to_save,
			})
			.then(function () {
				self.search_preference_columns = rows_to_save
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.success('Configuracion de busqueda guardada')
				self.$store.dispatch('table_column_preference/getModels')
				return true
			})
			.catch(function () {
				self.$store.commit('auth/setLoading', false)
				self.$store.commit('auth/setMessage', '')
				self.$toast.error('No se pudo guardar la configuracion de busqueda')
				return false
			})
		},
		/**
		 * "Listo" del modal anidado de columnas: guarda y, si salió bien, lo cierra.
		 *
		 * @returns {Promise<void>}
		 */
		saveSearchColumnsPreference() {
			let self = this
			return this.save_search_rows(this.search_config_rows)
			.then(function (saved) {
				if (saved) {
					self.$bvModal.hide(self.modal_id + '-columns-config')
				}
			})
		},
		/**
		 * Boton de columnas: con resultados en pantalla (y fuera de un telefono) edita las columnas
		 * directamente sobre la tabla; editando, guarda y sale; si no, abre el modal anidado de siempre.
		 *
		 * @returns {void}
		 */
		toggle_columns_editing() {
			const action = choose_button_action({
				editing: this.column_editing,
				table_available: !this.loading && this.results.length > 0,
				is_mobile: !!this.is_mobile,
			})
			if (action === 'finish') {
				this.finish_columns_editing()
			} else if (action === 'start') {
				this.buildSearchConfigRows()
				this.column_editing_initial_rows = JSON.parse(JSON.stringify(this.search_config_rows))
				this.column_editing = true
			} else {
				this.openColumnsConfig()
			}
		},
		/**
		 * Sale de la edicion de columnas: si algo cambio lo guarda; si no, no hay PUT.
		 *
		 * @returns {Promise<void>|void}
		 */
		finish_columns_editing() {
			if (!this.column_editing) {
				return
			}
			const rows = this.search_config_rows
			const initial_rows = this.column_editing_initial_rows
			this.column_editing = false
			this.column_editing_initial_rows = []
			if (!rows_changed(initial_rows, rows)) {
				return
			}
			return this.save_search_rows(rows)
		},
		/**
		 * La tabla avisa filas nuevas durante la edicion (soltar, alternar salto, soltar el borde).
		 *
		 * @param {Array} rows Filas nuevas.
		 * @returns {void}
		 */
		on_column_editing_rows_change(rows) {
			this.search_config_rows = rows
		},
		/**
		 * El usuario eligio otra pagina en el paginador.
		 *
		 * Contra la API se vuelve a buscar (search(true) toma el criterio de la ultima busqueda). Sin
		 * conexion la lista completa ya esta en memoria: se re-corta la pagina sin volver a filtrar.
		 *
		 * @param {Number} page Pagina elegida, desde 1.
		 * @return {void}
		 */
		setCurrentPage(page) {
			this.current_page = page 
			if (this.resultados_sin_conexion_completos !== null) {
				this.mostrar_pagina_sin_conexion()
				this.foco_en_input()
				return
			}
			this.search(true)
			this.foco_en_input()
		},
		/**
		 * Muestra en `results` la pagina current_page de la lista completa de la busqueda sin
		 * conexion. La seleccion con flechas/Enter/clic opera sobre lo visible, asi que se vuelve a
		 * marcar la primera fila como en cualquier lista nueva.
		 *
		 * @return {void}
		 */
		mostrar_pagina_sin_conexion() {
			this.results = pagina_de_resultados(
				this.resultados_sin_conexion_completos,
				this.current_page,
				this.per_page
			)
			this.setFirstSelectedRow()
			this.seleccion_manual = false
		},
		foco_en_input() {
			let input_name = this._id+'-search-modal-input'
			let input = document.getElementById(input_name)
			
			if (input) {

				setTimeout(() => {
					input.focus()
				}, 500)
			}
		},
		callSearchModal() {
			this.$emit('callSearchModal')
		},
		callSearch(e) {
			if (e.key != 'ArrowDown' && e.key != 'ArrowUp' && e.key != 'Enter') {
				this.loading = true 
				this.esperando = false 
				if (this.interval) {
		            window.clearInterval(this.interval)
					this.interval = null
				}
				// Sin minimo de caracteres (Lucas, 23/7/2026): antes exigia str_limint. Este
				// metodo hoy no lo llama nadie desde el template (quedo de antes del buscador
				// general embebido, ver comentario de onBuscarDesdeBuscadorGeneral); se actualiza
				// igual para no dejar escrita una regla que ya no rige.
				if (this.query.length > 0) {
					this.waiting_time = 1
					this.interval = window.setInterval(() => {
						if (this.waiting_time == 0) {
		                    window.clearInterval(this.interval)
							this.search()
						} else {
							this.waiting_time--
						}		
					}, 500)
				} else {
					// console.log('VIENE POR ACA')
					// this.esperando = true 
					// setTimeout(() => {
					// 	if (this.esperando && this.query.length) {
					// 		this.search(true)
					// 	} else {
					// 		console.log('paso el tiempo pero esperando ya estaba en false')
					// 	}
					// }, 2000)
					this.loading = false 
				}
			}
		},
		/**
		 * Ejecuta la búsqueda actual. Un criterio nuevo de la búsqueda automática puede reemplazar
		 * a uno anterior que todavía está en curso.
		 *
		 * @param {Boolean} from_pagination Si se mantiene el criterio de la última búsqueda.
		 * @param {String|null} origen_nuevo_criterio Origen cuando se adelanta o ejecuta una búsqueda programada.
		 * @returns {void}
		 */
		search(from_pagination = false, origen_nuevo_criterio = null) {
			// Una busqueda por nombre sale de «Ver todas» y sigue el flujo de siempre.
			this.viendo_todas = false
			console.log('BUSCANDO, str_limint: '+this.str_limint)
			this.results = []

			if (this.loading && !origen_nuevo_criterio) {
				this.$toast.error('Espere a que finalice la busqueda, por favor')
				return
			}

			// Una respuesta anterior puede haber llegado mientras se esperaba el texto nuevo.
			// Sólo una búsqueda exitosa de ese texto habilita elegir, crear o consultar por Enter.
			if (origen_nuevo_criterio) {
				this.ya_se_busco = false
				this.seleccion_manual = false
			}

			// Comparar solo el proveedor no alcanza: A → B → A puede dejar una respuesta vieja de A en vuelo.
			let generacion_de_esta_busqueda = ++this.generacion_busqueda
			this.no_hacer_seleccion = false

			// Sin minimo de caracteres (Lucas, 23/7/2026). Se busca con lo que haya: alcanza con que
			// exista criterio de texto, o con que el buscador general haya mandado filtros fijos
			// (extra_filters), que es la busqueda "solo por categoria" del grupo 179. El filtrado
			// offline si necesita texto: filtra en memoria comparando strings, no puede aplicar filtros.
			// Al paginar, el criterio es el de la ULTIMA busqueda (la de la lista que se ve), no lo que
			// diga hoy el input: despues de reabrir el modal puede estar vacio o distinto, y sin esto la
			// pagina 2 no buscaba o buscaba otra cosa (el cuerpo del POST ya usa query_value de la
			// ultima busqueda).
			let criterio = criterio_para_buscar({
				from_pagination: from_pagination,
				query: '' + this.search_text,
				query_value_ultima_busqueda: this.ultima_busqueda_buscador_general
					? this.ultima_busqueda_buscador_general.query_value
					: null,
			})
			let tiene_texto = ('' + criterio).trim().length > 0
			let tiene_filtros_fijos = !!(
				this.ultima_busqueda_buscador_general
				&& this.ultima_busqueda_buscador_general.extra_filters
				&& this.ultima_busqueda_buscador_general.extra_filters.length
			)

			// Si queda sólo un atajo sin conexión, avisa sin ejecutar una búsqueda de todo el catálogo.
			const usa_api = (tiene_texto || tiene_filtros_fijos) && this.searchFromApi()
			if (!tiene_texto && tiene_filtros_fijos && !usa_api
				&& typeof this.ultima_busqueda_buscador_general.raw_query_value === 'string') {
				this.avisar_filtros_sin_conexion()
			}

			if (tiene_texto || (tiene_filtros_fijos && usa_api)) {
				this.loading = true
				let _results = []
				this.searching = true

				// Arranca el cronometro que cierra finishSearch(). Va aca adentro y no arriba del if
				// para que una llamada que no llega a buscar nada no deje sellado un inicio que
				// despues se leeria como la duracion de la busqueda siguiente.
				this.busqueda_inicio_ms = Date.now()

				if (origen_nuevo_criterio !== 'automatico') {
					this.foco_en_input()
				}

				if (usa_api) {
					console.log('enviando api')

					if (!from_pagination || typeof from_pagination == 'object') {
						this.current_page = 1
					}

					// Valvula de escape (tarea 3, prompt 08 del grupo 179): si el consumidor declaro
					// su propia route_to_search y NO declaro contexto, se sigue respetando esa ruta
					// vieja tal cual (ej: road_map, production_batch, pedido a proveedor/receta que
					// todavia no migraron). En cualquier otro caso se va por global-search.
					let route
					let info

					if (this.usa_route_to_search_propio) {
						route = this.prop.route_to_search+'?page='+this.current_page
						info = this.get_info_param()
					} else {
						route = 'global-search/'+this.model_name+'?page='+this.current_page
						info = this.get_global_search_info_param()
					}

					if (this.props_to_send_to_api) {
						this.props_to_send_to_api.forEach(prop_to_send => {
							info[prop_to_send.key] = prop_to_send.value
							// route += '?'+prop_to_send.key+'='+prop_to_send.value
						})
					}

					if (this.function_props_to_send_to_api) {
						
						info = this[this.function_props_to_send_to_api](info)

					}

					this.$api.post(route, info)
					.then(res => {
						if (generacion_de_esta_busqueda !== this.generacion_busqueda) {
							return
						}
						
						let response = res.data.models 
						if (!res.data.models) {
							response = res.data
						}

						console.log('response')
						console.log(response)

						// También deriva el código con una API anterior que todavía ignore provider_id.
						this.results = this.es_busqueda_de_compra ? response.data.map(model => {
							return Object.assign({}, model, { provider_code: this.codigo_de_proveedor_de_compra(model) })
						}) : response.data
						this.total_pages = response.last_page
						this.total_results = response.total
						// La API acota el conteo en criterios muy cortos (solo contexto Vender); si la clave no
						// viene (API anterior u otro modelo) el total es exacto.
						this.total_es_minimo = res.data.total_es_minimo === true
						this.resultados_sin_conexion_completos = null

						this.finishSearch()
					})
					.catch(err => {
						if (generacion_de_esta_busqueda !== this.generacion_busqueda) {
							return
						}
						this.loading = false
						console.log(err)
						this.$toast.error('Error al buscar')
						this.$toast.error(err)
					})
				} else {
					// Offline con filtros fijos configurados (tarea 3, prompt 08 del grupo 179): los
					// filtros fijos del buscador general no se aplican al filtrado en memoria, se
					// avisa una sola vez y se sigue filtrando por texto como siempre.
					if (tiene_filtros_fijos) {
						this.avisar_filtros_sin_conexion()
					}

					// Resultados del catálogo cargado en memoria, sin repetir el mismo artículo.
					const results = []
					if (this.search_function) {
						const self = this
						return Promise.resolve()
						.then(function run_local_search() {
							return self[self.search_function](criterio)
						})
						.then(function accept_local_results(results) {
							self.finish_offline_search(results, generacion_de_esta_busqueda)
						})
						.catch(function show_local_search_error(error) {
							if (generacion_de_esta_busqueda !== self.generacion_busqueda) {
								return
							}
							self.loading = false
							self.searching = false
							console.log(error)
							self.$toast.error('Error al buscar')
						})
					} else {

						let models_to_search = this.models_to_search
						
						console.log('models_to_search')
						console.log(models_to_search)

						_results = models_to_search.filter(model => {

							let value = this.valor_para_buscar(model, this.prop_to_filter.key)
							let query_array = criterio.toLowerCase().split(' ')

							let coincide = query_array.every((palabra) =>
								value.toLowerCase().includes(palabra)
							)

							if (this.props_to_filter.length && !coincide) {
								this.props_to_filter.forEach(prop_to_filter => {
									if (!coincide) {
										value = this.valor_para_buscar(model, prop_to_filter)
										coincide = query_array.every((palabra) =>
											value.toLowerCase().includes(palabra)
										)
										// coincide = value && value.toLowerCase().includes(this.query.toLowerCase())
									}
								})
							}

							if (this.props_extras.length) {

								this.props_extras.forEach(prop_extra => {

									console.log('tiene que tener '+prop_extra.key+' igual a '+prop_extra.value)

									if (model[prop_extra.key]
										&& model[prop_extra.key] != prop_extra.value) {

										coincide = false  
									}
								})
							}

							
							return coincide
						})
						
						console.log('resultados:')
						console.log(_results)

						// Eliminar duplicados por ID (en el nuevo array resultante)
						const seen_ids = new Set()

						_results.forEach(item => {
						    if (!seen_ids.has(item.id)) {
						    	console.log('agregando item no repetido:')
						    	console.log(item)
						        seen_ids.add(item.id)
						        results.push(item)
						    } else {
						    	console.log('ya estaba el item:')
						    	console.log(item)
						    }
						})
					}
					

					this.finish_offline_search(results, generacion_de_esta_busqueda)
				}
			} else {
				// Sin criterio y sin filtros: no se busca y no se molesta con un toast rojo. El modal
				// muestra el estado "Escribí qué querés buscar" (prompt 02 de este grupo).
				this.results = []
				this.total_results = 0
				this.total_es_minimo = false
				this.resultados_sin_conexion_completos = null
				this.loading = false
			}
		},
		/**
		 * Publica y pagina los resultados locales si la búsqueda sigue vigente.
		 *
		 * @param {Array} results Artículos o modelos encontrados en memoria.
		 * @param {Number} generation Identificador para descartar resultados anteriores.
		 * @returns {void}
		 */
		finish_offline_search(results, generation) {
			if (generation !== this.generacion_busqueda) {
				return
			}
			this.results = this.es_busqueda_de_compra ? results.map(model => {
				return Object.assign({}, model, { provider_code: this.codigo_de_proveedor_de_compra(model) })
			}) : results

			// Conserva la lista ordenada completa para recorrer páginas sin filtrar de nuevo.
			this.orderAlpabethic()
			this.resultados_sin_conexion_completos = this.results.slice()
			this.total_results = this.resultados_sin_conexion_completos.length
			this.total_es_minimo = false
			this.total_pages = total_de_paginas(this.total_results, this.per_page)
			this.current_page = 1
			this.results = pagina_de_resultados(this.resultados_sin_conexion_completos, 1, this.per_page)
			this.finishSearch()
		},
		get_info_param() {
			let info = {
				query_value: this.query,
			}

			// Recetas y Balanza conservan su ruta y el contrato anterior cuando no se usan atajos.
			const last_search = this.ultima_busqueda_buscador_general
			if (this.supports_fixed_filter_shortcuts && last_search && typeof last_search.raw_query_value === 'string') {
				info.query_value = last_search.query_value
				info.extra_filters = last_search.extra_filters
			}

			let props_to_filter = []

			if (this.props_to_filter.length) {
				this.props_to_filter.forEach(prop_to_filter => {
					props_to_filter.push(prop_to_filter)
				})
			} else {
				props_to_filter.push(this.prop_to_filter.key)
			}

			info.props_to_filter = props_to_filter

			if (this.prop && this.prop.depends_on) {
				info.depends_on_key = this.prop.depends_on
				info.depends_on_value = this.model[this.prop.depends_on]
			}

			return info
		},
		/**
		 * Arma el cuerpo del POST para global-search (tarea 3, prompt 08 del grupo 179): toma el
		 * ultimo payload emitido por el buscador general embebido (props/relaciones tildadas,
		 * conector, extra_filters) y le suma contexto, per_page y depends_on. Fallback obligatorio:
		 * si el buscador general no mando ninguna prop (usuario sin configuracion guardada, o
		 * modelo sin props buscables), usa props_to_filter para nunca mandar una busqueda sin
		 * ninguna propiedad.
		 *
		 * @returns {Object}
		 */
		get_global_search_info_param() {
			let buscador_payload = this.ultima_busqueda_buscador_general || {}

			let props = buscador_payload.props

			if (!props || !props.length) {
				props = []
				if (this.props_to_filter && this.props_to_filter.length) {
					this.props_to_filter.forEach(prop_to_filter => {
						props.push(prop_to_filter)
					})
				} else if (this.prop_to_filter) {
					props.push(this.prop_to_filter.key)
				}
			}

			let info = {
				query_value: typeof buscador_payload.query_value != 'undefined' ? buscador_payload.query_value : this.query,
				props: props,
				relation_props: buscador_payload.relation_props || [],
				// Conector a nivel modelo ('or'/'and'), ver buscador-general/Index.vue.
				conector: buscador_payload.conector || 'or',
				extra_filters: buscador_payload.extra_filters || [],
				per_page: this.per_page,
			}

			// Contexto del modulo (tarea 3/4): solo se manda cuando el consumidor lo declaro.
			if (this.contexto) {
				info.contexto = this.contexto
			}
			if (this.es_busqueda_de_compra) {
				info.contexto = 'provider_order'
				info.provider_id = this.proveedor_de_compra || null
			}

			if (this.prop && this.prop.depends_on) {
				info.depends_on_key = this.prop.depends_on
				info.depends_on_value = this.model[this.prop.depends_on]
			}

			return info
		},
		searchFromApi() {
			// El catálogo descargado puede no incluir los códigos de todos los proveedores.
			if (this.es_busqueda_de_compra && this.$store.state.auth.online) {
				return true
			}
			// Sólo la API aplica los atajos, aun si el formulario suele usar un catálogo cacheado.
			const last_search = this.ultima_busqueda_buscador_general
			if (this.supports_fixed_filter_shortcuts && this.$store.state.auth.online
				&& last_search && typeof last_search.raw_query_value === 'string') {
				return true
			}
			if (this.search_from_api) {
				return true
			}
			if (this.prop && this.prop.search_from_api_function) {
				return this[this.prop.search_from_api_function]()
			}
			if (this.prop && (this.prop.search_from_api || this.prop.search_depends_on_from_api)) {
				return true 
			}
			if (this.is_mobile && !this.downloadOnMobile(this.model_name) && !this.$store.state[this.model_name].models.length) {
				return true 
			}
			if (this.$store.state[this.model_name].loading) {
				return true 
			}
			return false
		},
		/**
		 * Informa una vez por modal que la búsqueda en memoria sólo aplica el texto libre.
		 *
		 * @returns {void}
		 */
		avisar_filtros_sin_conexion() {
			if (!this.aviso_filtros_offline_mostrado) {
				this.$toast.info('Los filtros no se aplican sin conexión')
				this.aviso_filtros_offline_mostrado = true
			}
		},
		finishSearch() {
			console.log('finishSearch')
			this.orderAlpabethic()
			this.searching = false
			this.interval = null
			this.loading = false
			this.setFirstSelectedRow()
			this.ya_se_busco = true
			this.busqueda_realizada = true

			// La busqueda trajo una lista nueva y setFirstSelectedRow() vuelve a poner el indice en la
			// primera fila: esa fila la puso la autoseleccion, no el usuario. Si esto quedara en true,
			// el Enter del atajo de doble Enter seguiria seleccionando igual (ya_se_busco tambien esta
			// en true), pero por el motivo equivocado.
			this.seleccion_manual = false

			// Cierra el cronometro que abrio search(). El null es para el caso en que finishSearch()
			// se llame sin haber pasado por search() -- hoy no pasa, pero el texto de la duracion se
			// esconde solo en vez de mostrar un numero inventado.
			if (this.busqueda_inicio_ms === null) {
				this.duracion_busqueda_ms = null
				return
			}
			this.duracion_busqueda_ms = Date.now() - this.busqueda_inicio_ms
		},
		/**
		 * Ordena los resultados alfabeticamente por la propiedad de filtro.
		 *
		 * 🔴 Los parentesis de abajo son el arreglo, no un detalle de estilo. Estaba escrito
		 * `a[key]+''.localeCompare(b[key])`, y por precedencia de operadores eso NO es
		 * "(a[key]+'').localeCompare(...)": primero se evalua `''.localeCompare(b[key])`, que da
		 * -1, y despues se concatena con a[key]. O sea que el comparador devolvia un string tipo
		 * "Martillo acero-1"; sort() lo convierte a numero, da NaN, lo trata como 0 y NO REORDENA
		 * NADA. La lista quedaba en el orden en que la mando la API.
		 *
		 * Se veia asi: buscando "Martillo" con dos articulos que empiezan igual --"Martillo acero"
		 * (id 1) y "Martillo" (id 10)-- el primer resultado era "Martillo acero", el mas largo,
		 * porque venia primero por id. Quien busca el nombre exacto y toca el primer resultado se
		 * lleva otro articulo.
		 *
		 * Las dos puntas se fuerzan a string: un valor null o un numero no tienen localeCompare y
		 * romperian el sort entero.
		 */
		orderAlpabethic() {
			// Filas que la API agrega como equivalentes de otro resultado (opt-in de Vender con Autopartes): no
			// entran al orden alfabético, se reinsertan debajo de su original.
			const equivalentes = this.results.filter(fila => fila && fila.equivalente_de)

			if (this.prop_to_filter && this.prop_to_filter.key) {

				let key = this.prop_to_filter.key

				const directas = equivalentes.length ? this.results.filter(fila => !(fila && fila.equivalente_de)) : this.results

				this.results = directas.sort((a, b) => {
					return (a[key] + '').localeCompare(b[key] + '')
				})
			}

			if (equivalentes.length) {
				this.results = this.agrupar_equivalentes(this.results.filter(fila => !(fila && fila.equivalente_de)), equivalentes)
			}
		},
		/**
		 * Reinserta cada equivalente debajo de la ÚLTIMA fila directa de su artículo de origen (si el origen sale en
		 * varias filas por variante, debajo de la última), conservando el orden en que la API los mandó. Un
		 * equivalente cuyo origen no está entre las directas va al final.
		 *
		 * @param {Array} directas Filas directas, ya en su orden final.
		 * @param {Array} equivalentes Filas con `equivalente_de`, en el orden de la API.
		 * @returns {Array} Filas directas con sus equivalentes intercalados.
		 */
		agrupar_equivalentes(directas, equivalentes) {
			const ultima_posicion = {}
			directas.forEach((fila, posicion) => {
				ultima_posicion[fila.id] = posicion
			})
			const grupos = {}
			const huerfanas = []
			equivalentes.forEach(fila => {
				const origen = fila.equivalente_de.article_id
				if (typeof ultima_posicion[origen] == 'undefined') {
					huerfanas.push(fila)
					return
				}
				if (!grupos[origen]) {
					grupos[origen] = []
				}
				grupos[origen].push(fila)
			})
			const ordenadas = []
			directas.forEach((fila, posicion) => {
				ordenadas.push(fila)
				if (ultima_posicion[fila.id] === posicion && grupos[fila.id]) {
					grupos[fila.id].forEach(equivalente => ordenadas.push(equivalente))
				}
			})
			return ordenadas.concat(huerfanas)
		},
		/**
		 * Autoselecciona la primera fila del resultado.
		 *
		 * no_hacer_seleccion tapa esa autoseleccion para que no se lea como una eleccion del
		 * usuario. Ojo con el camino de auto_select = false: antes se prendia la guarda y no la
		 * bajaba NADIE, asi que un campo declarado con auto_select: false dejaba a su modal sin
		 * poder seleccionar nada en toda su vida (TableComponent::onRowSelected descarta el evento
		 * mientras la guarda este arriba). Si no hay autoseleccion no hay nada que tapar.
		 */
		setFirstSelectedRow() {
			console.log('-> setFirstSelectedRow')
			if (!this.auto_select) {
				this.no_hacer_seleccion = false
				return
			}
			this.no_hacer_seleccion = true
			// Los temporizadores sólo pueden modificar la lista con la que se programaron.
			const generation = this.generacion_busqueda
			setTimeout(() => {
				if (generation !== this.generacion_busqueda) {
					return
				}
				console.log('this.selected_index = -1')
				this.selected_index = -1
				setTimeout(() => {
					if (generation !== this.generacion_busqueda) {
						return
					}
					this.selected_index = 0
					console.log('se autoselecciono la primer fila')
					this.no_hacer_seleccion = false
				}, 100)
			}, 100)
		},
		/**
		 * El texto del input cambio por un camino que no pasa por el teclado: pegar con el boton
		 * derecho, arrastrar, autocompletar (revision de la ronda 6). Sin esto, despues de una
		 * busqueda sin resultados ya_se_busco quedaba arriba y el Enter CREABA el modelo con el texto
		 * nuevo mientras el cartel decia «Apretá Enter para buscar». Ahora ese Enter busca, que es lo
		 * que el cartel promete. Tipear tambien dispara este evento: es el mismo efecto que el
		 * keydown, sin nada extra (el Enter no dispara `input`, asi que el atajo del segundo Enter
		 * para crear sigue igual).
		 *
		 * @return {void}
		 */
		al_cambiar_texto_sin_teclado() {
			this.ya_se_busco = false
			this.seleccion_manual = false
		},
		reset_ya_se_busco(event) {
			console.log('reset_ya_se_busco')
			const keys = ["Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
			if (!keys.includes(event.key)) {
				this.ya_se_busco = false
				// Cambio el criterio: la fila que el usuario habia elegido con las flechas ya no
				// corresponde a lo que dice el input, asi que el proximo Enter vuelve a buscar.
				this.seleccion_manual = false
			}
		},
		/**
		 * Enter en el input del modal.
		 *
		 * 🔴 La rama de seleccion_manual va PRIMERO y le gana a ya_se_busco. Si el usuario bajo con
		 * las flechas hasta una fila, eligio esa fila a conciencia: buscar en ese momento le tira
		 * abajo la eleccion y le cambia la lista. Es lo que faltaba para poder tomar un resultado
		 * precargado sin haber buscado antes (pedido de Lucas, 8/9/2026).
		 *
		 * Lo de abajo NO se toca y sigue siendo el diseño: con criterio tecleado y sin buscar, el
		 * primer Enter BUSCA y el segundo selecciona. Esa linea es de la mision del 4/9/2026 y
		 * existe porque, sin ella, el primer Enter de cada apertura elegia el primer modelo
		 * precargado del store -- que no tiene nada que ver con lo que el usuario escribio.
		 */
		pulso_enter() {
			// La misma guarda que onEnterSinCriterio(): seleccion_manual puede seguir arriba con la
			// lista ya vacia --el usuario baja con las flechas, toca la lupa (search() vacia results)
			// y la busqueda falla por el .catch, que no pasa por finishSearch() y no la baja--. Sin
			// esto, ese Enter cae en seleccionar_resultado() con results vacio y termina creando el
			// modelo al vuelo (saveIfNotExist) sin haber buscado nunca.
			if (this.seleccion_manual && this.selected_index !== -1 && this.results.length) {
				this.seleccionar_resultado()
				return
			}
			if (!this.ya_se_busco) {
				this.search()
			} else {
				this.seleccionar_resultado()
			}
		},
		/**
		 * Enter con el input vacio y sin filtros fijos. El buscador general no tiene nada que buscar
		 * y avisa con este evento en vez de tragarse la tecla (ver su metodo buscar()): el modal si
		 * puede tener algo que elegir, porque abre con los primeros 10 modelos del store precargados.
		 *
		 * 🔴 Sin fila resaltada no hace NADA, y por eso no delega derecho en seleccionar_resultado():
		 * ese metodo, con selected_index en -1 y save_if_not_exist activo, cae en saveIfNotExist() y
		 * crearia un modelo con el nombre vacio contra la API. Antes de este cambio ese camino era
		 * inalcanzable --el Enter sin criterio no llegaba hasta aca-- y no puede volverse alcanzable
		 * de rebote.
		 *
		 * @return {void}
		 */
		onEnterSinCriterio() {
			if (this.selected_index === -1 || !this.results.length) {
				return
			}

			// 🔴 Con limpiar_resultados_de_busqueda en false (Vender y Compras) la lista que hay en
			// pantalla al abrir NO es una precarga del store: son los resultados de la busqueda
			// ANTERIOR, que esos dos flujos conservan a proposito para elegir articulos uno atras del
			// otro. Sumado a que setFirstSelectedRow() resalta la primera fila en cada apertura, un
			// Enter pelado --sin tipear ni mover nada-- agregaria a la venta el primer articulo de la
			// busqueda pasada. Antes de este cambio ese Enter no hacia nada, y volverlo dos teclas
			// para cargar una venta equivocada no es lo que se pidio.
			//
			// Ahi el Enter directo sigue sin hacer nada; con las flechas se elige igual, porque eso ya
			// es una eleccion explicita del usuario sobre una fila que esta mirando.
			if (!this.limpiar_resultados_de_busqueda && !this.seleccion_manual) {
				return
			}

			this.seleccionar_resultado()
		},
		/**
		 * Handler del evento 'buscar' del buscador general embebido (tarea 2, prompt 08 del grupo
		 * 179). El Enter ahora lo maneja el buscador general (su propio @keyup.enter interno), asi
		 * que este metodo reemplaza al @keydown.enter="pulso_enter" que tenia el b-form-input
		 * viejo: guarda el payload para search()/la paginacion (tarea 5), sincroniza this.query
		 * (que search()/pulso_enter siguen leyendo) con lo tipeado, y delega en pulso_enter la
		 * MISMA logica de siempre (crear el modelo al vuelo, consultar AFIP en el segundo Enter).
		 *
		 * @param {Object} payload Criterios de búsqueda y texto editable si se usaron atajos.
		 * @return {void}
		 */
		onBuscarDesdeBuscadorGeneral(payload) {
			this.ultima_busqueda_buscador_general = payload
			this.query = typeof payload.raw_query_value === 'string' ? payload.raw_query_value : payload.query_value

			// El temporizador siempre busca. Si el usuario adelanta una búsqueda programada con
			// Enter o la lupa, busca el texto nuevo incluso si el criterio anterior sigue cargando.
			if (payload.origen === 'automatico'
				|| (this.estado_criterio.automatica_pendiente && (payload.origen === 'lupa' || !this.seleccion_manual))) {
				this.search(false, payload.origen)
				return
			}

			// La lupa busca siempre. El atajo del segundo Enter --que en vez de buscar selecciona el
			// resultado-- es del teclado y solo del teclado: un boton que dice "Buscar" y a veces
			// elige un resultado es un boton que hace dos cosas distintas segun un estado que el
			// usuario no ve. Lucas lo reporto como parte del mismo problema, el 12/8/2026.
			//
			// El flujo de AFIP no se toca: vive en seleccionar_resultado() y se dispara con el
			// SEGUNDO Enter (tax_id_afip_lookup_on_second_enter), que sigue pasando por pulso_enter.
			if (payload.origen === 'lupa') {
				this.search()
				return
			}

			this.pulso_enter()
		},

		/**
		 * El buscador general avisa que cambiaron los criterios --un filtro fijo, una propiedad
		 * tildada, el conector--. Eso invalida la busqueda anterior: el proximo Enter tiene que
		 * volver a buscar, no seleccionar el resultado que se calculo sin ese criterio.
		 *
		 * Es el mismo efecto que `reset_ya_se_busco` produce al tipear, para los cambios que no
		 * pasan por el teclado del input, que eran justamente los que quedaban afuera.
		 *
		 * @return {void}
		 */
		onCriteriosCambiaron() {
			this.ya_se_busco = false
			// Tambien la fila elegida con las flechas: se calculo sin este criterio nuevo, asi que el
			// proximo Enter tiene que volver a buscar. Sin esta linea el docblock de arriba --"es el
			// mismo efecto que reset_ya_se_busco produce al tipear"-- dejaba de ser cierto.
			this.seleccion_manual = false
		},
		seleccionar_resultado() { 
			// En edicion de columnas el Enter del input no elige ni crea nada (igual que el clic en una fila).
			if (this.column_editing) {
				return
			}
			if (!this.loading) {
				/* En las relaciones, Enter puede llegar antes del resaltado de la primera coincidencia. */
				const relacion = this.prop && (this.prop.belongs_to_many
					|| (this.prop.has_many && this.prop.has_many.models_from_parent_prop))
				const resultado = this.results[this.selected_index] || (relacion && this.auto_select && this.results[0])
				if (resultado) {
					this.emitSetSelected(resultado, this.modal_visible)
				} else if ((!relacion || !this.results.length) && this.save_if_not_exist && ('' + this.search_text).trim()) {
					if (
						this.tax_id_afip_lookup_on_second_enter
						&& this.model_name === 'client'
						&& this.query_matches_client_afip_document_pattern
					) {
						let normalized_digits = ('' + this.search_text).replace(/\D/g, '')
						this.$emit('requestClientAfipLookup', {
							query: this.search_text,
							normalized_digits: normalized_digits,
						})
						return
					}
					this.saveIfNotExist()
				} else if (this.emit_selected_with_null) {
					this.emitSetSelected(null)
				} else {
					this.$toast.error('No hay resultados seleccionados')
					// this.emitSetSelected(null)
				}
			} else {
				this.$toast.error('Espere a que termine la busqueda, por favor')
			}
		},
		saveIfNotExist() {
			this.saving_if_not_exist = true
			let properties_to_set = [] 
			let property_to_send = this.prop_to_filter.key 
			if (this.prop && this.prop.belongs_to_many && this.prop.belongs_to_many.save_if_not_exist && this.prop.belongs_to_many.save_if_not_exist.properties_to_send) {
				this.prop.belongs_to_many.save_if_not_exist.properties_to_send.forEach(prop => {
					properties_to_set.push({
						key: prop.key,
						value: prop.value,
					})
				})
			}
			if (this.prop && this.prop.depends_on) {
				properties_to_set.push({
					key: this.prop.depends_on,
					value: this.model[this.prop.depends_on],
				})
			}
			if (this.prop && this.prop.is_between) {
				properties_to_set.push({
					key: this.prop.is_between.parent_model_prop+'_id',
					value: this.model[this.prop.is_between.parent_model_prop+'_id'],
				})
			}
			this.$api.post(`search/save-if-not-exist/${this.model_name}/${property_to_send}/${this.search_text}`, {
				properties_to_set
			})
			.then(res => {
				this.saving_if_not_exist = false
				this.$toast.success(this.singular(this.model_name)+' creado')
				this.$emit('setSelected', res.data.model)
				if (this.prop && this.prop.belongs_to_many && this.prop.belongs_to_many.save_if_not_exist && this.prop.belongs_to_many.save_if_not_exist.not_add_to_store_models) {
				} else {
					this.$store.commit(this.model_name+'/add', res.data.model)
				}
				this.$bvModal.hide(this.modal_id)
			})
			.catch(err => {
				this.saving_if_not_exist = false
				console.log(err)
				this.$toast.error('Error al guardar '+this.singular(this.model_name))
			})
		},
		/**
		 * 🔴 La guarda de lista vacia no es defensiva: sin ella, una flecha sobre una lista vacia
		 * convertia el Enter siguiente de "buscar" en "crear el modelo al vuelo". selectDown dejaba
		 * selected_index en 0 con results en [], seleccion_manual quedaba arriba, y pulso_enter caia
		 * en seleccionar_resultado() -> saveIfNotExist(). Es alcanzable en la PRIMERA apertura de
		 * Vender y de Compras, que pasan limpiar_resultados_de_busqueda en false y por eso abren sin
		 * precarga; y en cualquier modal cuyo store todavia este vacio.
		 *
		 * Ademas los @keydown.native.up/.down estan sobre el buscador general entero, asi que las
		 * flechas de un filtro fijo o del desplegable de propiedades tambien pasan por aca.
		 *
		 * Es la misma guarda que onEnterSinCriterio(), y por el mismo motivo.
		 */
		selectUp() {
			if (!this.results.length) {
				return
			}
			this.scroll_up()
			this.seleccion_manual = true
			if (this.selected_index > 0) {
				this.selected_index--
			} else {
				this.selected_index = this.results.length-1
			}
		},
		selectDown() {
			if (!this.results.length) {
				return
			}
			this.scroll_down()
			this.seleccion_manual = true
			if (this.selected_index < this.results.length-1) {
				this.selected_index++
			} else {
				this.selected_index = 0
			}
		},
		scroll_down() {
			let modal = document.getElementById(this.modal_id)
			modal.scrollTop += 200
		},
		scroll_up() {
			let modal = document.getElementById(this.modal_id)
			modal.scrollTop -= 200
		},
		onRowSelected(model) {
			// En edicion de columnas la tabla no elige resultados (arrastrar no puede cerrar el modal).
			if (this.column_editing) {
				return
			}
			console.log('onRowSelected para SEARCH MODAL')
			this.emitSetSelected(model)
			// this.$emit('setNotShowModel', true)
			// this.$emit('setSelected', model)
			// this.results = []
			// this.$bvModal.hide(this.modal_id)
		},
		/**
		 * Cierra el modal con el resultado elegido y avisa al padre.
		 *
		 * 🔴 La guarda not_show_modal se baja en el evento `hidden` del b-modal (ver
		 * onModalHidden) y NO con un setTimeout de 500 ms. Es el mismo arreglo, y por el mismo
		 * motivo, que el de is_from_keydown en display/TableComponent.vue.
		 *
		 * Que hace la guarda: mientras esta arriba, callSearchModal() de search/Index.vue no abre
		 * nada. Existe porque el input del campo abre el modal con su propio @click, y al cerrarse
		 * el modal el foco vuelve al input: sin la guarda, el cierre podia encadenarse con una
		 * reapertura inmediata y el modal quedaba rebotando.
		 *
		 * Por que 500 ms estaba mal: el cierre del modal tarda lo que tarda su transicion, no 500
		 * ms. El resto de esa ventana quedaba tapando el clic REAL del usuario sobre el campo, y
		 * ese clic no se encola en ningun lado: se pierde y no pasa nada. Al cargar una compra,
		 * donde se eligen articulos uno atras del otro, es exactamente el momento en que se
		 * vuelve a clickear. Medido el 15/8/2026 en el slot 1: despues de elegir un articulo y
		 * completar cantidad, costo y recibida, el primer clic en el campo no abria el modal y
		 * hacia falta un segundo (847 ms).
		 *
		 * La guarda se levanta solo si hay un cierre real por venir. Si el modal no estaba
		 * visible no habria evento `hidden` que la baje, y el campo quedaria muerto para siempre.
		 */
		emitSetSelected(model, con_enter = false) {
			if (this.modal_visible) {
				this.$emit('setNotShowModel', true)
			}

			this.$emit('setSelected', model, this.results, con_enter)
			if (this.ancla_tour && this.modal_visible && model) {
				document.dispatchEvent(new Event('vender:articulo-elegido-en-buscador'))
			}

			if (this.limpiar_resultados_de_busqueda) {

				this.results = []
			}
			this.$bvModal.hide(this.modal_id)
		},
	}
}
</script>
<style lang="sass">
@import '@/sass/_custom.scss'

// Alto del modal de busqueda (mision search-modal-paginado-y-busqueda-lenta, 22/11/2026).
//
// El modal NUNCA puede ser mas alto que la ventana: antes, con 50 resultados, el contenido pasaba
// el alto de pantalla y quien scrolleaba era la capa `.modal` (la "pagina"). Ahora el tope lo pone
// `.modal-content` (margenes de bootstrap: 0.5rem por lado en telefono, 1.75rem desde 576px) y
// el sobrante lo absorbe SOLO la tabla de resultados, que scrollea dentro de su contenedor.
//
// Por que no el `scrollable` de bootstrap-vue: pone `overflow: hidden` en `.modal-content` y
// `overflow-y: auto` en `.modal-body`, y eso recorta el menu desplegable de propiedades del
// buscador general (b-dropdown, que se abre hacia abajo dentro del header). Aca el tope es solo
// de alto y no se recorta nada.
//
// La cadena flex hasta la tabla es la que hace posible el scroll interno: cada eslabon lleva
// `min-height: 0`, porque un hijo flex no baja de su alto de contenido (min-height: auto) y sin
// eso la tabla empujaria al modal fuera de la ventana. Eslabones, de afuera hacia adentro:
// .search-modal-content > .search-modal-body > .search-component-modal > .search-modal-cuerpo >
// .search-modal-lista > .search-modal-tabla > div > .table-component-scroll.
.search-modal-equivalente
	display: inline-block
	margin-right: 6px
	padding: 0 6px
	border-radius: 3px
	font-size: 0.8em
	font-weight: bold
	white-space: nowrap
	color: #0c5460
	background: #d1ecf1

.search-modal-content
	// `dvh` descuenta la barra de direcciones del telefono; el `vh` de arriba es el fallback.
	max-height: calc(100vh - 1rem)
	max-height: calc(100dvh - 1rem)
	@media (min-width: 576px)
		max-height: calc(100vh - 3.5rem)
		max-height: calc(100dvh - 3.5rem)
	.modal-header
		flex: 0 0 auto

.search-modal-body
	display: flex
	flex-direction: column
	flex: 1 1 auto
	min-height: 0
	min-width: 0

.search-component-modal
	width: 100%
	display: flex
	flex-direction: column
	flex: 1 1 auto
	min-height: 0
	min-width: 0

	// Cuerpo (estado vacio o lista) y lista de resultados: ocupan el resto del alto y lo reparten
	// con la tabla; el encabezado "Resultados N + paginador" mide lo que mide y queda fijo arriba.
	.search-modal-cuerpo, .search-modal-lista
		display: flex
		flex-direction: column
		flex: 1 1 auto
		min-height: 0
		min-width: 0
	.search-modal-resultados
		flex: 0 0 auto

	// TableComponent (clase puesta desde el template de arriba) y su div intermedio sin clase.
	// El contenedor con scroll vertical y horizontal propio es .table-component-scroll.
	.search-modal-tabla, .search-modal-tabla > div
		display: flex
		flex-direction: column
		flex: 1 1 auto
		min-height: 0
		min-width: 0
	.search-modal-tabla .table-component-scroll
		flex: 1 1 auto
		min-height: 0
	.header
		display: flex
		flex-direction: row
		align-items: center
		// El buscador general trae width:100% propio (pensado para el encabezado del listado):
		// dentro del header del modal tiene que achicarse para dejar lugar al slot y los botones.
		.buscador-general
			flex: 1 1 auto
			min-width: 0
			width: auto

		// Teléfono (por debajo de sm de Bootstrap, 576px): en Compras la cabecera lleva el buscador,
		// el botón de columnas y «Nuevo artículo» (nowrap) en una sola fila, y en 360-390 px los dos
		// botones se quedan con casi todo el ancho y el buscador queda angosto. Acá la cabecera
		// envuelve: el buscador toma la primera línea entera y los botones bajan a la segunda,
		// alineados a la derecha. Desde 576px no cambia nada.
		@media (max-width: 575.98px)
			flex-wrap: wrap
			row-gap: 8px

			.buscador-general
				flex: 1 1 100%

			.search-modal-columnas-btn
				margin-left: auto

		// Boton de propiedades de la tabla de resultados: mismo lenguaje visual que el pill
		// del buscador general (blanco, 40px de alto, esquinas redondeadas, sombra suave).
		// La sombra se declara explicita porque _inputs.sass le pone un relieve gris a todo
		// button y no combina con el pill.
		.search-modal-columnas-btn
			display: flex
			align-items: center
			justify-content: center
			gap: 8px
			flex: 0 0 auto
			height: 40px
			padding: 0 14px
			margin-left: 10px
			border: 1px solid var(--color-border, #e2e4e7)
			border-radius: 22px
			background: var(--bg-card, #fff)
			color: var(--color-text-secondary, #86868b)
			cursor: pointer
			transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease
			box-shadow: rgba(99, 99, 99, 0.2) 0px 2px 8px 0px

			&:hover
				background: var(--bg-hover, #f7f8f9)
				color: var(--color-text-primary, #1d1d1f)

			&:focus
				outline: none
				border-color: var(--color-primary, #007bff)
				box-shadow: rgba(99, 99, 99, 0.2) 0px 2px 8px 0px, 0 0 0 3px rgba(0, 123, 255, 0.15)

			i
				font-size: 0.95rem

			// Editando las columnas: el boton pasa a ser el "Listo" de acento.
			&.search-modal-columnas-btn--editando
				background: var(--color-primary, #007bff)
				border-color: var(--color-primary, #007bff)
				color: #fff
				font-weight: 600
				&:hover
					background: var(--color-primary, #007bff)
					color: #fff
	// Encabezado de la lista de resultados, entre el input y la tabla.
	//
	// Reemplaza al viejo .results-title (1.2em en negrita con el contador entre parentesis), que era
	// lo unico del modal escrito en ese tono: el resto --el pill del buscador general, el boton de
	// columnas, el estado vacio-- ya trabaja con 0.85rem y grises. Lo que tiene que resaltar en esta
	// pantalla es la tabla, no su etiqueta.
	//
	// 🔴 Los colores salen de los tokens (_dark_theme.sass) y NO de hex fijos como el resto de este
	// archivo: los tokens estan definidos en :root y en html.dark-mode, asi que esto queda bien en
	// los dos modos sin una regla aparte. El bloque .search-modal-estado de mas abajo sigue con hex
	// fijos y queda blanco sobre blanco en oscuro -- deuda vieja, no se toca en esta mision.
	.search-modal-resultados
		display: flex
		flex-wrap: wrap
		align-items: center
		justify-content: space-between
		gap: 10px
		margin-bottom: 10px

		.search-modal-resultados__info
			display: flex
			align-items: baseline
			flex-wrap: wrap
			gap: 8px
			min-width: 0

		.search-modal-resultados__titulo
			font-size: 0.95rem
			font-weight: 500
			color: var(--color-text-primary)

		// Pastilla con la cantidad. Reemplaza al "(12)" pegado al titulo, que ademas no se veia
		// nunca con la lista precargada porque su v-if colgaba de total_results.
		.search-modal-resultados__contador
			flex: 0 0 auto
			padding: 2px 10px
			border: 1px solid var(--color-border)
			border-radius: 12px
			background: var(--bg-section)
			font-size: 0.75rem
			color: var(--color-text-secondary)
			white-space: nowrap

		// Cuanto tardo la busqueda. Es un dato de apoyo: va mas chico que todo lo demas y sin caja,
		// para que no compita con la cantidad.
		.search-modal-resultados__tiempo
			flex: 0 0 auto
			font-size: 0.7rem
			color: var(--color-text-secondary)
			opacity: 0.85
			white-space: nowrap

	// Boton de texto discreto «Ver todas». Colores por token (sirve en modo claro y oscuro); no es un
	// control de formulario, asi que no lleva altura ni radio de input.
	.search-modal-ver-todas
		flex: 0 0 auto
		padding: 0
		border: 0
		background: transparent
		font-size: 0.85rem
		color: var(--color-primary)
		cursor: pointer
		&:hover, &:focus
			text-decoration: underline

	// Estado vacio del modal (antes de buscar, o busqueda sin resultados). No usa la clase
	// global .text-with-icon a proposito: esa clase pone el icono en 4em y la usan ~30
	// pantallas del sistema, no se puede tocar desde aca.
	.search-modal-estado
		display: flex
		flex-direction: column
		align-items: center
		justify-content: center
		text-align: center
		padding: 48px 16px

		.search-modal-estado__icono
			display: flex
			align-items: center
			justify-content: center
			width: 56px
			height: 56px
			border-radius: 50%
			background: var(--bg-section, #f5f6f7)
			color: var(--color-text-secondary, #86868b)
			margin-bottom: 14px

			i
				font-size: 1.4rem

		.search-modal-estado__titulo
			margin: 0
			font-size: 1rem
			font-weight: 500
			color: var(--color-text-primary, #1d1d1f)

		.search-modal-estado__detalle
			margin: 6px 0 0
			max-width: 420px
			font-size: 0.85rem
			color: var(--color-text-secondary, #86868b)

		.search-modal-estado__hint
			display: flex
			align-items: center
			gap: 8px
			margin-top: 18px
			font-size: 0.85rem
			color: var(--color-text-secondary, #6e6e73)

			.search-modal-estado__tecla
				border: 1px solid var(--color-border, #e2e4e7)
				border-radius: 6px
				padding: 2px 8px
				font-size: 0.75rem
				background: var(--bg-card, #fff)
				box-shadow: none

.props-to-show-modal .modal-content
	max-height: 85vh
.props-to-show-modal .props-to-show-body
	max-height: calc(85vh - 130px)
	overflow-y: auto
.props-to-show-modal .props-to-show-footer
	position: sticky
	bottom: 0
	background: inherit
	z-index: 2
	border-top: 1px solid rgba(0,0,0,.1)
</style>
