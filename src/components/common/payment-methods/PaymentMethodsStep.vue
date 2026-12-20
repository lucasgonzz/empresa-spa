<template>
    <div>
        <div class="metodos-de-pago__lista">
            <div
                v-for="(payment_method, index) in payment_methods"
                :key="payment_method.__row_id || index"
                class="metodo-pago-card"
            >

                <div class="metodo-pago-card__header">
                    <span class="metodo-pago-card__badge">{{ index + 1 }}</span>
                    <h6 class="metodo-pago-card__titulo">Método de pago</h6>

                    <b-button
                        v-if="show_add_remove && index > 0"
                        class="metodo-pago-card__quitar"
                        :data-testid="'pago-quitar-'+index"
                        title="Quitar este método de pago"
                        @click="$emit('remove', index)"
                    >
                        <i class="icon-trash"></i>
                        Quitar
                    </b-button>
                </div>

                <div class="metodo-pago-card__grid">

                    <!-- METODO DE PAGO -->
                    <b-form-group
                    label="Metodo de pago">

                        <!--
                            Los tres controles de una fila de pago (metodo, monto, caja) llevan el
                            indice en el data-testid porque este bloque se repite: un pago puede
                            repartirse entre varios metodos ("Agregar metodo de pago"). El primero es
                            siempre el 0.
                        -->
                        <b-form-select
                            :data-testid="'pago-metodo-'+index"
                            :value="payment_method.current_acount_payment_method_id"
                            :options="payment_method_select_options"
                            @change="set_payment_method_id(payment_method, index, $event)"
                        ></b-form-select>

                    </b-form-group>


                    <!-- MONEDA (para todo negocio desde la misión prueba-listas-siempre, 3/11/2026) -->
                    <b-form-group
                    label="Moneda">
                        <b-form-select
                            :data-testid="'pago-moneda-'+index"
                            :value="payment_method.moneda_id"
                            :options="moneda_options"
                            @change="set_moneda_id(payment_method, index, $event)"
                        ></b-form-select>
                    </b-form-group>


                    <!--
                        COTIZACION. Ocupa las dos columnas para que el par monto/caja de abajo
                        quede junto en su propia fila: si midiera una columna, el monto subiria a
                        su lado y la caja quedaria sola.
                    -->
                    <b-form-group
                        v-if="payment_method.moneda_id && payment_method.moneda_id !== base_moneda"
                        class="metodo-pago-card__campo--ancho"
                        label="Cotización"
                    >
                        <b-form-input
                            :value="payment_method.cotizacion"
                            placeholder="Cotización"
                            inputmode="decimal"
                            @input="set_cotizacion(payment_method, index, $event)"
                        ></b-form-input>
                        <p class="metodo-pago-card__nota text-muted">
                            Cotizado: <strong>{{ price(payment_method.amount_cotizado) }}</strong>
                        </p>
                    </b-form-group>


                    <!--
                        MONTO y CAJA van a ancho completo, no en dos columnas.

                        El modal mide 500px (el ancho por defecto del sistema), asi que una columna
                        queda en ~212px. El texto de una opcion de caja lo arma get_caja_options()
                        concatenando nombre + (empleado) + (USD) + (sucursal): es el string mas largo
                        del sistema, y truncado deja al usuario sin saber a que caja le esta mandando
                        la plata. El monto comparte fila con el boton "Completar".

                        Asi la tarjeta se lee en el mismo orden en que se llena: con que se paga, en
                        que moneda, cuanto, y a que caja entra.
                    -->
                    <b-form-group
                    class="metodo-pago-card__campo--ancho"
                    label="Monto">

                        <!--
                            Con un cheque recibido elegido para endosar (cheque_id > 0) el monto
                            es el del cheque y no se toca: se endosa entero, no hay endoso parcial
                            (misión cheques-endoso-y-bancos, 21/9/2026). Lo mismo para "Completar".
                        -->
                        <div class="metodo-pago-card__monto">
                            <b-form-input
                                class="payment-method-amount"
                                :data-testid="'pago-monto-'+index"
                                :value="payment_method.amount"
                                placeholder="Monto"
                                inputmode="decimal"
                                :disabled="!!payment_method.cheque_id"
                                @paste.prevent
                                @input="set_amount(payment_method, index, $event)"
                            ></b-form-input>

                            <b-button
                            size="sm"
                            :data-testid="'pago-completar-'+index"
                            v-if="total_a_repartir"
                            :disabled="!!payment_method.cheque_id"
                            @click="completar(index)"
                            variant="outline-primary">
                                Completar
                            </b-button>
                        </div>

                        <p
                        class="metodo-pago-card__nota text-success"
                        v-if="payment_method.discount_amount">
                            Descuento: {{ price(payment_method.discount_amount) }}
                        </p>
                        <p
                        class="metodo-pago-card__nota text-danger"
                        v-if="payment_method.surchage_amount">
                            Recargo: {{ price(payment_method.surchage_amount) }}
                        </p>
                    </b-form-group>


                    <!-- CAJA -->
                    <b-form-group
                        v-if="show_caja_select(payment_method)"
                        class="metodo-pago-card__campo--ancho"
                        label="Caja"
                    >
                        <b-form-select
                            :data-testid="'pago-caja-'+index"
                            :value="payment_method.caja_id"
                            :options="get_caja_options(payment_method.current_acount_payment_method_id, address_id, resolve_payment_method_moneda_id(payment_method), regla_de_cajas)"
                            @change="update_caja_id(index, $event, payment_method)"
                        ></b-form-select>

                        <small
                            v-if="cash_box_moneda_error(payment_method)"
                            class="text-danger"
                        >
                            La caja seleccionada no es compatible con la moneda elegida.
                        </small>
                    </b-form-group>


                    <div class="metodo-pago-card__campo--ancho">
                        <cuotas
                        @field_change="on_check_field_change(index, $event)"
                        :payment_method="payment_method"></cuotas>

                        <!--
                            El índice va para los data-testid de sus controles. Los cheques
                            disponibles para endosar bajan ya sin los que eligieron las OTRAS
                            filas: el mismo cheque no puede endosarse dos veces en un pago.
                        -->
                        <check-info
                        @field_change="on_check_field_change(index, $event)"
                        @fields_change="on_check_fields_change(index, $event)"
                        :index="index"
                        :permitir_endoso="permitir_endoso"
                        :cheques_disponibles="cheques_disponibles_para_fila(index)"
                        :payment_method="payment_method"></check-info>

                        <!--
                            Los datos del certificado de una retencion sufrida. Detras de una prop
                            que por defecto esta APAGADA a proposito: hoy el unico circuito que
                            guarda el certificado es el cobro de cuenta corriente
                            (CurrentAcountController::pago). Dibujarlos siempre los mostraria
                            tambien en Vender, donde nadie los lee, y campos que no van a ningun
                            lado son peor que campos que faltan.
                        -->
                        <retencion-info
                        v-if="show_datos_retencion"
                        @field_change="on_check_field_change(index, $event)"
                        :payment_method="payment_method"></retencion-info>

                        <slot name="details" :payment_method="payment_method"></slot>
                    </div>

                </div>
            </div>
        </div>

        <b-button
            v-if="show_add_remove"
            class="metodos-de-pago__agregar"
            data-testid="btn-agregar-metodo-pago"
            @click="$emit('add')"
        >
            <i class="icon-plus"></i>
            Agregar método de pago
        </b-button>
    </div>
