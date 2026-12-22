import Vue from 'vue'
import Vuex from 'vuex'
 
import auth from '@/store/auth'
import employee from '@/common-vue/store/employee'
import permission from '@/common-vue/store/permission'
import extencion from '@/common-vue/store/extencion'
import general from '@/common-vue/store/general'
import download_resources from '@/common-vue/store/download_resources'
import error from '@/common-vue/store/error'
import belongs_to_many from '@/common-vue/store/belongs_to_many'
import user from '@/common-vue/store/user'
import global_notification from '@/common-vue/store/global_notification'

import chart from '@/store/chart/index'

import papelera from '@/store/papelera/index'

// Estado de la demo del lead (misión 51). Arranca apagado: para un cliente real no hace nada.
import demo from '@/store/demo'
// Prueba gratuita de 7 días (misión prueba-experiencia-empresa, 3/11/2026). Mismo criterio: para un cliente real no hace nada.
import prueba from '@/store/prueba'
// Aviso de actualización del sistema (misión aviso-actualizacion-sistema, 25/11/2026): pedido de OK y bloqueo.
import actualizacion_del_sistema from '@/store/actualizacion_del_sistema'
// Sistema bloqueado por cobranza (misión cobranza-sincronia-y-bloqueo, 30/11/2026): texto y contacto del 403 `sistema_bloqueado`.
import sistema_bloqueado from '@/store/sistema_bloqueado'
import implementacion from '@/store/implementacion'
// Aviso de precio anterior vs nuevo al cargar compras (misión aviso-precio-compras).
import aviso_precios_compra from '@/store/aviso_precios_compra'

