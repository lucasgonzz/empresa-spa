export default {
	properties: [
		{
			text: 'Nombre',
			key: 'name',
			type: 'text',
			value: '',
			is_title: true,
		},
		{
			text: 'Tipo',
			key: 'c_a_payment_method_type_id',
			type: 'select',
			use_store_models: true,
		},
		{
			text: 'Punto de venta para facturar',
			key: 'afip_information_id',
			type: 'select',
			// Sólo se edita en el formulario: en la lista generaba una columna vacía (id sin nombre).
			not_show_on_table: true,
			value: null,
			// options: [] intencional (mismo patrón que models/address.js): evita el select genérico
			// por «*_id»; las opciones reales las arma dynamic_options_function con los puntos del negocio.
			options: [],
			dynamic_options_function: 'get_payment_method_afip_information_options',
			v_if_function: 'punto_fiscal_por_medio_de_pago_v_if_function',
			descriptions: [
				'Al elegir este medio de pago en Vender, la venta se factura con este punto de venta. Si la venta se reparte entre medios con puntos distintos, Vender no elige ninguno y te avisa.',
			],
		},
		{
			// Editor propio (una fila por sucursal); mismo contrato y opción del dueño que el punto global.
			text: 'Punto de venta por sucursal',
			key: 'branch_afip_information_ids',
			form_component: () => import('@/components/abm/payment-methods/BranchAfipInformations'),
			v_if_function: 'punto_fiscal_por_medio_de_pago_v_if_function',
			not_show_on_table: true,
			full_cols: true,
			not_show: true,
		},
	],
	abm_descripcion: {
		para_que_sirve: 'Define los métodos de pago con los que cobrás las ventas y los pagos de cuenta corriente: efectivo, transferencia, cheque, tarjeta, etc.',
		implicancias: 'Es uno de los recursos centrales del sistema: los métodos definidos acá se usan al cobrar en Vender, al registrar pagos de clientes en cuenta corriente, en los descuentos por método de pago, en las cajas por defecto y en la selección de qué se factura en ARCA. El tipo (por ejemplo cheque) habilita datos adicionales al cobrar.',
		como_se_utiliza: 'Creá cada método con su nombre y tipo. Después aparecen como opciones en todas las pantallas de cobro.',
		palabras_clave: ['cobro', 'efectivo', 'transferencia', 'cheque', 'tarjeta', 'pago'],
	},
	singular_model_name_spanish: 'Metodo de Pago',
	plural_model_name_spanish: 'Metodos de Pago',
	create_model_name_spanish: 'Nuevo',
	text_delete: 'el',
}