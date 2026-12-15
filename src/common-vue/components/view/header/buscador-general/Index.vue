<template>
	<!--
		Buscador general: input unico estilo Apple (pill blanco, bordes redondeados). A la izquierda,
		dentro del mismo pill, el icono que abre el desplegable de propiedades a incluir en la busqueda;
		a la derecha, el icono de lupa. Enter y la lupa buscan de inmediato. El dueño puede habilitar
		la búsqueda automática después de dos segundos sin escribir.
		Las props tildadas se persisten por usuario y por modelo al buscar (preference_type global_search)
		y se recargan como default en cada montaje. Los filtros fijos que el usuario configura desde el
		desplegable (preference_type global_search_filters) se renderizan a la par del pill (ver
		FiltrosFijos.vue). Los filtros propios del modulo (slot search_extra) van fuera del pill para no
		romper su diseno.
	-->
	<div class="buscador-general">
		<div
		class="buscador-general__row"
		:class="{
			'buscador-general__row--con-atajos': has_fixed_filter_shortcuts,
			'buscador-general__row--con-filtros': filtros_fijos.length,
			'buscador-general__row--modal': modo === 'modal'
		}">

			<!-- Pill unico: icono de propiedades + input + limpiar + lupa -->
			<div class="buscador-general__pill">
				<properties-dropdown
				class="buscador-general__props"
				:ordered_props="ordered_props"
				:selected_props="selected_props"
				:selected_relations="selected_relations"
				:filtros_fijos_activos="filtros_fijos_activos"
				:keyword_modes="keyword_modes"
				:conector="conector"
				:mostrar_conector="mostrar_conector"
				@toggle="onToggle"
				@select-all="selectAll"
				@deselect-all="deselectAll"
				@configure="onConfigure"
				@set-keyword-mode="onSetKeywordMode"
				@set-preset="onSetPreset"
				@set-conector="onSetConector"></properties-dropdown>

				<!--
					Sin `input_id` el `data-testid` caia en null y el buscador general quedaba
					inubicable desde un test. El fallback es el mismo criterio que ya tenia la lupa
					de mas abajo (`buscador-general-lupa`).
				-->
				<input
				class="buscador-general__input"
				type="text"
				autocomplete="off"
				v-model="query_value"
				:id="input_id"
				:data-testid="input_id ? input_id : 'buscador-general'"
				:placeholder="placeholder"
				@input="programar_busqueda_automatica"
				@compositionstart="cancelar_busqueda_automatica"
				@keyup.enter="buscar('enter')">

				<!--
					Aviso de «falta apretar Enter» en el ENCABEZADO de un modulo (ronda 6 de la prueba
					gratuita): una pastilla adentro del propio pill, al lado de lo que se escribio. No
					flota sobre nada --la primera version flotaba abajo y tapaba el select de sucursal a
					390 px y el paginado a 1366-- y no recibe clics (pointer-events: none). El texto
					completo, con lo tipeado, va en title/aria-label. En el modal va el aviso de abajo.
				-->
				<span
				v-if="modo !== 'modal' && mostrar_aviso_enter && aviso_enter"
				class="buscador-general__pastilla-enter"
				data-testid="buscador-general-aviso-enter"
				role="status"
				:title="aviso_enter"
				:aria-label="aviso_enter">
					<span class="buscador-general__pastilla-apreta">Apretá</span>
					Enter ↵
				</span>

				<!-- En el modal también permite vaciar los atajos escritos en el campo. -->
				<button
				v-if="is_filtered_by_buscador || (modo === 'modal' && parsed_shortcuts.shortcuts.length)"
				type="button"
				class="buscador-general__icon-btn"
				title="Limpiar busqueda"
				@click="limpiar">
					<i class="bi bi-x-lg"></i>
				</button>

				<!--
					La lupa declara su origen porque en el modal sólo Enter puede elegir un resultado
					cuando el criterio ya se buscó.
				-->
				<button
				type="button"
				class="buscador-general__icon-btn buscador-general__search"
				title="Buscar"
				:data-testid="input_id ? input_id+'-lupa' : 'buscador-general-lupa'"
				@click="buscar('lupa')">
					<i class="bi bi-search"></i>
				</button>
			</div>

			<!--
				Filtros fijos configurados por el usuario (prompt 06 del grupo 179): un control por
				cada uno (relacion / comparacion numerica / presencia de valor), entre el pill y los
				filtros propios del modulo. Si no hay ninguno configurado no ocupa lugar (ver
				`v-if` interno de FiltrosFijos.vue).
			-->
			<filtros-fijos
			:filtros="filtros_fijos"
			:values="filtros_values"
			@input="onInputFiltroFijo"
			@quitar="onQuitarFiltroFijo"
			@enter="buscar('enter')"></filtros-fijos>

			<!-- Filtros propios del modulo (ej: categoria / stock del listado). Fuera del pill. -->
			<div class="buscador-general__extra">
				<slot name="search_extra"></slot>
			</div>
		</div>

		<ul
		v-if="parsed_shortcuts.shortcuts.length"
		class="buscador-general__atajos"
		data-testid="buscador-general-atajos"
		aria-label="Atajos de filtro">
			<li
			v-for="(shortcut, index) in parsed_shortcuts.shortcuts"
			:key="index"
			class="buscador-general__atajo">
				<span>{{ shortcut.label }}:</span> {{ shortcut.entry.value }}
			</li>
		</ul>

		<!--
			Aviso para el criterio que espera una búsqueda manual. En el modal va debajo del pill.
			El modal lo apaga con `mostrar_aviso_enter` cuando ya lo indica en su estado vacío.
		-->
		<div
		v-if="modo === 'modal' && mostrar_aviso_enter && aviso_enter"
		class="buscador-general__aviso-enter buscador-general__aviso-enter--modal"
		data-testid="buscador-general-aviso-enter"
		aria-live="polite">
			<span class="buscador-general__tecla">Enter</span>
			{{ aviso_enter }}
		</div>

		<!--
			Modal de configuracion de filtro fijo (prompt 05 del grupo 179): se abre al hacer clic en
			el NOMBRE de una propiedad del desplegable. Emite 'agregar'/'quitar' con la config
			elegida; Index.vue la persiste (preference_type global_search_filters, prompt 06) y
			renderiza el control correspondiente en la barra de FiltrosFijos.vue.
		-->
		<filtro-fijo-modal
		:model_name="model_name"
		:property="property_en_configuracion"
		:config_actual="config_actual_en_edicion"
		:shortcuts_enabled="shortcuts_enabled"
		:shortcuts_in_use="shortcuts_in_use"
		@agregar="onAgregarFiltroFijo"
		@quitar="onQuitarFiltroFijo"></filtro-fijo-modal>

		<!--
			Notificacion de coincidencias (prompt 03 del grupo 274): solo en modo 'header'. El modal
			de busqueda tiene su propio marco y un cartel fijo abajo al centro no le corresponde;
			ademas el backend ni siquiera manda desglose para el contexto Vender que usa ese modal.
		-->
		<notificacion-coincidencias
		v-if="modo !== 'modal'"
		:matches="matches_del_store"
		:nonce="matches_nonce_del_store"
		:etiquetas="etiquetas_de_propiedades"></notificacion-coincidencias>
	</div>
</template>
<script>
import { global_search_default_keys } from '@/common-vue/config/global_search_defaults'
import { aviso_busqueda_pendiente, hay_busqueda_pendiente, TEXTO_BUSCADOR_VACIO } from '@/utils/textos_busqueda'
import { has_potential_fixed_filter_shortcut, parse_fixed_filter_shortcuts } from './fixed_filter_shortcuts'