</template>

<script>
import caja_por_defecto from '@/mixins/caja_por_defecto'
import { sirve_en_sucursal } from '@/utils/sucursales_de_caja'
import { ve_en_tesoreria } from '@/utils/visibilidad_de_caja'
/*
    🔴 CheckInfo y Cuotas van estaticos: se dibujan en cada fila, y las filas aparecen recien cuando
    se abre el reparto. Asincronos, sus chunks se pedian en ese momento y una venta de Vender sin
    internet abria el reparto con las filas a medias (sin cuotas ni datos del cheque). Medido el
    4/10/2026 con la red cortada. RetencionInfo queda asincrono: solo lo prende el cobro de cuenta
    corriente (show_datos_retencion), que sin red no se puede guardar igual.
*/
import CheckInfo from '@/components/common/payment-methods/CheckInfo'
import Cuotas from '@/components/common/payment-methods/Cuotas'
export default {
    mixins: [caja_por_defecto],
    name: 'PaymentMethodsStep',
    components: {

        CheckInfo,
        Cuotas,
        RetencionInfo: () => import('@/components/common/payment-methods/RetencionInfo'),
    },
    props: {
        payment_methods: {
            type: Array,
            required: true,
        },
        payment_method_options: {
            type: Array,
            required: true,
        },
        show_add_remove: {
            type: Boolean,
            default: true,
        },
        total_a_repartir: Number,
        total_repartido: Number,
        sobrante_a_repartir: Number,

        // NUEVO
        base_moneda: {
            type: Number,
            required: true,
        },
        show_cash_box: {
            type: Boolean,
            default: true,
        },
        validate_cash_box_moneda: {
            type: Function,
            default: null,
        },
        address_id: Number,
        /**
         * Regla de visibilidad de las cajas del selector: `'vender'` (por defecto) o `'tesoreria'` (gastos y
         * Agenda). Con `'tesoreria'` tampoco se propone como caja por defecto una que el usuario no ve.
         */
        regla_de_cajas: {
            type: String,
            default: 'vender',
        },
        /**
         * Ofrece "Retencion" en el desplegable. La usa el resto del componente; el filtro de la
         * lista vive en `payment-methods/Index.vue`.
         */
        show_retencion: {
            type: Boolean,
            default: false,
        },
        /**
         * Dibuja los datos del certificado cuando el metodo elegido es una retencion.
         *
         * 🔴 Separada de `show_retencion` a proposito: en un pago a PROVEEDOR el metodo se ofrece
         * pero el certificado no se pide, porque esa retencion es PRACTICADA y no sufrida (el
         * agente sos vos). Ver el comentario largo en `payment-methods/Index.vue`.
         */
        show_datos_retencion: {
            type: Boolean,
            default: false,
        },
        /**
         * Ofrece, en la fila de un cheque, endosar uno RECIBIDO que ya está en cartera en vez de
         * cargar uno nuevo (misión cheques-endoso-y-bancos, 21/9/2026). La prenden solo el pago
         * a proveedor y el gasto; Vender, la agenda y las comisiones no la pasan.
         *
         * Con la prop en true, al abrirse el modal se pide UNA vez la lista de disponibles
         * (GET cheque/disponibles-para-endosar) y baja por prop a cada CheckInfo.
         */
        permitir_endoso: {
            type: Boolean,
            default: false,
        },
    },
    data() {
        return {
            /** Cheques recibidos disponibles para endosar, pedidos una vez por apertura del modal. */
            cheques_disponibles: [],
        }
    },
    computed: {
        payment_method_select_options() {
            let options = [{
                value: 0,
                text: 'Seleccione el método de pago',
            }]
            this.payment_method_options.forEach(item => {
                options.push({
                    value: item.id,
                    text: item.name,
                })
            })
            return options
        },
        moneda_options() {
            return this.get_options_simple('moneda')
        },
        cajas() {
            return this.$store.state.caja.models
        },
    },
    watch: {
        /**
         * La sucursal se puede cambiar desde el propio modal (select de MultiPaymentMethods), asi
         * que las cajas ofrecidas cambian con el modal ya abierto y con filas cargadas. Una caja
         * elegida para la sucursal anterior puede dejar de estar en la lista, y el select se
         * quedaria en blanco con el `caja_id` viejo todavia en el modelo: el pago se mandaria
         * contra una caja que el usuario ya no ve.
         *
         * @returns {void}
         */
        address_id() {
            this.revalidar_cajas_por_sucursal()
        },
    },
    mounted() {
        this.$root.$on('bv::modal::shown', this.on_modal_shown)
    },
    beforeDestroy() {
        this.$root.$off('bv::modal::shown', this.on_modal_shown)
    },
    methods: {

        /**
         * Propone la caja por defecto de la primera fila cuando se abre el modal que contiene a
         * este paso.
         *
         * 🔴 El listener va al bus global ($root) porque los dos modales que escucha los declaran
         * OTROS componentes, asi que hay que desengancharlo a mano en beforeDestroy. $root vive toda
         * la sesion: sin ese $off, y con un padre que remonta este componente con un :key nuevo en
         * cada apertura del modal de pago (una vez por venta), quedaba un handler vivo por cada
         * instancia muerta y la apertura N repetia el mismo trabajo N veces.
         *
         * Se pasa el metodo por referencia (this.on_modal_shown): Vue 2 bindea los metodos a la
         * instancia una sola vez, asi que $on y $off reciben exactamente la misma funcion. Con una
         * arrow inline no habria forma de desengancharla.
         *
         * @param {Object} bvEvent Evento de bootstrap-vue.
         * @param {string} modalId Id del modal que se acaba de mostrar.
         * @returns {void}
         */
        on_modal_shown(bvEvent, modalId) {
            if (
                modalId != 'payment-method-modal'
                && modalId != 'current-acounts-pago'
            ) {
                return
            }

            let payment_method = this.payment_methods[0]
            let moneda_id = this.resolve_payment_method_moneda_id(payment_method)
            this.set_caja_por_defecto(0, payment_method.current_acount_payment_method_id, moneda_id)

            this.pedir_cheques_disponibles()
        },

        /**
         * GET cheque/disponibles-para-endosar: los recibidos en cartera (sin cobrar, sin
         * rechazar, sin endosar) y no vencidos, con sus relaciones. Se pide acá, una vez por
         * apertura del modal, y no en cada CheckInfo: con tres filas serían tres pedidos
         * iguales, y además cada fila necesita saber qué eligieron las otras.
         *
         * Si la API todavía no tiene la ruta (SPA nueva con API vieja) la lista queda vacía y
         * la opción "Endosar" se ve deshabilitada: el pago sigue funcionando como siempre.
         *
         * @returns {void}
         */
        pedir_cheques_disponibles() {
            if (!this.permitir_endoso) {
                return
            }

            let self = this

            this.$api.get('cheque/disponibles-para-endosar', {
                skip_global_error_event: true,
            })
            .then(res => {
                self.cheques_disponibles = res.data && Array.isArray(res.data.models) ? res.data.models : []
            })
            .catch(err => {
                console.log(err)
                self.cheques_disponibles = []
            })
        },

        /**
         * Los disponibles para UNA fila: todos menos los que ya eligieron las otras filas del
         * reparto. El elegido por esta misma fila se queda, o el select no podría mostrarlo.
         *
         * @param {Number} index Fila del reparto.
         * @returns {Array}
         */
        cheques_disponibles_para_fila(index) {
            if (!this.permitir_endoso || !this.cheques_disponibles.length) {
                return []
            }

            let elegidos_en_otras = []

            this.payment_methods.forEach((payment_method, i) => {
                if (i == index || !payment_method) {
                    return
                }
                let cheque_id = Number(payment_method.cheque_id) || 0
                if (cheque_id) {
                    elegidos_en_otras.push(cheque_id)
                }
            })

            if (!elegidos_en_otras.length) {
                return this.cheques_disponibles
            }

            return this.cheques_disponibles.filter(cheque => elegidos_en_otras.indexOf(Number(cheque.id)) === -1)
        },

        /**
         * Moneda efectiva del método de pago para filtrar cajas y validar compatibilidad.
         * Sin extensión ventas_en_dolares se usa la moneda base del comprobante (pesos por defecto).
         *
         * @param {Object} payment_method Fila de método de pago del formulario.
         * @returns {number}
         */
        resolve_payment_method_moneda_id(payment_method) {
            const moneda_id = Number(payment_method.moneda_id)
            if (!Number.isNaN(moneda_id) && moneda_id) {
                return moneda_id
            }

            return Number(this.base_moneda) || 0
        },

        /**
         * El select de caja se dibuja si hay cajas cargadas y el metodo no es el id 1 (cuenta
         * corriente, que no mueve caja). Estaba escrito dos veces --en el v-if de la caja y de
         * forma implicita en el ancho del monto--; acá es uno solo.
         *
         * @param {Object} payment_method Fila de método de pago del formulario.
         * @returns {boolean}
         */
        show_caja_select(payment_method) {
            if (!this.cajas.length) {
                return false
            }

            let method_id = Number(payment_method.current_acount_payment_method_id) || 0

            /*
             * Sin metodo elegido no se dibuja la caja. La fila que se agrega nace en blanco desde
             * el 4/9/2026, y ofrecerle un desplegable con TODAS las cajas antes de saber con que se
             * paga es al reves del orden en que se llena la fila. Ojo con "arreglar" esto mirando
             * get_caja_options: ese helper ignora por completo su primer argumento (el metodo), asi
             * que no filtra nada por si solo.
             */
            if (!method_id) {
                return false
            }

            /*
             * 🔴 Una RETENCION no entra a ninguna caja, nunca. La plata no la tiene el comercio: el
             * cliente la deposito a su nombre en ARCA. Lo que cancela la deuda es el monto de la
             * fila, no un ingreso de caja. Si el select se dibujara y alguien eligiera una caja,
             * CurrentAcountPagoHelper::attachPaymentMethods() crearia el movimiento y el arqueo del
             * dia cerraria con plata de mas que no esta en ningun lado.
             *
             * Es el mismo criterio con el que el back excluye al cheque en
             * deberia_haber_impactado_caja(), y vale en todos los circuitos, no solo en el cobro:
             * por eso NO cuelga de `show_retencion`.
             */
            if (this.es_retencion(payment_method)) {
                return false
            }

            /*
             * 🔴 Un cheque recibido que se ENDOSA (cheque_id > 0) tampoco toca ninguna caja: el
             * papel cambia de mano y del comercio no entra ni sale plata. Con el select a la
             * vista alguien podría elegir una caja y la API rechazaría la fila (422 con
             * cheque_id y caja_id). Misión cheques-endoso-y-bancos, chequeo independiente.
             */
            if (Number(payment_method.cheque_id) > 0) {
                return false
            }

            // El metodo 1 es cuenta corriente: no mueve caja.
            return method_id !== 1
        },

        /**
         * Si el metodo de pago elegido en esta fila es del tipo `retencion`. Se lee del catalogo
         * del store, igual que lo hacen CheckInfo y RetencionInfo.
         *
         * @param {Object} payment_method Fila de método de pago del formulario.
         * @returns {boolean}
         */
        es_retencion(payment_method) {
            let modelo = this.$store.state.current_acount_payment_method.models.find(p => p.id == payment_method.current_acount_payment_method_id)

            if (typeof modelo == 'undefined' || !modelo.type) {
                return false
            }

            return modelo.type.slug == 'retencion'
        },

        /**
         * Repasa las filas cargadas cuando cambia la sucursal del modal: si la caja elegida ya no
         * figura entre las opciones de la sucursal nueva, se resuelve la caja por defecto de esa
         * sucursal (y si no hay, queda en 0, que el select muestra como "Seleccione caja").
         *
         * La caja que el usuario eligio a mano y SIGUE siendo valida no se toca: una caja sin
         * sucursal asignada es valida en todas, y pisarla seria deshacerle la eleccion.
         *
         * @returns {void}
         */
        revalidar_cajas_por_sucursal() {
            if (!Array.isArray(this.payment_methods)) {
                return
            }

            this.payment_methods.forEach((payment_method, index) => {
                if (!payment_method) {
                    return
                }

                let method_id = Number(payment_method.current_acount_payment_method_id) || 0
                let moneda_id = this.resolve_payment_method_moneda_id(payment_method)
                let caja_id = Number(payment_method.caja_id) || 0

                if (caja_id) {
                    let opciones = this.get_caja_options(method_id, this.address_id, moneda_id, this.regla_de_cajas)
                    let sigue_valida = opciones.some(opcion => Number(opcion.value) === caja_id)

                    if (sigue_valida) {
                        return
                    }
                }

                this.set_caja_por_defecto(index, method_id, moneda_id)
            })
        },

        on_check_field_change(index, payload) {
            // payload = { key, value }
            this.$emit('update_payment_method_field', index, payload.key, payload.value)
        },

        /**
         * Varios campos de la fila de una sola vez: es lo que manda CheckInfo al elegir un
         * cheque a endosar (ocho claves) o al volver a "cheque nuevo". Sube tal cual a
         * MultiPaymentMethods, que aplica el patch entero con un solo `changed`.
         *
         * @param {Number} index Fila del reparto.
         * @param {Object} patch {clave: valor, ...}
         * @returns {void}
         */
        on_check_fields_change(index, patch) {
            this.$emit('update_payment_method_fields', index, patch)

            if (!patch) {
                return
            }

            /*
             * Si el patch trae monto (el del cheque a endosar), el cotizado se recalcula igual
             * que cuando el monto se tipea (set_amount): una fila en otra moneda que la del
             * comprobante se quedaría con el amount_cotizado viejo.
             */
            if (Object.prototype.hasOwnProperty.call(patch, 'amount')) {
                this.$nextTick(() => {
                    let pm = this.payment_methods[index]
                    if (!pm) {
                        return
                    }
                    this.check_moneda(pm, index, Number(pm.amount) || 0)
                })
            }

            /*
             * Vuelta a "Cheque nuevo" (patch con cheque_id en 0): el endoso había dejado la
             * fila sin caja, y un cheque nuevo sí puede tener la suya. Se vuelve a proponer la
             * caja por defecto, igual que al cambiar de método.
             */
            if (Object.prototype.hasOwnProperty.call(patch, 'cheque_id') && !Number(patch.cheque_id)) {
                this.$nextTick(() => {
                    let pm = this.payment_methods[index]
                    if (!pm) {
                        return
                    }
                    let method_id = Number(pm.current_acount_payment_method_id) || 0
                    this.set_caja_por_defecto(index, method_id, this.resolve_payment_method_moneda_id(pm))
                })
            }
        },

        set_payment_method_id(row, index, new_value) {
            let method_id = Number(new_value) || 0

            this.$emit('update_payment_method_id', index, method_id)

            /*
             * Si la fila tenía un cheque recibido elegido para endosar y el usuario cambia el
             * método, ese cheque se suelta: si no, la fila viajaría con cheque_id y el monto
             * seguiría clavado en el del cheque, con "Efectivo" elegido arriba.
             */
            if (row && Number(row.cheque_id) > 0) {
                this.$emit('update_payment_method_fields', index, {
                    cheque_id: 0,
                    numero: '',
                    banco: '',
                    cheque_banco_id: 0,
                    fecha_emision: '',
                    fecha_pago: '',
                    es_echeq: 0,
                    notes: '',
                    amount: '',
                })
            }

            this.$nextTick(() => {
                let pm = this.payment_methods[index]
                if (!pm) {
                    return
                }
                let moneda_id = this.resolve_payment_method_moneda_id(pm)
                this.set_caja_por_defecto(index, method_id, moneda_id)
            })
        },

        set_moneda_id(row, index, new_value) {
            let moneda_id = Number(new_value) || 0

            this.$emit('update_moneda_id', index, moneda_id)

            this.$nextTick(() => {
                let pm = this.payment_methods[index]
                if (!pm) return

                let method_id = Number(pm.current_acount_payment_method_id) || 0

                // Caja por defecto en base al estado real post-update
                this.set_caja_por_defecto(index, method_id, Number(pm.moneda_id) || 0)

                // Recalcular cotizado si ya hay monto cargado
                let amount = Number(pm.amount) || 0
                if (amount > 0) {
                    this.check_moneda(pm, index, amount)
                }
            })
        },

        set_amount(row, index, new_value) {
            let amount = Number(new_value) || 0

            this.$emit('update_amount', index, Number(amount))

            this.$nextTick(() => {
                this.check_moneda(this.payment_methods[index], index, Number(amount))
            })
        },

        set_cotizacion(row, index, new_value) {
            let cotizacion = Number(new_value) || 0

            this.$emit('update_cotizacion', index, Number(cotizacion))

            this.$nextTick(() => {
                this.check_moneda(this.payment_methods[index], index, Number(this.payment_methods[index].amount))
            })
        },

        check_moneda(payment_method, index, amount) {


            if (payment_method.moneda_id != this.base_moneda) {
                let amount_cotizado = 0
                let cotizacion = Number(this.payment_methods[index].cotizacion)

                if (payment_method.moneda_id == 1) {
                    amount_cotizado = amount / cotizacion
                } else {
                    amount_cotizado = amount * cotizacion
                }
                this.$emit('update_amount_cotizado', index, amount_cotizado)
            }
        },



        /*
         * Acá vivia un `cajas_options()` que nadie llamaba y que no podia funcionar: usaba una
         * variable `payment_method` que no existe en su scope, asi que la primera llamada habria
         * tirado un ReferenceError. Se borro el 4/9/2026 con el rediseño del bloque. Las opciones
         * de caja las arma get_caja_options() del mixin global (mixins/generals.js), que es el que
         * usa el template.
         */

        set_caja_por_defecto(index, method_id, moneda_id) {

            /*
             * 🔴 A una RETENCION no se le propone caja: se le saca. El select ya esta escondido
             * (ver show_caja_select), pero esconderlo no alcanza — este metodo corre solo al abrir
             * el modal, al cambiar el metodo y al cambiar la sucursal, y si el comercio tiene una
             * caja por defecto configurada para ese metodo, el caja_id quedaria cargado en el
             * modelo sin que nadie lo vea y el back crearia el movimiento igual. Plata en la caja
             * que no esta en la caja.
             */
            if (this.es_retencion({current_acount_payment_method_id: method_id})) {
                this.$emit('update_caja_id', index, 0)
                return
            }

            /*
             * 🔴 Lo mismo para una fila que endosa un cheque recibido (cheque_id > 0): la caja
             * se le saca, nunca se le propone. Este método corre al abrir el modal, al cambiar
             * el método, la moneda o la sucursal, y si el comercio configuró una caja por
             * defecto para el método Cheque (ABM > default_payment_method_caja) la dejaba
             * cargada en la fila con el select oculto: el pago o el gasto generaban un egreso
             * de caja por un cheque que nunca fue plata de caja. La API responde 422 a una fila
             * con cheque_id y caja_id; acá se evita llegar a eso. Al volver a "Cheque nuevo",
             * on_check_fields_change vuelve a proponer la caja por defecto.
             */
            let fila = this.payment_methods[index]
            if (fila && Number(fila.cheque_id) > 0) {
                this.$emit('update_caja_id', index, 0)
                return
            }

            let caja_por_defecto = this.get_caja_por_defecto(method_id, this.address_id, moneda_id)

            /*
             * 🔴 Sin sucursal elegida se prueban las DOS representaciones de "ninguna": null y 0.
             *
             * `get_caja_por_defecto` compara con `==` suelto (mixins/caja_por_defecto.js:13), y
             * `0 == null` es FALSE. La columna `default_payment_method_cajas.address_id` es
             * nullable, pero el select del ABM arranca en 0 cuando no se elige nada y el controlador
             * guarda lo que llega: en el parque conviven configuraciones con NULL y con 0.
             *
             * Hasta esta rama cada pantalla mandaba una sola de las dos --Vender el 0
             * (`Number(store.vender.address_id)`), el resto null (cookie ausente)--, asi que a cada
             * una le funcionaba la mitad del parque sin que se notara. Probar las dos es lo unico
             * que no le saca la caja por defecto a nadie; quedarse con una sola se la sacaria a la
             * VENTA, que es el flujo mas caliente del sistema.
             */
            if (!caja_por_defecto && !this.address_id) {
                let otra_representacion = this.address_id === 0 ? null : 0
                caja_por_defecto = this.get_caja_por_defecto(method_id, otra_representacion, moneda_id)
            }

            if (!caja_por_defecto) {
                this.$emit('update_caja_id', index, 0)
                return
            }

            /*
             * La caja propuesta tiene que ser de la sucursal que se esta mirando.
             *
             * `get_caja_por_defecto` filtra por la sucursal de la CONFIGURACION, no por la de la
             * caja, asi que puede devolver una caja de otra sucursal: el desplegable
             * --get_caja_options, que si mira `caja.address_id`-- no la muestra, y el select queda
             * VACIO con el caja_id igual cargado en el modelo. El pago impacta en una caja que el
             * usuario nunca vio. Con el select de sucursal nuevo eso queda a un clic de distancia.
             *
             * 🔴 Se compara SOLO la sucursal, y no la pertenencia a get_caja_options entera, a
             * proposito. Aquel filtra tambien por caja ABIERTA, y la mision del 29/8/2026 decidio
             * explicitamente que el default NO haga eso (ver la nota de caja_por_defecto.js:82-98):
             * un filtro duro por apertura deja sin default al comercio que carga un gasto con la
             * caja del dia ya cerrada. Ese criterio no se toca acá; lo unico que se corta es la
             * divergencia que introduce esta misma funcionalidad.
             */
            // Misión t193: una caja con sucursales adicionales también sirve en ellas (sirve_en_sucursal mira la
            // propia y las adicionales); sin adicionales es la misma comparación de siempre.
            let caja_de_otra_sucursal = (
                this.address_id
                && !sirve_en_sucursal(caja_por_defecto, this.address_id)
            )

            if (caja_de_otra_sucursal) {
                this.$emit('update_caja_id', index, 0)
                return
            }

            // Con la regla de Tesorería, una caja por defecto que el empleado no ve tampoco se propone (quedaría
            // cargada en la fila sin que el selector la muestre y el servidor la rechazaría con 403).
            if (this.regla_de_cajas === 'tesoreria' && !ve_en_tesoreria(caja_por_defecto, this.user)) {
                this.$emit('update_caja_id', index, 0)
                return
            }

            this.$emit('update_caja_id', index, Number(caja_por_defecto.id))
        },

        /**
         * Completa el monto de la fila con el sobrante pendiente de repartir.
         *
         * El sobrante siempre está expresado en moneda base (total del comprobante).
         * Si el método usa otra moneda, hay que convertir: el campo amount va en la
         * moneda del método y amount_cotizado en base (misma regla que check_moneda).
         *
         * Si no queda sobrante (<= 0) no toca la fila y avisa con un toast.
         *
         * @param {number} index Índice de la fila en payment_methods
         * @returns {void}
         */
        completar(index) {
            let pm = this.payment_methods[index]
            if (!pm) {
                return
            }

            let sobrante_en_base = Number(this.sobrante_a_repartir) || 0

            /*
             * Sin sobrante no hay nada que completar: el reparto ya cubre el total o se pasa.
             *
             * OJO: no es un chequeo "por las dudas". Completar PISA el monto de la fila con el
             * sobrante, no se lo suma: con sobrante 0 deja la fila en $0 y con uno negativo (se
             * repartió de más) la deja en NEGATIVO, borrando lo que el usuario había cargado. En el
             * pago de una cuenta corriente con una venta elegida eso pasa de entrada: la primera fila
             * abre precargada con el saldo entero (sobrante 0) y el botón aparece ahí mismo. En
             * Vender el botón se encuentra antes con una fila vacía y casi no se notaba.
             *
             * Con sobrante > 0 el comportamiento no cambia.
             */
            if (sobrante_en_base <= 0) {
                // Con una sola fila no hay otra a la que bajarle el importe: el aviso solo explica que ya está todo repartido
                let hay_otras_filas = this.payment_methods.length > 1
                this.$toast.info(hay_otras_filas
                    ? 'No queda nada por repartir. Para completar esta fila, bajá antes el importe de otra.'
                    : 'No queda nada por repartir: el total ya está cubierto.')
                return
            }

            let moneda_base = Number(this.base_moneda) || 0
            let moneda_metodo = Number(pm.moneda_id) || 0

            // Misma moneda que el comprobante: el monto del método coincide con el sobrante en base
            if (!moneda_metodo || moneda_metodo === moneda_base) {
                this.$emit('update_amount', index, sobrante_en_base)
                this.$nextTick(() => {
                    if (!this.payment_methods[index]) {
                        return
                    }
                    // Evita que quede un amount_cotizado viejo de otra moneda y duplique el total repartido
                    this.$emit('update_amount_cotizado', index, 0)
                })
                return
            }

            let cotizacion = Number(pm.cotizacion) || 0
            if (cotizacion <= 0) {
                this.$toast.error('Ingresá la cotización para poder completar en esta moneda')
                return
            }

            // Inverso de check_moneda: amount_cotizado deseado = sobrante_en_base
            let amount_en_moneda_metodo = 0
            if (moneda_metodo === 1) {
                amount_en_moneda_metodo = sobrante_en_base * cotizacion
            } else {
                amount_en_moneda_metodo = sobrante_en_base / cotizacion
            }

            this.$emit('update_amount', index, amount_en_moneda_metodo)

            this.$nextTick(() => {
                let pm_actualizado = this.payment_methods[index]
                if (!pm_actualizado) {
                    return
                }
                this.check_moneda(pm_actualizado, index, amount_en_moneda_metodo)
            })
        },



        cash_box_moneda_error(payment_method) {
            if (!this.validate_cash_box_moneda) return false
            if (!payment_method.caja_id) return false

            let moneda_id = this.resolve_payment_method_moneda_id(payment_method)
            if (!moneda_id) return false

            return !this.validate_cash_box_moneda(payment_method.caja_id, moneda_id)
        },

        update_caja_id(index, value, payment_method) {
            let caja_id = value === null || value === '' ? null : Number(value)

            // Permitir "sin caja"
            if (!caja_id) {
                this.$emit('update_caja_id', index, null)
                return
            }

            let caja = this.cajas.find(c => Number(c.id) === Number(caja_id))
            if (!caja) {
                // Caja inexistente: no cambiamos nada
                this.$toast.error('Caja inválida')
                // fuerza que vuelva al valor anterior (opcional)
                this.$emit('update_caja_id', index, Number(payment_method.caja_id) || null)
                return
            }

            // Validación: moneda de caja vs moneda efectiva del método (pesos si no hay extensión dólares)
            let moneda_metodo = this.resolve_payment_method_moneda_id(payment_method)
            if (caja.moneda_id !== null && Number(caja.moneda_id) !== moneda_metodo) {
                this.$toast.error('La caja seleccionada debe ser de la misma moneda que este método de pago')

                // Fuerza a que el select vuelva al valor anterior (opcional, pero deja el UI perfecto)
                this.$emit('update_caja_id', index, Number(payment_method.caja_id) || null)
                return
            }

            // OK: actualizar
            this.$emit('update_caja_id', index, caja_id)
        }
    }
}
</script>
