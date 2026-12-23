import { inicializar_cotizacion, convertir_importe } from '@/utils/cotizacion_por_articulo'
import { trae_precios_propios_por_moneda } from '@/utils/lista_precio_final'
import { vende_en_dolares } from '@/utils/vende_en_dolares'
import moment from 'moment'
import { env } from '@/runtime_config'
import { cajas_para_el_selector } from '@/utils/sucursales_de_caja'
import { ve_en_tesoreria, cajas_destino_de_transferencia } from '@/utils/visibilidad_de_caja'
/* Código de barras sin espacios y siempre como texto: un campo vacío no tira (misión prueba-defectos-asistente-y-vender). */
import { codigo_escaneado } from '@/utils/codigo_de_barras'
/* El criterio unico de las ofertas por cantidad, espejo del helper de empresa-api. */
import { precio as precio_de_oferta_por_cantidad, porcentaje_legible } from '@/utils/criterio_de_oferta_por_cantidad'
import { factor_de_recargos, renglon_lleva_recargos_de_venta, precio_sin_recargos_guardado, redondear_a_centavos } from '@/utils/recargos_en_precios'
/*
	Descuentos de venta adentro del precio de cada renglon, apilados DEBAJO de los recargos (mision
	descuentos-aplicar-al-precio-del-articulo, 8/10/2026). El predicado "efectivo" vive ahi.
*/
import {
    ajustes_directos_por_precio_personalizado,
    permitir_ajustes_en_precio_personalizado,
    descuento_de_pago_en_personalizado_habilitado,
    precio_con_descuento_de_pago,
    precio_unitario_con_cuotas,
    factor_de_descuentos_de_venta,
    descuentos_en_precios_efectivos as calcular_descuentos_en_precios_efectivos,
    renglon_lleva_descuentos_de_venta,
    precio_base_guardado,
} from '@/utils/descuentos_en_precios'
/* Precio de un combo segun la lista de precios de la venta (mision combos-calculados). */
import { precio_de_combo_para_lista } from '@/utils/precio_de_combo'
/* Recargo o descuento propio de la sucursal, adentro del precio de cada renglon (mision sucursal-recargo-descuento). */
import { ajuste_de_sucursal, renglon_lleva_ajuste_de_sucursal, AJUSTE_RECARGO, AJUSTE_DESCUENTO } from '@/utils/ajuste_de_sucursal'
/* IVA en los precios de VENDER: los dos checks y el estado de partida (mision iva-a-articulos-sin-iva-en-vender). */
import { estado_de_iva, estado_de_partida_de_iva, precio_del_item_incluye_iva, ajustar_precio_por_iva } from '@/utils/iva_en_vender'
export default {
    computed: {
        has_online() {
            return this.can('order.index')
        },
        /**
         * ¿Se muestra la interfaz de sucursales? Solo cuando el negocio tiene DOS o más.
         *
         * Misión sucursal-siempre (23/10/2026, D1): todo negocio pasa a tener al menos una sucursal,
         * pero con una sola la pantalla se comporta como la de siempre "sin sucursales" (sin selector
         * en Vender, sin columnas por depósito, sin movimientos entre depósitos) y la API dirige a la
         * principal lo que llega sin sucursal. Es un computed global para que cada bifurcación de
         * interfaz lea el mismo criterio (getter address/muestra_sucursales) en vez de repetir
         * `addresses.length >= 1`.
         *
         * 🔴 Solo para decidir QUÉ SE VE. Lo que es dato (mandar el address_id de una venta, leer el
         * pivot de un artículo) no se apaga con una sola sucursal.
         *
         * @returns {Boolean}
         */
        muestra_sucursales() {
            return this.$store.getters['address/muestra_sucursales']
        },
        /**
         * Misión prueba-listas-siempre (3/11/2026, D4): todo negocio trabaja con listas de precios,
         * pero si la única es la «Precio final» la pantalla es la de un negocio sin listas. Este es el
         * reemplazo de lo que leía `ownerUsesListasDePrecio()`: el flag, salvo esa lista sola. Lo que
         * leía `price_types.length` usa `listas_visibles`, que no mira el flag.
         *
         * 🔴 Solo para decidir QUÉ SE VE. Lo que es dato (la venta viaja con su price_type_id, la
         * regla "toda venta lleva lista") sigue en el flag: requiere_lista_de_precios().
         *
         * @returns {Boolean}
         */
        muestra_listas() {
            return this.$store.getters['price_type/muestra_listas']
        },
        /**
         * Una sola lista y es la «Precio final»: Vender precia como un negocio sin listas (corrección
         * C5 de la misión, ver utils/lista_precio_final.js).
         *
         * @returns {Boolean}
         */
        solo_lista_precio_final() {
            return this.$store.getters['price_type/solo_precio_final']
        },
        /**
         * Las listas que se dibujan: todas, salvo que la única sea la «Precio final». Sin el flag.
         *
         * @returns {Array}
         */
        listas_visibles() {
            return this.$store.getters['price_type/visibles']
        },
        /**
         * La sucursal principal del negocio (ver el getter address/principal), o null.
         *
         * @returns {Object|null}
         */
        sucursal_principal() {
            return this.$store.getters['address/principal']
        },
        user_configuration() {
            if (this.is_owner) {
                return this.user.configuration
            } else {
                return this.user.owner_configuration
            }
        },
        /**
         * Indica si la cuenta opera bajo la condicion de IVA "Monotributista" (vs. Responsable
         * Inscripto), en base a "user.condicion_iva_precios" (columna agregada en "users" por el
         * grupo 231, prompt 01 en empresa-api; reemplaza a la columna vieja de
         * UserConfiguration del Prompt 608, que quedo obsoleta).
         *
         * Reusable en cualquier vista/modelo que necesite branchear por esta condicion (ver
         * "es_responsable_inscripto_v_if_function" mas abajo para usarla como v_if_function en
         * props declarativas de src/models).
         *
         * Nota: si "condicion_iva_precios" llega undefined/null desde la API, esta computed
         * devuelve false (fallback seguro a Responsable Inscripto, mismo comportamiento actual
         * del sistema), consistente con el fallback que ya usa el backend.
         *
         * @returns {Boolean}
         */
        es_monotributista() {
            return !!(this.user && this.user.condicion_iva_precios == 'MT')
        },
        /**
         * ¿El empleado es de sólo lectura sobre las cuentas corrientes de sus clientes asignados?
         * Lo informa la API en el payload de sesión (`user.assigned_clients_scope === true`) sólo
         * cuando el dueño prendió la opción y el empleado tiene el permiso «Ver sólo los clientes
         * asignados». Sin la clave (API vieja, dueño, otros empleados) es false y nada cambia.
         * 🔴 Sólo decide QUÉ SE VE: la que autoriza es la API.
         *
         * @returns {Boolean}
         */
        assigned_clients_scope() {
            return !!(this.user && this.user.assigned_clients_scope === true)
        },
        owner_extencions() {
            if (this.is_owner) {
                return this.user.extencions 
            } else {
                return this.user.owner_extencions 
            }
        },
        today() {
            return moment().format('YYYY-MM-DD')
        },
        current_acount_payment_method_discounts() {
            return this.$store.state.current_acount_payment_method_discount.models
        },
        current_acount_payment_method_id: {
            get() {
                return this.$store.state.vender.current_acount_payment_method_id
            }, 
            set(value) {
                this.$store.commit('vender/setCurrentAcountPaymentMethodId', value)
            },
        },
        price_types() {
            return this.$store.state.price_type.models
        },
        price_types_with_position() {
            return this.price_types.filter(model => model.position != null)
        },
        price_type_vender() {
            return this.$store.state.vender.price_type
        },
        download_articles() {  
            let env_var = env('VUE_APP_DOWNLOAD_ARTICLES')
            if (typeof env_var != 'undefined') {
                if (env_var === 'true') {
                    return true
                }
                return false
            }
            return this.owner.download_articles
        },


        surchages_id() {
            return this.$store.state.vender.surchages_id 
        },
        surchages_store() {
            return this.$store.state.surchage.models 
        },
        surcahges_models_vender() {

            let sale_surchages = []
            
            if (this.surchages_id.length) {
                
                this.surchages_id.forEach(id => {
                    sale_surchages.push(this.surchages_store.find(item => item.id == id))
                }) 

            }
            return sale_surchages
        },
        /**
         * Si la opcion "Aplicar los descuentos de esta venta directamente a los precios de los
         * articulos" esta EFECTIVAMENTE prendida: el flag, mas que haya algun descuento elegido con
         * porcentaje usable y que el factor sea positivo, O que el comprobante abierto sea un LEGADO
         * DE DESCUENTOS (vender.descuentos_en_precios_sin_registro: sus precios ya tienen el descuento
         * adentro, asi que cuenta como efectivo aunque el factor no sirva). Un legado de RECARGOS no
         * cambia el resultado (la regla y su porque estan en utils/descuentos_en_precios.js).
         *
         * 🔴 Es ESTE predicado, y no el flag crudo del store, el que decide si el pie se saltea
         * aplicar_discounts() (vender_set_total.js) y que flag viaja al guardar; la tercera decision,
         * si getPriceVender() mete el factor en el precio de un renglon, mira el factor
         * (factor_descuentos_de_venta). Con un descuento del 100% el flag crudo sigue en 1 pero esto
         * da false, y el descuento se sigue cobrando al pie: la opcion decide DONDE se ve el
         * descuento, nunca SI se cobra.
         *
         * @returns {Boolean}
         */
        descuentos_en_precios_efectivos() {
            return calcular_descuentos_en_precios_efectivos(
                this.$store.state.vender,
                this.$store.state.discount.models,
                this.ajustes_directos_por_precio_personalizado
            )
        },
        /**
         * Indica si esta venta permite ajustar el precio personalizado por método de pago y cuotas.
         *
         * @returns {Boolean}
         */
        permite_ajustes_en_precio_personalizado() {
            return permitir_ajustes_en_precio_personalizado(this.$store.state.vender, this.owner)
        },
        /**
         * Indica si esta venta pone los ajustes generales en precios por tener un precio personalizado.
         *
         * @returns {Boolean}
         */
        ajustes_directos_por_precio_personalizado() {
            return ajustes_directos_por_precio_personalizado(this.$store.state.vender, this.owner)
        },
    },
    methods: {

        /**
         * v_if_function genérico para propiedades de formulario que solo debe ver/editar
         * el usuario dueño (owner_id null). Pensado para reutilizarse en futuras
         * configuraciones a nivel dueño, no solo sale_factura_print_option.
         *
         * @returns {boolean}
         */
        is_owner_v_if_function() {
            return this.is_owner
        },

        /**
         * v_if_function de los ajustes del dueño dentro de «Remitos y entregas»: sólo el dueño y sólo
         * si el comercio tiene la extensión `remitos_entregas`.
         *
         * @returns {boolean}
         */
        is_owner_con_remitos_v_if_function() {
            return this.is_owner && !!this.hasExtencion('remitos_entregas')
        },

        /**
         * v_if_function del campo «Punto de venta para facturar» de los medios de pago: se muestra
         * sólo con la opción del negocio «Elegir el punto de venta según el medio de pago» prendida.
         *
         * @returns {boolean} true si el dueño prendió la opción (0, false o ausente = apagada).
         */
        punto_fiscal_por_medio_de_pago_v_if_function() {
            return !!(this.owner && Number(this.owner.auto_afip_information_by_payment_method))
        },

        /**
         * Opciones del select de punto de venta de un medio de pago: «Sin punto de venta» (null) y
         * cada punto del negocio, con su descripción o razón social y el número de punto de venta.
         *
         * @returns {Array} Opciones con value y text.
         */
        get_payment_method_afip_information_options() {
            // Constructor de objetos planos del store: las opciones se crean con él para que sean objetos
            // planos del mismo tipo que los del store (y comparables con deepStrictEqual en los tests).
            let Plano = this.$store.state.afip_information.constructor
            // Una opción por punto de venta del negocio.
            let opciones = this.$store.state.afip_information.models.map(punto => {
                return Object.assign(new Plano(), {
                    value: punto.id,
                    text: (punto.description || punto.razon_social) + ' — PV ' + punto.punto_venta,
                })
            })
            // La primera opción es la de no asignar punto.
            opciones.unshift(Object.assign(new Plano(), { value: null, text: 'Sin punto de venta' }))
            return opciones
        },

        /**
         * v_if_function para propiedades de formulario que solo deben verse cuando la cuenta es
         * Responsable Inscripto (Prompt 611). Se usa, por ejemplo, en el checkbox
         * "precios_incluyen_iva" del modelo de compra a proveedor (src/models/provider_order.js):
         * en Monotributista ese control se oculta por completo porque el proveedor nunca le
         * discrimina el IVA al monotributista, siempre se asume que el precio ya lo incluye.
         *
         * @returns {Boolean}
         */
        es_responsable_inscripto_v_if_function() {
            return !this.es_monotributista
        },

        /**
         * nota_function del prop "tipo" de src/models/provider_order_extra_cost.js (prompt 609).
         *
         * 🔴 El problema que resuelve, y no es cosmetico: el backend solo prorratea el costo extra
         * entre los articulos de la compra si el tipo es Transporte, Seguro o Arancel/Importacion
         * (ver $tipos_materializables en
         * NewProviderOrderHelper::aplicar_costos_extra_a_recargos_articulos(), empresa-api). Con
         * "Otro" -o sin tipo elegido- el costo suma al total de la compra y nada mas: el costo de
         * los articulos queda igual que si el flete se hubiera cargado como un gasto suelto, y el
         * margen que el dueño cree tener es ficticio. El usuario hace todo bien -carga la compra,
         * carga el flete- y no tiene NINGUNA forma de darse cuenta de que le falto un paso.
         * Hasta este prompt la unica mencion estaba en el popover de "descriptions", que solo
         * aparece al pasar el mouse por el label. Esta nota lo pone a la vista, permanente, en el
         * mismo lugar donde se elige el tipo.
         *
         * El caso "sin tipo" es alcanzable de verdad, no es defensivo: getOptions()
         * (src/common-vue/mixins/generals.js) antepone siempre la opcion
         * { value: 0, text: 'Seleccione Tipo' }, y 0 tampoco esta entre los tipos que prorratean.
         *
         * Se lee "prorratea" de las propias options del prop (que ModelForm pasa como segundo
         * argumento) en vez de tener la lista de tipos duplicada aca: el meta del modelo es el
         * unico lugar donde vive.
         *
         * @param {Object} model - El costo extra (provider_order_extra_cost) que se esta editando.
         * @param {Object} prop - Definicion declarativa del campo "tipo", con sus options.
         * @returns {string} El aviso, o cadena vacia si el tipo elegido SI se prorratea.
         */
        costo_extra_tipo_nota(model, prop) {

            if (!model || !prop || !prop.options) {
                return ''
            }

            let opcion_elegida = prop.options.find(option => option.value == model.tipo)

            if (opcion_elegida && opcion_elegida.prorratea) {
                return ''
            }

            if (!model.tipo || model.tipo == 0) {
                return 'Todavía no elegiste el tipo. Si lo dejás sin elegir, este costo NO se va a repartir entre los artículos: suma al total de la compra y nada más. Elegí Transporte, Seguro o Arancel/Importación para que el sistema lo prorratee.'
            }

            return 'Este tipo NO se prorratea: el costo suma al total de la compra, pero no llega al costo de ningún artículo. Si es un flete, un seguro o un arancel de importación, elegí ese tipo para que el sistema lo reparta entre los artículos.'
        },

        /**
         * v_if_function para el checkbox historico "aplicar_iva_al_costo" (grupo 231, prompt 06).
         * Con la dinamica nueva de costeo por condicion fiscal activa
         * (usar_condicion_fiscal_en_costeo, grupo 231 prompt 02) esa tilde ya no tiene ningun
         * efecto en el calculo de costos, asi que se oculta del formulario para evitar que el
         * cliente la toque creyendo que hace algo.
         *
         * Se lee directamente de "model" (el usuario que se esta editando en la configuracion
         * general, ver src/common-vue/components/nav/UserConfig.vue) y no de una
         * computed sobre "this.user", porque el formulario debe reaccionar al toggle del
         * checkbox nuevo antes de guardar.
         *
         * @param {Object} prop propiedad del modelo que declara este v_if_function.
         * @param {Object} model el usuario (users) que se esta editando.
         * @returns {Boolean}
         */
        ocultar_aplicar_iva_al_costo_si_usa_condicion_fiscal_v_if_function(prop, model) {
            return !(model && model.usar_condicion_fiscal_en_costeo)
        },
        /**
         * Lo simetrico de la funcion de arriba: muestra el select de condicion de IVA SOLO cuando
         * la dinamica de costeo por condicion fiscal esta activada.
         *
         * Con el checkbox apagado, iva_va_al_costo() resuelve por la tilde historica
         * aplicar_iva_al_costo y la condicion fiscal se ignora por completo: elegir Responsable
         * Inscripto o Monotributista no cambia absolutamente nada. Dejarlo a la vista invita a
         * tocarlo creyendo que hace algo, que es el mismo motivo por el que se oculta la tilde
         * historica en el caso contrario.
         *
         * No es un caso de borde: la migracion 2026_07_27_120000 deja el checkbox en 0 para TODAS
         * las cuentas existentes a proposito (solo las nuevas nacen en 1, desde
         * HelperController::store_user), asi que hoy es el estado por defecto de la base instalada.
         * Hallazgo 20260805-condicion-de-iva-visible-aunque-no-tenga-efecto.
         *
         * @param {Object} prop propiedad del modelo que declara este v_if_function.
         * @param {Object} model el usuario (users) que se esta editando.
         * @returns {Boolean}
         */
        mostrar_condicion_iva_si_usa_condicion_fiscal_v_if_function(prop, model) {
            return !!(model && model.usar_condicion_fiscal_en_costeo)
        },

        set_expense_caja_id(prop_payment_method, model) {

            let payment_method_id = model[prop_payment_method.key]

            let caja_id = this.get_caja_por_defecto(payment_method_id)

            let _model = this.$store.state.expense.model

            console.log('model:')
            console.log(_model)

            if (caja_id) {
                this.$store.state.expense.model.caja_id = caja_id
            }
        },

        /**
         * Opciones del select de Concepto en el formulario de gastos.
         *
         * Si el gasto ya tiene una categoria elegida, se muestran solo los conceptos de esa
         * categoria. Si no hay categoria elegida, se muestran todos: filtrar por una categoria
         * vacia dejaria el select sin ninguna opcion, que es lo que pasaria con el depends_on
         * generico de getOptions().
         *
         * @param {Object} prop propiedad del model (la de expense_concept_id)
         * @param {Object} model gasto que se esta editando o creando
         * @returns {Array} opciones para el b-form-select, con la opcion 0 adelante
         */
        expense_concept_options_de_la_categoria(prop, model) {

            let opciones = [
                { value: 0, text: 'Seleccione Sub categoría' },
            ]

            let conceptos = this.$store.state.expense_concept.models

            // Number() porque el valor del select puede llegar como string desde el DOM.
            let expense_category_id = model ? Number(model.expense_category_id) : 0

            if (expense_category_id) {
                conceptos = conceptos.filter(concepto => {
                    return Number(concepto.expense_category_id) === expense_category_id
                })
            }

            conceptos.forEach(concepto => {
                opciones.push({
                    value: concepto.id,
                    text: concepto.name,
                })
            })

            return opciones
        },

        /**
         * Al elegir un concepto, completa sola la categoria del gasto con la del concepto.
         *
         * Es el camino de carga rapido: el usuario que ya sabe el concepto no tiene que elegir la
         * categoria primero. Un concepto sin categoria deja el select de categoria en 0.
         *
         * @param {Object} prop propiedad del model (la de expense_concept_id)
         * @param {Object} model gasto que se esta editando o creando
         * @returns {void}
         */
        set_expense_category_del_concepto(prop, model) {

            let expense_concept_id = Number(model.expense_concept_id)

            if (!expense_concept_id) {
                return
            }

            let concepto = this.$store.state.expense_concept.models.find(_concepto => {
                return Number(_concepto.id) === expense_concept_id
            })

            if (typeof concepto == 'undefined') {
                return
            }

            this.$set(model, 'expense_category_id', concepto.expense_category_id ? concepto.expense_category_id : 0)
        },

        /**
         * Al cambiar la categoria, limpia el concepto si el que estaba elegido no pertenece a la
         * categoria nueva. Si no se limpiara, quedaria en el formulario un concepto que ya no figura
         * entre las opciones visibles, y el gasto se guardaria con una combinacion que el usuario cree
         * haber descartado.
         *
         * @param {Object} prop propiedad del model (la de expense_category_id)
         * @param {Object} model gasto que se esta editando o creando
         * @returns {void}
         */
        limpiar_expense_concept_de_otra_categoria(prop, model) {

            let expense_category_id = Number(model.expense_category_id)
            let expense_concept_id = Number(model.expense_concept_id)

            if (!expense_category_id || !expense_concept_id) {
                return
            }

            let concepto = this.$store.state.expense_concept.models.find(_concepto => {
                return Number(_concepto.id) === expense_concept_id
            })

            if (typeof concepto == 'undefined' || Number(concepto.expense_category_id) !== expense_category_id) {
                this.$set(model, 'expense_concept_id', 0)
            }
        },

        get_caja_por_defecto(payment_method_id, address_id = null) {

            if (!address_id) {
                address_id = this.$cookies.get('address_id')
            }

            // Obtén la caja por defecto
            let cajas_default = this.$store.state.default_payment_method_caja.models.filter(caja_default => {
                return caja_default.current_acount_payment_method_id == payment_method_id 
                    && caja_default.address_id == address_id
            })

            // console.log('cajas_default:')
            // console.log(cajas_default)

            // Si existe una caja por defecto, ordénala primero
            if (cajas_default.length) {

                let default_caja_for_employee = null
                cajas_default.forEach(caja => {
                    if (
                        caja.employee_id == this.user.id
                    ) {
                        default_caja_for_employee = caja
                    }
                })

                if (default_caja_for_employee) {
                    return default_caja_for_employee.caja_id 
                }

                // console.log('caja_default: '+cajas_default[0].caja_id)

                return cajas_default[0].caja_id 
            }
        },

        /**
         * Opciones del selector de caja con su regla de visibilidad.
         *
         * @param {Number|null} payment_method_id Se ignora (compatibilidad con los llamadores).
         * @param {Number|null} address_id Sucursal elegida.
         * @param {Number|null} moneda_id Moneda del cobro.
         * @param {String} regla `'vender'` (por defecto) o `'tesoreria'` (gastos y Agenda, misión soporte-t249-m81).
         * @returns {Array<Object>} Opciones `{ value, text }`.
         */
        get_caja_options(payment_method_id = null, address_id = null, moneda_id = null, regla = 'vender') {

            let options = [{
                value: 0,
                text: 'Seleccione caja'
            }]

            /*
                Misión vender-offline-cajas: SIN conexión y vendiendo, el desplegable ofrece también las cajas
                cerradas (la copia del equipo puede estar vieja y la venta queda guardada hasta que se abra).
                Con conexión, o con la regla de Tesorería, sólo las abiertas, como siempre.
            */
            let auth = this.$store.state.auth
            let incluir_cerradas = regla === 'vender' && !!auth && auth.online === false

            // Cajas que ofrece el desplegable. Un solo lugar, src/utils/sucursales_de_caja.js, con la regla de siempre:
            // abierta -> sucursal (la propia de la caja o una adicional, misión t193) -> unidad de negocio (multiempresa)
            // -> moneda -> las que el usuario puede operar (src/utils/visibilidad_de_caja.js, la misma regla que la API).
            let cajas_disponibles = cajas_para_el_selector(this.$store.state.caja.models, {
                address_id: address_id,
                moneda_id: moneda_id,
                user: this.user,
                addresses: this.$store.state.address.models,
                multiempresa: !!this.hasExtencion('multiempresa'),
                regla: regla,
                incluir_cerradas: incluir_cerradas,
            })

            // Formate de nombres, se agrega nombre de empleado (en caso que pertenezca a uno) y la moneda (en caso de que sea USD) y la sucursal
            cajas_disponibles.forEach(caja => {
                let name = caja.name 
                if (caja.employee) {
                    name += ' (' + caja.employee.name + ')' 
                }
                if (caja.moneda_id == 2) {
                    name += ' (USD)' 
                }
                if (caja.address_id) {
                    let address = this.$store.state.address.models.find(a => a.id == caja.address_id)
                    if (typeof address != 'undefined') {

                        name += ' (' + address.street + ')' 
                    }
                }
                // Una caja cerrada (sólo se ofrece sin conexión) lo dice en el nombre y en la opción.
                if (!caja.abierta) {
                    name += ' (cerrada)'
                }
                let opcion = {
                    value: caja.id,
                    text: name,
                }
                if (!caja.abierta) {
                    opcion.cerrada = true
                }
                options.push(opcion)
            })

            return options
        },

        /**
         * Cajas abiertas que el usuario ve en Tesorería, para las transferencias entre cajas.
         * Igual que get_cajas_abiertas_options pero sin las cajas que el empleado no ve en Tesorería
         * (dueño y administrador ven todas). Misión soporte-t249-m81.
         *
         * @returns {Array<Object>} Opciones `{ value, text }` (la primera es «Seleccione Caja»).
         */
        get_cajas_de_tesoreria_options() {
            let cajas_visibles = this.$store.state.caja.models.filter(caja => {
                return caja.abierta && ve_en_tesoreria(caja, this.user)
            })

            let options = [{
                value: 0,
                text: 'Seleccione Caja'
            }]

            cajas_visibles.forEach(caja => {

                let text = caja.name

                if (caja.employee) {
                    text += ' ' + caja.employee.name
                }

                options.push({
                    value: caja.id,
                    text: text
                })
            })

            return options
        },

        /**
         * Opciones de la caja DESTINO de una transferencia entre cajas (misión soporte-t249-m84).
         * Incluye las cajas abiertas que el usuario ve en Tesorería y las receptoras de transferencias de
         * empleados. Una receptora que el usuario no ve se muestra sólo con su nombre (sin empleado ni saldo).
         *
         * @returns {Array<Object>} Opciones `{ value, text }` (la primera es «Seleccione Caja»).
         */
        get_cajas_destino_de_transferencia_options() {
            let cajas_destino = cajas_destino_de_transferencia(this.$store.state.caja.models, this.user)

            let options = [{
                value: 0,
                text: 'Seleccione Caja'
            }]

            cajas_destino.forEach(caja => {

                let text = caja.name

                // Sólo las cajas visibles muestran el nombre del empleado; la receptora no visible no.
                if (caja.employee && ve_en_tesoreria(caja, this.user)) {
                    text += ' ' + caja.employee.name
                }

                options.push({
                    value: caja.id,
                    text: text
                })
            })

            return options
        },

        get_cajas_abiertas_options() {
            let cajas_abiertas = this.$store.state.caja.models.filter(caja => caja.abierta)

            let options = []
            options.push({
                value: 0,
                text: 'Seleccione Caja'
            })

            cajas_abiertas.forEach(caja => {

                let text = caja.name 

                if (caja.employee) {
                    text += ' ' + caja.employee.name 
                }

                options.push({
                    value: caja.id,
                    text: text
                })
            })

            return options
        },
        get_store_model(model_name, model_id) {
            let model = this.$store.state[model_name].models.find(_model => {
                return _model.id == model_id
            })
            if (typeof model != 'undefined') {
                return model 
            }
            return null
        },
        venta_cobrada(sale) {
            if (!sale.client_id) {
                return true
            }
            if (sale.omitir_en_cuenta_corriente) {
                return true 
            }
            if (sale.current_acount) {
                if (sale.current_acount.status == 'pagado') {
                    return true 
                }
            } 
            return false
        },
        get_perfil_usuario(id) {
            if (id == this.owner_id) {
                return this.owner 
            }
            return this.$store.state.employee.models.find(employee => employee.id == id)
        },
        /**
         * Indica si el dueño (owner) tiene activado el modo listas de precio.
         * Usa user.listas_de_precio del owner; equivale a la antigua extensión de listas.
         *
         * @returns {boolean}
         */
        ownerUsesListasDePrecio() {
            if (!this.authenticated || !this.owner) {
                return false
            }
            const v = this.owner.listas_de_precio
            return v === 1 || v === true || v === '1'
        },
        hasExtencion(slug, check_has_one_extencion_permission = true) {
            /*
                La "extensión" de márgenes por lista es la pregunta "¿se ve la interfaz de listas?":
                la hacen las props del artículo (margen de ganancia, precio manual, precio final: con
                `if_has_not_extencions`), las columnas dinámicas y las tarjetas del modal. Hasta la
                misión prueba-listas-siempre (3/11/2026) contestaba el flag del dueño; ahora contesta
                `muestra_listas` (el flag, salvo que la única lista sea la «Precio final»), así que con esa
                lista sola el artículo muestra su recuadro «Precio final» de siempre.
            */
            if (slug === 'articulo_margen_de_ganancia_segun_lista_de_precios') {
                return this.muestra_listas
            }
            /*
                «Vendo en dólares» (misión venta-en-dolares): la pregunta por la extensión contesta la
                configuración del dueño (users.vende_en_dolares); con null o API vieja, la extensión cruda.
                Va inline con el util para que funcione también con el contexto sin computeds de
                column_preferences_helper (sólo trae authenticated, owner y owner_extencions).
            */
            if (slug === 'ventas_en_dolares') {
                if (!this.authenticated) {
                    return false
                }
                return vende_en_dolares(this.owner, this.owner_extencions)
            }
            if (
                this.authenticated 
                && this.owner_extencions
            ) {
                let index = this.owner_extencions.findIndex(extencion => {
                    return extencion.slug == slug
                })
                return index != -1 
            }
        },
        /*
            Obtiene el porcentaje de IVA numerico para un item de venta.
            Prioriza la relacion iva del item y luego cae al iva_id / pivot.iva_id.
        */
        get_item_iva_percentage(item) {
            if (item && item.cotizacion_origen && item.pivot && item.pivot.iva_percentage !== null && item.pivot.iva_percentage !== undefined) return this.normalize_iva_percentage(item.pivot.iva_percentage)

            // Porcentaje de IVA normalizado para usar en calculos.
            let iva_percentage = 0

            if (item && item.iva && typeof item.iva.percentage != 'undefined') {
                iva_percentage = this.normalize_iva_percentage(item.iva.percentage)
            } else if (item && item.iva_id) {
                iva_percentage = this.get_iva_percentage_from_store(item.iva_id)
            } else if (item && item.pivot && item.pivot.iva_id) {
                iva_percentage = this.get_iva_percentage_from_store(item.pivot.iva_id)
            }

            return iva_percentage
        },
        /*
            Busca el porcentaje de IVA desde el store usando el iva_id.
            Si no existe el IVA o no es numerico, devuelve 0.
        */
        get_iva_percentage_from_store(iva_id) {
            // Lista de IVA disponible en store para resolver alicuotas por id.
            let iva_models = this.$store.state.iva ? this.$store.state.iva.models : []
            // Modelo de IVA encontrado a partir del id recibido.
            let iva_model = iva_models.find(model => {
                return model.id == iva_id
            })

            if (typeof iva_model == 'undefined') {
                return 0
            }

            return this.normalize_iva_percentage(iva_model.percentage)
        },
        /*
            Normaliza el valor de porcentaje de IVA a numero.
            Maneja etiquetas de exento/no gravado y formatos string.
        */
        normalize_iva_percentage(percentage) {
            if (
                percentage === null
                || percentage === ''
                || percentage == 'Exento'
                || percentage == 'Extento'
                || percentage == 'No Gravado'
            ) {
                return 0
            }

            // Valor de porcentaje convertido a numero para operar.
            let parsed_percentage = Number(String(percentage).replace(',', '.'))

            if (isNaN(parsed_percentage)) {
                return 0
            }

            return parsed_percentage
        },
        /*
            Obtiene el estado de IVA actual de VENDER y el estado de partida del renglon.
            Mision iva-a-articulos-sin-iva-en-vender (1/10/2026): ademas de "Precios con IVA"
            (iva_aplicado) lleva "Sumar IVA a los articulos sin IVA" (iva_en_articulos_sin_iva).
            La regla de que estado de partida corresponde vive en utils/iva_en_vender.js
            (estado_de_partida_de_iva); aca solo se lee el store.

            @param {boolean} from_pivot Si el precio sale del pivot de una venta/presupuesto guardado.
            @returns {{estado_actual: Object, estado_de_partida: Object}}
        */
        get_iva_aplicado_context(from_pivot) {
            // Flags actuales de los dos checks de VENDER, normalizados a 0/1.
            let estado_actual = estado_de_iva(this.$store.state.vender.iva_aplicado, this.$store.state.vender.iva_en_articulos_sin_iva)
            // Venta previa cargada en store al actualizar una venta existente.
            let previus_sale = this.$store.state.vender.previus_sales.previus_sale
            // Presupuesto cargado en vender al usar "Actualizar en VENDER" u operar sobre un budget existente.
            let budget = this.$store.state.vender.budget

            return {
                estado_actual,
                estado_de_partida: estado_de_partida_de_iva(from_pivot, estado_actual, previus_sale, budget),
            }
        },
        /*
            Ajusta el precio de un renglon segun los checks de IVA de VENDER.

            precio = precio_de_partida × factor(estado actual) / factor(estado de partida), con el
            factor de utils/iva_en_vender.js: depende de si el precio del listado del renglon ya
            incluye el IVA (precio_del_item_incluye_iva: articulo con aplicar_iva apagado -> no; el
            resto, y todo en Monotributista -> si). Asi se pueden prender y apagar los dos checks en
            ventas y presupuestos nuevos o guardados sin descontar ni sumar el IVA dos veces.

            @param {Object} item Renglon de VENDER.
            @param {number|string} price Precio de partida.
            @param {boolean} from_pivot Si el precio sale del pivot de una venta/presupuesto guardado.
            @returns {number|string}
        */
        ajustar_precio_segun_iva_aplicado(item, price, from_pivot = false) {
            // Estado actual y de partida de los dos checks de IVA.
            let iva_context = this.get_iva_aplicado_context(from_pivot)
            // Alicuota de IVA del item, en porcentaje.
            let iva_percentage = this.get_item_iva_percentage(item)

            if (iva_percentage <= 0) {
                return price
            }

            return ajustar_precio_por_iva(
                price,
                iva_percentage,
                precio_del_item_incluye_iva(item, this.es_monotributista_del_negocio()),
                iva_context.estado_actual,
                iva_context.estado_de_partida,
            )
        },
        /*
            Dice si esta cuenta puede usar "Sumar IVA a los artículos sin IVA" en VENDER (ademas de
            la extension y el permiso de "Precios con IVA", que mira el componente).

            Solo en la configuracion VIEJA (owner.usar_condicion_fiscal_en_costeo apagado): ahi el
            listado deja apagar "Aplicar IVA" por articulo. En una cuenta migrada el control del
            listado queda bloqueado en Si, asi que no hay articulos sin IVA a los que sumarselo.
            Y nunca en Monotributista, que siempre incorpora el IVA al precio. Para un empleado se
            mira el owner (la configuracion es del negocio).

            @returns {boolean}
        */
        cuenta_admite_iva_en_articulos_sin_iva() {
            if (!this.owner) {
                return false
            }
            return !this.owner.usar_condicion_fiscal_en_costeo && !this.es_monotributista_del_negocio()
        },
        /*
            Condicion Monotributista del NEGOCIO, para la regla de IVA de VENDER.

            La computed global es_monotributista lee this.user, que para un empleado es SU fila de
            users: la condicion fiscal se configura en el dueño y nada garantiza que la fila del
            empleado la tenga (la columna nace en RRII). La API arma los precios con la del dueño
            (ArticlePricesHelper::es_monotributista_para_costeo). Si VENDER mirara la del empleado,
            un empleado de un Monotributista veria el check nuevo y le sumaria el IVA a precios que
            ya lo traen. Por eso se mira tambien el owner.

            @returns {boolean}
        */
        es_monotributista_del_negocio() {
            if (this.es_monotributista) {
                return true
            }
            return !!(this.owner && this.owner.condicion_iva_precios == 'MT')
        },
        /*
            v_if_function del campo iva_en_articulos_sin_iva de src/models/budget.js: el dato solo
            se muestra en las cuentas donde el check existe en VENDER.

            @returns {boolean}
        */
        cuenta_admite_iva_en_articulos_sin_iva_v_if_function() {
            return this.cuenta_admite_iva_en_articulos_sin_iva()
        },
        /**
         * Nombre a mostrar de un ítem en vender (remito, totales, etc.).
         * Prioriza name_vender_personalizado; si no, nombre del artículo + variante.
         *
         * @param {Object} item
         * @param {boolean} from_pivot  Si true, lee pivot.name de una venta ya guardada.
         * @return {string}
         */
        getItemDisplayName(item, from_pivot = false) {
            if (from_pivot && item.pivot && item.pivot.name) {
                return item.pivot.name
            }

            if (item.name_vender_personalizado) {
                return item.name_vender_personalizado
            }

            let name = item.name || ''

            /*
                Descripcion de la variante a sumarle al nombre: la del item o, en una venta ya
                guardada, la del pivot.
            */
            let variant_description = ''

            if (item.variant_description) {
                variant_description = String(item.variant_description)
            } else if (
                from_pivot
                && item.pivot
                && item.pivot.variant_description
            ) {
                variant_description = String(item.pivot.variant_description)
            }

            /*
                🔴 Solo se suma si el nombre NO la trae ya. La fila de una variante que arma el back
                (VenderSearchHelper::build_row, tanto la del buscador por nombre como la `variant_row`
                del escaneo) ya viene con `name` = "<articulo> <variante>" Y ademas con
                `variant_description` aparte; sumarla de nuevo mostraba "Zapatilla Azul 36 Azul 36".
                En cambio un item que viene del articulo pelado (selector de variantes, ventas viejas)
                trae el nombre sin la variante y SI hay que sumarsela: es la razon de este chequeo en
                vez de sacar el `+=`.

                Se compara el final del nombre (slice y no endsWith, por compatibilidad) y ademas
                exigiendo que lo anterior sea un espacio o el inicio: sin eso, un articulo llamado
                "Camisa XL" con la variante "L" se tomaba por ya incluida (termina en "L") y
                perdia la variante. Talles de una letra (S, M, L) y colores cortos son comunes.
            */
            if (variant_description) {

                let sufijo = ' ' + variant_description
                let ya_incluida = String(name) === variant_description
                    || String(name).slice(-sufijo.length) === sufijo

                if (!ya_incluida) {
                    name += sufijo
                }
            }

            return name
        },
        getPriceVender(item, from_pivot = false) {
            let estado_cotizacion = this.$store.state.vender
            inicializar_cotizacion(item, estado_cotizacion, this.owner, estado_cotizacion.budget || estado_cotizacion.previus_sales.previus_sale)

            // console.log('getPriceVender para '+item.name)
            // console.log(item)

            let price

            /*
                Marca si el precio salio LITERALMENTE de item.pivot.price. Es lo unico que dice
                en que moneda esta ese numero: el pivot se guarda en la moneda de la venta que lo
                creo, asi que ese precio NO se vuelve a cotizar.

                Ojo: NO alcanza con mirar si el item tiene pivot. De las cinco ramas de abajo,
                una sola toma el precio del pivot; las otras cuatro lo toman del CATALOGO, que
                esta en la moneda del ARTICULO y no en la de la venta, asi que hay que pasarlo a
                la moneda de la venta aunque el item tenga pivot. Ese era el bug: editando una
                venta en dolares, cualquier item que cayera en una rama de catalogo teniendo
                pivot se mostraba sin convertir.
            */
            let price_desde_pivot = false

            // Los ajustes de cobro de un precio manual nuevo se redondean como su pivot persistido.
            let pago_ajusto_precio_personalizado = false

            // Array de descripción del proceso de cálculo del precio para este item
            let item_des = []

            /*
                🔴 RECARGOS DE VENTA ADENTRO DEL PRECIO (mision recargos-en-precios-editable,
                28/9/2026). Con la opcion "Aplicar los recargos de esta venta directamente a los
                precios" prendida, CADA rama de abajo mete los recargos en el precio llamando a
                recargar(), y al final se deja en el item el precio SIN ellos
                (item.price_vender_sin_recargos) para que la API lo guarde en
                pivot.price_sin_recargos_de_venta. Es lo que permite apagar la opcion al editar
                una venta o un presupuesto y que cada precio vuelva exacto a como estaba.

                factor_recargos_aplicado lo escribe SOLO recargar(), o sea que el precio sin
                recargos sale de lo que efectivamente se multiplico y no de lo que "deberia"
                haberse multiplicado. Si una rama futura se olvida de llamar a recargar(), el
                renglon viaja sin base (null): en una venta con la opcion prendida eso la deja
                bloqueada al reabrirla, que es el modo de falla seguro. Calcular la base con
                factor_recargos_de_venta() por afuera de las ramas mandaria una base inventada.

                Hasta esta mision solo recargaba el flujo normal, y ahi solo articulos y servicios.
                Lo que pasaba en el resto, con la opcion prendida (el pie se saltea el recargo en
                ese caso):
                  - combos y promociones del flujo normal, precio a mano y precios en blanco: el
                    recargo NO se cobraba en ningun lado.
                    Desde esta mision recargan (decision 2 de Lucas: la opcion decide DONDE se ve
                    el recargo, nunca SI se cobra).
                  - pivot: no recargaba porque el precio guardado YA traia el recargo adentro, y
                    se usaba tal cual. Eso lo cobraba bien, pero no dejaba apagar la opcion ni
                    cambiar los recargos al editar. Ahora rearma el precio desde la base sin
                    recargos y recarga; el precio tal cual queda solo para el comprobante legado.
            */
            let factor_recargos_aplicado = null

            let recargar = precio_sin_recargos => {

                let factor = this.factor_recargos_de_venta(item)

                if (factor === null) {
                    return precio_sin_recargos
                }

                factor_recargos_aplicado = factor

                let precio_con_recargos = Number(precio_sin_recargos) * factor
                item_des.push('Recargos de venta adentro del precio: ' + this.price(precio_sin_recargos) + ' -> ' + this.price(precio_con_recargos))

                return precio_con_recargos
            }

            /*
                🔴 DESCUENTOS DE VENTA ADENTRO DEL PRECIO (mision
                descuentos-aplicar-al-precio-del-articulo, 8/10/2026). Es el gemelo de recargar() para el
                panel Descuentos: con la opcion "Aplicar los descuentos de esta venta directamente a los
                precios" EFECTIVA (descuentos_en_precios_efectivos), CADA rama de abajo mete los
                descuentos llamando a descontar(), ANTES de recargar(). La unica excepcion es la
                rama del pivot de un comprobante LEGADO (de recargos o de descuentos), que usa el precio
                guardado tal cual porque ya tiene el descuento adentro: ahi NO se llama a descontar() a
                proposito, y no es un olvido.

                LA PILA DE CAPAS. Los descuentos son la capa de ABAJO y los recargos la de ARRIBA:

                    precio base ──► descontar() ──► recargar() ──► cuotas · IVA · moneda · oferta

                Todo es multiplicativo, asi que el orden no cambia el precio final, pero SI define lo que
                se guarda (al final del metodo): price_vender_sin_recargos es el precio justo debajo de
                los recargos (los descuentos, si los hay, quedan adentro) y price_vender_sin_descuentos es
                el ORIGINAL, justo debajo de los descuentos. Por eso descontar() va primero en TODAS las
                ramas, tambien en la del pivot: cambiar el orden en una sola daria un redondeo distinto
                para el mismo renglon segun por que rama pase.

                🔴 descontar() se llama en LAS CINCO RAMAS, no en una. Las ramas que no son el flujo
                normal -precio a mano, pivot y precios en blanco- son justo las que se olvidaron del
                recargo hasta el 28/9/2026 (el pie se saltea el ajuste con la opcion prendida y nadie lo
                cobraba). Si una rama futura se olvida de descontar(), el descuento de esos renglones se
                dejaria de cobrar EN SILENCIO con la opcion prendida: el pie ya no lo suma y el precio no
                lo trae. La regla es la misma que con recargar().

                factor_descuentos_aplicado lo escribe SOLO descontar(), por lo mismo que
                factor_recargos_aplicado: la base sale de lo que efectivamente se multiplico.
            */
            let factor_descuentos_aplicado = null

            let descontar = precio_sin_descuentos => {

                let factor = this.factor_descuentos_de_venta(item)

                if (factor === null) {
                    return precio_sin_descuentos
                }

                factor_descuentos_aplicado = factor

                let precio_con_descuentos = Number(precio_sin_descuentos) * factor
                item_des.push('Descuentos de venta adentro del precio: ' + this.price(precio_sin_descuentos) + ' -> ' + this.price(precio_con_descuentos))

                return precio_con_descuentos
            }

            /*
                🔴 RECARGO O DESCUENTO DE LA SUCURSAL ADENTRO DEL PRECIO (mision
                sucursal-recargo-descuento, 2/10/2026). La sucursal elegida en VENDER puede llevar un
                porcentaje propio (utils/ajuste_de_sucursal.js) y se mete en el precio de CADA renglon,
                no en el total: mismo lugar y misma idea que el descuento por metodo de pago, que
                tambien va siempre adentro del precio del catalogo.

                Se llama SOLO en las dos ramas que PARTEN DEL CATALOGO, y NO es un olvido que falte en
                las otras dos:
                  - Precio personalizado: es lo que el vendedor escribio a mano o lo que fijo una
                    oferta de precio fijo (el ticket de balanza ya no lo escribe desde la mision
                    balanzas-configurables, 3/10/2026: suma filas de varios precios). Es el precio
                    final y no se toca (decision de Lucas, 2/10/2026).
                  - Pivot (comprobante guardado): el precio guardado YA TRAE el ajuste adentro, igual
                    que un descuento por metodo de pago. Reaplicarlo lo cobraria DOS VECES al reabrir
                    una venta o un presupuesto. NO UNIFICAR ESTAS RAMAS "PARA QUE TODAS AJUSTEN".
                Tampoco a los servicios (renglon_lleva_ajuste_de_sucursal): Lucas pidio "a cada
                articulo". Una sucursal sin ajuste, o una API vieja que no devuelve las columnas, deja
                el precio EXACTAMENTE como estaba.

                🔴 El precio con ajuste se redondea a centavos ACA, en este paso, y no al final. Asi el
                "precio de catalogo para esta sucursal" es un numero de 2 decimales y todo lo que viene
                despues -recargos de venta, cuotas, IVA, moneda, oferta- trabaja sobre el. Por eso la
                base price_vender_sin_recargos (el precio final dividido por el factor de recargos, mas
                abajo) queda bien definida e incluye el ajuste, y apagar los recargos de venta devuelve
                cada precio exacto. NO agregar un segundo redondeo al final: seria un redondeo sin
                factor de recargos, que este metodo evita a proposito (ver el
                `// price = this.redondear(price)` del flujo normal).

                @param {Number|String} precio_de_catalogo Precio del catalogo, ya con lista de precios y
                                                          descuento por metodo de pago si correspondia.
                @returns {Number} El precio con el ajuste de la sucursal, o el mismo si no hay ajuste.
            */
            let ajustar_por_sucursal = precio_de_catalogo => {

                let ajuste = this.ajuste_de_sucursal_vigente()

                if (ajuste === null || !renglon_lleva_ajuste_de_sucursal(item)) {
                    return precio_de_catalogo
                }

                let con_ajuste = redondear_a_centavos(Number(precio_de_catalogo) * ajuste.factor)
                item_des.push('Ajuste de sucursal (' + ajuste.texto + '): ' + this.price(precio_de_catalogo) + ' -> ' + this.price(con_ajuste))

                return con_ajuste
            }

            /*
                🔴 Esta condicion -personalizado truthy, un '0' tipeado incluido- es la MISMA que usa
                precio_escrito_a_mano() (mixins/vender/article_price_range.js) para decidir si la
                oferta por cantidad puede tocar el precio del renglon (mision
                oferta-por-cantidad-en-el-renglon, 4/10/2026). Si se cambia aca, se cambia alla: si
                difieren, la oferta pisaria o limpiaria un precio que este metodo cobra como
                personalizado, o al reves.
            */
            if (item.price_vender_personalizado) {

                price = item.price_vender_personalizado
                item_des.push('Precio personalizado: ' + this.price(price))

                /*
                    El precio escrito a mano es el precio SIN recargos de venta, igual que cuando la
                    opcion esta apagada: ahi el recargo se le suma al pie. Con la opcion prendida
                    se le suma adentro, y el total es el mismo (salvo el redondeo a centavos del
                    final, ver mas abajo).

                    Y NO lleva el ajuste de la sucursal: lo escrito a mano es el precio final (ver
                    ajustar_por_sucursal, mas arriba).

                    El descuento de venta tampoco se saltea: con la opcion apagada se le resta al pie, asi
                    que con la opcion prendida va adentro (la opcion decide DONDE, nunca SI).
                */
                // La reapertura hidrata el pivot; este campo sólo existe si se escribió un precio nuevo.
                let admite_ajustes_de_pago = permitir_ajustes_en_precio_personalizado(estado_cotizacion, this.owner)
                if (admite_ajustes_de_pago) {
                    // El método se aplica antes de los ajustes generales, igual que en el catálogo.
                    let precio_sin_ajuste_del_metodo = price
                    price = this.aplicar_descuento_metodo_de_pago(item, price)
                    if (Number(price) !== Number(precio_sin_ajuste_del_metodo)) {
                        pago_ajusto_precio_personalizado = true
                        item_des.push('Ajuste por método de pago: ' + this.price(precio_sin_ajuste_del_metodo) + ' -> ' + this.price(price))
                    }
                }

                else if (descuento_de_pago_en_personalizado_habilitado(estado_cotizacion, this.owner, item)) {
                    // Opción estrecha: sólo el descuento del medio de pago único, en el artículo elegido.
                    let precio_sin_descuento_de_pago = price
                    price = precio_con_descuento_de_pago(price, this.current_acount_payment_method_discounts, this.current_acount_payment_method_id)
                    if (Number(price) !== Number(precio_sin_descuento_de_pago)) {
                        pago_ajusto_precio_personalizado = true
                        item_des.push('Descuento del medio de pago en precio personalizado: ' + this.price(precio_sin_descuento_de_pago) + ' -> ' + this.price(price))
                    }
                }

                price = descontar(price)
                price = recargar(price)

                if (admite_ajustes_de_pago) {
                    // Las cuotas actúan después de descuentos y recargos generales, y antes del IVA.
                    let precio_sin_cuotas = price
                    price = this.ajustar_cuotas_en_precio_personalizado(price)
                    if (Number(price) !== Number(precio_sin_cuotas)) {
                        pago_ajusto_precio_personalizado = true
                        item_des.push('Cuotas aplicadas: ' + this.price(precio_sin_cuotas) + ' -> ' + this.price(price))
                    }
                }

                // Ajuste IVA sobre el precio personalizado
                let price_before_iva = price
                price = this.ajustar_precio_segun_iva_aplicado(item, price, from_pivot)
                if (Number(price) !== Number(price_before_iva)) {
                    item_des.push('Ajuste IVA: ' + this.price(price_before_iva) + ' -> ' + this.price(price))
                }

            } else if (
                /*
                    Si es golonorte, no se usa el precio del articulo al momento de crear la venta.
                    Se omite este if y se aplica el precio actual de la lista de precio seleccionada
                */
                from_pivot
                && item.pivot
                /*
                    Comparacion explicita en vez de `&& item.pivot.price` a secas, para que un
                    precio guardado en 0 no se caiga al camino del precio actual del articulo.

                    Con la salvedad de que hoy ese caso NO era alcanzable y conviene saberlo: la
                    columna es decimal y PDO la devuelve como STRING, asi que lo que llega es
                    "0.00", que en javascript es truthy. La condicion vieja ya tomaba la rama
                    correcta. Esto lo blinda contra el dia en que el precio llegue como numero
                    —un cast en el modelo, un endpoint nuevo, un item armado en el front— sin
                    cambiar ningun comportamiento de hoy.

                    El string vacio se excluye a proposito: Number('') es 0, asi que sin esa
                    guarda una linea con precio vacio pasaria a mostrarse en $0 en vez de tomar
                    el precio actual del articulo, que es lo que hace hoy.
                */
                && item.pivot.price !== null
                && item.pivot.price !== ''
                && typeof item.pivot.price != 'undefined'
                && (
                    !this.hasExtencion('lista_de_precios_por_rango_de_cantidad_vendida')
                    || item.cotizacion_origen
                    || item.is_combo
                )
                // && (
                //     !this.hasExtencion('lista_de_precios_por_rango_de_cantidad_vendida')
                //     || !item.price_type_personalizado_id
                // )
            ) {

                // Unica rama donde el precio viene del pivot: ya esta en la moneda de la venta.
                price_desde_pivot = true

                /*
                    🔴 Sin ajuste de sucursal, a proposito: el precio guardado YA lo trae adentro
                    (ver ajustar_por_sucursal, mas arriba). Reaplicarlo cobraria el recargo o el
                    descuento dos veces al reabrir una venta o un presupuesto.
                */

                if (this.$store.state.vender.recargos_en_precios_sin_registro) {

                    /*
                        Comprobante LEGADO (decision 1 de Lucas): se guardo con la opcion
                        prendida antes de que existiera pivot.price_sin_recargos_de_venta, asi que
                        su precio tiene el recargo adentro y el sistema no sabe cuanto valia sin
                        el. Se usa tal cual, como siempre, y no se recarga: Surchages.vue le
                        bloquea los recargos y la opcion. No viaja base (queda null).
                    */
                    price = item.pivot.price
                    item_des.push('Precio del pivot (venta anterior, recargos ya adentro): ' + this.price(price))

                    /*
                        Y tampoco se DESCUENTA, aunque la opcion de descuentos este efectiva: si el flag
                        de descuentos viene en 1 en este comprobante (los dos flags en 1 con las bases
                        en NULL), el precio guardado YA tiene el descuento adentro. Aca simplemente no
                        se llama a descontar(), y el pie tampoco resta los descuentos.
                    */

                } else if (this.$store.state.vender.descuentos_en_precios_sin_registro) {

                    /*
                        🔴 Comprobante LEGADO DE DESCUENTOS: se guardo con la opcion de descuentos en 1
                        pero este renglon no tiene su precio sin descuentos (el espejo del bloque de
                        arriba, ver comprobante_con_descuentos_en_precios_sin_registro en
                        utils/descuentos_en_precios.js). El precio guardado tiene el descuento adentro de
                        una base que no se conoce, asi que NO se descuenta de nuevo: 95 se queda en 95,
                        no pasa a 85,50. NO LLAMAR A descontar() ACA "PARA QUE QUEDE IGUAL QUE LAS OTRAS
                        RAMAS".

                        Lo que si se hace es reconstruir los RECARGOS, que no estan bloqueados: la base es
                        la columna de recargos si existe (es el precio justo debajo de los recargos, con
                        los descuentos adentro) y, si no, el price tal cual, y se le meten los recargos de
                        hoy. Sin recargos es el price sin tocar. El renglon no lleva base de descuentos
                        (queda null): el comprobante sigue siendo legado al reabrirlo, que es el modo de
                        falla seguro.
                    */
                    let precio_sin_recargos = precio_sin_recargos_guardado(item.pivot)

                    price = precio_sin_recargos === null ? Number(item.pivot.price) : precio_sin_recargos
                    item_des.push('Precio del pivot (venta anterior, descuentos ya adentro): ' + this.price(price))

                    price = recargar(price)

                } else {

                    /*
                        🔴 El precio se reconstruye desde el precio ORIGINAL -sin descuentos y sin
                        recargos de venta- y se le vuelven a meter los descuentos y los recargos de HOY
                        (los que el vendedor tiene elegidos ahora, con el porcentaje historico que les
                        restauro set_discounts_store_with_pivot_percetage() y
                        set_surchages_store_with_pivot_percetage()). Asi, apagar una opcion devuelve
                        cada precio exacto a como estaba, cambiar un ajuste re-precia el renglon, y
                        prender una opcion sobre un comprobante guardado sin ella mete el ajuste
                        adentro.

                        El original es, en este orden (precio_base_guardado):
                          1. pivot.price_sin_descuentos_de_venta, si no es NULL (el price tiene
                             descuentos adentro, y esta columna esta debajo de las dos capas);
                          2. si no, pivot.price_sin_recargos_de_venta, si no es NULL (el price tiene
                             recargos adentro y ningun descuento);
                          3. si no, el price tal cual: con las dos columnas NULL el price del pivot NO
                             tiene ningun ajuste de venta adentro (ver la pila de capas en
                             utils/descuentos_en_precios.js).
                        NO dividir el price por el factor de hoy: los porcentajes pudieron cambiar
                        entre el guardado y la edicion, y un renglon con precio a mano o un combo no
                        llevaba el ajuste adentro. Sin dividir es exacto.

                        Con las dos opciones apagadas hoy, descontar() y recargar() no hacen nada y el
                        precio es la base: el comprobante vuelve a como era sin ajustes adentro.

                        No se puede usar el price tal cual "cuando nada cambio": hasta el 9/9/2026
                        esta rama no recargaba y el toggle editando un presupuesto dejaba el
                        precio y el total desincronizados (242 en vez de 220, o 200 en vez de 220).
                    */
                    price = precio_base_guardado(item.pivot)
                    item_des.push('Precio original del pivot, sin descuentos ni recargos de venta (venta anterior): ' + this.price(price))

                    price = descontar(price)
                    price = recargar(price)
                }

                // Ajuste IVA sobre el precio del pivot
                let price_before_iva = price
                price = this.ajustar_precio_segun_iva_aplicado(item, price, true)
                if (Number(price) !== Number(price_before_iva)) {
                    item_des.push('Ajuste IVA: ' + this.price(price_before_iva) + ' -> ' + this.price(price))
                }
            
            } else if (this.hasExtencion('articulos_precios_en_blanco') && item.is_article) {

                let afip_information_id = this.$store.state.vender.afip_information_id

                if (afip_information_id) {

                    // console.log('usando precio en blanco')
                    price = item.final_price_blanco
                    item_des.push('Precio en blanco (con AFIP): ' + this.price(price))
                    
                } else {

                    price = item.final_price
                    item_des.push('Precio en blanco (sin AFIP): ' + this.price(price))
                }

                // Recargo o descuento de la sucursal, adentro del precio (antes de los recargos de venta)
                price = ajustar_por_sucursal(price)

                price = descontar(price)
                price = recargar(price)

                // Ajuste IVA sobre el precio en blanco
                let price_before_iva = price
                price = this.ajustar_precio_segun_iva_aplicado(item, price)
                if (Number(price) !== Number(price_before_iva)) {
                    item_des.push('Ajuste IVA: ' + this.price(price_before_iva) + ' -> ' + this.price(price))
                }

            } else {

                // Flujo normal: precio final base con todas las transformaciones
                price = item.final_price
                item_des.push('Precio final base: ' + this.price(price))

                // Lista de precios (price type)
                let price_before_pt = price
                price = this.aplicar_tipos_de_precio(item, price)
                if (Number(price) !== Number(price_before_pt)) {
                    item_des.push('Lista de precios aplicada: ' + this.price(price_before_pt) + ' -> ' + this.price(price))
                }

                // Descuento por método de pago a nivel de item
                let price_before_pm = price
                price = this.aplicar_descuento_metodo_de_pago(item, price)
                if (Number(price) !== Number(price_before_pm)) {
                    item_des.push('Descuento metodo de pago: ' + this.price(price_before_pm) + ' -> ' + this.price(price))
                }

                // Recargo o descuento de la sucursal, adentro del precio (antes de los recargos de venta)
                price = ajustar_por_sucursal(price)

                // Descuentos y recargos de venta aplicados directo al item (los descuentos van abajo)
                price = descontar(price)
                price = recargar(price)

                // Cuotas
                let price_before_cuotas = price
                price = this.check_cuotas(item, price)
                if (Number(price) !== Number(price_before_cuotas)) {
                    item_des.push('Cuotas aplicadas: ' + this.price(price_before_cuotas) + ' -> ' + this.price(price))
                }

                // Ajuste IVA
                let price_before_iva = price
                price = this.ajustar_precio_segun_iva_aplicado(item, price)
                if (Number(price) !== Number(price_before_iva)) {
                    item_des.push('Ajuste IVA: ' + this.price(price_before_iva) + ' -> ' + this.price(price))
                }

                // price = this.redondear(price)
            }

            price = Number(price)

            // Cotización de moneda (se aplica al final, fuera de todas las ramas)
            let price_before_moneda = price
            price = this.check_moneda(item, price, from_pivot, price_desde_pivot)
            if (Number(price) !== Number(price_before_moneda)) {
                item_des.push('Cotizacion moneda: ' + this.price(price_before_moneda) + ' -> ' + this.price(price))
            }

            /*
                Oferta por cantidad en PORCENTAJE (check_price_range la deja marcada en el item).

                🔴 Va al final de todo, cuando el precio ya esta completo -lista de precios,
                metodo de pago, recargos, cuotas, IVA y moneda adentro del numero-, porque el
                pedido es que la oferta siga al precio: si el comercio cambia el precio del
                articulo, el precio de la oferta cambia solo. Un absoluto escrito antes, como hace
                el modo de precio fijo, lo congelaria.

                🔴 Y NO se aplica si el precio salio del pivot: el precio de una venta ya guardada
                YA TIENE el descuento adentro, asi que aplicarlo de nuevo lo descontaria dos veces
                al editar una venta previa.

                🔴 Tampoco se aplica sobre un precio personalizado, y esa condicion NO es redundante.
                Ese campo es el MISMO que usa el modo de precio fijo de la oferta (check_price_range
                lo escribe), y cuando la oferta gana por precio fijo el porcentaje ya viene en null.
                Pero si el numero lo escribio el vendedor a mano, check_price_range no lo toca y
                deja el porcentaje resuelto para la cantidad actual (mision
                oferta-por-cantidad-en-el-renglon, 4/10/2026): los dos pueden venir juntos, y es
                esta condicion la que hace que mande el precio escrito, igual que manda el precio
                fijo sobre el porcentaje en el criterio unico. Si el vendedor lo borra, el
                porcentaje que queda es el de la cantidad que tiene el renglon.
            */
            if (!price_desde_pivot && !item.price_vender_personalizado) {

                let price_con_oferta = precio_de_oferta_por_cantidad(null, item.porcentaje_oferta_por_cantidad, price)

                if (price_con_oferta !== null) {
                    item_des.push('Oferta por cantidad (' + porcentaje_legible(item.porcentaje_oferta_por_cantidad) + '%): ' + this.price(price) + ' -> ' + this.price(price_con_oferta))
                    price = price_con_oferta
                }
            }

            /*
                Las bases de los dos ajustes de venta, que viajan en el payload de cada renglon
                (venta: el item entero; presupuesto: vender_presupuestos.js) y la API guarda en
                pivot.price_sin_recargos_de_venta y pivot.price_sin_descuentos_de_venta:

                    item.price_vender_sin_recargos   = price / fr          (X·fd·m: los descuentos quedan)
                    item.price_vender_sin_descuentos = price / (fd·fr)     (X·m: el ORIGINAL)
                    item.price_vender_original       = lo mismo, redondeado a centavos, para la tabla

                (fd y fr son los factores que de verdad se multiplicaron; el que no se multiplico vale
                1 en la cuenta y su base viaja null.) La pila de capas completa esta en
                utils/descuentos_en_precios.js.

                🔴 Se sacan DIVIDIENDO el precio final por los factores, y no guardando el numero de
                antes de descontar() o recargar(). Despues de los dos todavia pasan las cuotas, el
                ajuste de IVA, la moneda y la oferta por cantidad, y todos son MULTIPLICATIVOS: el
                cociente es exactamente el precio que el renglon habria tenido con la opcion apagada,
                en el mismo contexto de IVA y moneda que `price`. El numero de antes de descontar() o
                recargar() no lo es (le faltarian el IVA, la moneda y la oferta). Si algun dia se
                agrega un paso ADITIVO despues de ellos -un monto fijo-, esta division deja de ser
                exacta.

                El ajuste de la sucursal va ANTES de recargar() y ya viene redondeado a centavos
                (ajustar_por_sucursal), asi que la base INCLUYE el ajuste: es el precio que el
                renglon tiene con los recargos de venta apagados en ESTA sucursal.

                Sin recargos adentro (opcion apagada, servicio sin recargos en servicios, o
                renglon de un comprobante legado) viaja null, que es lo que dice la invariante. Lo
                mismo la base de los descuentos: sin descuentos adentro (opcion apagada, descuento del
                100%, servicio sin descuentos en servicios, legado) viaja null.
                Las bases van SIN redondear a proposito, y se calculan ANTES de redondear el precio:
                la columna tiene 6 decimales para que "apagar" devuelva exactamente el precio que
                el renglon habria tenido con la opcion apagada.

                🔴 Y el precio CON recargos adentro se redondea a centavos, aca, y ese es el
                numero que se muestra, se suma al total y se manda (decision de Lucas,
                28/9/2026). NO SACAR ESTE REDONDEO "PARA QUE EL TOTAL NO CAMBIE AL PRENDER Y
                APAGAR". La API guarda el precio del renglon con 2 decimales, y todo lo que
                recalcula despues -SaleHelper::getTotalSale(), el bruto de la factura de AFIP y
                BudgetHelper::getTotal(), que rebota con un margen de 3 pesos- suma RENGLONES
                redondeados. Con el precio sin redondear, el total que armaba la SPA y el de los
                renglones se separaban: 0,35 × 1,155 = 0,40425 se guarda 0,40, o sea casi medio
                centavo menos por unidad. Medido contra la API real el 28/9/2026: 10.000 u. a
                0,35 con 10% + 5% dejaban sales.total en 4.086,30 y los renglones y la factura en
                4.043,80; un presupuesto asi rebotaba con 500 "El total del presupuesto no
                corresponde..." (desde unas 700 u. con un solo 10%), y en dolares faltaban 4,81
                USD en 999 u. Con el precio redondeado, renglones, total, cuenta corriente y
                factura coinciden siempre; el costo aceptado es que prender o apagar la opcion
                puede mover el total algun centavo por unidad.

                El mismo redondeo vale cuando lo que va adentro del precio es un DESCUENTO (o los dos):
                el motivo es el de arriba -la API suma renglones de 2 decimales-, no el signo del
                ajuste. Hasta con un descuento solo, 0,35 × 0,9 = 0,315 se guarda 0,32 y el total tiene
                que ser el de los renglones.

                Sin ningun factor aplicado NO se redondea nada: redondear los precios con la opcion
                apagada es otro tema, y esta comentado a proposito mas arriba
                (`// price = this.redondear(price)`).

                🔴 price_vender_original -el original redondeado a centavos- es lo que la tabla de
                VENDER muestra como "(orig. $ 1.000,00)" (ArticlesTable.vue). Viaja null cuando el
                precio no lleva ningun ajuste adentro, que es lo que le dice a la tabla que no
                muestre nada. Lo dejan en null, sin hacer nada especial, el legado de recargos (la rama
                del pivot ahi no llama a recargar()) y el servicio sin "en servicios". En un legado de
                descuentos, en cambio, puede quedar con un valor (la base de recargos, que tiene el
                descuento adentro): no es el original y la tabla no lo muestra, porque
                precio_original_a_mostrar() corta por cualquiera de los dos legados.
            */
            let hubo_descuentos = factor_descuentos_aplicado !== null && factor_descuentos_aplicado !== 0
            let hubo_recargos = factor_recargos_aplicado !== null && factor_recargos_aplicado !== 0

            item.price_vender_sin_recargos = hubo_recargos ? price / factor_recargos_aplicado : null

            if (hubo_descuentos || hubo_recargos) {

                // Los dos factores juntos; el que no se aplico es 1. Con recargos solos: 1 × fr === fr.
                let factor_total = (hubo_descuentos ? factor_descuentos_aplicado : 1) * (hubo_recargos ? factor_recargos_aplicado : 1)

                item.price_vender_sin_descuentos = hubo_descuentos ? price / factor_total : null
                item.price_vender_original = redondear_a_centavos(price / factor_total)

                let price_sin_redondear = price
                price = redondear_a_centavos(price)
                if (price !== price_sin_redondear) {
                    item_des.push('Redondeo a centavos (descuentos o recargos adentro del precio): ' + price_sin_redondear + ' -> ' + this.price(price))
                }
            } else {
                item.price_vender_sin_descuentos = null
                item.price_vender_original = null
            }

            if (pago_ajusto_precio_personalizado && !hubo_descuentos && !hubo_recargos) {
                price = redondear_a_centavos(price)
            }

            // Precio final del item después de todas las transformaciones
            item_des.push('Precio unitario final: ' + this.price(price))

            // Asignar el array de descripción al item para que setTotal lo use
            item.price_vender_description = item_des

            return price
        },
        /**
         * Decide si el precio que viene de getPriceVender hay que llevarlo a la moneda de la
         * venta en curso.
         *
         * El guard historico era `typeof item.pivot == 'undefined'`, o sea "si el item tiene
         * pivot no cotices". Estaba mal: lo que importa no es que el item TENGA pivot, sino que
         * el precio HAYA SALIDO del pivot. Cuatro de las cinco ramas de getPriceVender toman el
         * precio del catalogo -que esta en la moneda del ARTICULO, no en la de la venta- y esas
         * hay que convertirlas igual, tenga pivot o no.
         *
         * @param {Object} item
         * @param {Number} price
         * @param {Boolean} from_pivot          Si se esta editando una venta previa. El cuerpo NO
         *                                      lo lee: queda en la firma por compatibilidad con la
         *                                      llamada de getPriceVender, que lo sigue pasando. La
         *                                      decision de convertir la toma price_desde_pivot.
         * @param {Boolean} price_desde_pivot   Si el precio salio literalmente de item.pivot.price.
         */
        check_moneda(item, price, from_pivot, price_desde_pivot = false) {
            if (item.is_article && this.$store.state.vender.cotizacion_por_articulo_disponible && item.price_vender_personalizado
                && !(item.precio_fijo_de_oferta_por_cantidad !== null && typeof item.precio_fijo_de_oferta_por_cantidad !== 'undefined' && Number(item.precio_fijo_de_oferta_por_cantidad) === Number(item.price_vender_personalizado))) {
                if (item._precio_manual_cotizacion !== item.price_vender_personalizado) {
                    item.moneda_base_precio = Number(this.$store.state.vender.moneda_id) === 2 ? 2 : 1
                    Object.defineProperty(item, '_precio_manual_cotizacion', { configurable: true, writable: true, value: item.price_vender_personalizado })
                }
                return convertir_importe(price, item.moneda_base_precio, this.$store.state.vender.moneda_id, item.cotizacion_aplicada)
            }


            // Los items con price_type_monedas traen su propia moneda: no se tocan. Igual que hoy. Con
            // una sola lista, la «Precio final», esas filas son informativas y el precio del artículo
            // se convierte con la cotización de la venta (utils/lista_precio_final.js).
            if (trae_precios_propios_por_moneda(item, this.solo_lista_precio_final)) {
                if (item.cotizacion_origen && !item.pivot) item.moneda_base_precio = Number(this.$store.state.vender.moneda_id) === 2 ? 2 : 1
                return price
            }

            /*
                Si el precio salio del pivot ya esta en la moneda de la venta que se cargo, y esa
                venta es la que definio vender.moneda_id. Convertirlo seria cotizar dos veces.
            */
            if (price_desde_pivot) {
                return price
            }

            return this.convertir_precio_a_moneda_de_la_venta(item, price)
        },
        /**
         * Lleva un precio de CATALOGO a la moneda de la venta en curso.
         *
         * Ojo con la direccion: el precio de catalogo esta en la moneda del ARTICULO, que no es
         * necesariamente pesos. Para un articulo con cost_in_dollars y
         * owner.cotizar_precios_en_dolares apagado, el final_price esta EN DOLARES -por eso
         * existe cotizar_a_peso()-. O sea que esto no es 'pasar de pesos a la moneda de la
         * venta': es pasar de la moneda del articulo a la moneda de la venta.
         *
         * Es el cuerpo que antes vivia adentro del if de check_moneda; no cambia ninguna regla.
         *
         * @param {Object} item
         * @param {Number} price
         * @returns {Number}
         */
        convertir_precio_a_moneda_de_la_venta(item, price) {
            if (item.is_article && this.$store.state.vender.cotizacion_por_articulo_disponible && item.cotizacion_origen) {
                if (!item.pivot) item.moneda_base_precio = Number(item.cost_in_dollars) === 1 && !Number(this.owner.cotizar_precios_en_dolares) ? 2 : 1
                return convertir_importe(price, item.moneda_base_precio, this.$store.state.vender.moneda_id, item.cotizacion_aplicada)
            }


            if (this.$store.state.vender.moneda_id == 2) {
                // La venta es en dolares

                /*
                    Sin cotizacion no se puede pasar a dolares: cotizar_a_dolar DIVIDE por
                    valor_dolar, y un 0 deja el precio en Infinity.

                    El guard va ADENTRO de esta rama y no al principio de la funcion, y es
                    deliberado: la rama de pesos MULTIPLICA, asi que con valor_dolar en 0
                    muestra $0 -roto, pero a la vista-. Si se cortara antes, ese mismo item se
                    mostraria con su precio en dolares como si fueran pesos: roto y creible,
                    que es peor. Un $0 se ve y se corrige; un precio plausible que esta mal se
                    cobra. Preservar el comportamiento visible del camino de pesos es la
                    decision, no un olvido.

                    Y el 0 llega por un camino normal: en total-previus-sales/Moneda.vue, si el
                    operador vacia el input, Number('') es 0 y eso se commitea al store.
                */
                if (!Number(this.$store.state.vender.valor_dolar)) {
                    return price
                }

                if (!item.cost_in_dollars) {
                    price = this.cotizar_a_dolar(price)
                } else {
                    if (this.owner.cotizar_precios_en_dolares) {
                        price = this.cotizar_a_dolar(price)
                    }
                }

            } else if (this.$store.state.vender.moneda_id == 1) {

                // La venta es en pesos

                if (
                    item.cost_in_dollars
                    && !this.owner.cotizar_precios_en_dolares
                ) {
                    price = this.cotizar_a_peso(price)
                }

            }

            // moneda_id null (presupuesto sin moneda): no matchea ninguna rama y el precio
            // vuelve tal cual. Comportamiento de hoy, se conserva.
            return price
        },
        cotizar_a_peso(price) {
            // console.log('cotizar_a_peso: ')
            // console.log(price)
            return price = Number(price) * Number(this.$store.state.vender.valor_dolar) 
        },
        cotizar_a_dolar(price) {
            // console.log('cotizar_a_dolar:')
            // console.log(price)
            return price = Number(price) / Number(this.$store.state.vender.valor_dolar) 
        },
        /**
         * Redondeo de DISPLAY: replica exactamente lo que hace ArticleHelper::redondear() en el
         * backend, que es la unica fuente de verdad del precio guardado.
         *
         * 🔴 HOY NO LA LLAMA NADIE, Y ESO ES DELIBERADO. No es codigo olvidado: las tres llamadas
         * que tenia se sacaron el 11/8/2026 por decision de Lucas, con la regla "la SPA no
         * redondea: muestra el numero que el backend calculo y que la venta va a cobrar". Se
         * conserva la funcion —no la llamada— porque es el espejo en JS de la cadena del backend y
         * la referencia correcta el dia que haga falta.
         *
         * Las tres llamadas estaban mal por el mismo motivo: le pasaban un precio que el backend
         * NO redondea. Dos le pasaban un precio con el descuento por forma de pago ya aplicado
         * (el buscador de Vender y la consultora de precios), y la tercera le pasaba el PRECIO
         * MANUAL, `article.price` (la columna del Listado) -- que no es el precio final ni el
         * costo, sino el override que el backend usa como BASE para calcular el final. El backend
         * aplica redondear() una sola vez, sobre el precio final de catalogo. El sintoma medido:
         * un cliente con "de a 50" y 12% de descuento veia $900 donde el sistema cobraba $880.
         *
         * ⚠️ Si alguna vez volves a llamarla, la unica invocacion legitima es sobre un precio de
         * CATALOGO que el backend ya redondeo, para que el redondeo sea idempotente. Nunca sobre un
         * precio con un descuento aplicado, nunca sobre un costo.
         *
         * Tarea 4 — antes esta funcion conocia una sola de las cinco opciones
         * (redondear_centenas_en_vender) y ademas la implementaba distinto del backend: usaba
         * Math.ceil y no tenia el guard de > 100. O sea que un articulo de $80 con esa opcion
         * activa se MOSTRABA en $100 aunque el precio real fuera $80: el display inventaba plata
         * que no estaba en la base.
         *
         * La invariante que hay que sostener: este redondeo tiene que ser idempotente sobre un
         * precio que el backend ya redondeo, y no puede redondear un precio que el backend no
         * habria redondeado. Se cumple replicando la cadena tal cual, incluidas dos cosas que
         * parecen detalles y no lo son: los cinco flags se ENCADENAN (no hay early return, cada uno
         * pisa el precio del anterior) y el de a 50 va DESPUES del de a 10.
         *
         * @param {number} price - Precio a redondear para mostrar.
         * @returns {number}
         */
        redondear(price) {
            let num = Number(price)

            if (this.owner.redondear_miles_en_vender) {
                num = Math.round(num / 1000) * 1000
            }

            if (this.owner.redondear_centenas_en_vender) {
                // El guard de > 100 es del backend y hay que respetarlo: sin el, un precio de $80
                // se mostraria en $100.
                if (num > 100) {
                    num = this.redondear_centenas(num)
                }
            }

            if (this.owner.redondear_precios_en_decenas) {
                num = Math.round(num / 10) * 10
            }

            if (this.owner.redondear_de_a_50) {
                // Esta es la unica que va siempre hacia arriba, igual que el ceil del backend.
                num = Math.ceil(num / 50) * 50
            }

            if (this.owner.redondear_precios_en_centavos) {
                num = Math.round(num)
            }

            return num
        },
        /**
         * Redondeo a la centena mas cercana. Math.round y no Math.ceil: el backend usa
         * round($price, -2). Para precios positivos, Math.round de JS y round de PHP coinciden
         * (los dos mandan el .5 hacia arriba).
         *
         * Con la opcion `redondear_centenas_para_arriba` del usuario va siempre a la centena de
         * arriba (Math.ceil), igual que el `ceil($price / 100) * 100` del backend.
         *
         * @param {number} num
         * @returns {number}
         */
        redondear_centenas(num) {
            // Opcion "Redondear centenas hacia arriba" (redondear_centenas_para_arriba): el backend
            // pasa de round a ceil, igual que ArticleHelper::redondear(). Apagada es lo de siempre.
            if (this.owner.redondear_centenas_para_arriba) {
                return Math.ceil(num / 100) * 100;
            }
            return Math.round(num / 100) * 100;
        },
        /**
         * Muestra la tilde "Redondear centenas hacia arriba" del formulario de configuracion SOLO
         * cuando el modo de redondeo elegido es el de centenas: es el sentido de ese modo, no un
         * modo aparte, y sin centenas prendido el backend la ignora. Dejarla a la vista con otro
         * modo invita a tocarla creyendo que hace algo.
         *
         * Lee `modo_redondeo` del modelo en edicion (no de `owner`), asi que aparece o desaparece
         * apenas el usuario cambia el select, antes de guardar.
         *
         * @param {Object} prop propiedad del modelo que declara este v_if_function.
         * @param {Object} model el usuario (users) que se esta editando.
         * @returns {Boolean}
         */
        mostrar_centenas_para_arriba_si_redondea_por_centenas_v_if_function(prop, model) {
            return !!(model && model.modo_redondeo == 'centenas')
        },
        aplicar_tipos_de_precio(item, price) {

            console.log('aplicar_tipos_de_precio a: ')
            console.log(item)
            if (item.is_article) {

                /*
                    Una sola lista, la «Precio final»: esa lista ES el precio del artículo, así que el
                    precio que llega se queda como está y check_moneda lo convierte con la cotización de
                    la venta, como en un negocio sin listas (corrección C5, utils/lista_precio_final.js).
                */
                if (this.solo_lista_precio_final) {
                    return price
                }

                let price_vender_id = null

                // if (this.hasExtencion('cambiar_price_type_en_vender')) {

                    if (this.price_type_vender) {
                        console.log('usando price_type_vender id: '+this.price_type_vender.id)
                        price_vender_id = this.price_type_vender.id 
                    }

                // }

                // if (this.hasExtencion('cambiar_price_type_en_vender_item_por_item')) {

                    if (item.price_type_personalizado_id) {

                        price_vender_id = item.price_type_personalizado_id
                    }
                // }

                if (price_vender_id) {

                    /*
                        Con la configuración prendida pero el renglón SIN ninguna fila por moneda (cuenta que
                        recién la activó y todavía no se sembró), se usa el precio de la pivot como en un
                        negocio sin dólares; check_moneda convierte con la cotización de la venta.
                    */
                    let tiene_filas_por_moneda = Array.isArray(item.price_type_monedas) && item.price_type_monedas.length > 0

                    if (this.hasExtencion('ventas_en_dolares') && tiene_filas_por_moneda) {

                        let moneda_id = this.$store.state.vender.moneda_id

                        let article_price_type_moneda = item.price_type_monedas.find(ptm => {
                            return ptm.price_type_id == price_vender_id && ptm.moneda_id == moneda_id
                        })

                        if (typeof article_price_type_moneda != 'undefined') {
                            // console.log('usando price_type_moneda moneda_id: '+article_price_type_moneda.moneda_id+', price_type_id: '+article_price_type_moneda.price_type_id)
                            // console.log(article_price_type_moneda.final_price)
                            price = article_price_type_moneda.final_price
                        } else {
                            // console.log(`No se encontró price_type_moneda para artículo ${item.name}, PT: ${price_vender_id}, Moneda: ${moneda_id}`)
                        }

                    } else {

                        let article_price_type = item.price_types.find(price_type => {
                            return price_type.id == price_vender_id 
                        })

                        if (typeof article_price_type != 'undefined') {

                            price = article_price_type.pivot.final_price
                        } else {
                            // console.log('No se encontro price type para '+item.name)
                        }
                    }
                        
                }
            } else if (item.is_combo && Array.isArray(item.price_types)) {

                /*
                    COMBOS (mision combos-calculados): un combo calculado de una cuenta con listas
                    trae en `price_types` un precio por cada una, con el descuento ya aplicado. Se
                    reprecia igual que un articulo: con la lista de la venta, y la del renglon si
                    el vendedor la cambio linea por linea.

                    Es lo que hace que cambiar la lista de la venta en Vender mueva tambien los
                    renglones de combo (setTotal() -> setItemsPrices() -> getPriceVender() -> aca).

                    🔴 Un combo NO tiene `price_type_monedas` (eso es del articulo, para ventas en
                    dolares): por eso esta rama va aparte y no dentro del bloque de arriba, que
                    lo lee sin guardar y revienta con TypeError.

                    Sin lista en la venta NO se toca el precio: queda el que el renglon ya traia
                    (`final_price`), que es lo que hacia siempre. Con lista pero sin fila para ella
                    (combo manual, lista creada despues del ultimo calculo) el helper cae a
                    `combo.price`, el precio de la lista por defecto: hay que volver a el y no dejar
                    el `final_price`, que pudo haberse fijado con la fila de OTRA lista al agregar el
                    combo y quedaria pegado en el precio viejo al cambiar la lista de la venta.

                    Un renglon que viene de una venta ya guardada (editar) no pasa por aca: toma el
                    precio del pivot, y ademas no trae `price_types`.
                */
                let price_vender_id = null

                if (this.price_type_vender) {
                    price_vender_id = this.price_type_vender.id
                }

                if (item.price_type_personalizado_id) {
                    price_vender_id = item.price_type_personalizado_id
                }

                if (price_vender_id) {

                    let precio_de_la_lista = precio_de_combo_para_lista(item, price_vender_id)

                    if (precio_de_la_lista !== null) {
                        price = precio_de_la_lista
                    }
                }
            }

            return price
        },
        /**
         * Factor por el que los recargos de venta elegidos multiplican el precio de ESTE renglon
         * cuando la opcion "Aplicar los recargos de esta venta directamente a los precios" esta
         * prendida, o null si no le corresponde ninguno (opcion apagada, sin recargos, o renglon
         * no elegible: un servicio sin "recargos en servicios").
         *
         * Lo usan getPriceVender() para meter el recargo en el precio y
         * mixins/vender/set_items_prices.js para los `varios_precios`, que no pasan por
         * getPriceVender(). Los porcentajes salen de surcahges_models_vender, que al editar un
         * comprobante tiene el porcentaje HISTORICO del pivot
         * (previus_sale/index.js::set_surchages_store_with_pivot_percetage).
         *
         * @param {Object} item
         * @returns {Number|null}
         */
        factor_recargos_de_venta(item) {

            if (
                !(this.$store.state.vender.aplicar_recargos_directo_a_items || this.ajustes_directos_por_precio_personalizado)
                || !this.surcahges_models_vender.length
            ) {
                return null
            }

            if (!renglon_lleva_recargos_de_venta(item, this.$store.state.vender.surchages_in_services)) {
                return null
            }

            /*
                surcahges_models_vender hace un find() sobre el store de recargos, y un id que no
                esta en el store devuelve undefined. Se descarta ACA para no tirar un TypeError en
                medio del calculo del precio.
            */
            return factor_de_recargos(
                this.surcahges_models_vender
                    .filter(surchage => surchage)
                    .map(surchage => surchage.percentage)
            )
        },
        /**
         * Factor por el que los descuentos de venta elegidos multiplican el precio de ESTE renglon
         * cuando la opcion "Aplicar los descuentos de esta venta directamente a los precios" esta
         * EFECTIVA, o null si no le corresponde ninguno: opcion apagada, sin descuentos usables,
         * descuento del 100% (factor no positivo), o renglon no elegible (un servicio sin "Aplicar
         * descuentos en los servicios"). Un comprobante legado (de recargos o de descuentos) NO lo
         * apaga: lo que hacen los legados es que los renglones GUARDADOS no se vuelvan a descontar
         * (rama del pivot de getPriceVender y filas guardadas de varios precios), mientras los
         * renglones nuevos si llevan el descuento adentro.
         *
         * Es el gemelo de factor_recargos_de_venta(). Lo usan getPriceVender() para meter el
         * descuento en el precio y mixins/vender/set_items_prices.js para los `varios_precios`, que no
         * pasan por getPriceVender(). Los porcentajes salen del store de descuentos, que al editar un
         * comprobante tiene el porcentaje HISTORICO del pivot
         * (previus_sale/index.js::set_discounts_store_with_pivot_percetage).
         *
         * @param {Object} item
         * @returns {Number|null}
         */
        factor_descuentos_de_venta(item) {

            // El cálculo por renglón y el total comparten la misma decisión.
            let factor = factor_de_descuentos_de_venta(
                this.$store.state.vender,
                this.$store.state.discount.models,
                this.ajustes_directos_por_precio_personalizado
            )

            if (factor === null) {
                return null
            }

            if (!renglon_lleva_descuentos_de_venta(item, this.$store.state.vender.discounts_in_services)) {
                return null
            }

            return factor
        },
        /**
         * El recargo o descuento propio de la sucursal elegida en VENDER, ya interpretado
         * (utils/ajuste_de_sucursal.js), o null si no hay sucursal elegida, no tiene ajuste o lo que
         * trae no es valido. Con null nadie ajusta nada y el precio queda exactamente como siempre.
         *
         * Lee la sucursal de $store.state.address.models -la que trae TODAS las columnas- cruzando
         * con vender.address_id. Es un metodo del mixin global, y no un computed de un componente,
         * para que getPriceVender() y los componentes de VENDER que muestran el ajuste
         * (Address.vue, VenderStage1SummaryBar.vue) lean lo mismo y no puedan decir una cosa distinta
         * a la que se cobra. Desde un render o un computed el store queda como dependencia reactiva:
         * si cambia la sucursal, o se edita su ajuste, quien lo llame se recalcula solo.
         *
         * @returns {{tipo: String, porcentaje: Number, factor: Number, texto: String, texto_corto: String, marca: String}|null}
         */
        ajuste_de_sucursal_vigente() {

            let address_id = this.$store.state.vender.address_id

            if (!address_id) {
                return null
            }

            let store_address = this.$store.state.address

            if (!store_address || !Array.isArray(store_address.models)) {
                return null
            }

            return ajuste_de_sucursal(
                store_address.models.find(address => address && address.id == address_id)
            )
        },
        /**
         * Opciones del select "Ajuste de precios" del formulario de sucursal
         * (address.ajuste_precio_tipo, src/models/address.js), via dynamic_options_function.
         *
         * No se usan `options` fijas en el modelo porque getOptions() les antepone una opcion
         * `0 "Seleccione ..."` que aca sobra. "Sin ajuste" va con value null (mismo patron que
         * "Sin especificar" de la facturacion por defecto): el ABM manda null y la API quita el
         * ajuste, las dos columnas a la vez.
         *
         * getOptions() la llama con (prop, model, model_name), la firma comun de las
         * dynamic_options_function: aca no se usa ninguno, las opciones son fijas.
         *
         * @returns {Array<{value: String|null, text: String}>}
         */
        get_address_ajuste_precio_options() {
            return [
                { value: null, text: 'Sin ajuste' },
                { value: AJUSTE_RECARGO, text: 'Recargo' },
                { value: AJUSTE_DESCUENTO, text: 'Descuento' },
            ]
        },
        /**
         * value_function del select "Ajuste de precios" en una sucursal NUEVA. Sin esto, el motor le
         * pone 0 a todo select sin `value` (common-vue/mixins/display.js::getSelectAndCheckboxProps)
         * y la API recibiria un tipo 0 que no existe y respondería 422 al crear la sucursal. null =
         * sin ajuste. Calcado de combo_descuento_tipo_inicial (mixins/model_functions.js).
         *
         * @returns {null}
         */
        address_ajuste_precio_tipo_inicial() {
            return null
        },
        aplicar_descuento_metodo_de_pago(item, price) {
            if (this.current_acount_payment_method_discounts.length 
                && this.current_acount_payment_method_id) {

                // console.log('aplicar_descuento_metodo_de_pago')
                price = this.aplicar_monto_descuento(price, this.current_acount_payment_method_id)
            }
            return price
        },
        /**
         * Cobra las cuotas del precio manual usando el cálculo unitario. El mixin del total
         * tiene un método distinto con el mismo nombre que el cálculo histórico de cuotas.
         *
         * @param {Number|String} price Precio antes de las cuotas.
         * @returns {Number|String}
         */
        ajustar_cuotas_en_precio_personalizado(price) {
            // Sin tarjeta de crédito no corresponde ajustar este precio.
            const payment_method_id = this.current_acount_payment_method_id
            if (!payment_method_id || !this.es_credito(payment_method_id)) {
                return price
            }
            return precio_unitario_con_cuotas(price, this.cuota_descuento, this.cuota_recargo)
        },
        check_cuotas(item, price) {
            if (this.current_acount_payment_method_id) {

                price = this.aplicar_cuotas(price, this.current_acount_payment_method_id)
                console.log('price quedo en '+price)
            }

            return price

        },
        getPriceTypePercetage(price_type, item) {
            let sub_category_from_price_type = price_type.sub_categories.find(_sub_category => {
                return _sub_category.id == item.sub_category_id 
            })
            if (typeof sub_category_from_price_type != 'undefined') {
                // console.log('Se va a sumar el '+sub_category_from_price_type.pivot.percentage+'% de '+sub_category_from_price_type.name+' '+price_type.name)
                // console.log(Number(sub_category_from_price_type.pivot.percentage))
                return Number(sub_category_from_price_type.pivot.percentage)
            }
            // console.log('No hay porcentaje para '+price_type.name+' y la sub_category del articulo, sumando el '+price_type.percentage)
            return Number(price_type.percentage)
        },
        checkService(item) {
            if (item.is_service) {
                return this.user_configuration.apply_price_type_in_services
            }
            return true
        },
        hasRole(role) {
            let has_role = false
            this.user.roles.forEach(rol => {
                if (rol.name == role) {
                    has_role = true
                }
            })
            return has_role
        },
        articleCost(article, from_pivot = false) {
            if (this.can('articles.cost') && article.cost) {
                let cost
                if (from_pivot) {
                    cost = article.pivot.cost
                } else {
                    cost = article.cost
                }
                if (this.user.with_dolar) {
                    return this.price(cost)+' / '+this.price(cost * this.dolar_blue)
                }
                return this.price(cost)
            }
            return '-'
        },
        /**
         * 🔴 ESTA FUNCION NO ESTA EN EL CAMINO DE VENDER. NO LA "ARREGLES" JUNTO CON check_moneda.
         *
         * Su unico consumidor en toda la SPA es src/mixins/online.js. Su rama de pivot hace
         * `price * article.pivot.with_dolar`, tratando with_dolar como COTIZACION y no como
         * booleano —coherente con que la columna es decimal—. Ademas SaleHelper::attachArticle()
         * nunca escribe pivot.with_dolar, asi que para toda venta creada desde Vender ese campo
         * es null y la multiplicacion nunca corre. Meterle una division para "corregir la moneda"
         * romperia online.js sin arreglar nada de Vender.
         */
        articlePrice(article, from_pivot = false, formated = true, in_dolars = false) {
            let price
            if (from_pivot) {
                price = article.pivot.price
            } else {
                price = article.price
            }
            if (!from_pivot && !in_dolars && article.with_dolar) {
                price = price * this.dolar_blue
            }
            if (from_pivot && !in_dolars && article.pivot.with_dolar) {
                price = price * article.pivot.with_dolar
            }
            if (formated) {
                return this.price(price)
            }
            return price
        },
        getBarCode(bar_code) {
            return codigo_escaneado(bar_code)
        },
        amount(amount) {
            let punto_index = amount.indexOf('.')
            if (amount.substr(punto_index) == '.00') {
                return amount.substr(0, punto_index)
            }
            return amount
        },
        stock(article, formated = true) {
            if (article.variants && article.variants.length) {
                let stock = 0
                article.variants.forEach(variant => {
                    stock += variant.stock
                })
                return stock
            }
            if (article.stock) {
                return article.stock
            }
            if (formated) {
                return '-'
            } else {
                return null
            }
        },
        brand(article) {
            if (article.brand) {
                return article.brand.name
            }
            return '-'
        },
    }
}