<template>
    <div class="cont-price-types">
        <!--
            Mision modal-articulo-listas-dolares-estilo-y-ayuda (16/10/2026): cada moneda de la lista
            se dibuja como la tarjeta de una cuenta SIN dolares (ContPriceType + OptionsPriceType):
            el precio grande arriba con su "?", de donde salio, el campo que manda y el que se
            deriva, y los interruptores con su explicacion. Las clases `price-type-card__*` son las
            mismas y se estilan en `price-type-input/Index.vue`: una sola hoja para las dos formas.

            La logica de datos (local.ptm, toPayload, is_inputs_disabled) no cambio.
        -->
        <div
        v-for="(moneda, index) in monedas"
        :key="moneda.id"
        :data-tour="solo_lectura && index === 0 ? 'listado.campo_precio_final' : null"
        class="moneda-block">
            <h5 class="price-type-moneda__nombre">{{ moneda.name }}</h5>

            <div class="price-type-card__encabezado">
                <div class="price-type-card__precio">
                    {{ price(precio_por_moneda(moneda.id).final_price) }}
                </div>

                <!-- Sin id de articulo no hay nada que explicar (alta nueva) y el endpoint
                     contestaria 404, asi que el boton no se dibuja. -->
                <b-button
                v-if="article.id"
                :data-tour="solo_lectura && index === 0 ? 'listado.boton_explicacion_precio' : null"
                class="price-type-card__info btn-explicacion"
                @click="info(moneda.id)"
                variant="outline-secondary"
                title="Ver cómo se calculó este precio"
                size="sm">
                    <i class="bi bi-question-lg"></i>
                </b-button>
            </div>

            <div class="price-type-card__origen">
                {{ origen_del_precio(moneda) }}
            </div>

            <div v-if="!solo_lectura" class="price-type-card__campos">
                <price-mode-switch
                :manual="local.ptm[moneda.id].setear_precio_final == 1"
                :disabled="local.ptm[moneda.id].cotizar_desde_otra_moneda == 1"
                :ayuda="local.ptm[moneda.id].cotizar_desde_otra_moneda == 1 ? 'El precio se cotiza desde la otra moneda.' : null"
                @change="cambiar_modo_precio(moneda.id, $event)"></price-mode-switch>

                <b-input-group
                v-if="!is_inputs_disabled(moneda.id, 'percentage') && can('article.percentage_gain')"
                class="price-type-card__campo price-type-card__campo--manda"
                prepend="%">
                    <b-form-input
                    type="number"
                    aria-label="Margen de ganancia"
                    :value="margen_editable(local.ptm[moneda.id])"
                    :disabled="usa_margen_proveedor"
                    @input="editar_margen(moneda.id, $event)"
                    @change="toPayload"
                    placeholder="Porcentaje"></b-form-input>
                </b-input-group>

                <b-input-group
                v-if="!is_inputs_disabled(moneda.id, 'final_price')"
                class="price-type-card__campo price-type-card__campo--manda"
                prepend="$">
                    <b-form-input
                    type="number"
                    @change="toPayload"
                    aria-label="Precio final"
                    v-model.number="local.ptm[moneda.id].final_price"
                    placeholder="Precio final"></b-form-input>
                </b-input-group>

                <template v-if="moneda === moneda_para_margen_proveedor">
                    <slot name="provider-margin"></slot>
                </template>
            </div>

            <div v-if="!solo_lectura" class="price-type-card__opciones m-t-10">

                <!--
                    🔴 El `data-tour` va en un div envolvente y NO en el `b-form-checkbox`, y esto se
                    midio: `b-form-checkbox` declara `inheritAttrs: false` y baja los atributos sueltos
                    al `<input>`, que en Bootstrap 4 es el control invisible (`opacity: 0`) escondido
                    detras del label. El lead clickea el LABEL, que no es descendiente del input, asi
                    que el avance por clic del tour nunca se disparaba.

                    🔴 Y sale una sola vez: este bloque se dibuja una vez por MONEDA dentro de cada
                    lista de precios, o sea NxM. Sin la condicion, el mismo valor aparece repetido y el
                    clip 1.5 termina resaltando la moneda que le toque.

                    Es el mismo div que ahora tambien es la caja del interruptor: el envolvente lleva
                    el ancla, la clase es solo estilo.
                -->
                <div
                class="price-type-card__interruptor"
                :data-tour="anclar_opciones && index === 0 ? 'listado.toggle_cotizar_desde_otra_moneda' : null">
                    <b-form-checkbox
                    variant="success"
                    :value="1"
                    :unchecked-value="0"
                    @change="on_change_cotizar_desde_otra(moneda.id)"
                    v-model="local.ptm[moneda.id].cotizar_desde_otra_moneda"
                    size="sm">Cotizar desde la otra moneda</b-form-checkbox>

                    <div class="price-type-card__interruptor-ayuda">
                        El precio sale del de la otra moneda, al dólar de la cuenta
                    </div>
                </div>
            </div>

            <hr>
        </div>
    </div>
