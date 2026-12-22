/*
 * Componentes propios de solapas del ABM.
 *
 * 🔴 Se declaran ACA AFUERA, y no adentro del computed, a proposito: Vue cachea el
 * componente asincrono sobre la funcion misma (factory.resolved). Si la fabrica se crea de
 * nuevo en cada evaluacion del computed, cada render vuelve a arrancar el import y remonta
 * el componente desde cero.
 */
const componente_integraciones_tienda_online = () => import('@/components/abm/integraciones/TiendaOnline')
// Solapa WhatsApp de Integraciones: estado de la conexion (sin credenciales). Ver src/models/whatsapp_bot_config.js.
const componente_integraciones_whatsapp = () => import('@/components/abm/integraciones/WhatsApp')
// Solapa Facebook e Instagram de Integraciones (misión meta-conexion-clientes): conexión con Meta, no es un
// modelo con tabla. Ver src/models/integracion_meta.js.
const componente_integraciones_meta = () => import('@/components/abm/integraciones/meta/Index')
// Diseños de Vender (mision diseno-vender-configurable, 28/9/2026): editor de arrastrar y soltar,
// no un formulario. Ver src/models/vender_layout.js.
const componente_disenos_de_vender = () => import('@/components/abm/disenos-de-vender/Index')
// Diseños de etiquetas de gondola (mision disenos-etiquetas-gondola, 29/9/2026): editor de
// arrastrar y soltar sobre la etiqueta. Ver src/models/article_ticket_design.js.
const componente_disenos_de_etiquetas = () => import('@/components/abm/disenos-de-etiquetas/Index')
// Solapas de ABM -> Autopartes (misión autopartes-versiones-y-equivalencias): catálogo de vehículos
// (renombrar, unificar y borrar) y reporte de los vehículos de los compradores de la tienda. No son
// modelos con tabla. Ver src/models/vehicle_catalog.js y src/models/buyer_vehicle_report.js.
const componente_autopartes_vehiculos = () => import('@/components/abm/autopartes/vehicle-catalog/Index')
const componente_autopartes_vehiculos_de_compradores = () => import('@/components/abm/autopartes/BuyerVehicleReport')
// Solapa de ABM -> Horarios (misión agente-empleados-horario-laboral): los días y horarios de atención del
// negocio. No es un modelo con tabla. Ver src/models/business_hours.js.
const componente_horarios = () => import('@/components/abm/horarios/Index')