import article from '@/store/article'
import brand from '@/store/brand'
// Horarios del negocio (misión agente-empleados-horario-laboral): si hay alguno cargado.
import business_hours from '@/store/business_hours'
import category from '@/store/category'
import condition from '@/store/condition'
import iva from '@/store/iva'
import iva_condition from '@/store/iva_condition'
import provider from '@/store/provider'
import provider_price_list from '@/store/provider_price_list'
import sub_category from '@/store/sub_category'
import location from '@/store/location'
import current_acount from '@/store/current_acount'
import vender from '@/store/vender/vender'
// Aviso de la demanda no satisfecha en Vender (misión demanda-sin-stock-vender)
import demanda_sin_stock from '@/store/vender/demanda_sin_stock'
import discount from '@/store/discount'
import surchage from '@/store/surchage'
import combo from '@/store/combo'
import current_acount_payment_method from '@/store/current_acount_payment_method'
import client from '@/store/client'
import seller from '@/store/seller'
import price_type from '@/store/price_type'
import sale_tax from '@/store/sale_tax'
import sale from '@/store/sale/index'
import provider_order from '@/store/provider_order'
import provider_order_status from '@/store/provider_order_status'
import provider_order_afip_ticket from '@/store/provider_order_afip_ticket'
// Escaneo de facturas de compra con IA (mision escaneo-factura-compra)
import provider_order_scan from '@/store/provider_order_scan'
import order from '@/store/order'
import order_status from '@/store/order_status'
import buyer from '@/store/buyer'
import delivery_zone from '@/store/delivery_zone'
import payment_method from '@/store/payment_method'
import deposit from '@/store/deposit'
import size from '@/store/size'
import color from '@/store/color'
import article_discount from '@/store/article_discount'
import description from '@/store/description'
import budget from '@/store/budget'
import budget_status from '@/store/budget_status'
import afip_information from '@/store/afip_information'
import production_movement from '@/store/production_movement'
import order_production from '@/store/order_production'
import order_production_status from '@/store/order_production_status'
import order_production_status_group from '@/store/order_production_status_group'
import recipe from '@/store/recipe'
import address from '@/store/address'
import title from '@/store/title'
// Submódulo Mensajes de Tienda Online (misión mensajes-tienda-online, 28/9/2026).
import tienda_mensajes from '@/store/tienda_mensajes'
import support_ticket from '@/store/support_ticket'
import support_message from '@/store/support_message'
import payment_method_type from '@/store/payment_method_type'
import configuration from '@/store/configuration'
import service from '@/store/service'
import online_price_type from '@/store/online_price_type'
import order_payment_method_detail from '@/store/order_payment_method_detail'
import report from '@/store/report'
import credit_card from '@/store/credit_card'
import credit_card_payment_plan from '@/store/credit_card_payment_plan'
import commission from '@/store/commission'
import seller_commission from '@/store/seller_commission'
import sale_type from '@/store/sale_type'
// import chart from '@/store/chart'
import pagado_por from '@/store/pagado_por'
import provider_order_extra_cost from '@/store/provider_order_extra_cost'
import article_used_in_recipes from '@/store/article_used_in_recipes'
import update_feature from '@/store/update_feature'
import synced_version_notification from '@/store/synced_version_notification'
import installed_version from '@/store/installed_version'
import task from '@/store/task'
import inventory_linkage from '@/store/inventory_linkage'
import inventory_linkage_scope from '@/store/inventory_linkage_scope'
import article_property from '@/store/article_property'
import article_property_type from '@/store/article_property_type'
import article_property_value from '@/store/article_property_value'
import article_variant from '@/store/article_variant'
import online_configuration from '@/store/online_configuration'
import payment_method_installment from '@/store/payment_method_installment'
import plan from '@/store/plan'
import plan_feature from '@/store/plan_feature'
import dolar from '@/store/dolar'
// Cotización del dólar de la cuenta. Es OTRA cosa que `dolar`, que guarda el precio de los
// planes de ComercioCity traído de bluelytics sin sesión.
import dolar_cotizacion from '@/store/dolar_cotizacion'
import article_ticket_info from '@/store/article_ticket_info'
import check from '@/store/check'
import panel_control from '@/store/panel_control/index'
import meli_order from '@/store/meli_order'
import meli_order_status from '@/store/meli_order_status'
import me_li_payment from '@/store/me_li_payment'
import articles_pre_import from '@/store/articles_pre_import'
import reportes from '@/store/reportes/index'
import article_pre_import_range from '@/store/article_pre_import_range'
import unidad_medida from '@/store/unidad_medida'
import cheque from '@/store/cheque'
import cheque_banco from '@/store/cheque_banco'
// Impuestos de retención propios del dueño (misión retenciones-abm-impuestos, 8/10/2026).
import retencion_impuesto from '@/store/retencion_impuesto'
// Balanzas que imprimen tickets con codigo de barras (mision balanzas-configurables, 3/10/2026).
import balanza from '@/store/balanza'
import expense from '@/store/expense'
import expense_concept from '@/store/expense_concept'
import current_acount_payment_method_discount from '@/store/current_acount_payment_method_discount'
import afip_selected_payment_method from '@/store/afip_selected_payment_method'
import unidad_frecuencia from '@/store/unidad_frecuencia'
import pending from '@/store/pending'
import pending_completed from '@/store/pending_completed'
// Agenda de tareas (Alertas -> Agenda). No es un ABM: trabaja con ocurrencias que expande la API.
import agenda from '@/store/agenda'
import article_lot from '@/store/article_lot'
// Contabilidad por partida doble (extensión `contabilidad`, misión contabilidad-nucleo). No es un ABM: guarda su propio estado.
import accounting from '@/store/accounting'
// Centros de costo (misión centros-de-costo, d1).
import cost_center from '@/store/cost_center'
import business_unit from '@/store/business_unit'
import unit_transfer from '@/store/unit_transfer'
// Fórmulas y producción (extensión `formulas_produccion`): fórmulas con unidades y órdenes de producción.
import formulas_produccion from '@/store/formulas_produccion'

import article_discount_blanco from '@/store/article_discount_blanco'
import article_surchage from '@/store/article_surchage'
import article_surchage_blanco from '@/store/article_surchage_blanco'
 
import tipo_envase from '@/store/tipo_envase'

import deposit_movement from '@/store/deposit_movement/index'
import deposit_movement_status from '@/store/deposit_movement_status'

import cuota from '@/store/cuota'

import caja from '@/store/caja'
import apertura_caja from '@/store/apertura_caja'
import movimiento_caja from '@/store/movimiento_caja'
import concepto_movimiento_caja from '@/store/concepto_movimiento_caja'
import caja_liquidacion_config from '@/store/caja_liquidacion_config'

import default_payment_method_caja from '@/store/default_payment_method_caja'

import movimiento_entre_caja from '@/store/movimiento_entre_caja'

import consultora_de_precio from '@/store/consultora_de_precio'

import afip_tipo_comprobante from '@/store/afip_tipo_comprobante'


