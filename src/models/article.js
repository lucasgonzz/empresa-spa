export default {
	properties: [
		{
			text: 'N°',
			key: 'id',
			type: 'number',
			not_show_on_form: true,
			filter_modal_position: 8,
			use_to_show_in_search_modal: true,
			filter_type: 'number',
			// table_position: 1,
		},
		{
			group_title: 'Datos generales',
			group_priority: 1,
		},
		{
			text: 'Imagenes',
			key: 'images',
			type: 'images',
			use_to_show_in_search_modal: true,
			/*
				Filtro de columna "Sin imágenes" / "Con imágenes" (mision imagenes-catalogo-completo,
				27/9/2026). Es OPT-IN a proposito: build_table_filters_from_props() de
				common-vue/mixins/generals.js sigue salteando toda prop de tipo images que no traiga
				esta marca, asi las otras tablas con columna de imagenes no cambian en nada. Viaja como
				{key: 'images', type: 'images', en_blanco | no_en_blanco} y la API lo resuelve con
				whereDoesntHave / whereHas sobre la relacion (ColumnFiltersHelper).
			*/
			filtrable_por_presencia: true,
			// table_position: 2,
		},
		{
			text: 'Codigo de barras',
			table_text: 'Cod Barras',
			key: 'bar_code',
			type: 'text',
			value: null,
			use_to_check_if_is_repeat: true,
			chequear_buscando_desde_api: true,
			use_to_show_in_search_modal: true,
			filter_modal_position: 1,
			use_bar_code_scanner: true,
			description: 'Codigo universal unico para cada articulo, no se puede repetir',
			// table_position: 3,
		},
		{
			text: 'SKU',
			key: 'sku',
			type: 'text',
			value: null,
			use_to_check_if_is_repeat: true,
			chequear_buscando_desde_api: true,
			use_to_show_in_search_modal: true,
			filter_modal_position: 1,
			use_bar_code_scanner: true,
			description: 'Codigo interno de tu negocio unico para cada articulo',
		},
		{
			text: 'Codigo de Proveedor',
			table_text: 'Cod Prov',
			key: 'provider_code',
			type: 'text',
			use_to_check_if_is_repeat: true,
			chequear_buscando_desde_api: true,
			use_to_show_in_search_modal: true,
			filter_modal_position: 2,
			description: 'Codigo de tu proveedor unico para cada articulo',
			// table_position: 4,
		},
		{
			text: 'nombre',
			key: 'name',
			type: 'textarea',
			// type_if: {
			// 	condition: 'bar_code',
			// 	operator: '=',
			// 	value: null,
			// 	then: 'search',
			// 	else: 'text',
			// },
			store: 'article',
			set_model_on_click_or_prop_with_query_if_null: true,
			auto_select: false,
			clear_query: false,
			is_title: true,
			use_to_show_in_search_modal: true,
			table_width: 'lg',
			filter_modal_position: 2,
			description: 'Nombre con el que vas a identificar y buscar a este articulo a lo largo del sistema',
			// table_position: 5,
		},
		{
			text: 'proveedor',
			key: 'provider_id',
			type: 'search',
			// Sin prop "store" el buscador resuelve el store por la key (provider_id -> provider).
			// La busqueda va siempre contra la API (global-search/provider), nunca contra el store:
			// hay cuentas con miles de proveedores y el resultado no puede depender de que la
			// descarga del store haya terminado (el catalogo dejo de bajarse entero al iniciar
			// sesion, grupo 332, 4/8/2026; la tabla resuelve el nombre por la relacion embebida). No sacar.
			search_from_api: true,
			use_to_show_in_search_modal: true,
			use_to_update: true,
			filter_modal_position: 4,
			keep_after_create: true,
			can: 'article.provider',
			// Prompt 309: al elegir un proveedor nuevo para un articulo que ya existe y ya
			// tenia otro proveedor, no se asigna directo: ModelForm.vue llama a esta funcion
			// (definida ahi mismo) que abre el modal de confirmacion con los dos flags
			// independientes del prompt 308 (eliminar descuentos del proveedor anterior /
			// crear los del proveedor nuevo) y recien ahi, si se confirma, pega contra el
			// endpoint dedicado "PUT article/change-provider".
			confirm_change_function: 'confirmProviderChange',
			data_tour: 'listado.campo_proveedor',
			description: 'Proveedor al que pertenece ahora este articulo. Ultimo proveedor del cual adquiriste este articulo. Al cambiarlo en un articulo existente se abre un modal para elegir si se eliminan los descuentos del proveedor anterior y/o se crean los del proveedor nuevo.',
			// table_position: 6,
		},
		{
			text: 'Aplicar margen de ganancia del proveedor',
			key: 'apply_provider_percentage_gain',
			type: 'checkbox',
			value: 0,
			// v_if: ['provider.percentage_gain', '!=', null],
			v_if_from_models_store: true,
			not_show: true,
			keep_after_create: true,
			if_has_not_extencions: [
				'articulo_margen_de_ganancia_segun_lista_de_precios',
				'lista_de_precios_por_categoria',
			],
			use_to_update: true,
			description: 'Si se activa, se va a aplicar el margen de ganancia del proveedor a este articulo ADEMAS del margen de ganancia propio del articulo',
		},
		{
			text: 'PLU',
			key: 'plu',
			type: 'text',
			not_show: true,
			/*
				Mision balanzas-configurables (3/10/2026): el campo aparece segun la configuracion
				del dueño ("Por PLU" en Configuracion -> Modulo de VENDER -> Tickets de balanza) y
				ya no por la extension `plu_balanza_bar_code`, que dejo de hacer nada. El comando
				balanzas:migrar-desde-extensiones de la API deja en 'plu' a todo dueño que tenia esa
				extension, asi que a nadie se le esconde el campo al desplegar. El gate lo resuelve
				cumple_config_del_dueno() (common-vue/mixins/generals.js) en el formulario, la tabla,
				los filtros y el modal de columnas.
			*/
			if_config_del_dueno: { key: 'tickets_de_balanza', value: 'plu' },
			description: 'Codigo del articulo en la balanza',
		},
		{
			text: 'Es un insumo',
			key: 'es_insumo',
			type: 'checkbox',
			if_has_extencion: 'productionV2',
			description: 'Si lo activa, se apartara este articulo del Listado',
			use_to_update: true,
		},


		{
			group_title: 'Precio',
			group_priority: 2,
		},
		{
			// Prompt 612: se renombro de "Costo" a "Costo base" (mismo campo/mismo valor guardado,
			// sin IVA) para aclarar, sobre todo al Monotributista, que este valor no es el que
			// figura en la factura de su proveedor. La aclaracion ahora es SIEMPRE VISIBLE (ya no
			// popover de "description") y cambia segun la condicion de IVA de la cuenta: ver el slot
			// "#cost" en src/views/Listado.vue -> CostInput.vue.
			text: 'Costo base',
			key: 'cost',
			type_to_update: 'number',
			type: 'text',
			is_price: true,
			use_to_update: true,
			// Hasta 6 decimales en BD (grupo 282); en UI solo se muestran del 3.º al 6.º si el usuario los usa.
			variable_decimals: { min: 2, max: 6 },
			filter_modal_position: 10,
			filter_type: 'number',
			can: 'article.cost',
			check_simbolo_moneda: true,
			prop_to_check_in_simbolo_moneda: {
				key: 'cost_in_dollars',
				equal_to: 1
			},
			// Mision masiva-costo-neto-o-bruto (3/10/2026): en la actualizacion masiva el costo puede
			// declararse como "Costo base (sin IVA)" o como "Costo bruto (con IVA)", igual que en la
			// importacion de Excel. Esta propiedad es SOLO la bandera declarativa: el componente comun
			// de la masiva (opciones-filtrados-seleccion/Update.vue) no sabe de costos, y asi ningun
			// otro modelo ni otra propiedad cambia de comportamiento. La condicion fiscal (el
			// Monotributista no ve el selector porque su costo es el que paga y no hay bruto/neto) NO se
			// declara aca: Update.vue la resuelve leyendo el OWNER de la cuenta, porque la computed
			// global `es_monotributista` lee `this.user` y para un empleado discrepa con el backend
			// (mismo criterio que modal-props/CostInput.vue).
			update_selector_neto_bruto: true,
			// table_position: 8,
		},
		
		{
			text: 'Iva',
			key: 'iva_id', 
			type: 'select',
			relation_prop_name: 'percentage',
			use_store_models: true,
			use_to_show_in_search_modal: true,
			not_show: true,
			keep_after_create: true,
			// value: 2,
			value_function: 'article_iva_id',
			use_to_update: true,
			description: 'Alicuota de IVA que tiene este articulo, coloque el VALOR REAL ya que este dato sera usado en caso de hacer una FACTURA por la venta de este articulo',
		},
		{
			// Prompt 612: solo se muestra (y se puede ver) para cuentas Responsable Inscripto. En
			// Monotributista se oculta por completo. El render se reemplaza por un componente propio
			// (slot "#aplicar_iva" en src/views/Listado.vue -> AplicarIvaInput.vue): en la cuenta
			// MIGRADA a precios por condicion fiscal queda activado y bloqueado (lo fuerza a 1); en la
			// cuenta con configuracion VIEJA es un check normal que se prende y se apaga (mision
			// iva-a-articulos-sin-iva-en-vender, 1/10/2026).
			text: 'Aplicar iva',
			key: 'aplicar_iva',
			type: 'checkbox',
			not_show: true,
			value: 1,
			use_to_update: true,
			v_if_function: 'es_responsable_inscripto_v_if_function',
		},
		{
			text: 'costo en dolares',
			key: 'cost_in_dollars',
			type: 'checkbox',
			use_to_update: true,
			prop_info: {
				text: 'Valor: ',
				model_prop: 'provider.dolar',
			},
			not_show: true,
			description: 'Active esta opcion si quiere indicar el costo en dolares, para que una vez calculado el "Precio Final", este se cotice a pesos en base a la cotizacion del Dolar del proveedor del articulo, o, en caso de no tener indicado ese dato, en base a la cotizacion que tenga indicada en la configuracion'
		},

		{
			text: 'Costo Real',
			key: 'costo_real',
			type_to_update: 'number',
			type: 'text',
			is_price: true,
			only_show: true,
			/**
			 * Ancla del tour guiado. Va como `data_tour_grupo` y no como `data_tour`: el campo es
			 * `only_show`, asi que no lo dibuja `FieldSearchInput` --el unico que lee `data_tour`--
			 * sino el bloque de solo lectura de `ModelForm`, que esta adentro del `<b-form-group>`
			 * que lleva `data_tour_grupo`. Es el corazon del clip 1.2: el costo real es el numero
			 * sobre el que se calcula el precio.
			 */
			data_tour_grupo: 'listado.campo_costo_real',
			// Hasta 6 decimales en BD (grupo 282); en UI solo se muestran del 3.º al 6.º si el usuario los usa.
			variable_decimals: { min: 2, max: 6 },
			can: 'article.cost',
			simbolo_moneda_function: 'article_simbolo_moneda',
			description: 'Este dato es calculado por el sistema, es igual a: "Costo" + "Descuentos" y "Recargos" + "IVA". Seria el costo real que tiene ese producto en su negocio luego de tener en cuenta los descuetos de su proveedor, costos por transporte, impuestos, etc',
			// if_has_extencion: 'article.costo_real',
			// No es una columna real: es un accessor del backend (getCostoRealAttribute en
			// app/Models/Article.php), asi que no se puede buscar por el en el buscador general.
			not_use_in_global_search: true,
		},

		{
			// text: 'costo_mano_de_obra',
			key: 'costo_mano_de_obra',
			type_to_update: 'number',
			type: 'text',
			is_price: true,
			// Hasta 6 decimales en BD (grupo 282); en UI solo se muestran del 3.º al 6.º si el usuario los usa.
			variable_decimals: { min: 2, max: 6 },
			if_has_extencion: 'production',
			not_show: true,
			description: 'Indica cuanto te cuesta que este articulo sea utilizado en el proceso productivo como insumo dentro de la fabricacion de otros articulos. Este valor es usado, junto con el costo del articulo, para calcular cuanto te cuesta fabricar los articulos en los que esta computado este articulo',
		},
		{
			text: 'U individuales',
			key: 'unidades_individuales',
			type: 'number',
			not_show: true,
			// if_has_extencion: 'articulos_unidades_individuales',
			descriptions: [
				'Indica por cuantas unidades individuales esta compuesto este articulo, solo si planeas vender las unidades individuales de este articulo en lugar de el articulo completo.',
				'Este valor sera utilizado para dividir el "Precio Final" del articulo para calcular el precio por cada unidad individual. Y para multiplicar el stock que agregues por cada unidad individual.',
				'Ejemplo: Este articulo es una "Caja de clavos" que contiene 100 unidades individuales, en ese caso colocas "100" en este campo, y eso va a impactar en que:.',
				'Si el precio final de la caja de clavos es $2.000, ahora va a ser de $20 por unidad individual (Precio final -> 2.000 / Unidades individuales -> 100)..',
				'Cuando agregues el valor "2" (cajas) como stock, en el stock del articulo vas a ver 200 unidades individuales (Stock a agregar -> 2 * Unidades individuales -> 100).',
				'Cuando registres ventas de este articulo, en la cantidad a vender tenes que colocar las unidades individuales, ej: 100 (en caso de que vendas 1 caja entera).',
			],
		},
		{
			text: 'margen de ganancia',
			key: 'percentage_gain',
			can: 'article.percentage_gain',
			type: 'number',
			type_to_update: 'number',
			use_to_update: true,
			not_show: true,
			filter_modal_position: 12,
			filter_type: 'number',
			keep_after_create: true,
			if_has_not_extencions: [
				'articulo_margen_de_ganancia_segun_lista_de_precios',
				'lista_de_precios_por_categoria',
			],
			description: 'Porcentaje de rentabilidad que quiere aplicar al "Costo Real" para obtener el "Precio Final"',
		},


		{
			text: 'margen de ganancia BLANCO',
			key: 'percentage_gain_blanco',
			type: 'number',
			if_has_extencion: 'articulos_precios_en_blanco',
			type_to_update: 'number',
			use_to_update: true,
			not_show: true,
			filter_modal_position: 12,
			filter_type: 'number',
		},

		{
			text: 'Precio manual',
			key: 'price',
			type: 'number',
			// type_to_update: 'number',
			// is_price: true,
			use_to_update: true,
			// filter_modal_position: 11,
			// filter_type: 'number',
			if_has_not_extencions: [
				'articulo_margen_de_ganancia_segun_lista_de_precios',
				'lista_de_precios_por_categoria',
			],
			descriptions: [
				'Utilice este campo si quere saltearse el proceso de calcular el "Precio Final" de forma automatica (costo + iva + margen de ganancia), y en su lugar quiere fijar manualmente el "Precio Final".',
				'Lo que coloque aqui se utilizara de forma LITERAL como "Precio final/Precio de venta".',
				'Si quiere usar este campo, debe tener vacio el campo de "Margen de ganancia".',
			]
			// table_position: 9,
		},

		{
			text: 'Precio final',
			key: 'final_price',
			type: 'number',
			check_simbolo_moneda: true,
			simbolo_moneda_function: 'article_simbolo_moneda',
			prop_to_check_in_simbolo_moneda: {
				key: 'cost_in_dollars',
				equal_to: 1
			},
			// only_show: true,
			is_price: true,
			use_to_show_in_search_modal: true,
			filter_modal_position: 9,
			// class: 'final-price',
			if_has_not_extencions: [
				'articulo_margen_de_ganancia_segun_lista_de_precios',
				'lista_de_precios_por_categoria',
			],
			descriptions: [
				'Propiedad calculada por le sistema de la siguiente forma:',
				'Costo Real',
				'+ Margen de ganancia del PROVEEDOR (en caso de que este indicado en el proveedor de este articulo y este activada la opcion de "Aplicar margen de ganancia del proveedor").',
				'+ Margen de ganancia de la CATEGORIA (en caso de que indicado en la categoria del articulo).',
				'+ Margen de ganancia del articulo.',
				'+ Recargos que tengan activada la opcion de "Aplicar al final luego del Margen de ganancia".',
			]
			// table_position: 10,
		},



		{
			text: 'Precio final BLANCO',
			key: 'final_price_blanco',
			type: 'number',
			if_has_extencion: 'articulos_precios_en_blanco',
			only_show: true,
			is_price: true,
			use_to_show_in_search_modal: true,
			filter_modal_position: 9,
		},
		{
			text: 'Precio final actualizado',
			key: 'final_price_updated_at',
			type: 'date',
			only_show: true,
			is_date: true,
			not_show: true,
			if_has_not_extencions: [
				'articulo_margen_de_ganancia_segun_lista_de_precios',
				'lista_de_precios_por_categoria',
			],
			descriptions: [
				'Ultima vez que hubo un cambio en el "Precio Final"',
				'Pudo haber sido ocasionado por un cambio en el costo, margen de ganancia del articulo o proveedor, cotizacion del dolar, etc.',
			],
		},
		{
			text: 'Precio final anterior',
			key: 'previus_final_price',
			type: 'number',
			only_show: true,
			is_price: true,
			use_to_show_in_search_modal: true,
			not_show: true,
			if_has_not_extencions: [
				'articulo_margen_de_ganancia_segun_lista_de_precios',
				'lista_de_precios_por_categoria',
			],
			description: 'Precio final anterior al actual, actualizado en la fecha de "Precio final actualizado"',
		},


		/* El editor tiene su propio slot. El array de compatibilidades sólo se envía si se edita. */
		{
			group_title: 'Autopartes',
			if_has_extencion: 'compatibilidad_vehiculos',
		},
		{
			text: 'Vehículos compatibles',
			key: 'vehicle_compatibility_editor',
			if_has_extencion: 'compatibilidad_vehiculos',
			full_cols: true,
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
		},
		/* Bloque de equivalencias (códigos de referencia y artículos equivalentes), en su propio slot. */
		{
			text: 'Equivalencias',
			key: 'article_equivalences_editor',
			if_has_extencion: 'compatibilidad_vehiculos',
			full_cols: true,
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
		},

		// Campos técnicos de autopartes (extensión `autopartes`; no confundir con el grupo «Autopartes»)
		{
			group_title: 'Campos técnicos de autopartes',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'espesor',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'modelo',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'pastilla',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'diametro',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'litros',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		// {
		// 	key: 'descripcion',
		// 	type: 'text',
		// 	if_has_extencion: 'autopartes',
		// 	not_show: true,
		// },
		{
			key: 'contenido',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'cm3',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'calipers',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},
		{
			key: 'juego',
			type: 'text',
			if_has_extencion: 'autopartes',
			not_show: true,
		},



		// Vinoteca
		{
			group_title: 'Vinoteca',
			if_has_extencion: 'vinoteca',
		},
		{
			text: 'Bodega',
			key: 'bodega_id',
			type: 'select',
			use_store_models: true,
			if_has_extencion: 'vinoteca',
		},
		{
			text: 'Cepa',
			key: 'cepa_id',
			type: 'select',
			use_store_models: true,
			if_has_extencion: 'vinoteca',
		},
		{
			text: 'Origen',
			key: 'origen',
			type: 'text',
			if_has_extencion: 'vinoteca',
		},
		{
			text: 'Presentacion',
			key: 'presentacion',
			type: 'number',
			if_has_extencion: 'vinoteca',
		},
		{
			text: 'Omitir en lista pdf',
			key: 'omitir_en_lista_pdf',
			type: 'checkbox',
			value: 0,
			not_show: true,
			if_has_extencion: 'vinoteca',
		},




		{
			group_title: 'Stock',
			group_priority: 3,
		},
		{
			text: 'stock',
			key: 'stock',
			type: 'number',
			filter_modal_position: 13,
			use_to_show_in_search_modal: true,
			use_to_update: true,
			// table_position: 7,
		},
		{
			text: 'stock minimo',
			key: 'stock_min',
			type: 'number',
			not_show: true,
			description: 'Cuando el stock del articulo sea menor o igual a este campo, el articulo aparecera en las alertas de "Stock minimo"',
		},
		{
			text: 'alertar stock mínimo',
			key: 'alertar_stock_minimo',
			type: 'checkbox',
			// La API distingue la preferencia explícita (bool) del 0/1 crudo que reenvían otros consumidores.
			guardar_booleano: true,
			value: true,
			not_show: true,
			use_to_update: true,
			description: 'Si lo apaga, este articulo no aparece en las alertas de "Stock minimo"',
		},
		{
			text: 'stock actualizado',
			key: 'stock_updated_at',
			type: 'date',
			only_show: true,
			is_date: true,
			descriptions: [
				'Ultima vez que hubo un cambio en el stock que NO haya sido ocasionado por una VENTA',
				'Por ejemplo ingreso o egreso de stock desde el modulo del Listado, importacion de Excel, compras a proveedores, etc',
			],
		},

		{
			text: 'Unidad medida',
			key: 'unidad_medida_id',
			type: 'select',
			not_show: true,
			use_to_update: true,
			use_store_models: true,
			value: 1,
			description: 'Por defecto es UNIDAD. Las unidades estan ordenadas por familia (Unidades, Peso, Volumen, Longitud y Otras). Podes crear las tuyas desde ABM > Articulos > Unidades de medida.',
		},
		{
			text: 'Medida (contenido)',
			key: 'medida',
			type: 'number',
			not_show: true,
			use_to_update: true,
			description:
				'Cantidad que contiene el articulo en la unidad elegida arriba. Ejemplo: unidad Litro y medida 2.5 para un envase de 2,5 litros.',
		},

		{
			group_title: 'Categoria',
		},
		{
			text: 'categoria',
			key: 'category_id',
			type: 'search',
			use_to_show_in_search_modal: true,
			use_store_models: true,
			use_to_update: true,
			not_show: true,
			// Opt-in: el filtro de columna del Listado (display/table/filter/Search.vue) ofrece el boton
			// «Ver todas» en el buscador, que lista todas las categorias por paginas. Sirve igual para
			// otro modelo con store (marca, proveedor) si otro cliente lo pide: alcanza con esta clave.
			ver_todas_en_filtro: true,
			filter_modal_position: 5,
			keep_after_create: true,
			data_tour: 'listado.campo_categoria',
		},
		{
			text: 'sub categoria',
			key: 'sub_category_id',
			type: 'search',
			depends_on: 'category_id',
			use_to_show_in_search_modal: true,
			use_store_models: true,
			use_to_update: true,
			not_show: true,
			filter_modal_position: 6,
			keep_after_create: true,
		},
		{
			text: 'Marca',
			key: 'brand_id',
			type: 'search',
			use_to_show_in_search_modal: true,
			use_store_models: true,
			not_show: true,
			use_to_update: true,
			not_show: true,
			filter_modal_position: 7,
			keep_after_create: true,
		},
		{
			text: 'Descripción',
			key: 'descripcion',
			type: 'textarea',
			use_to_update: true,
			not_show: true,
			// Con la API nueva el editor `general_description` lo reemplaza en el formulario; sigue declarada
			// (texto plano) para el buscador. Con la API anterior es el campo que guarda.
			v_if_function: 'mostrar_descripcion_legada',
			// El `text` es lo que hace que el buscador (Vender, Listado) ofrezca esta propiedad en el desplegable
			// de "Donde buscar" (own_props de buscador-general/Index.vue exige `text`). No es criterio por defecto:
			// cada usuario la tilda si la quiere.
			description: 'Utilice este campo como informacion complementaria del articulo, para de esa forma no tener un "Nombre tan extenso". Para buscar por este campo en VENDER o en el Listado, tilde "Descripción" en el filtro de propiedades del buscador'
		},
		// Editor con formato de la descripción de Categoría (API nueva). Lo dibuja Listado.vue con el slot
		// #general_description: precarga el texto legado y trae «Generar con IA».
		{
			text: 'Descripción con formato',
			key: 'general_description',
			type: 'texteditor',
			use_to_update: true,
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
			full_cols: true,
			v_if_function: 'mostrar_descripcion_por_canal',
			description: 'Es la descripción del artículo. La tienda online y Mercado Libre la usan cuando no tienen la suya. En VENDER y en el Listado se busca por su texto.',
		},



		{
			group_title: 'Tienda online',
			if_has_extencion: 'online',
		},
		{
			text: 'Disponible en la tienda',
			key: 'online',
			type: 'checkbox',
			value: 1,
			not_show: true,
			use_to_update: true,
			keep_after_create: true,
			if_has_extencion: 'online',
		},
		{
			text: 'Destacado',
			key: 'featured',
			type: 'checkbox',
			use_to_update: true,
			not_show: true,
			if_has_extencion: 'online',
		},
		{
			text: 'En oferta',
			key: 'in_offer',
			type: 'checkbox',
			use_to_update: true,
			not_show: true,
			if_has_extencion: 'online',
		},
		{
			text: 'Precio pausado (tienda)',
			key: 'precio_pausado',
			type: 'checkbox',
			use_to_update: true,
			not_show: true,
			if_has_extencion: 'online',
			description: 'En la tienda se muestra el texto configurado en Configuración online en lugar del importe.',
		},
		{
			text: 'Descripción para la tienda online',
			key: 'online_store_description',
			type: 'texteditor',
			use_to_update: true,
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
			full_cols: true,
			if_has_extencion: 'online',
			v_if_function: 'mostrar_descripcion_por_canal',
			description: 'Si la dejás vacía, la tienda muestra la descripción de Categoría.',
		},
		{
			text: 'Título SEO del producto',
			key: 'online_store_seo_title',
			type: 'text',
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
			full_cols: true,
			if_has_extencion: 'online',
			v_if_function: 'mostrar_seo_tienda_propia',
			request_changes_group: 'online_store_seo_changes',
			descripcion_visible: 'Hasta 70 caracteres. Si lo dejás vacío, se usa el nombre del artículo.',
		},
		{
			text: 'Descripción SEO del producto',
			key: 'online_store_seo_description',
			type: 'textarea',
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
			full_cols: true,
			if_has_extencion: 'online',
			v_if_function: 'mostrar_seo_tienda_propia',
			request_changes_group: 'online_store_seo_changes',
			descripcion_visible: 'Hasta 160 caracteres. Si la dejás vacía, se usa la descripción de la ficha.',
		},




		// Tienda Nube
		{
			group_title: 'Tienda Nube',
			if_has_extencion: 'usa_tienda_nube',
		},
		{
			text: 'Disponible en Tienda Nube',
			key: 'disponible_tienda_nube',
			type: 'checkbox',
			not_show: true,
			value: 1,
			if_has_extencion: 'usa_tienda_nube',
			description: 'Si se desactiva, no se mostrara en Tienda Nube',
			use_to_update: true,
		},

		{
			text: 'Titulo para SEO',
			key: 'seo_title',
			type: 'text',
			not_show: true,
			if_has_extencion: 'usa_tienda_nube',
			description: 'Mejorá la visibilidad de este producto en Google, marketplaces y redes sociales, max 70 caracteres',
		},
		{
			text: 'Descripcion para SEO',
			key: 'seo_description',
			type: 'text',
			not_show: true,
			if_has_extencion: 'usa_tienda_nube',
			description: 'Mejorá la visibilidad de este producto en Google, marketplaces y redes sociales, max 320 caracteres',
		},
		{
			text: 'Tags',
			key: 'tags',
			type: 'search',
			store: 'tag',
			not_show: true,
			if_has_extencion: 'usa_tienda_nube',
			description: 'Agregá palabras clave para ayudar a tus clientes a encontrar este producto en la tienda.',
			belongs_to_many: {
				model_name: 'tag',
				props_to_show: [
					{
						text: 'Nombre',
						key: 'name',
					},
				],
			},

		},


		{
			key: 'precio_promocional',
			type: 'number',
			not_show: true,
			is_price: true,
			if_has_extencion: 'usa_tienda_nube',
			description: 'Precio promocional para mostrar solo en Tienda Nube',
			use_to_update: true,
		},
		{
			key: 'video_url',
			type: 'text',
			not_show: true,
			if_has_extencion: 'usa_tienda_nube',
			description: 'Link al video del producto',
		},


		{
			group_title: 'Mercado Libre',
			if_has_extencion: 'usa_mercado_libre',
		},
		{
			text: 'Disponible en Mercado Libre',
			key: 'mercado_libre',
			type: 'checkbox',
			value: 1,
			not_show: true,
			if_has_extencion: 'usa_mercado_libre',
			keep_after_create: true,
		},
		/*
			Categoría de Mercado Libre y lo que esa categoría pide (misión mercado-libre-integracion,
			27/10/2026).

			No tiene input propio: Listado.vue la reemplaza con `<template #meli_category_id>` (el
			mismo mecanismo que `#name` y `#stock`) por el componente
			components/listado/components/mercado-libre-form/Index.vue, que trae el predictor de
			categorías, los atributos de la categoría y el estado de la publicación.

			El valor es el id LOCAL de la categoría (tabla meli_categories), el que devuelve
			`POST meli-category/resolve`. Junto con él viaja `meli_attributes`
			([{meli_attribute_id, value_id, value_name}]), que NO es una prop del modelo: el
			componente la agrega al artículo recién cuando el usuario toca algo, y así un guardado
			que no pasó por esta solapa no la manda y la API no pisa los atributos guardados (la API
			solo los toca si el pedido trae la clave).

			Va inmediatamente después de "Disponible en Mercado Libre": la categoría es lo primero
			que hay que resolver para publicar. Sigue adentro del grupo "Mercado Libre" porque el
			formulario asigna cada prop al último `group_title` visible que la precede, y el de
			arriba es ese. `full_cols` la deja en un renglón propio, así que los selects de abajo
			(tipo, modo, condición, descripción) arrancan un renglón nuevo.
			`not_show_on_table` y `no_usar_en_filtros` porque el id local no le dice nada a nadie en
			una columna ni en un filtro.
		*/
		{
			text: 'Categoría de Mercado Libre',
			key: 'meli_category_id',
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
			full_cols: true,
			if_has_extencion: 'usa_mercado_libre',
			description: 'La categoría define en qué parte de Mercado Libre aparece el artículo y qué datos te pide (marca, modelo, código de barras, etc.). El sistema te sugiere la categoría según el nombre del artículo.',
		},
		{
			text: 'Tipo publicacion',
			key: 'meli_listing_type_id',
			type: 'select',
			use_store_models: true,
			not_show: true,
			if_has_extencion: 'usa_mercado_libre',
		},
		{
			text: 'Modo de compra',
			key: 'meli_buying_mode_id',
			type: 'select',
			use_store_models: true,
			not_show: true,
			if_has_extencion: 'usa_mercado_libre',
		},
		{
			text: 'Condicion',
			key: 'meli_item_condition_id',
			type: 'select',
			use_store_models: true,
			not_show: true,
			if_has_extencion: 'usa_mercado_libre',
		},
		{
			text: 'Descripcion',
			key: 'meli_descripcion',
			type: 'textarea',
			not_show: true,
			if_has_extencion: 'usa_mercado_libre',
			// Texto plano de compatibilidad: con la API nueva lo reemplaza `meli_description_html`.
			v_if_function: 'mostrar_descripcion_legada',
		},
		{
			text: 'Descripción para Mercado Libre',
			key: 'meli_description_html',
			type: 'texteditor',
			use_to_update: true,
			not_show: true,
			not_show_on_table: true,
			no_usar_en_filtros: true,
			full_cols: true,
			if_has_extencion: 'usa_mercado_libre',
			v_if_function: 'mostrar_descripcion_por_canal',
			description: 'Mercado Libre recibe el texto sin formato. Si la dejás vacía, se usa la descripción de Categoría.',
		},

		// Propiedades de distribuidora
		{
			text: 'U x Bulto',
			key: 'unidades_por_bulto',
			// Es una columna entera en la base: con 'text' un "12 u" llegaba a MySQL y daba 500 al guardar.
			type: 'number',
			not_show: true,
			if_has_extencion: 'articulos_con_propiedades_de_distribuidora',
		},
		{
			key: 'contenido',
			type: 'text',
			not_show: true,
			if_has_extencion: 'articulos_con_propiedades_de_distribuidora',
		},
		{
			text: 'Tipo de envase',
			key: 'tipo_envase_id',
			type: 'select',
			use_store_models: true,
			not_show: true,
			if_has_extencion: 'articulos_con_propiedades_de_distribuidora',
		},




		// {
		// 	text: 'Condicion',
		// 	key: 'condition_id',
		// 	type: 'select',
		// 	not_show: true,
		// },
		{
			text: 'Por defecto en VENDER',
			key: 'default_in_vender',
			type: 'number',
			not_show: true,
			if_has_extencion: 'articles_default_in_vender',
			descriptions: [
				'Si se indica, se cargara siempre de forma automatica en el modulo de VENDER, y se inluira en las ventas siempre que se indique al menos una unidad vendida, de lo contrario no se guardara en las ventas',
				'Coloque la posicion en la que quiere que aparezca en el modulo de VENDER',
			]
		},
		{
			text: 'Siempre personalizar precio en VENDER',
			key: 'personalizar_price_en_vender',
			type: 'checkbox',
			not_show: true,
			if_has_extencion: 'articles_default_in_vender',
		},

		// {
		// 	text: 'Stock por direccion',
		// 	key: 'addresses',
		// 	only_show: true,
		// 	type: 'search',
		// 	store: 'address',
		// 	belongs_to_many: {
		// 		model_name: 'address',
		// 		props_to_show: [
		// 			{
		// 				text: 'Deposito',
		// 				key: 'street',
		// 			},
		// 		],
		// 		pivot_props_to_show: [
		// 			{
		// 				text: 'Cantidad',
		// 				key: 'amount',
		// 			},
		// 		],
		// 	},
		// 	not_show: true,
		// },
		// {
		// 	text: 'Movimientos de Stock',
		// 	type: 'button',
		// 	button: {
		// 		button_text: 'Mover stock entre depositos',
		// 		variant: 'primary',
		// 	},
		// 	modal: 'address-movement',
		// 	// v_if_prop_length: 'addresses',
		// 	v_if_function: 'show_btn_mover_stock',
		// 	not_show: true,
		// },
		// {
		// 	text: 'Comenzar a utilizar depositos',
		// 	type: 'button',
		// 	button: {
		// 		button_text: 'Repartir stock global entre depositos',
		// 		variant: 'primary',
		// 	},
		// 	modal: 'create-article-addresses',
		// 	v_if_function: 'show_btn_repartir_stock',
		// 	not_show: true,
		// },
		// {
		// 	text: 'Depositos',
		// 	key: 'deposits',
		// 	type: 'search',
		// 	store: 'deposit',
		// 	belongs_to_many: {
		// 		properties_to_set: [
		// 			{
		// 				text: 'Cantidad',
		// 				key: 'value',
		// 				type: 'number',
		// 			},
		// 		],
		// 	},
		// 	not_show: true,
		// },

		{
			text: 'Descripciones',
			key: 'descriptions',
			// Con la API nueva la tabla sale del formulario (CA5): el texto vive en el editor de Categoría.
			// Con la API anterior sigue como respaldo.
			v_if_function: 'mostrar_descripcion_legada',
			has_many: {
				text: 'Descripcion',
				model_name: 'description',
				// Hook aditivo del HasMany generico: renderiza el boton "Generar con IA" con preview editable
				// al lado de "Agregar Descripcion". Solo este prop declara la clave; ningun otro has_many la usa.
				extra_action_component: 'listado/components/ArticleDescriptionsAiBtn',
				// "Generar con IA" exige la extension "Agentes de IA" (el backend devuelve 403 sin ella).
				// Desde el 18/12/2026 el boton se muestra siempre y, sin la extension, avisa que hay
				// que habilitar los agentes (ArticleDescriptionsAiBtn + mixin aviso_agentes_ia).
			},
			mid_full_cols: true,
			not_show: true,
			descriptions: [
				'Agregue multiples descripciones a un producto, pudiendo editar los estilos del texto',
				'Organize las descripciones con Titulos y parrafos',
				'Estas descripciones son utilizadas en el e-commerce',
				'Con "Generar con IA" el sistema busca informacion real del producto por su codigo de barras y redacta la ficha. Siempre te la muestra para que la revises antes de guardarla.',
			],
		},

		/*
			Envíos (misión zipnova-envios, 14/9/2026).

			Estos seis campos vivían adentro del grupo "Tienda Nube", gateados solo por
			`usa_tienda_nube`. Ahora los usa también la tienda propia: `peso` (kg) y
			`alto/ancho/profundidad` (cm) son lo que tienda-api le manda a Zipnova para cotizar el
			envío, y `requires_shipping` / `free_shipping` deciden si el artículo viaja y si el
			comercio absorbe el costo. Por eso el grupo es propio y se muestra con CUALQUIERA de
			las dos extensiones (`if_has_alguna_extencion` es un OR). Las unidades son las que ya
			sincroniza TiendaNubeProductService (kg y cm), no se cambian.

			Va DESPUÉS de `descriptions` y no pegado al grupo "Tienda Nube" a propósito: el
			formulario asigna cada prop al último `group_title` visible que la precede, y
			`descriptions` (sin gate de extensión) está declarada después del grupo Mercado Libre.
			Con el grupo de envíos entre medio, en un comercio sin Mercado Libre "Descripciones"
			pasaba a colgar de "Envíos" en vez de "Tienda online" / "Tienda Nube" como hasta ahora.
		*/
		{
			group_title: 'Envíos (peso y medidas)',
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
		},
		{
			text: 'Requiere envío',
			key: 'requires_shipping',
			type: 'checkbox',
			not_show: true,
			value: 1,
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
			description: 'Activalo si el producto es físico, desactivalo si el producto es digital o no se envía. Si está desactivado, la tienda no lo cuenta al cotizar el envío.',
			use_to_update: true,
		},
		{
			text: 'Envío gratis',
			key: 'free_shipping',
			type: 'checkbox',
			not_show: true,
			value: 0,
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
			description: 'Si todos los artículos del pedido tienen envío gratis, el comprador no paga el envío y lo absorbe el comercio.',
			use_to_update: true,
		},
		{
			text: 'Peso (kg)',
			key: 'peso',
			type: 'number',
			not_show: true,
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
			description: 'En kilogramos. Ej: 0.350 para 350 gramos. Lo usa la tienda para cotizar el envío',
			use_to_update: true,
		},
		{
			text: 'Alto (cm)',
			key: 'alto',
			type: 'number',
			not_show: true,
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
			description: 'En centímetros. Lo usa la tienda para cotizar el envío',
			use_to_update: true,
		},
		{
			text: 'Ancho (cm)',
			key: 'ancho',
			type: 'number',
			not_show: true,
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
			description: 'En centímetros. Lo usa la tienda para cotizar el envío',
			use_to_update: true,
		},
		// El rótulo dice 'Largo' (no 'profundidad'): es el largo que pide Zipnova; la key 'profundidad' no se renombra.
		{
			text: 'Largo (cm)',
			key: 'profundidad',
			type: 'number',
			not_show: true,
			if_has_alguna_extencion: ['usa_tienda_nube', 'online'],
			description: 'En centímetros. Lo usa la tienda para cotizar el envío',
			use_to_update: true,
		},



		{
			group_title: 'Descuentos y Recargos'
		},
		{
			text: 'Ofertas por cantidad para VENDER',
			key: 'article_price_ranges',
			has_many: {
				text: 'Oferta por cantidad',
				model_name: 'article_price_range',
			},
			// mid_full_cols: true,
			not_show: true,
			description: 'Cree ofertas para el articulo segun la cantidad que se este vendiendo: un precio fijo por unidad, o un porcentaje de descuento sobre el precio de la linea',
		},

		{
			text: 'Descuentos',
			key: 'article_discounts',
			has_many: {
				text: 'Descuento',
				model_name: 'article_discount',
			},
			not_show: true,
			description: 'Cree descuetos por porcentajes o por montos que seran computados al "Costo" para calcular el "Costo Real"',
		},

		{
			text: 'Descuentos en BLANCO',
			key: 'article_discounts_blanco',
			if_has_extencion: 'articulos_precios_en_blanco',
			has_many: {
				text: 'Descuento',
				model_name: 'article_discount_blanco',
			},
			not_show: true,
		},


		{
			text: 'Recargos',
			key: 'article_surchages',
			has_many: {
				text: 'Recargo',
				model_name: 'article_surchage',
			},
			not_show: true,
			descriptions: [
				'Cree recargos por porcentajes o por montos que seran computados al "Costo" para calcular el "Costo Real"',
				'Tambien puede indicar que los recargos se apliquen al "Precio Final"',
			],
		},

		{
			text: 'Recargos en BLANCO',
			key: 'article_surchages_blanco',
			if_has_extencion: 'articulos_precios_en_blanco',
			has_many: {
				text: 'Recargo',
				model_name: 'article_surchage_blanco',
			},
			not_show: true,
		},
		{
			// text: 'Descripciones',
			key: 'article_properties',
			// has_many: {
			// 	text: 'Descripcion',
			// 	model_name: 'description',
			// },
			not_show: true,
			not_show_on_form: true,
			no_mostrar_nunca: true,
		},


		/* 
			Esto lo uso para que cuando creo un nuevo articulo, 
			se setee esta propiedad y la tenga disponible en el modal de articulo,
			para que indiquen el marguen de ganancia para cada lista de precios.
			Cuando el dueño tiene activo user.listas_de_precio (antes extensión articulo_margen_de_ganancia_segun_lista_de_precios).
			Como pack, electro_lacarra
		*/
		{
			funcion_personalizada: 'set_article_price_types',
			text: '',
			store: 'price_type',
			type: 'search',
			key: 'price_types',
			belongs_to_many: {
				related_with_all: true,
				model_name: 'price_type',
				properties_to_set: [
					{
						text: 'percentage',
						key: 'percentage',
						value: '',
						type: 'number'
					},
					// {
					// 	text: 'percentage',
					// 	key: 'incluir_en_excel_para_clientes',
					// 	value: 0,
					// 	type: 'checkbox'
					// },
				],
			},
			not_show: true,
			not_show_on_form: true,
			no_mostrar_nunca: true,
		},
	],
	singular_model_name_spanish: 'Articulo',
	plural_model_name_spanish: 'Articulos',
	create_model_name_spanish: 'Nuevo',
	text_delete: 'el',
	full_reactivity: true,
	show_all_models_on_display: false,
	// Ambitos de tabla del articulo: columnas propias de una pantalla, guardadas aparte de las del
	// listado principal (preferencia `table_<ambito>`). `equivalencias` es la tabla de articulos
	// equivalentes de la ficha del articulo (autopartes). Las keys van en el orden en que arrancan
	// visibles; el resto de las propiedades queda disponible en el boton de columnas, destildado.
	table_scopes: {
		equivalencias: {
			default_visible_keys: ['name', 'provider_code', 'brand_id', 'final_price', 'stock'],
		},
	},
}
