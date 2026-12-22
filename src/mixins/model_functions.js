import moment from 'moment'
import dates from '@/common-vue/mixins/dates'
import select_payment_methods from '@/mixins/vender/select_payment_methods'
import db from '@/offline/db'
import { normalizar_telefono } from '@/utils/whatsapp_phone'
import { texto_de_calle } from '@/utils/texto_de_calle'
import { initial_total_from_afip_tickets } from '@/utils/provider_order_total_from_afip_tickets_default'
import { es_perfil_de_ticket } from '@/constants/vender_print_shortcut_options'
import { condicion_de_venta } from '@/utils/condicion_de_venta'
import { cobrado_y_saldo } from '@/utils/cobros_por_entregar'
import { agrupar_opciones_por_familia, nota_de_equivalencia } from '@/utils/unidades_de_medida'
import { payload_con_descripciones_editadas } from '@/utils/descripcion_por_canal'
import { payload_con_margen_proveedor_por_defecto } from '@/utils/margen_proveedor_por_lista'
import { usa_lista_de_precios } from '@/common-vue/helpers/article_dynamic_table_columns'
/* Formas de envío del pedido: Zipnova o forma propia, y el costo a convenir (misión formas-envio-direcciones-maps). */
import { es_forma_propia_a_convenir, envio_va_por_zipnova, envio_va_por_andreani, precio_de_forma_propia_del_pedido } from '@/utils/formas_de_envio'
import { texto_estado_sync_meli, clase_color_sync_meli } from '@/utils/estado_sync_meli'
export default {
    mixins: [select_payment_methods],
    computed: {
        cajas() {
            return this.$store.state.caja.models
        },
        cajas_abiertas() {
            return this.cajas.filter(caja => caja.abierta)
        },
    },
	methods: {

        /**
         * Bruto de una alicuota de IVA de una factura de compra: `neto + iva_importe`.
         *
         * Mision `compras-factura-manual-alicuotas` (17/9/2026). Lo declara la prop `bruto` de
         * src/models/provider_order_afip_ticket_iva.js con `function`, y lo consume
         * `propertyText()` (common-vue/mixins/generals.js:955), que despues le aplica el formato
         * de precio porque la prop es `is_price`.
         *
         * 🔴 Existe porque `bruto` NO es una columna de la base: el modelo que devuelve la API no
         * trae la clave, asi que sin esto la columna de la tabla saldria vacia en toda fila ya
         * guardada. Es display puro -- no escribe nada en el modelo, no viaja en ningun request y
         * no hay un tercer numero que se pueda desincronizar de los otros dos.
         *
         * Vacio (no cero) cuando la fila todavia no tiene ninguno de los dos importes: un "0,00"
         * en una fila recien creada se lee como un dato cargado, y no lo es.
         *
         * @param {Object} model la alicuota (provider_order_afip_ticket_iva).
         * @param {Object} prop la propiedad que declara esta funcion.
         * @returns {Number|String}
         */
        bruto_de_alicuota_de_factura(model, prop) {
            if (!model) {
                return ''
            }

            let neto = Number(model.neto)
            let iva_importe = Number(model.iva_importe)

            if (isNaN(neto)) {
                neto = 0
            }
            if (isNaN(iva_importe)) {
                iva_importe = 0
            }

            let sin_neto = model.neto === null || model.neto === '' || typeof model.neto == 'undefined'
            let sin_iva = model.iva_importe === null || model.iva_importe === '' || typeof model.iva_importe == 'undefined'

            if (sin_neto && sin_iva) {
                return ''
            }

            return neto + iva_importe
        },

        /**
         * Columna "Banco" de la tabla de cheques (prop `banco` de src/models/cheque.js, misión
         * cheques-endoso-y-bancos, 21/9/2026).
         *
         * El banco pasó de texto libre a un catálogo, pero la columna `cheques.banco` no se
         * saca: es la compatibilidad hacia atrás y lo que el asistente lee para unificar. Por
         * eso acá gana el nombre del banco del catálogo si el cheque ya tiene uno, y si no se
         * muestra el texto de siempre. Es display puro: no escribe nada en el modelo.
         *
         * 🔴 La relación se llama `cheque_banco` y NUNCA `banco`: toArray() del backend mergea
         * las relaciones sobre los atributos y una relación `banco` pisaría el texto legacy.
         *
         * 🔴 Esta regla está REPETIDA en la API y se cambia junto con ella (misión
         * cheques-filtro-banco-catalogo, 10/10/2026): `Cheque::columnas_mostradas_para_filtros()`
         * la usa para que la lupa y las flechas de la columna Banco filtren y ordenen por lo que
         * se ve acá, y `ChequesFilteredExport` para la columna Banco del Excel. Si esta función
         * muestra otra cosa y aquellas no, lo que se ve y lo que se filtra vuelven a no coincidir.
         *
         * @param {Object} model el cheque.
         * @returns {String}
         */
        cheque_banco_texto(model) {
            if (!model) {
                return ''
            }

            if (model.cheque_banco && model.cheque_banco.name) {
                return model.cheque_banco.name
            }

            if (model.banco === null || typeof model.banco == 'undefined') {
                return ''
            }

            return model.banco
        },

        /**
         * Columna "Endosado en el gasto" de la solapa Endosados de cheques recibidos (prop
         * `endosado_en_expense_id` de src/models/cheque.js). Un cheque recibido puede endosarse
         * al registrar un GASTO, donde no hay proveedor: acá se muestra el gasto en su lugar,
         * "Gasto N° 12 — Flete" (decisión 1 de Lucas, misión cheques-endoso-y-bancos).
         *
         * La relación `endosado_en_expense` (con `expense_concept`) la trae GET cheque. Si por
         * lo que sea viniera solo el id, se muestra igual que hay un gasto y no una celda vacía
         * que se lea como "no está endosado".
         *
         * @param {Object} model el cheque.
         * @returns {String}
         */
        cheque_endosado_en_gasto_texto(model) {
            if (!model || !model.endosado_en_expense_id) {
                return ''
            }

            let gasto = model.endosado_en_expense

            if (!gasto) {
                return 'Gasto'
            }

            let texto = 'Gasto'

            if (gasto.num) {
                texto += ' N° ' + gasto.num
            }

            if (gasto.expense_concept && gasto.expense_concept.name) {
                texto += ' — ' + gasto.expense_concept.name
            }

            return texto
        },

        /**
         * Indica si el grupo "Devoluciones" de la venta debe mostrarse.
         *
         * Sólo con la venta ya guardada (tiene id) y con al menos una devolución
         * (`devoluciones_count` viene de la API en el listado y en el modal de la venta).
         *
         * @param {Object} prop Propiedad del modelo declarativo (no se usa).
         * @param {Object|null} model Venta abierta.
         * @returns {boolean}
         */
        show_sale_devoluciones(prop, model) {
            return !!(model && model.id && Number(model.devoluciones_count) > 0)
        },

        show_budget_sale_status_id(prop, model) {
            return this.$store.state.sale_status.models.length
        },

        add_production_batch_id(model) {
            // console.log('add_production_batch_id model:')
            // console.log(model)
            let production_batch_id = this.$store.state.production_batch.model.id
            model.production_batch_id = production_batch_id
            return model
        },

        search_recipe_route(info_to_send_to_api) {
            console.log('search_recipe_route')
            let recipe_id = this.$store.state.production_batch.recipe_id

            if (
                recipe_id
                && typeof recipe_id != 'undefined'
            ) {
                info_to_send_to_api.recipe_id = recipe_id
                console.log('agregando recipe_id: '+recipe_id)
            }
            return info_to_send_to_api
            
        },

        movimiento_entre_cajas_options(prop, caja) {
            let text = caja.name 

            if (caja.employee_id) {
                text += ' '+ caja.employee ? caja.employee.name : ''
            }
            return text
        },

        get_employee(model, prop) {
            if (model.employee_id) {
                let employee = this.$store.state.employee.models.find(e => e.id == model.employee_id)
                if (typeof employee != 'undefined') {
                    return employee.name 
                }
            }
            if (this.owner) {
                return this.owner.name 
            }
            return null
        },

        stock_suggestionGetColor(model) {
            return this.syncs_meli_color(model)
        },
        sync_to_tn_articleGetColor(model) {
            return this.syncs_meli_color(model)
        },
        sync_from_meli_orderGetColor(model) {
            return this.syncs_meli_color(model)
        },
        sync_to_meli_articleGetColor(model) {
            return this.syncs_meli_color(model)
        },
        sync_from_meli_articleGetColor(model) {
            return this.syncs_meli_color(model)
        },
        /**
         * Color de la fila de una sincronización. La regla vive en src/utils/estado_sync_meli.js.
         *
         * @param {Object} model la sincronización.
         * @returns {String|undefined}
         */
        syncs_meli_color(model) {
            return clase_color_sync_meli(model)
        },

        /**
         * Columna "Estado" de Mercado Libre → Publicaciones (salientes) (prop `status` de
         * src/models/sync_to_meli_article.js; misión mercado-libre-pruebas, 27/10/2026). La
         * traducción del estado vive en src/utils/estado_sync_meli.js.
         *
         * @param {Object} model la sincronización.
         * @returns {String}
         */
        sync_meli_estado_texto(model) {
            return texto_estado_sync_meli(model)
        },

        /**
         * Fecha CON hora de una columna de fecha (la key sale de la prop): "27/10/26 14:32".
         *
         * Para las columnas de un registro de sincronizaciones ("Intentado", "Sincronizado"), donde
         * importa cuándo pasó en el día. El formato de fecha del sistema muestra solo el día, y el
         * completo usa la hora de 12 sin a.m./p.m. (las 2:15 pueden ser las 14:15).
         *
         * @param {Object} model registro de la fila.
         * @param {Object} prop columna (se lee `prop.key`).
         * @returns {String}
         */
        fecha_y_hora_texto(model, prop) {
            if (!model || !prop || !model[prop.key]) {
                return '-'
            }
            return moment(model[prop.key]).format('DD/MM/YY HH:mm')
        },

        /**
         * Columna "N° en Mercado Libre" de Mercado Libre → Pedidos (prop `meli_order_id` de
         * src/models/meli_order.js; misión mercado-libre-pruebas, 27/10/2026).
         *
         * 🔴 Sin esta función la celda salía VACÍA siempre: la tabla genérica trata toda key que
         * termina en `_id` como una relación (buscaba un `meli_order` adentro del pedido) y el
         * número del pedido, que es un texto, no se mostraba nunca. `function` le gana a esa
         * regla (ver propertyText en common-vue/mixins/generals.js).
         *
         * @param {Object} model el pedido.
         * @returns {String}
         */
        meli_order_numero_texto(model) {
            if (!model || !model.meli_order_id) {
                return ''
            }
            return String(model.meli_order_id)
        },

        /**
         * Columna "Estado" de Mercado Libre → Pedidos: el estado del pedido en Mercado Libre, en
         * castellano (la API de Mercado Libre lo manda en inglés: `paid`, `cancelled`...).
         *
         * @param {Object} model el pedido.
         * @returns {String}
         */
        meli_order_estado_texto(model) {
            if (!model || !model.status) {
                return ''
            }
            let estados = {
                confirmed: 'Confirmado, sin pagar',
                payment_required: 'Esperando el pago',
                payment_in_process: 'Pago en proceso',
                partially_paid: 'Pagado en parte',
                paid: 'Pagado',
                partially_refunded: 'Devuelto en parte',
                pending_cancel: 'Cancelándose',
                cancelled: 'Cancelado',
                invalid: 'Inválido',
            }
            return estados[model.status] || model.status
        },

        /**
         * true si el pedido de Mercado Libre no admite venta: cancelado, cancelándose o inválido en
         * Mercado Libre. Lo usa Orders.vue para no ofrecer "Crear venta"; la API rechaza los mismos
         * tres estados (`VentaDelPedidoMeli::ESTADOS_SIN_VENTA`).
         *
         * @param {Object} model el pedido.
         * @returns {Boolean}
         */
        meli_order_sin_venta_posible(model) {
            return !!model && ['cancelled', 'pending_cancel', 'invalid'].indexOf(model.status) !== -1
        },
        go_to_sync_from_meli_order() {
            this.$router.push({name: 'mercado_libre', params: {view: 'sinc-pedido-entrantes'}})
            this.$store.dispatch('sync_from_meli_order/getModels')
        },
        go_to_sync_from_meli() {
            this.$router.push({name: 'mercado_libre', params: {view: 'sinc-articulo-entrantes'}})
            this.$store.dispatch('sync_from_meli_article/getModels')
        },
        toast_article_provider_order_unidades_individuales(result) {
            if (
                result.model 
                && result.model.unidades_individuales
            ) {
                this.$toast.warning(this.numero_es(result.model.unidades_individuales)+' unidades individuales')
            }
        },
        async search_articles_offline(query) {
            if (typeof query != 'undefined') {
                
                const keywords = query.trim().toLowerCase().split(/\s+/)

                // Traer todos los artículos activos (si tenés un campo status)
                const articles = await db.articles
                    .filter(article => {
                        const name = (article.name || '').toLowerCase()
                        return keywords.every(keyword => name.includes(keyword))
                    })
                    .toArray()

                return articles
            }
        },
        /**
         * Busca clientes en el equipo, para elegir cliente en Vender sin conexión (misión
         * clientes-sin-internet, 26/10/2026). La usa stage-1/SelectClient.vue como `search_function`
         * del buscador común cuando `auth.online` está en false.
         *
         * Cada palabra tiene que aparecer en alguno de: número, nombre, teléfono, DNI o CUIT (los
         * mismos `props_to_filter` del buscador con internet). Para el CUIT y el DNI se compara también
         * solo con los dígitos, de los dos lados, así "20-12345678-3" encuentra "20123456783". Con la
         * extensión `filtrar_clientes_por_sucursal_en_vender`, solo los de la sucursal de Vender y los
         * que no tienen ninguna, igual que la API. Los primeros 100 que coinciden, por id.
         *
         * 🔴 Los clientes vuelven CONGELADOS (Object.freeze): son objetos grandes (traen sus
         * relaciones) y el modal los guarda en su data; congelados, Vue 2 no los recorre para volverlos
         * reactivos. Quien elige uno tiene que copiarlo antes de guardarlo en el store (lo hace
         * SelectClient.vue::setSelected).
         *
         * Sin `query` (el buscador la llama así al abrirse, para la precarga) devuelve undefined, igual
         * que search_articles_offline(): no se precarga nada.
         *
         * @param {String} query Lo que escribió el vendedor.
         * @returns {Promise<Array>|undefined}
         */
        search_clients_offline(query) {
            if (typeof query == 'undefined' || query === null) {
                return
            }
            /** Palabras buscadas, en minúscula. */
            const palabras = String(query).trim().toLowerCase().split(/\s+/).filter(palabra => palabra.length)
            if (!palabras.length) {
                return Promise.resolve([])
            }
            /*
                Cada palabra en sus dos formas: tal cual, y solo sus dígitos si tiene al menos 6 (un
                CUIT o un DNI escrito con guiones o puntos: "20-12345678-3" tiene que encontrar
                "20123456783").
            */
            const palabras_digitos = palabras.map(palabra => {
                let digitos = palabra.replace(/\D/g, '')
                return digitos.length >= 6 ? digitos : null
            })
            /*
                El filtro por sucursal de la extensión `filtrar_clientes_por_sucursal_en_vender`: con
                internet lo aplica la API (`address_id_con_nulos`, ver SelectClient.vue::
                props_to_send_to_api); acá se replica igual: los de la sucursal de Vender y los que no
                tienen ninguna.
            */
            const address_id = this.hasExtencion('filtrar_clientes_por_sucursal_en_vender')
                ? this.$store.state.vender.address_id
                : null
            /** Tope de resultados: el modal no necesita más, y un nombre de una letra matchea a casi todos. */
            const tope = 100
            return db.clients
            .filter(client => {
                if (address_id && client.address_id && client.address_id != address_id) {
                    return false
                }
                /** Texto donde buscar: los campos de props_to_filter, más los dígitos de DNI y CUIT. */
                let texto = [
                    client.num,
                    client.name,
                    client.phone,
                    client.dni,
                    client.cuit,
                    String(client.dni || '').replace(/\D/g, ''),
                    String(client.cuit || '').replace(/\D/g, ''),
                ].join(' ').toLowerCase()
                return palabras.every((palabra, i) => {
                    return texto.indexOf(palabra) !== -1
                        || (palabras_digitos[i] !== null && texto.indexOf(palabras_digitos[i]) !== -1)
                })
            })
            .limit(tope)
            .toArray()
            .then(clients => {
                clients.forEach(client => Object.freeze(client))
                return clients
            })
            .catch(err => {
                console.log('No se pudieron buscar clientes en el equipo', err)
                return []
            })
        },
        /**
         * ¿El buscador de cliente de Vender busca en la API? Sí, salvo sin conexión. Se usa como
         * `prop.search_from_api_function` (search/Modal.vue::searchFromApi la llama en el contexto del
         * modal, y por eso vive en este mixin global): ver stage-1/SelectClient.vue::prop_buscador_cliente.
         *
         * @returns {Boolean}
         */
        clientes_desde_la_api() {
            return this.$store.state.auth.online !== false
        },
        async get_articles_offline() {
            return await db.articles.toArray()
        },
        article_iva_id() {
            if (this.owner.default_article_iva_id) {
                return this.owner.default_article_iva_id
            }
            return 2
        },
        set_article_price_types(_prop) {

            console.log('set_article_price_types, _prop:')
            console.log(_prop)

            let prop = {
                ..._prop,
                value: []
            }

            let price_types = this.$store.state.price_type.models 

            price_types.forEach(price_type => {
                prop.value.push({
                    ...price_type,
                    pivot: {
                        incluir_en_excel_para_clientes: price_type.incluir_en_lista_de_precios_de_excel,
                        setear_precio_final: price_type.setear_precio_final,
                        // Mision catalogo-por-lista-tienda (5/10/2026): un articulo nuevo nace sin
                        // habilitar en la tienda para ninguna lista. Mismo default que el otro
                        // constructor de este pivote (init_article_price_type de
                        // components/listado/components/price-type-input/Index.vue).
                        visible_en_tienda: 0,
                    }
                })
            })

            console.log('asi quedo la prop:')
            console.log(prop)

            return prop 
        },
        get_sale_payment_methods(sale, prop) {
            let metodos = ''

            if (sale.current_acount_payment_method) {
                metodos = sale.current_acount_payment_method.name
            
            } else {

                sale.current_acount_payment_methods.forEach(payment_method => {
                    metodos += payment_method.name + ' '
                })
            }


            return metodos
        },
        /**
         * Celda de la columna opcional «Condición de venta» del listado de Ventas.
         * Usa la regla pura de utils/condicion_de_venta.js (no mira el estado de la deuda).
         *
         * @param {Object|null} sale Venta de la fila.
         * @param {Object} prop Propiedad de la columna (no se usa).
         * @returns {String} 'Contado', 'Cuenta corriente' o '' si no hay venta o es contenedora.
         */
        get_sale_condicion_de_venta(sale, prop) {
            return condicion_de_venta(sale)
        },
        /**
         * Celda de la columna opcional «Cobrado / saldo» del listado de Ventas y de Por entregar.
         * Usa la regla pura de utils/cobros_por_entregar.js (lee el débito de la cuenta corriente de la venta).
         *
         * @param {Object|null} sale Venta de la fila.
         * @param {Object} prop Propiedad de la columna (no se usa).
         * @returns {String} 'Contado', 'Cobrado $X · Saldo $Y' o '' si no hay venta o es contenedora.
         */
        get_sale_cobrado_y_saldo(sale, prop) {
            // Una venta sin ninguna condición (contenedora o vacía) no muestra nada.
            if (!sale || condicion_de_venta(sale) === '') {
                return ''
            }
            let resultado = cobrado_y_saldo(sale)
            // De contado se cobró todo en el acto: no hay saldo que mostrar.
            if (!resultado.a_cuenta_corriente) {
                return 'Contado'
            }
            return 'Cobrado ' + this.price(resultado.cobrado) + ' · Saldo ' + this.price(resultado.saldo)
        },
        get_hora(model, prop) {
            return this.hour(model.created_at)
        },
        /**
         * Texto legible de las fuentes verificables de una descripcion generada por IA.
         * `ai_sources` es un array de objetos `{source, url, title}` (ver
         * ArticleDescriptionAiService::build_sources en empresa-api) — nunca un array
         * de strings. Devuelve texto plano (sin HTML): esta misma funcion se usa tanto
         * en la tabla del HasMany generico (Tr.vue, interpola con {{ }}, escapa HTML)
         * como en el campo de solo lectura del formulario de edicion (ModelForm.vue,
         * renderiza con v-html) — un link clickeable ahi se veria como tag literal
         * en la tabla.
         *
         * @param {Object} model Descripcion (debe tener ai_generated y ai_sources).
         * @return {String} Fuentes separadas por " · ", o '' si no hay fuentes de IA.
         */
        get_description_ai_sources_text(model) {
            // Sin descripcion generada por IA o sin fuentes guardadas: no hay nada que mostrar.
            if (!model || !model.ai_generated || !Array.isArray(model.ai_sources) || !model.ai_sources.length) {
                return ''
            }
            // Arma un array de textos legibles a partir de cada objeto fuente,
            // priorizando url, luego title y luego source como fallback.
            let sources_text = []
            model.ai_sources.forEach(source => {
                let text = ''
                if (source && typeof source === 'object') {
                    text = source.url || source.title || source.source || ''
                } else {
                    text = source || ''
                }
                if (text !== '') {
                    sources_text.push(text)
                }
            })
            return sources_text.join(' · ')
        },
        get_address_stock_in_vender(article, prop) {
            if (typeof article != 'undefined' && typeof prop != 'undefined') {

                let address_id = prop.key.substr(8)

                let article_address = article.addresses.find(address => address.id == address_id)

                if (typeof article_address != 'undefined') {

                    /*
                        🔴 Devuelve el valor CRUDO, no el texto formateado. Quien le pone los
                        separadores es propertyText(), en su rama de prop.function.

                        El motivo: las props que usan esta funcion llevan `is_stock: true`
                        (buscador-articulos/Index.vue y remito/header-form/ArticleName.vue), y
                        TableComponent decide con ese valor si la celda va en rojo. Si esta funcion
                        devuelve '1.234,50', el numero deja de poder leerse y toda la columna se
                        pinta como si no hubiera stock.
                    */
                    return article_address.pivot.amount
                }
                return null
            }
        },
        get_price_type_price_in_search_modal(article, prop) {
            if (typeof article == 'undefined' || typeof prop == 'undefined' || !prop.key) {
                return ''
            }
            const price_type_id = Number(prop.key.substr('price_type_'.length))
            if (!article.price_types || !article.price_types.length) {
                return ''
            }
            // Con «Vendo en dólares» prendido pero el artículo SIN ninguna fila por moneda (cuenta recién
            // activada, todavía sin sembrar), se cae al precio de la pivot como en un negocio sin dólares.
            if (this.hasExtencion('ventas_en_dolares') && (article.price_type_monedas || []).length) {
                const price_type_monedas = (article.price_type_monedas || []).filter(_price_type => {
                    return _price_type.price_type_id == price_type_id
                })
                if (!price_type_monedas.length) {
                    return ''
                }
                let display = ''
                const pesos = price_type_monedas.find(p => p.moneda_id == 1)
                if (
                    pesos
                    && typeof pesos.final_price != 'undefined'
                    && pesos.final_price !== ''
                    && pesos.final_price !== null
                    && pesos.final_price != 0
                ) {
                    display = this.price(pesos.final_price)
                }
                const dolar = price_type_monedas.find(p => p.moneda_id == 2)
                if (
                    dolar
                    && typeof dolar.final_price != 'undefined'
                    && dolar.final_price !== ''
                    && dolar.final_price !== null
                    && dolar.final_price != 0
                ) {
                    display += (display ? ' | ' : '') + this.price(dolar.final_price) + ' USD'
                }
                return display
            }
            const article_price_type = article.price_types.find(_price_type => {
                return _price_type.id == price_type_id
            })
            if (typeof article_price_type == 'undefined') {
                return ''
            }
            return this.price(article_price_type.pivot.final_price)
        },
        /**
         * Hora de creacion en 24 horas («13:16»). Hasta la ronda 6 de la prueba gratuita
         * (15/11/2026) era 'h:mm' sin a. m./p. m., y una venta de las 13:16 se veia «1:16», igual que
         * una de la madrugada. La usa solo la columna «Hora» de movimiento_caja (Tesorería →
         * Movimientos de caja).
         *
         * @param {Object} model Con created_at.
         * @returns {String|undefined}
         */
        get_hora_from_created_at(model) {
            if (model.created_at) {
                return moment(model.created_at).format('HH:mm')
            }
        },
        get_variants_for_deposit_movement(prop, article) {
            console.log('get_variants_for_deposit_movement, article:')
            console.log(article)

            let options = [{
                value: 0,
                text: 'Variante'
            }]

            article.article_variants.forEach(variant => {

                options.push({
                    value: variant.id,
                    text: variant.variant_description
                })
            })

            return options
        },

        /*
           Movimientos de deposito (mision movimientos-deposito-auditoria, 3/10/2026).

           Funciones globales que consumen src/models/deposit_movement.js (disabled_function) y
           src/models/deposit_movement_status.js (form_disabled_to_edit_function y nota_function),
           mas los componentes de src/components/listado/components/horizontal-nav/deposit-movements/.

           🔴 Los nombres llevan el prefijo `deposit_movement_` a proposito: este archivo es un mixin
           GLOBAL, y un metodo de un mixin local con el mismo nombre pisa al global en silencio.

           La guarda real esta en el backend (DepositMovementController@update y @move_stock); estas
           funciones solo reflejan en la pantalla lo que el backend va a aceptar, para que el
           usuario no edite algo que despues le van a rechazar.
        */

        /**
         * Si el stock de un movimiento de deposito YA SE MOVIO. Es el UNICO criterio de "stock
         * movido" de la SPA: lo usan los bloqueos de abajo, el boton "Mover stock", el distintivo
         * de la fila, el aviso del formulario, la tabla de solo lectura y el boton Eliminar.
         *
         * 🔴 Cuenta `stock_moved_at` O `recibido_at`, igual que el backend (ajuste del 3/10/2026,
         * compatibilidad con el frente viejo). Mientras un cliente tenga los dos frentes andando
         * sobre la misma base, el frente con el codigo anterior traslada el stock al pasar el
         * movimiento a "Recibido" y solo escribe `recibido_at`: no conoce `stock_moved_at`. Si aca
         * se mirara solo `stock_moved_at`, ese movimiento seguiria mostrando "Mover stock" y se
         * podria trasladar dos veces. Al reves tambien esta cubierto: el "Mover stock" nuevo llena
         * `recibido_at`, que es lo que el frente viejo mira para no volver a trasladar.
         *
         * @param {Object} model el movimiento de deposito.
         * @returns {Boolean} true si el stock ya se movio por cualquiera de los dos caminos.
         */
        deposit_movement_stock_movido(model) {
            return !!(model && (model.stock_moved_at || model.recibido_at))
        },

        /**
         * Si los DATOS de un movimiento de deposito ya creado (empleado, estado y notas) quedan
         * de solo lectura.
         *
         * Se bloquean cuando el movimiento ya existe y el usuario no tiene el permiso
         * `deposit_movement.update` ("Editar movimientos de deposito (estado, depositos y notas)").
         * En un alta nunca se bloquean: el alta no depende de `deposit_movement.update` sino de
         * `deposit_movement.store` ("Crear movimientos de deposito"), que decide si el modal ofrece
         * el "Crear" (ver `puede_crear` en deposit-movements/modal/Index.vue). Quien llega a un
         * formulario de alta ya puede crear, y llena el estado, el empleado y las notas sin
         * necesitar el permiso de edicion. El dueño pasa siempre, porque `can()` le devuelve true.
         *
         * @param {Object} model el movimiento de deposito que muestra el formulario.
         * @returns {Boolean} true si los campos tienen que quedar deshabilitados.
         */
        deposit_movement_datos_bloqueados(model) {
            if (!model || !model.id) {
                return false
            }
            return !this.can('deposit_movement.update')
        },

        /**
         * Si los depositos de ORIGEN y DESTINO de un movimiento ya creado quedan de solo lectura.
         *
         * Igual que los datos (sin permiso de edicion) y, ademas, cuando el stock del movimiento
         * ya se movio (`deposit_movement_stock_movido`): el traslado se hizo entre ESOS dos
         * depositos, y cambiarlos dejaria el registro diciendo algo que no paso. El backend lo
         * rechaza con un 422.
         *
         * @param {Object} model el movimiento de deposito que muestra el formulario.
         * @returns {Boolean} true si los selects de deposito tienen que quedar deshabilitados.
         */
        deposit_movement_depositos_bloqueados(model) {
            if (!model || !model.id) {
                return false
            }
            if (this.deposit_movement_datos_bloqueados(model)) {
                return true
            }
            return this.deposit_movement_stock_movido(model)
        },

        /**
         * Si los ARTICULOS de un movimiento ya creado quedan bloqueados (no se agregan, no se
         * quitan, no se cambian cantidades).
         *
         * Se bloquean por cualquiera de dos motivos:
         * - el stock del movimiento ya se movio (`deposit_movement_stock_movido`: boton "Mover
         *   stock", o "Recibido" desde el frente viejo): los articulos son el registro de lo que
         *   se traslado, y a partir de ahi no cambian nunca mas;
         * - el usuario no tiene el permiso `deposit_movement.update_articles`.
         *
         * La consume el prop `articles` del modelo (apaga el buscador) y los slots `#articles` del
         * modal del listado y de las alertas, que en ese caso cambian la tabla editable por una de
         * solo lectura (ArticulosSoloLectura.vue).
         *
         * @param {Object} model el movimiento de deposito.
         * @returns {Boolean} true si los articulos no se pueden tocar.
         */
        deposit_movement_articulos_bloqueados(model) {
            if (!model || !model.id) {
                return false
            }
            if (this.deposit_movement_stock_movido(model)) {
                return true
            }
            return !this.can('deposit_movement.update_articles')
        },

        /**
         * Texto de cuando y quien movio el stock de un movimiento: "el 03/10/2026 14:35 por Juan".
         *
         * - Con `stock_moved_at` (boton "Mover stock"): esa fecha, y "por Nombre" si se sabe quien
         *   fue. Los movimientos viejos que la migracion marco como movidos tienen el usuario en
         *   NULL: para esos sale solo la fecha ("el 03/10/2026 14:35").
         * - Con solo `recibido_at` (el frente viejo lo traslado al pasarlo a "Recibido", ver
         *   `deposit_movement_stock_movido`): esa fecha, sin "por", porque el frente viejo no
         *   registra quien.
         *
         * Las dos columnas no estan casteadas en el modelo de Laravel, asi que llegan como texto
         * "AAAA-MM-DD hh:mm:ss" en la hora de la app (Argentina) y moment las lee como hora local
         * del navegador. Si algun dia se castean, llegan en ISO con zona y moment las convierte
         * igual: el texto no cambia.
         *
         * @param {Object} model el movimiento de deposito.
         * @returns {String} el texto, o '' si el stock todavia no se movio.
         */
        deposit_movement_stock_movido_texto(model) {
            if (!model) {
                return ''
            }
            if (model.stock_moved_at) {
                let texto = 'el ' + moment(model.stock_moved_at).format('DD/MM/YYYY HH:mm')
                if (model.stock_moved_user && model.stock_moved_user.name) {
                    texto += ' por ' + model.stock_moved_user.name
                }
                return texto
            }
            if (model.recibido_at) {
                return 'el ' + moment(model.recibido_at).format('DD/MM/YYYY HH:mm')
            }
            return ''
        },

        /**
         * Si un estado de movimiento de deposito es uno de los FIJOS del sistema ("En proceso" y
         * "Recibido"): las filas globales con `user_id` en NULL.
         *
         * Esos dos no se renombran ni se borran: en las bases compartidas los usan muchos comercios
         * a la vez. La consume src/models/deposit_movement_status.js como
         * `form_disabled_to_edit_function` (deja todo el formulario de solo lectura) y
         * src/common-vue/views/Abm.vue para esconder Guardar y Eliminar. El backend igual
         * responde 403 si alguien lo intenta.
         *
         * @param {Object} model el estado de movimiento de deposito.
         * @returns {Boolean} true si es un estado fijo ya guardado.
         */
        deposit_movement_status_es_fijo(model) {
            return !!(model && model.id && !model.user_id)
        },

        /**
         * Nota permanente debajo del campo "Nombre" de un estado de movimiento de deposito
         * (`nota_function` de src/models/deposit_movement_status.js): avisa por que un estado fijo
         * no se deja editar. Para los estados propios no dice nada.
         *
         * @param {Object} model el estado de movimiento de deposito.
         * @returns {String} el aviso, o '' si el estado es propio o todavia no se guardo.
         */
        deposit_movement_status_nota_fijo(model) {
            if (this.deposit_movement_status_es_fijo(model)) {
                return 'Este estado viene con el sistema: no se puede cambiar ni eliminar.'
            }
            return ''
        },
        /**
         * Si una unidad de medida es de las que vienen con el sistema (ya guardada y sin dueño). Esas
         * no se editan ni se borran. La consumen src/models/unidad_medida.js como
         * `form_disabled_to_edit_function` y src/common-vue/views/Abm.vue.
         *
         * @param {Object} model la unidad de medida.
         * @returns {Boolean}
         */
        unidad_medida_es_del_sistema(model) {
            return !!(model && model.id && !model.user_id)
        },

        /**
         * Nota permanente debajo del "Nombre" de una unidad de medida del sistema.
         *
         * @param {Object} model la unidad de medida.
         * @returns {String} el aviso, o '' si es propia o todavia no se guardo.
         */
        unidad_medida_nota_sistema(model) {
            if (this.unidad_medida_es_del_sistema(model)) {
                return 'Esta unidad viene con el sistema: no se puede cambiar ni eliminar.'
            }
            return ''
        },

        /**
         * `v_if_function` del campo "Equivalencia": sólo en las unidades propias de una familia con
         * conversión.
         *
         * @param {Object} prop Definicion declarativa del campo (va por firma comun, no se usa).
         * @param {Object} model la unidad de medida.
         * @returns {Boolean}
         */
        unidad_medida_muestra_equivalencia(prop, model) {
            return !this.unidad_medida_es_del_sistema(model) && !(model && model.family === 'other')
        },

        /**
         * Nota en vivo debajo del campo "Equivalencia".
         *
         * @param {Object} model la unidad de medida que se esta cargando.
         * @returns {String}
         */
        unidad_medida_nota_equivalencia(model) {
            return nota_de_equivalencia(model)
        },

        /**
         * `select_grouping_function` de src/models/unidad_medida.js: agrupa por familia las opciones
         * de los selects de unidad de medida.
         *
         * @param {Array} options Opciones planas [{ value, text }].
         * @param {Array} models Unidades del store.
         * @returns {Array} Opciones sueltas y grupos { label, options }.
         */
        agrupar_unidades_de_medida_por_familia(options, models) {
            return agrupar_opciones_por_familia(options, models)
        },

        /**
         * Opciones del select "Estado" de cada insumo de una ruta de receta.
         *
         * Filtra los estados por el grupo de la ruta que se esta editando. Si la ruta no tiene
         * grupo, devuelve todos los estados de la cuenta, que es como funcionaba hasta ahora.
         *
         * El segundo argumento es el ARTICULO de la fila (asi lo llama PivotProp.vue), no la
         * ruta: la ruta se lee del store, que es donde el formulario deja el modelo que se esta
         * editando (display.js -> setModel -> commit('recipe_route/setModel')).
         *
         * Si no se puede resolver la ruta, devuelve TODOS los estados. Nunca una lista vacia:
         * dejaria al usuario sin poder cargar el insumo.
         *
         * @param {Object} prop Definicion declarativa del campo (va por firma comun, no se usa).
         * @param {Object} article Articulo insumo de la fila (va por firma comun, no se usa).
         * @returns {Array<{value: number, text: string}>}
         */
        opciones_de_estados_del_grupo_de_la_ruta(prop, article) {
            let options = [{ value: 0, text: 'Seleccione Estado' }]
            let route = this.$store.state.recipe_route.model
            let group_id = route && route.order_production_status_group_id ? route.order_production_status_group_id : null

            this.$store.state.order_production_status.models.forEach(status => {
                if (group_id && status.order_production_status_group_id != group_id) {
                    return
                }
                options.push({ value: status.id, text: status.name })
            })

            return options
        },
        disabled_edit_pending(pending) {
            if (pending.es_recurrente) {
                console.log('no se puede editar el pending '+pending.detalle)
                return true
            }
            console.log('SI se puede editar el pending '+pending.detalle)
            return false
        },

        // Se llama para mostrar el precio en la tabla de resultados en modal vender
        get_price_formateado(article, prop) {

            return this.price(article.final_price)
        },
        
        btn_comision_venta(seller_commission, prop) {

            if (seller_commission.sale) {
                return 'Venta N° '+seller_commission.sale.num
            } else if (seller_commission.sale_id) {
                return 'Ver venta'
            }
            return ''
        },
        get_price_with_discount_in_vender(article, prop) {
            if (typeof article != 'undefined' && typeof prop != 'undefined') {

                let price = article.final_price

                price = this.aplicar_monto_descuento(price, prop.key.substr(15))

                // 🔴 Sin redondear, y es a proposito. Esta es la columna con el nombre del metodo
                // de pago en el buscador de Vender: el numero que el vendedor le lee al cliente.
                // El precio que llega aca ya tiene aplicado el descuento por forma de pago, y el
                // backend NUNCA redondea despues de un descuento -- ArticleHelper::redondear() se
                // aplica una sola vez, sobre el precio de catalogo. El importe que la venta cobra
                // tampoco se redondea. Cuando esto llamaba a redondear(), un cliente con "de a 50"
                // y 12% de descuento veia $900 en esta columna y el sistema le cobraba $880.
                // La regla, decidida el 11/8/2026: la SPA no redondea, muestra lo que se cobra.
                return this.price(price)
            }
        },
        cajaGetColor(caja) {
            if (caja.abierta) {

                return 'caja-abierta'
            }
            return 'caja-cerrada'
        },
        pendingGetColor(pending) {
            if (pending.fecha_realizacion) {

                if (this.pending_vencido(pending)) {

                    return 'pending-vencida'
                }

                let dias_restantes_en_amarillo = this.$store.state.pending.dias_restantes_en_amarillo

                if (moment(pending.fecha_realizacion).diff(moment().startOf('day'), 'days') <= dias_restantes_en_amarillo) {

                    return 'pending-amarillo'
                }
            }
        },
        pending_tiempo_restantes(pending) {
            if (pending.fecha_realizacion) {

                console.log('fecha_realizacion de '+pending.detalle+': '+pending.fecha_realizacion)
                if (this.pending_vencido(pending)) {

                    return 'VENCIDO '+this.since(pending.fecha_realizacion)
                } 
                
                return this.until(pending.fecha_realizacion)
            }
            return null
        },
        pending_vencido(pending) {
            return moment(pending.fecha_realizacion).isBefore(moment().startOf('day'))
        },
        /**
         * v_if_function de los campos "Deposito" de los formularios (provider_order, promocion_vinoteca):
         * se muestran desde la SEGUNDA sucursal del negocio.
         *
         * Misión sucursal-siempre (23/10/2026, D1): con una sola sucursal el campo no se ve ni se
         * exige (common-vue/components/model/Index.vue no exige un campo que no se muestra), viaja en
         * 0 como en un negocio sin sucursales y la API usa la principal (D3).
         *
         * Recibe (prop, model) como todo v_if_function, pero no los necesita: depende solo de cuántas
         * sucursales tiene el negocio.
         *
         * @returns {Boolean}
         */
        mostrar_campo_de_sucursal() {
            return this.muestra_sucursales
        },
        show_btn_repartir_stock(prop, article) {
            if (article.id
                && !article.addresses.length 
                && article.stock != null
                && article.stock > 0
                && !article.article_variants.length) {
                return true 
            }
            return false
        },
        saleGetColor(sale) {
            if (this.route_name == 'deposito-para-checkear' && sale.printed) {
                return 'sale-printed'
            }
        },
        search_from_api_in_provider_order() {
            return !this.download_articles
        },
        articles_to_search_in_recipe() {
            let articles = [] 
            this.$store.state.recipe.models.forEach(recipe => {
                articles.push(recipe.article)
            })
            return articles
        },
        get_articles_para_checkear_from_articles_pre_import(articles_pre_import) {
            return articles_pre_import.articles.length
        },
        articleRecipeHasAddresses(prop, recipe) {
            console.log('articleRecipeHasAddresses')
            console.log(recipe)
            if (recipe.article) {
                let store_article = this.$store.state.article.models.find(_article => {
                    return _article.id == recipe.article_id 
                })
                if (typeof store_article != 'undefined') {
                    return store_article.addresses.length 
                }
            }
            return false 
        },
        // checkOrderArticlesAddresses() {
        //     let ok = true
        //     console.log(this.owner)
        //     if (this.owner.online_configuration.save_sale_after_finish_order) {
        //         let order = this.$store.state.order.model 
        //         let addresses = this.$store.state.address.models 
                
        //         if (addresses.length && !order.address_id) {
                    
        //             this.$toast.error('Indique un deposito')
        //             ok = false 
        //         } 
        //     }
        //     return ok
        // },
		getFunctionValue(prop, model) {
			return this[prop.function](model, prop)
		},
        getOrderAddress(prop, model) {
            if (this.model.address) {
                return texto_de_calle(this.model.address)
            }
        },
        /**
         * Etiqueta legible de la modalidad de entrega del pedido online.
         *
         * Desde la misión formas-envio-direcciones-maps (19/10/2026) distingue la forma de envío
         * propia del comercio ("Envío propio: Acordar con el vendedor") del correo de Zipnova. "Es
         * Zipnova" se decide como en la API (`envio_va_por_zipnova`, espejo de
         * `Order::envio_va_por_zipnova()`), no solo por tener `envio_opcion`.
         *
         * @param {object} order
         * @returns {string}
         */
        getOrderDeliverLabel(order) {
            if (envio_va_por_zipnova(order)) {
                return 'Envío a domicilio (Zipnova)'
            }
            // Misión envios-andreani: el pedido eligió Andreani en la tienda (se despacha a mano)
            if (envio_va_por_andreani(order)) {
                return 'Envío por Andreani'
            }
            if (Number(order.deliver) === 1) {
                if (order.delivery_zone && order.delivery_zone.name) {
                    return 'Envío propio: ' + order.delivery_zone.name
                }
                return 'Envio a domicilio'
            }
            return 'Retiro por local'
        },
        /**
         * Opción de envío por correo que eligió el comprador (`orders.envio_opcion`, §2.4 del plan
         * zipnova-envios), o null si el pedido no la tiene.
         *
         * Tolera que venga como string JSON (un backend sin el cast `array`) para que el listado
         * no se rompa en un cliente con la SPA nueva y la API vieja.
         *
         * @param {object} order
         * @returns {object|null}
         */
        order_envio_opcion(order) {
            if (!order || !order.envio_opcion) {
                return null
            }
            if (typeof order.envio_opcion == 'string') {
                try {
                    return JSON.parse(order.envio_opcion)
                } catch (e) {
                    return null
                }
            }
            return order.envio_opcion
        },
        /**
         * Columna "Envío" del listado de pedidos: en qué está el envío por correo, o con qué forma
         * propia del comercio sale ("Envío propio: Acordar con el vendedor").
         *
         * Un pedido con forma propia no muestra nunca "Sin generar": no hay nada que generar en
         * Zipnova (misión formas-envio-direcciones-maps, 19/10/2026).
         *
         * @param {object} order
         * @returns {string}
         */
        getOrderEnvioEstado(order) {
            if (order.envio) {
                let texto = order.envio.status_name
                    ? order.envio.status_name
                    : (order.envio.status ? order.envio.status : 'Generado')
                if (order.envio.status == 'error') {
                    texto += ' ⚠'
                }
                return texto
            }
            if (envio_va_por_zipnova(order)) {
                return 'Sin generar'
            }
            // Misión envios-andreani: no hay nada que generar por API, el comercio lo carga en el portal
            if (envio_va_por_andreani(order)) {
                return 'Andreani (a despachar)'
            }
            if (Number(order.deliver) === 1) {
                if (order.delivery_zone && order.delivery_zone.name) {
                    return 'Envío propio: ' + order.delivery_zone.name
                }
                return 'Envío propio'
            }
            return 'Retiro'
        },
        /**
         * "Envío elegido" del formulario del pedido: "{correo} · {servicio} · $ {precio} · llega
         * {dd/mm}" para una opción de Zipnova o de Andreani, o la forma de envío propia del negocio con su costo
         * ("Acordar con el vendedor · A convenir", "Reparto en la ciudad · $ 3.000").
         *
         * 🔴 Una forma propia con el costo a convenir dice "A convenir", nunca "Gratis" ni "$ 0": no
         * es un envío sin cargo, es un costo que el vendedor arregla con el comprador.
         *
         * @param {object} order
         * @returns {string}
         */
        getOrderEnvioResumen(order) {
            let opcion = (envio_va_por_zipnova(order) || envio_va_por_andreani(order)) ? this.order_envio_opcion(order) : null
            if (opcion) {
                let partes = []
                if (opcion.carrier_name) {
                    partes.push(opcion.carrier_name)
                }
                if (opcion.service_name) {
                    partes.push(opcion.service_name)
                }
                if (opcion.envio_gratis || Number(opcion.precio) === 0) {
                    partes.push('Gratis')
                } else if (opcion.precio) {
                    partes.push(this.price(opcion.precio))
                }
                if (opcion.estimated_delivery) {
                    partes.push('llega ' + moment(opcion.estimated_delivery).format('DD/MM'))
                }
                return partes.join(' · ')
            }
            if (order.delivery_zone && order.delivery_zone.name) {
                let texto = order.delivery_zone.name
                if (es_forma_propia_a_convenir(order.delivery_zone)) {
                    texto += ' · A convenir'
                } else {
                    // Lo que se cobró (foto del pedido) o el precio vivo; una foto en 0 es envío gratis.
                    let precio_cobrado = precio_de_forma_propia_del_pedido(order)
                    let foto = order.envio_zona_precio
                    if (precio_cobrado > 0) {
                        texto += ' · ' + this.price(precio_cobrado)
                    } else if (foto !== null && typeof foto != 'undefined' && foto !== '') {
                        texto += ' · Gratis'
                    }
                }
                return texto
            }
            return ''
        },
        /**
         * Formulario del cheque (misión cheque-edicion-acotada, 8/10/2026): el Cliente de solo
         * lectura se muestra únicamente en un cheque recibido. Es v_if_function y no `v_if` porque
         * showProperty() compara `typeof v_if == 'array'`, que nunca se cumple.
         *
         * @param {object} prop
         * @param {object} model El cheque.
         * @returns {boolean}
         */
        cheque_es_recibido(prop, model) {
            return !!model && model.tipo === 'recibido'
        },
        /**
         * Idem para el Proveedor de solo lectura: solo en un cheque emitido.
         *
         * @param {object} prop
         * @param {object} model El cheque.
         * @returns {boolean}
         */
        cheque_es_emitido(prop, model) {
            return !!model && model.tipo === 'emitido'
        },
        /**
         * `v_if_function` del formulario de Diseño de PDF (misión diseno-ticket-comandera, 9/10/2026):
         * esconde los campos que un ticket de comandera no tiene ("Predeterminado WhatsApp (remito)",
         * "Predeterminado WhatsApp (factura ARCA)", "Predeterminado Tienda (ecommerce)" y "Mostrar
         * pie de página en cada hoja") cuando el tipo de hoja elegido es un rollo (`sheet_type.height`
         * null, D2 del plan). El selector "Hoja o comandera" deja el objeto en `model.sheet_type` al
         * elegir, así que se esconden en el momento, sin guardar. La API igual los fuerza en false en
         * un ticket (D4).
         *
         * Va en un mixin GLOBAL a propósito: showProperty() también se evalúa en la tabla del ABM
         * (Tr.vue), y un v_if_function que no existe ahí rompe el render de la fila.
         *
         * @param {object} prop
         * @param {object} model El diseño de PDF.
         * @returns {boolean}
         */
        pdf_column_profile_campo_de_hoja(prop, model) {
            return !es_perfil_de_ticket(model)
        },
        /**
         * `v_if_function` de "Lista de precios del PDF" (src/models/pdf_column_profile.js, misión
         * pdf-articulos-listas-cc): solo se ofrece cuando el negocio muestra listas (el flag, salvo que
         * la única lista sea la «Precio final») o trabaja en el modo "listas por extensión" (flag apagado
         * + extensión de precios por categoría o rango, misión soporte-t179-m47). Si el store de listas está vacío lo pide una vez, así
         * el select tiene opciones. Va en este mixin GLOBAL por lo mismo que
         * `pdf_column_profile_campo_de_hoja`: showProperty() también se evalúa en la tabla del ABM.
         *
         * @param {object} prop
         * @param {object} model El diseño de PDF.
         * @returns {boolean}
         */
        pdf_column_profile_muestra_listas(prop, model) {
            // También en el modo "listas por extensión" (flag apagado + precios por categoría o rango, D5).
            const muestra = this.$store.getters['price_type/muestra_listas'] || this.$store.getters['price_type/muestra_listas_por_extension']
            const listas_cargadas = this.$store.state.price_type && this.$store.state.price_type.models.length
            // Con el flag apagado el getter por extensión necesita las listas cargadas para dar true: se piden
            // también cuando la cuenta tiene una de las dos extensiones de precios por lista.
            const puede_ser_por_extension = !!this.hasExtencion('lista_de_precios_por_categoria')
                || !!this.hasExtencion('lista_de_precios_por_rango_de_cantidad_vendida')
            if ((muestra || puede_ser_por_extension) && !listas_cargadas && !this.pedido_de_listas_del_pdf) {
                // Marca para pedirlas una sola vez (showProperty se evalúa en cada render).
                this.pedido_de_listas_del_pdf = true
                this.$store.dispatch('price_type/getModels')
                    .then(function () {})
                    .catch(function () {})
            }
            return !!muestra
        },
        /**
         * `v_if_function` de "Envío elegido": solo tiene sentido en un pedido con envío a
         * domicilio.
         *
         * @param {object} prop
         * @param {object} model
         * @returns {boolean}
         */
        mostrar_order_envio_resumen(prop, model) {
            return !!model && Number(model.deliver) === 1
        },
        /**
         * `v_if_function` del Precio de una forma de envío propia (src/models/delivery_zone.js,
         * misión formas-envio-direcciones-maps, 19/10/2026): solo se carga cuando la forma cobra un
         * precio fijo. Con "El costo se coordina con el comprador" tildado se esconde, porque la
         * tienda no cobra nada y la API guarda el precio en 0.
         *
         * Va en este mixin GLOBAL por lo mismo que `pdf_column_profile_campo_de_hoja`: showProperty()
         * también se evalúa en la tabla del ABM, y un v_if_function que no existe ahí rompe la fila.
         *
         * @param {object} prop
         * @param {object} model La forma de envío.
         * @returns {boolean}
         */
        delivery_zone_cobra_precio(prop, model) {
            return !es_forma_propia_a_convenir(model)
        },
        /**
         * `v_if_function` de "El costo se coordina con el comprador" (src/models/delivery_zone.js):
         * la casilla se ofrece solo si la API tiene la columna `delivery_zones.costo_a_convenir`.
         * Contra una API vieja se tildaría, no se guardaría, y la forma quedaría cobrando el precio
         * (que además se esconde al tildarla).
         *
         * - Forma ya guardada: la API manda la clave si tiene la columna.
         * - Forma nueva: el modelo se arma con las props de src/models/delivery_zone.js y trae la
         *   clave siempre, así que no dice nada de la API. Se mira una forma ya cargada en el store
         *   y, si no hay ninguna, la configuración de la tienda: `ofrecer_envio_zipnova` sale de la
         *   MISMA migración que `costo_a_convenir` (2026_10_19_100200 de empresa-api). Sin ninguna
         *   de las dos señales no se ofrece.
         *
         * @param {object} prop
         * @param {object} model La forma de envío.
         * @returns {boolean}
         */
        mostrar_costo_a_convenir(prop, model) {
            if (model && model.id) {
                return typeof model.costo_a_convenir != 'undefined'
            }
            let store_formas = this.$store.state.delivery_zone
            let formas = store_formas && Array.isArray(store_formas.models) ? store_formas.models : []
            if (formas.length) {
                return typeof formas[0].costo_a_convenir != 'undefined'
            }
            let store_configuracion = this.$store.state.online_configuration
            let configuraciones = store_configuracion && Array.isArray(store_configuracion.models) ? store_configuracion.models : []
            if (configuraciones.length) {
                return typeof configuraciones[0].ofrecer_envio_zipnova != 'undefined'
            }
            return false
        },
        /**
         * `v_if_function` de los dos campos de envío gratis de la forma de envío (misión
         * truvari-carrito-entrega-pago, 26/11/2026): "Envío gratis desde (monto de compra)" y
         * "Envío gratis si el pedido tiene un combo o promoción".
         *
         * No se ofrecen en una forma a convenir (no cobra nada) ni contra una API vieja, que no
         * guardaría los campos. Mismo criterio que `mostrar_costo_a_convenir`: una forma guardada
         * dice la verdad por sí misma; una nueva mira la primera forma cargada en el store. Sin
         * ninguna señal no se ofrecen.
         *
         * @param {object} prop
         * @param {object} model La forma de envío.
         * @returns {boolean}
         */
        mostrar_envio_gratis_de_forma(prop, model) {
            if (!model || es_forma_propia_a_convenir(model)) {
                return false
            }
            if (model.id) {
                return typeof model.envio_gratis_desde != 'undefined'
            }
            let store_formas = this.$store.state.delivery_zone
            let formas = store_formas && Array.isArray(store_formas.models) ? store_formas.models : []
            if (formas.length) {
                return typeof formas[0].envio_gratis_desde != 'undefined'
            }
            return false
        },
        /**
         * Columna "Costo" de la tabla de Formas de envío propias: "A convenir" si el costo se
         * coordina con el comprador, o el precio. Nunca "$ 0" para una forma a convenir: el precio
         * guardado es 0 justamente porque no se cobra en la tienda.
         *
         * @param {object} model La forma de envío.
         * @returns {string}
         */
        getDeliveryZoneCostoTexto(model) {
            if (!model) {
                return ''
            }
            if (es_forma_propia_a_convenir(model)) {
                return 'A convenir'
            }
            let texto = this.price(model.price)
            // Reglas de envío gratis (misión truvari-carrito-entrega-pago): sólo si están cargadas.
            if (Number(model.envio_gratis_desde) > 0) {
                texto += ' · gratis desde ' + this.price(model.envio_gratis_desde)
            }
            if (Number(model.envio_gratis_con_combo) === 1) {
                texto += ' · gratis con combos'
            }
            return texto
        },
        /**
         * `v_if_function` de "Ofrecer envío por correo con Zipnova" en la configuración de la
         * tienda (src/models/online_configuration.js): solo con "Ofrecer opcion de envio en la
         * Tienda" prendido, y solo si la API manda la columna `ofrecer_envio_zipnova`.
         *
         * 🔴 Lo segundo no es decorativo. Contra una API vieja (sin la columna) la clave no viene,
         * el interruptor se dibujaría apagado (`Number(undefined) === 1` es falso) y la tienda
         * seguiría ofreciendo Zipnova: el dueño leería lo contrario de lo que pasa.
         *
         * @param {object} prop
         * @param {object} model La configuración de la tienda online.
         * @returns {boolean}
         */
        mostrar_ofrecer_envio_zipnova(prop, model) {
            if (!model || Number(model.has_delivery) !== 1) {
                return false
            }
            return typeof model.ofrecer_envio_zipnova != 'undefined'
        },
        mostrar_contacto_whatsapp(prop, model) {
            // Una API anterior no guarda estos campos: evitar ofrecer una edición sin efecto.
            return !!model && typeof model[prop.key] != 'undefined'
        },
        /**
         * `v_if_function` de la casilla «Recibir por WhatsApp el aviso de pedido nuevo de tu agente personal»
         * (src/models/online_configuration.js, misión whatsapp-aviso-pedido, 25/11/2026). Se ve sólo con la
         * extensión Agentes de IA y si la API ya devuelve el campo (una API anterior no lo guarda: evita ofrecer
         * una casilla sin efecto).
         *
         * @param {Object} prop Definición del campo (viene del modelo declarativo).
         * @param {Object} model Configuración de la tienda que se está editando.
         * @returns {boolean}
         */
        mostrar_aviso_pedido_por_whatsapp(prop, model) {
            return !!model && typeof model[prop.key] != 'undefined' && !!this.hasExtencion('agentes_ia')
        },
        mostrar_reservar_stock_pedidos_web(prop, model) {
            return !!(this.is_owner && model && typeof model.reservar_stock_pedidos_web != 'undefined')
        },
        /**
         * `v_if_function` genérico para casillas que una API vieja todavía no persiste (misión
         * carritos-ajuste-stock): se muestra sólo si el modelo trae la clave de la propiedad,
         * con cualquier valor (incluidos false y 0). Sin la clave la casilla se dibujaría
         * apagada sin que la tienda respete esa elección.
         *
         * @param {object} prop Propiedad declarada en el modelo (usa `prop.key`).
         * @param {object} model Modelo que llega de la API.
         * @returns {boolean} true si hay que mostrar la casilla.
         */
        mostrar_si_la_api_manda_la_clave(prop, model) {
            return !!model && typeof model[prop.key] != 'undefined'
        },
        mostrar_filtro_de_puntos_por_medio(prop, model) {
            if (model.id) {
                return Object.prototype.hasOwnProperty.call(model, 'filtrar_por_medio_de_pago')
                    && Array.isArray(model.current_acount_payment_methods)
            }
            return this.$store.state.sistema_de_puntos.filtrado_por_medio_de_pago_disponible
        },
        mostrar_medios_de_puntos(prop, model) {
            return this.mostrar_filtro_de_puntos_por_medio(prop, model)
                && Boolean(Number(model.filtrar_por_medio_de_pago))
        },
        /**
         * Una columna migrada puede viajar en el modelo de una API que todavía no la sabe guardar.
         *
         * @param {object} prop Campo SEO declarado en el modelo.
         * @param {object} model Configuración o artículo de la API.
         * @returns {boolean} Si el campo llegó con soporte explícito de escritura.
         */
        mostrar_campo_seo_tienda(prop, model) {
            return model?.online_store_seo_editable === true && typeof model[prop.key] != 'undefined'
        },
        /**
         * Muestra el SEO propio sólo si el comercio usa la tienda y su API puede guardar el campo.
         * En el alta, la configuración de la portada confirma la misma migración para un catálogo vacío.
         *
         * @param {object} prop Campo SEO declarado en el modelo.
         * @param {object} model Artículo actual o formulario de alta.
         * @returns {boolean} Si corresponde editar el campo.
         */
        mostrar_seo_tienda_propia(prop, model) {
            if (!model || !this.cumple_extension_de_la_prop(prop)) {
                return false
            }
            if (model.id) {
                return this.mostrar_campo_seo_tienda(prop, model)
            }

            // La portada identifica el soporte para el primer artículo. También sirven filas del catálogo ya cargadas.
            const articulos = this.$store?.state?.article?.models || []
            return this.mostrar_campo_seo_tienda({ key: 'home_seo_title' }, this.owner?.online_configuration)
                || articulos.some(articulo => this.mostrar_campo_seo_tienda(prop, articulo))
        },
        /**
         * ¿La API que respondió es la que guarda una descripción por canal? (misión
         * descripcion-articulo-por-canal). El artículo que llega trae `general_description` (aunque
         * sea null); la API anterior no manda la clave. En el alta el modelo está en blanco y no trae
         * ninguna clave: se mira entonces un artículo ya cargado en el store, si lo hay.
         *
         * @param {object} model Artículo del formulario.
         * @returns {boolean}
         */
        api_manda_descripcion_por_canal(model) {
            if (!model) {
                return false
            }
            if (typeof model.general_description != 'undefined') {
                return true
            }
            if (model.id) {
                return false
            }
            // Alta: la señal explícita del índice de artículos manda aunque el catálogo esté vacío.
            if (this.$store && this.$store.state && this.$store.state.article && this.$store.state.article.description_channels_available === true) {
                return true
            }
            const article_store = this.$store && this.$store.state ? this.$store.state.article : null
            const loaded = article_store && Array.isArray(article_store.models) ? article_store.models : []
            return loaded.some(article => article && typeof article.general_description != 'undefined')
        },
        /**
         * Gate de extensión de la prop. showProperty evalúa `v_if_function` ANTES de
         * `if_has_extencion` y devuelve sin seguir, así que quien declara las dos tiene que respetar
         * la extensión acá.
         *
         * @param {object} prop Propiedad declarada en el modelo.
         * @returns {boolean}
         */
        cumple_extension_de_la_prop(prop) {
            return !prop.if_has_extencion || !!this.hasExtencion(prop.if_has_extencion)
        },
        /**
         * `v_if_function` de «Sólo dentro del horario laboral» (src/models/employee.js): con la extensión y sólo
         * si el empleado puede hablarle al agente; si no puede, el horario no cambia nada.
         *
         * @param {object} prop Propiedad declarada en el modelo.
         * @param {object} model Empleado del formulario.
         * @returns {boolean}
         */
        mostrar_solo_horario_laboral_del_agente(prop, model) {
            return this.cumple_extension_de_la_prop(prop) && Number(model.agent_chat_enabled) === 1
        },
        /**
         * `nota_function` de «Sólo dentro del horario laboral»: avisa que con el negocio sin horarios cargados el
         * interruptor no limita nada. Con `has_data` en null (no se sabe) no se afirma nada.
         *
         * @param {object} model Empleado del formulario.
         * @returns {string} La nota, o vacío.
         */
        nota_horario_laboral_sin_horarios(model) {
            if (Number(model.agent_chat_only_business_hours) !== 1 || this.$store.state.business_hours.has_data !== false) {
                return ''
            }
            return 'Tu negocio todavía no tiene horarios cargados: hasta que los cargues en ABM > Horarios, el agente le responde a toda hora.'
        },
        /**
         * Editores de descripción por canal y nada más que con la API nueva: con la API anterior
         * no se podrían guardar.
         */
        mostrar_descripcion_por_canal(prop, model) {
            return this.cumple_extension_de_la_prop(prop) && this.api_manda_descripcion_por_canal(model)
        },
        /**
         * Campos del formulario viejo (`descripcion`, `meli_descripcion`, tabla «Descripciones»):
         * respaldo mientras la API no manda las claves nuevas.
         */
        mostrar_descripcion_legada(prop, model) {
            return this.cumple_extension_de_la_prop(prop) && !this.api_manda_descripcion_por_canal(model)
        },
        /**
         * `props_to_send_on_save_function` del Listado de artículos. Con la API nueva manda sólo las
         * descripciones HTML que la persona editó (ver utils/descripcion_por_canal.js); con la API
         * anterior deja el payload como estaba.
         *
         * @param {object} model_to_send Modelo que arma ModelIndex.getModelToSend.
         * @returns {object}
         */
        props_descripcion_por_canal_a_enviar(model_to_send) {
            if (!this.api_manda_descripcion_por_canal(this.model)) {
                return model_to_send
            }
            return payload_con_descripciones_editadas(model_to_send, this.model)
        },
        /**
         * La presencia de la preferencia distingue una API que permite configurarla.
         * Al crear la primera lista, puede usarse la opción aunque todavía no exista un catálogo.
         * @param {Object} prop Propiedad declarada en el formulario.
         * @param {Object} model Lista del formulario.
         * @returns {Boolean}
         */
        mostrar_default_margen_proveedor_por_lista(prop, model) {
            if (model && model.id) {
                return typeof model.default_use_provider_margin !== 'undefined'
            }
            const modelos = this.$store.state.price_type.models
            return !modelos.length || modelos.some(lista => typeof lista.default_use_provider_margin !== 'undefined')
        },
        /**
         * Prepara el envío de la ficha manual del Listado, aun sin abrir la solapa Precios.
         * Mantiene el filtro de descripciones por canal y usa las listas del comercio actual.
         * @param {Object} model_to_send
         * @returns {Object}
         */
        props_articulo_listado_a_enviar(model_to_send) {
            const payload = this.props_descripcion_por_canal_a_enviar(model_to_send)
            if (payload.id || (!this.ownerUsesListasDePrecio() && !usa_lista_de_precios(this))) {
                return payload
            }
            return payload_con_margen_proveedor_por_defecto(payload, this.$store.getters['price_type/listas'],
                this.can('article.percentage_gain'))
        },
        mostrar_permitir_pedidos_sin_stock(prop, model) {
            return !!model && typeof model.permitir_pedidos_sin_stock != 'undefined'
        },
        /**
         * "Descuentos y recargos del cliente" del formulario del pedido (misión
         * descuentos-recargos-por-cliente, 23/9/2026): "Descuento Mayorista 10% · Recargo Flete 5%.
         * Los precios del pedido ya los incluyen."
         *
         * El porcentaje sale del PIVOT del pedido (la foto que sacó la tienda al crearlo), no del
         * descuento de hoy: si el dueño lo cambió después, el pedido se cobró con el viejo.
         *
         * 🔴 La aclaración de que los precios ya los incluyen no es decorativa: sin ella, quien
         * mira el pedido tiende a restar el descuento otra vez del total. Al confirmar, la venta
         * recibe estos mismos ajustes con los renglones a precio sin ajustar.
         *
         * @param {object} order
         * @returns {string}
         */
        getOrderAjustesDelCliente(order) {
            let self = this
            let porcentaje = function (model) {
                let valor = model.pivot && model.pivot.percentage != null ? model.pivot.percentage : model.percentage
                return self.porcentaje_es(valor) + '%'
            }
            let partes = []
            ;(order.discounts || []).forEach(function (discount) {
                partes.push('Descuento ' + discount.name + ' ' + porcentaje(discount))
            })
            ;(order.surchages || []).forEach(function (surchage) {
                partes.push('Recargo ' + surchage.name + ' ' + porcentaje(surchage))
            })
            if (!partes.length) {
                return ''
            }
            return partes.join(' · ') + '. Los precios del pedido ya los incluyen.'
        },
        /**
         * `v_if_function` de "Descuentos y recargos del cliente": solo si el pedido tiene alguno.
         * Un pedido de una tienda vieja, o de un comprador sin cliente, no los tiene (y en un
         * cliente sin las tablas, el back ni siquiera manda las relaciones).
         *
         * @param {object} prop
         * @param {object} model
         * @returns {boolean}
         */
        mostrar_order_ajustes_del_cliente(prop, model) {
            if (!model) {
                return false
            }
            let discounts = Array.isArray(model.discounts) ? model.discounts.length : 0
            let surchages = Array.isArray(model.surchages) ? model.surchages.length : 0
            return discounts + surchages > 0
        },
        /**
         * Nombre del TIPO de un método de pago de la tienda (`payment_method_types.name`), o '' si
         * no se puede resolver (misión tienda-cuotas-mercado-pago, 15/10/2026).
         *
         * Se resuelve por el `payment_method_type_id` del modelo contra el store de tipos, que se
         * descarga al iniciar sesión (mixins/call_methods.js). Si el store no lo tiene, se usa la
         * relación embebida que manda la API, pero solo si es del mismo id: tras cambiar el select de
         * "Tipo" en el formulario la relación embebida es la VIEJA y no vale.
         *
         * 🔴 Por nombre y no por id: `payment_method_types` se siembra con firstOrCreate, así que el
         * id de MercadoPago no es el mismo en todas las instalaciones.
         *
         * @param {object} model El método de pago de la tienda (payment_method).
         * @returns {string}
         */
        nombre_del_tipo_de_metodo_de_pago(model) {
            if (!model) {
                return ''
            }
            let tipo_id = Number(model.payment_method_type_id)
            if (!tipo_id) {
                return ''
            }
            let store_de_tipos = this.$store.state.payment_method_type
            let tipos = store_de_tipos && Array.isArray(store_de_tipos.models) ? store_de_tipos.models : []
            let tipo = tipos.find(function (_tipo) {
                return Number(_tipo.id) === tipo_id
            })
            if (!tipo && model.payment_method_type && Number(model.payment_method_type.id) === tipo_id) {
                tipo = model.payment_method_type
            }
            return tipo && tipo.name ? String(tipo.name) : ''
        },
        /**
         * `v_if_function` de "Método de pago de cuenta corriente" (src/models/payment_method.js): el
         * vínculo con las cuotas de la tienda solo existe en un método de tipo MercadoPago. Va como
         * v_if_function y no como `v_if` porque showProperty() compara `typeof v_if == 'array'`, que
         * nunca se cumple.
         *
         * Compara sin espacios ni mayúsculas ("MercadoPago" y "Mercado Pago" valen lo mismo). Un
         * método sin tipo elegido, o con un tipo que el store no conoce, no lo muestra.
         *
         * @param {object} prop
         * @param {object} model El método de pago de la tienda.
         * @returns {boolean}
         */
        es_metodo_de_pago_de_mercado_pago(prop, model) {
            let nombre = this.nombre_del_tipo_de_metodo_de_pago(model)
            return nombre.replace(/\s+/g, '').toLowerCase() === 'mercadopago'
        },
        /**
         * `v_if_function` del editor «Cuotas» (payment_method_installments) de un método de pago de la
         * tienda (src/models/payment_method.js): ese editor es de Payway, así que solo se ve si el tipo
         * del método se llama «Payway» (sin espacios ni mayúsculas).
         *
         * 🔴 Por NOMBRE y no por id: antes era `v_if: ['payment_method_type_id', '=', 2]`, y como
         * Payway ya no se siembra, en instalaciones nuevas el id 2 es «Tarjeta Mercado Pago» (que ignora
         * ese editor). Los ids de `payment_method_types` no son fijos entre instalaciones.
         *
         * @param {object} prop La fila declarada.
         * @param {object} model El método de pago de la tienda.
         * @returns {boolean}
         */
        es_metodo_de_pago_payway(prop, model) {
            return this.nombre_del_tipo_de_metodo_de_pago(model).replace(/\s+/g, '').toLowerCase() === 'payway'
        },
        /**
         * `v_if_function` del select "Método de pago de cuenta corriente" (src/models/payment_method.js)
         * desde la misión tienda-cobro-tarjeta (24/11/2026): el vínculo con las cuotas se ofrece en un
         * método de tipo MercadoPago Y en uno de tipo "Tarjeta Mercado Pago" (cobro con tarjeta dentro
         * de la página), y en ningún otro (Transferencia, Efectivo...).
         *
         * Compara el nombre del tipo sin espacios ni mayúsculas, igual que
         * `es_metodo_de_pago_de_mercado_pago`, que se conserva para sus otros usos.
         *
         * @param {object} prop El select que declara este v_if_function.
         * @param {object} model El método de pago de la tienda.
         * @returns {boolean}
         */
        metodo_de_pago_admite_cuotas_en_la_tienda(prop, model) {
            let nombre = this.nombre_del_tipo_de_metodo_de_pago(model).replace(/\s+/g, '').toLowerCase()
            return nombre === 'mercadopago' || nombre === 'tarjetamercadopago'
        },
        /**
         * Nombre normalizado (sin espacios ni mayúsculas) del tipo del método de pago de un PEDIDO.
         * Usa el tipo embebido que trae la API (`payment_method.payment_method_type`) y, si no vino,
         * lo busca en el store de tipos por `payment_method.payment_method_type_id`.
         *
         * @param {object} order El pedido de la tienda.
         * @returns {string} '' si no se puede resolver.
         */
        nombre_normalizado_del_tipo_del_pedido(order) {
            let metodo = order ? order.payment_method : null
            if (!metodo) {
                return ''
            }
            let nombre = ''
            if (metodo.payment_method_type && metodo.payment_method_type.name) {
                nombre = String(metodo.payment_method_type.name)
            } else {
                nombre = this.nombre_del_tipo_de_metodo_de_pago(metodo)
            }
            return nombre.replace(/\s+/g, '').toLowerCase()
        },
        /**
         * "Medio de pago elegido" del pedido: el nombre del método de pago que el comprador eligió en
         * el checkout (Transferencia, Efectivo, Tarjeta...). Distinto de «Medio de pago cobrado», que
         * es lo que Mercado Pago informó.
         *
         * @param {object} order El pedido.
         * @returns {string} '' si el pedido no tiene método de pago.
         */
        getOrderMetodoDePagoElegido(order) {
            return order && order.payment_method && order.payment_method.name
                ? String(order.payment_method.name)
                : ''
        },
        /**
         * «N° de pago de Mercado Pago» del pedido: el `payment_id` del cobro, como texto.
         *
         * 🔴 Existe porque la clave de la fila (`payment_id`) termina en `_id`: sin `function`,
         * `propertyText` (common-vue/mixins/generals.js) la toma por una relación, busca `model.payment`
         * y devuelve null, y el detalle dibuja la fila con un span vacío. No "simplificar" quitando la
         * `function` de la fila en src/models/order.js.
         *
         * @param {object} order El pedido.
         * @returns {string} '' si el pedido no tiene número de pago.
         */
        getOrderNumeroDePago(order) {
            if (!order || !(Number(order.payment_id) > 0)) {
                return ''
            }
            return String(order.payment_id)
        },
        /**
         * `v_if_function` de la fila «Medio de pago elegido» (src/models/order.js): se ve si el pedido
         * tiene un método de pago con nombre, sea cual sea su tipo.
         *
         * @param {object} prop La fila declarada.
         * @param {object} model El pedido.
         * @returns {boolean}
         */
        mostrar_order_metodo_de_pago(prop, model) {
            return this.getOrderMetodoDePagoElegido(model) !== ''
        },
        /**
         * `v_if_function` de la fila «N° de pago de Mercado Pago» (src/models/order.js): se ve si el
         * pedido tiene un `payment_id` mayor que 0 y su método es de tipo MercadoPago o
         * "Tarjeta Mercado Pago". Una transferencia no muestra la fila aunque traiga un número.
         *
         * @param {object} prop La fila declarada.
         * @param {object} model El pedido.
         * @returns {boolean}
         */
        mostrar_order_numero_de_pago(prop, model) {
            if (!model || !(Number(model.payment_id) > 0)) {
                return false
            }
            let tipo = this.nombre_normalizado_del_tipo_del_pedido(model)
            return tipo === 'mercadopago' || tipo === 'tarjetamercadopago'
        },
        /**
         * `dynamic_options_function` del select "Método de pago de cuenta corriente" de un método de
         * pago de la tienda (src/models/payment_method.js): los métodos de pago de cuenta corriente
         * de siempre, pero con "Seleccione ..." en `null` y no en 0.
         *
         * 🔴 La API devuelve NULL para un método sin vínculo. Con el "Seleccione ..." en 0 ninguna
         * opción coincidía con el valor y el select quedaba EN BLANCO en todos los métodos ya
         * cargados (misma razón por la que el tipo de descuento de un combo ofrece un `null`). Elegir
         * "Seleccione ..." manda null, que la API guarda como NULL (sin vínculo).
         *
         * Reusa getOptions() para armar la lista (mismo orden y mismos nombres que el select de la
         * cuota); lo único que cambia es el valor de la opción vacía.
         *
         * @param {object} prop El select (usa `prop.store`).
         * @param {object} model El método de pago de la tienda.
         * @param {string} model_name
         * @returns {Array<{value: (number|null), text: string}>}
         */
        metodos_de_pago_de_cuenta_corriente_para_vincular(prop, model, model_name) {
            let opciones = this.getOptions({ ...prop, dynamic_options_function: null }, model, model_name)
            return opciones.map(function (opcion) {
                if (opcion.value === 0) {
                    return { value: null, text: opcion.text }
                }
                return opcion
            })
        },
        /**
         * `value_function` del select "Método de pago de cuenta corriente" en un método NUEVO. Sin
         * esto el motor le pone 0 a todo select sin `value` (display.js::getSelectAndCheckboxProps) y
         * no coincidiría con la opción vacía, que vale null. null = sin vínculo.
         *
         * @returns {null}
         */
        metodo_de_pago_vinculado_inicial() {
            return null
        },
        /**
         * `dynamic_options_function` del select «Descuento del cartel» de la plantilla de PDF de
         * ofertas (src/models/article_pdf.js, misión soporte-t173-m52).
         *
         * Opciones: «Sin vincular» (value null, la API guarda NULL y el cartel usa los descuentos de
         * los métodos de pago como siempre) y los descuentos GENERALES del store `discount`: sin
         * cliente (`client_id` vacío) y con 0 < porcentaje < 100, o sea los mismos que la API acepta
         * al guardar. Se respeta el orden del store. Si la plantilla trae un `discount_id` que ya no
         * está entre las opciones (se borró o cambió), se agrega una opción al final para que el
         * select no quede en blanco; al guardar, la API explica qué hacer.
         *
         * @param {object} prop El select (no se usa; firma común de dynamic_options_function).
         * @param {object} model La plantilla de PDF que se está editando.
         * @returns {Array<{value: (number|null), text: string}>}
         */
        descuentos_generales_para_cartel(prop, model) {
            // Opciones a devolver; la primera es siempre «Sin vincular».
            let opciones = [
                { value: null, text: 'Sin vincular (usa los descuentos de los métodos de pago)' },
            ]
            // Descuentos cargados al iniciar sesión (puede no existir si el store aún no cargó).
            let descuentos = (this.$store.state.discount && this.$store.state.discount.models) || []
            descuentos.forEach(function (descuento) {
                let porcentaje = Number(descuento.percentage)
                // Sólo generales y con porcentaje válido para un cartel.
                if (!descuento.client_id && porcentaje > 0 && porcentaje < 100) {
                    // Porcentaje con coma decimal, como se lee en la app: 7,5.
                    let texto_porcentaje = String(porcentaje).replace('.', ',')
                    opciones.push({ value: descuento.id, text: descuento.name + ' (' + texto_porcentaje + ' %)' })
                }
            })
            // Vínculo guardado que ya no figura entre las opciones: se muestra para no dejar el select vacío.
            let vinculado = model ? model.discount_id : null
            if (vinculado) {
                let esta_en_las_opciones = opciones.filter(function (opcion) {
                    return opcion.value == vinculado
                }).length > 0
                if (!esta_en_las_opciones) {
                    opciones.push({ value: vinculado, text: 'Descuento que ya no está disponible: elegí otro' })
                }
            }
            return opciones
        },
        /**
         * `value_function` del select «Descuento del cartel» en una plantilla NUEVA. Sin esto el motor
         * le pone 0 a todo select sin `value` (display.js::getSelectAndCheckboxProps) y no coincidiría
         * con la opción «Sin vincular», que vale null.
         *
         * @returns {null}
         */
        descuento_del_cartel_inicial() {
            return null
        },
        /**
         * `on_change` del select "Tipo" de un método de pago de la tienda: redibuja el formulario
         * para que "Método de pago de cuenta corriente" aparezca o desaparezca en el momento.
         *
         * Hace falta porque `payment_method` no declara `full_reactivity`: el formulario recibe una
         * copia plana ({...model}) y el `$set` del select deja el valor escrito pero no avisa a un
         * `v_if_function` que lee OTRA clave (misma trampa que `descuento_tipo` de combo.js). No se
         * activa `full_reactivity` porque el formulario editaría la fila del store por referencia y
         * cancelar no la revertiría. ModelForm llama a este método dentro de un `$nextTick`, con el
         * valor ya escrito, y `this` es el propio formulario.
         *
         * @param {object} prop El select que cambió.
         * @param {object} model El modelo del formulario.
         * @returns {void}
         */
        redibujar_formulario_al_cambiar(prop, model) {
            this.$forceUpdate()
        },
        /**
         * `v_if_function` de las cuatro filas de cuotas de Mercado Pago del pedido (`cuotas`,
         * `cuotas_cobradas`, `cuotas_recargo`, `medio_de_pago_cobrado` de src/models/order.js): solo
         * se ven si el pedido trae ese dato. Un pedido viejo, de contado o de otro método de pago se
         * ve exactamente como antes, sin filas vacías. Tampoco se ven en un cliente cuya API no corrió
         * todavía la migración (la clave ni llega).
         *
         * - `cuotas` y `cuotas_cobradas`: si son mayores que 0.
         * - `medio_de_pago_cobrado`: si es un texto no vacío.
         * - `cuotas_recargo`: si el pedido tiene cuotas elegidas y el recargo no es null ni vacío. El
         *   `0.00` SÍ se muestra: con cuotas elegidas es un dato ("N cuotas sin recargo"), no una
         *   ausencia. Un pedido sin cuotas lo deja en null.
         *
         * @param {object} prop La fila declarada en el modelo (usa `prop.key`).
         * @param {object} model El pedido.
         * @returns {boolean}
         */
        mostrar_order_dato_de_cuotas(prop, model) {
            if (!prop || !model) {
                return false
            }
            let valor = model[prop.key]
            if (prop.key === 'medio_de_pago_cobrado') {
                return typeof valor === 'string' && valor.trim() !== ''
            }
            if (prop.key === 'cuotas_recargo') {
                return Number(model.cuotas) > 0
                    && valor !== null
                    && typeof valor !== 'undefined'
                    && valor !== ''
                    && !isNaN(Number(valor))
            }
            return Number(valor) > 0
        },
        /**
         * "Medio de pago cobrado" del pedido: el `payment_type_id` que Mercado Pago informó al
         * cobrar (lo anota `tienda-api` en el webhook), traducido. Un valor que no conocemos se
         * muestra tal cual, para no esconder un tipo nuevo de Mercado Pago.
         *
         * @param {object} order
         * @returns {string}
         */
        getOrderMedioDePagoCobrado(order) {
            let valor = order ? order.medio_de_pago_cobrado : null
            if (valor === null || typeof valor === 'undefined' || valor === '') {
                return ''
            }
            let etiquetas = {
                credit_card: 'Tarjeta de crédito',
                debit_card: 'Tarjeta de débito',
                account_money: 'Dinero en cuenta de Mercado Pago',
                ticket: 'Efectivo (cupón de pago)',
                bank_transfer: 'Transferencia',
                prepaid_card: 'Tarjeta prepaga',
            }
            if (Object.prototype.hasOwnProperty.call(etiquetas, valor)) {
                return etiquetas[valor]
            }
            return String(valor)
        },
        currentAcountStatus(current_acount) {
            if (current_acount.status == 'sin_pagar') {
                return 'Sin pagar'
            }
            if (current_acount.status == 'pagandose') {
                if (current_acount.pagandose > 0) {
                    return 'Pagandose ('+this.price(current_acount.pagandose)+')'
                }
            }
            if (current_acount.status == 'pagado') {
                return 'Pagado'
            }
            return null
        },
        totalBudgetItem(model) {
            let total = Number(model.pivot.price) * Number(model.pivot.amount)
            if (model.pivot.bonus) {
                total -= total * Number(model.pivot.bonus) / 100
            }
            console.log('totalBudgetItem '.total)
            return this.price(total)
        },
        showSellerCommissionSale(seller_commission) {
            this.$store.commit('auth/setMessage', 'Cargando venta')
            this.$store.commit('auth/setLoading', true)
            this.$api.get('sale/'+seller_commission.sale_id)
            .then(res => {
                this.setModel(res.data.model, 'sale')
            })
            .catch(err => {
                console.log(err)
            })
        },
        costoReal(article){
            let cost = Number(article.cost) 
            if (article.cost_in_dollars) {
                if (article.provider_id && this.getModelFromId('provider', article.provider_id) && this.getModelFromId('provider', article.provider_id).dolar) {
                    cost = cost * Number(this.getModelFromId('provider', article.provider_id).dolar)
                } else {
                    cost = cost * Number(this.owner.dollar) 
                }
            }
            article.article_discounts.forEach(discount => {
                cost -= cost * Number(discount.percentage / 100)
            })
            if (article.iva) {
                cost += cost * Number(article.iva.percentage / 100)
            }
            return this.price(cost)
        },
        getProductionMovementCostMateriales(production_movement, formated = true) {
            let total = 0
            if (production_movement.article) {
                let recipe = this.modelsStoreFromName('recipe').find(recipe => {
                    return recipe.article_id == production_movement.article_id 
                })
                if (typeof recipe != 'undefined') {
                    recipe.articles.forEach(article => {
                        if (article.pivot.order_production_status_id == production_movement.order_production_status_id) {
                            total += Number(article.final_price) * Number(article.pivot.amount) * Number(production_movement.amount) 
                        } 
                    })
                }
            }
            if (formated) {
                return this.price(total) 
            }
            return total
        },
        getProductionMovementCostManoDeObra(production_movement, formated = true) {
            let total = 0
            if (production_movement.article) {
                let recipe = this.modelsStoreFromName('recipe').find(recipe => {
                    return recipe.article_id == production_movement.article_id 
                })
                if (typeof recipe != 'undefined') {
                    recipe.articles.forEach(article => {
                        if (article.pivot.order_production_status_id == production_movement.order_production_status_id) {
                            console.log('article costo_mano_de_obra')
                            console.log(article.costo_mano_de_obra)
                            if (article.costo_mano_de_obra) {
                                total += Number(article.costo_mano_de_obra) * Number(article.pivot.amount) * Number(production_movement.amount) 
                            }
                        } 
                    })
                }
            }
            if (formated) {
                return this.price(total) 
            }
            return total
        },
        getProductionMovementCostNeto(production_movement) {
            let total = 0
            if (production_movement.article) {
                total += this.getProductionMovementCostMateriales(production_movement, false)            
                total += this.getProductionMovementCostManoDeObra(production_movement, false)            
            }
            return this.price(total) 
        },
        get_recipe_cost_materiales(recipe, formated = true) {
            let total = 0
            recipe.articles.forEach(article => {
                total += Number(article.final_price) * Number(article.pivot.amount)
            })
            if (formated) {
                return this.price(total) 
            }
            return total
        },
        get_recipe_cost_mano_de_obra(recipe, formated = true) {
            let total = 0
            recipe.articles.forEach(article => {
                if (article.costo_mano_de_obra) {
                    total += Number(article.costo_mano_de_obra) * Number(article.pivot.amount)
                }
            })
            if (formated) {
                return this.price(total) 
            }
            return total
        },
        get_recipe_cost_neto(recipe) {
            let total = 0
            total += this.get_recipe_cost_materiales(recipe, false)
            total += this.get_recipe_cost_mano_de_obra(recipe, false)
            return this.price(total) 
        },
        orderPaymentMethodDetails(model) {
            if (model.payment_method && model.payment_method.name == 'MercadoPago') {
                this.$store.dispatch('order_payment_method_detail/getModel', model)
                this.$bvModal.show('order-payment-method-details')
            } else if (model.payment_method && model.payment_method.name == 'Payway') {
                console.log('mostrando payment-card-info')
                this.setModel(model, 'order')
                this.$bvModal.show('payment-card-info')
            }
        },
        orderTotal(model, formated = true) {
            let total = 0 
            model.articles.forEach(article => {
                let total_article = Number(article.pivot.price) * Number(article.pivot.amount)
                total += total_article
            })
            if (model.payment_method_discount) {
                total -= total * model.payment_method_discount / 100
            }
            if (model.payment_method_surchage) {
                total += total * model.payment_method_surchage / 100
            }
            if (model.cupon) {
                if (model.cupon.percentage) {
                    total -= total * model.cupon.percentage / 100
                } else if (model.cupon.amount) {
                    total -= model.cupon.amount
                }
            }
            // La forma de envío propia suma su precio, salvo que el costo sea a convenir: esa no
            // se cobró en la tienda y aporta 0 (misión formas-envio-direcciones-maps).
            total += precio_de_forma_propia_del_pedido(model)
            if (formated) {
                return dates.methods.price(total)
            }
            return total
        },
        /*
            Botón "WhatsApp" de la tabla de Compradores de la tienda online. El botón no vive en
            ningún .vue: se declara en src/models/buyer.js y la tabla genérica lo despacha por
            acá (callMethod -> getFunctionValue -> this[prop.button.function]). Como no hay
            componente ni template en el que colgar una prop, el enganche del sidebar tiene que
            entrar adentro de este método; por eso abrir_chat_whatsapp() vive en un mixin GLOBAL
            y no se importa.

            🔴 LA RAMA wa.me NO ES CÓDIGO MUERTO. No la borres.

            WhatsApp es una extensión que se contrata aparte, y hay negocios que no la tienen
            pero usan este botón todos los días para saltar al WhatsApp Web del comprador. El
            arreglo "obvio" —ponerle if_has_extencion: 'agentes_ia' a la entrada de
            src/models/buyer.js, que es lo que el sistema de tablas ofrece para gatear un botón—
            le haría DESAPARECER el botón a todos ellos. Eso es una regresión, no una mejora, y
            es exactamente por eso que src/models/buyer.js quedó sin tocar y el botón se
            reemplaza por dentro: un solo archivo modificado y cero pérdida de funcionalidad.

            Con la extensión, el teléfono se normaliza a solo dígitos porque es lo que espera
            POST api/whatsapp-chats. Sin ella se conserva el model.phone CRUDO de siempre, sin
            normalizar: cambiarlo sería tocarle el link a quien hoy funciona, y este método no
            está para arreglar eso.

            display_name se manda y se guarda: es lo que hace que el comprador aparezca con su
            nombre y no como un numero pelado, porque aca no hay cliente del ERP de donde sacarlo.
            Y no se manda client_id a proposito: un Buyer de la tienda no es un Client del ERP.
        */
        sendWhatsApp(model) {
            if (this.hasExtencion('agentes_ia')) {
                this.abrir_chat_whatsapp({
                    phone: normalizar_telefono(model.phone),
                    display_name: model.name,
                })
                return
            }
            window.open('https://wa.me/'+model.phone)
        },
        /*
            Botón "Mensaje" de la tabla de Clientes de Tienda Online (se declara en
            src/models/buyer.js). Abre la conversación con el comprador en el sidebar de Mensajes,
            sin salir de la pantalla: mismo camino que el botón de WhatsApp de al lado, por el mismo
            motivo (acá no hay componente propio, así que el enganche vive en un mixin global).
            Antes navegaba al módulo viejo de mensajes, que se borró en la misión
            mensajes-tienda-online (28/9/2026).
        */
        sendMessage(model) {
            this.abrir_chat_tienda(model)
        },
        budgetTotal(model, formated = true) {
            let total = 0 
            if (model.articles) {
                model.articles.forEach(article => {
                    let total_article = article.pivot.price * article.pivot.amount
                    if (article.pivot.bonus) {
                        total_article = total_article - (total_article * article.pivot.bonus / 100)
                    }
                    total += total_article
                })
            }
            if (model.discounts) {
                model.discounts.forEach(discount => {
                    if (discount.pivot) {
                        total -= total * discount.pivot.percentage / 100
                    } else {
                        total -= total * discount.percentage / 100
                    }
                }) 
            }
            if (model.surchages) {
                model.surchages.forEach(surchage => {
                    if (surchage.pivot) {
                        total += total * surchage.pivot.percentage / 100
                    } else {
                        total += total * surchage.percentage / 100
                    }
                }) 
            }
            if (formated) {
                return dates.methods.price(total)
            } 
            return total  
        },
		totalSale(sale, formated = true) {
			let total = 0
            let total_item = 0

            /*
             * OJO, brecha conocida (hallazgo 10 del 28/9/2026, recargos-en-precios-editable): este
             * fallback -solo corre si `sale.total` viene vacio o en 0- resta los descuentos y suma los
             * recargos de la venta SOBRE los precios de los renglones sin mirar
             * `aplicar_recargos_directo_a_items` ni `aplicar_descuentos_directo_a_items`. Con esas
             * opciones prendidas los precios ya llevan el ajuste adentro y se contaria dos veces. No se
             * toco porque `sale.total` lo guarda siempre el servidor (SaleHelper::getTotalSale): el caso
             * practico seria una venta que quedo en 0 por canje de puntos o por total forzado y que
             * ademas tiene la opcion prendida. Si se corrige, que sea para los dos flags a la vez.
             */
            if (sale.total) {
                total = sale.total 
            } else {
                
                if (!sale.nota_credito_afip_ticket) {
        			sale.articles.forEach(article => {
        				total_item = this.getTotalItem(article, true)
                        // if (sale.discounts) {
                            sale.discounts.forEach(discount => {
                                total_item -= total_item * Number(discount.pivot.percentage) / 100    
                            })
                        // }
                        sale.surchages.forEach(surchage => {
                            total_item += total_item * Number(surchage.pivot.percentage) / 100    
                        })
                        total += total_item
        			})
        			sale.services.forEach(service => {
        				total_item = this.getTotalItem(service, true)
                        if (sale.discounts_in_services) {
                            sale.discounts.forEach(discount => {
                                total_item -= total_item * Number(discount.pivot.percentage) / 100    
                            })
                        }
                        if (sale.surchages_in_services) {
                            sale.surchages.forEach(surchage => {
                                total_item += total_item * Number(surchage.pivot.percentage) / 100    
                            })
                        }
                        total += total_item
        			})
        			sale.combos.forEach(combo => {
        				total_item = this.getTotalItem(combo, true)
                        sale.discounts.forEach(discount => {
                            total_item -= total_item * Number(discount.pivot.percentage) / 100    
                        })
                        sale.surchages.forEach(surchage => {
                            total_item += total_item * Number(surchage.pivot.percentage) / 100    
                        })
                        total += total_item
        			})
                    sale.current_acount_payment_methods.forEach(payment_method => {
                        if (payment_method.pivot.discount_amount) {
                            total -= Number(payment_method.pivot.discount_amount)
                        }
                    })
                }
            }

            if (formated) {
                return dates.methods.price(total)
            }
            return total
		},
        total_facturado(sale) {
            return this.price(sale.total_a_facturar)
            if (sale.afip_ticket) {
                return this.price(sale.afip_ticket.importe_total)
            }
        },
        /**
         * Costo total de un renglón de una venta: costo unitario congelado × cantidad vendida.
         * Devuelve null si el renglón no tiene costo (la celda muestra "-", no un costo cero).
         *
         * @param {Object} item  Artículo con su pivot de la venta (pivot.cost, pivot.amount).
         * @return {number|null}
         */
        get_sale_item_cost_total(item) {
            if (!item || !item.pivot || this.pivot_value_is_empty(item.pivot.cost)) {
                return null
            }
            return Number(item.pivot.cost) * Number(item.pivot.amount)
        },
        /**
         * Precio unitario CON IVA de un renglón de venta. `article_sale.price` ya se guarda con IVA
         * incluido (el neto sale de dividirlo, ver SaleHelper::get_price_sin_iva en la API), así que
         * es el mismo valor que la columna "Precio unitario": se ofrece con el nombre explícito.
         *
         * @param {Object} item  Artículo con su pivot de la venta.
         * @return {number|null}
         */
        get_sale_item_price_con_iva(item) {
            if (!item || !item.pivot || this.pivot_value_is_empty(item.pivot.price)) {
                return null
            }
            return Number(item.pivot.price)
        },
        /**
         * Precio total CON IVA de un renglón: unitario × cantidad menos el descuento de línea.
         * Es el mismo cálculo que la columna "Precio total" (getTotalItem).
         *
         * @param {Object} item  Artículo con su pivot de la venta.
         * @return {number|null}
         */
        get_sale_item_price_con_iva_total(item) {
            if (!item || !item.pivot || this.pivot_value_is_empty(item.pivot.price)) {
                return null
            }
            return this.getTotalItem(item)
        },
        /**
         * Precio unitario SIN IVA de un renglón de venta. Usa el neto congelado al vender
         * (pivot.price_sin_iva); en ventas viejas que no lo tienen lo calcula con la alícuota
         * congelada (pivot.iva_percentage). Si tampoco hay alícuota devuelve null: no se inventa un
         * IVA para restar. Una alícuota no numérica (Exento / No Gravado) deja el precio como está.
         *
         * @param {Object} item  Artículo con su pivot de la venta.
         * @return {number|null}
         */
        get_sale_item_price_sin_iva(item) {
            if (!item || !item.pivot) {
                return null
            }
            const pivot = item.pivot
            if (!this.pivot_value_is_empty(pivot.price_sin_iva)) {
                return Number(pivot.price_sin_iva)
            }
            if (this.pivot_value_is_empty(pivot.price) || this.pivot_value_is_empty(pivot.iva_percentage)) {
                return null
            }
            const alicuota = Number(pivot.iva_percentage)
            if (isNaN(alicuota) || alicuota == 0) {
                return Number(pivot.price)
            }
            return Number(pivot.price) / (1 + alicuota / 100)
        },
        /**
         * Precio total SIN IVA de un renglón: neto unitario × cantidad menos el descuento de línea.
         *
         * @param {Object} item  Artículo con su pivot de la venta.
         * @return {number|null}
         */
        get_sale_item_price_sin_iva_total(item) {
            const unitario = this.get_sale_item_price_sin_iva(item)
            if (unitario === null) {
                return null
            }
            let total = unitario * Number(item.pivot.amount)
            if (!this.pivot_value_is_empty(item.pivot.discount)) {
                total -= total * Number(item.pivot.discount) / 100
            }
            return total
        },
        /**
         * Informa si un valor del pivot viene vacío (null, undefined o ''). El 0 NO es vacío:
         * un costo de 0 es un dato, no una ausencia.
         *
         * @param {*} value
         * @return {boolean}
         */
        pivot_value_is_empty(value) {
            return value === null || typeof value === 'undefined' || value === ''
        },
        getTotalItem(item, from_pivot = true) {
            let price 
            let amount 
            let discount
            let returned_amount = 0
            if (from_pivot) {
                price = item.pivot.price
                amount = item.pivot.amount
                discount = item.pivot.discount
                returned_amount = item.pivot.returned_amount
            } else {

                // calculated_price_vender es el que se usa
                // cuando agergo varios precios
                if (item.calculated_price_vender) {
                    price = item.calculated_price_vender 
                    amount = 1
                    
                } else {
                    price = item.price_vender 
                    amount = item.amount
                }
                discount = item.discount
            }
           
            let total = price * amount
            if (discount && discount != '') {
                total -= total * Number(discount) / 100
            }
            return total
        },
        /**
         * Nombre del artículo en el detalle de venta (pivot.name o catálogo + variante).
         *
         * @param {Object} article  Artículo con pivot de la venta.
         * @param {Object} prop     Definición de columna del modelo sale.
         * @return {string}
         */
        get_sale_article_display_name(article, prop) {
            return this.getItemDisplayName(article, true)
        },
        /**
         * Nombre del artículo en el detalle de presupuesto (pivot.name o catálogo + variante).
         * Equivalente a get_sale_article_display_name pero para presupuestos.
         * Conserva key:'name' y show_in_input_if para permitir edición de artículos inactivos.
         *
         * @param {Object} article  Artículo con pivot del presupuesto.
         * @param {Object} prop     Definición de columna del modelo budget.
         * @return {string}
         */
        get_budget_article_display_name(article, prop) {
            return this.getItemDisplayName(article, true)
        },
        showCurrentAcount(client, credit_account) {

            this.$store.commit('current_acount/setFromModelName', 'client')
            this.$store.commit('current_acount/setFromModel', client)
            this.$store.commit('current_acount/set_from_credit_account', credit_account)
            this.$store.dispatch('current_acount/getModels')
            this.$bvModal.show('current-acounts')
        },
        showClientCurrentAcount(sale) {

            let client = sale.client 

            let credit_account = client.credit_accounts.find(ca => ca.moneda_id == sale.moneda_id)

            this.$store.commit('current_acount/setFromModelName', 'client')
            this.$store.commit('current_acount/setFromModel', sale.client)
            this.$store.commit('current_acount/set_from_credit_account', credit_account)
            this.$store.dispatch('current_acount/getModels')
            this.$bvModal.show('current-acounts')
        },
        provider_order_total(model, formated = true) {
            let total = 0 
            if (model.total_from_provider_order_afip_tickets) {
                model.provider_order_afip_tickets.forEach(afip_ticket => {
                    total += Number(afip_ticket.total) 
                    console.log('sumando '+afip_ticket.total+' de la boleta al total de '+total)
                })
            } else {

                model.articles.forEach(article => {
                    let total_article = 0
                    let cost = article.pivot.cost 

                    if (cost) {

                        if (article.pivot.cost_in_dollars) {
                            if (model.provider.dolar) {
                                cost = cost * model.provider.dolar 
                            } 
                        } 

                        total_article = cost * article.pivot.amount

                        if (model.total_with_iva && article.pivot.iva_id && article.pivot.iva_id != 0) {
                            let iva = this.modelsStoreFromName('iva').find(model => {
                                return model.id == article.pivot.iva_id
                            })
                            if (typeof iva != 'undefined' && iva.percentage != 'Exento' && iva.percentage != 'No Gravado' && iva.percentage != 0) {
                                total_article += total_article * iva.percentage / 100       
                            } 
                        }
                    } else {

                        total_article = Number(article.pivot.price) * Number(article.pivot.received)
                    }
                    
                    if (article.pivot.bonus) {
                        total_article = total_article - (total_article * article.pivot.bonus / 100)
                    }
                    total += total_article
                })
            }
            model.provider_order_extra_costs.forEach(extra_cost => {
                total += Number(extra_cost.value)                
            })

            this.$store.commit('provider_order/set_total', total)
            console.log('seteando total de provider_order con: ')
            console.log(total)
            if (formated) {
                return dates.methods.price(total)
            } 

            return total  
        },

        mostrar_medidas_de_envio_de_promocion(prop, promo) {
            // Una API anterior no devuelve estas columnas y rechaza claves desconocidas en PUT.
            // No se montan los inputs: tampoco agregan claves al modelo que se vuelve a enviar.
            // Una API nueva devuelve las columnas incluso cuando sus valores son null.
            return !promo || !promo.id || ['peso', 'alto', 'ancho', 'profundidad'].some(campo => {
                return Object.prototype.hasOwnProperty.call(promo, campo)
            })
        },

        /* ══════════════════════════════════════════════════════════════════════════════════════
           COMBOS CALCULADOS (mision combos-calculados, 30/9/2026)

           Funciones globales que consume src/models/combo.js (v_if_function, disabled_function,
           nota_function, function, value_function, dynamic_options_function). Los motores del
           formulario las resuelven por nombre contra los mixins globales, por eso viven aca.

           El front NO calcula costo ni precio del combo: con el check prendido lo calcula el
           servidor al guardar (una sola implementacion, la de empresa-api). Estas funciones solo
           deciden que campos se muestran, cuales se bloquean y como se ve el resultado.
           ══════════════════════════════════════════════════════════════════════════════════════ */

        /**
         * Si el combo esta marcado para calcularse desde sus articulos.
         *
         * Number() y no un chequeo de verdad a secas: el check del formulario escribe 1/0, la API
         * puede devolver el tinyint como 1/0 o como true/false segun el cast del modelo, y un "0"
         * string es truthy en JS.
         *
         * @param {Object} combo
         * @returns {Boolean}
         */
        combo_se_calcula_desde_articulos(combo) {
            return !!combo && Number(combo.calcular_desde_articulos) === 1
        },

        /**
         * disabled_function de `cost` y `price` del combo: con el check prendido esos dos campos
         * los escribe el servidor al guardar, asi que se bloquean para que nadie tipee un numero
         * que se va a pisar en silencio.
         *
         * @param {Object} combo
         * @returns {Boolean}
         */
        combo_costo_y_precio_bloqueados(combo) {
            return this.combo_se_calcula_desde_articulos(combo)
        },

        /**
         * nota_function de `cost` y `price` del combo: la leyenda permanente debajo del campo
         * bloqueado. Sin ella el campo queda gris (con el valor viejo o vacio) sin explicar por que.
         *
         * @param {Object} combo
         * @param {Object} prop `cost` o `price`
         * @returns {String} '' cuando el combo es manual y el campo se edita normalmente
         */
        combo_nota_de_campo_calculado(combo, prop) {
            if (!this.combo_se_calcula_desde_articulos(combo)) {
                return ''
            }
            if (prop && prop.key == 'cost') {
                return 'Se calcula al guardar: suma el costo de cada artículo por su cantidad. El descuento nunca toca el costo.'
            }
            let texto = 'Se calcula al guardar: suma el precio de cada artículo por su cantidad, menos el descuento.'

            /*
                El precio por lista solo existe en las cuentas con listas de precio comunes. Con
                listas por categoria o ventas en dolares el combo se calcula con un precio unico
                (lo avisa combo_nota_de_calculo_sin_listas, debajo del check): decir aca que hay un
                precio por cada lista contradeciria ese aviso.
            */
            if (!this.hasExtencion('lista_de_precios_por_categoria') && !this.hasExtencion('ventas_en_dolares')) {
                texto += ' Si tu cuenta usa listas de precios, se calcula un precio por cada lista.'
            }

            return texto
        },

        /**
         * nota_function del check "Calcular en base a los articulos": en las cuentas que usan
         * listas de precio por categoria o ventas en dolares, el combo calculado NO tiene un precio
         * por lista. El servidor lo calcula con el precio de venta base de cada articulo
         * (`final_price`), que es un unico numero, porque en esas extensiones el precio por lista no
         * vive en price_types. Sin este aviso el operador creeria que tiene un precio por lista
         * (es lo que dice la pantalla en cuentas comunes) y vende con uno solo.
         *
         * Solo con el check prendido: apagado no hay calculo y no hay nada que avisar.
         *
         * @param {Object} combo
         * @returns {String} '' si el combo es manual o la cuenta no usa ninguna de las dos extensiones
         */
        combo_nota_de_calculo_sin_listas(combo) {
            if (!this.combo_se_calcula_desde_articulos(combo)) {
                return ''
            }

            let por_categoria = this.hasExtencion('lista_de_precios_por_categoria')
            let en_dolares = this.hasExtencion('ventas_en_dolares')

            if (!por_categoria && !en_dolares) {
                return ''
            }

            let motivo = 'usa listas de precio por categoría'

            if (en_dolares && !por_categoria) {
                motivo = 'vende en dólares'
            } else if (en_dolares && por_categoria) {
                motivo = 'usa listas de precio por categoría y vende en dólares'
            }

            return 'Tu cuenta ' + motivo + ': el combo se calcula con un precio único (el precio de venta base de cada artículo) y no con las listas de precios.'
        },

        /**
         * v_if_function del tipo de descuento: solo tiene sentido con el check prendido, porque un
         * combo manual tiene el precio que se le escribio y no hay sobre que descontar.
         *
         * @param {Object} prop
         * @param {Object} combo
         * @returns {Boolean}
         */
        show_combo_descuento_tipo(prop, combo) {
            return this.combo_se_calcula_desde_articulos(combo)
        },

        /**
         * v_if_function del valor del descuento: ademas del check pide que ya se haya elegido si es
         * porcentaje o monto. Asi el servidor nunca recibe un valor suelto sin tipo, y el operador
         * no tiene un numero que no sabe si son pesos o por ciento.
         *
         * @param {Object} prop
         * @param {Object} combo
         * @returns {Boolean}
         */
        show_combo_descuento_valor(prop, combo) {
            return this.combo_se_calcula_desde_articulos(combo)
                && (combo.descuento_tipo == 'porcentaje' || combo.descuento_tipo == 'monto')
        },

        /**
         * nota_function del valor del descuento: aclara sobre que se aplica, que es lo que el
         * operador no puede deducir mirando el campo (decision de Lucas: el mismo descuento a cada
         * lista, y nunca sobre el costo).
         *
         * @param {Object} combo
         * @returns {String}
         */
        combo_nota_de_descuento(combo) {
            if (!this.show_combo_descuento_valor(null, combo)) {
                return ''
            }
            if (combo.descuento_tipo == 'porcentaje') {
                return 'Se descuenta este porcentaje al precio de venta de cada lista. El costo no cambia.'
            }
            return 'Se resta este monto al precio de venta de cada lista (nunca queda por debajo de $0). El costo no cambia.'
        },

        /**
         * Opciones del tipo de descuento. Van por dynamic_options_function y no por `options`
         * porque getOptions() le antepone siempre una opcion "Seleccione ..." con value 0, y un 0
         * como tipo de descuento no es un valor que el servidor entienda (solo acepta
         * 'porcentaje', 'monto' o null).
         *
         * @returns {Array}
         */
        combo_descuento_tipo_options() {
            return [
                { value: null, text: 'Sin descuento' },
                { value: 'porcentaje', text: 'Porcentaje (%)' },
                { value: 'monto', text: 'Monto fijo ($)' },
            ]
        },

        /**
         * value_function del tipo de descuento en un combo NUEVO. Sin esto, el motor le pone 0 a
         * todo select sin `value` (display.js::getSelectAndCheckboxProps), y el servidor recibiria
         * un tipo 0 que no existe. null = sin descuento.
         *
         * @returns {null}
         */
        combo_descuento_tipo_inicial() {
            return null
        },

        /**
         * value_function de un campo de fecha que arranca en el dia de hoy (hoy: la fecha de
         * emision de una factura de compra nueva). Corre al ABRIR el formulario, asi que no se
         * congela con la fecha en que se cargo la pestaña. Formato 'YYYY-MM-DD', el que espera el
         * <input type="date"> de common-vue/components/model/form/DatePicker.vue.
         *
         * @returns {String}
         */
        fecha_de_hoy_para_input() {
            return moment().format('YYYY-MM-DD')
        },

        /**
         * value_function de «Total de las facturas» en una compra NUEVA: arranca como lo eligio el
         * dueño del negocio en Configuración. `this.owner` es el propio usuario o, para un
         * empleado, su dueño.
         *
         * @returns {Number} 1 activado, 0 desactivado.
         */
        initial_total_from_afip_tickets_value() {
            return initial_total_from_afip_tickets(this.owner)
        },

        /**
         * Stock del combo para la columna `stock_disponible` (tabla del ABM, buscador de Vender).
         *
         * Devuelve el numero CRUDO (o null), nunca texto: TableComponent decide con este valor si
         * la celda va en rojo (`is_stock`), y un '1.234' formateado dejaria de poder leerse como
         * numero. Los separadores se los pone propertyText().
         *
         * `null` no es cero: es "ningun componente lleva control de stock", el combo se puede
         * vender siempre. La columna declara `null_es_sin_control` para no pintarlo de rojo.
         *
         * @param {Object} combo
         * @returns {Number|null}
         */
        get_stock_disponible_del_combo(combo) {
            if (!combo || combo.stock_disponible === null || typeof combo.stock_disponible == 'undefined' || combo.stock_disponible === '') {
                return null
            }
            let stock = Number(combo.stock_disponible)
            return isNaN(stock) ? null : stock
        },

        /**
         * El mismo stock, pero como TEXTO para el formulario del ABM (campo de solo lectura). El
         * formulario no sabe pintar un null: mostraria un recuadro gris vacio, y "sin control" es
         * una informacion que el operador tiene que poder leer.
         *
         * @param {Object} combo
         * @returns {String}
         */
        get_stock_disponible_del_combo_en_formulario(combo) {
            let stock = this.get_stock_disponible_del_combo(combo)
            if (stock === null) {
                return 'Sin control de stock (ningún artículo del combo lleva stock)'
            }
            return stock + ' (cuántos combos se pueden armar con lo que hay)'
        },

        /**
         * v_if_function de los campos de solo lectura del combo (stock y precios por lista): un
         * combo que todavia no se guardo no tiene ni stock ni precios calculados que mostrar.
         *
         * @param {Object} prop
         * @param {Object} combo
         * @returns {Boolean}
         */
        show_combo_dato_calculado_si_esta_guardado(prop, combo) {
            return !!(combo && combo.id)
        },

        /**
         * v_if_function del detalle de precios por lista: ademas de estar guardado, el combo tiene
         * que tener filas por lista (solo las tienen los calculados de una cuenta con listas).
         *
         * @param {Object} prop
         * @param {Object} combo
         * @returns {Boolean}
         */
        show_combo_precios_por_lista(prop, combo) {
            return !!(combo && combo.id && Array.isArray(combo.price_types) && combo.price_types.length)
        },

        /**
         * Texto de solo lectura con el precio del combo en cada lista ("Mayorista: $ 900 · ...").
         * Se muestra en el formulario para que quien calcula el combo vea el resultado por lista
         * sin tener que ir a Vender.
         *
         * El nombre de la lista lo escribe el usuario y el campo de solo lectura dibuja con v-html:
         * se escapa antes de armar el texto.
         *
         * @param {Object} combo
         * @returns {String}
         */
        get_precios_por_lista_del_combo(combo) {
            if (!combo || !Array.isArray(combo.price_types)) {
                return ''
            }

            let escapar = texto => String(texto)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')

            let partes = []

            combo.price_types.forEach(price_type => {
                if (!price_type || !price_type.pivot || price_type.pivot.price === null || typeof price_type.pivot.price == 'undefined') {
                    return
                }
                partes.push(escapar(price_type.name) + ': ' + this.price(price_type.pivot.price))
            })

            return partes.join(' · ')
        },
	}
}
