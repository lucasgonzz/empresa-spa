<template>
<div
class="cc-lista">
    <!--
        Misión cuentas-por-unidad (c3): con una ficha de unidad elegida (SaldosPorUnidad.vue) la lista muestra sólo los
        movimientos de esa unidad y avisa cuánto es el saldo de la unidad. Sin filtro no se dibuja nada.
    -->
    <div
    v-if="unidad_filtrada"
    class="cc-lista__unidad"
    data-testid="aviso-unidad-filtrada">
        Mostrando los movimientos de {{ unidad_filtrada.nombre }} · saldo de la unidad {{ price(unidad_filtrada.saldo) }}
    </div>
    <!--
        La caja con radio, sombra y recorte se pone SOLO cuando hay movimientos. Cuando no los hay,
        lo que dibuja TableComponent es el estado vacio de mas abajo, y una tarjeta con sombra
        alrededor de un cartel que dice "no hay nada" es justo lo contrario de lo que ese cartel
        tiene que comunicar.
    -->
    <!--
        select_mode="multi" (mision pago-cc-multiples-movimientos, 22/10/2026): cada clic prende o
        apaga la fila, y TableComponent guarda en el store TODAS las seleccionadas
        (current_acount/setSelected). Es lo que deja elegir varias ventas para "Registrar pago para
        N movimientos". Antes la tabla era 'single' (un clic reemplazaba la fila) y onRowSelected de
        abajo filtraba que se podia elegir; en 'multi' TableComponent no emite ese evento y el
        filtro lo hace BtnPagoNotaCredito: si entre las elegidas hay algo que no es una deuda
        pendiente, el boton vuelve a "Registrar pago" a secas.
    -->
    <div
    data-tour="cuentas_corrientes.lista_movimientos"
    :class="['cc-tabla-wrapper', {'cc-tabla-wrapper--con-datos': models.length}]">
        <table-component
        :loading="loading"
        :models="models"
        :properties="properties"
        :model_name="model_name"
        model_name_spanish="cuentas corrientes"
        id="table-current-acounts"
        ref="tabla"
        :set_model_on_row_selected="false"
        :show_btn_edit="false"
        select_mode="multi"
        emit_selected_with_model_empty
        @showDetails="showDetails"
        @showPagadoPor="showPagadoPor"
        @onRowSelected="onRowSelected">

            <!--
                Estado vacio propio. El slot lo agrega TableComponent y su contenido por defecto es
                el de siempre ("No hay Cuentas corrientes" con el ojo tachado de 4em en azul), asi
                que las demas pantallas que usan esa tabla no cambian en nada.
                Aca se reemplaza por el mismo lenguaje que ya usan el estado vacio del modal de
                busqueda y el del campo de imagenes: circulo con el icono, titulo y detalle, en los
                grises del sistema en vez de un azul que grita mas que el resto del modal.
            -->
            <template v-slot:estado_vacio>
                <div class="cc-vacio">
                    <div class="cc-vacio__icono">
                        <i class="bi bi-journal-text"></i>
                    </div>
                    <p class="cc-vacio__titulo">
                        {{ consulta_filtrada ? 'Sin movimientos en esta consulta' : 'Sin movimientos' }}
                    </p>
                    <p class="cc-vacio__detalle">
                        {{ consulta_filtrada ? 'Elegí otro período o volvé a los movimientos recientes.' : 'Todavía no hay movimientos registrados en esta cuenta corriente.' }}
                    </p>
                </div>
            </template>

            <!--
                Misión whatsapp-numeros-del-cliente: en la cuenta corriente de un CLIENTE la columna «Detalle» se dibuja
                por este slot (TableComponent sólo ofrece uno por celda): el botón de detalle y, a la derecha, el de WhatsApp
                de los comprobantes pedidos (venta, nota de crédito, nota de débito y pago). El badge «Acopio» pasa a
                esta misma celda. Proveedores y «Detalle» oculta: sólo el badge, como antes.
            -->
            <template #table_left_options="{ model }">
                <div
                v-if="tiene_celda_de_detalle"
                class="cc-celda-detalle"
                :data-testid="'celda-current_acount-detalle-' + model.id">
                    <b-badge
                    v-if="model.sale && model.sale.en_acopio"
                    variant="danger">Acopio</b-badge>
                    <b-button
                    class="text-left"
                    variant="info"
                    @click="showDetails(model)">{{ model.detalle }}</b-button>
                    <span
                    v-if="model.third_party_client"
                    class="cc-celda-detalle__tercero"
                    :data-testid="'tercero-del-pago-' + model.id"
                    :title="third_party_label(model.third_party_client)">Pagó: {{ third_party_label(model.third_party_client) }}</span>
                    <whatsapp-btn
                    v-if="envio_de_whatsapp(model)"
                    class="ml-auto flex-shrink-0"
                    :sale="envio_de_whatsapp(model).tipo === 'sale' ? model.sale : null"
                    :current_acount="envio_de_whatsapp(model).tipo === 'sale' ? null : model"
                    :account_client="from_model"
                    :with_numbers_panel="true"></whatsapp-btn>
                </div>
                <b-badge
                v-else-if="model.sale && model.sale.en_acopio"
                variant="danger">Acopio</b-badge>
            </template>

            <template v-slot:default="slotProps">

                <b-badge
                v-if="show_badge_facturado(slotProps.model)"
                variant="success">Facturado</b-badge>
                <b-badge
                v-if="show_badge_facturado_error(slotProps.model)"
                variant="danger">Factura sin cae</b-badge>

                <!--
                    Mision cc-consolidar-desde-cuenta-corriente (23/10/2026): la venta que se
                    facturo junto con otras dice en que factura quedo. La factura es de la venta
                    contenedora, no de esta (ver consolidada_en en utils/consolidar_desde_cuenta_corriente.js).
                -->
                <b-badge
                v-if="consolidada_en(slotProps.model)"
                data-testid="badge-consolidada"
                variant="info"
                :title="consolidada_en(slotProps.model).titulo">
                    <i class="bi bi-layers"></i>
                    {{ consolidada_en(slotProps.model).texto }}
                </b-badge>

                <b-badge
                v-for="ticket in facturas_arca_de(slotProps.model)"
                :key="ticket.id"
                variant="success">Factura {{ ticket.code }}</b-badge>

                <cerrar-venta
                v-if="slotProps.model.sale && !assigned_clients_scope"
                :sale="slotProps.model.sale"></cerrar-venta>

                <btn-payment-methods-info
                :model="slotProps.model"></btn-payment-methods-info>

                <b-button
                size="sm"
                v-if="canDelete(slotProps.model)"
                title="Eliminar este movimiento"
                @click="deleteCurrentAcount(slotProps.model)"
                variant="danger">
                    <i class="bi bi-trash"></i>
                </b-button>
            </template>
        </table-component>
    </div>

    <!--
        Ticket #182: modal del boton "Detalle" de un movimiento manual (nota de debito cargada a
        mano), que no tiene venta, presupuesto ni compra para abrir. Muestra el texto completo de
        la descripcion aunque la columna "Descripcion" este oculta o recortada en la tabla.
    -->
    <b-modal
    id="detalle-movimiento-manual"
    :title="detalle_manual.titulo"
    ok-only
    ok-title="Cerrar"
    ok-variant="secondary"
    size="md">
        <div class="cc-detalle-manual" data-testid="detalle-movimiento-manual">
            <div class="cc-detalle-manual__datos">
                <span v-if="detalle_manual.fecha">Fecha: <strong>{{ detalle_manual.fecha }}</strong></span>
                <span>Importe: <strong>$ {{ importe_del_detalle_manual }}</strong></span>
            </div>
            <p
            v-if="detalle_manual.tiene_texto"
            class="cc-detalle-manual__texto">{{ detalle_manual.texto }}</p>
            <div
            v-else
            class="cc-detalle-manual__vacio">
                <p class="cc-detalle-manual__vacio-titulo">Esta nota no tiene descripción cargada.</p>
                <p class="cc-detalle-manual__vacio-detalle">
                    No hay otra información para leer de este movimiento. Si necesitás saber de qué es,
                    consultalo con quien la cargó o revisá el comprobante del proveedor.
                </p>
            </div>
        </div>
    </b-modal>
