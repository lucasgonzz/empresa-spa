export default [
	// {
	// 	text: 'Ingresar',
	// 	path: '/ingresar-articulo',
	// 	name: 'ingresar',
	// 	component: '@/views/Ingresar',
	// 	can: 'article.store',
	// },
	{
		text: 'Reportes',
		path: '/reportes',
		component: '@/views/Reportes',
		image_url: 'nav-icons-2/reportes.png',
		icon: 'bar-chart-line',
		// image_url: 'nav-icons/caja.png',
		name: 'reportes',
		can: 'reportes.index',
		params: {
			view: 'estado-de-resultados',
		},
	},
	{
		text: 'Listado',
		path: '/listado-de-articulos',
		model_name: 'article',
		component: '@/views/Listado',
		can: 'article.index',
		image_url: 'nav-icons-2/listado.png',
		icon: 'list-ul',
		// image_url: 'nav-icons/listado.png',
	},
	{
		text: 'Vender',
		path: '/vender',
		name: 'vender',
		component: '@/views/Vender',
		can: 'sale.store',
		params: {
			view: 'remito',
		},
		if_has_extencion: 'comerciocity_interno',
		image_url: 'nav-icons-2/vender.png',
		icon: 'cart-check',
		childrens: [
			{
				path: '/presupuestos',
				model_name: 'budget',
				component: '@/views/Budget',
				can: 'budget.index',
				if_has_extencion: ['budgets', 'comerciocity_interno'],
				image_url: 'nuevos-nav-icons/presupuesto.png',
				icon: 'file-earmark-text',
				// image_url: 'nav-icons/presupuestos.png',
			},
		]
	},
	{
		text: 'Alertas',
		path: '/alertas',
		component: '@/views/Alertas',
		icon: 'bell',
		budget_function: 'alerts_count',
		name: 'alertas',
		params: {
			view: 'cobros',
		},
		childrens: [
			{
				text: 'Agenda',
				path: '/agenda',
				model_name: 'pending',
				component: '@/views/Pending',
				image_url: 'nuevos-nav-icons/agenda.png',
				icon: 'calendar-check',
				can: 'pending.index',
				params: {
					view: 'por-realizar',
				},
			},
		],
	},
	/*
		Depósito y Checkeadas (check sales) se sacaron del sistema (decisión de Lucas, 3/11/2026, programa
		«Prueba gratuita de 7 días»): no se van a usar más. Se fueron las dos rutas y sus vistas; el backend
		de `check_sales` no se tocó, y `components/deposito/components/SaleButtons` queda porque lo usan
		Por entregar y Por estado.
	*/
	{
		path: '/ventas',
		model_name: 'sale',
		component: '@/views/Ventas',
		can: 'sale.index',
		function: 'toSales',
		params: {
			view: 'todas',
			sub_view: 'todos',
		},
		image_url: 'nav-icons-2/ventas.png',
		icon: 'cash-stack',
		childrens: [
			{
				path: '/por-entregar',
				text: 'Por Entregar',
				name: 'por-entregar',
				component: '@/views/PorEntregar',
				// can: 'deposito_checkeadas',
				image_url: 'nuevos-nav-icons/por_entregar.png',
				icon: 'truck',
				if_has_extencion: 'ventas_con_fecha_de_entrega',
				can: 'road_map.index',
				params: {
					view: 'ventas',
				},
			},
			{
				/*
					Misión permisos-navegacion-empleados (decisión de Lucas, 9/10/2026): "Por
					Estados" pide `sale.index`, el mismo permiso que el listado de Ventas. Antes no
					tenía `can` y lo veía cualquiera con la extensión: muestra las ventas con sus
					importes, así que un empleado sin permiso para ver ventas tampoco tiene que
					verlas desde acá.

					Además, como hijo sin `can`, hacía aparecer el padre Ventas en el menú de un
					empleado sin ningún permiso (showRoute() en common-vue/mixins/nav.js contaba al
					hijo como permitido). Ese conteo también se corrigió: ahora un hijo cuenta solo
					si el propio hijo se mostraría.
				*/
				path: '/por-estado',
				text: 'Por Estados',
				name: 'por-estado',
				component: '@/views/PorEstado',
				image_url: 'nuevos-nav-icons/por_entregar.png',
				icon: 'ui-checks-grid',
				if_has_extencion: 'ventas_con_estados',
				can: 'sale.index',
				params: {
					view: 'ventas',
				},
			},
			{
				text: 'Devoluciones',
				path: '/devoluciones',
				name: 'devoluciones',
				component: '@/views/Devoluciones',
				can: 'devolucion.store', 
				image_url: 'nuevos-nav-icons/devoluciones.png',
				icon: 'arrow-counterclockwise',
			},
		]
	},
	{
		text: 'Ventas',
		path: '/ventas-completas',
		name: 'VentasAll',
		model_name: 'sale',
		component: '@/views/Ventas',
		can: 'sale.index',
		image_url: 'nav-icons-2/ventas.png',
		icon: 'receipt',
		params: {
			view: 'todas',
			sub_view: 'todos',
		},
		not_show: true,
		childrens: [
			{
				text: 'Devoluciones',
				path: '/devoluciones',
				name: 'devoluciones',
				component: '@/views/Devoluciones',
				can: 'devolucion.store', 
				image_url: 'nuevos-nav-icons/devoluciones.png',
				icon: 'arrow-counterclockwise',
				// image_url: 'iconos-reportes/devoluciones.png',
			},
			{
				path: '/por-entregar',
				text: 'Por Entregar',
				name: 'por-entregar',
				component: '@/views/PorEntregar',
				// can: 'deposito_checkeadas',
				image_url: 'nuevos-nav-icons/por_entregar.png',
				icon: 'truck',
				if_has_extencion: 'ventas_con_fecha_de_entrega',
				can: 'road_map.index',
				params: {
					view: 'ventas',
				},
			}
		]
	},
	{
		path: '/rutas',
		text: 'Rutas',
		name: 'rutas',
		component: '@/views/Rutas',
		// can: 'deposito_checkeadas',
		image_url: 'nuevos-nav-icons/rutas.png',
		icon: 'signpost-split',
		if_has_extencion: 'ventas_con_fecha_de_entrega',
		can: 'road_map.terminadas.index',
	},
	// {
	// 	text: 'Devoluciones',
	// 	path: '/devoluciones',
	// 	name: 'devoluciones',
	// 	component: '@/views/Devoluciones',
	// 	can: 'devolucion.store', 
	// 	image_url: 'nuevos-nav-icons/devoluciones.png',
	// 	// image_url: 'iconos-reportes/devoluciones.png',
	// },
	{
		path: '/proveedores',
		model_name: 'provider',
		component: '@/views/Provider',
		can: 'provider.index',
		params: {
			view: 'proveedores',
		},
		if_has_extencion: 'comerciocity_interno',
		image_url: 'nav-icons-2/proveedores.png',
		icon: 'person-badge',
		// image_url: 'nav-icons/proveedores.png',
	},
	{
		path: '/clientes',
		model_name: 'client',
		component: '@/views/Client',
		can: 'client.index',
		params: {
			view: 'clientes',
		},
		if_has_extencion: 'comerciocity_interno',
		image_url: 'nav-icons-2/clientes.png',
		icon: 'people',
		// image_url: 'nav-icons/clientes.png',
	},
	// {
	// 	text: 'Agenda',
	// 	path: '/agenda',
	// 	model_name: 'pending',
	// 	component: '@/views/Pending',
	// 	image_url: 'nuevos-nav-icons/agenda.png',
	// 	can: 'pending.index',
	// 	params: {
	// 		view: 'por-realizar',
	// 	},
	// },
	// {
	// 	path: '/gastos',
	// 	model_name: 'expense',
	// 	component: '@/views/Expense',
	// 	image_url: 'nuevos-nav-icons/gastos.png',
	// 	can: 'expense.index',
	// },
	// {
	// 	text: 'Panel de Control',
	// 	path: '/panel-de-control',
	// 	component: '@/views/PanelDeControl',
	// 	image_url: 'nav-icons/caja.png',
	// 	name: 'panel',
	// 	params: {
	// 		view: 'proveedores',
	// 		sub_view: 'rendimiento-general',
	// 	},
	// },
	// {
	// 	path: '/presupuestos',
	// 	model_name: 'budget',
	// 	component: '@/views/Budget',
	// 	can: 'budget.index',
	// 	if_has_extencion: ['budgets', 'comerciocity_interno'],
	// 	image_url: 'nuevos-nav-icons/presupuesto.png',
	// 	// image_url: 'nav-icons/presupuestos.png',
	// },
	{
		text: 'Tienda Online',
		name: 'online',
		path: '/online',
		component: '@/views/Online',
		params: {
			view: 'pedidos',
		},
		/*
			Clic en el padre estando en Clientes/Mensajes/Promociones vuelve a Pedidos. Sin este
			flag toRoute() corta por tener el mismo name 'online' (ver debeIrAParamsDeLaRuta en
			common-vue/mixins/nav.js).
		*/
		volver_a_params: true,
		if_has_extencion: 'online',
		can: [
			'order.index',
			'buyer.index',
		],
		/*
			Badge: pedidos sin confirmar + conversaciones con mensajes sin leer de la tienda
			(ver online_menu_alert_count en mixins/nav_functions.js).
		*/
		budget_function: 'online_menu_alert_count',
		image_url: 'nuevos-nav-icons/online.png',
		icon: 'shop',
		// image_url: 'nav-icons/tienda.png',
		/*
			Las secciones se navegan desde acá porque Online.vue ya no monta su nav
			horizontal (misión "chat IA", 15/8/2026). Los hijos van con `function:` y
			NO con name 'online' + params: toRoute() (common-vue/mixins/nav.js)
			corta con `if (route_name == this.route_name) return`, así que un hijo
			llamado 'online' no navegaría nunca estando ya adentro de /online — que es
			justo el caso de uso. Costo conocido y cosmético: los hijos no se pintan
			"activos" (isActiveRoute compara contra route_name).
		*/
		childrens: [
			{
				text: 'Clientes',
				name: 'online_clientes',
				function: 'ir_a_online_clientes',
				can: 'buyer.index',
				icon: 'people',
			},
			{
				/*
					Mensajes (misión mensajes-tienda-online, 28/9/2026): la bandeja de conversaciones
					con los compradores de la tienda. Va con `function:` como sus hermanos, por el
					motivo del comentario de arriba. Se gatea con `buyer.index`, igual que Clientes:
					el `buyer.messages` que usaba el módulo viejo no existe en los seeders.
				*/
				text: 'Mensajes',
				name: 'online_mensajes',
				function: 'ir_a_online_mensajes',
				can: 'buyer.index',
				icon: 'chat-dots',
			},
			/*
				Cupones: se sacó del menú el 14/10/2026 (misión tiendas-demo-y-limpieza-tienda,
				pedido de Lucas). La tienda dejó de ofrecer cupones, así que la pantalla para
				cargarlos no tenía a quién servirle. La tabla `cupons` y `orders.cupon_id` quedan:
				un pedido viejo con cupón sigue mostrando su descuento (ventas/modals/details/SaleInfo.vue).
			*/
			{
				/*
					Promociones (motor de ofertas, 15/8/2026): va con `function:` como
					sus hermanos, por el motivo del comentario de arriba. Desde la misión
					"modulo-ia-mostrador" (14/9/2026) es la ÚNICA entrada del menú a esa
					pantalla: la gemela IA -> Ofertas se fue con el módulo IA viejo. La
					ruta /ofertas/:id? de router/index.js sigue existiendo (la usa el
					puente "Ver las ofertas sugeridas" del chat).
				*/
				text: 'Promociones',
				name: 'online_promociones',
				function: 'ir_a_online_promociones',
				can: 'buyer.index',
				/*
					Sin este gate, un comercio con la extension `online` pero SIN el motor
					de ofertas ve la entrada en el menu, entra, y se come el cartel de
					"este modulo requiere la extension" — o sea que le estamos mostrando
					una funcion que no compro. Lo detecto el chequeo independiente del 15/8/2026.
				*/
				if_has_extencion: 'motor_de_ofertas',
				icon: 'tag',
			},
		],
	},
	{
		text: 'WhatsApp',
		name: 'whatsapp',
		path: '/whatsapp',
		component: '@/views/Whatsapp',
		// Solo visible con la extensión 'agentes_ia' (Agentes de IA) activa (mismo gateo que usa el backend en check_extencion_empresa).
		if_has_extencion: 'agentes_ia',
		icon: 'whatsapp',
		/* Badge con lo que necesita a una persona: mensajes de la IA esperando aprobación (misión sugerencia-ia-como-borrador, 29/9/2026) + chats con un pedido o una consulta del agente sin atender (misión senal-pedidos-y-consultas-del-agente, 16/10/2026) */
		budget_function: 'whatsapp_atencion_count',
	},
	{
		text: 'Tienda Nube',
		name: 'tienda_nube',
		path: '/tienda-nube',
		component: '@/views/TiendaNube',
		params: {
			view: 'pedidos',
		},
		if_has_extencion: 'usa_tienda_nube',
		/* Badge que muestra la cantidad de sincronizaciones fallidas con Tienda Nube */
		budget_function: 'tn_failed_syncs_count',
		// can: [
		// 	'order.index',
		// 	'buyer.index',
		// ],
		image_url: 'nuevos-nav-icons/tienda_nube.png',
		icon: 'cloud',
		// image_url: 'nav-icons/tienda.png',
	},
	{
		text: 'MercadoLibre',
		name: 'mercado_libre',
		path: '/mercado-libre',
		component: '@/views/MercadoLibre',
		// Abre en la solapa "Cuenta" (misión mercado-libre-integracion, 27/10/2026): es donde se
		// conecta la cuenta y se ve si Mercado Libre deja publicar. Antes abría en "Pedidos".
		params: {
			view: 'cuenta',
		},
		if_has_extencion: 'usa_mercado_libre',
		can: [
			'mercado_libre.orders',
		],
		image_url: 'nav-icons/mercado_libre.png',
		icon: 'bag',
	},
	// {
	// 	text: 'Produccion',
	// 	path: '/produccion',
	// 	name: 'produccion',
	// 	component: '@/views/Produccion',
	// 	can: 'produccion.index',
	// 	function: 'toProduccion',
	// 	if_has_extencion: ['production', 'comerciocity_interno'],
	// 	can: [
	// 		'production_movement.index',
	// 		'order_production.index',
	// 		'recipe.index',
	// 	],
	// 	image_url: 'nuevos-nav-icons/produccion.png',
	// },
	{
		text: 'ProduccionV2',
		path: '/produccionV2',
		name: 'produccionV2',
		component: '@/views/ProduccionV2',
		can: 'produccion.index',
		if_has_extencion: ['production', 'comerciocity_interno', 'productionV2'],
		params: {
			view: 'lotes-de-produccion',
		},
		// can: [
		// 	'production_movement.index',
		// 	'order_production.index',
		// 	'recipe.index',
		// ],
		image_url: 'nuevos-nav-icons/produccion.png',
		icon: 'gear-wide-connected',
	},
	{
		// Lotes y vencimientos: sin la extensión el ítem no aparece en el menú (ni la pantalla sirve datos).
		text: 'Lotes y vencimientos',
		path: '/lotes',
		name: 'lotes',
		component: '@/views/Lotes',
		can: 'lotes.index',
		if_has_extencion: 'lotes_vencimientos',
		params: {
			view: 'vencimientos',
		},
		icon: 'hourglass-split',
	},
	{
		// Contabilidad por partida doble: sin la extensión ni el permiso el ítem no aparece en el menú
		// (y la pantalla, si se entra por la URL, muestra el aviso y no pide datos).
		text: 'Contabilidad',
		path: '/contabilidad',
		name: 'contabilidad',
		component: '@/views/Accounting',
		can: 'contabilidad.index',
		if_has_extencion: 'contabilidad',
		params: {
			view: 'diario',
		},
		icon: 'journal-text',
	},
	{
		// Bienes de uso y amortizaciones: sin la extensión ni el permiso el ítem no aparece en el menú (y la
		// pantalla, si se entra por la URL, muestra el aviso y no pide datos).
		text: 'Bienes de uso',
		path: '/bienes-de-uso',
		name: 'bienes_de_uso',
		component: '@/views/FixedAssets',
		can: 'bienes_uso.index',
		if_has_extencion: 'bienes_de_uso',
		params: {
			view: 'bienes',
		},
		icon: 'building',
	},
	{
		// Centros de costo: sin la extensión ni el permiso el ítem no aparece en el menú (y la pantalla, si se
		// entra por la URL, muestra el aviso y no pide datos).
		text: 'Centros de costo',
		path: '/centros-de-costo',
		name: 'centros_de_costo',
		component: '@/views/CostCenters',
		can: 'centros_de_costo.index',
		if_has_extencion: 'centros_de_costo',
		params: {
			view: 'centros',
		},
		icon: 'diagram-3',
	},
	{
		// Unidades de negocio: sin la extensión ni el permiso el ítem no aparece en el menú (y la pantalla, si se
		// entra por la URL, muestra el aviso y no pide datos).
		text: 'Unidades de negocio',
		path: '/unidades-de-negocio',
		name: 'unidades_de_negocio',
		component: '@/views/BusinessUnits',
		can: ['unidades_negocio.index', 'unidades_transferencias.index'],
		if_has_extencion: 'multiempresa',
		params: {
			view: 'tablero',
		},
		icon: 'buildings',
	},
	{
		// Fórmulas y producción: sin la extensión el ítem no aparece en el menú (ni la pantalla sirve datos).
		// Es una pantalla simple (fórmula + orden de un paso); Producción V2 conserva su propio ítem y su gate.
		text: 'Fórmulas y producción',
		path: '/formulas-produccion',
		name: 'formulas_produccion',
		component: '@/views/FormulasProduccion',
		can: 'produccion.index',
		if_has_extencion: 'formulas_produccion',
		params: {
			view: 'ordenes',
		},
		icon: 'clipboard-data',
	},
	{
		// Remitos y entregas: sin la extensión el ítem no aparece en el menú (ni la pantalla sirve datos).
		// La venta por remitos se emite desde Vender / el detalle de la venta; acá se ven y se anulan los
		// remitos, las entregas pendientes y se emite el remito de muestra (permiso remitos.muestras).
		text: 'Remitos',
		path: '/remitos',
		name: 'remitos',
		component: '@/views/Remitos',
		can: 'sale.index',
		if_has_extencion: 'remitos_entregas',
		params: {
			view: 'emitidos',
		},
		icon: 'truck',
	},
	{
		// Facturas de crédito MiPyME: sin la extensión el ítem no aparece en el menú (ni la pantalla sirve datos).
		// Seguimiento de cada FCE emitida: vencimiento de pago, plazo de aceptación, cobro y alertas.
		text: 'Facturas de crédito',
		path: '/facturas-de-credito',
		name: 'facturas_de_credito',
		component: '@/views/FacturasDeCredito',
		can: 'comprobantes.index',
		if_has_extencion: 'fce_mipyme',
		icon: 'bank',
	},
	{
		// Tableros externos: claves de solo lectura para conectar Power BI, Excel o Looker Studio. Sin la extensión no
		// aparece en el menú, y solo lo ve el dueño o un empleado con admin_access.
		text: 'Tableros externos',
		path: '/tableros-externos',
		name: 'tableros_externos',
		component: '@/views/TablerosExternos',
		check_is_owner: true,
		if_has_extencion: 'api_datos',
		icon: 'bar-chart-line',
	},
	{
		text: 'Tesoreria',
		path: '/cajas',
		name: 'caja',
		model_name: 'caja',
		component: '@/views/Caja',
		// if_has_extencion: 'cajas',
		image_url: 'nuevos-nav-icons/cajas.png',
		icon: 'wallet2',
		// image_url: 'nav-icons/cajas.png',
		call_models_always: true,
		can: 'caja.index',
		childrens: [
			{
				path: '/gastos',
				model_name: 'expense',
				component: '@/views/Expense',
				image_url: 'nuevos-nav-icons/gastos.png',
				icon: 'cash-coin',
				can: 'expense.index',
			},
			{
				/*
					Misión cheques-endoso-y-bancos (21/9/2026): el módulo de Cheques vivía en
					Reportes y pasa acá, debajo de Gastos, por pedido de Lucas. El permiso sigue
					siendo `reportes.cheques` (decisión 3 del plan): los empleados que ya lo tenían
					lo ven en el lugar nuevo sin seeder ni tarea manual.

					Sin `model_name` a propósito: setRoute() del menú llenaría el store con
					`cheque/getModels` y lo trataría como una lista, pero GET cheque devuelve los
					cheques agrupados por tipo y estado. El store lo llena views/Cheques.vue.
				*/
				text: 'Cheques',
				path: '/cheques',
				name: 'cheque',
				component: '@/views/Cheques',
				icon: 'journal-check',
				can: 'reportes.cheques',
				params: {
					sub_view: 'recibido',
					sub_sub_view: 'pendientes',
				},
			},
		]
	},
	{
		no_aterrizar: true,
		text: 'ABM',
		name: 'abm',
		params: {
			view: 'articulos',
			sub_view: 'categorias',
			model_name: 'category',
		},
		can: 'abm',
		image_url: 'nav-icons-2/abm.png',
		icon: 'sliders',
		// image_url: 'nav-icons/abm.png',
		childrens: [
			{
				model_name: 'employee',
				name: 'employee',
				path: '/empleados',
				component: '@/common-vue/views/Employee',
				check_is_owner: true,
				if_has_extencion: 'comerciocity_interno',
				image_url: 'nuevos-nav-icons/empleados.png',
				icon: 'person-workspace',
				// image_url: 'nav-icons/empleados.png',
			},
			{
				text: 'Papelera',
				path: '/papelera',
				name: 'papelera',
				params: {
					view: 'articulos',
				},
				component: '@/views/Papelera',
				image_url: 'nuevos-nav-icons/papelera.png',
				icon: 'trash',
				// image_url: 'nav-icons/papelera.png',
				check_is_owner: true,
			},
		]
	},
	{
		/*
			Misión permisos-navegacion-empleados (decisión de Lucas, 9/10/2026): Comprobantes
			pide un permiso propio, `comprobantes.index` ("Ver Comprobantes (notas de crédito y
			pagos de clientes)", grupo Ventas del catálogo de permisos de empresa-api). Antes no
			tenía `can` y cualquier empleado, aun sin ningún permiso, veía las notas de crédito y
			los pagos de los clientes con sus importes.

			🔴 El slug tiene que coincidir carácter por carácter con el que crea
			PermisosCatalogoHelper en la API. Y para que los empleados que hoy usan Comprobantes no
			lo pierdan de golpe con el release, el seeder suelto PermissionComprobantesIndexSeeder
			se lo da a los que ya tienen `sale.index`, `client.index` o `devolucion.store` (en
			Comprobantes se reintenta facturar con ARCA una nota de crédito sin CAE): tiene que correr en el
			despliegue de cada cliente. Sin ese seeder los empleados dejan de ver el módulo (el
			dueño y el acceso maestro lo siguen viendo: `can()` les da true siempre).
		*/
		text: 'Comprobantes',
		path: '/comprobantes',
		name: 'comprobantes',
		component: '@/views/Comprobantes',
		can: 'comprobantes.index',
		image_url: 'nuevos-nav-icons/comprobantes.png',
		icon: 'file-earmark-text',
		// image_url: 'nav-icons/comprobantes.png',
		params: {
			view: 'notas-de-credito',
		},
	},
	{
		text: 'Cons. Precios',
		path: '/consultora-de-precios',
		name: 'consultora_de_precios',
		component: '@/views/ConsultoraDePrecios',
		if_has_extencion: 'consultora_de_precios',
		image_url: 'nav-icons/consulta_precios.png',
		icon: 'graph-up-arrow',
	},
	{
		/*
			Tutoriales: el centro de recursos (misión centro-de-recursos-clientes, 13/10/2026), la
			página con los videos del sistema, en recursos.comerciocity.com. En el menú se llama
			"Tutoriales" y no "Centro de recursos" a propósito: a 1366 px ese texto se cortaba en
			"Centro de recurs…", y quedaba justo arriba de "Recursos" (la descarga de datos), que es
			otra cosa. No es una pantalla de esta SPA: va con
			`function:` y abrir_centro_de_recursos() (mixins/route_functions.js) la abre en otra
			pestaña con un pase de un solo uso, así entra con el usuario logueado y guarda su avance.

			Sin `can` ni extensión a propósito: lo ve todo usuario, dueño o empleado (decisión de
			Lucas). `no_aterrizar: true` porque redirect() de common-vue/mixins/permissions.js
			aterriza en la primera ruta sin `can`, y esta no tiene una ruta del router a la que ir.
			Va al final del array: queda abajo de todo, justo arriba de "Recursos" (que es otra cosa,
			la descarga de datos).
		*/
		text: 'Tutoriales',
		name: 'centro_de_recursos',
		function: 'abrir_centro_de_recursos',
		icon: 'collection-play',
		no_aterrizar: true,
	},
	{
		text: 'Implementación',
		path: '/implementacion',
		name: 'implementacion',
		icon: 'list-check',
		no_aterrizar: true,
	},
]