export default {
	computed: {
		// Grupos ("views") del modulo de ABM, reorganizados por dominio de negocio.
		// Cada recurso aparece en un solo grupo. El primer modelo de cada grupo es el
		// que se abre por defecto al entrar a la pestania (Abm.vue -> setSelectedView).
		abm_views() {
			/*
				Solapas de ABM -> Impresion. "Observaciones para el PDF de articulos" va solo si el
				dueño tiene el PDF de articulos a medida de Truvari (users.article_pdf_personalizado
				== 'truvari'): es el UNICO PDF que imprime esas observaciones (TruvariArticleListPdf de
				la API, que ArticleController elige con esa misma condicion). Para cualquier otro
				negocio la solapa guardaba textos que no salian en ningun lado.

				Al no estar en la lista, tampoco la ofrece el buscador del ABM ni se abre entrando por
				la URL: los dos leen esta misma lista. Sin dueño cargado todavia, no va (vuelve sola
				cuando llega, porque `owner` es reactivo).
			*/
			let modelos_impresion = ['article_pdf']
			if (this.owner && this.owner.article_pdf_personalizado == 'truvari') {
				modelos_impresion.push('article_pdf_observation')
			}
			modelos_impresion.push('pdf_column_profile')

			return [
				// Clasificacion, atributos e importacion de articulos
				{
					view: 'articulos',
					models: [
						'category',
						'sub_category',
						'brand',
						'combo',
						'tipo_envase',
						'unidad_medida',
						'article_ubication',
						'article_property_type',
						'article_property_value',
						'column_position',
						'article_pre_import_range',
						// Al final a proposito: el primero de la lista es la solapa que abre por defecto.
						'article_ticket_design',
					],
					// 'article_ticket_design' monta su propio componente (tarjetas + editor), no el ABM generico
					componentes: {
						article_ticket_design: componente_disenos_de_etiquetas,
					},
				},
				// Todo lo relacionado a precios en un solo lugar (marco de precios Fase 2)
				{
					view: 'precios',
					models: [
						'price_type',
						'discount',
						'surchage',
						'category_price_type_range',
						'article_price_type_group',
						'current_acount_payment_method_discount',
						'sale_tax',
					],
				},
				// Configuracion de venta (sin precios, cobros ni comisiones)
				{
					view: 'ventas',
					models: [
						'sale_status',
						'sale_type',
						'sale_sender_info',
						'client_reputation',
						'sale_deletion_reason',
						// Al final a proposito: el primero de la lista es la solapa que abre por defecto.
						'vender_layout',
					],
					// 'vender_layout' monta su propio componente (tarjetas + editor), no el ABM generico
					componentes: {
						vender_layout: componente_disenos_de_vender,
					},
				},
				// Metodos de cobro y planes de pago en cuenta corriente
				{
					view: 'cuenta corriente',
					models: [
						'current_acount_payment_method',
						'cuota',
					],
				},
				// Comisiones de vendedores (antes mezcladas dentro de ventas)
				{
					view: 'comisiones',
					models: [
						'commission',
						'venta_terminada_commission',
						'promocion_vinoteca_commission',
					],
				},
				// Caja y tesoreria (default_payment_method_caja vive SOLO aca)
				{
					view: 'tesoreria',
					models: [
						'turno_caja',
						'concepto_movimiento_caja',
						'default_payment_method_caja',
						// Bancos de cheques (misión cheques-endoso-y-bancos, 21/9/2026)
						'cheque_banco',
						// Impuestos de retención (misión retenciones-abm-impuestos, 8/10/2026)
						'retencion_impuesto',
					],
				},
				// Gastos
				{
					view: 'gastos',
					models: [
						'expense_concept',
						'expense_category',
					],
				},
				// Facturacion ARCA
				{
					view: 'facturacion',
					models: [
						'afip_information',
						'afip_selected_payment_method',
					],
				},
				// Depositos e inventario
				{
					view: 'inventario',
					models: [
						'inventory_linkage',
						'deposit_movement_status',
					],
				},
				// Produccion
				{
					view: 'produccion',
					models: [
						// El primero de esta lista es la solapa que abre por defecto. Los grupos van
						// segundos a proposito: la mayoria de los clientes no usa grupos, y ponerlos
						// primero les cambiaria la pantalla de entrada de ABM > Produccion sin motivo.
						'order_production_status',
						'order_production_status_group',
						'recipe_route_type',
					],
				},
				// Todo lo de impresion / PDF junto
				{
					view: 'impresion',
					// Ver arriba: las observaciones solo para el PDF a medida de Truvari.
					models: modelos_impresion,
				},
				// Datos de la organizacion: sucursales y geografia
				{
					view: 'sucursales',
					models: [
						'address',
						'provincia',
						'location',
					],
				},
				// Tienda online
				{
					view: 'tienda online',
					models: [
						'title',
						'delivery_day',
						'delivery_zone',
						'payment_method',
					],
					// Las zonas de envío ahora son las formas de envío propias del comercio (misión
					// formas-envio-direcciones-maps, 19/10/2026). La solapa se llama así sin cambiar
					// el plural del modelo, para que la URL /abm/tienda-online/zonas-de-envio siga
					// resolviendo (la usan el asistente IA y un clip del centro de recursos).
					nombres: {
						delivery_zone: 'Formas de envío',
					},
				},
				// Integraciones externas, en tres solapas: lo que conecta el SISTEMA con otra
				// plataforma (Mercado Libre, Tienda Nube), lo que conecta la TIENDA ONLINE
				// (Mercado Pago, Zipnova) y el bot de WHATSAPP.
				{
					view: 'integraciones',
					models: [
						'platform_connector',
						'integracion_tienda_online',
						'whatsapp_bot_config',
						'integracion_meta',
					],
					// Etiqueta propia de la solapa, cuando el plural del modelo no es el nombre
					// con el que el dueño del negocio piensa esa integracion ("Conectores de
					// plataforma" no le dice nada; "Sistema" si).
					//
					// 🔴 El segmento de la URL NO cambia: Abm.vue le pone al item un `route_value`
					// con el plural del modelo, asi que /abm/integraciones/conectores-de-plataforma
					// sigue resolviendo igual que antes y el buscador de recursos del ABM --que
					// arma sus enlaces con ese plural-- no se entera de nada.
					nombres: {
						platform_connector: 'Sistema',
						whatsapp_bot_config: 'WhatsApp',
						integracion_meta: 'Facebook e Instagram',
					},
					// La configuracion del bot de WhatsApp es parte de "Agentes de IA": sin esa
					// extension la solapa no se ofrece (ni en las pestañas, ni por URL, ni en el
					// buscador del ABM). Las otras dos solapas de Integraciones no cambian.
					models_if_has_extencion: {
						whatsapp_bot_config: 'agentes_ia',
						// La conexión con Meta la usa el asistente de IA: misma extensión.
						integracion_meta: 'agentes_ia',
					},
					// Solapas que montan un componente propio en vez del ABM generico.
					// 'integracion_tienda_online' no es un modelo: no tiene tabla, ni store, ni
					// endpoint de ABM. Ver src/models/integracion_tienda_online.js.
					componentes: {
						integracion_tienda_online: componente_integraciones_tienda_online,
						// 🔴 WhatsApp NO usa el ABM generico: ese listaba/editaba la clave de Kapso y el
						// secreto del webhook. El componente solo muestra el estado de la conexion.
						whatsapp_bot_config: componente_integraciones_whatsapp,
						// Conexión de Facebook e Instagram (no es un modelo: ver integracion_meta.js).
						integracion_meta: componente_integraciones_meta,
					},
				},
				// Extension: Autopartes (slug compatibilidad_vehiculos)
				{
					if_has_extencion: 'compatibilidad_vehiculos',
					view: 'autopartes',
					models: [
						'vehicle_catalog',
						'buyer_vehicle_report',
					],
					// Las dos solapas montan un componente propio en vez del ABM genérico.
					componentes: {
						vehicle_catalog: componente_autopartes_vehiculos,
						buyer_vehicle_report: componente_autopartes_vehiculos_de_compradores,
					},
				},
				// Extension: vinoteca
				{
					if_has_extencion: 'vinoteca',
					view: 'vinoteca',
					models: [
						'bodega',
						'cepa',
					],
				},
				// Extension: Mercado Libre
				{
					if_has_extencion: 'usa_mercado_libre',
					view: 'meli',
					models: [
						'meli_listing_type',
						'meli_buying_mode',
						'meli_item_condition',
					],
				},
				// Extension: sistema de puntos para clientes
				{
					if_has_extencion: 'puntos_clientes',
					view: 'puntos',
					models: [
						'sistema_de_puntos',
					],
				},
				/*
					Balanzas (mision balanzas-configurables, 3/10/2026): cada balanza que imprime
					tickets con codigo de barras (codigo con el que empieza el ticket, articulo e
					importe/peso). Ver src/models/balanza.js.

					No va detras de una extension sino de la CONFIGURACION DEL DUEÑO: aparece solo si
					eligio "Por balanza" en Configuracion -> Modulo de VENDER -> Tickets de balanza
					(users.tickets_de_balanza). Con "Por PLU" no hace falta: ahi el codigo del ticket
					trae el PLU del articulo y se carga en su ficha. El gate lo resuelve
					cumple_config_del_dueno() de common-vue/mixins/generals.js, en Abm.vue y en el
					buscador del ABM.
				*/
				{
					if_config_del_dueno: { key: 'tickets_de_balanza', value: 'balanzas' },
					view: 'balanzas',
					models: [
						'balanza',
					],
				},
				/*
					Horarios de atención: sólo el dueño o un `admin_access`, que son quienes pueden guardarlos
					(un empleado no puede estirar el horario que lo limita). Con eso tampoco entra al catálogo de
					soporte, que se genera sin usuario.
				*/
				...(this.is_admin ? [{
					view: 'horarios',
					models: [
						'business_hours',
					],
					componentes: {
						business_hours: componente_horarios,
					},
				}] : []),
			]
		},
	}
}