// Lo importo solo para que me ande en table-component
// Es real esta en reportes/article_purchase
import article_purchase from '@/store/article_purchase'

import inventory_performance from '@/store/inventory_performance'

import nota_credito from '@/store/nota_credito'
import pago_de_cliente from '@/store/pago_de_cliente'

// Con afip_ticket cargo los problemas al facturar (facturas con errores y sin cae)
import afip_ticket from '@/store/afip_ticket'

import category_price_type_range from '@/store/category_price_type_range'
import article_price_type_group from '@/store/article_price_type_group'


import concepto_stock_movement from '@/store/concepto_stock_movement'

import devoluciones from '@/store/devoluciones'

// Vinoteca
import bodega from '@/store/bodega'
import cepa from '@/store/cepa'
import promocion_vinoteca from '@/store/promocion_vinoteca'

import road_map from '@/store/road_map/index'
import dealer from '@/store/dealer'

import venta_terminada_commission from '@/store/venta_terminada_commission'

import promocion_vinoteca_commission from '@/store/promocion_vinoteca_commission'

import online_template from '@/store/online_template'
import delivery_day from '@/store/delivery_day'

import article_pdf_observation from '@/store/article_pdf_observation'
import article_pdf from '@/store/article_pdf'

import column_position from '@/store/column_position'
import table_column_preference from '@/store/table_column_preference'
import pdf_column_option from '@/store/pdf_column_option'
import pdf_column_profile from '@/store/pdf_column_profile'
// Tipos de hoja y rollos de comandera de los diseños de PDF (misión diseno-ticket-comandera)
import sheet_type from '@/store/sheet_type'

import platform from '@/store/platform'
import article_embeddings_estado from '@/store/article_embeddings_estado'
import platform_connector from '@/store/platform_connector'
import whatsapp_agent_learning from '@/store/whatsapp_agent_learning'
import whatsapp_bot_config from '@/store/whatsapp_bot_config'
import whatsapp_chat from '@/store/whatsapp_chat'
import whatsapp_errores from '@/store/whatsapp_errores'
import whatsapp_template from '@/store/whatsapp_template'

// Chat del asistente IA (botón flotante + panel, extensión agentes_ia).
import ai_chat from '@/store/ai_chat'
// El mostrador del módulo IA (escritorio de informes del dueño, misma extensión).
import mostrador from '@/store/mostrador'

import price_type_surchage from '@/store/price_type_surchage'

import payment_plan from '@/store/payment_plan'

import payment_plan_cuota from '@/store/payment_plan_cuota'

import tienda_nube_order from '@/store/tienda_nube_order'
import tienda_nube_order_status from '@/store/tienda_nube_order_status'

import moneda from '@/store/moneda'
import pais_exportacion from '@/store/pais_exportacion'

import provincia from '@/store/provincia'
import provider_discount from '@/store/provider_discount'

import client_reputation from '@/store/client_reputation'

import expense_category from '@/store/expense_category'

import meli from '@/store/meli'

import meli_listing_type from '@/store/meli_listing_type'
import meli_buying_mode from '@/store/meli_buying_mode'
import meli_item_condition from '@/store/meli_item_condition'
import sync_to_meli_article from '@/store/sync_to_meli_article'
import sync_from_meli_article from '@/store/sync_from_meli_article'
import sync_from_meli_order from '@/store/sync_from_meli_order'

import sale_channel from '@/store/sale_channel'
import article_ubication from '@/store/article_ubication'
import stock_suggestion from '@/store/stock_suggestion'
import stock_suggestion_article from '@/store/stock_suggestion_article'
import purchase_suggestion from '@/store/purchase_suggestion'
import purchase_suggestion_article from '@/store/purchase_suggestion_article'
import offer_suggestion from '@/store/offer_suggestion'
import offer_suggestion_line from '@/store/offer_suggestion_line'

import article_price_range from '@/store/article_price_range'

import turno_caja from '@/store/turno_caja'
import resumen_caja from '@/store/resumen_caja'

import sync_to_tn_article from '@/store/sync_to_tn_article'
import tag from '@/store/tag'

