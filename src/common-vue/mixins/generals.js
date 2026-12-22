import moment from 'moment'
import { env } from '@/runtime_config'
moment.locale('es')
import numeral from 'numeral'
import VueScreenSize from 'vue-screen-size'
import generals_computed from '@/common-vue/mixins/generals/computed'
import generals_formatting from '@/common-vue/mixins/generals/formatting'
import { separadores_es, separadores_es_desde_dato } from '@/common-vue/helpers/formato_numero'
import generals_model_meta from '@/common-vue/mixins/generals/model-meta'
// Función reusada para armar las opciones del selector de PDF a imprimir en la factura
// (mismo vocabulario que el atajo de impresión de Vender).
import { build_vender_facturado_print_select_options } from '@/constants/vender_print_shortcut_options'

/**
 * OR entre extensiones para props declaradas con `if_has_alguna_extencion: [slug, ...]`
 * (bloque ADITIVO de la misión zipnova-envios, 14/9/2026; mismo nombre y semántica que nav.js
 * usa para las rutas).
 *
 * Devuelve true si la prop no declara la clave (no aplica el gate) o si el comercio tiene al
 * menos una de las extensiones listadas. Si la clave viene mal armada (no es un array) se
 * esconde la prop antes que romper el formulario entero: mismo criterio de guarda de tipo que
 * nav.js.
 *
 * 🔴 Es una función de módulo y no un método del mixin A PROPÓSITO: recibe el `vm` y solo le
 * pide `hasExtencion()`. `column_preferences_helper.js` llama `check_extencions()` con un
 * contexto artificial que tiene `hasExtencion` y `check_has_not_extencions` y nada más, así que
 * cualquier `this.otro_metodo()` nuevo adentro de `check_extencions` revienta ahí (medido el
 * 14/9/2026 en el modal de columnas del Listado: "this.check_alguna_extencion is not a function").
 *
 * @param {Object} vm Componente (o contexto) con `hasExtencion(slug)`.
 * @param {Object} prop Definición de la prop del modelo.
 * @returns {Boolean}
 */
export function cumple_alguna_extencion(vm, prop) {
	if (!prop || typeof prop.if_has_alguna_extencion == 'undefined' || prop.if_has_alguna_extencion === null) {
		return true
	}
	if (!Array.isArray(prop.if_has_alguna_extencion)) {
		return false
	}

	let alguna = false
	prop.if_has_alguna_extencion.forEach(extencion => {
		if (vm.hasExtencion(extencion)) {
			alguna = true
		}
	})

	return alguna
}

/**
 * Gate por CONFIGURACIÓN DEL DUEÑO para props, views del ABM y cualquier definición que declare
 * `if_config_del_dueno: { key: 'columna_de_users', value: 'valor' | ['valor', ...] }` (bloque
 * ADITIVO de la misión balanzas-configurables, 3/10/2026).
 *
 * Hasta acá las props y las views solo sabían esconderse por EXTENSIÓN (`if_has_extencion`), que
 * asigna Lucas desde el admin. Las balanzas dejaron de ser extensiones y pasaron a ser una
 * preferencia que el dueño elige en Configuración (`users.tickets_de_balanza`): el campo PLU del
 * artículo y la solapa ABM → Balanzas tienen que aparecer según lo que el dueño eligió, no según
 * una extensión. Este es ese gate, declarativo como los otros, para que el próximo caso no tenga
 * que tocar common-vue de nuevo.
 *
 * Devuelve true si la definición no declara la clave (no aplica el gate: TODO lo que no la declara
 * se comporta exactamente igual que antes) o si la columna del dueño vale el valor pedido (o
 * alguno de la lista). Si la clave viene mal armada (no es un objeto con `key`) se esconde antes
 * que romper la pantalla: mismo criterio que cumple_alguna_extencion().
 *
 * La configuración se lee SIEMPRE del dueño (`vm.owner`): el empleado la recibe adentro de
 * `user.owner` y su propia columna en `users` no la escribe nadie (el guard de
 * UserController::update de la API solo deja escribirla al dueño).
 *
 * La comparación es laxa (`==`) a propósito: la API manda los booleanos como 1/0 y algunos números
 * como string, y un gate futuro por una columna así no tiene que fallar por el tipo.
 *
 * 🔴 Es una función de módulo y no un método del mixin, POR EL MISMO MOTIVO que
 * cumple_alguna_extencion(): `column_preferences_helper.js` llama `check_extencions()` con un
 * contexto artificial que tiene `owner` pero NO los métodos de este mixin, así que un
 * `this.otro_metodo()` adentro de `check_extencions` revienta ahí. Recibe el `vm` y solo le pide
 * `owner`.
 *
 * @param {Object} vm Componente (o contexto) con la computed/getter `owner`.
 * @param {Object} definicion Prop del modelo, view del ABM, etc.
 * @returns {Boolean}
 */
export function cumple_config_del_dueno(vm, definicion) {
	if (!definicion || typeof definicion.if_config_del_dueno == 'undefined' || definicion.if_config_del_dueno === null) {
		return true
	}

	let condicion = definicion.if_config_del_dueno

	if (typeof condicion != 'object' || Array.isArray(condicion) || !condicion.key) {
		return false
	}

	// Sin dueño (sesión todavía no resuelta) no se puede saber la configuración: se esconde, igual
	// que hasExtencion() devuelve falsy sin usuario autenticado.
	let owner = vm ? vm.owner : null

	if (!owner) {
		return false
	}

	let valor_del_dueno = owner[condicion.key]

	// `value` puede ser un valor suelto o una lista de valores aceptados (OR entre ellos).
	let valores_aceptados = Array.isArray(condicion.value) ? condicion.value : [condicion.value]

	let cumple = false
	valores_aceptados.forEach(valor => {
		if (valor_del_dueno == valor) {
			cumple = true
		}
	})

	return cumple
}