</template>
<script>
import descripcion_de_lista from '@/components/listado/components/price-type-input/descripcion_de_lista'
import PriceModeSwitch from './PriceModeSwitch.vue'
import { es_cuenta_hibrida } from '@/utils/vende_en_dolares'

export default {
    mixins: [descripcion_de_lista],
    components: { PriceModeSwitch },
    props: {
        article_price_type: Object,
        anclar_opciones: Boolean,
        solo_lectura: Boolean,
        usa_margen_proveedor: Boolean,
        margen_proveedor: Number,
    },
    data() {
        return {
            local: {
                ptm: {} // indexado por moneda.id
            }
        };
    },
    computed: {
        monedas() {
            let modelos = this.$store.state.moneda.models
            return this.solo_lectura ? modelos.filter(moneda => this.dato_guardado(moneda.id)) : modelos
        },
        article() {
            return this.$store.state.article.model
        },
        /** La preferencia es de la lista, por eso el control se muestra una vez bajo los márgenes. */
        moneda_para_margen_proveedor() {
            if (this.solo_lectura) {
                return null
            }
            const editables = this.monedas.filter(moneda => this.local.ptm[moneda.id]
                && !this.is_inputs_disabled(moneda.id, 'percentage'))
            return editables[editables.length - 1]
        },
    },
    created() {
        this.cargar_monedas()
    },
    watch: {
        article() {
            this.cargar_monedas()
        },
        article_price_type() {
            this.cargar_monedas()
        },
    },
    methods: {
        cargar_monedas() {
            if (this.solo_lectura) return

            const cotiza_a_pesos = !!(this.owner && Number(this.owner.cotizar_precios_en_dolares))
            // Cuenta híbrida (flag «Vendo en dólares» sin la extensión): los pesos de la lista son los del
            // motor de siempre (la pivot) y los dólares nacen cotizados desde pesos.
            const hibrida = es_cuenta_hibrida(this.owner, this.owner_extencions)
            // Moneda nativa del precio (mismo criterio que PriceTypeHelper::moneda_nativa_del_precio de la API):
            // dólares si el artículo tiene costo en dólares y el dueño no cotiza a pesos; si no, pesos. La pivot
            // de la lista está expresada en esa moneda.
            const moneda_nativa = (this.article && Number(this.article.cost_in_dollars) && !cotiza_a_pesos) ? 2 : 1
            const pivot = (this.article_price_type && this.article_price_type.pivot) || {}
            const filas = {}

            this.monedas.forEach(moneda => {
                const existente = this.dato_guardado(moneda.id)
                // Valores por defecto de una moneda sin fila guardada.
                let por_defecto = {
                    percentage: '',
                    final_price: '',
                    setear_precio_final: 0,
                    cotizar_desde_otra_moneda: Number((cotiza_a_pesos && moneda.id == 2) || (!cotiza_a_pesos && moneda.id == 1)),
                }
                if (hibrida && moneda.id == moneda_nativa) {
                    por_defecto = {
                        percentage: typeof pivot.percentage == 'undefined' || pivot.percentage === null ? '' : pivot.percentage,
                        final_price: typeof pivot.final_price == 'undefined' || pivot.final_price === null ? '' : pivot.final_price,
                        setear_precio_final: Number(pivot.setear_precio_final) || 0,
                        cotizar_desde_otra_moneda: 0,
                    }
                } else if (hibrida) {
                    por_defecto.cotizar_desde_otra_moneda = 1
                }
                filas[moneda.id] = {
                    moneda_id: moneda.id,
                    percentage: existente ? existente.percentage : por_defecto.percentage,
                    final_price: existente ? existente.final_price : por_defecto.final_price,
                    setear_precio_final: existente ? Number(existente.setear_precio_final) : por_defecto.setear_precio_final,
                    cotizar_desde_otra_moneda: existente
                        ? existente.cotizar_desde_otra_moneda
                        : por_defecto.cotizar_desde_otra_moneda,
                }
            })
            this.local.ptm = filas
        },
        dato_guardado(moneda_id) {
            return (this.article.price_type_monedas || []).find(ptm =>
                ptm.price_type_id == this.article_price_type.id && ptm.moneda_id == moneda_id
            )
        },

        precio_por_moneda(moneda_id) {
            return this.solo_lectura ? this.dato_guardado(moneda_id) : this.local.ptm[moneda_id]
        },

        /**
         * "?" de una moneda de la lista: el desglose del precio de ESTA lista en ESTA moneda, en el
         * mismo modal que usa la tarjeta de una cuenta sin dolares (ver el mixin). Explica lo que
         * esta GUARDADO: igual que en la otra tarjeta, un cambio sin guardar no se refleja hasta
         * que se guarda.
         *
         * @param {Number} moneda_id
         */
        info(moneda_id) {
            this.info_de_lista(this.article_price_type.id, moneda_id)
        },

        /**
         * De donde sale el precio de una moneda, en una linea (el equivalente de la linea "Margen de
         * X%" / "Precio fijado a mano" de la tarjeta de una cuenta sin dolares).
         *
         * @param {Object} moneda
         * @returns {String}
         */
        origen_del_precio(moneda) {
            const entry = this.precio_por_moneda(moneda.id)

            if (entry.cotizar_desde_otra_moneda == 1) {
                const otra = this.monedas.find(m => m.id != moneda.id)

                return 'Cotizado desde ' + (otra ? otra.name : 'la otra moneda')
            }

            if (entry.setear_precio_final == 1) {
                return 'Precio fijado a mano'
            }

            const valor = this.margen_editable(entry)

            if (valor === null || valor === '' || typeof valor == 'undefined') {
                return 'Margen de 0%'
            }

            return 'Margen de ' + this.porcentaje_es(Math.round(parseFloat(valor) * 100) / 100) + '%'
        },

        /**
         * Muestra la fuente efectiva sin reemplazar el porcentaje particular de la moneda.
         * @param {Object} entry Fila editable de la moneda.
         * @returns {Number|String|null} Margen mostrado.
         */
        margen_editable(entry) {
            return this.usa_margen_proveedor && this.margen_proveedor !== null
                ? this.margen_proveedor
                : entry.percentage
        },

        /**
         * Mantiene la conversión numérica de v-model.number al editar el margen propio.
         * @param {Number} moneda_id
         * @param {String} valor
         */
        editar_margen(moneda_id, valor) {
            if (!this.usa_margen_proveedor) {
                const numero = parseFloat(valor)
                this.local.ptm[moneda_id].percentage = Number.isNaN(numero) ? valor : numero
            }
        },

        /**
         * Cambia el modo de la moneda sin tocar la preferencia de proveedor de la lista.
         * @param {Number} moneda_id
         * @param {Boolean} manual
         */
        cambiar_modo_precio(moneda_id, manual) {
            this.local.ptm[moneda_id].setear_precio_final = Number(manual)
            this.toPayload()
        },

        is_inputs_disabled(moneda_id, field) {
            const entry = this.local.ptm[moneda_id]

            // Si esta moneda se cotiza desde la otra => es derivada
            // entonces no se editan % ni final_price (se calculan desde la otra moneda)
            if (entry.cotizar_desde_otra_moneda == 1) {
              return true
            }

            // Modo normal: tu lógica actual
            if (field === 'percentage') {
              return entry.setear_precio_final == 1
            }

            if (field === 'final_price') {
              return entry.setear_precio_final == 0
            }

            return false
        },

        on_change_cotizar_desde_otra(moneda_id_changed) {
          const changed = this.local.ptm[moneda_id_changed]

          // Si lo activaron, apagar el flag en el resto de monedas del mismo price_type
          if (changed.cotizar_desde_otra_moneda == 1) {

            // ESTA moneda pasa a ser derivada -> no puede setear final
            changed.setear_precio_final = 0

            Object.keys(this.local.ptm).forEach(moneda_id => {
              const mid = parseInt(moneda_id)
              if (mid !== moneda_id_changed) {
                this.local.ptm[mid].cotizar_desde_otra_moneda = 0
              }
            })
          }

          this.toPayload()
        },
        toPayload() {
            let nuevos_datos = Object.values(this.local.ptm).map(entry => ({
                price_type_id: this.article_price_type.id,
                moneda_id: entry.moneda_id,
                percentage: entry.percentage,
                final_price: entry.final_price,
                setear_precio_final: entry.setear_precio_final,
                cotizar_desde_otra_moneda: entry.cotizar_desde_otra_moneda,
            }));

            if (!this.article.price_type_monedas) {
                this.$set(this.article, 'price_type_monedas', []);
            }

            // Eliminamos las entradas anteriores del mismo price_type_id
            const actuales = this.article.price_type_monedas.filter(
                e => e.price_type_id != this.article_price_type.id
            );

            // Agregamos las nuevas sin duplicar
            this.article.price_type_monedas = [...actuales, ...nuevos_datos];

            console.log(this.article.price_type_monedas);
        },
    }
}
</script>