import import_status from '@/store/import_status'
// Procesos en segundo plano (pildora, modal y estado de la conexion al broadcast).
import background_processes from '@/store/background_processes'
import excel_analysis from '@/store/excel_analysis'
import filter_history from '@/store/filter_history'
// Asignaciones de imagenes inteligentes: la solapa Alertas -> Imagenes y su numero rojo (mision
// imagenes-catalogo-completo, 27/9/2026). No sale del factory comun: no es un ABM, es el estado de
// lectura de un modulo con su propio contrato.
import image_assignment from '@/store/image_assignment'
// Sistemas de categorías con IA: la sub-solapa Alertas -> Catálogo -> Categorías y su numero rojo
// (mision categorizacion-tres-modelos, 5/10/2026). Igual que image_assignment, no sale del factory
// comun: no es un ABM, es el estado de lectura de un modulo con su propio contrato.
import category_proposal from '@/store/category_proposal'
// Revisión de las descripciones automáticas que la IA no pudo confirmar: la sub-solapa Alertas ->
// Catálogo -> Descripciones y su número rojo (misión alertas-descripciones, 14/10/2026). Mismo
// criterio que los dos de arriba: no es un ABM, no sale del factory común.
import ai_description_review from '@/store/ai_description_review'
// Búsqueda masiva de peso y medidas de los artículos: la sub-solapa Alertas -> Catálogo -> Medidas y su
// número rojo (misión medidas-masivas-catalogo, 27/10/2026). Mismo criterio que los tres de arriba: no es
// un ABM, no sale del factory común.
import dimension_search from '@/store/dimension_search'

import provider_order_afip_ticket_iva from '@/store/provider_order_afip_ticket_iva'
import provider_order_discount from '@/store/provider_order_discount'

import nota_credito_description from '@/store/nota_credito_description'

import recipe_route from '@/store/recipe_route'
import recipe_route_type from '@/store/recipe_route_type'
import production_batch_status from '@/store/production_batch_status'
import production_batch from '@/store/production_batch'
import production_batch_movement from '@/store/production_batch_movement'
import production_batch_movement_type from '@/store/production_batch_movement_type'

import c_a_payment_method_type from '@/store/c_a_payment_method_type'

import sale_status from '@/store/sale_status'
import sale_deletion_reason from '@/store/sale_deletion_reason'
import sale_sender_info from '@/store/sale_sender_info'
import inputs_size from '@/store/inputs_size'
import actividad_cliente from '@/store/actividad_cliente'

// Sistema de puntos para clientes (extension puntos_clientes). Son DOS stores distintos a
// proposito: `sistema_de_puntos` es el ABM de la configuracion y sale del factory comun, y
// `puntos` es el estado de lectura del modulo (saldo, movimientos, reporte), que no es un ABM.
import sistema_de_puntos from '@/store/sistema_de_puntos'
import puntos from '@/store/puntos'

// Diseños de Vender (mision diseno-vender-configurable, 28/9/2026): donde va cada campo de Vender.
import vender_layout from '@/store/vender_layout'

// Diseños de etiquetas de gondola (mision disenos-etiquetas-gondola, 29/9/2026).
import article_ticket_design from '@/store/article_ticket_design'

// Sesión guardada en el equipo para entrar sin internet (misión ingreso-sin-internet, 23/10/2026).
import { plugin_de_sesion_sin_conexion } from '@/offline/sesion_sin_conexion'


Vue.use(Vuex)

