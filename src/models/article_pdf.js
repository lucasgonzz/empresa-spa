export default {
	properties: [
		{
			text: 'Nombre del diseño',
			key: 'nombre',
			type: 'text',
		},
		{
			text: 'Título (encabezado del PDF)',
			key: 'titulo',
			type: 'text',
		},
		{
			text: 'Mostrar precio anterior',
			key: 'mostrar_precio_anterior',
			type: 'checkbox',
		},
		{
			text: 'Texto personalizado',
			key: 'texto_personalizado',
			type: 'text',
		},
		{
			text: 'Mostrar fecha de impresión',
			key: 'motrar_fecha_impresion',
			type: 'checkbox',
		},
		{
			// Activa el formato de cartel con recuadro de precio pagando en efectivo/transferencia.
			// El porcentaje sale solo de los descuentos de los métodos de pago (el mismo que se usa al cobrar).
			text: 'Cartel con precio en efectivo o transferencia',
			key: 'mostrar_precio_efectivo',
			type: 'checkbox',
			description: 'Muestra el precio con el descuento de efectivo/transferencia en un recuadro amarillo. Oculta el precio sin impuestos y el precio anterior. El descuento sale del que elijas abajo en «Descuento del cartel»; si lo dejás sin vincular, usa el de los métodos de pago.',
		},
		{
			// Pasa a negro los textos del cartel SUPER OFERTA que hoy salen en azul marino (ticket 221).
			// El precio del recuadro amarillo sigue en rojo. Desactivada por defecto, por plantilla.
			text: 'Texto en negro',
			key: 'texto_negro',
			type: 'checkbox',
			description: 'Imprime en negro los textos del cartel que salen en azul (título, nombre, precio de siempre, «pagando en efectivo o transferencia» y el texto personalizado). El precio del recuadro amarillo sigue en rojo.',
		},
		{
			// Vínculo explícito a un descuento general (tabla discounts): el cartel muestra el precio con ese
			// porcentaje, el mismo que se aplica al cobrar. Sin vincular = descuentos de los métodos de pago.
			// La API guarda NULL si no hay vínculo y responde 422 con el motivo si el descuento no sirve.
			// Siempre visible (sin v_if) para evitar la trampa de reactividad de payment_method.js.
			text: 'Descuento del cartel (efectivo o transferencia)',
			key: 'discount_id',
			type: 'select',
			store: 'discount',
			dynamic_options_function: 'descuentos_generales_para_cartel',
			value_function: 'descuento_del_cartel_inicial',
			description: 'Elegí cuál de tus descuentos generales es el de efectivo o transferencia: el cartel muestra el precio con ese descuento, el mismo que aplicás al cobrar. Sólo aparecen descuentos sin cliente y mayores que 0 % y menores que 100 %. Si lo dejás sin vincular, usa el descuento de tus métodos de pago.',
		},
	],
	abm_descripcion: {
		para_que_sirve: 'Define plantillas para generar el PDF de ofertas de artículos con imágenes, ideal para difundir promociones.',
		implicancias: 'Cada plantilla define título, texto personalizado y opciones como mostrar el precio anterior o la fecha de impresión. También podés activar el cartel con el precio pagando en efectivo o transferencia: usa el descuento general que elijas en «Descuento del cartel» (o, si no elegís ninguno, el de tus métodos de pago) y oculta el precio sin impuestos y el precio anterior. Al generar el PDF de ofertas, el diseño sale de la plantilla elegida.',
		como_se_utiliza: 'Creá la plantilla con su configuración y usala al exportar el PDF de ofertas desde el listado de artículos.',
		palabras_clave: ['ofertas', 'catalogo', 'promociones', 'pdf', 'plantilla'],
	},
	singular_model_name_spanish: 'PDF de ofertas (plantilla)',
	plural_model_name_spanish: 'PDFs de ofertas (plantillas)',
	create_model_name_spanish: 'Nueva plantilla de PDF de ofertas',
	text_delete: 'la',
}
