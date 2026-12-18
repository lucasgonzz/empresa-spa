export default {
	properties: [
		{ group_title: 'General' },
		{
			text: 'Nombre',
			key: 'name',
			type: 'text',
			value: '',
			is_title: true,
		},
		{
			text: 'Posición de las listas',
			key: 'position',
			type: 'number',
			orden_listas_de_precios: true,
			full_cols: true,
			value: '',
			show: true,
		},
		{
			text: 'Margen por defecto',
			key: 'percentage',
			type: 'number',
			value: '',
			descriptions: [
				'Este margen de ganancia se le aplicara a todos los articulos que al momento de ser creados, no se le complete el margen de ganancia para esta lista de precios, ni tampoco se le complete el precio final de forma manual',
				'Si al momento de crear el articulo completa usted el campo, se usara ese valor y no se usara este valor',
				'Cambiar este margen no modifica los articulos que ya estan cargados. Para aplicarselo, use el boton "Sincronizar articulos" de abajo: le permite elegir si se aplica solo a los que tienen el margen actual o a todos los articulos de la lista',
			]
		},
		{
			text: 'Usar margen del proveedor por defecto en artículos nuevos',
			key: 'default_use_provider_margin',
			type: 'checkbox',
			value: 0,
			v_if_function: 'mostrar_default_margen_proveedor_por_lista',
			descriptions: [
				'Al crear un artículo y elegir un proveedor con margen, queda tildada automáticamente la opción de usar el margen del proveedor para esta lista. Podés destildarla en la ficha antes de guardar.',
				'Esta configuración no modifica los artículos ya creados.',
			],
		},
		{
			text: 'Setear el precio final',
			key: 'setear_precio_final',
			type: 'checkbox',
			value: 0,
			not_show: true,
			descriptions: [
				'Si lo activa, en el modulo del LISTADO aparece siempre activada la opcion "Setear precio final" para esta lista de precio en cada articulo que vaya a crear',
			]
		},
		// {
		// 	text: 'Aplicar margen por defecto en articulos ya creados',
		// 	key: 'apply_percentage_on_existing_articles',
		// 	type: 'checkbox',
		// 	value: 1,
		// 	not_show: true,
		// 	// Solo editable al crear: al editar, isDisabled usa model.id (ModelForm.vue).
		// 	disabled_to_edit: true,
		// 	descriptions: [
		// 		'Si activa esta opcion, se agregara el "Margen por defecto" indicado a todos los articulos creados hasta el momento',
		// 		'Si no lo activa, no se agregara ningun margen a los articulos ya creados, para que usted lo complete de forma manual a cada articulo',
		// 		'Esta opcion solo se define al crear la lista; luego no se puede modificar.',
		// 	]
		// },
		/*
			Mision sincronizar-margen-lista-precios (1/10/2026): se saco la propiedad
			`update_existing_articles_percentage_mode` ("Al actualizar el margen por defecto,
			actualizar los articulos que..."). Cambiar el margen ya no toca ningun articulo por su
			cuenta: se sincroniza a proposito con el boton "Sincronizar articulos" que va debajo del
			margen (src/components/abm/sincronizar-margen-de-lista/, montado desde
			src/common-vue/views/Abm.vue). La columna sigue en la base por compatibilidad con el SPA
			viejo cacheado; la API ya no la persiste.
		*/
		{ group_title: 'Configuración extra' },
		{
			text: 'Ocultar al público',
			key: 'ocultar_al_publico',
			type: 'checkbox',
			value: 0,
			show: true,
		},
		{
			text: 'Por defecto, incluir los artículos de esta lista en el Excel para clientes',
			key: 'incluir_en_lista_de_precios_de_excel',
			type: 'checkbox',
			value: 1,
			not_show: true,
		},
		{
			text: 'Se usa para Tienda Nube',
			key: 'se_usa_en_tienda_nube',
			if_has_extencion: 'usa_tienda_nube',
			type: 'checkbox',
			value: 0,
			not_show: true,
		},
		{
			text: 'Se usa para Mercado Libre',
			key: 'se_usa_en_ml',
			if_has_extencion: 'usa_mercado_libre',
			type: 'checkbox',
			value: 0,
			not_show: true,
		},
		/*
			Mision catalogo-por-lista-tienda (5/10/2026): interruptor de la LISTA que restringe lo que
			ven en la tienda online los compradores cuya lista efectiva es esta. Con `1`, la tienda les
			muestra SOLO los articulos que tienen tildado "Visible en la tienda para esta lista" (columna
			`article_price_type.visible_en_tienda`); NULL y 0 son "sin restriccion", que es lo de hoy.

			- `if_has_extencion: 'online'`: sin tienda no hay nada que restringir, y una cuenta sin la
			  extension no ve ningun campo nuevo.
			- `value: 0`: una lista nueva nace SIN restriccion. Prenderlo es una decision explicita,
			  porque le saca el catalogo entero a esos clientes hasta que se habiliten articulos.
			- Debajo del campo, src/common-vue/views/Abm.vue monta (por el slot aditivo `prop_extras`)
			  el contador "X habilitados de Y" (src/components/abm/habilitados-en-tienda-de-lista/).
			- La API (PriceTypeController@update) solo escribe la columna si la clave viene en el
			  request: un SPA viejo cacheado que no la manda no la pisa.
		*/
		{
			text: 'En la tienda, mostrar solo los artículos habilitados para esta lista',
			key: 'catalogo_restringido_en_tienda',
			if_has_extencion: 'online',
			type: 'checkbox',
			value: 0,
			not_show: true,
			descriptions: [
				// 🔴 Cuatro párrafos y cortos A PROPÓSITO (verificación en vivo del 6/10/2026): el cuerpo del
				// globo de ayuda de ModelForm tiene un tope de 55vh y con seis párrafos (547 px) en un
				// notebook de 1366×768 quedaban 125 px fuera de vista, justo la advertencia de que la tienda
				// tiene que estar actualizada. Si se agrega texto acá, medirlo a 1366×768 (el tope es ~420 px).
				'Los clientes con esta lista ven en la tienda online SOLO los artículos que habilites para ella; los demás dejan de verse hasta que los habilites (los artículos nuevos nacen sin habilitar).',
				'Se habilitan con el check "Visible en la tienda para esta lista" de la ficha del artículo, con la actualización masiva o con el Excel de importación.',
				'Requiere que la tienda de tu negocio esté actualizada a la versión que incluye esta función; hasta entonces sigue mostrando todo.',
				'Si es la lista que ve el público (la de número de posición mayor que no esté oculta al público), también se aplica a los visitantes.',
			]
		},
		{ group_title: 'Recargos' },
		{
			text: 'Recargos',
			key: 'price_type_surchages',
			full_cols: true,
			descripcion_visible: 'Usá recargos para registrar comisiones u otros importes que se descuentan de lo que te deja esta lista. Por ejemplo, si el cliente paga $1.000 y tenés una comisión del 10%, te quedan $900 antes de descontar el costo y los impuestos. Podés indicar un importe fijo o un porcentaje. Cada porcentaje se aplica sobre lo que queda después de los recargos anteriores.',
			not_show: true,
			has_many: {
				text: 'Recargos',
				model_name: 'price_type_surchage',
			},
		},

		{ group_title: 'Categorías' },
		{
			text: 'Categorías',
			store: 'category',
			search_on_models_by: 'name',
			type: 'search',
			key: 'categories',
			not_show: true,
			belongs_to_many: {
				model_name: 'category',
				props_to_show: [
					{
						text: 'Nombre',
						key: 'name',
						type: 'text',
						show: true,
					},
				],
				properties_to_set: [
					{
						text: 'Margen de ganancia',
						key: 'percentage',
						value: '',
						type: 'number'
					},
				],
			}
		},
		{
			text: 'Subcategorías',
			key: 'sub_categories',
			type: 'search',
			store: 'sub_category',
			not_show: true,
			belongs_to_many: {
				model_name: 'sub_category',
				properties_to_set: [
					{
						label: 'Porcentaje',
						key: 'percentage',
						type: 'number',
					}
				],
			}
		},
	],
	abm_descripcion: {
		para_que_sirve: 'Define las listas de precios del negocio (minorista, mayorista, distribuidores, etc.) y cómo se calcula cada una.',
		implicancias: 'Cada lista aplica un margen por defecto sobre el costo de los artículos que no tengan margen o precio final propio. Cambiar el margen por defecto no modifica los artículos ya creados: para aplicárselo se usa el botón "Sincronizar artículos" que está debajo del margen, que pregunta si va solo a los que tienen el margen actual o a todos (los que tienen el precio fijado a mano quedan afuera, salvo que se los incluya a propósito). Las listas se asignan a los clientes, definen qué precio ven en Vender y en la tienda, y pueden ocultarse al público o usarse en Tienda Nube y Mercado Libre. Con la tienda online, una lista también puede restringir su catálogo: al activar "En la tienda, mostrar solo los artículos habilitados para esta lista", sus clientes ven en la tienda solo los artículos habilitados para ella (los demás dejan de verse hasta que se habiliten).',
		como_se_utiliza: 'Creá la lista con nombre, posición y margen por defecto. Opcionalmente definí recargos propios de la lista y márgenes específicos por categoría o subcategoría. Después asignásela a los clientes que corresponda.',
		palabras_clave: ['listas de precios', 'margen', 'ganancia', 'mayorista', 'minorista', 'porcentaje', 'catálogo', 'tienda', 'artículos habilitados'],
	},
	singular_model_name_spanish: 'Lista de precios',
	plural_model_name_spanish: 'Listas de precios',
	create_model_name_spanish: 'Nueva lista de precios',
	text_delete: 'el',
}