</div>
</template>
<script>
import TableComponent from '@/common-vue/components/display/TableComponent'

import current_acounts from '@/mixins/current_acounts' 
import print from '@/mixins/current_acounts/print' 
import { consolidada_en } from '@/utils/consolidar_desde_cuenta_corriente'
import { abre_detalle_propio, detalle_de_movimiento_manual } from '@/utils/detalle_movimiento_manual'
import { filtrar_movimientos_por_unidad } from '@/utils/cuentas_por_unidad'
import { envio_pedido_del_movimiento } from '@/utils/whatsapp_numeros_del_cliente'
import { third_party_label } from '@/utils/third_party_payment'
// El formatter global propText devuelve '&nbsp' para table_left_options y la columna «Detalle» (que en la cuenta de
// un cliente se dibuja por ese slot) quedaba con el encabezado en blanco. Sólo en esta vista, el encabezado de esa
// celda conserva su título; el resto de los fields los arma TableComponent.
const TableComponentConDetalle = {
    extends: TableComponent,
    computed: {
        fields() {
            const fields = TableComponent.computed.fields.call(this)
            const detalle = this.visible_properties_for_table.find(prop => prop.celda_de_detalle)
            if (!detalle) {
                return fields
            }
            return fields.map(field => field.key === 'table_left_options'
                ? Object.assign({}, field, { label: detalle.table_text || detalle.text })
                : field)
        },
    },
}

