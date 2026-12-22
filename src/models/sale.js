export default {
	properties: [
		{
			text: 'N°',
			key: 'num',
			type: 'number',
			not_show_on_form: true,
			filter_modal_position: 1,
			use_in_search_modal: true,
		},
		{
			group_title: 'Datos generales',
		},
		{
			text: 'Total',
			key: 'total',
			type: 'number',
			only_show: true,
			is_price: true,
			check_simbolo_moneda: true,
			// function: 'totalSale',
		},
		{
			text: 'Total Facturado',
			type: 'number',
			key: 'total_facturado',
			only_show: true,
			is_price: true,
			// v_if: ['afip_ticket', '!=', null],
		},
		{
			text: 'Ganancia',
			type: 'number',
			key: 'ganancia',
			only_show: true,
			is_price: true,
			if_is_admin: true,
			// La ganancia de una venta en dolares esta en dolares: "USD 11,85" y no "$11,85" al lado de un
			// Total que dice "USD 28,92" (Lucas, 30/9/2026). Ver el comentario de _check_moneda().
			check_simbolo_moneda: true,
		},
		{
			text: 'Moneda',
			type: 'select',
			key: 'moneda_id',
			// Misión venta-en-dolares: moneda y cotización sólo si el negocio vende en dólares.
			if_has_extencion: 'ventas_en_dolares',
			only_show: true,
			use_store_models: true,
		},
		{
			text: 'Cotizacion USD',
			type: 'number',
			key: 'valor_dolar',
			if_has_extencion: 'ventas_en_dolares',
			only_show: true,
			is_price: true,
		},
		{
			text: 'Sucursal',
			type: 'select',
			key: 'address_id',
			relation_prop_name: 'street',
			only_show: true,
			use_store_models: true,
		},
		{
			text: 'Hora',
			key: 'hora',
			function: 'get_hora',
			// is_hour: true,
			only_show: true,
			no_usar_en_filtros: true,
		},
		{
			text: 'Fecha Entrega',
			key: 'fecha_entrega',
			is_date: true,
			only_show: true,
			if_has_extencion: 'ventas_con_fecha_de_entrega',
		},
		{
			text: 'Cliente',
			key: 'client_id',
			type: 'search',
			store: 'client',
			// La busqueda va siempre contra la API (global-search/client), nunca contra el store:
			// hay cuentas con miles de clientes y el resultado no puede depender de que la descarga
			// del store haya terminado. Aca el campo es only_show, asi que el que lo usa es el modal
			// de filtros del listado de ventas (ver filter_modal_position), que igual pasa la prop
			// al buscador. No sacar.
			search_from_api: true,
			only_show: true,
			// v_if: ['client_id', '!=', null],
			// button: {
			// 	function: 'showClientCurrentAcount',
			// },
			filter_modal_position: 2,
			// Habilita las propiedades del cliente (Nombre, Telefono, Descripcion...) como columnas
			// del listado, en el modal "Propiedades para mostrar". Es opt-in por relacion y no una
			// deteccion automatica de belongsTo: hay props _id cuyo modelo trae campos que nunca
			// tienen que ser una columna (employee.visible_password, "Contraseña").
			related_model_columns: true,
		},
		{
			text: 'Empleado',
			key: 'employee_id',
			use_store_models: true,
			type: 'search',
			only_show: true,
		},
		{
			text: 'Vendedor',
			key: 'seller_id',
			use_store_models: true,
			type: 'select',
			only_show: true,
			not_show: true,
			// if_has_extencion: 'indicar_vendedor_en_vender',
		},
		{
			text: 'Tipo de venta',
			key: 'sale_type_id',
			use_store_models: true,
			type: 'select',
			only_show: true,
			not_show: true,
			// if_has_extencion: 'indicar_vendedor_en_vender',
		},
		{
			text: 'En acopio',
			key: 'en_acopio',
			type: 'checkbox',
			only_show: true,
			if_has_extencion: 'acopios',
		},
		{
			text: 'Observaciones',
			key: 'observations',
			type: 'textarea',
			only_show: true,
		},
		{
			text: 'Observaciones Ocultas',
			key: 'observations_ocultas',
			type: 'textarea',
			only_show: true,
		},
		{
			text: 'Datos envío etiqueta',
			key: 'sale_delivery_info',
			not_show: true,
			no_usar_en_filtros: true,
		},
		{
			text: 'Remitente etiqueta',
			key: 'sale_sender_info',
			not_show: true,
			no_usar_en_filtros: true,
		},


		{
			group_title: 'Pago',
		},
		{
			text: 'Met Pago',
			key: 'met_pago',
			function: 'get_sale_payment_methods',
			no_usar_en_filtros: true,
		},
		/*
			Condición de venta (ticket #205): «Contado» o «Cuenta corriente», calculada con la regla de
			utils/condicion_de_venta.js a partir de client_id, omitir_en_cuenta_corriente y save_current_acount.
			No mira el débito ni su estado: describe cómo se hizo la venta aunque la deuda se pague después.
			Arranca oculta, sólo en el listado, sin filtro ni búsqueda.
		*/
		{
			text: 'Condición de venta',
			key: 'condicion_de_venta',
			function: 'get_sale_condicion_de_venta',
			only_show: true,
			not_show: true,
			not_show_on_form: true,
			no_usar_en_filtros: true,
			not_use_in_global_search: true,
		},
		/*
			Cobrado / saldo (ticket #211): «Cobrado $X · Saldo $Y» de la venta, calculado con
			utils/cobros_por_entregar.js desde el débito de su cuenta corriente (o «Contado»). Arranca oculta, sólo en
			el listado, sin filtro ni búsqueda, y NO está en los defaults de table_scopes.por_entregar: se elige desde
			el botón de columnas, así no cambia la tabla de los comercios que no usan la opción.
		*/
		{
			text: 'Cobrado / saldo',
			key: 'cobrado_y_saldo',
			function: 'get_sale_cobrado_y_saldo',
			only_show: true,
			not_show: true,
			not_show_on_form: true,
			no_usar_en_filtros: true,
			not_use_in_global_search: true,
		},
		{
			text: 'Cuotas',
			key: 'cantidad_cuotas',
			type: 'number',
			only_show: true,
			not_show: true,
			v_if: ['cantidad_cuotas', '!=', 0],
		},
		{
			text: 'Lista de Precios',
			key: 'price_type_id',
			use_store_models: true,
			not_show: true,
			only_show: true,
			// Solo mostrar si hay lista asignada (id distinto de null y de 0).
			v_if: ['price_type_id', '>', 0],
		},
		{
			text: 'Caja destino',
			key: 'caja_id',
			use_store_models: true,
			not_show: true,
			only_show: true,
			if_has_extencion: 'cajas',
			v_if: ['save_current_acount', '==', 0],
		},
		/*
			Las DOS caras de la extension forzar_total conviven en la ficha, y no es duplicado:

			- `descuento` es la version vieja y guarda un PORCENTAJE. Ya no lo escribe nadie desde
			  VENDER, pero las ventas hechas antes de esta mision lo tienen y se tienen que poder
			  leer. Por eso no se saca ni se reinterpreta como monto: hacerlo mostraria "-12%" como
			  si fueran 12 pesos en todo el historico.
			- `forzar_total_monto` es la version nueva y guarda el MONTO con signo (negativo
			  descuenta, positivo recarga).

			Las dos se esconden solas cuando vienen vacias: showProperty() con check_if_is_empty
			descarta la prop antes de llegar al gate de la extension.
		*/
		{
			text: 'Descuento forzado (%)',
			key: 'descuento',
			not_show: true,
			only_show: true,
			if_has_extencion: 'forzar_total',
		},
		{
			text: 'Total forzado',
			key: 'forzar_total_monto',
			is_price: true,
			not_show: true,
			only_show: true,
			if_has_extencion: 'forzar_total',
		},
		{
			text: 'Metodos de Pago',
			key: 'current_acount_payment_methods',
			store: 'current_acount_payment_method',
			type: 'search',
			only_show: true,
			belongs_to_many: {
				model_name: 'current_acount_payment_method',
				pivot_props_to_show: [
					{
						text: 'Monto',
						key: 'amount',
						is_price: true,
					},
					{
						text: 'Moneda',
						key: 'moneda_id',
						// type: 'select',
						use_store_models: true,
					},
					{
						text: 'Cotizacion',
						key: 'cotizacion',
						is_price: true,
					},
					{
						text: 'Monto cotizado',
						key: 'amount_cotizado',
						is_price: true,
					},
					{
						text: 'Descuento',
						key: 'discount_amount',
						is_price: true,
					},
					{
						text: 'Caja',
						key: 'caja_id',
						use_store_models: true,
					},
				],
			},
			no_usar_en_filtros: true,
			not_show: true,
		},


		{
			group_title: 'Productos y servicios',
		},
		{
			text: 'Articulos',
			key: 'articles',
			store: 'article',
			belongs_to_many: {
				props_to_show: [
					{
						text: 'Cod barras',
						key: 'bar_code',	
						show: true,
					},
					{
						text: 'Cod Prov',
						key: 'provider_code',	
						show: true,
					},
					{
						text: 'Nombre',
						key: 'name',
						function: 'get_sale_article_display_name',
						show: true,
					},
				],
				pivot_props_to_show: [
					{
						text: 'Variante',
						key: 'variant_description',
					},
					{
						text: 'Cantidad',
						key: 'amount',
					},
					{
						text: 'Descuento',
						key: 'discount',
					},
					{
						text: 'Precio unitario',
						key: 'price',
						is_price: true,
						check_simbolo_moneda: true,
					},
					{
						text: 'Precio total',
						key: 'item_price_total',
						function: 'getTotalItem',
						is_price: true,
						check_simbolo_moneda: true,
					},
					{
						text: 'Precio con IVA unitario',
						key: 'item_price_con_iva',
						function: 'get_sale_item_price_con_iva',
						is_price: true,
						check_simbolo_moneda: true,
						hidden_by_default: true,
					},
					{
						text: 'Precio con IVA total',
						key: 'item_price_con_iva_total',
						function: 'get_sale_item_price_con_iva_total',
						is_price: true,
						check_simbolo_moneda: true,
						hidden_by_default: true,
					},
					{
						text: 'Precio sin IVA unitario',
						key: 'item_price_sin_iva',
						function: 'get_sale_item_price_sin_iva',
						is_price: true,
						check_simbolo_moneda: true,
						hidden_by_default: true,
					},
					{
						text: 'Precio sin IVA total',
						key: 'item_price_sin_iva_total',
						function: 'get_sale_item_price_sin_iva_total',
						is_price: true,
						check_simbolo_moneda: true,
						hidden_by_default: true,
					},
					{
						text: 'Costo unitario',
						key: 'cost',
						is_price: true,
						if_is_admin: true,
						check_simbolo_moneda: true,
					},
					{
						text: 'Costo total',
						key: 'item_cost_total',
						function: 'get_sale_item_cost_total',
						is_price: true,
						if_is_admin: true,
						check_simbolo_moneda: true,
						hidden_by_default: true,
					},
					{
						text: 'Ganancia',
						key: 'ganancia',
						is_price: true,
						if_is_admin: true,
						check_simbolo_moneda: true,
					},
					{
						text: 'U/D',
						key: 'returned_amount',
					},
					{
						text: 'U/E',
						key: 'delivered_amount',
					},
					{
						text: 'Agregado',
						key: 'fecha_agregado',
						is_date: true,
					},
				],
			},
			no_usar_en_filtros: true,
		},
		{
			if_has_extencion: 'combos',
			text: 'Combos',
			key: 'combos',
			store: 'combo',
			belongs_to_many: {
				model_name: 'combo',
				props_to_show: [
					{
						text: 'Nombre',
						key: 'name',
					},
				],
				pivot_props_to_show: [
					{
						text: 'Precio',
						key: 'price',
						is_price: true,
					},
					{
						text: 'Cantidad',
						key: 'amount',
					},
				]
			},
			no_usar_en_filtros: true,
		},
		{
			if_has_extencion: 'vinoteca',
			text: 'Promociones',
			key: 'promocion_vinotecas',
			store: 'promocion_vinoteca',
			belongs_to_many: {
				model_name: 'promocion_vinotecas',
				props_to_show: [
					{
						text: 'Nombre',
						key: 'name',
					},
				],
				pivot_props_to_show: [
					{
						text: 'Precio',
						key: 'price',
						is_price: true,
					},
					{
						text: 'Cantidad',
						key: 'amount',
					},
				]
			},
			no_usar_en_filtros: true,
		},
		
		{
			text: 'Servicios',
			key: 'services',
			store: 'service',
			belongs_to_many: {
				model_name: 'service',
				props_to_show: [
					{
						text: 'Nombre',
						key: 'name',
					},
				],
				pivot_props_to_show: [
					{
						text: 'Precio',
						key: 'price',
						is_price: true,
					},
					{
						text: 'Cantidad',
						key: 'amount',
					},
					{
						text: 'U/D',
						key: 'returned_amount',
					},
				]
			},
			no_usar_en_filtros: true,
		},

		// Grupo Devoluciones: se dibuja con el slot `devoluciones` de SaleModal. Sólo aparece si la
		// venta ya está guardada y tiene devoluciones (show_sale_devoluciones, mixins/model_functions.js).
		{
			group_title: 'Devoluciones',
		},
		{
			text: 'Devoluciones',
			key: 'devoluciones',
			v_if_function: 'show_sale_devoluciones',
			// Ancho completo: cada tarjeta lleva una tabla de artículos que no entra en la columna estándar.
			full_cols: true,
			not_show: true,
			no_usar_en_filtros: true,
		},
	],
	singular_model_name_spanish: 'Venta',
	plural_model_name_spanish: 'Ventas',
	create_model_name_spanish: 'Nueva',
	color_display_function: true,
	text_delete: 'la',
	// Columnas por defecto de cada ambito de tabla (preference_type `table_<ambito>`): una misma
	// tabla de ventas mirada desde otra pantalla, con su propia configuracion de columnas y sin
	// pisar la del listado de Ventas (`table`). Las keys van en el orden en que arrancan visibles;
	// el resto de las propiedades queda disponible en el modal pero destildado.
	table_scopes: {
		por_entregar: {
			default_visible_keys: ['num', 'total', 'fecha_entrega', 'client_id', 'employee_id'],
		},
	},
}