export default {
	/**
	 * BuscadorGeneral — buscador unico por modelo, derivado de la definicion declarativa
	 * (src/models/<model_name>.js). Las props propias del modelo (text/textarea/number) y las
	 * relaciones (props type 'search' con key terminada en "_id") se muestran en una sola lista
	 * ordenada como props_to_show, cada una con un toggle. La seleccion se persiste por usuario y
	 * modelo (preference_type global_search) al buscar, y se recarga como default al montar.
	 *
	 * Uso minimo:
	 *   <buscador-general model_name="article"></buscador-general>
	 */
	components: {
		PropertiesDropdown: () => import('@/common-vue/components/view/header/buscador-general/PropertiesDropdown'),
		FiltroFijoModal: () => import('@/common-vue/components/view/header/buscador-general/FiltroFijoModal'),
		FiltrosFijos: () => import('@/common-vue/components/view/header/buscador-general/FiltrosFijos'),
		NotificacionCoincidencias: () => import('@/common-vue/components/view/header/buscador-general/NotificacionCoincidencias'),
	},
	props: {
		/**
		 * Nombre del modelo en el store, en la ruta del endpoint y en src/models.
		 */
		model_name: {
			type: String,
			required: true,
		},

		/**
		 * El consumidor puede desactivar los atajos cuando su ruta propia no admite extra_filters.
		 */
		shortcuts_enabled: {
			type: Boolean,
			default: true,
		},

		/**
		 * Texto de placeholder del input de busqueda.
		 */
		placeholder: {
			type: String,
			default: 'Buscar...',
		},

		/**
		 * Filtros extra propios del modulo (ej: categoria, con/sin stock del Listado de articulos).
		 * Formato esperado por el backend: [{ key, operator, value }].
		 */
		extra_filters: {
			type: Array,
			default: function () {
				return []
			},
		},

		/**
		 * Keys de props propias que se suman a 'name' en la seleccion por defecto (sin preferencia
		 * guardada). Pensada para modulos donde conviene buscar tambien por otros campos frecuentes
		 * (ej: el Listado de articulos suma codigo de barras, SKU, codigo de proveedor y N°). Si una
		 * key no existe en own_props para este modelo, se ignora sin error.
		 */
		default_extra_props: {
			type: Array,
			default: function () {
				return []
			},
		},

		/**
		 * Modo de despacho de la busqueda (prompt 08 del grupo 179). 'header' (default): el de
		 * siempre, buscar() dispara runGlobalSearch contra el store y limpiar() hace los commits
		 * de siempre. 'modal': se usa embebido dentro del encabezado del modal de busqueda
		 * (common-vue/components/search/Modal.vue): buscar() y limpiar() NO tocan el store, solo
		 * emiten el evento correspondiente para que el consumidor (el modal) decida que hacer. El
		 * desplegable, los filtros fijos, la persistencia de la seleccion y los estilos son
		 * identicos en los dos modos: es el mismo componente leyendo la misma configuracion.
		 */
		modo: {
			type: String,
			default: 'header',
		},

		/**
		 * Id del input interno del buscador. Si viene, se aplica al <input> (y a su data-testid)
		 * para que los document.getElementById(...) que ya usan otros componentes (Modal.vue,
		 * search/Index.vue) sigan funcionando sin migrarlos a $refs.
		 */
		input_id: {
			type: String,
			default: null,
		},

		/**
		 * Criterio con el que arranca el input. Pensada para el modo 'modal': el modal de busqueda
		 * (search/Modal.vue) le pasa el valor que el campo ya tiene --el nombre del articulo que se
		 * esta editando-- para que su input no abra vacio (Lucas, 8/9/2026).
		 *
		 * Se lee UNA sola vez, en created(), y despues manda el usuario: es un valor inicial, no un
		 * v-model. Alcanza porque el b-modal destruye su contenido al cerrar (sin `static` su render
		 * devuelve h() mientras isHidden este arriba, bootstrap-vue 2.23.1 modal.js:1015-1021), asi
		 * que este componente se crea de nuevo en cada apertura y created() vuelve a correr.
		 *
		 * 🔴 Por eso es una prop y no un metodo publico llamado por $refs: este componente se carga
		 * async desde el modal, y en la primera apertura de cada carga de pagina el chunk todavia no
		 * resolvio -- un $refs ahi es undefined y la siembra se saltea sin que nada avise.
		 *
		 * En modo 'header' no la pasa nadie y el default deja el input vacio, como siempre.
		 */
		criterio_inicial: {
			type: String,
			default: null,
		},

		/**
		 * Filtros fijos por defecto (prompt 09 del grupo 179): configuracion que el modulo quiere
		 * que quede sembrada la PRIMERA vez que un usuario usa el buscador general de este modelo
		 * (sin preferencia guardada todavia, ni en cache ni en el backend). Misma forma que las
		 * columnas persistidas: [{ key, filter_kind, operator, default_value }]. Se aplica una
		 * sola vez y se persiste de inmediato como si el usuario la hubiera elegido, para que a
		 * partir de ahi sea una preferencia normal que puede modificar o borrar sin que se vuelva
		 * a sembrar. Si el usuario ya tiene una preferencia guardada (aunque sea vacia, con todo
		 * en visible:false), no se siembra nada. Ej: categoria/stock del Listado de articulos para
		 * clientes con la extension buscar_por_categoria_en_vender.
		 */
		filtros_fijos_por_defecto: {
			type: Array,
			default: function () {
				return []
			},
		},

		/**
		 * Si se muestra el aviso «Apretá Enter para buscar «…»» mientras hay texto sin buscar.
		 * Por defecto si. El modal de busqueda lo apaga cuando su estado vacio ya dice lo mismo en
		 * grande, para no repetirlo dos veces en la misma pantalla.
		 */
		mostrar_aviso_enter: {
			type: Boolean,
			default: true,
		},
	},
	data() {
		return {
			// Texto ingresado por el usuario en el buscador.
			query_value: '',
			// Texto con el que se busco por ultima vez desde este buscador ('' si todavia no se
			// busco). Permite saber si el texto escrito todavía está pendiente de búsqueda.
			criterio_buscado: '',
			// Temporizador del texto que el usuario acaba de escribir.
			busqueda_automatica_timer: null,
			// Keys de own_props tildadas para la busqueda.
			selected_props: [],
			// Keys de relation_props tildadas para la busqueda.
			selected_relations: [],
			// True apenas el usuario toca la seleccion a mano: evita que la carga async del backend
			// pise una eleccion que el usuario ya empezo a hacer mientras se resolvia el GET.
			selection_touched: false,
			// Modo de coincidencia por propiedad (prompt 07 del grupo 179): mapa key -> 'alguna' o
			// 'todas'. Toda key sin entrada se interpreta como 'alguna' (ver keywordModeDe()): ese
			// es el punto del prompt, el buscador general pasa a comportarse como el de Vender
			// (distribuida) salvo que el usuario elija lo contrario.
			keyword_modes: {},
			// Conector a nivel modelo ('or'/'and') que une el grupo de props en 'todas' con el
			// grupo en 'alguna'. Default 'or' (menos restrictivo), igual que valida el backend.
			conector: 'or',
			// Propiedad que se esta configurando como filtro fijo en FiltroFijoModal.vue (null si
			// el modal esta cerrado o no hay ninguna en edicion).
			property_en_configuracion: null,
			// Filtros fijos agregados hasta ahora, ya reconstruidos desde la preferencia guardada
			// (o desde lo que el usuario agrego a mano en esta sesion):
			// [{ key, text, type, filter_kind, operator, default_value, shortcut }].
			filtros_fijos: [],
			// Valor actual elegido para cada filtro fijo, keyeado por `key`. Se inicializa con el
			// default_value (o el valor neutro) al cargar/agregar cada filtro.
			filtros_values: {},
			// True apenas el usuario toca algun filtro fijo (agregar/quitar/elegir un valor): evita
			// que la carga async de la preferencia pise una configuracion que ya se empezo a tocar
			// mientras se resolvia el GET (mismo rol que selection_touched).
			filtros_touched: false,
			// Ultima version conocida (cargada o persistida) de CADA columna de filtro fijo, tanto
			// las activas como las que el usuario desactivo, keyeada por `key`. Se usa solo para
			// armar el PUT de persistFiltrosFijos() sin perder la configuracion de una columna que
			// se quito (visible: false), no se usa para el render.
			filtros_historial: {},
			// La primera búsqueda con atajos puede llegar antes de la carga sin caché.
			loading_fixed_filter_preferences: false,
			// Último Enter o clic que necesita las preferencias, y límite para esa espera.
			pending_fixed_filter_search: null,
			pending_fixed_filter_search_timer: null,
			// Sólo se guarda una configuración de filtros fijos a la vez.
			persist_fixed_filters_in_flight: false,
			// Si se editó durante el guardado, se vuelve a guardar con el estado más reciente.
			persist_fixed_filters_pending: false,
			// Id del setTimeout del debounce de persistSelection() (prompt 01 del grupo 199): se
			// agenda en cada cambio de la seleccion del desplegable (tildar, modo, presets,
			// conector, todas/ninguna) para que se guarde sola sin necesidad de buscar.
			persist_selection_timer: null,
			// True mientras hay un PUT de persistSelection() esperando respuesta del backend.
			persist_selection_in_flight: false,
			// True si llego un cambio de seleccion mientras habia un PUT en vuelo: al terminar ese
			// PUT hay que volver a persistir con el estado ya actualizado (evita perder el cambio).
			persist_selection_pending: false,
		}
	},
	computed: {
		/**
		 * La configuración pertenece al dueño y se aplica a todos los usuarios de su comercio.
		 * @returns {Boolean}
		 */
		busqueda_automatica_habilitada() {
			return !!this.owner && this.owner.global_search_auto_enabled === true
		},

		/**
		 * El modal utiliza este estado para mostrar qué pasa con el criterio que el usuario escribió.
		 * @returns {Object}
		 */
		estado_del_criterio() {
			// La espera puede continuar después de los dos segundos si todavía faltan los atajos.
			const automatica_pendiente = this.busqueda_automatica_timer !== null
				|| (this.pending_fixed_filter_search !== null
					&& this.pending_fixed_filter_search.origin === 'automatico')
			return {
				texto: this.query_value,
				pendiente: automatica_pendiente || hay_busqueda_pendiente(this.query_value, this.criterio_buscado),
				automatica_pendiente,
			}
		},

		/**
		 * Aviso de busqueda pendiente: «Apretá Enter para buscar «martillo»» mientras hay texto
		 * escrito que todavia no se busco; null si no hay nada pendiente (campo vacio, o el texto
		 * es el de la ultima busqueda). Ver utils/textos_busqueda.js.
		 *
		 * @returns {String|null}
		 */
		aviso_enter() {
			if (this.estado_del_criterio.automatica_pendiente) {
				return null
			}
			return aviso_busqueda_pendiente(this.query_value, this.criterio_buscado)
		},

		/**
		 * Props propias del modelo, buscables por texto/numero: type en text/textarea/number,
		 * que no tengan el flag `not_use_in_global_search`, y que tengan `text` (etiqueta). Se
		 * pide `text` en vez de excluir `not_show`: `not_show` solo significa "no se muestra como
		 * columna de la tabla", no "no se busca" — hay props ocultas (categoria, sub categoria,
		 * marca, PLU, etc.) que si tienen `text` y son perfectamente buscables. Lo que de verdad
		 * rompia el render (prompt 547) eran las props SIN `text`, por eso el criterio correcto es
		 * exigirlo directamente en vez de usar `not_show` como proxy.
		 *
		 * @returns {Array} [{ key, text, ... }]
		 */
		own_props() {
			let model_properties = require('@/models/' + this.model_name).default.properties
			// Filtra por extension activa del cliente: sin esto, props gateadas por distintas
			// extensiones que comparten `key` generan keys duplicadas en el v-for y clientes ven
			// props de extensiones que no tienen.
			model_properties = this.check_extencions(model_properties)
			return model_properties.filter(function (property) {
				return property.key
					&& ['text', 'textarea', 'number'].indexOf(property.type) !== -1
					&& !property.not_use_in_global_search
					&& !!property.text
			})
		},

		/**
		 * Relaciones buscables del modelo: props con type "search" o "select" y key terminada en
		 * "_id" (misma equivalencia que ya usa `props_filtrables` para los filtros fijos). Para
		 * cada una se deriva la relacion Eloquent (sin el sufijo "_id") y las props por las que se
		 * busca dentro de esa relacion.
		 *
		 * @returns {Array} [{ key, text, relation, props }]
		 */
		relation_props() {
			let model_properties = require('@/models/' + this.model_name).default.properties
			// Mismo filtro por extension que en own_props, ver comentario ahi.
			model_properties = this.check_extencions(model_properties)
			let relations = []
			model_properties.forEach(function (property) {
				// Relacion: type search o select (misma equivalencia de props_filtrables) con key
				// terminada en "_id".
				let es_relacion = (property.type === 'search' || property.type === 'select')
					&& property.key.slice(-3) === '_id'

				// Mismo criterio que own_props: se exige `text` (etiqueta) en vez de excluir
				// not_show.
				if (!property.key || !es_relacion || !property.text) {
					return
				}

				relations.push({
					key: property.key,
					text: property.text,
					relation: property.key.replace('_id', ''),
					// Por que prop se busca dentro de la relacion: lo declarado explicitamente, o
					// el `relation_prop_name` que ya usa el resto del sistema para mostrar esa
					// relacion (ej: iva_id muestra 'percentage', no 'name'), o 'name' como ultimo
					// default.
					props: property.global_search_relation_props
						|| (property.relation_prop_name ? [property.relation_prop_name] : ['name']),
				})
			})
			return relations
		},

		/**
		 * Mapa key -> indice segun el orden de columnas visibles del usuario (props_to_show del
		 * store del modulo). Se usa para ordenar la lista de props del desplegable igual que las
		 * columnas de la tabla. Si el modulo no usa props_to_show, queda vacio y se cae al orden
		 * de definicion del modelo.
		 *
		 * @returns {Object}
		 */
		props_to_show_order() {
			let order_map = {}
			let module_state = this.$store.state[this.model_name]
			let props_to_show = module_state && Array.isArray(module_state.props_to_show)
				? module_state.props_to_show
				: []
			props_to_show.forEach(function (property, index) {
				if (property && property.key) {
					order_map[property.key] = index
				}
			})
			return order_map
		},

		/**
		 * Lista unica de props buscables (propias + relaciones), ordenada como props_to_show.
		 * Las props que no estan en props_to_show quedan al final, conservando el orden original
		 * (primero propias, despues relaciones). Se deduplica por `key` quedandose con la primera
		 * aparicion: algunos modelos (ej: article.js) declaran la misma key dos veces en su array
		 * de properties, y PropertiesDropdown.vue usa la key en el `:key` del v-for, asi que dos
		 * entradas repetidas rompen el render de Vue.
		 *
		 * @returns {Array} [{ key, text, kind }] con kind 'own' o 'relation'.
		 */
		ordered_props() {
			// Lista base con el tipo de cada prop.
			let items = []
			this.own_props.forEach(function (property) {
				// Fallback defensivo: segunda capa de seguridad por si en el futuro se cuela otra
				// prop sin `text` (el filtro de own_props deberia evitarlo, pero no cuesta nada
				// blindarlo aca tambien).
				items.push({ key: property.key, text: property.text || property.table_text || property.key, kind: 'own' })
			})
			this.relation_props.forEach(function (property) {
				items.push({ key: property.key, text: property.text || property.key, kind: 'relation' })
			})
			// Deduplica por key, quedandose con la PRIMERA aparicion. Se hace antes del armado de
			// entries/sort para no alterar el orden resultante. Objeto de keys ya vistas + forEach,
			// sin `filter` (para poder cortar en la primera ocurrencia sin lookahead raro).
			let keys_vistas = {}
			let items_unicos = []
			items.forEach(function (item) {
				if (keys_vistas[item.key]) {
					return
				}
				keys_vistas[item.key] = true
				items_unicos.push(item)
			})
			items = items_unicos
			// Se envuelve cada item con su clave de orden para un sort estable.
			let order_map = this.props_to_show_order
			let entries = []
			items.forEach(function (item, original_index) {
				let has_order = Object.prototype.hasOwnProperty.call(order_map, item.key)
				entries.push({
					item: item,
					// Los que estan en props_to_show ordenan por su indice; el resto va al final
					// conservando el orden original (offset grande + indice original).
					sort_key: has_order ? order_map[item.key] : (1000000 + original_index),
				})
			})
			entries.sort(function (a, b) {
				return a.sort_key - b.sort_key
			})
			let result = []
			entries.forEach(function (entry) {
				result.push(entry.item)
			})
			return result
		},

		/**
		 * Indica si hay una busqueda del buscador general REALMENTE activa, o sea con criterio
		 * propio puesto: texto tipeado o algun filtro fijo con valor. Controla la visibilidad del
		 * boton limpiar.
		 *
		 * 🔴 Mira el CONTENIDO del payload y no su mera existencia, y esa diferencia es lo que
		 * sostiene la exclusion mutua con los filtros de columna (Lucas, 28/8/2026): al filtrar por
		 * una columna, `aplicar_filtros_de_columna_exclusivos` deja el payload SIN criterios pero
		 * CON el orden, porque nulearlo mandaba el request sin `order_by` y el backend caia a
		 * `created_at`, que no es unico y con LIMIT/OFFSET repite o saltea filas entre paginas. Con
		 * la regla vieja (la simple existencia del payload), ese payload ya sin criterios seguia
		 * contando como busqueda activa: el input no se limpiaba y el boton de limpiar quedaba
		 * prendido sobre una tabla filtrada por otra cosa.
		 *
		 * Sigue exigiendo ademas que listado_por_defecto sea false, siguiendo la misma regla que el
		 * resto de los indicadores de "filtro activo" del sistema (ver Title.vue,
		 * BtnRestartFilter.vue, etc): el listado por defecto (prompts 02/03 del grupo 221) tambien
		 * persiste un global_search_payload -- asi obtiene paginacion y contador sin escribir nada
		 * nuevo -- pero no fue una busqueda del usuario.
		 *
		 * @returns {Boolean}
		 */
		is_filtered_by_buscador() {
			let payload = this.$store.state[this.model_name].global_search_payload
			if (!payload || this.$store.state[this.model_name].listado_por_defecto) {
				return false
			}
			let hay_texto = !!payload.query_value && String(payload.query_value).trim() !== ''
			let hay_filtros_fijos = !!(payload.extra_filters && payload.extra_filters.length)
			return hay_texto || hay_filtros_fijos
		},

		/**
		 * Contador que el store incrementa cuando un filtro de columna apaga la busqueda general
		 * (ver la doc de buscador_general_apagado_nonce en src/store/__base_store.js). El watcher de
		 * mas abajo lo observa para limpiar lo que este componente muestra.
		 *
		 * @returns {Number}
		 */
		buscador_apagado_nonce_del_store() {
			return this.$store.state[this.model_name].buscador_general_apagado_nonce
		},

		/**
		 * Desglose de coincidencias de la ultima busqueda (prompt 03 del grupo 274), leido del
		 * store. null cuando no hay nada que mostrar (listado por defecto, busqueda sin criterio de
		 * texto, o contexto Vender).
		 *
		 * @returns {Object|null}
		 */
		matches_del_store() {
			return this.$store.state[this.model_name].global_search_matches
		},

		/**
		 * Contador que se incrementa solo en busquedas nuevas del usuario (nunca en paginacion).
		 * NotificacionCoincidencias.vue lo observa para saber cuando mostrarse.
		 *
		 * @returns {Number}
		 */
		matches_nonce_del_store() {
			return this.$store.state[this.model_name].global_search_matches_nonce
		},

		/**
		 * Mapa 'own:<key>' / 'relation:<relation>' -> etiqueta legible, para que
		 * NotificacionCoincidencias.vue traduzca el desglose crudo del backend a texto. Recorre
		 * ordered_props (propias) y relation_props (relaciones), que son las mismas listas que ya
		 * arman el desplegable de propiedades.
		 *
		 * @returns {Object}
		 */
		etiquetas_de_propiedades() {
			let mapa = {}
			this.ordered_props.forEach(function (item) {
				if (item.kind === 'own') {
					mapa['own:' + item.key] = item.text
				}
			})
			this.relation_props.forEach(function (item) {
				mapa['relation:' + item.relation] = item.text
			})
			return mapa
		},

		/**
		 * Props candidatas a "filtro fijo" (control propio a la par del input del buscador). A
		 * diferencia de own_props/relation_props, esta lista NO excluye las props con
		 * `not_show: true`: esa exclusion es correcta para la busqueda por texto (evita romper el
		 * render de props sin `text`) pero descartaria justamente el caso mas pedido
		 * (category_id, que en src/models/article.js tiene not_show: true). Criterio: tiene key y
		 * text (sin text no se puede etiquetar el control), pasa check_extencions, y es relacion
		 * (type search/select con key terminada en "_id") o numerica (type number).
		 *
		 * @returns {Array} [{ key, text, type }]
		 */
		props_filtrables() {
			let model_properties = require('@/models/' + this.model_name).default.properties
			// Mismo filtro por extension que own_props/relation_props: un cliente no debe ver
			// propiedades de extensiones que no tiene habilitadas.
			model_properties = this.check_extencions(model_properties)
			let result = []
			model_properties.forEach(function (property) {
				if (!property.key || !property.text) {
					return
				}
				let es_relacion = (property.type === 'search' || property.type === 'select')
					&& property.key.slice(-3) === '_id'
				let es_numerica = property.type === 'number'
				if (!es_relacion && !es_numerica) {
					return
				}
				result.push({ key: property.key, text: property.text, type: property.type })
			})
			return result
		},

		/**
		 * Keys de los filtros fijos ya agregados, para pintar el indicador visual en el
		 * desplegable (PropertiesDropdown.vue).
		 *
		 * @returns {Array}
		 */
		filtros_fijos_activos() {
			let keys = []
			this.filtros_fijos.forEach(function (filtro) {
				keys.push(filtro.key)
			})
			return keys
		},

		/**
		 * Configuracion ya guardada de la propiedad en edicion en el modal, si ya estaba agregada
		 * como filtro fijo. null si es la primera vez que se configura.
		 *
		 * @returns {Object|null}
		 */
		config_actual_en_edicion() {
			if (!this.property_en_configuracion) {
				return null
			}
			let self = this
			let encontrado = this.filtros_fijos.find(function (filtro) {
				return filtro.key === self.property_en_configuracion.key
			})
			return encontrado || null
		},

		/**
		 * Atajos asignados a otros filtros visibles del mismo buscador.
		 *
		 * @returns {Array} Símbolos que el formulario no puede volver a asignar.
		 */
		shortcuts_in_use() {
			// El atajo del filtro que se edita se puede conservar.
			const editing_key = this.property_en_configuracion && this.property_en_configuracion.key
			const shortcuts = []
			this.filtros_fijos.forEach(function (filter) {
				if (filter.key !== editing_key && filter.shortcut) {
					shortcuts.push(filter.shortcut)
				}
			})
			return shortcuts
		},

		/**
		 * Reserva espacio para escribir los atajos cuando hay alguno configurado.
		 *
		 * @returns {Boolean}
		 */
		has_fixed_filter_shortcuts() {
			return this.shortcuts_enabled && this.filtros_fijos.some(function (filter) {
				return !!filter.shortcut
			})
		},

		/**
		 * Calcula una vez los atajos visibles y el texto que se enviará al buscar.
		 *
		 * @returns {Object} Texto libre y atajos con sus valores.
		 */
		parsed_shortcuts() {
			return parse_fixed_filter_shortcuts(this.query_value, this.shortcuts_enabled === false ? [] : this.filtros_fijos)
		},

		/**
		 * True solo si entre las props tildadas (propias + relaciones) hay al menos una en modo
		 * 'alguna' y al menos una en 'todas' (prompt 07 del grupo 179). El conector solo tiene
		 * sentido cuando hay una mezcla de los dos modos; si son todas iguales, no hay nada que
		 * conectar y el control se oculta para no ensuciar el desplegable.
		 *
		 * @returns {Boolean}
		 */
		mostrar_conector() {
			let self = this
			let hay_alguna = false
			let hay_todas = false
			this.selected_props.forEach(function (key) {
				if (self.keywordModeDe(key) === 'todas') {
					hay_todas = true
				} else {
					hay_alguna = true
				}
			})
			this.selected_relations.forEach(function (key) {
				if (self.keywordModeDe(key) === 'todas') {
					hay_todas = true
				} else {
					hay_alguna = true
				}
			})
			return hay_alguna && hay_todas
		},

		/**
		 * Combina los `extra_filters` que manda el modulo por prop (ej: categoria/stock del
		 * Listado) con los filtros fijos que el usuario configuro desde el buscador. Si el
		 * usuario activo un filtro con la misma `key` que uno del modulo, el del usuario
		 * reemplaza al del modulo (no se manda la misma columna dos veces). Los filtros fijos
		 * "sin valor" (select en la opcion neutra, comparacion sin numero cargado) no se agregan.
		 * Los atajos se suman como condiciones independientes, aun si repiten una propiedad.
		 *
		 * @returns {Array} [{ key, operator, value }]
		 */
		extra_filters_finales() {
			// Arranca con una copia de los filtros del modulo, para no mutar la prop original.
			let combinados = []
			this.extra_filters.forEach(function (filtro) {
				combinados.push(filtro)
			})
			let self = this
			this.filtros_fijos.forEach(function (filtro) {
				let entrada = self.entradaDeFiltroFijo(filtro)
				if (!entrada) {
					// Filtro "sin valor": no se manda al backend.
					return
				}
				// Si el modulo ya mandaba esta misma key, la reemplaza; si no, la agrega.
				let index = -1
				combinados.forEach(function (existente, i) {
					if (existente.key === entrada.key) {
						index = i
					}
				})
				if (index === -1) {
					combinados.push(entrada)
				} else {
					combinados.splice(index, 1, entrada)
				}
			})
			this.parsed_shortcuts.shortcuts.forEach(function (shortcut) {
				combinados.push(shortcut.entry)
			})
			return combinados
		},
	},
	watch: {
		/** Mantiene al modal al tanto del texto editable, incluso si comienza con un criterio precargado. */
		estado_del_criterio: {
			immediate: true,
			handler(estado) {
				this.$emit('estado-criterio', estado)
			},
		},

		/** Cancela la espera si el dueño desactiva la opción con el buscador abierto. */
		busqueda_automatica_habilitada(habilitada) {
			if (!habilitada) {
				this.cancelar_busqueda_automatica()
			}
		},

		/** Una misma vista puede reutilizar el buscador para otro modelo al cambiar de módulo. */
		model_name() {
			this.cancelar_busqueda_automatica()
		},

		/**
		 * Si el buscador general deja de estar activo por una causa externa (ej: el botón
		 * "Quitar filtros" del grupo de al lado, que ahora también apaga global_search_payload),
		 * limpia el texto ingresado para que el input no quede mostrando un criterio que ya no
		 * representa lo que hay en pantalla. No rompe el propio botón "Limpiar búsqueda" del
		 * buscador general (que ya vacía query_value a mano en su método limpiar()): este watcher
		 * simplemente vuelve a hacer lo mismo, sin efecto extra.
		 *
		 * 🔴 Ademas de vaciar el texto resetea los VALORES de los filtros fijos (categoria, con/sin
		 * stock, etc): si no, los chips siguen mostrando "Categoria: Bebidas" arriba de una tabla
		 * que ya no esta filtrada por categoria. Es el mismo reseteo que hace limpiar().
		 *
		 * 🔴 El apagado por filtro de columna NO entra por aca: ese conserva el payload (con el
		 * orden adentro, ver aplicar_filtros_de_columna_exclusivos) y lo avisa con su propio
		 * contador, que se observa mas abajo. La guarda del medio --que corta cuando el payload
		 * sigue existiendo-- lo dejaria a mitad de camino, con el texto limpio y los chips puestos.
		 */
		is_filtered_by_buscador(nuevo_valor) {
			if (nuevo_valor) {
				return
			}

			this.cancelar_busqueda_automatica()
			this.query_value = ''
			// La busqueda que estaba hecha ya no rige: si vuelve a escribir el mismo texto, el aviso
			// de «Apretá Enter» tiene que aparecer (ronda 6, revision).
			this.criterio_buscado = ''

			// 🔴 Los filtros fijos se resetean SOLO cuando el que se apago fue el payload, y no
			// cuando el computed cayo por listado_por_defecto. La diferencia no es teorica: al
			// entrar a un modulo, runListadoPorDefecto setea el payload, deja listado_por_defecto
			// en false y recien en su .then() lo vuelve a poner en true, asi que este watcher
			// dispara UNA VEZ en cada entrada al modulo con el payload todavia puesto. Sin esta
			// guarda, si loadFiltrosFijos ya habia resuelto (es una carrera entre dos requests),
			// esa pasada le borraria al usuario el default_value que dejo configurado en sus
			// filtros fijos, y el modulo abriria con los controles en neutro sin que nadie lo pida.
			if (this.$store.state[this.model_name].global_search_payload) {
				return
			}

			this.resetear_valores_de_filtros_fijos()
		},

		/**
		 * El store aviso que un filtro de columna apago la busqueda general (exclusion mutua, Lucas
		 * 28/8/2026): se limpia lo que el buscador muestra --texto y valores de los filtros fijos--
		 * porque ya no representa nada de lo que hay en la tabla.
		 *
		 * 🔴 Va por un aviso propio del store y no por el watcher de is_filtered_by_buscador de
		 * arriba porque ese tiene una guarda que corta cuando el payload sigue existiendo -- y desde
		 * que la exclusion conserva el orden, el payload SIGUE existiendo. Sin este watcher los
		 * chips quedarian mostrando "Categoria: Bebidas" arriba de una tabla filtrada por columna.
		 *
		 * No hace falta guarda por el valor: el contador solo se mueve en ese apagado.
		 */
		buscador_apagado_nonce_del_store() {
			this.cancelar_busqueda_automatica()
			this.query_value = ''
			// Mismo motivo que en el watcher de is_filtered_by_buscador: la busqueda ya no rige.
			this.criterio_buscado = ''
			this.resetear_valores_de_filtros_fijos()
		},
	},
	created() {
		// Criterio con el que abre el input (ver la prop). Va primero: applyDefaultSelection() y
		// loadSelection() tocan las propiedades tildadas y no el texto, pero el orden deja claro que
		// esto es el estado inicial del input y no una reaccion a nada de lo de abajo.
		if (this.criterio_inicial) {
			this.query_value = '' + this.criterio_inicial
		}
		// Default inmediato (nunca queda vacio mientras carga) y despues se pisa con lo guardado.
		this.applyDefaultSelection()
		this.loadSelection()
		// Carga la configuracion de filtros fijos guardada (preference_type global_search_filters).
		this.loadFiltrosFijos()
	},
	beforeDestroy() {
		this.cancelar_busqueda_automatica()
		this.cancel_pending_fixed_filter_search()
		// Si quedo un debounce de persistSelection() pendiente (el usuario tildo algo y salio del
		// modulo antes de que se cumplieran los 400ms), se cancela el timer y se persiste una
		// ultima vez para no perder el cambio (prompt 01 del grupo 199). Fire and forget: no
		// bloquea la navegacion.
		if (this.persist_selection_timer) {
			clearTimeout(this.persist_selection_timer)
			this.persist_selection_timer = null
			this.persistSelection()
		}
	},
	methods: {
		/**
		 * Reinicia la espera ante una edición real del campo. Vue emite el input definitivo al
		 * terminar de componer caracteres, así que se ignoran los valores intermedios.
		 *
		 * @param {InputEvent} event Evento nativo del campo.
		 * @returns {void}
		 */
		programar_busqueda_automatica(event) {
			if (!this.busqueda_automatica_habilitada) {
				return
			}
			this.cancelar_busqueda_automatica()
			this.cancel_pending_fixed_filter_search()

			// Se conserva el texto exacto para descartar cambios externos antes de que venza la espera.
			const query = event.target.value
			if (event.target.composing || !query.trim()) {
				return
			}
			this.busqueda_automatica_timer = setTimeout(() => {
				this.busqueda_automatica_timer = null
				if (this.busqueda_automatica_habilitada && this.query_value === query) {
					this.buscar('automatico')
				}
			}, 2000)
		},

		/**
		 * Descarta el temporizador y cualquier búsqueda automática a la espera de filtros fijos.
		 * @returns {void}
		 */
		cancelar_busqueda_automatica() {
			if (this.busqueda_automatica_timer !== null) {
				clearTimeout(this.busqueda_automatica_timer)
				this.busqueda_automatica_timer = null
			}
			if (this.pending_fixed_filter_search && this.pending_fixed_filter_search.origin === 'automatico') {
				this.cancel_pending_fixed_filter_search()
			}
		},

		/**
		 * Modo de coincidencia de una propiedad ('alguna' o 'todas'). Si no hay valor guardado
		 * para esa key, devuelve 'alguna' (default nuevo del prompt 07 del grupo 179: el buscador
		 * general pasa a comportarse como el de Vender salvo que el usuario diga lo contrario).
		 *
		 * @param {String} key
		 * @returns {String} 'alguna' o 'todas'
		 */
		keywordModeDe(key) {
			return this.keyword_modes[key] || 'alguna'
		},

		/**
		 * Seleccion por defecto (sin preferencia guardada): las keys que declara la tabla
		 * `global_search_defaults` para este modelo (fallback 'name' para los modelos que no estan
		 * en la tabla, ej: los ABM), mas las `default_extra_props` que pase el modulo como override
		 * puntual.
		 *
		 * Las keys se reparten segun donde existan: las de own_props van a selected_props y las de
		 * relation_props a selected_relations. Antes esto terminaba siempre con
		 * `selected_relations = []`, asi que ningun default podia incluir una relacion — y la mitad
		 * de los defaults que pide la tabla son relaciones (cliente y empleado en Ventas, proveedor
		 * en Compras, cliente en Pedidos, sucursal y empleado en Cajas, concepto en Movimientos).
		 *
		 * Una key que no exista en ninguna de las dos listas se ignora sin error: own_props y
		 * relation_props ya pasaron por check_extencions, asi que una prop gateada por una extension
		 * que este cliente no tiene simplemente no esta. Por lo mismo el reparto se calcula cada vez
		 * que se aplica el default y no se cachea en `data`.
		 *
		 * @return {void}
		 */
		applyDefaultSelection() {
			// Keys disponibles hoy para este cliente, separadas por tipo.
			let own_disponibles = {}
			this.own_props.forEach(function (property) {
				own_disponibles[property.key] = true
			})
			let relation_disponibles = {}
			this.relation_props.forEach(function (property) {
				relation_disponibles[property.key] = true
			})

			// Tabla de defaults del modelo + las keys extra que pase el modulo (la prop se conserva
			// como override puntual, ya no hay ninguna vista que la use).
			let keys = global_search_default_keys(this.model_name)
			this.default_extra_props.forEach(function (key) {
				if (keys.indexOf(key) === -1) {
					keys.push(key)
				}
			})

			let default_props = []
			let default_relations = []
			keys.forEach(function (key) {
				if (own_disponibles[key] && default_props.indexOf(key) === -1) {
					default_props.push(key)
				} else if (relation_disponibles[key] && default_relations.indexOf(key) === -1) {
					default_relations.push(key)
				}
			})
			this.selected_props = default_props
			this.selected_relations = default_relations
		},

		/**
		 * Carga la seleccion guardada por usuario y modelo (preference_type global_search).
		 * Cache-first: si el cache global ya la trae, la aplica sincronico. Si no, la pide al
		 * backend (el show resuelve el fallback duenio->empleado). Nunca pisa una eleccion que el
		 * usuario ya empezo a tocar (selection_touched).
		 *
		 * @return {void}
		 */
		loadSelection() {
			// Cache-first tambien para el `settings.conector` a nivel modelo: se busca la fila
			// completa (no solo columns) en el cache global de table_column_preference, mismo
			// criterio que tableColumnPreferenceColumnsFromStore pero sin descartar `settings`.
			let cached_model = this.tableColumnPreferenceModelFromStore('global_search')
			if (cached_model && Array.isArray(cached_model.columns) && cached_model.columns.length) {
				this.applySelectionFromColumns(cached_model.columns)
				this.applyConectorFromSettings(cached_model.settings)
				return
			}
			this.$api.get('table-column-preference/' + this.model_name + '/global_search')
			.then(res => {
				if (this.selection_touched) {
					return
				}
				if (res.data && res.data.model && Array.isArray(res.data.model.columns) && res.data.model.columns.length) {
					this.applySelectionFromColumns(res.data.model.columns)
					this.applyConectorFromSettings(res.data.model.settings)
				} else {
					this.applyDefaultSelection()
				}
			})
			.catch(() => {
				if (!this.selection_touched) {
					this.applyDefaultSelection()
				}
			})
		},

		/**
		 * Busca la fila completa de una preferencia (no solo `columns`) en el cache global de
		 * table_column_preference. A diferencia del mixin tableColumnPreferenceColumnsFromStore
		 * (que solo devuelve `columns`), esta version local tambien expone `settings`, necesario
		 * para leer el `conector` a nivel modelo (prompt 07 del grupo 179).
		 *
		 * @param {String} preference_type
		 * @returns {Object|null}
		 */
		tableColumnPreferenceModelFromStore(preference_type) {
			let store_state = this.$store.state.table_column_preference
			if (!store_state || !Array.isArray(store_state.models) || !store_state.models.length) {
				return null
			}
			let self = this
			let found = null
			store_state.models.forEach(function (model) {
				if (model && model.model_name === self.model_name && model.preference_type === preference_type) {
					found = model
				}
			})
			return found
		},

		/**
		 * Reconstruye la seleccion desde las columnas guardadas: visible=true => tildada. Separa
		 * en props propias vs relaciones por pertenencia de la key (las relaciones terminan en
		 * "_id" y nunca colisionan con una prop propia). Ademas vuelca el `keyword_mode` de cada
		 * columna en `keyword_modes` (default 'alguna' si no vino guardado, ver keywordModeDe()).
		 *
		 * @param {Array} columns [{ key, visible, order, keyword_mode }]
		 * @return {void}
		 */
		applySelectionFromColumns(columns) {
			if (this.selection_touched) {
				return
			}
			let own_available = {}
			this.own_props.forEach(function (property) {
				own_available[property.key] = true
			})
			let relation_available = {}
			this.relation_props.forEach(function (property) {
				relation_available[property.key] = true
			})
			let own_keys = []
			let relation_keys = []
			let modes = {}
			columns.forEach(function (column) {
				if (!column || !column.key) {
					return
				}
				// keyword_mode se guarda para toda columna que lo tenga, este o no tildada hoy: asi
				// no se pierde la eleccion del usuario si destilda y vuelve a tildar la prop despues.
				if (column.keyword_mode === 'todas' || column.keyword_mode === 'alguna') {
					modes[column.key] = column.keyword_mode
				}
				if (!column.visible) {
					return
				}
				if (own_available[column.key]) {
					own_keys.push(column.key)
				} else if (relation_available[column.key]) {
					relation_keys.push(column.key)
				}
			})
			this.selected_props = own_keys
			this.selected_relations = relation_keys
			this.keyword_modes = modes
		},

		/**
		 * Vuelca el `conector` guardado a nivel modelo (fila `settings` de la preferencia) en el
		 * data local, con default 'or' si no hay nada guardado todavia. Nunca pisa lo que el
		 * usuario ya toco (mismo criterio que selection_touched para el resto de la seleccion).
		 *
		 * @param {Object|null|undefined} settings { conector }
		 * @return {void}
		 */
		applyConectorFromSettings(settings) {
			if (this.selection_touched) {
				return
			}
			if (settings && (settings.conector === 'or' || settings.conector === 'and')) {
				this.conector = settings.conector
			}
		},

		/**
		 * Handler unico del toggle emitido por el desplegable. Marca que el usuario toco la
		 * seleccion y enruta al metodo correcto segun el tipo de prop.
		 *
		 * @param {Object} payload { key, kind }
		 * @return {void}
		 */
		onToggle(payload) {
			this.selection_touched = true
			if (payload.kind === 'own') {
				this.toggleProp(payload.key)
			} else {
				this.toggleRelation(payload.key)
			}
			// Persiste solo (con debounce) al tildar/destildar (prompt 01 del grupo 199): ya no
			// hace falta ejecutar una busqueda para que la seleccion quede guardada.
			this.schedulePersistSelection()
		},

		/**
		 * Handler del click en el NOMBRE de una propiedad (evento 'configure' del desplegable).
		 * Busca la prop primero en props_filtrables (relacion/numerica); si no esta ahi (ej: una
		 * prop de texto, que no es filtrable como control fijo) cae a la definicion cruda del
		 * modelo, para que el modal igual se abra y muestre el mensaje de "no soportado" en vez de
		 * quedarse sin reaccionar al click.
		 *
		 * @param {Object} payload { key, kind }
		 * @return {void}
		 */
		onConfigure(payload) {
			let self = this
			let encontrada = this.props_filtrables.find(function (property) {
				return property.key === payload.key
			})
			if (!encontrada) {
				let model_properties = this.check_extencions(require('@/models/' + this.model_name).default.properties)
				let cruda = model_properties.find(function (property) {
					return property.key === payload.key
				})
				encontrada = cruda ? { key: cruda.key, text: cruda.text, type: cruda.type } : { key: payload.key, text: payload.key, type: null }
			}
			this.property_en_configuracion = encontrada
			this.$bvModal.show(this.model_name + '-filtro-fijo-modal')
		},

		/**
		 * Carga la configuracion de filtros fijos guardada por usuario y modelo (preference_type
		 * global_search_filters). Cache-first (mismo patron que loadSelection): si el cache global
		 * ya la trae, la aplica sincronico; si no, la pide al backend. Nunca pisa una configuracion
		 * que el usuario ya empezo a tocar (filtros_touched).
		 *
		 * @return {void}
		 */
		loadFiltrosFijos() {
			let cached = this.tableColumnPreferenceColumnsFromStore(this.model_name, 'global_search_filters')
			if (cached && cached.length) {
				this.applyFiltrosFijosFromColumns(cached)
				return
			}
			this.loading_fixed_filter_preferences = true
			this.$api.get('table-column-preference/' + this.model_name + '/global_search_filters')
			.then(res => {
				if (this.filtros_touched) {
					return
				}
				if (res.data && res.data.model && Array.isArray(res.data.model.columns) && res.data.model.columns.length) {
					this.applyFiltrosFijosFromColumns(res.data.model.columns)
				} else {
					// No existe preferencia guardada para este usuario/modelo (ni cache ni fila en
					// el backend): se siembra la configuracion por defecto del modulo, si trajo
					// alguna (prompt 09 del grupo 179).
					this.sembrarFiltrosFijosPorDefecto()
				}
			})
			.catch(() => {
				// Error de red (no "sin preferencia guardada", eso ya devuelve 200 con model null):
				// se deja vacio, no se siembra nada para no persistir en falso ante una falla real
				// de conexion. Se vuelve a intentar en el proximo montaje del componente.
			})
			.then(() => {
				this.loading_fixed_filter_preferences = false
				this.run_pending_fixed_filter_search()
			})
		},

		/**
		 * Retoma una búsqueda si el usuario mantiene el texto que pidió buscar.
		 *
		 * @returns {void}
		 */
		run_pending_fixed_filter_search() {
			// Copia local antes de soltar la espera, tanto por respuesta como por tiempo límite.
			const pending = this.pending_fixed_filter_search
			this.cancel_pending_fixed_filter_search()
			if (pending && pending.query === this.query_value) {
				this.buscar(pending.origin, false)
			}
		},

		/**
		 * Descarta una búsqueda pendiente y cancela su tiempo límite.
		 *
		 * @returns {void}
		 */
		cancel_pending_fixed_filter_search() {
			this.pending_fixed_filter_search = null
			if (this.pending_fixed_filter_search_timer !== null) {
				clearTimeout(this.pending_fixed_filter_search_timer)
				this.pending_fixed_filter_search_timer = null
			}
		},

		/**
		 * Siembra `filtros_fijos_por_defecto` como configuracion inicial de filtros fijos, SOLO
		 * cuando este usuario/modelo nunca tuvo preferencia guardada (ver loadFiltrosFijos). Arma
		 * columnas "visible:true" con la misma forma que persistFiltrosFijos y reusa
		 * applyFiltrosFijosFromColumns para no duplicar la logica de reconstruccion (filtrado por
		 * props_filtrables disponibles hoy, completado de text/type, valor inicial de cada
		 * control). Persiste de inmediato: a partir de aca es una preferencia normal del usuario,
		 * que puede modificar o borrar sin que se vuelva a sembrar en la proxima carga.
		 *
		 * @return {void}
		 */
		sembrarFiltrosFijosPorDefecto() {
			if (this.filtros_touched || !this.filtros_fijos_por_defecto.length) {
				return
			}
			let columns = []
			this.filtros_fijos_por_defecto.forEach(function (filtro) {
				columns.push({
					key: filtro.key,
					visible: true,
					filter_kind: filtro.filter_kind,
					operator: filtro.operator,
					default_value: filtro.default_value,
				})
			})
			this.applyFiltrosFijosFromColumns(columns)
			this.persistFiltrosFijos()
		},

		/**
		 * Reconstruye `filtros_fijos` / `filtros_values` desde las columnas guardadas. Se queda
		 * solo con las columnas `visible: true` cuya key siga existiendo en `props_filtrables`
		 * (una prop que dejo de existir por una extension desactivada se ignora en silencio),
		 * respeta el `order` guardado, y completa `text`/`type` desde `props_filtrables`. Ademas
		 * guarda TODAS las columnas (activas o no) en `filtros_historial`, para no perder la
		 * configuracion de una columna desactivada al volver a persistir.
		 *
		 * @param {Array} columns [{ key, visible, order, filter_kind, operator, default_value }]
		 * @return {void}
		 */
		applyFiltrosFijosFromColumns(columns) {
			if (this.filtros_touched) {
				return
			}
			// Guarda el historial completo (visible o no) para no perderlo al persistir despues.
			let historial = {}
			columns.forEach(function (column) {
				if (column && column.key) {
					historial[column.key] = column
				}
			})
			this.filtros_historial = historial

			// Props filtrables disponibles hoy para este cliente (respeta extensiones activas).
			let disponibles = {}
			this.props_filtrables.forEach(function (property) {
				disponibles[property.key] = property
			})

			let visibles = columns.filter(function (column) {
				return column && column.visible && column.key && disponibles[column.key]
			})
			visibles.sort(function (a, b) {
				return (a.order || 0) - (b.order || 0)
			})

			let filtros = []
			let values = {}
			let self = this
			visibles.forEach(function (column) {
				let property = disponibles[column.key]
				let filtro = {
					key: column.key,
					text: property.text,
					type: property.type,
					filter_kind: column.filter_kind,
					operator: column.operator,
					default_value: column.default_value,
					shortcut: column.shortcut || null,
				}
				filtros.push(filtro)
				values[column.key] = self.valorInicialDeFiltro(filtro)
			})
			this.filtros_fijos = filtros
			this.filtros_values = values
		},

		/**
		 * Valor con el que arranca el control de un filtro fijo: el `default_value` guardado si
		 * hay uno cargado, o si no el valor neutro (sin filtro activo) segun su `filter_kind`.
		 *
		 * @param {Object} filtro
		 * @returns {*}
		 */
		valorInicialDeFiltro(filtro) {
			if (typeof filtro.default_value !== 'undefined' && filtro.default_value !== null && filtro.default_value !== '') {
				return filtro.default_value
			}
			return this.valorNeutroFiltro(filtro)
		},

		/**
		 * Valor neutro (sin filtro activo) segun el filter_kind: 0 para relacion (misma
		 * convencion que get_options_simple), string vacio para comparacion numerica, 'todos'
		 * para presencia de valor.
		 *
		 * @param {Object} filtro
		 * @returns {*}
		 */
		valorNeutroFiltro(filtro) {
			if (filtro.filter_kind === 'relation') {
				return 0
			}
			if (filtro.filter_kind === 'numeric_comparison') {
				return ''
			}
			return 'todos'
		},

		/**
		 * Handler del evento 'input' de FiltrosFijos.vue: actualiza el valor elegido para un
		 * filtro fijo puntual. No persiste (solo se persiste la configuracion, no el valor
		 * elegido en cada busqueda).
		 *
		 * @param {Object} payload { key, value }
		 * @return {void}
		 */
		onInputFiltroFijo(payload) {
			this.filtros_touched = true
			this.$set(this.filtros_values, payload.key, payload.value)
			this.avisarCambioDeCriterios()
		},

		/**
		 * Avisa que el usuario cambio los criterios de busqueda. No el texto --de eso ya se entera
		 * quien escucha el teclado del input-- sino todo lo demas: los filtros fijos (alta, baja y
		 * cambio de valor), las propiedades tildadas, el modo de coincidencia y el conector.
		 *
		 * Existe por el atajo del segundo Enter del modal de busqueda: despues de buscar, el Enter
		 * siguiente selecciona el resultado en vez de volver a buscar. Ese atajo solo se apagaba
		 * tipeando en el campo de texto, asi que agregar un filtro dejaba prendido el atajo y el
		 * Enter siguiente seleccionaba el resultado VIEJO --calculado sin ese filtro--. Lo reporto
		 * Lucas el 12/8/2026 y es el motivo de la mision 39.
		 *
		 * 🔴 Se emite desde los handlers de interaccion y NO desde un watcher con `deep: true` sobre
		 * `filtros_fijos`/`filtros_values`/`selected_props`, aunque parezca mas corto: la siembra
		 * inicial y la restauracion de la configuracion guardada escriben esas mismas variables, y
		 * no son cambios del usuario. Un watcher no las puede distinguir y apagaria el atajo apenas
		 * se abre el buscador, que es exactamente el modo de falla silencioso de este arreglo.
		 *
		 * @return {void}
		 */
		avisarCambioDeCriterios() {
			this.$emit('criterios-cambiaron')
		},

		/**
		 * Arma la entrada de extra_filters que produce un filtro fijo, segun su filter_kind y el
		 * valor actual elegido. Devuelve null si el filtro esta en su valor neutro ("sin filtro"),
		 * caso en el que no debe mandarse al backend.
		 *
		 * @param {Object} filtro
		 * @returns {Object|null} { key, operator, value } o null
		 */
		entradaDeFiltroFijo(filtro) {
			let value = this.filtros_values[filtro.key]
			if (filtro.filter_kind === 'relation') {
				// 0 es la opcion "Seleccione..." de get_options_simple: no hay filtro elegido.
				if (value === 0 || value === null || value === '' || typeof value === 'undefined') {
					return null
				}
				return { key: filtro.key, operator: '=', value: value }
			}
			if (filtro.filter_kind === 'numeric_comparison') {
				// Ojo: 0 SI es un valor valido (ej: stock igual a 0), no se descarta.
				if (value === '' || value === null || typeof value === 'undefined') {
					return null
				}
				return { key: filtro.key, operator: filtro.operator, value: value }
			}
			if (filtro.filter_kind === 'numeric_presence') {
				if (value === 'todos' || value === '' || value === null || typeof value === 'undefined') {
					return null
				}
				return { key: filtro.key, operator: 'numeric_presence', value: value }
			}
			return null
		},

		/**
		 * Handler del evento 'agregar' de FiltroFijoModal.vue (o de reconfigurar uno ya existente):
		 * guarda (o actualiza) la configuracion del filtro fijo, inicializa su valor, marca que el
		 * usuario toco la configuracion y la persiste contra el backend.
		 *
		 * @param {Object} config { key, filter_kind, operator, default_value, shortcut }
		 * @return {void}
		 */
		onAgregarFiltroFijo(config) {
			this.filtros_touched = true

			// Completa text/type desde props_filtrables para poder etiquetar el control.
			let property = this.props_filtrables.find(function (prop) {
				return prop.key === config.key
			})
			let filtro = {
				key: config.key,
				text: property ? property.text : config.key,
				type: property ? property.type : null,
				filter_kind: config.filter_kind,
				operator: config.operator,
				default_value: config.default_value,
				shortcut: config.shortcut || null,
			}

			let index = -1
			this.filtros_fijos.forEach(function (item, i) {
				if (item.key === filtro.key) {
					index = i
				}
			})
			if (index === -1) {
				this.filtros_fijos.push(filtro)
			} else {
				this.filtros_fijos.splice(index, 1, filtro)
			}
			this.$set(this.filtros_values, filtro.key, this.valorInicialDeFiltro(filtro))
			this.avisarCambioDeCriterios()

			// Actualiza el historial (para el proximo persist) y persiste ya mismo.
			this.filtros_historial[filtro.key] = {
				key: filtro.key,
				visible: true,
				filter_kind: filtro.filter_kind,
				operator: filtro.operator,
				default_value: filtro.default_value,
				shortcut: filtro.shortcut,
			}
			this.persistFiltrosFijos()
		},

		/**
		 * Handler del evento 'quitar' de FiltroFijoModal.vue (o del boton x de la barra): saca la
		 * propiedad del estado local `filtros_fijos`/`filtros_values`, marca que el usuario toco la
		 * configuracion, y persiste contra el backend guardando la columna como visible: false
		 * (no se pierde su configuracion previa).
		 *
		 * @param {Object} payload { key }
		 * @return {void}
		 */
		onQuitarFiltroFijo(payload) {
			this.filtros_touched = true

			let index = -1
			this.filtros_fijos.forEach(function (filtro, i) {
				if (filtro.key === payload.key) {
					index = i
				}
			})
			if (index !== -1) {
				this.filtros_fijos.splice(index, 1)
			}
			this.$delete(this.filtros_values, payload.key)
			this.avisarCambioDeCriterios()

			// Conserva la configuración del control y libera el símbolo para otro filtro.
			let historial_previo = this.filtros_historial[payload.key] || {}
			this.filtros_historial[payload.key] = Object.assign({}, historial_previo, {
				key: payload.key,
				visible: false,
				shortcut: null,
			})
			this.persistFiltrosFijos()
		},

		/**
		 * Handler del evento 'set-keyword-mode' del desplegable: cambia el modo de coincidencia de
		 * UNA propiedad puntual. Persiste solo, con debounce (prompt 01 del grupo 199): ya no hace
		 * falta ejecutar una busqueda para que el cambio quede guardado.
		 *
		 * @param {Object} payload { key, kind, mode } mode: 'alguna' o 'todas'
		 * @return {void}
		 */
		onSetKeywordMode(payload) {
			this.selection_touched = true
			this.$set(this.keyword_modes, payload.key, payload.mode)
			this.schedulePersistSelection()
			this.avisarCambioDeCriterios()
		},

		/**
		 * Handler del evento 'set-preset' del desplegable: aplica 'alguna' o 'todas' a TODAS las
		 * props actualmente tildadas (propias + relaciones) de una sola vez.
		 *
		 * @param {String} preset 'distribuida' (-> 'alguna') o 'estricta' (-> 'todas')
		 * @return {void}
		 */
		onSetPreset(preset) {
			this.selection_touched = true
			let mode = preset === 'estricta' ? 'todas' : 'alguna'
			let modes = Object.assign({}, this.keyword_modes)
			this.selected_props.forEach(function (key) {
				modes[key] = mode
			})
			this.selected_relations.forEach(function (key) {
				modes[key] = mode
			})
			this.keyword_modes = modes
			this.schedulePersistSelection()
			this.avisarCambioDeCriterios()
		},

		/**
		 * Handler del evento 'set-conector' del desplegable: cambia el conector a nivel modelo.
		 *
		 * @param {String} value 'or' o 'and'
		 * @return {void}
		 */
		onSetConector(value) {
			this.selection_touched = true
			this.conector = value
			this.schedulePersistSelection()
			this.avisarCambioDeCriterios()
		},

		/**
		 * Tilda/destilda una prop propia de la busqueda.
		 *
		 * @param {String} key
		 * @return {void}
		 */
		toggleProp(key) {
			let index = this.selected_props.indexOf(key)
			if (index === -1) {
				this.selected_props.push(key)
			} else {
				this.selected_props.splice(index, 1)
			}
			this.avisarCambioDeCriterios()
		},

		/**
		 * Tilda/destilda una relacion de la busqueda.
		 *
		 * @param {String} key
		 * @return {void}
		 */
		toggleRelation(key) {
			let index = this.selected_relations.indexOf(key)
			if (index === -1) {
				this.selected_relations.push(key)
			} else {
				this.selected_relations.splice(index, 1)
			}
			this.avisarCambioDeCriterios()
		},

		/**
		 * Tilda todas las props buscables (propias + relaciones).
		 *
		 * @return {void}
		 */
		selectAll() {
			this.selection_touched = true
			let own_keys = []
			this.own_props.forEach(function (property) {
				own_keys.push(property.key)
			})
			let relation_keys = []
			this.relation_props.forEach(function (property) {
				relation_keys.push(property.key)
			})
			this.selected_props = own_keys
			this.selected_relations = relation_keys
			this.schedulePersistSelection()
			this.avisarCambioDeCriterios()
		},

		/**
		 * Destilda todas las props buscables.
		 *
		 * @return {void}
		 */
		deselectAll() {
			this.selection_touched = true
			this.selected_props = []
			this.selected_relations = []
			this.schedulePersistSelection()
			this.avisarCambioDeCriterios()
		},

		/**
		 * Ejecuta la busqueda general: arma el payload (props/relaciones tildadas + extra_filters)
		 * y lo despacha a `runGlobalSearch`. Sin minimo ni maximo de caracteres (Lucas, 23/7/2026):
		 * solo se frena el caso realmente vacio (sin texto y sin extra_filters activos). Ademas
		 * persiste la seleccion actual.
		 *
		 * @param {String} [origen] 'enter' | 'lupa' | 'automatico'. El modal usa el origen para
		 *                          reservar el atajo de selección para el teclado.
		 * @param {Boolean} [wait_for_filters] Esperar preferencias si la búsqueda parece tener atajos.
		 * @return {void}
		 */
		buscar(origen, wait_for_filters = true) {
			this.cancelar_busqueda_automatica()
			// Un símbolo podría ser texto o un atajo. Espera sólo si falta el GET que lo distingue.
			if (wait_for_filters && this.loading_fixed_filter_preferences && !this.filtros_touched
				&& this.shortcuts_enabled !== false && has_potential_fixed_filter_shortcut(this.query_value)) {
				this.pending_fixed_filter_search = { query: this.query_value, origin: origen }
				if (this.pending_fixed_filter_search_timer === null) {
					// Si la red demora, usa lo que se conoce sin cancelar la carga de preferencias.
					this.pending_fixed_filter_search_timer = setTimeout(() => this.run_pending_fixed_filter_search(), 3000)
				}
				return
			}
			this.cancel_pending_fixed_filter_search()

			// El texto editable puede tener sólo atajos. En ese caso se buscan los filtros solos.
			const query_text = this.parsed_shortcuts.text
			// Si hay extra_filters activos (del modulo y/o filtros fijos del usuario ya
			// combinados), se permite buscar sin texto (ej: solo por categoria).
			let has_extra_filters = this.extra_filters_finales && this.extra_filters_finales.length > 0

			// Sin criterio de texto y sin filtros fijos no hay nada que buscar. Antes el minimo era de
			// 2 caracteres; Lucas lo saco a proposito el 23/7/2026: se busca con una sola letra y con
			// todas las palabras que haga falta, sin minimo ni maximo.
			if (query_text.trim().length === 0 && !has_extra_filters) {
				if (origen === 'automatico') {
					return
				}
				if (this.modo !== 'modal') {
					this.$toast.info(TEXTO_BUSCADOR_VACIO)
					return
				}

				// 🔴 En modo modal el Enter sin criterio NO se puede tragar en silencio. El modal de
				// busqueda abre con resultados precargados (los primeros 10 del store, ver
				// setPreviewResults en search/Index.vue) y el usuario tiene que poder elegir uno con
				// Enter sin haber tecleado nada. Como este componente es el unico que escucha el
				// Enter del input, hasta este aviso ese Enter no llegaba a ningun lado.
				//
				// Solo para el Enter: la lupa dice "buscar" y con el criterio vacio no tiene nada que
				// buscar ni nada que elegir por su cuenta -- que un boton que dice Buscar te
				// seleccione un resultado es la misma confusion que Lucas reporto el 12/8/2026.
				if (origen !== 'lupa') {
					this.$emit('enter-sin-criterio')
				}
				return
			}

			// Arma relation_props con la forma que espera el backend: { relation, props, keyword_mode }.
			// keyword_mode viaja a nivel de la relacion completa (todas las props internas de esa
			// relacion comparten el modo de la propiedad "_id" tildada, ver prompt 03 del grupo 179).
			let relation_props_payload = []
			let relation_props_disponibles = this.relation_props
			let self = this
			this.selected_relations.forEach(function (relation_key) {
				let relation_prop = relation_props_disponibles.find(function (item) {
					return item.key === relation_key
				})
				if (relation_prop) {
					relation_props_payload.push({
						relation: relation_prop.relation,
						props: relation_prop.props,
						keyword_mode: self.keywordModeDe(relation_key),
					})
				}
			})

			// props pasa de ser un array de strings a un array de objetos { key, keyword_mode }
			// (prompt 07 del grupo 179): el backend acepta las dos formas (ver prompt 03), pero
			// desde este componente siempre se manda la forma nueva.
			let props_payload = []
			this.selected_props.forEach(function (key) {
				props_payload.push({ key: key, keyword_mode: self.keywordModeDe(key) })
			})

			// Lo escrito ya se busco: se apaga el aviso de «Apretá Enter» (ver aviso_enter). Va antes
			// de despachar porque las dos ramas de abajo buscan con este mismo texto.
			this.criterio_buscado = this.query_value

			let payload = {
				// Se llama `query_value`, no `query`: en el backend `$request->query` es el
				// InputBag de Symfony y no el input del mismo nombre.
				query_value: query_text,
				props: props_payload,
				relation_props: relation_props_payload,
				// Conector a nivel modelo ('or'/'and'): une el grupo de props en modo 'todas' con
				// el grupo en modo 'alguna' (ver prompt 03 del grupo 179 para la semantica exacta).
				conector: this.conector,
				extra_filters: this.extra_filters_finales,
			}

			if (this.modo === 'modal') {
				// Modo embebido (prompt 08 del grupo 179): no toca el store, el modal de busqueda
				// (Modal.vue) es quien decide que hacer con este payload (armar el POST a
				// global-search, filtrar en memoria si esta offline, etc).
				//
				// `origen` viaja SOLO por esta rama y no dentro del payload de arriba: en modo
				// header ese mismo objeto se despacha a runGlobalSearch, que lo guarda en el store
				// y lo remanda en cada pagina, o sea que un campo que solo le sirve al modal
				// terminaria viajando al backend en cada busqueda del sistema.
				//
				// Se normaliza en vez de confiar en el argumento: un `@keyup.enter="buscar"`
				// enganchado sin parentesis pasaria su KeyboardEvent, y un evento no es un origen.
				// El modal usa el texto crudo al reabrir. Al servidor le llega el texto sin tokens.
				const modal_payload = Object.assign({}, payload, {
					origen: ['lupa', 'automatico'].includes(origen) ? origen : 'enter',
				})
				if (this.parsed_shortcuts.shortcuts.length) {
					modal_payload.raw_query_value = this.query_value
				}
				this.$emit('buscar', modal_payload)
			} else {
				payload.page = 1
				// Exclusion mutua con los filtros de columna (Lucas, 28/8/2026): "o busca por el
				// buscador general o busca por las columnas... no se deben de poder combinar". La
				// action limpia los criterios de las columnas y RECIEN AHI dispara runGlobalSearch;
				// el orden importa porque runGlobalSearch lee state.filters en vivo al armar el
				// request (ver la doc de la action en src/store/__base_store.js).
				//
				// 🔴 Va ADENTRO de este else y no arriba del `if`: la rama `modo === 'modal'` sale sin
				// tocar el store a proposito. Si el limpiado quedara afuera, elegir un proveedor desde
				// el modal de busqueda de una compra le borraria los filtros de columna al Listado de
				// articulos, que no tiene nada que ver con lo que el usuario esta haciendo.
				this.$store.dispatch(this.model_name + '/aplicar_busqueda_general_exclusiva', payload)
			}

			// Guarda la seleccion actual como preferencia del usuario para este modelo (identico en
			// los dos modos: es la misma configuracion de busqueda). Si quedo un debounce agendado
			// por un tilde reciente, se cancela para no mandar dos PUT casi seguidos (prompt 01 del
			// grupo 199).
			if (this.persist_selection_timer) {
				clearTimeout(this.persist_selection_timer)
				this.persist_selection_timer = null
			}
			this.persistSelection()
		},

		/**
		 * Agenda la persistencia de la seleccion del desplegable (prompt 01 del grupo 199). Se llama
		 * en cada cambio del usuario (tildar, modo, presets, conector, todas/ninguna). El debounce
		 * coalesce las rafagas de clics en un solo PUT: sin el, tildar cinco propiedades seguidas
		 * mandaria cinco PUT mas cinco refrescos del cache global.
		 *
		 * @return {void}
		 */
		schedulePersistSelection() {
			if (this.persist_selection_timer) {
				clearTimeout(this.persist_selection_timer)
			}
			this.persist_selection_timer = setTimeout(() => {
				this.persist_selection_timer = null
				this.persistSelection()
			}, 400)
		},

		/**
		 * Persiste que props quedan tildadas para la busqueda rapida (preference_type
		 * global_search), por usuario y modelo. visible=true => tildada. Suma tambien el
		 * `keyword_mode` de cada columna y el `conector` a nivel modelo en `settings` (prompt 07
		 * del grupo 179). Fire and forget: no bloquea la busqueda. Al guardar, refresca el cache
		 * global para que la proxima vez (u otra vista) se cargue la seleccion nueva.
		 *
		 * Se serializa (prompt 01 del grupo 199): el backend hace `updateOrCreate`, que no es
		 * atomico, asi que dos PUT simultaneos del mismo usuario/modelo/tipo pueden llegar a crear
		 * filas duplicadas. Si entra un cambio nuevo mientras hay un PUT esperando respuesta, se
		 * marca pendiente y se re-manda al terminar, con el estado ya actualizado.
		 *
		 * @return {void}
		 */
		persistSelection() {
			// Una sola llamada en vuelo por vez: updateOrCreate del backend no es atomico y dos PUT
			// simultaneos del mismo usuario/modelo/tipo pueden duplicar la fila. Si entra un cambio
			// nuevo mientras hay uno esperando respuesta, se marca pendiente y se re-manda al final
			// con el estado ya actualizado.
			if (this.persist_selection_in_flight) {
				this.persist_selection_pending = true
				return
			}

			this.persist_selection_in_flight = true

			let columns = []
			let order = 0
			let self = this
			this.ordered_props.forEach(function (item) {
				let is_selected = item.kind === 'own'
					? self.selected_props.indexOf(item.key) !== -1
					: self.selected_relations.indexOf(item.key) !== -1
				columns.push({
					key: item.key,
					visible: is_selected,
					order: order,
					// Modo de coincidencia de esta propiedad (prompt 07 del grupo 179): se manda
					// siempre, este o no tildada hoy, para no perder la eleccion del usuario si
					// destilda y vuelve a tildar la prop mas adelante.
					keyword_mode: self.keywordModeDe(item.key),
				})
				order++
			})
			this.$api.put('table-column-preference/' + this.model_name + '/global_search', {
				columns: columns,
				// Conector a nivel modelo ('or'/'and'), fuera de las columnas.
				settings: { conector: this.conector },
			})
			.then(() => {
				this.$store.dispatch('table_column_preference/getModels')
			})
			.catch(err => {
				console.log('buscador-general: no se pudo guardar la seleccion de propiedades', err)
			})
			.then(() => {
				// Libera la bandera de "en vuelo" (tanto si el PUT salio bien como si fallo, ver el
				// catch de arriba) y, si llego un cambio nuevo mientras se esperaba la respuesta,
				// vuelve a persistir con el estado ya actualizado.
				this.persist_selection_in_flight = false
				if (this.persist_selection_pending) {
					this.persist_selection_pending = false
					this.persistSelection()
				}
			})
		},

		/**
		 * Persiste la configuracion de filtros fijos (preference_type global_search_filters), por
		 * usuario y modelo. Manda las columnas activas (filtros_fijos, visible:true) mas las que
		 * el usuario desactivo en algun momento (visible:false, desde filtros_historial) para no
		 * perder su configuracion previa. Como persistSelection(), serializa los PUT para que
		 * una respuesta tardía no deje una edición anterior como última configuración.
		 *
		 * @return {void}
		 */
		persistFiltrosFijos() {
			if (this.persist_fixed_filters_in_flight) {
				this.persist_fixed_filters_pending = true
				return
			}
			this.persist_fixed_filters_in_flight = true

			let columns = []
			let order = 0

			// Primero las columnas activas, en el orden en que estan agregadas.
			this.filtros_fijos.forEach(function (filtro) {
				columns.push({
					key: filtro.key,
					visible: true,
					order: order,
					filter_kind: filtro.filter_kind,
					operator: filtro.operator,
					default_value: filtro.default_value,
					shortcut: filtro.shortcut || null,
				})
				order++
			})

			// Despues, las que estan en el historial pero no activas ahora mismo (el usuario las
			// quito en algun momento): se mandan con visible:false para no perder su config.
			let activas = {}
			this.filtros_fijos.forEach(function (filtro) {
				activas[filtro.key] = true
			})
			let historial = this.filtros_historial
			Object.keys(historial).forEach(function (key) {
				if (activas[key]) {
					return
				}
				let previa = historial[key]
				columns.push({
					key: key,
					visible: false,
					order: order,
					filter_kind: previa.filter_kind,
					operator: previa.operator,
					default_value: previa.default_value,
				})
				order++
			})

			this.$api.put('table-column-preference/' + this.model_name + '/global_search_filters', { columns: columns })
			.then(response => {
				// La siguiente instancia del buscador debe abrir ya con la configuración guardada.
				const saved = response && response.data && response.data.model
				if (saved) {
					this.$store.commit('table_column_preference/add', saved)
				} else {
					this.$store.dispatch('table_column_preference/getModels')
				}
			})
			.catch(err => {
				console.log('buscador-general: no se pudo guardar la configuracion de filtros fijos', err)
			})
			.then(() => {
				this.persist_fixed_filters_in_flight = false
				if (this.persist_fixed_filters_pending) {
					this.persist_fixed_filters_pending = false
					this.persistFiltrosFijos()
				}
			})
		},

		/**
		 * Limpia el criterio de texto, resetea el filtered del store (mismos commits que
		 * BuscadorRapido) y limpia el payload persistido del buscador general. Ademas resetea los
		 * VALORES elegidos en los filtros fijos a su estado neutro (los controles siguen ahi,
		 * vacios: la configuracion no se borra, solo se limpia lo tipeado/elegido). Al terminar,
		 * dispatchea runListadoPorDefecto (prompt 04 del grupo 221): sin esto la tabla quedaria
		 * mostrando los modelos viejos que ya estaban en memoria (filtered vacio de golpe), en vez
		 * de volver al listado completo paginado por id descendente.
		 *
		 * @return {void}
		 */
		limpiar() {
			this.cancelar_busqueda_automatica()
			this.cancel_pending_fixed_filter_search()
			this.query_value = ''
			this.criterio_buscado = ''
			this.resetear_valores_de_filtros_fijos()

			if (this.modo === 'modal') {
				// Modo embebido (prompt 08 del grupo 179): solo resetea el estado interno (ya hecho
				// arriba) y avisa al consumidor; el modal decide que limpiar de lo suyo. No toca el
				// store, por eso tampoco dispatchea runListadoPorDefecto aca.
				this.$emit('limpiar')
				return
			}

			this.$store.commit(this.model_name + '/setFiltered', [])
			this.$store.commit(this.model_name + '/setIsFiltered', false)
			this.$store.commit(this.model_name + '/setSelected', [])
			this.$store.commit(this.model_name + '/setFilterPage', 1)
			this.$store.commit(this.model_name + '/setTotalFilterPages', null)
			this.$store.commit(this.model_name + '/setTotalFilterResults', 0)
			this.$store.commit(this.model_name + '/set_filtered_without_filter_form', false)
			this.$store.commit(this.model_name + '/setGlobalSearchPayload', null)
			this.$store.commit(this.model_name + '/setGlobalSearchMatches', { matches: null, es_busqueda_nueva: false })

			// Vuelve al listado completo paginado (orden id DESC) en vez de dejar la tabla con lo
			// que haya quedado en memoria de la busqueda que se acaba de limpiar.
			this.$store.dispatch(this.model_name + '/runListadoPorDefecto')
		},

		/**
		 * Deja los filtros fijos en su valor neutro: los controles siguen ahi, vacios (se limpia lo
		 * elegido, no la configuracion que el usuario guardo).
		 *
		 * Se reconstruye el objeto completo en vez de tocar clave por clave: en Vue 2 agregar o
		 * borrar claves sueltas de un objeto no es reactivo, y reasignar filtros_values evita tener
		 * que ir con $set/$delete uno por uno.
		 *
		 * @return {void}
		 */
		resetear_valores_de_filtros_fijos() {
			let values = {}
			let self = this
			this.filtros_fijos.forEach(function (filtro) {
				values[filtro.key] = self.valorNeutroFiltro(filtro)
			})
			this.filtros_values = values
		},

		/**
		 * Enfoca el input interno del buscador (prompt 08 del grupo 179). Publico para que un
		 * consumidor externo (ej: Modal.vue) pueda forzar el foco despues de una accion propia,
		 * con el mismo criterio (document.getElementById via input_id) que ya usa el resto del
		 * sistema en vez de $refs.
		 *
		 * @return {void}
		 */
		foco() {
			if (!this.input_id) {
				return
			}
			let input = document.getElementById(this.input_id)
			if (input) {
				input.focus()
			}
		},
	},
}
</script>
<style lang="sass">
// Estetica Apple: pill blanco, minimalista, sin ancho fijo (lo define el contenedor).
.buscador-general
	.buscador-general__atajos
		display: flex
		flex-wrap: wrap
		gap: 4px 6px
		list-style: none
		margin: 6px 0 0
		padding: 0

	.buscador-general__atajo
		max-width: 100%
		overflow-wrap: anywhere
		border: 1px solid var(--color-border)
		border-radius: 999px
		background: var(--bg-card)
		color: var(--color-text-primary)
		padding: 2px 8px
		font-size: 0.78rem

		span
			font-weight: 600

	width: 100%
	// Aviso de busqueda pendiente (ronda 6 de la prueba gratuita): corto, visible y sin texto
	// largo. Mismo lenguaje que el hint «ENTER» del estado vacio del modal de busqueda.
	.buscador-general__aviso-enter
		display: inline-flex
		align-items: center
		gap: 6px
		max-width: 100%
		font-size: 0.8rem
		font-weight: 600
		line-height: 1.3
		color: var(--color-text-primary, #1d1d1f)
		background: var(--bg-card, #fff)
		border: 1px solid var(--color-primary, #007bff)
		border-radius: 8px
		padding: 4px 10px
		// Si no entra en un renglon (celular), pasa a dos: se lee entero, nunca cortado.
		white-space: normal
		overflow-wrap: anywhere

	// Pastilla «Apretá Enter ↵» del modo encabezado: adentro del pill, a la derecha de lo escrito.
	// No flota sobre otros controles y deja pasar el mouse (no tapa nada clicable).
	.buscador-general__pastilla-enter
		display: inline-flex
		align-items: center
		gap: 3px
		flex-shrink: 0
		margin: 0 4px
		padding: 2px 8px
		border-radius: 999px
		font-size: 0.72rem
		font-weight: 700
		line-height: 1.3
		white-space: nowrap
		color: var(--color-primary, #007bff)
		background: rgba(0, 123, 255, 0.08)
		border: 1px solid rgba(0, 123, 255, 0.35)
		pointer-events: none

		// En el celular el pill es angosto: queda «Enter ↵» y lo escrito conserva su lugar.
		@media (max-width: 575.98px)
			margin: 0 2px
			padding: 2px 6px

			.buscador-general__pastilla-apreta
				display: none

	// Adentro del modal de busqueda va en el flujo, debajo del pill.
	.buscador-general__aviso-enter--modal
		margin-top: 8px

	.buscador-general__tecla
		display: inline-block
		font-size: 0.68rem
		font-weight: 700
		letter-spacing: 0.04em
		text-transform: uppercase
		color: var(--color-primary, #007bff)
		border: 1px solid var(--color-primary, #007bff)
		border-radius: 4px
		padding: 0 4px
		flex-shrink: 0

	.buscador-general__row
		display: flex
		align-items: center
		gap: 10px
		width: 100%

	// Con atajos, los controles pueden bajar de línea antes de comprimir el texto del buscador.
	.buscador-general__row--con-atajos
		flex-wrap: wrap

		.buscador-general__pill
			flex-basis: min(17.5rem, 100%)

		&.buscador-general__row--modal
			@media (min-width: 576px)
				flex-wrap: nowrap

				.buscador-general__pill
					flex-basis: auto

	// Fuera del modal (encabezado): píldora y filtros comparten línea sólo si la píldora conserva 300px;
	// si no, la píldora ocupa toda la línea y los filtros bajan.
	.buscador-general__row:not(.buscador-general__row--modal)
		flex-wrap: wrap

		.buscador-general__pill
			flex: 1 1 min(300px, 100%)

	// En la fila única de escritorio la columna central mide según su contenido: el `width` hace que la
	// píldora cuente 300px en esa cuenta (flex-basis solo no alcanza) y los filtros no bajen habiendo lugar.
	// Sólo con filtros: sin ellos el encabezado queda como estaba.
	.buscador-general__row--con-filtros:not(.buscador-general__row--modal)
		.buscador-general__pill
			width: 300px
			max-width: 100%

	// Pill unico y blanco, todos los bordes redondeados
	.buscador-general__pill
		display: flex
		align-items: center
		flex: 1 1 auto
		min-width: 0
		// Los hexadecimales de estas dos lineas pasaron a tokens de _dark_theme.sass (mision 13).
		// El resto del bloque (texto del input, iconos, hover) se convirtio despues, en el barrido
		// integral del 26/9/2026: ya no queda ningun hex fijo suelto en este componente.
		background: var(--bg-card)
		border: 1px solid var(--color-border)
		// Radio = altura / 2: el campo es una capsula. Los botones de al lado van a 10px a
		// proposito (ver la nota larga en src/sass/_toolbar_botones.sass).
		border-radius: calc(var(--toolbar-control-h) / 2)
		height: var(--toolbar-control-h)
		padding: 0 6px 0 4px
		transition: border-color 0.15s ease, box-shadow 0.15s ease
		// Sombra sutil permanente que envuelve el pill entero (icono + input + lupa),
		// mismo criterio que la sombra de las tablas del sistema.
		//
		// El color sale del token --shadow-color y ya no del hexadecimal fijo (mision 27,
		// 11/8/2026). En modo claro el token vale exactamente `rgba(99, 99, 99, 0.2)`, o sea
		// que la sombra queda IDENTICA a la que habia; lo que cambia es el modo oscuro, donde
		// el token pasa a negro (`rgba(0, 0, 0, 0.45)`) porque un gris claro sobre fondo
		// oscuro directamente no se ve.
		//
		// 🔴 Por que se toca esto en una mision que no venia a tocar el pill: esta mision le da
		// sombra a los botones de la barra, y el pedido de Lucas es que la del pill siga siendo
		// MAS presente que la de ellos. Con el hex fijo eso se cumplia solo en claro: en oscuro
		// el pill quedaba sin sombra visible y los botones --que si tienen contraparte oscura--
		// pasaban a tener mas presencia que el campo. La jerarquia quedaba dada vuelta justo en
		// el modo que nadie mira dos veces.
		box-shadow: var(--shadow-color) 0px 2px 8px 0px

		// Anillo azul al enfocar el input (color $blue de _custom.scss): se suma a la
		// sombra base, no la reemplaza
		&:focus-within
			border-color: var(--color-primary, #007bff)
			box-shadow: var(--shadow-color) 0px 2px 8px 0px, 0 0 0 3px rgba(0, 123, 255, 0.15)

	// El desplegable de propiedades se integra al pill (ver PropertiesDropdown.vue)
	.buscador-general__props
		display: flex
		align-items: center

	// Input sin bordes ni fondo: el pill es el borde
	.buscador-general__input
		flex: 1 1 auto
		min-width: 0
		border: none
		outline: none
		background: transparent
		height: 100%
		padding: 0 6px
		font-size: 0.9rem
		// Token de _dark_theme.sass (mision dark-mode-buscador-filtro, 22/9/2026): el pill ya
		// usa --bg-card (mision 13, ver arriba) pero el texto seguia en hex fijo (#1d1d1f, casi
		// negro) -- invisible sobre el pill oscuro. Los iconos y el hover de mas abajo se
		// convirtieron en el barrido integral del 26/9/2026 (ver comentario de .buscador-general__pill).
		color: var(--color-text-primary)
		// Anula la sombra global de input en _inputs.sass: la sombra la da el pill contenedor
		box-shadow: none

		&::placeholder
			color: var(--color-text-secondary)

	// Botones de icono dentro del pill (lupa, limpiar): planos, sin fondo
	.buscador-general__icon-btn
		display: flex
		align-items: center
		justify-content: center
		width: 30px
		height: 30px
		border: none
		background: transparent
		border-radius: 50%
		color: var(--color-text-secondary, #86868b)
		cursor: pointer
		transition: background 0.15s ease, color 0.15s ease
		// Blinda los botones de icono (lupa, limpiar) contra cualquier sombra heredada
		box-shadow: none

		&:hover
			background: var(--bg-hover, #f2f3f4)
			color: var(--color-text-primary, #1d1d1f)

		i
			font-size: 0.95rem

	.buscador-general__search
		color: var(--color-text-secondary, #6e6e73)

	// Contenedor de filtros del modulo; si el slot esta vacio colapsa sin dejar hueco
	.buscador-general__extra
		display: flex
		align-items: center
		gap: 8px

		&:empty
			display: none
</style>