export default {
    mixins: [current_acounts, print],
    components: {
        TableComponent: TableComponentConDetalle,
        BtnPaymentMethodsInfo: () => import('@/components/common/current-acounts/BtnPaymentMethodsInfo'),
        CerrarVenta: () => import('@/components/ventas/components/table-buttons/CerrarVenta'),
        WhatsappBtn: () => import('@/common-vue/sale-print-buttons/WhatsappBtn'),
    },
    watch: {
        /**
         * La selección vive en DOS lugares: el store (`selected`) y la memoria de TableComponent
         * (su `last_selection` y las filas resaltadas de la b-table). Con `select_mode="multi"` la
         * tabla compara solo el LARGO de la selección nueva contra `last_selection`, y nadie la
         * reinicia cuando el store se vacía por otro lado: después de pagar (o de cerrar el modal
         * con la X) el primer clic en otra fila podía no registrarse, o sumarse a una fila que ya
         * no estaba elegida. Ver `limpiar_seleccion_de_la_tabla()`.
         */
        selected_current_acounts(seleccion) {
            if (!seleccion.length) {
                this.limpiar_seleccion_de_la_tabla()
            }
        },
        /**
         * Al recargar los movimientos el v-if de TableComponent destruye la b-table, pero el
         * componente sigue vivo con su `last_selection` anterior.
         */
        loading(cargando) {
            if (cargando) {
                this.olvidar_ultima_seleccion_de_la_tabla()
            }
        },
    },
    data() {
        return {
            // Lo que muestra el modal 'detalle-movimiento-manual' (ticket #182).
            detalle_manual: detalle_de_movimiento_manual(null),
        }
    },
    computed: {
        /**
         * Importe de la nota del modal con separador de miles argentino.
         * @returns {String}
         */
        importe_del_detalle_manual() {
            return Number(this.detalle_manual.importe).toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})
        },
        consulta_filtrada() {
            return this.$store.state.current_acount.periodo.modo != 'defecto'
        },
        model_name() {
            return 'current_acount'
        },
        model_name_spanish() {
            return 'cuentas corrientes'
        },
        loading() {
            return this.$store.state[this.model_name].loading
        },
        to_show() {
            return this.$store.state[this.model_name].to_show
        },
        /**
         * Unidad elegida en las fichas de saldo (null = ninguna, 0 = sin unidad, otro = esa unidad).
         *
         * @returns {Number|null}
         */
        unidad_elegida() {
            return this.$store.state.business_unit.unidad_filtro_cuenta
        },
        /**
         * Nombre y saldo de la unidad filtrada, para el aviso de arriba (null sin filtro o sin saldos todavía).
         *
         * @returns {Object|null}
         */
        /**
         * Corte de activación de las unidades que expone la API en los saldos (null si todavía no llegaron).
         *
         * @returns {String|null}
         */
        activa_desde() {
            let saldos = this.$store.state.business_unit.saldos_de_cuenta
            return saldos ? saldos.activa_desde : null
        },
        unidad_filtrada() {
            let saldos = this.$store.state.business_unit.saldos_de_cuenta
            if (this.unidad_elegida === null || !saldos) {
                return null
            }
            if (this.unidad_elegida === 0) {
                return { nombre: 'Sin unidad', saldo: saldos.sin_unidad }
            }
            let unidad = saldos.unidades.find(u => u.id === this.unidad_elegida)
            return unidad ? { nombre: unidad.name, saldo: unidad.saldo } : null
        },
        models() {
            let movimientos = this.$store.state[this.model_name].models
            // Cuentas por unidad (c3): sin filtro elegido la lista es EXACTAMENTE la de siempre (la misma referencia).
            if (this.unidad_elegida === null) {
                return movimientos
            }
            return filtrar_movimientos_por_unidad(movimientos, this.$store.state.address.models, this.unidad_elegida, this.activa_desde)
        },
        properties() {
            // get_properties_to_show_ordenadas (mixin global generals/model-meta.js) lee
            // store.state.current_acount.props_to_show, que el boton de props-to-show completa
            // con los defaults del modelo apenas se monta (ver SaldoYLimite.vue). El fallback a
            // get_properties_to_show cubre el instante en que ese store todavia no se pobló
            // (cache de table_column_preference sin bajar) para no dejar la tabla sin columnas.
            let props = this.get_properties_to_show_ordenadas(this.model_name)
            if (!props.length) {
                props = this.get_properties_to_show(this.model_name)
            }
            // Con una unidad filtrada se quita la columna Saldo: es el saldo corrido de la cuenta entera, no el de la unidad.
            if (this.unidad_elegida !== null) {
                props = props.filter(prop => prop.key !== 'saldo')
            }
            // Misión whatsapp-numeros-del-cliente: en la cuenta de un cliente, «Detalle» se reemplaza en su lugar
            // (conserva orden, título y ancho elegidos) por la celda con slot que lleva el botón de WhatsApp. Esa
            // celda ya muestra el badge «Acopio», así que no se antepone la columna aparte.
            if (this.from_model_name === 'client' && props.some(prop => prop.key === 'detalle')) {
                return props.map(prop => prop.key === 'detalle'
                    ? Object.assign({}, prop, { key: 'table_left_options', text: prop.text, celda_de_detalle: true })
                    : prop)
            }
            if (this.models.some(model => model.sale && model.sale.en_acopio)) {
                return [{ key: 'table_left_options', text: 'Acopio' }, ...props]
            }
            return props
        },
        /**
         * La columna «Detalle» se dibuja por el slot table_left_options (cuenta corriente de un cliente).
         *
         * @returns {Boolean}
         */
        tiene_celda_de_detalle() {
            return this.properties.some(prop => prop.celda_de_detalle)
        },
    },
    methods: {
        consolidada_en,
        /**
         * Texto del cliente tercero que hizo un pago («Nombre (CUIT …)»).
         *
         * @param {Object} client Cliente tercero del movimiento.
         * @returns {String}
         */
        third_party_label(client) {
            return third_party_label(client)
        },
        /**
         * Qué comprobante se manda por WhatsApp desde un movimiento (null = sin botón: saldo inicial, ajustes).
         * Sólo decide el tipo: la URL del PDF la arma WhatsappBtn con la API del comercio.
         *
         * @param {Object} movimiento
         * @returns {Object|null}
         */
        envio_de_whatsapp(movimiento) {
            return envio_pedido_del_movimiento(movimiento, '')
        },
        olvidar_ultima_seleccion_de_la_tabla() {
            if (this.$refs.tabla) {
                this.$refs.tabla.last_selection = []
            }
        },
        /**
         * Deja la tabla sin filas resaltadas y sin memoria de la selección anterior, para que
         * coincida con el store vacío. `clearSelected` de la b-table emite `row-selected` con [] y
         * TableComponent vuelve a commitear [] al store: no es un bucle porque el store ya estaba
         * vacío y esto solo corre cuando `selected` pasa a vacío.
         */
        limpiar_seleccion_de_la_tabla() {
            this.olvidar_ultima_seleccion_de_la_tabla()
            if (this.$refs.tabla && this.$refs.tabla.$refs.tableComponent) {
                this.$refs.tabla.$refs.tableComponent.clearSelected()
            }
        },
        show_badge_facturado(current_acount) {
            if (
                current_acount.sale 
                && current_acount.debe
                && current_acount.sale.afip_tickets.length
            ) {
                let sin_cae = current_acount.sale.afip_tickets.find(a => !a.cae)
                if (typeof sin_cae == 'undefined') {
                    return true 
                } 
                return false
            }

            if (
                current_acount.afip_ticket 
                && current_acount.status == 'nota_credito'
                && current_acount.afip_ticket.cae
            ) {
                return true
            }
            return false
        },
        show_badge_facturado_error(current_acount) {
            if (
                current_acount.sale 
                && current_acount.debe
                && current_acount.sale.afip_tickets.length
            ) {
                let sin_cae = current_acount.sale.afip_tickets.find(a => !a.cae)
                if (typeof sin_cae != 'undefined') {
                    return true 
                } 
            }

            if (
                current_acount.afip_ticket
                && current_acount.status == 'nota_credito'
                && current_acount.afip_ticket.cae
            ) {
                return false
            }
            return false
        },
        facturas_arca_de(current_acount) {
            if (!current_acount.provider_order || !current_acount.provider_order.provider_order_afip_tickets) {
                return []
            }
            return current_acount.provider_order.provider_order_afip_tickets.filter(ticket => ticket.code)
        },
        showPaymentMethods(current_acount) {
            this.$store.commit('current_acount/setToShowPaymentMethods', current_acount)
            this.$bvModal.show('payment-methods-details')
        },
        /**
         * Una nota de crédito con comprobante que ya existe en ARCA no se elimina (con CAE, o con
         * número y a la espera de confirmación): es la misma regla que la API aplica en
         * `DELETE current-acount` y la que ya rige para una venta facturada. Un intento que ARCA no
         * autorizó (sin CAE ni número) sí se puede eliminar.
         */
        canDelete(current_acount) {
            // El empleado de sólo lectura (clientes asignados) no elimina movimientos.
            if (this.assigned_clients_scope) {
                return false
            }
            return current_acount.status == 'pago_from_client' 
                    || (
                        current_acount.status == 'nota_credito'
                        && (
                            !current_acount.afip_ticket
                            || (!current_acount.afip_ticket.cae && !current_acount.afip_ticket.cbte_numero)
                        )
                        // && !current_acount.sale_id
                    ) 
                    || current_acount.detalle == 'Nota de debito' 
                    || current_acount.detalle == 'Saldo inicial'
        },
        deleteCurrentAcount(current_acount) {
            this.$store.commit('current_acount/setDelete', current_acount)
            this.$bvModal.show('delete-current-acount')
        },
        showButtonDebe(current_acount) {
            return current_acount.status != 'pago_from_client' && current_acount.status != 'nota_credito'
        },
        updateDebe(current_acount) {
            this.$store.commit('clients/current_acounts/setUpdateDebe', current_acount)
            this.$bvModal.show('update-debe')
        },
        showDetails(current_acount) {
            let model_name = null
            let model_id 
            if (current_acount.status == 'nota_credito' || current_acount.status == 'pago_from_client') {
                this.printPago(current_acount)
            } else if (current_acount.sale_id) {
                model_name = 'sale'
                model_id = current_acount.sale_id
            } else if (current_acount.budget_id) {
                model_name = 'budget'
                model_id = current_acount.budget_id
            } else if (current_acount.provider_order_id) {
                model_name = 'provider_order'
                model_id = current_acount.provider_order_id
            } else if (abre_detalle_propio(current_acount)) {
                // Ticket #182: movimiento manual (nota de debito) sin venta, presupuesto ni
                // compra: el boton Detalle abre un modal con su descripcion completa. Nunca
                // puede quedar sin accion.
                this.detalle_manual = detalle_de_movimiento_manual(current_acount)
                this.$bvModal.show('detalle-movimiento-manual')
            }
            if (model_name) {
                this.show_model(model_name, model_id)
            }
        },
        showPagadoPor(current_acount) {
            // Un debe negativo aporta crédito: sus destinos se consultan como los de un haber.
            if (Number(current_acount.debe) > 0) {
                this.$store.commit('pagado_por/setDebeId', current_acount.id)
            } else {
                this.$store.commit('pagado_por/setHaberId', current_acount.id)
            }
            this.$store.dispatch('pagado_por/getModels', {model_name: this.from_model_name, model_id: this.from_model.id})
            this.$bvModal.show('pagado-por')
        },
        onRowSelected(current_acount) {
            if (!current_acount) {
                this.$store.commit('current_acount/setSelected', [])
            } else if (current_acount.sale_id) {
                this.$store.commit('current_acount/setSelected', [current_acount])
            } else if (current_acount.status == 'sin_pagar') {
                this.$store.commit('current_acount/setSelected', [current_acount])
            } 
        },
        getDetalleColorText(current_acount) {
            if (current_acount.status == 'pagandose') {
                return 'text-success'
            }
            if (current_acount.status == 'pagado') {
                return 'text-info'
            }
            if (current_acount.status.includes('nota_credito') || current_acount.status == 'pago') {
                return 'text-danger'
            }
        }
    }
}
</script>
<style lang="sass">
// ══════════════════════════════════════════════════════════════════════════════════════════════
// LA LISTA DE MOVIMIENTOS Y SU ESTADO VACIO (21/8/2026)
//
// El chasis de la tabla --radio, sombra, header oscuro, paddings, hover y fila seleccionada-- NO
// esta aca: vive en el <style> de Index.vue, anidado bajo `.cuenta-corriente-modal`. Tiene que ser
// asi porque esas reglas tienen que vencer a las de TableComponent.vue, que declara varios
// !important globales, y para eso necesitan la clase del modal sumando especificidad.
//
// Aca queda lo que es propio de esta lista: el aire alrededor de la tabla y el estado vacio.
//
// Sin `scoped`: el estado vacio se dibuja adentro de TableComponent, que es un componente hijo.
// ══════════════════════════════════════════════════════════════════════════════════════════════
.cc-lista
	padding: 16px 20px 20px

	// TableComponent envuelve todo en un `div.m-t-15`. Ese margen de arriba se suma al padding de
	// esta caja y deja la tabla despegada de la barra mas de lo que corresponde.
	> .cc-tabla-wrapper > div
		margin-top: 0 !important

	// ─── Estado vacio ────────────────────────────────────────────────────────────────────────
	// Reemplaza al `.text-with-icon` global (ojo tachado de 4em en azul claro, centrado): esa
	// clase la usan unas 30 pantallas y no se puede tocar desde aca, asi que el estado vacio se
	// dibuja entero por el slot. Mismo lenguaje que `.search-modal-estado` y que
	// `.images-field__vacio`: circulo con el icono, titulo y detalle, todo en los grises del
	// sistema.
	.cc-vacio
		display: flex
		flex-direction: column
		align-items: center
		justify-content: center
		text-align: center
		padding: 40px 16px
		background: var(--bg-section)
		border: 1px dashed var(--color-border)
		border-radius: 12px

	.cc-vacio__icono
		display: flex
		align-items: center
		justify-content: center
		width: 52px
		height: 52px
		border-radius: 50%
		background: var(--bg-card)
		color: var(--color-text-secondary)
		margin-bottom: 12px

		font-size: 1.35rem
		// Los iconos `icon-*` del sistema se dibujan con un ::before al que _generals.sass le
		// pone `top: .15em` y margenes laterales, pensado para un icono adentro de un parrafo.
		// En un boton flex el centrado lo da el contenedor, asi que se apaga. El reset va sobre
		// el ::before y no sobre el <i>: la regla global apunta al pseudoelemento, y sobre el <i>
		// no vencia nada. Los `bi bi-*` ni siquiera entran por ahi --el selector es
		// [class^='icon-'] y ellos empiezan con `bi`--, pero el resto de esta regla si los toca.
		i,
		i::before
			top: 0
			margin: 0
			line-height: 1

	.cc-vacio__titulo
		margin: 0
		font-size: 1rem
		font-weight: 600
		color: var(--color-text-primary)

	.cc-vacio__detalle
		margin: 6px 0 0
		max-width: 420px
		font-size: 0.85rem
		color: var(--color-text-secondary)