export default new Vuex.Store({
    /*
        Guarda la sesión en el equipo cada vez que el servidor la confirma y la borra con cada
        `auth/setUser(null)`. El porqué de mirar las mutaciones en vez de cada pantalla de login
        está en el docblock del plugin.
    */
    plugins: [plugin_de_sesion_sin_conexion],
    state: {
    },
    mutations: {
    },
    actions: {
    },
    modules: {
        auth,
        employee,
        permission,
        extencion,
        general,
        download_resources,
        error,
        belongs_to_many,
        user,
        global_notification,

        chart,

        papelera,

        demo,
        prueba,
        actualizacion_del_sistema,
        sistema_bloqueado,
        implementacion,
        aviso_precios_compra,

        article,
        brand,
        category,
        condition,
        iva,
        iva_condition,
        provider,
        provider_price_list,
        sub_category,
        location,
        current_acount,
        vender,
        demanda_sin_stock,
        discount,
        surchage,
        combo,
        current_acount_payment_method,
        client,
        seller,
        price_type,
        sale_tax,
        sale,
        provider_order,
        provider_order_status,
        provider_order_afip_ticket,
        provider_order_scan,
        order,
        order_status,
        buyer,
        delivery_zone,
        payment_method,
        deposit,
        size,
        color,
        article_discount,
        description,
        budget,
        budget_status,
        afip_information,
        production_movement,
        order_production,
        order_production_status,
        order_production_status_group,
        recipe,
        address,
        title,
        tienda_mensajes,
        support_ticket,
        support_message,
        payment_method_type,
        configuration,
        service,
        online_price_type,
        order_payment_method_detail,
        report,
        credit_card,
        credit_card_payment_plan,
        commission,
        seller_commission,
        sale_type,
        // chart,
        pagado_por,
        provider_order_extra_cost,
        article_used_in_recipes,
        update_feature,
        synced_version_notification,
        installed_version,
        task,
        inventory_linkage,
        inventory_linkage_scope,
        article_property,
        article_property_type,
        article_property_value,
        article_variant,
        online_configuration,
        payment_method_installment,
        plan,
        plan_feature,
        dolar,
        dolar_cotizacion,
        article_ticket_info,
        check,
        panel_control,
        meli_order,
        meli_order_status,
        me_li_payment,
        articles_pre_import,
        reportes,
        article_pre_import_range,
        unidad_medida,
        cheque,
        cheque_banco,
        retencion_impuesto,
        balanza,
        expense,
        expense_concept,
        current_acount_payment_method_discount,
        afip_selected_payment_method,
        unidad_frecuencia,
        pending,
        pending_completed,
        agenda,
        article_lot,
        accounting,
        cost_center,
        business_unit,
        unit_transfer,
        formulas_produccion,

        article_discount_blanco,
        article_surchage,
        article_surchage_blanco,

        tipo_envase,

        deposit_movement,
        deposit_movement_status,

        cuota,

        caja,
        apertura_caja,
        movimiento_caja,
        concepto_movimiento_caja,
        caja_liquidacion_config,

        default_payment_method_caja,

        movimiento_entre_caja,

        consultora_de_precio,

        afip_tipo_comprobante,

        article_purchase,

        inventory_performance,

        nota_credito,
        pago_de_cliente,

        afip_ticket,

        category_price_type_range,
        article_price_type_group,

        concepto_stock_movement,

        devoluciones,


        // Vinoteca
        bodega,
        cepa,
        promocion_vinoteca,

        road_map,
        dealer,

        venta_terminada_commission,

        promocion_vinoteca_commission,

        online_template,
        delivery_day,

        article_pdf_observation,
        article_pdf,

        column_position,
        table_column_preference,
        pdf_column_option,
        pdf_column_profile,
        sheet_type,

        platform,
        platform_connector,
        article_embeddings_estado,
        whatsapp_agent_learning,
        whatsapp_bot_config,
        whatsapp_chat,
        whatsapp_errores,
        whatsapp_template,

        ai_chat,
        mostrador,

        price_type_surchage,

        payment_plan,

        payment_plan_cuota,

        tienda_nube_order,
        tienda_nube_order_status,

        moneda,
        pais_exportacion,

        provincia,
        provider_discount,

        client_reputation,
        expense_category,

        meli,

        meli_listing_type,
        meli_buying_mode,
        meli_item_condition,
        sync_to_meli_article,
        sync_from_meli_article,
        sync_from_meli_order,

        sale_channel,
        article_ubication,
        stock_suggestion,
        stock_suggestion_article,
        purchase_suggestion,
        purchase_suggestion_article,
        offer_suggestion,
        offer_suggestion_line,

        article_price_range,

        turno_caja,
        resumen_caja,

        sync_to_tn_article,
        tag,

        import_status,
        background_processes,
        excel_analysis,
        filter_history,
        image_assignment,
        category_proposal,
        ai_description_review,
        dimension_search,

        provider_order_afip_ticket_iva,
        provider_order_discount,

        nota_credito_description,

        recipe_route,
        recipe_route_type,
        production_batch_status,
        production_batch,
        production_batch_movement,
        production_batch_movement_type,
        c_a_payment_method_type,

        sale_status,
        sale_deletion_reason,
        sale_sender_info,
        inputs_size,
        actividad_cliente,

        sistema_de_puntos,
        puntos,
        vender_layout,
        article_ticket_design,
        business_hours,
    }
})