export default {
	mixins: [
		VueScreenSize.VueScreenSizeMixin,
		generals_computed,
		generals_formatting,
		generals_model_meta,
	],
	computed: {
		user() {
			return this.$store.state.auth.user
		},
		authenticated() {
			return this.$store.state.auth.authenticated
		},
		is_owner() {
			return this.user && !this.user.owner_id
		},
		// is_admin() {
		// 	return this.user && (this.is_owner || this.user.admin_access)
		// },
        owner_id() {
        	if (!this.user) {
        		return null
        	}
        	if (this.user.owner_id) {
        		return this.user.owner_id
        	}
        	return this.user.id
        },
        owner() {
        	if (!this.user) {
        		return null
        	}
        	if (this.is_owner) {
        		return this.user 
        	}
        	return this.user.owner
        },
		view() {
			return this.$route.params.view
		},
		sub_view() {
			return this.$route.params.sub_view
		},
		sub_sub_view() {
			return this.$route.params.sub_sub_view
		},
        today() {
        	return moment().format('YYYY-MM-DD')
        },
        route_name() {
            return this.$route.name
        },
        testing_dusk() {
            return env('VUE_APP_TESTING_DUSK')
        },
        idiom() {
            return env('VUE_APP_IDIOM')
        },
        app_name() {
            return env('VUE_APP_APP_NAME')
        },
		is_local() {
			return env('VUE_APP_API_URL').substring(env('VUE_APP_API_URL').length-5) == ':8000'
		},
		route_index() {
            return env('VUE_APP_ROUTE_INDEX')
		},
		route_to_redirect_if_unauthenticated() {
            return env('VUE_APP_ROUTE_TO_REDIRECT_IF_UNAUTHENTICATED')
		},
		inputs_full_size() {
            return typeof env('VUE_APP_INPUTS_FULL_SIZE') != 'undefined' && env('VUE_APP_INPUTS_FULL_SIZE')
		},
		aspect_ratio_disabled() {
            return typeof env('VUE_APP_ASPECT_RATIO_DISABLED') != 'undefined' && env('VUE_APP_ASPECT_RATIO_DISABLED')
		},
		theme_dark() {
            return typeof env('VUE_APP_THEME_DARK') != 'undefined' && env('VUE_APP_THEME_DARK')
		},
		app_theme() {
			if (typeof env('VUE_APP_APP_THEME') != 'undefined') {
				return env('VUE_APP_APP_THEME')
			}
			return 'light'
		},
		custom_configuration_page() {
			if (typeof env('VUE_APP_CUSTOM_CONFIGURATION_PAGE') != 'undefined' && env('VUE_APP_CUSTOM_CONFIGURATION_PAGE')) {
				return true
			}
			return false
		},
		use_home_page() {
			if (typeof env('VUE_APP_USE_HOME_PAGE') != 'undefined' && env('VUE_APP_USE_HOME_PAGE')) {
				return true
			}
			return false
		},
		use_help_dropdown() {
			if (typeof env('VUE_APP_USE_HELP_DROPDOWN') != 'undefined' && env('VUE_APP_USE_HELP_DROPDOWN')) {
				return true
			}
			return false
		},
		has_extra_config() {
			if (typeof env('VUE_APP_HAS_EXTRA_CONFIG') != 'undefined' && env('VUE_APP_HAS_EXTRA_CONFIG')) {
				return true
			}
			return false
		},
		user_last_activity_minutes() {
			if (typeof env('VUE_APP_USER_LAST_ACTIVITY_MINUTES') != 'undefined') {
				return env('VUE_APP_USER_LAST_ACTIVITY_MINUTES')
			}
			return false
		},
		// cant_models_to_show() {
		// 	if (typeof env('VUE_APP_CANT_MODELS_TO_SHOW') != 'undefined') {
		// 		return env('VUE_APP_CANT_MODELS_TO_SHOW')
		// 	}
		// 	return 40
		// },
		is_mobile() {
			if (this.$vssWidth < '700') {
				return true
			}
			return false
		},
		extra_config() {
			if (this.has_extra_config) {
				return require('@/mixins/extra_config').default
			}
		},  
	},
	methods: {
		/**
		 * Escribe un valor en un input del DOM avisandole a Vue.
		 *
		 * Existe porque asignar `input.value` a mano NO dispara ningun evento: un input con v-model
		 * sigue teniendo su valor viejo en el estado del componente, y el proximo re-render lo vuelve a
		 * pintar en pantalla, deshaciendo el cambio. El evento 'input' es exactamente lo que v-model
		 * escucha, asi que despacharlo deja las dos puntas sincronizadas.
		 *
		 * Caso real que lo origino (5/8/2026): en Vender, despues de agregar un articulo, el criterio de
		 * busqueda volvia a aparecer solo en el buscador por nombre.
		 *
		 * @param {HTMLElement|null} input - El input a escribir. Si es null no hace nada.
		 * @param {String} value - Valor a dejar en el input.
		 */
		setInputValueSync(input, value) {
			if (!input) {
				return
			}

			input.value = value

			input.dispatchEvent(new Event('input', { bubbles: true }))
		},
		html_text(text) {
			return text.replace(/\n/g, '<br>');
		},
	    strip_html(html) {
	        const temp = document.createElement("div")
	        temp.innerHTML = html
	        return temp.textContent || temp.innerText || ""
	    },
		get_models_by_id(model_name, models_id) {

			let models = []

			models_id.forEach(model_id => {
				let store_model = this.$store.state[model_name].models.find(model => {
					return model.id == model_id
				})
				if (typeof store_model != 'undefined') {
					models.push(store_model)
				}
			})

			return models
		},
		show_model(model_name, model_id) {
            this.$store.commit('auth/setMessage', 'Cargando '+this.singular(model_name))
            this.$store.commit('auth/setLoading', true)
            this.$api.get(this.routeString(model_name)+'/'+model_id)
            .then(res => {
                this.setModel(res.data.model, model_name)
            })
            .catch(err => {
                console.log(err)
            })
		},
		get_properties_to_show(model_name) {
			let props = require(`@/models/${model_name}`).default.properties

			props = this.check_extencions(props)

			return props
		},
		get_properties_to_show_ordenadas(model_name) {

			let props = this.$store.state[model_name].props_to_show

			if (typeof props == 'undefined') {
				props = require(`@/models/${model_name}`).default.properties

			}

			props = this.check_extencions(props)

			let props_ordenadas = props.filter(prop => prop.table_position)
			if (props_ordenadas.length) {
				return props_ordenadas.sort((a, b) => a.table_position - b.table_position)
			} 
			return props
		},
		check_extencions(props) {
			let props_result = []

			props.forEach(prop => {

				/*
					Bloque ADITIVO (misión balanzas-configurables, 3/10/2026): una prop que declara
					`if_config_del_dueno` queda afuera si el dueño no tiene esa configuración. Va
					ANTES de la cadena de extensiones y como gate aparte (no como un `else if` más)
					para que se sume a cualquier condición de extensión que la prop también declare.
					Sin la clave cumple_config_del_dueno() devuelve true y nada cambia. Va por la
					función de módulo y no por un método: ver cumple_config_del_dueno().
				*/
				if (!cumple_config_del_dueno(this, prop)) {
					return
				}

				if (prop.if_has_extencion) {

					if (this.hasExtencion(prop.if_has_extencion)) {

						props_result.push(prop)
					}

				} else if (prop.if_has_not_extencions) {

					if (this.check_has_not_extencions(prop)) {
						props_result.push(prop)
					}

				} else if (prop.if_has_alguna_extencion) {

					/*
						Bloque ADITIVO (misión zipnova-envios, 14/9/2026): OR entre extensiones,
						para props que tienen sentido con cualquiera de varias extensiones (peso y
						medidas del artículo: sirven con `usa_tienda_nube` o con `online`).
						`if_has_extencion` de arriba es un string y no contempla ese caso. Mismo
						nombre y misma semántica que ya usa nav.js para las rutas. Va por la función
						de módulo y no por un método: ver cumple_alguna_extencion().
					*/
					if (cumple_alguna_extencion(this, prop)) {
						props_result.push(prop)
					}

				} else {
					props_result.push(prop)
				}
			})

			return props_result
		},
		store_use_from_dates(model_name) { 
			model_name = model_name.toLowerCase()
			let from_dates = this.$store.state[model_name].from_dates

			if (typeof from_dates == 'undefined' || !from_dates) {
				return false
			}
			return true
		},
		get_from_date(model_name) {
			model_name = model_name.toLowerCase()
			let date = this.$store.state[model_name].from_date

			return moment(date).format('YYYY-MM-DD')
		},
		get_table_prop_slot_name(prop) {
			return 'table-prop-'+prop.key
		},
		prop_to_show_in_modal_title(model_name) {
			let prop_to_show_in_modal_title = require('@/models/'+model_name).default.prop_to_show_in_modal_title
			return typeof prop_to_show_in_modal_title != 'undefined' ? prop_to_show_in_modal_title : null
		},
		checkButton(prop, model) {
			return (prop.type == 'radio') && model[prop.key] != prop.value
		},
		getLabel(prop) {
			return this.capitalize(this.propText(prop))
		},
		usePreView(model_name) {
			return typeof require('@/models/'+model_name).default.pre_view != 'undefined'
		},
		form_disabled_to_edit(model_name) {
			return typeof require('@/models/'+model_name).default.form_disabled_to_edit != 'undefined'
		},
		form_disabled_to_edit_function(model_name) {
			return typeof require('@/models/'+model_name).default.form_disabled_to_edit_function != 'undefined'
		},
		getOriginalModel(model_name, model){
			return this.$store.state[model_name].models.find(model_ => {
				return model_.id == model.id 
			}) 
		},
		get_store_model(model_name, id){
			return this.$store.state[model_name].models.find(model_ => {
				return model_.id == id 
			}) 
		},
		removeRelationFiltered(model_name, model, nombre_relacion) {


			// original_model tiene la relacion como estaba un un principio
			let original_model = this.getOriginalModel(model_name, model)

			// Se guardan las relaciones ya filtradas
			let modelos_filtrados = model[nombre_relacion]

			// Aca se setea la relacion del modelo a como estaba en un principio
			model[nombre_relacion] = original_model[nombre_relacion]




			modelos_filtrados.forEach(modelo_filtrado => {
				let index = model[nombre_relacion].findIndex(modelo_original => {
					return modelo_original.id == modelo_filtrado.id 
				})
				
				if (index != -1) {
					/* 
						Aca se actauliza el modelo de la relacion con los datos del modelo filtrado
						En caso de que cuando se filtro se le alla cambiado alguna propiedad,
					 	Entonces se reemplaza en la relacion original
					 */
					if (modelo_filtrado.name) {
					}
					model[nombre_relacion].splice(index, 1, modelo_filtrado)
				} else {
					if (modelo_filtrado.name) {
					}
					model[nombre_relacion].splice(index, 1)
				}
			})

			this.quitar_modelos_eliminados_de_las_relaciones_filtradas(model_name, model)

			this.setModel(model, model_name, [], false)
			this.$store.commit(model_name+'/removeRelationFiltered', nombre_relacion)
		},


		// Aca se ve si hay modelos eliminados en los resultados de busqueda dentro de la relacion, 
		// y si los hay los elimina de la relacion original del modelo
		quitar_modelos_eliminados_de_las_relaciones_filtradas(model_name, model) {
			let deleted_models = this.$store.state[model_name].deleted_models_from_relations_filtered
			if (typeof deleted_models != 'undefined') {
				deleted_models.forEach(deleted_model => {
					let index = model[deleted_model.relation].findIndex(relation_model => {
						return relation_model.id == deleted_model.id 
					})
					if (index != -1) {
						model[deleted_model.relation].splice(index, 1)
						if (typeof model[deleted_model.relation][index] != 'undefined') {
						}
					}
				})
			}
		},
		show_all_models_on_display(model_name) {
			let show_all_models_on_display = require('@/models/'+model_name).default.show_all_models_on_display
			if (typeof show_all_models_on_display != 'undefined' && !show_all_models_on_display) {
				return false 
			}
			return true
		},
		hasFullReactivity(model_name) {
			return typeof require('@/models/'+model_name).default.full_reactivity != 'undefined'
		},
		hasColor(model_name) {
			return typeof require('@/models/'+model_name).default.color_display_function != 'undefined'
		},
		downloadOnMobile(model_name) {
			return typeof this.$store.state[model_name].not_download_on_mobile == 'undefined' || !this.$store.state[model_name].not_download_on_mobile
		},
		getInputSize(prop) {
			let _class = 'input-'
			if (prop.size) {
				if (prop.size == 'sm') {
					_class += 'sm'
				} else if (prop.size == 'md') {
					_class += 'md'
				} else if (prop.size == 'lg') {
					_class += 'lg'
				}
			} else {
				_class += 'md'
			}
			return _class
		},
		propType(prop, model) {
			if (prop.type_if) {
				let array = prop.type_if.condition.split('.')
				let prop_to_check
				let model_prop = array[0]
				let sub_prop = null
				if (array[1]) {
					sub_prop = array[1]
				}
				
				if (sub_prop) {
					prop_to_check = model[model_prop][sub_prop]
				} else {
					prop_to_check = model[model_prop]
				}
				let result 
				if (prop_to_check) {
					prop_to_check = prop_to_check.toLowerCase()
				}
				if (prop.type_if.operator == '=') {
					result = prop_to_check == prop.type_if.value
				} else if (prop.type_if.operator == '<') {
					result = prop_to_check < prop.type_if.value
				} else if (prop.type_if.operator == '>') {
					result = prop_to_check > prop.type_if.value
				} else if (prop.type_if.operator == '!=') {
					result = prop_to_check != prop.type_if.value
				}
				if (result) {
					return prop.type_if.then
				} else {
					return prop.type_if.else
				}
			}
			return prop.type 
		},
		getBarCodeProp(model_name) {
			let prop = this.modelPropertiesFromName(model_name).find(_prop => {
				return _prop.use_bar_code_scanner
			})
			if (typeof prop != 'undefined') {
				return prop 
			}
			return null
		},
		callMethod(prop, item) {
			if (prop.commit) {
				this.$store.commit(prop.commit, item)
			}
			if (prop.modal) {
				this.$bvModal.show(prop.modal)
			}
			if (prop.button && prop.button.emit) {
				this.$emit(prop.button.emit, item)
			}
			if (prop.button && prop.button.function) {
				this.getFunctionValue(prop.button, item)
			}
		},
		getModelFromId(model_name, model_id) {
			let model = this.modelsStoreFromName(model_name).find(model => {
				return model.id == model_id
			})
			if (typeof model != 'undefined') {
				return model 
			}
			return null
		},
		getImageUploadUrl(prop) {
			let url = env('VUE_APP_API_URL')+'/api/set-image/'
			if (prop.type == 'images') {
				url += 'has_many'
			} else {
				url += prop.key 
			}
			return url
		},
        scrollBottom(el) {
            setTimeout(() => {
                let container = document.getElementById(el)
                if (container) {
                    container.scrollTop = container.scrollHeight
                }
            }, 200)
        },
		propertiesToUpdate(model_name) {
			let props = this.modelPropertiesFromName(model_name).filter(prop => {
				return prop.use_to_update 
			})
			if (props.length) {
				return props
			}
			return this.modelPropertiesFromName(model_name)
		},
		propText(prop, capitalize = true, from_table = false) {
			let text 

			if (
				prop.key == 'table_right_options'
				|| prop.key == 'table_left_options'
			) {
				return '&nbsp'
			}

			if (from_table && prop.table_text) {
				return prop.table_text
			}
			if (prop.text) {
				text = prop.text 
			} else if (prop.key) {
				text = prop.key.replaceAll('_', ' ')
			}
			if (capitalize) {
				return this.capitalize(text) 
			}
			return text 
		},
		build_table_filters_from_props(props) {
			let filters = []

			props.forEach(prop => {
				// Reglas heredadas del antiguo set_filters() del table.
				if (typeof prop.no_usar_en_filtros != 'undefined') return
				// Las columnas de imagenes no se filtran, SALVO la que lo pide con
				// `filtrable_por_presencia` (hoy solo `images` del articulo, mision
				// imagenes-catalogo-completo 27/9/2026): esa se filtra por "tiene / no tiene"
				// con los mismos en_blanco / no_en_blanco de siempre, y el modal del filtro le
				// muestra solo esos dos toggles (display/table/filter/Index.vue y EnBlanco.vue).
				// Es opt-in para que ninguna otra tabla con columna de imagenes cambie.
				if (prop.type == 'images' && !prop.filtrable_por_presencia) return
				if (prop.type == 'image') return
				if (prop.belongs_to_many || prop.has_many) return

				let filter_type = prop.type_to_update ? prop.type_to_update : prop.type
				let label = this.propText(prop, true, true)

				// Contrato base del backend: se evalúa por tipo y por valores != '' (o != 0/-1).
				// Inicializamos todos los campos para mantener consistencia entre UI y store.
				filters.push({
					key: prop.key,
					store: prop.store,
					options: prop.options,
					label: label,
					text: label, // alias de compatibilidad (Select.vue usa filter.text)
					type: filter_type,

					// Columna visible de la relacion para ordenar (solo aplica a select/search).
					// El backend ordena por esta columna de la tabla relacionada: 'name' por defecto,
					// o la definida en relation_prop_name (ej: 'percentage' para el IVA).
					// Para tipos que no son relacion queda null y el backend ordena por la columna propia.
					order_relation_prop: (filter_type == 'select' || filter_type == 'search')
						? (prop.relation_prop_name ? prop.relation_prop_name : 'name')
						: null,

					checkbox: -1,
					en_blanco: 0,
					no_en_blanco: 0,

					// Text (text/textarea)
					que_contenga: '',
					igual_que: (filter_type == 'select' || filter_type == 'search') ? 0 : '',

					// Number (number)
					menor_que: '',
					mayor_que: '',
				})
			})

			return filters
		},
		saveIfNotExist(prop) {
			if (prop.save_if_not_exist == false) {
				return false 
			}
			return true
		},
		autoSelect(prop) {
			if (prop.auto_select == false) {
				return false 
			}
			return true
		},
		clearQuery(prop) {
			if (prop.clear_query == false) {
				return false  
			}
			return true
		},
		getCol(prop, size, input_full_width = false) {
			if (prop.group_title || this.inputs_full_size || input_full_width || prop.full_cols || prop.belongs_to_many || prop.input_full_width) {
			// if (prop.group_title || this.inputs_full_size || input_full_width || prop.has_many || prop.belongs_to_many || prop.type == 'images' || prop.input_full_width) {
				return 12
			} 
			if (prop.mid_full_cols && !this.is_mobile) {
				return 6
			}
			return size
		},
		marginBtn(model_name) {
			if (this.$store.state[model_name].display == 'cards') {
				return 'm-l-15 m-r-15 m-b-15'
			}
			return 'm-l-10'
		},
		getBorderColorProperty(model_name) {
			let prop = this.modelPropertiesFromName(model_name).find(prop => {
				return prop.use_to_set_border_color
			})
			if (typeof prop != 'undefined') {
				return prop 
			}
			return null
		},
		/**
		 * Vuelve a traer un modelo de la API y lo deja en su store.
		 *
		 * @param {String} model_name
		 * @param {Number} id
		 * @param {String} param_url Lo que va entre la ruta del modelo y el id ('/' o '/show/').
		 * @param {Boolean} con_aviso En false no muestra el «<Modelo> actualizado». Lo usan los que
		 *        recargan un modelo como CONSECUENCIA de otra cosa que ya tiene su propio aviso: guardar
		 *        una venta a cuenta corriente o registrar un pago decían «Cliente actualizado» sin que el
		 *        usuario hubiera tocado el cliente (ensayo de la prueba, ronda 3, 12/11/2026). Default
		 *        true: el resto de los llamadores siguen igual.
		 * @returns {Promise}
		 */
		loadModel(model_name, id, param_url = '/', con_aviso = true) {
			return this.$api.get(this.routeString(model_name)+param_url+id)
			.then(res => {
				this.$store.commit(model_name+'/add', res.data.model)
				if (con_aviso) {
					this.$toast.success(this.singular(model_name)+' actualizado')
				}
                console.log('se actualizo '+model_name)
			})
			.catch(err => {
				console.log(err)
			})
		},
		addModel(model_name, model) {
			this.$store.commit(model_name+'/add', model)
			// this.$store.commit(model_name+'/setToShow')
		},
		plural(model_name) {
			return require('@/models/'+model_name+'.js').default.plural_model_name_spanish
		},
		singular(model_name) {
			return require('@/models/'+model_name).default.singular_model_name_spanish
		},
		create_spanish(model_name) {
			let text = require('@/models/'+model_name).default.create_model_name_spanish
			if (text.split(' ').length == 1) {
				return text + ' ' + this.singular(model_name).toLowerCase()
			}
			return text
		},
		text_delete(model_name) {
			return require('@/models/'+model_name).default.text_delete
		},

		// --------------------------------- Model ---------------------------------

		showProperty(property, model, check_if_is_empty, check_show_on_form = false) {
			/*
				Bloque ADITIVO (misión balanzas-configurables, 3/10/2026): gate por configuración
				del dueño (`if_config_del_dueno`, ver cumple_config_del_dueno()). Va PRIMERO a
				propósito: varias ramas de abajo (v_if_function, if_has_extencion) devuelven sin
				seguir, y una prop que declare las dos cosas tiene que respetar las dos. Sin la clave
				no hace nada.
			*/
			if (!cumple_config_del_dueno(this, property)) {
				return false
			}
			/**
			 * Visibilidad según model_name del registro (p. ej. campos solo de venta en pdf_column_profile).
			 *
			 * `show_when_model_name` acepta UN string ('sale', como siempre) o una LISTA de
			 * model_name (['sale', 'budget', 'order'], misión pdf-presupuestos-y-pedidos-personalizables):
			 * el campo se muestra si el model_name del registro es alguno de ellos. El string se
			 * normaliza a una lista de un solo elemento, así que su comportamiento no cambia.
			 */
			if (property.show_when_model_name && model) {
				const allowed_model_names = Array.isArray(property.show_when_model_name)
					? property.show_when_model_name
					: [property.show_when_model_name]
				if (!model.model_name || allowed_model_names.indexOf(model.model_name) === -1) {
					return false
				}
			}
			if (property.v_if_function && model) {
				return this[property.v_if_function](property, model)
			}
			if (property.no_mostrar_nunca) {
				return false
			}
			if (check_show_on_form && property.not_show_on_form) {
				return false
			}
			if (property.can) {
				return this.can(property.can)
			}
			if (property.show_only_if_is_created && (model && !model.id)) {
				return false
			}
			if (check_if_is_empty && model && ((!model[property.key] || model[property.key] == '') && !property.function )) {
				return false
			}
			if (property.is_image || property.is_images) {
				return false
			}
			if (property.if_is_admin && !this.is_admin) {
				return false
			}
			if (property.if_has_extencion) {
				return this.hasExtencion(property.if_has_extencion)
			}
			if (property.if_has_not_extencion) {
				return this.check_has_not_extencions(property)
			}
			/*
				Bloque ADITIVO (misión zipnova-envios, 14/9/2026): OR entre extensiones. Es un
				gate y nada más: si ninguna de las extensiones está, la prop no se muestra; si
				alguna está, siguen valiendo los chequeos de abajo (v_if, etc.). Ver
				cumple_alguna_extencion().
			*/
			if (property.if_has_alguna_extencion && !cumple_alguna_extencion(this, property)) {
				return false
			}

			if (property.v_if_prop_not_length) {
				return !model[property.v_if_prop_not_length].length
			}
			if (property.v_if_prop_length) {
				return model[property.v_if_prop_length].length
			}
			if (property.v_if && typeof property.v_if == 'array' && model) {
				let array = property.v_if[0].split('.')
				let prop_to_check
				let prop = array[0]
				let sub_prop = null
				if (array[1]) {
					sub_prop = array[1]
				}
				if (property.v_if_not_check_if_null || model[prop] || property.v_if_from_models_store) {
					// if (sub_prop && model[prop][sub_prop]) {
					if (property.v_if_from_models_store) {
						if (sub_prop) {
							let model_from_store = this.getModelFromId(prop, model[prop+'_id'])
							if (model_from_store) {
								prop_to_check =  model_from_store[sub_prop]
							}
						} 
					} else {
						if (sub_prop) {
							prop_to_check = model[prop][sub_prop]
						} else {
							prop_to_check = model[prop]
						}
					} 
					if (typeof prop_to_check == 'String') {
						prop_to_check = prop_to_check.toLowerCase()
					}
					if (property.v_if[1] == '=') {
						return prop_to_check == property.v_if[2] 
					} else if (property.v_if[1] == '<') {
						return prop_to_check < property.v_if[2]
					} else if (property.v_if[1] == '>') {
						return prop_to_check > property.v_if[2]
					} else if (property.v_if[1] == '!=') {
						return prop_to_check != property.v_if[2]
					}
				} else {
					return false
				}
			}
			return true 
		},
		check_has_not_extencions(prop) {
			let ok = true

			prop.if_has_not_extencions.forEach(extencion => {

				if (this.hasExtencion(extencion)) {

					ok = false
				}
			})

			return ok 
		},
		propToFilter(model_name) {
			let prop = this.modelPropertiesFromName(model_name).find(prop => {
				return prop.use_in_search_modal
			})
			if (typeof prop != 'undefined') {
				return prop
			} else {
				if (this.idiom == 'en') {
					return {
						key: 'name',
						text: 'Nombre',
					}
				} else if (this.idiom == 'es') {
					return {
						key: 'nombre',
						text: 'Nombre',
					}
				}
			}
		},
		propsToShowInSearchModal(model_name) {
			let props = this.modelPropertiesFromName(model_name)
			let to_show = props.filter(prop => {
				return prop.use_to_show_in_search_modal
			})
			if (to_show.length) {
				return to_show
			}
			return props
		},
		tableColumnPreferenceColumnsFromStore(model_name, preference_type) {
			const st = this.$store.state.table_column_preference
			if (!st || !Array.isArray(st.models) || !st.models.length) {
				return null
			}
			const found = st.models.find(model => {
				return model.model_name === model_name && model.preference_type === preference_type
			})
			if (!found || !Array.isArray(found.columns)) {
				return null
			}
			return found.columns
		},
		propsToFilterInModal(model_name) {
			let props = this.modelPropertiesFromName(model_name)
			let to_filter = props.filter(prop => {
				return prop.filter_modal_position
			})
			if (to_filter.length) {
				return to_filter.sort((a, b) => {
					return a.filter_modal_position - b.filter_modal_position
				})
			}
			return props
		},
		modelsToSearch(prop, model) {
			let store 
			if (prop.store) {
				store = prop.store
			} else {
				store = this.modelNameFromRelationKey(prop)
			}
			let models = this.$store.state[store].models 
			if (prop.combine_with) {
				let models_to_combine = this.$store.state[prop.combine_with.store][prop.combine_with.prop]
				models = models.concat(models_to_combine)
			}
			if (prop.belongs_to) {
				return models.filter(_model => {
					return _model[prop.belongs_to+'_id'] == model[prop.belongs_to+'_id'] 
				})
			}
			return models 
		},
		relationshipNameFromKey(key) {
			return key+'_id'
		},
		modelNameFromRelationKey(prop, in_plural = false, from_store = true) {
			let model_name
			if (prop.store && from_store) {
				model_name = prop.store
			} else {
				model_name = prop.key.substring(0, prop.key.length-3)
			}
			if (in_plural) {
				return this.modelPlural(model_name)
			} 
			return model_name 
		},
		modelPropertiesFromRelationKey(prop) {
			if (prop.store) {
				return require('@/models/'+prop.store).default.properties
			} 
			return require('@/models/'+this.modelNameFromRelationKey(prop)).default.properties
		},
		modelPropertiesFromName(model_name) {
			return require('@/models/'+model_name).default.properties
		},
		modelStoreFromName(model_name) {
			return this.$store.state[model_name].model 
		},
		modelsStoreFromName(model_name) {
			return this.$store.state[model_name].models
		},
		/**
		 * Modelo relacionado del que se lee una columna de relacion ("Cliente: Descripcion",
		 * ver relation_table_prop en column_preferences_helper.js): la relacion embebida en la
		 * respuesta si vino (sale.client), y si no, el modelo del store relacionado buscado por la
		 * foreign key. null si no hay de donde leerlo.
		 *
		 * @param {Object} model Fila de la tabla (ej. la venta).
		 * @param {Object} prop  Prop de tabla con is_relation_prop.
		 * @returns {Object|null}
		 */
		relation_model_for_prop(model, prop) {
			if (!model) {
				return null
			}
			let embebido = model[prop.relation]
			if (embebido && typeof embebido == 'object') {
				return embebido
			}
			if (!prop.foreign_key || !model[prop.foreign_key]) {
				return null
			}
			let store = this.$store.state[prop.relation_store]
			if (!store || !Array.isArray(store.models)) {
				return null
			}
			let del_store = store.models.find(_model => {
				return _model.id == model[prop.foreign_key]
			})
			return typeof del_store != 'undefined' ? del_store : null
		},
		propertyText(model, prop, from_pivot = false, pivot_parent_model = null) {
			// console.log('propertyText para '+prop.key)
			// console.log('model ')
			// console.log(model)
			if (!prop || prop.key == null || prop.key === '') {
				return ''
			}
			// Columna de una relacion (client.description): la celda se delega a la prop del modelo
			// relacionado, evaluada CONTRA el modelo relacionado. Asi el formato --precio, fecha,
			// select resuelto por store, checkbox-- es exactamente el mismo que en la ficha del
			// cliente, sin duplicar aca ninguna de esas ramas. Sin relacionado, celda vacia y no
			// 'S/A', por el mismo motivo que explica la rama de isRelationKey mas abajo.
			if (prop.is_relation_prop) {
				let relacionado = this.relation_model_for_prop(model, prop)
				if (!relacionado) {
					return ''
				}
				return this.propertyText(relacionado, prop.relation_prop)
			}
			if (prop.type == 'images' || prop.type == 'image') {
				return null
			}
			/* Nunca exponer el valor de un campo password (ej: solo-lectura, tablas, PDF). */
			if (prop.type == 'password') {
				return ''
			}
			if (prop.function) {

				let value = this.getFunctionValue(prop, model)

				if (prop.is_price) {
					if (prop.variable_decimals) {
						const min_decimals = prop.variable_decimals.min != null ? prop.variable_decimals.min : 2
						const max_decimals = prop.variable_decimals.max != null ? prop.variable_decimals.max : 6
						value = this.price_variable_decimals(value, min_decimals, max_decimals)
					} else {
						value = this.price(value)
					}
				} else if (prop.is_stock && value !== null && value !== '' && typeof value != 'undefined' && !isNaN(Number(value))) {
					// Las columnas de stock por deposito se declaran con `function` y una key que no
					// existe en el model (`address_5`). La funcion devuelve el valor crudo a
					// proposito —TableComponent lo necesita numerico para decidir el color de la
					// celda—, asi que los separadores se los ponemos aca, que es el borde de display.
					value = separadores_es_desde_dato(value)
				}
				value = this._check_moneda(value, prop, model, from_pivot, pivot_parent_model)

				return value
			}
			if (prop.belongs_to_many) {
				return model[prop.key].length
			}
			if (this.isRelationKey(prop)) {

				if (from_pivot) {
					model = model.pivot 
				}

				// console.log(prop.key+' isRelationKey')
				let relationship = this.modelNameFromRelationKey(prop, false, true)

				// Creo que me la mande, lo comente porque me daba error al obtener el nombre
				// para la relacion from_address en deposit_movements
				// let relationship = this.modelNameFromRelationKey(prop, false, false)
				let prop_name = 'name'
				if (prop.relation_prop_name) {
					prop_name = prop.relation_prop_name
				} else if (this.idiom == 'es') {
					prop_name = 'nombre'
				}
				// console.log('prop_name: '+prop_name)
				if (model[prop.key]) {
					if (prop.use_store_models) {
						let finded_model = this.$store.state[relationship].models.find(_model => {
							return _model.id == model[prop.key]
						})
						if (typeof finded_model != 'undefined') {
							// console.log('encontro: ')
							// console.log(finded_model)
							return finded_model[prop_name]
						}
					}

					// El orden importa y el fallback no puede ser un `else`. Antes esta rama devolvia
					// null cuando el modelo no estaba en el store, aunque la relacion viajara cargada
					// en la respuesta: la columna Proveedor del Listado quedaba vacia para todo
					// articulo cuyo proveedor no estuviera entre los descargados (4/8/2026). El nombre
					// de la relacion se deriva de la clave, no de prop.store, porque hay props (cheque:
					// endosado_desde_client_id) donde el store apunta a `client` pero la relacion
					// embebida se llama distinto y leer la del store devolveria otro modelo.
					let embedded_relationship = this.modelNameFromRelationKey(prop, false, false)
					if (model[embedded_relationship] && model[embedded_relationship][prop_name]) {
						return model[embedded_relationship][prop_name]
					}

					return null
				} else {
					// Celda vacia y no 'S/A' (mision 33, pedido de Lucas): una relacion sin valor no
					// es informacion, y "S/A" ensuciaba la columna Proveedor de cualquier listado con
					// articulos sueltos.
					//
					// Se reviso ANTES quien llama a propertyText(), porque un cambio de valor de
					// retorno aca se ve lejos: son diez llamadores y los diez son de presentacion en
					// pantalla --las tablas (Tr.vue, TableComponent.vue, PivotProp.vue,
					// TablePivotPropsToSet.vue), las tarjetas (CardComponent.vue), el ModelForm y el
					// modal de precio final--. Los tres que arman objetos en vez de imprimir texto
					// (TableComponent items(), remito/ArticlesTable table_items() y
					// alertas/.../ListArticles table_items()) alimentan un `:items` de b-table, o sea
					// tambien pantalla. Ningun Excel ni PDF pasa por aca: esos los arma el backend y
					// el SPA solo descarga el blob.
					//
					// 🔴 Y hubo que tocar UNA cosa mas por este cambio, que la verificacion encontro:
					// ModelForm.vue decidia con `v-if="propertyText(...) != '' || propertyText(...)
					// == 0"`, y en JS `'' == 0` es TRUE --el string vacio coerciona a 0--, asi que la
					// cadena vacia seguia entrando por el `v-if` y renderizaba un <span> vacio adentro
					// de la pildora gris de .model-form__only-show: un recuadro de 34px sin nada,
					// justo cuando ese componente ya tenia un "Sin datos" preparado para el caso. Se
					// cambio a `=== 0`, que sigue cubriendo el valor numerico cero (el motivo por el
					// que esa condicion existe) y deja caer la cadena vacia al else.
					//
					// Otros dos efectos, estos si buscados: en las tarjetas
					// (display/cards/CardComponent.vue) el segundo renglon del titulo desaparece
					// cuando esa relacion esta vacia --antes decia "S/A"--, y el placeholder de las
					// celdas editables de TableComponent queda vacio.
					return ''
				}
			}
			if (from_pivot) {
				model = model.pivot 
			} 
			if (prop.is_boolean) {
				if (model[prop.key]) {
					return 'Si'
				}
				return 'No'
			}
			if (prop.type == 'checkbox') {
				if (model[prop.key]) {
					return 'Si'
				}
				return 'No'
			}
			if (prop.is_date) {
				if (prop.show_full_date) {

					return this.date(model[prop.key], true)
				}
				return this.date(model[prop.key])
			}
			// if (prop.button && prop.button.icon) {
			// 	return '<i class="icon-'+prop.button.icon+'"></i>'
			// } 
			if (prop.is_hour) {
				return this.hour(model[prop.key]) 
			}
			if (prop.is_since) {
				return this.since(model[prop.key] )
			}

			if (typeof prop.key != 'undefined') {

				let array = prop.key.split('.')
				if (model && model[array[0]] && array[1]) {
					return model[array[0]][array[1]]
				}
			} 
			
			if (prop.is_price) {
				let value

				if (prop.variable_decimals) {
					const min_decimals = prop.variable_decimals.min != null ? prop.variable_decimals.min : 2
					const max_decimals = prop.variable_decimals.max != null ? prop.variable_decimals.max : 6
					value = this.price_variable_decimals(model[prop.key], min_decimals, max_decimals)
				} else {
					value = this.price(model[prop.key])
				}

				if (prop.simbolo_moneda_function) {
					return this[prop.simbolo_moneda_function](model, model[prop.key], prop)
				}

				value = this._check_moneda(value, prop, model, from_pivot, pivot_parent_model)

				// if (prop.check_simbolo_moneda) {
				// 	console.log('ENTRO check_simbolo_moneda en prop '+prop.key+' con el model moneda_id: '+model.moneda_id)
				// 	let prop_to_check = 'moneda_id'
				// 	let value_equal_to = 2 

				// 	if (prop.prop_to_check_in_simbolo_moneda) {
				// 		prop_to_check = prop.prop_to_check_in_simbolo_moneda.key
				// 		value_equal_to = prop.prop_to_check_in_simbolo_moneda.equal_to
				// 	}

				// 	if (from_pivot && pivot_parent_model) {
				// 		model = pivot_parent_model
				// 	} 

				// 	if (model[prop_to_check] == value_equal_to) {
				// 		value = 'USD '+value
				// 	}
				// }
				return value
			}
			if (prop.type == 'search') {
				if (typeof model[prop.key] == 'array') {
					return model[prop.key].length 
				} else if (typeof model[prop.key] == 'object' && model[prop.key]) {
					if (this.idiom == 'es') {
						return model[prop.key].nombre
					} else {
						return model[prop.key].name
					}
				} 
			}
			if (prop.belongs_to_many && typeof model[prop.key] != 'undefined') {
				return model[prop.key].length
			}
			if (prop.has_many) {
				return (model[prop.key] && typeof model[prop.key] != 'undefined') ? model[prop.key].length : 0
			}
			if (prop.key && prop.key.includes('.')) {
				let array = prop.key.split('.')
				if (model[array[0]]) {
					return model[array[0][1]]
				} else {
					return ''
				}
			}
			if (prop.type == 'texteditor') {
				return this.strip_html(model[prop.key])
			}
			// Números con decimales variables (ej. costo en compras: 2 o 4 según uso real).
			// Va la version _display, que es la que lleva separadores argentinos. La otra devuelve
			// valor de dato y alimenta el guardado del pivot: no se usa para mostrar.
			if (prop.type == 'number' && prop.variable_decimals) {
				const min_decimals = prop.variable_decimals.min != null ? prop.variable_decimals.min : 2
				const max_decimals = prop.variable_decimals.max != null ? prop.variable_decimals.max : 4
				return this.format_number_variable_decimals_display(model[prop.key], min_decimals, max_decimals)
			}
			/*
				Numeros sin `is_price` ni `variable_decimals`: stock, cantidades, porcentajes.
				Hasta el 21/8/2026 caian en el `return model[prop.key]` de mas abajo y se veian
				crudos, con el punto decimal con el que los manda Laravel ("1500.00", "25.00").

				🔴 EL `if` DEL PUNTO NO ES UNA OPTIMIZACION, ES LO QUE EVITA ROMPER LOS
				IDENTIFICADORES. En los models `type: 'number'` esta usado para dos cosas que no
				tienen nada que ver: cantidades medibles y numeros que IDENTIFICAN algo (cuit, cuil,
				dni, sale.num, punto de venta de AFIP, ids, posiciones, dias, milimetros). Formatear
				todo `type: 'number'` en bloque haria que un CUIT se muestre 20.123.456.789.

				El discriminador sale de los tipos reales de la base (medidos el 21/8/2026 sobre
				empresa_testing_s8):
				  - cantidades y porcentajes son columnas `decimal` -> Laravel las serializa como
				    string CON punto decimal ("1500.00", "25.00")
				  - los identificadores son `int` o `varchar` -> nunca traen punto

				O sea: si tiene punto decimal, es una medida y se formatea. Si no, se deja como
				esta. Es conservador a proposito — prefiere no formatear una cantidad guardada como
				entero antes que arruinar un CUIT. Esos casos sueltos se arreglan en su componente.

				No cambia CUANTOS decimales se ven: se pidio cambiar los separadores, no la
				precision.
			*/
			if (prop.type == 'number') {
				const valor_numerico = model[prop.key]
				const es_medida = (typeof valor_numerico == 'string')
					&& valor_numerico.indexOf('.') >= 0
					&& !isNaN(Number(valor_numerico))
				if (es_medida) {
					return separadores_es_desde_dato(valor_numerico)
				}
			}
			// Select con options declaradas en el model: muestra texto amigable en tablas/listados.
			if (prop.type == 'select') {
				const resolved_select_label = this.resolve_static_select_display_text(prop, model[prop.key])
				if (resolved_select_label !== null) {
					return resolved_select_label
				}
			}
			return model[prop.key]
			// return model[prop.key].replace(/\n/g, '<br>')
		},
		/**
		 * Obtiene el texto visible de un option estático (value guardado vs label en UI).
		 *
		 * @param {Object} prop definición de propiedad del model (debe tener options).
		 * @param {*} stored_value valor persistido en model[prop.key] o pivot.
		 * @returns {string|null} texto a mostrar o null si no aplica / no hubo match.
		 */
		resolve_static_select_display_text(prop, stored_value) {
			if (!prop || !prop.options || !Array.isArray(prop.options)) {
				return null
			}
			for (let i = 0; i < prop.options.length; i++) {
				const option = prop.options[i]
				if (typeof option === 'object' && option !== null && !Array.isArray(option)) {
					const opt_value = option.value
					if (opt_value === stored_value || String(opt_value) === String(stored_value)) {
						if (option.text !== undefined && option.text !== null) {
							return option.text
						}
						if (option.label !== undefined && option.label !== null) {
							return option.label
						}
						return stored_value
					}
				} else if (option === stored_value || String(option) === String(stored_value)) {
					return String(option).replaceAll('_', ' ').toUpperCase()
				}
			}
			return null
		},
		_check_moneda(value, prop, model, from_pivot, pivot_parent_model) {

			if (prop.check_simbolo_moneda) {
				// console.log('ENTRO check_simbolo_moneda en prop '+prop.key+' con el model moneda_id: '+model.moneda_id)
				let prop_to_check = 'moneda_id'
				let value_equal_to = 2 

				if (prop.prop_to_check_in_simbolo_moneda) {
					prop_to_check = prop.prop_to_check_in_simbolo_moneda.key
					value_equal_to = prop.prop_to_check_in_simbolo_moneda.equal_to
				}


				/*
					Si es from_pivot, y esta pivot_parent_model, uso ese para tener como referencia al padre, 
					por ejemplo para obtener "moneda_id" del Sale model en lugar del article model
				*/
				if (from_pivot && pivot_parent_model) {
					model = pivot_parent_model
				} 

				if (model[prop_to_check] == value_equal_to) {

					/*
						Cambia el "$" del importe por "USD " SIN tocar el signo ni lo que no es un importe.

						🔴 Antes era `value.substring(1)` (saca el primer caracter, que se daba por "$") y
						eso rompia dos casos que en la ganancia se ven seguido (Lucas, 30/9/2026):
						  - un importe NEGATIVO: price() devuelve "-$5,50", el substring se llevaba el
						    "-" y quedaba "USD $5,50", una perdida que se leia como ganancia;
						  - un importe nulo o cero: price() devuelve "-" y quedaba "USD " a secas.
						Ahora solo se reemplaza cuando el texto realmente empieza con un "$" (con signo
						menos adelante, opcional) y el signo se conserva: "-$5,50" -> "USD -5,50".
						Cualquier otra cosa ("-", "", un numero, null) vuelve igual que entro.
					*/
					if (typeof value === 'string') {

						let importe = value.match(/^(-?)\$\s?(.*)$/)

						if (importe) {
							value = 'USD ' + importe[1] + importe[2]
						}
					}
				}
			}
			return value 
		},
		/**
		 * @param {Object} model
		 * @param {*} price
		 * @param {Object|null} prop definición de propiedad del model, para respetar
		 *   variable_decimals cuando la declara (grupo 282, prompt 04). Parámetro opcional
		 *   para no romper a los llamadores que invocan esta función directamente sin un prop.
		 */
		article_simbolo_moneda(model, price, prop = null) {
			const formatear = (valor) => {
				if (prop && prop.variable_decimals) {
					const min_decimals = prop.variable_decimals.min != null ? prop.variable_decimals.min : 2
					const max_decimals = prop.variable_decimals.max != null ? prop.variable_decimals.max : 6
					return this.price_variable_decimals(valor, min_decimals, max_decimals)
				}
				return this.price(valor)
			}
			if (model.cost_in_dollars) {
				if (!this.owner.cotizar_precios_en_dolares) {
					if (price) {
						return 'USD '+formatear(price)
					}
					return ''
				}
			}
			return formatear(price)
		},
		current_acount_simbolo_moneda(model, price) {
			if (model.moneda_id == 2) {
				return 'USD '+this.price(price)
			}
			return this.price(price)
		},
		isRelationKey(prop) {
			let last = ''
			if (prop.key) {
				last = prop.key.substring(prop.key.length-3, prop.key.length)
			}
			return last == '_id'
		},
		/*
			Las dos funciones de abajo vivian en TableComponent.vue. Se subieron aca (mixin global) para
			que las use tambien display/table/Tr.vue, que es la celda de la tabla del ABM: el mismo criterio
			de "stock sin control" y de color, escrito una sola vez.
		*/
		/**
		 * Si una celda de stock es "sin control": la prop lo pide (`null_es_sin_control`) y su
		 * funcion devuelve null/vacio.
		 *
		 * Opt-in a proposito: las columnas de stock por deposito (`address_5`) tambien devuelven
		 * null cuando el articulo no tiene ese deposito, y ahi el comportamiento de siempre es
		 * mostrarlo como 0 en rojo. Solo cambia para quien declara la clave. La primera es la
		 * columna Stock del combo (combos-calculados): null significa que ningun componente lleva
		 * stock, o sea que el combo se puede vender siempre. No es cero.
		 *
		 * @param {Object} model fila de la tabla.
		 * @param {Object} prop definicion de la columna.
		 * @returns {boolean}
		 */
		stock_sin_control(model, prop) {
			if (!model || !prop || !prop.null_es_sin_control || !prop.function) {
				return false
			}
			const valor = this.getFunctionValue(prop, model)
			return valor === null || typeof valor == 'undefined' || valor === ''
		},
		/**
		 * Valor numerico CRUDO de una prop, para decidir estilo (no para mostrar).
		 *
		 * 🔴 Existe para no leer nunca el texto que devuelve propertyText(). Antes la clase de la
		 * celda de stock se decidia con `parseFloat(propertyText(model, prop))`, y eso se rompe en
		 * cuanto el texto lleva separadores argentinos: `parseFloat('1.234,56')` devuelve **1.234**,
		 * porque corta en la coma. Un stock de `0,5` daria 0 y la celda se pintaria de rojo como si
		 * no hubiera stock.
		 *
		 * La regla general: el texto formateado es para el ojo, nunca para una cuenta ni para una
		 * condicion. Si hay que decidir algo con el numero, se lee del model.
		 *
		 * Mision del 21/8/2026 — separadores de numeros.
		 *
		 * @param {Object} model fila de la tabla.
		 * @param {Object} prop definicion de la columna.
		 * @returns {number} el valor como numero, o 0 si no se puede leer.
		 */
		valor_numerico_crudo(model, prop) {
			if (!model || !prop || !prop.key) {
				return 0
			}
			/*
				Las columnas de stock por deposito se declaran con `function` y una key que NO
				existe en el model (`address_5`): el valor lo calcula la funcion recorriendo
				article.addresses. Leer model['address_5'] daria undefined -> NaN -> 0, y la
				columna entera quedaria pintada de rojo como si no hubiera stock.
			*/
			const valor = Number(prop.function ? this.getFunctionValue(prop, model) : model[prop.key])
			if (isNaN(valor)) {
				return 0
			}
			return valor
		},
		propertiesToShow(props, with_title_and_images = true) {
			if (with_title_and_images) {
				return props.filter(prop => {
					return typeof prop.group_title == 'undefined' && this.canProp(prop) && (typeof prop.not_show == 'undefined' || !prop.not_show || prop.is_title)
					// return this.canProp(prop) && prop.type != 'search' && (typeof prop.not_show == 'undefined' || prop.is_title)
				})
			} else {
				return props.filter(prop => {
					return typeof prop.group_title == 'undefined' && this.canProp(prop) && prop.type != 'search' && (typeof prop.not_show == 'undefined') && !prop.is_title && prop.type != 'image' && prop.type != 'images' 
				})
			}
		},
		canProp(prop) {
			/*
				Bloque ADITIVO (misión zipnova-envios, 14/9/2026): una prop con
				`if_has_alguna_extencion` tampoco entra a la tabla ni a las tarjetas si el
				comercio no tiene ninguna de esas extensiones. Sin la clave, no cambia nada.
			*/
			if (prop.if_has_alguna_extencion && !cumple_alguna_extencion(this, prop)) {
				return false
			}
			/*
				Mismo criterio para `if_config_del_dueno` (misión balanzas-configurables,
				3/10/2026): la prop tampoco entra a la tabla ni a las tarjetas si el dueño no tiene
				esa configuración. Sin la clave, no cambia nada.
			*/
			if (!cumple_config_del_dueno(this, prop)) {
				return false
			}
			return typeof prop.can == 'undefined' || this.can(prop.can)
		},
		modelPlural(model, replace_guion = false) {
			let plural  
			if (model.charAt(model.length-1) == 'y') {
				plural = model.substring(0, model.length-1)+'ies'
			} else if (model.charAt(model.length-1) == 's') {
				plural = model+'es'
			} else {
				plural = model +'s'
			}
			if (replace_guion) {
				plural = plural.replace('-', '_')
			}
			return plural
		},
		getPropToUseInSelect(model_name) {
			let prop = this.modelPropertiesFromName(model_name).find(_prop => {
				return _prop.use_in_select
			})
			if (typeof prop != 'undefined') {
				return prop 
			}
			return null
		},
		get_options_simple(model_name, prop_key = 'name') {

			let options = [{
				value: 0, text: 'Seleccione '+this.singular(model_name) 
			}]

			this.$store.state[model_name].models.forEach(model => {

				options.push({
					value: model.id,
					text: model[prop_key]   
				})
			})

			return options

		},
		/**
		 * Arma options para un <select> a partir de `options` del store (catalogo completo, sin
		 * withAll ni paginar) en vez de `models` (parcial/paginado). Pensado para props de un store
		 * construido con __base_store (los unicos que tienen `options` en su state) cuyo catalogo
		 * dejo de descargarse al iniciar sesion y ahora se pide con la accion getOptions de Vuex al
		 * abrir la pantalla que lo necesita (grupo 332, 4/8/2026). No usar con stores que no vengan
		 * del factory: esos no tienen `options` en su state.
		 */
		getOptionsFromCatalog(prop) {
			let store = prop.store || prop.key.substring(0, prop.key.length - 3)
			let options = [{ value: 0, text: 'Seleccione ' + this.propText(prop) }]
			this.$store.state[store].options.forEach(item => {
				options.push({ value: item.id, text: item.name })
			})
			return options
		},
		getOptions(prop, model = null, model_name = null, add_opcion_0 = true) {
			let store

			/**
			 * Hook aditivo: si la propiedad declara dynamic_options_function, las opciones se
			 * calculan en tiempo real llamando a ese método (definido en este mismo mixin
			 * global, por lo tanto disponible en cualquier componente que use ModelForm,
			 * sin importar la pantalla). No afecta a ningún otro select existente, que sigue
			 * usando prop.options o prop.store como hasta ahora.
			 */
			if (prop.dynamic_options_function) {
				return this[prop.dynamic_options_function](prop, model, model_name)
			}

			if (prop.options) {
				// Options pueden ser strings (valor = texto derivado) u objetos { value, text|label }.
				let options = []

				options.push({
					value: 0, text: 'Seleccione '+prop.text
				})

				prop.options.forEach((option) => {
					if (typeof option === 'object' && option !== null && !Array.isArray(option)) {
						const opt_value = option.value
						const opt_text =
							option.text !== undefined && option.text !== null
								? option.text
								: option.label !== undefined && option.label !== null
									? option.label
									: String(opt_value)
						options.push({
							value: opt_value,
							text: opt_text,
						})
					} else {
						options.push({
							value: option,
							text: String(option).replaceAll('_', ' ').toUpperCase(),
						})
					}
				})

				return options
			}

			if (prop.get_options_function) {
				return this[prop.get_options_function](prop, model)
			}

			if (prop.store) {
				store = prop.store
			} else {
				store = prop.key.substring(0, prop.key.length-3)
			}
			let models = this.$store.state[store].models
			let prop_name
			let prop_to_use_in_select = this.getPropToUseInSelect(store)
			if (prop_to_use_in_select) {
				prop_name = prop_to_use_in_select.key 
			} else if (this.idiom == 'en') {
				prop_name = 'name'
			} else {
				prop_name = 'nombre'
			}
			if (prop.select_prop_name) {
				prop_name = prop.select_prop_name
			} 

			let options = []

			if (add_opcion_0) {
				options.push({
					value: 0, text: 'Seleccione '+this.propText(prop) 
				})
			}

			if (prop.options_from_selected_model_prop) {
				let selected_model = this.$store.state[model_name].selected_model
				if (selected_model) {
					models = selected_model[prop.options_from_selected_model_prop]
				} else if (prop.options_from_prop) {
					let _model_name = prop.options_from_prop.split('.')[0]
					let _prop = prop.options_from_prop.split('.')[1]
					let _model = this.$store.state[_model_name].models.find(_model => {
						return _model.id == model[_model_name+'_id']
					})
					models = _model[_prop]
				}
			}
			if (prop.depends_on && model) {
				models = models.filter(_model => {
					return _model[prop.depends_on] == model[prop.depends_on]
				})
			} 
			models.forEach(item => {
				let text = '' 
				if (prop.select_start_text_prop_to_add) {
					text += item[prop.select_start_text_prop_to_add] + ' '
				}
				text += item[prop_name]  
				if (prop.select_text_to_add) {
					text += prop.select_text_to_add
				}
				if (prop.select_text_prop_to_add) {
					text += item[prop.select_text_prop_to_add]
				}
				options.push({value: item.id, text})
			})
			/*
				Hook aditivo (misión unidades-medida-familias): si el modelo RELACIONADO declara
				`select_grouping_function`, ese método global reparte las opciones en grupos. Se declara
				en el modelo y no en la prop porque varios consumidores (masiva, filtros) rearman la prop.
				Hoy sólo lo declara `unidad_medida`; para el resto la lista sale como siempre.
			*/
			let grouping_function = require('@/models/'+store).default.select_grouping_function
			if (grouping_function && typeof this[grouping_function] == 'function') {
				return this[grouping_function](options, models)
			}
			// if (model_name) {
			// 	options.push({
			// 		value: -10,
			// 		text: this.create_spanish(this.modelNameFromRelationKey(prop))
			// 	})
			// }
			return options
		},
		/**
		 * Opciones del selector "PDF a imprimir al presionar Imprimir en la factura ARCA"
		 * (Configuración general → Modulo de VENTAS, solo dueño). Reutiliza
		 * build_vender_facturado_print_select_options, la misma función que arma el select
		 * del atajo de impresión de Vender, para mantener el mismo vocabulario en toda la app.
		 *
		 * @returns {Array<{value: string, text: string}>}
		 */
		get_sale_factura_print_options() {
			const profiles = this.$store.state.pdf_column_profile.models || []
			return build_vender_facturado_print_select_options(profiles)
		},
		/**
		 * Chequeo previo al guardado del formulario de un pedido online: no se avanza el estado
		 * sin haber indicado el deposito.
		 *
		 * 🔴 Es el reemplazo del `disabled()` que tenia `BtnStatus.vue` ("Indique el deposito para
		 * poder continuar"), que se fue con el boton el 22/8/2026. Sin esto, confirmar un pedido
		 * sin `address_id` crea la venta con el deposito en null y los movimientos de stock salen
		 * contra un deposito inexistente: el stock por deposito queda mal y nadie avisa.
		 *
		 * Se mantiene la MISMA fuerza que tenia el boton —bloquear solo cuando el estado avanza, y
		 * solo si el comercio tiene depositos cargados— y no mas. Bloquear cualquier guardado
		 * dejaria imposible de editar un pedido viejo sin deposito, y llevarlo al backend como 422
		 * seria una regla nueva que Lucas no pidio (se probo: rechaza pedidos que hoy el sistema
		 * acepta).
		 *
		 * Se engancha con la prop `save_check_function` del modal del modelo, que es el mecanismo
		 * que el propio formulario generico ya tiene para esto.
		 *
		 * @returns {Boolean} false corta el guardado y deja el aviso en el alert del modal.
		 */
		check_pedido_puede_avanzar_de_estado() {
			/*
				Misión sucursal-siempre (23/10/2026, D1): el depósito se exige desde la SEGUNDA
				sucursal. Con una sola no hay nada que elegir: el pedido sin depósito crea la venta sin
				sucursal y la API mueve el stock en la principal (D3), que es la única.
			*/
			if (!this.muestra_sucursales || this.model.address_id) {
				return true
			}

			/** Estado en el que el pedido estaba cuando se abrio el formulario. */
			let estado_previo = this.model.order_status ? this.model.order_status : null

			// Sin saber de donde viene no se bloquea: el backend valida igual la transicion.
			if (!estado_previo) {
				return true
			}

			/** El usuario no toco el estado: es un guardado de otro campo, se deja pasar. */
			if (estado_previo.id == this.model.order_status_id) {
				return true
			}

			/** Nombre del estado nuevo, resuelto contra el store. */
			let estado_nuevo = (this.$store.state.order_status.models || []).find(estado => {
				return estado.id == this.model.order_status_id
			})

			// Cancelar no necesita deposito: no nace ninguna venta ni se mueve stock.
			if (estado_nuevo && estado_nuevo.name == 'Cancelado') {
				return true
			}

			this.setSaveCheckAlert('Indique el deposito para poder continuar')

			return false
		},
		/**
		 * Opciones del select "Estado" de un pedido online: solo las transiciones que el backend
		 * va a aceptar.
		 *
		 * 🔴 Espeja la maquina de estados de `OrderStatusHelper` en empresa-api, que es la fuente
		 * de verdad: el backend devuelve 422 igual si le llega algo invalido. Esto es para que el
		 * usuario no llegue a elegir una opcion que va a ser rechazada, no para reemplazar la
		 * validacion. Si las dos se separan, manda el backend.
		 *
		 * La regla: se puede avanzar (salteando si hace falta) o cancelar. Nunca volver para
		 * atras. "Entregado" y "Cancelado" son terminales. El estado ACTUAL siempre esta en la
		 * lista, porque el formulario reenvia el modelo entero al guardar cualquier otro campo y
		 * un select sin su propio valor se ve vacio.
		 *
		 * ⚠️ Todo se resuelve por NOMBRE: `order_statuses` no tiene ids garantizados entre
		 * instalaciones.
		 *
		 * @param {Object} prop - Definicion del campo (no se usa, va por la firma comun).
		 * @param {Object} model - El pedido que se esta editando.
		 * @returns {Array<{value: number, text: string}>}
		 */
		get_order_status_options(prop, model) {
			/** Los estados de avance, en orden. La posicion define que es "avanzar". */
			let avance = ['Sin confirmar', 'Confirmado', 'Terminado', 'Entregado']
			/** Los dos estados desde los que ya no se sale. */
			let terminales = ['Entregado', 'Cancelado']

			/** Todas las filas de order_statuses que tiene el store. */
			let estados = this.$store.state.order_status.models || []

			/** Nombre del estado en el que esta el pedido ahora. */
			let actual = null
			if (model && model.order_status && model.order_status.name) {
				actual = model.order_status.name
			} else if (model && model.order_status_id) {
				let encontrado = estados.find(estado => estado.id == model.order_status_id)
				actual = encontrado ? encontrado.name : null
			}

			// Sin saber donde esta parado no se puede filtrar nada sin riesgo de dejarlo sin
			// opciones: se devuelven todas y que decida el backend.
			if (!actual) {
				return estados.map(estado => {
					return { value: estado.id, text: estado.name }
				})
			}

			/** Posicion del estado actual en la cadena de avance (-1 si es Cancelado). */
			let pos_actual = avance.indexOf(actual)

			let options = []

			estados.forEach(estado => {
				/** Si esta opcion se puede elegir desde el estado actual. */
				let vale = false

				if (estado.name == actual) {
					// El estado actual siempre entra: es el valor que el select ya tiene puesto.
					vale = true
				} else if (terminales.indexOf(actual) != -1) {
					// Desde un terminal no se sale a ningun lado.
					vale = false
				} else if (estado.name == 'Cancelado') {
					vale = true
				} else {
					let pos_estado = avance.indexOf(estado.name)
					vale = pos_estado != -1 && pos_actual != -1 && pos_estado > pos_actual
				}

				if (vale) {
					options.push({ value: estado.id, text: estado.name })
				}
			})

			return options
		},
		/**
		 * Opciones del selector "Facturación por defecto (ventas en negro)" del formulario
		 * de sucursal (address.default_afip_information_id, prompt 440). A diferencia de un
		 * select genérico por store, acá SOLO se listan los afip_information que pertenecen a
		 * ESA sucursal en particular (address.afip_informations, cargados por el backend en
		 * Address::scopeWithAll — prompt 438), no todos los afip_information del negocio.
		 *
		 * Siempre incluye la opción "Sin especificar" (value null): si el campo queda vacío,
		 * el backend resuelve la identidad fiscal cayendo al afip_information del dueño.
		 *
		 * @param {Object} prop - Definición declarativa del campo (no usada, se mantiene por firma común de dynamic_options_function).
		 * @param {Object} model - Instancia de address que se está editando/creando.
		 * @returns {Array<{value: number|null, text: string}>}
		 */
		get_address_default_afip_information_options(prop, model) {
			// Opción para dejar la sucursal sin facturación por defecto propia.
			let options = [
				{ value: null, text: 'Sin especificar' },
			]

			// afip_informations viene precargado por el backend solo cuando la sucursal ya existe (scopeWithAll).
			let afip_informations = (model && model.afip_informations) || []

			afip_informations.forEach(afip_information => {
				// Mismo criterio de etiqueta que SelectAfipInformation.vue: description si la tiene,
				// sino razón social + CUIT para poder identificar cuál es cuál.
				let text = afip_information.description
					? afip_information.description
					: (afip_information.razon_social || '') + ' — CUIT ' + (afip_information.cuit || '')

				options.push({
					value: afip_information.id,
					text,
				})
			})

			return options
		},
		/**
		 * Tarea 4 — opciones del select "Opciones de redondeo" de la configuración de la cuenta
		 * (user.modo_redondeo). Reemplaza a las cuatro tildes sueltas de redondeo.
		 *
		 * El orden es de paso más grande a más chico, que es como lo lee el cliente. NO es el orden
		 * en que están los `if` de ArticleHelper::redondear(), que aplica el de a 50 después del de
		 * a 10.
		 *
		 * Los textos dicen "al más cercano" contra "siempre hacia arriba", y aclaran el mínimo de
		 * $100 de la opción de centenas, porque son diferencias reales de comportamiento entre
		 * opciones que ahora conviven en la misma lista: viéndolas juntas cualquiera asume que
		 * funcionan igual, y no funcionan igual.
		 *
		 * @param {Object} prop - Definición declarativa del campo (no se usa; va por firma común de dynamic_options_function).
		 * @param {Object} model - Instancia de user que se está editando.
		 * @returns {Array<{value: string, text: string, disabled: boolean|undefined}>}
		 */
		get_modo_redondeo_options(prop, model) {
			let options = [
				{ value: 'sin_redondeo', text: 'Sin redondeo' },
				{ value: 'miles', text: 'Redondear de a 1000 (al mas cercano)' },
				{ value: 'centenas', text: 'Redondear de a 100 (por defecto al mas cercano, solo en precios mayores a $100)' },
				{ value: 'cincuenta', text: 'Redondear de a 50 (siempre hacia arriba)' },
				{ value: 'decenas', text: 'Redondear de a 10 (al mas cercano)' },
				{ value: 'centavos', text: 'Redondear a peso entero (sin centavos)' },
			]

			// "Combinacion personalizada" solo aparece si el usuario efectivamente está en ese
			// estado (dos o más columnas de redondeo prendidas, que es lo que devuelve el accessor
			// del backend). Va deshabilitada: sirve para que vea en qué configuración está, pero no
			// para volver a elegirla una vez que se movió a otra — el backend no sabría a qué
			// combinación volver.
			if (model && model.modo_redondeo == 'personalizado') {
				options.push({
					value: 'personalizado',
					text: 'Combinacion personalizada (configuracion actual)',
					disabled: true,
				})
			}

			return options
		},
		/**
		 * true cuando la sucursal todavía no tiene ningún afip_information cargado: en ese
		 * caso el select de "Facturación por defecto" se deshabilita (no tiene sentido elegir
		 * entre opciones que no existen) y se muestra un aviso (address_default_afip_information_warning_text).
		 *
		 * @param {Object} model - Instancia de address.
		 * @returns {boolean}
		 */
		is_address_default_afip_information_disabled(model) {
			let afip_informations = (model && model.afip_informations) || []
			return afip_informations.length === 0
		},
		/**
		 * Texto de aviso mostrado debajo del select cuando queda deshabilitado por falta de
		 * afip_information en la sucursal.
		 *
		 * @returns {string}
		 */
		address_default_afip_information_warning_text() {
			return 'Esta sucursal no tiene datos de facturación cargados'
		},
		/**
		 * true cuando el movimiento de caja ya tiene un Egreso cargado: el campo Ingreso se
		 * deshabilita, porque el monto va en uno de los dos, nunca en los dos (ver
		 * `egreso_bloqueado_por_ingreso`, la misma regla en la otra dirección).
		 *
		 * @param {Object} model - Instancia de movimiento_caja.
		 * @returns {boolean}
		 */
		ingreso_bloqueado_por_egreso(model) {
			return !!(model && model.egreso !== null && model.egreso !== '' && Number(model.egreso) > 0)
		},
		/**
		 * true cuando el movimiento de caja ya tiene un Ingreso cargado: el campo Egreso se
		 * deshabilita, misma regla que `ingreso_bloqueado_por_egreso` en la otra dirección.
		 *
		 * @param {Object} model - Instancia de movimiento_caja.
		 * @returns {boolean}
		 */
		egreso_bloqueado_por_ingreso(model) {
			return !!(model && model.ingreso !== null && model.ingreso !== '' && Number(model.ingreso) > 0)
		},
		booleanOptions(prop, model = null) {
			let options = []
			options.push({
				value: -1, text: 'Seleccione '+this.propText(prop) 
			})
			options.push({value: 1, text: 'Si'})
			options.push({value: 0, text: 'No'})
			return options
		},

		// --------------------------------- Generals ---------------------------------

		replaceGuion(string) {
			return string.replaceAll('-', '_')
		},
		routeString(string, in_plural = false, replace_guion_bajo = true) {
			let result 
			string = ''+string

			if (in_plural) {
				result = this.modelPlural(string.toLowerCase().replaceAll(' ', '-'))
			} else {
				result = string.toLowerCase().replaceAll(' ', '-')
			}
			if (replace_guion_bajo) {
				return result.replaceAll('_', '-')
			}
			return result
		},
		routeToString(route) {
			return route.replaceAll('-', ' ')
		},
		capitalize(str) {
			if (typeof str != 'undefined') {
				return str.charAt(0).toUpperCase() + str.slice(1)
			}
			return ''
		},
		date(d, complete = false) {
			if (d) {
				if (complete) {
					return moment(d).format('DD/MM/YY h:mm:ss')
				}
				return moment(d).format('DD/MM/YY')
			}
			return '-'
		},
		hour(d) {
			return moment(d).format('HH:mm')
		},
		hour_from_time(d) {
			return moment(d, 'HH:mm:ss').format('HH:mm')
		},
		/*
			OJO: este price() NO es el que se usa casi en ningun lado. El que gana en un componente
			normal es el de common-vue/mixins/dates.js, porque en la cadena de app.js `dates` se
			mergea despues que `generals`. Este solo gana en los componentes que declaran
			`mixins: [generals]` a nivel componente (hoy: expenses/PaymentMethodsTable.vue y
			ventas/modals/consolidar-facturacion/Index.vue).

			Hasta el 21/8/2026 este devolvia el formato ingles ($1,234.56) mientras el resto de la
			app mostraba $1.234,56, y por eso esas dos pantallas se veian distintas de todas las
			demas. El separadores_es() de abajo es lo que las alinea.
		*/
		price(p, with_decimals = true, quitar_decimales_solo_si_no_es_00 = true) {
			if (p) {
				let price = separadores_es(numeral(p).format('$0,0.00'))
				if (with_decimals) {
					return price
				} else {
					if (!quitar_decimales_solo_si_no_es_00 || price.substr(price.length-2, price.length) == '00') {
						return price.substr(0, price.length-3)
					} else {
						return price 
					}
				}
			}
			return '-'
		},
		getMonth(d) {
			return moment(d).format('MMM')
		},
		getDay(d) {
			return moment(d).format('dd')
		},
		since(date, fisrt_upp = false) {
			if (date) {
				if (fisrt_upp) {
					return this.capitalize(moment(date).fromNow())
				} else {
					return moment(date).fromNow()
				}
			}
			return '-'
		},
	}
}