// El ancho del contenido que fija TableComponent puede variar por fila. En Detalle, la acción
// de WhatsApp toma como referencia el borde de la columna aunque se haya configurado su ancho.
.table-component-cell-inner.cell-options-configured:has(> .cc-celda-detalle)
	width: 100% !important
	max-width: 100% !important

.cc-celda-detalle
	display: flex
	align-items: center
	gap: 6px
	width: 100%

	// «Pagó: <tercero>»: se corta con elipsis para no empujar el botón de WhatsApp fuera de la fila.
	&__tercero
		min-width: 0
		overflow: hidden
		text-overflow: ellipsis
		white-space: nowrap
		color: var(--color-text-secondary)

// ─── Modal del detalle de un movimiento manual (ticket #182) ───
// El b-modal se renderiza fuera de este componente (portal), por eso el <style> es global.
.cc-detalle-manual
	.cc-detalle-manual__datos
		display: flex
		flex-wrap: wrap
		gap: 8px 20px
		margin-bottom: 12px
		font-size: 0.85rem
		color: var(--color-text-secondary)

	// Texto completo de la nota: respeta los saltos de linea y parte las palabras largas.
	.cc-detalle-manual__texto
		margin: 0
		padding: 12px 14px
		background: var(--bg-section)
		border: 1px solid var(--color-border)
		border-radius: 8px
		color: var(--color-text-primary)
		white-space: pre-wrap
		overflow-wrap: anywhere
		max-height: 50vh
		overflow-y: auto

	.cc-detalle-manual__vacio
		padding: 20px 16px
		text-align: center
		background: var(--bg-section)
		border: 1px dashed var(--color-border)
		border-radius: 8px

	.cc-detalle-manual__vacio-titulo
		margin: 0
		font-weight: 600
		color: var(--color-text-primary)

	.cc-detalle-manual__vacio-detalle
		margin: 6px 0 0
		font-size: 0.85rem
		color: var(--color-text-secondary)

// Aviso de la unidad filtrada (cuentas por unidad, c3). Tokens de color, nunca hexadecimales.
.cc-lista__unidad
	padding: 8px 20px
	font-size: 0.875rem
	color: var(--color-text-secondary)
	background: var(--bg-card)
	border-bottom: 1px solid var(--color-border)
</style>
