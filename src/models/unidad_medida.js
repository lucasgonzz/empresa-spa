export default {
	properties: [
		{
			text: 'Nombre',
			key: 'name',
			type: 'text',
			value: '',
			is_title: true,
			required: true,
			// Aviso permanente debajo del nombre cuando la unidad es de las que vienen con el sistema.
			nota_function: 'unidad_medida_nota_sistema',
		},
		{
			text: 'Familia',
			key: 'family',
			type: 'select',
			// Opciones fijas: las conversiones dependen de estas familias (ver src/utils/unidades_de_medida.js).
			options: [
				{ value: 'unit', text: 'Unidades' },
				{ value: 'mass', text: 'Peso' },
				{ value: 'volume', text: 'Volumen' },
				{ value: 'length', text: 'Longitud' },
				{ value: 'other', text: 'Otras' },
			],
			value: 'unit',
			required: true,
			no_usar_en_filtros: true,
		},
		{
			text: 'Equivalencia',
			key: 'equivalence',
			type: 'number',
			value: '',
			required: true,
			// Sólo se carga en las propias que tienen conversión (no en "Otras" ni en las del sistema).
			v_if_function: 'unidad_medida_muestra_equivalencia',
			// Cuenta en vivo: "1 Bolsa 25 kg = 25 kilos".
			nota_function: 'unidad_medida_nota_equivalencia',
			not_show: true,
			no_usar_en_filtros: true,
			not_use_in_global_search: true,
		},
		{
			// Columna de la tabla con la equivalencia ya redactada por la API.
			text: 'Equivalencia',
			key: 'equivalence_text',
			type: 'text',
			value: '',
			// Ancho suficiente para "1 Docena = 12 Unidades": con el de por defecto se cortaba.
			table_width: 320,
			only_show: true,
			not_show_on_form: true,
			no_usar_en_filtros: true,
			not_use_in_global_search: true,
		},
	],
	/*
		Las unidades que vienen con el sistema (`user_id` en NULL) las usan la balanza, las fórmulas y,
		en las bases compartidas, muchos comercios a la vez: su formulario queda de sólo lectura y el
		ABM esconde Guardar y Eliminar (src/common-vue/views/Abm.vue). La API igual responde 403.
	*/
	form_disabled_to_edit_function: 'unidad_medida_es_del_sistema',
	/* Con esta clave, los selects de unidad de medida salen agrupados por familia (getOptions). */
	select_grouping_function: 'agrupar_unidades_de_medida_por_familia',
	/*
		El formulario tiene que redibujarse al cambiar la familia (muestra u oculta la equivalencia) y al
		tipear la equivalencia (la nota hace la cuenta). Sin esto recibe una copia que Vue no observa.
	*/
	full_reactivity: true,
	abm_descripcion: {
		para_que_sirve: 'Define en qué unidades se miden tus artículos (kilo, litro, metro, unidad...), ordenadas por familia. Las comunes vienen con el sistema y podés sumar las tuyas, por ejemplo una bolsa de 25 kilos.',
		implicancias: 'La familia y la equivalencia se usan para convertir cantidades en las fórmulas de producción y para el precio por kilo o por litro. Las unidades que vienen con el sistema no se pueden cambiar ni eliminar, y una que está usando algún artículo no se puede eliminar.',
		como_se_utiliza: 'Creá la unidad, elegí su familia y cargá a cuántos kilos, litros, metros o unidades equivale. Después asignala desde la ficha del artículo.',
		palabras_clave: ['kilo', 'gramo', 'tonelada', 'litro', 'metro', 'familia', 'docena', 'equivalencia', 'peso'],
	},
	singular_model_name_spanish: 'Unidad de medida',
	plural_model_name_spanish: 'Unidades de medida',
	create_model_name_spanish: 'Nueva Unidad de medida',
	text_delete: 'la',
}
