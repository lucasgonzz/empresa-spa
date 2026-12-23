export default {
	properties: [
		{
			group_title: 'Datos del dueño',
		},
		{
			text: 'Nombre',
			key: 'name',
			type: 'text',
			value: '',
			is_title: true,
		},
		{
			text: 'N° documento',
			key: 'doc_number',
			type: 'text',
			value: '',
			show: true,
		},


		{
			group_title: 'Informacion publica del negocio',
		},
		{
			text: 'Imagen',
			key: 'image_url',
			type: 'image',
		},
		// {
		// 	text: 'Descargar articulos desde el arranque del sistema',
		// 	key: 'download_articles',
		// 	type: 'checkbox',
		// 	value: 0,
		// 	show: true,
		// },
		{ 
			text: 'Nombre de la empresa',
			key: 'company_name',
			type: 'text',
			value: '',
			show: true,
		},
		{
			text: 'Telefono',
			key: 'phone',
			type: 'text',
			value: '',
			show: true,
		},
		{
			text: 'Correo electronico',
			key: 'email',
			type: 'text',
			value: '',
			show: true,
		},


		{
			group_title: 'Buscador general',
		},
		{
			// Preferencia compartida por el comercio. La configura el dueño desde General.
			text: 'Buscar automáticamente',
			key: 'global_search_auto_enabled',
			type: 'checkbox',
			value: 0,
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'El buscador general muestra los resultados dos segundos después de que dejás de escribir.',
			],
		},

		{
			group_title: 'Configuracion de precios',
		},
		{
			// Misión venta-en-dolares: «Vendo en dólares» (users.vende_en_dolares). Gobierna la cuenta
			// corriente en dólares, la moneda en Ventas y Vender y el precio en dólares por lista.
			text: 'Vendo en dólares',
			key: 'vende_en_dolares',
			type: 'checkbox',
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Prendido: cuenta corriente en dólares, moneda en Ventas y Vender, y precio en dólares por lista. Apagado: todo en pesos; lo que ya cargaste en dólares no se borra.',
			],
		},
		{
			text: 'Valor dolar',
			key: 'dollar',
			type: 'text',
		}, 
		{
			text: 'Cotizar precios en dolares',
			key: 'cotizar_precios_en_dolares',
			type: 'checkbox',
			descriptions:
			[
			 	'Se se activa, los costos en dolares se cotizaran a peso para obtener el precio final en pesos',
			],
		}, 
		{
			text: 'Aplicar el iva al costo',
			key: 'aplicar_iva_al_costo',
			type: 'checkbox',
			descriptions:
			[
			 	'Si se desactiva, el iva del articulo se sumara luego del margen de ganancia',
			],
			// Grupo 231, prompt 06: con la dinamica nueva de costeo por condicion fiscal activa
			// (usar_condicion_fiscal_en_costeo) esta tilde ya no tiene ningun efecto (ver grupo 231,
			// prompt 02), asi que se oculta del formulario para que el cliente no la toque creyendo
			// que hace algo.
			v_if_function: 'ocultar_aplicar_iva_al_costo_si_usa_condicion_fiscal_v_if_function',
		},
		// Grupo 231, prompt 06: condicion de IVA de la cuenta. Determina como se calculan los
		// costos cuando la dinamica nueva (ver siguiente propiedad) esta activa.
		{
			text: 'Condicion de IVA',
			key: 'condicion_iva_precios',
			type: 'select',
			options: [
				{text: 'Responsable Inscripto', value: 'RRII'},
				{text: 'Monotributista', value: 'MT'},
			],
			descriptions: [
				'Determina como se calculan los costos. Un Monotributista no recupera el IVA de sus compras, asi que el IVA forma parte del costo. Un Responsable Inscripto lo recupera, asi que el IVA se suma al momento de vender.',
			],
			// Simetrico de la tilde historica de arriba: con el checkbox de abajo apagado, este
			// select no gobierna nada (iva_va_al_costo() resuelve por aplicar_iva_al_costo y la
			// condicion fiscal se ignora), asi que se oculta en vez de dejarlo a la vista invitando
			// a tocarlo. Mismo mecanismo de v_if_function, no uno nuevo.
			v_if_function: 'mostrar_condicion_iva_si_usa_condicion_fiscal_v_if_function',
		},
		// Grupo 231, prompt 06: activa la dinamica de costeo por condicion fiscal (grupo 231,
		// prompt 02) en reemplazo de la tilde historica "aplicar_iva_al_costo".
		{
			text: 'Calcular costos segun la condicion de IVA',
			key: 'usar_condicion_fiscal_en_costeo',
			type: 'checkbox',
			descriptions: [
				'Si se activa, el sistema calcula los costos y los precios segun la condicion de IVA indicada arriba, en lugar de la configuracion historica de esta cuenta.',
				'Al cambiar esta opcion se recalculan los precios de todos los articulos. El costo real de los articulos va a cambiar y los precios finales pueden moverse. No la actives sin haber hablado antes con el equipo de ComercioCity.',
			],
		},
		/*
		 * Preferencia del comercio sobre que pasa con los descuentos del proveedor al asignarle un
		 * proveedor a un articulo. Apagada (default) es lo de develop: los descuentos del proveedor
		 * entran recien al armar la compra. Prendida, es la dinamica anterior al merge de refractor
		 * (ArticleProviderDiscountHelper::aplicar_al_asignar_proveedor en la API).
		 */
		{
			text: 'Aplicar los descuentos del proveedor al asignarlo a un articulo',
			key: 'aplicar_descuentos_proveedor_al_asignar',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño, igual que fechar_ventas_por_fecha_de_entrega: es preferencia del
			// comercio y vive en la fila del dueño. El empleado tiene su propia columna, que nadie
			// escribe nunca, asi que el tilde le mostraria siempre 0 aunque el comercio lo tenga
			// prendido. Ojo: esto es para que no vea un control que le miente, NO es la proteccion.
			// ModelForm postea el modelo entero, props ocultas incluidas; quien impide que el
			// empleado le pise la preferencia al dueño es el guard de UserController::update().
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Si se activa, al crear un articulo con proveedor —o al asignarle un proveedor a uno que no tenia— se le cargan automaticamente los descuentos de ese proveedor. Tambien al cambiar el proveedor de varios articulos juntos con "Actualizar seleccionados".',
				'Los descuentos quedan cargados en el articulo, se ven en su ficha y se pueden editar o borrar como cualquier otro.',
				'No afecta a los articulos que ya existen: rige de aca en adelante. Cambiar el proveedor de un articulo que ya tenia otro sigue preguntando con su ventana de confirmacion, este activada o no esta opcion.',
				'Quitarle el proveedor a un articulo no le borra los descuentos que ya tenia.',
			],
		},
		/*
		 * Mision costo-bruto-por-condicion-fiscal, plan v2 (20/8/2026): ACA HABIA un switch de
		 * cuenta, "Los costos se cargan con IVA incluido" (users.costos_cargados_con_iva), que era
		 * el default de como interpretar el costo que alguien tipeaba. Se saco junto con la columna,
		 * que se elimina de la base.
		 *
		 * Por que ya no existe: un default de cuenta se colaba como declaracion. El que carga el
		 * costo es el que dice si es neto o bruto, y lo dice en el momento y en el lugar de la
		 * carga -- en el listado, eligiendo en cual de los dos inputs escribe (CostInput.vue); en
		 * la compra, con provider_orders.precios_incluyen_iva; en el import de Excel, con un control
		 * propio por planilla. Con eso no queda nada que adivinar a nivel cuenta, y de paso se evita
		 * que un guardado que ni toca el costo lo descomponga porque la cuenta tenia el switch
		 * prendido.
		 */
		/*
		 * Prompt 266 (Fase 2, Capa 3): modo "precio de etiqueta incluye la tarjeta mas cara".
		 * Si esta activo, el precio final del articulo (el que se muestra en LISTADO y VENDER) ya
		 * tiene incorporado el recargo del metodo de pago mas caro configurado. Al elegir un metodo
		 * de pago en VENDER, se muestra el precio ajustado para ese metodo y su descuento respecto
		 * del precio de etiqueta (por ejemplo, elegir "Efectivo" muestra un precio menor con su
		 * porcentaje de descuento). Si esta desactivado, el comportamiento es el de siempre: precio
		 * base + recargo del metodo de pago elegido.
		 */
		{
			text: 'El precio de etiqueta ya incluye el recargo de la tarjeta mas cara',
			key: 'precio_base_incluye_tarjeta',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño (mision destrabar-videos-centro, 16/10/2026), igual que
			// aplicar_descuentos_proveedor_al_asignar: vive en la fila del dueño y el guard de
			// UserController::update() no deja que un empleado lo escriba. Sin esto el empleado veria
			// su propia columna (siempre 0), lo prenderia, diria "Actualizado" y volveria apagado.
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Si se activa, el precio final del articulo ya incluye el recargo del metodo de pago mas caro configurado.',
				'En VENDER, al elegir un metodo de pago se muestra el precio ajustado y el descuento respecto del precio de etiqueta.',
				'Si se desactiva, el precio final es el base y el recargo del metodo de pago elegido se suma aparte (comportamiento actual).',
			],
		},
		/*
		 * Si está activo, al calcular costos en ventas se aplican descuentos y recargos del pedido (SaleHelper).
		 */
		{
			text: 'Aplicar descuentos y recargos de la venta al costo',
			key: 'aplicar_descuentos_de_venta_a_costos',
			type: 'checkbox',
			value: 0,
			descriptions:
			[
				'Si se activa, los porcentajes de descuento y recargo de la venta modifican el costo usado en el cálculo.',
			],
		},
		/*
			La tilde "Trabajar con listas de precio (margen por lista)" (`listas_de_precio`) ya no está
			(misión prueba-listas-siempre, 3/11/2026): todo negocio trabaja con listas, el flag va
			siempre en 1 y la API ignora un 0. Si la única lista es la «Precio final», el sistema se ve
			como sin listas (`muestra_listas`); con cualquier otra, aparece la interfaz de listas.
		*/
		/*
		 * Tarea 4 — las cuatro tildes de redondeo (centenas, decenas, de a 50 y centavos) se
		 * reemplazaron por este unico select. Las cinco columnas booleanas siguen existiendo en la
		 * base y siguen siendo lo que lee ArticleHelper::redondear(): el select es una fachada que
		 * las lee (accessor modo_redondeo del modelo User) y las escribe (UserController@update).
		 *
		 * No se colapsaron a una columna nueva a proposito: hay clientes con dos flags prendidos, y
		 * como el backend los encadena, esa combinacion da un resultado que ningun valor unico
		 * representa. A esos se les muestra "Combinacion personalizada" y no se les toca nada hasta
		 * que elijan otra opcion.
		 */
		{
			text: 'Opciones de redondeo',
			key: 'modo_redondeo',
			type: 'select',
			// options: [] intencional (mismo patron que sale_factura_print_option en este archivo y
			// que address.default_afip_information_id): FieldSelectInput monta el componente
			// generico de relacion cuando typeof prop.options == 'undefined', y esta key no es un
			// "*_id". Las opciones reales las calcula dynamic_options_function en tiempo real.
			options: [],
			dynamic_options_function: 'get_modo_redondeo_options',
			descriptions:
			[
				'Define como se redondean los precios finales de venta.',
				'Se aplica al recalcular los precios: al elegir una opcion distinta se vuelven a calcular los precios de todos los articulos.',
			],
		},
		/*
		 * Sentido del redondeo por centenas. No es un sexto modo del select: es una columna aparte
		 * (users.redondear_centenas_para_arriba) que solo tiene efecto con el modo "centenas", asi
		 * que solo se muestra cuando ese modo esta elegido. Apagada (default) el redondeo va a la
		 * centena mas cercana; prendida, siempre hacia arriba (ceil).
		 */
		{
			text: 'Redondear centenas hacia arriba',
			key: 'redondear_centenas_para_arriba',
			type: 'checkbox',
			value: 0,
			v_if_function: 'mostrar_centenas_para_arriba_si_redondea_por_centenas_v_if_function',
			descriptions:
			[
				'Si se activa, el redondeo de a 100 sube siempre a la centena de arriba (por ejemplo $159.907 queda en $160.000) en lugar de ir a la mas cercana ($159.900).',
				'Al cambiar esta opcion se vuelven a calcular los precios de todos los articulos.',
			],
		},
		{
			text: 'Aplicar los descuentos y recargos en los articulos antes del margen de ganancia',
			key: 'aplicar_descuentos_en_articulos_antes_del_margen_de_ganancia',
			type: 'checkbox',
		}, 
		{
			text: 'Margen de ganancia global',
			key: 'percentage_gain',
			type: 'number',
		},



		{
			group_title: 'Configuracion de versiones',
		},
		{
			text: 'Version por defecto',
			key: 'default_version',
			type: 'text',
			not_show: true,
		},
		{
			text: 'Version estable',
			key: 'estable_version',
			type: 'text',
			not_show: true,
		},
		{
			text: 'Versión del sistema (sincronización admin)',
			key: 'version_name',
			type: 'text',
			only_show: true,
		},

		

		{
			group_title: 'Remitos y entregas',
			if_has_extencion: 'remitos_entregas',
		},
		{
			text: 'Remitir también los servicios de las ventas que se entregan por remitos',
			key: 'delivery_notes_include_services',
			type: 'checkbox',
			value: 0,
			if_has_extencion: 'remitos_entregas',
			// Preferencia del comercio: vive en la fila del dueño; el guard de UserController::update() es la protección real.
			v_if_function: 'is_owner_con_remitos_v_if_function',
			descriptions:
			[
				'Los servicios de una venta que se entrega por remitos aparecen en Pendientes de remitir y en el formulario Remitir, con la cantidad pedida, para marcar cuánto se entrega en cada remito.',
				'Remitir un servicio no mueve stock ni cambia la factura. El remito lo lista y la anulación lo devuelve a pendiente.',
				'Apagada, Remitos queda como siempre.',
			],
		},

		{
			group_title: 'Modulo de VENDER',
		},
		{
			text: 'Preguntar la cantidad en VENDER',
			key: 'ask_amount_in_vender',
			type: 'checkbox',
		},
		{
			text: 'Utilizar articulos descargados para buscar por codigo de barras',
			key: 'usar_articles_cache',
			type: 'checkbox',
		},
		/*
		 * Tickets de balanza (mision balanzas-configurables, 3/10/2026). Reemplaza a las extensiones
		 * `plu_balanza_bar_code` y `balanza_bar_code`, que ya no hacen nada: el comando
		 * balanzas:migrar-desde-extensiones de la API pasa a cada dueño a la dinamica que usaba.
		 *
		 * - 'plu': el codigo trae el PLU del articulo y el peso (La Martina). Muestra el campo PLU
		 *   en la ficha del articulo (src/models/article.js) y VENDER lo lee igual que siempre.
		 * - 'balanzas': cada balanza tiene un codigo de ticket propio y un articulo (Panchito).
		 *   Muestra la solapa ABM -> Balanzas (src/mixins/abm.js).
		 * - 'ninguno' (o NULL, nunca configurado): VENDER no lee tickets de balanza.
		 *
		 * Solo lo ve el dueño, igual que aplicar_descuentos_proveedor_al_asignar: es preferencia del
		 * comercio y vive en la fila del dueño, que es de donde la leen VENDER, la ficha del articulo
		 * y el ABM (owner.tickets_de_balanza). El empleado tiene su propia columna, que nadie escribe,
		 * asi que el select le mostraria siempre vacio. Ojo: esto es para que no vea un control que le
		 * miente, NO es la proteccion. ModelForm postea el modelo entero, props ocultas incluidas;
		 * quien impide que el empleado le pise la preferencia al dueño es el guard de
		 * UserController::update() (que ademas solo acepta estos tres valores).
		 */
		{
			text: 'Tickets de balanza',
			key: 'tickets_de_balanza',
			type: 'select',
			options: [
				{text: 'No uso balanzas', value: 'ninguno'},
				{text: 'Por PLU', value: 'plu'},
				{text: 'Por balanza', value: 'balanzas'},
			],
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Define cómo lee VENDER los tickets que imprime la balanza cuando se escanean con el lector de códigos de barras.',
				'Por PLU: el código del ticket trae el PLU del artículo y el peso. A cada artículo que se pesa cargale su PLU en la ficha (campo "PLU") y VENDER lo agrega con la cantidad que marcó la balanza.',
				'Por balanza: cada balanza imprime tickets que empiezan con un código propio (por ejemplo 22) y se imputan siempre al mismo artículo (por ejemplo "Carnicería"). Las balanzas se cargan en ABM → Balanzas: el código, el artículo y si el ticket trae el importe o el peso.',
				'Por balanza, con importe: si el artículo ya está en la venta, el importe del ticket se suma como un precio más del mismo renglón; si no está, se agrega con ese importe.',
			],
		},
		/*
		 * Permite habilitar o deshabilitar el trabajo en modo offline del sistema.
		 * Si está desactivado, no se ejecuta la sincronización local de artículos/ventas.
		 */
		{
			text: 'Permitir trabajar en modo offline',
			key: 'sync_offline_articles',
			type: 'checkbox',
		},
		{
			text: 'Metodo de pago por defecto en VENDER',
			key: 'default_current_acount_payment_method_id',
			type: 'select',
			store: 'current_acount_payment_method',
			descriptions:
			[
				'Vender propone este método al iniciar una venta cuando «Elegir el medio de pago en cada venta» está desactivado.',
			],
		},
		{
			text: 'Elegir el medio de pago en cada venta',
			key: 'vender_exigir_eleccion_medio_pago',
			type: 'checkbox',
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Las ventas nuevas empiezan con «Seleccione método de pago». Para guardar una venta de contado, elegí cómo se cobró.',
				'Al desactivar esta opción, Vender vuelve a usar el método de pago por defecto configurado.',
			],
		},
		{
			text: 'Elegir el punto de venta según el medio de pago',
			key: 'auto_afip_information_by_payment_method',
			type: 'checkbox',
			value: 0,
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Configurá el punto de venta de ARCA de cada medio en Métodos de pago. Podés asignar un punto distinto para cada sucursal.',
				'Vender completa el punto al elegir el medio o confirmar un reparto por el total. Si quedan varios puntos posibles, elegilo a mano.',
			],
		},
		{
			text: 'Aplicar recargos y descuentos de la venta también a los precios personalizados',
			key: 'recargos_en_precios_personalizados',
			type: 'checkbox',
			v_if_function: 'is_owner_v_if_function',
		},
		{
			text: 'Artículo cuyos precios escritos en Personalizado reciben el descuento del medio de pago',
			key: 'custom_price_payment_discount_article_id',
			type: 'search',
			store: 'article',
			search_from_api: true,
			route_to_search: 'vender/buscar-articulo-por-nombre/1',
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Por ejemplo Varios. Con Efectivo o Transferencia, si tienen un descuento configurado, lo que escribas en Personalizado de ese artículo baja igual que un precio de lista.',
				'No se aplican recargos de otros medios ni cuotas. Los tickets de balanza y las ventas ya guardadas no cambian.',
				'Dejalo vacío para no usarlo (viene así).',
			],
		},
		{
			text: 'Elegir la cuenta corriente como un medio de pago',
			key: 'cuenta_corriente_como_medio_de_pago',
			type: 'checkbox',
			v_if_function: 'is_owner_v_if_function',
		},
		{
			text: 'Omitir siempre las ventas en la c/c de los clientes',
			key: 'siempre_omitir_en_cuenta_corriente',
			type: 'checkbox',
		},
		{
			text: 'Texto para OMITIR en C/C',
			key: 'text_omitir_cc',
			type: 'text',
		},




		{
			group_title: 'Modulo de VENTAS',
		},
		{
			text: 'Clave para poder eliminar un articulo en VENDER',
			key: 'clave_eliminar_article',
			type: 'text',
		},
		// Misión pdf-direccion-sucursales (23/10/2026): se sacaron de esta pantalla 'address_company'
		// (direccion comercial) y 'all_addresses_in_sale_pdf' (todas las sucursales en el PDF). La
		// direccion de los comprobantes ahora sale de las sucursales y se elige en el diseño del
		// encabezado de cada PDF (chips "Sucursal del comprobante", "Todas las sucursales" o una
		// sucursal puntual). Las columnas siguen en la base y la API las sigue aceptando.
		{
			text: 'Mostrar el nombre del empleado que realizo la venta en los PDF de las ventas',
			key: 'mostrar_vendedor_en_venta_pdf',
			type: 'checkbox',
		},
		// Ticket 205 (m77): preferencia del comercio, vive en la fila del dueno. Prendida, la columna
		// "Precio" de los PDF de ventas, presupuestos y facturas muestra el unitario ya rebajado con el
		// descuento del renglon. Nace apagada. La proteccion real es el guard de UserController::update();
		// el v_if_function solo evita mostrarle al empleado un control que no le corresponde.
		{
			text: 'Mostrar en la columna Precio de los PDF el precio unitario con el descuento del renglón',
			key: 'pdf_unit_price_with_line_discount',
			type: 'checkbox',
			value: 0,
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'En ventas, presupuestos y facturas, la columna «Precio» muestra el precio de cada renglón ya rebajado con su descuento: $611 con 8 % sale $562,12. El subtotal y el total no cambian.',
				'Los descuentos y recargos de toda la venta siguen apareciendo aparte, al pie. En las facturas, las columnas de precio sin IVA y con IVA siguen el cálculo fiscal de siempre.',
				'Apagada, la columna «Precio» muestra el precio del renglón antes del descuento, como siempre.',
			],
		},
		{
			text: 'Incluir cliente y número de venta en el nombre del PDF de cuenta corriente',
			key: 'current_acount_sale_pdf_name_with_client_and_num',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño (ticket 205): es una preferencia del comercio y vive en la fila
			// del dueño. El empleado tiene su propia columna, que nadie escribe, asi que el tilde
			// le mostraria siempre 0. Ojo: esto es para que no vea un control que le miente, NO es
			// la proteccion. ModelForm postea el modelo entero; quien impide que un empleado le
			// pise la preferencia al dueño es el guard de UserController::update().
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Al abrir el PDF de una venta a cuenta corriente, el archivo se sugiere como «Nombre del cliente - Venta 223.pdf», listo para guardarlo o reenviarlo sin renombrarlo.',
				'No cambia el contenido del PDF ni el nombre de las facturas, las ventas de contado, los presupuestos o los recibos.',
				'Apagada, el PDF sale con el nombre de siempre.',
			],
		},
		{
			text: 'Incluir cliente y número en el nombre de los PDF de ventas, presupuestos y facturas',
			key: 'pdf_name_extended_with_client_and_num',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño (ticket 205, misión 76): igual que la opción de cuenta corriente de
			// arriba, vive en la fila del dueño y quien protege el dato es el guard de
			// UserController::update(); esto sólo evita mostrarle al empleado un control que miente.
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Al abrir el PDF de una venta (de contado o a cuenta corriente), de un presupuesto o de una factura, el archivo se sugiere con el cliente y el número: «Juan Pérez - Venta 223.pdf», «Juan Pérez - Presupuesto 45.pdf» o «Juan Pérez - Factura A 00001-00000027.pdf».',
				'No cambia el contenido de los PDF; incluye lo que hace la opción de cuenta corriente de arriba.',
				'Apagada, cada PDF vuelve a salir con el nombre de siempre.',
			],
		},
		{
			text: 'Mostrar el IVA de la Factura A mientras se carga en Vender',
			key: 'vender_factura_a_iva_summary',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño (misma razón que el campo de arriba): es una preferencia del comercio y
			// vive en la fila del dueño; el guard de UserController::update() es la protección real.
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Con Factura A elegida en Vender, muestra al lado del total el subtotal sin IVA, el IVA de cada alícuota y el total con IVA, calculados como los va a facturar ARCA.',
				'Es sólo de consulta: no guarda la venta ni emite nada.',
				'Apagada, Vender queda como siempre.',
			],
		},
		{
			text: 'Cargar y ver los precios sin IVA en Factura A y en presupuestos a responsables inscriptos',
			key: 'vender_net_unit_prices',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño (misma razón que el campo de arriba): es una preferencia del comercio y
			// vive en la fila del dueño; el guard de UserController::update() es la protección real.
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'En Vender, con Factura A elegida o en un presupuesto para un cliente Responsable inscripto, cada artículo muestra el precio sin IVA, el IVA y el precio con IVA, y podés escribir el precio sin IVA: si ponés $1.000, el sistema le suma el IVA y deja $1.210.',
				'Se cobra siempre el precio con IVA: la venta, la caja y la cuenta corriente se guardan igual que siempre. Los PDF de presupuestos y las facturas no cambian.',
				'También muestra el resumen de IVA de la Factura A al lado del total.',
				'Apagada, Vender queda como siempre.',
			],
		},
		{
			text: 'PDF a imprimir al presionar "Imprimir" en la factura ARCA de la venta',
			key: 'sale_factura_print_option',
			type: 'select',
			// options: [] vacío es intencional: evita que FieldSelectInput monte el
			// componente genérico de relación (que espera una clave "*_id"). Las
			// opciones reales las calcula dynamic_options_function en tiempo real.
			options: [],
			dynamic_options_function: 'get_sale_factura_print_options',
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Aplica a TODOS los usuarios del sistema, no solo al dueño.',
				'Sin elegir ninguno, se imprime el ticket común (comportamiento de siempre).',
			],
		},
		/*
		 * Preferencia del comercio sobre por que fecha se fechan las ventas en el listado, en los
		 * Excel, en el grafico y en Rendimiento. Apagada (default) es lo de siempre: la fecha de
		 * carga de la venta. Prendida, la fecha del pedido (Sale::scopeEnRangoDeFechas en la API).
		 */
		{
			text: 'Fechar las ventas por fecha de pedido en vez de por fecha de carga',
			key: 'fechar_ventas_por_fecha_de_entrega',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño, igual que sale_factura_print_option: es preferencia del comercio
			// y vive en la fila del dueño. El empleado tiene su propia columna, que nadie escribe
			// nunca, asi que el tilde le mostraria siempre 0 aunque el comercio lo tenga prendido.
			// Ojo: esto es para que no vea un control que le miente, NO es la proteccion. ModelForm
			// postea el modelo entero, props ocultas incluidas; quien impide que el empleado le pise
			// la preferencia al dueño es el guard de UserController::update().
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Si se activa, el listado de ventas y los reportes ubican cada venta en la fecha de entrega del pedido, no en el dia en que se cargo.',
				'Sirve para quien anota los pedidos y los carga en tandas dias despues: sin esto, los pedidos de un mes cargados al mes siguiente aparecen en el mes equivocado.',
				'Las ventas que no tengan cargada la fecha de entrega siguen apareciendo por su fecha de carga.',
			],
		},
		/*
		 * Misión soporte-t211-m85 (ticket #211): opción del comercio. Con ella lo cobrado de una venta con
		 * fecha de entrega cuenta en la caja del día del cobro, no del día de la entrega. La API la guarda en
		 * users.cobros_por_entregar_en_fecha_de_cobro (0/1, opcional: si la API no la manda, vale apagada).
		 */
		{
			text: 'Contar en la caja del día lo cobrado de las ventas pendientes de entrega',
			key: 'cobros_por_entregar_en_fecha_de_cobro',
			type: 'checkbox',
			value: 0,
			// Solo lo ve el dueño, igual que fechar_ventas_por_fecha_de_entrega: es preferencia del
			// comercio y vive en la fila del dueño. El empleado tiene su propia columna, que nadie
			// escribe nunca. Ojo: esto es para que no vea un control que le miente, NO es la proteccion;
			// quien impide que el empleado le pise la preferencia al dueño es el guard de UserController::update().
			v_if_function: 'is_owner_v_if_function',
			descriptions:
			[
				'Si se activa, una venta de contado con fecha de entrega cuenta el día en que se vende, aunque se entregue después.',
				'En ventas a cuenta corriente podés cobrar una parte al vender; el resto queda en la cuenta del cliente y se cuenta el día en que lo pagan.',
				'Marcar la venta como entregada no cambia la caja de ningún día.',
			],
		},



		{
			group_title: 'Configuración del ticket de venta',
		},
		// Ancho de la comandera para imprimir tickets de venta, ajustado por el usuario.
		{
			text: 'Ancho en milimetros de la comandera para imprimir los Tickets de Ventas',
			key: 'sale_ticket_width',
			type: 'number',
		},
		// Descripción personalizada a mostrar en los tickets de venta.
		{
			text: 'Descripcion para mostrar en Tickets de Ventas',
			key: 'sale_ticket_description',
			type: 'textarea',
		},
		// Tamaño de letra del nombre del artículo en el ticket de venta.
		// Se ajusta automáticamente entre 8 y 16 puntos.
		{
			text: 'Tamaño de letra del nombre del artículo en el ticket',
			key: 'sale_ticket_name_font_size',
			type: 'number',
			descriptions: [
				'Valor recomendado: 12.',
				'Se ajusta automáticamente entre 8 y 16.',
			],
		},
		// Tamaño de letra de los precios (unitario y total) en el ticket de venta.
		// Los precios siempre se imprimen en negrita.
		{
			text: 'Tamaño de letra de los precios (unitario y total) en el ticket',
			key: 'sale_ticket_price_font_size',
			type: 'number',
			descriptions: [
				'Los precios siempre se imprimen en negrita.',
				'Valor recomendado: 10. Se ajusta entre 8 y 14.',
			],
		},
		// Línea informativa con el descuento aplicado automáticamente por el medio de pago (t221).
		{
			text: 'Mostrar en el ticket el descuento por medio de pago',
			key: 'sale_ticket_show_payment_discount',
			type: 'checkbox',
			value: 0,
			// Sólo lo ve el dueño: es preferencia del comercio y vive en la fila del dueño. ModelForm
			// postea el modelo entero, así que si un empleado la viera podría apagarla sin querer
			// (la API además sólo deja que la escriba el dueño).
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Si se activa, el ticket suma una línea con el porcentaje y el importe que se descontó por pagar en efectivo o transferencia.',
				'Es sólo informativa: no cambia el total, los cobros ni la facturación.',
			],
		},
		// Ticket de control (sin precios) de un movimiento de depósito guardado, en la térmica del puesto (t249).
		{
			text: 'Imprimir ticket de control en movimientos de depósito',
			key: 'deposit_movement_thermal_ticket',
			type: 'checkbox',
			value: 0,
			// Sólo lo ve el dueño: es preferencia del comercio y vive en la fila del dueño (mismo criterio que t221).
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Suma el botón «Imprimir ticket» en los movimientos de depósito guardados: sale por la impresora de tickets de cada puesto, sin precios.',
				'No mueve stock ni cambia el movimiento. El PDF A4 sigue igual.',
			],
		},




		{
			group_title: 'Modulo de LISTADO',
		},
		/*
		 * Permite que el usuario trabaje con artículos que tengan `provider_code` repetido.
		 * Si está activo, al crear un artículo se omite el chequeo automático de repetidos por `provider_code`.
		 */
		{
			text: 'Permitir codigos de proveedor repetidos en articulos',
			key: 'usa_provider_codes_repetidos',
			type: 'checkbox',
			value: 0,
			descriptions:
			[
			 	'Si se activa, el sistema permitira crear articulos con el mismo codigo de proveedor.',
			],
		},
		{
			text: 'Imprimir cabecera en PDF de articulos',
			key: 'header_articulos_pdf',
			type: 'checkbox',
		},

		{
			text: 'Imagen de cabecera en PDF',
			key: 'image_pdf_header_url',
			type: 'image',
			crop_aspect_ratio: 4/1,
		},
		{
			text: 'Informacion para mostrar en los tickets de los articulos',
			key: 'article_ticket_info_id',
			type: 'select',
		},
		{
			text: 'Tiempo de espera para seleccionar imagen automaticamente',
			key: 'img_auto_timeout',
			type: 'number',
		},

		{
			group_title: 'Alertas',
		},
		{
			text: 'Dias a partir de los cuales ALERTAR a los EMPLEADOS sobre las ventas no cobradas',
			key: 'dias_alertar_empleados_ventas_no_cobradas',
			type: 'number',
		},
		{
			text: 'Dias a partir de los cuales ALERTAR a los ADMINISTRADORES sobre las ventas no cobradas',
			key: 'dias_alertar_administradores_ventas_no_cobradas',
			type: 'number',
		},


		{
			group_title: 'Interfaz',
		},
		{
			text: 'Tamaño de los componentes',
			key: 'inputs_size_id',
			type: 'select',
			store: 'inputs_size',
			descriptions:
			[
			 	'Controla el tamaño de los inputs, fuentes, márgenes y paddings de la interfaz',
			],
		},


		{
			group_title: 'Generales',
		},
		{
			text: 'Vendedores: consulta de cuentas corrientes sólo de sus clientes asignados',
			key: 'assigned_clients_scope_enabled',
			type: 'checkbox',
			value: 0,
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Activala y, en Empleados, dale a cada vendedor el permiso «Ver sólo los clientes asignados». Ese empleado ve únicamente los clientes asignados a su Perfil de Vendedor (con su saldo y su cuenta corriente) y sólo puede consultar: no cobra, no carga notas ni saldo inicial, no elimina movimientos ni edita clientes. Para Vender y Presupuestos sigue eligiendo cualquier cliente, sin ver el saldo de los que no son suyos.',
				'Un empleado sin Perfil de Vendedor no ve ningún cliente. Para que no vea otras ventas ni cobros, no le des otros permisos (Ventas, Presupuestos, Alertas…). Al apagarla, el permiso deja de tener efecto y todo vuelve a funcionar como antes.',
			],
		},
		{
			text: 'C/C Ultimas arriba',
			key: 'cc_ultimas_arriba',
			type: 'checkbox',
			descriptions:
			[
			 	'Se se activa, las cuentas corrientes se listaran comenzando con las mas recientes',
			],
		}, 
		{
			text: 'Scroll automatico en tablas',
			key: 'scroll_en_tablas',
			type: 'checkbox',
		},
		{
			text: 'Mostrar stocks minimos al ingresar al sistema',
			key: 'show_stock_min_al_iniciar',
			type: 'checkbox',
		},
		{
			text: 'Mostrar errores de facturacion al ingresar al sistema',
			key: 'show_afip_errors_al_iniciar',
			type: 'checkbox',
		},

		// {
		// 	text: 'Cantidad de letras del nombre a partir de las cuales buscar en VENDER',
		// 	key: 'str_limint_en_vender',
		// 	type: 'number',
		// },





		{
			group_title: 'Sugerencias inteligentes de stock',
		},
		/*
		 * Configuracion de la extension 'agentes_ia' (antes una extension de sugerencias): los valores por
		 * defecto con los que se calculan los movimientos de stock sugeridos. Persisten
		 * en columnas sugerencias_* de users via UserController@update, el mismo camino
		 * que usar_condicion_fiscal_en_costeo. Sin la extension, el grupo entero
		 * desaparece de Configuracion general (desde el 22/10/2026 todos los campos
		 * del grupo, incluido sugerencias_prioridad_destino, se gatean con la misma
		 * extension unica agentes_ia).
		 *
		 * Desde la mision "modulo-ia-mostrador" (14/9/2026) estos tres defaults
		 * (modo, origen, limite del origen) los lee TAMBIEN la carpeta Stock del
		 * mostrador (empresa-api, Services/Mostrador/RecolectorStock.php), ademas de
		 * los modales historicos de sugerencias del Listado: por eso siguen aca.
		 *
		 * Lo que se retiro es la periodicidad ('Generar sugerencias automaticamente',
		 * columna sugerencias_periodicidad): el Kernel de empresa-api ya no agenda
		 * sugerencias:generar, porque las carpetas Stock y Compras del mostrador
		 * reemplazan las corridas nocturnas. El campo quedaba como un interruptor
		 * muerto (se guardaba y no hacia nada). Se comenta y no se borra porque la
		 * columna sigue existiendo en users y UserController@update la sigue
		 * aceptando; ninguna otra pantalla de la SPA la lee (grep del 14/9/2026).
		 */
		// {
		// 	text: 'Generar sugerencias automaticamente',
		// 	key: 'sugerencias_periodicidad',
		// 	type: 'select',
		// 	options: [
		// 		{text: 'Nunca', value: 'nunca'},
		// 		{text: 'Todos los dias', value: 'diaria'},
		// 		{text: 'Una vez por semana', value: 'semanal'},
		// 		{text: 'Cada quince dias', value: 'quincenal'},
		// 		{text: 'Una vez por mes', value: 'mensual'},
		// 	],
		// 	if_has_extencion: 'agentes_ia',
		// 	descriptions: [
		// 		'El sistema genera solo una sugerencia de movimientos de stock con la frecuencia que elijas, a la madrugada, usando los valores por defecto de abajo.',
		// 		'Cuando la sugerencia queda lista te llega una notificacion para abrirla con un click.',
		// 		'Con "Nunca", las sugerencias se generan unicamente a mano desde la pantalla de sugerencias.',
		// 	],
		// },
		{
			text: 'Objetivo por defecto',
			key: 'sugerencias_modo',
			type: 'select',
			options: [
				{text: 'Minimo', value: 'minimo'},
				{text: 'Ideal', value: 'ideal'},
				{text: 'Maximo', value: 'maximo'},
			],
			if_has_extencion: 'agentes_ia',
			descriptions: [
				'Hasta donde completar el stock de cada deposito en los movimientos que sugiere la carpeta Stock del mostrador (y como valor inicial al crear una sugerencia a mano desde el Listado).',
				'MINIMO: sugiere stock solo para los depositos que estan por debajo de su stock minimo.',
				'IDEAL: lleva cada deposito a su valor ideal, calculado como (minimo + maximo) / 2.',
				'MAXIMO: lleva cada deposito hasta su stock maximo definido.',
			],
		},
		{
			text: 'Eleccion del origen por defecto',
			key: 'sugerencias_origen',
			type: 'select',
			options: [
				{text: 'Absoluto', value: 'absoluto'},
				{text: 'Relativo', value: 'relativo'},
			],
			if_has_extencion: 'agentes_ia',
			descriptions: [
				'Como elegir el deposito desde el cual mover stock cuando no hay depositos de origen designados (o para desempatar entre ellos).',
				'ABSOLUTO: el deposito con mayor cantidad de stock en total.',
				'RELATIVO: el deposito mas lleno respecto de su propio stock maximo.',
			],
		},
		{
			text: 'Limite del origen por defecto',
			key: 'sugerencias_limite_origen',
			type: 'select',
			options: [
				{text: 'Minimo', value: 'minimo'},
				{text: 'Ideal', value: 'ideal'},
				{text: 'Sin limite', value: 'sin_limite'},
			],
			if_has_extencion: 'agentes_ia',
			descriptions: [
				'Hasta donde permitir vaciar el deposito origen al sugerir movimientos.',
				'MINIMO: no se mueve stock si eso deja al origen por debajo de su stock minimo.',
				'IDEAL: se puede vaciar el origen hasta su nivel ideal.',
				'SIN LIMITE: se puede mover todo el stock necesario, aunque el origen quede vacio.',
			],
		},
		{
			/*
			 * Criterio de reparto desde el depósito madre (columna
			 * users.sugerencias_prioridad_destino, misión deposito-madre, 2/10/2026).
			 * Viaja en el PUT del usuario como los otros sugerencias_*; empresa-api
			 * acepta solo 'ventas_sucursal' | 'ventas_articulo' (default
			 * 'ventas_sucursal') e ignora cualquier otro valor.
			 *
			 * Solo tiene efecto si alguna sucursal está marcada como depósito madre
			 * (es_deposito_madre en src/models/address.js); sin madre, las
			 * sugerencias se ordenan por urgencia como siempre.
			 *
			 * Mismo gateo que el checkbox del madre: la extension unica agentes_ia
			 * (antes era un OR entre dos extensiones de IA sueltas).
			 */
			text: 'Prioridad al repartir desde el depósito madre',
			key: 'sugerencias_prioridad_destino',
			type: 'select',
			options: [
				{text: 'La sucursal que más vende', value: 'ventas_sucursal'},
				{text: 'La sucursal que más vende ese artículo', value: 'ventas_articulo'},
			],
			if_has_extencion: 'agentes_ia',
			descriptions: [
				'Decide quién se lleva el stock del depósito madre cuando no alcanza para todas las sucursales, y en qué orden aparecen los movimientos en el informe de stock.',
				'LA SUCURSAL QUE MÁS VENDE: primero la sucursal que más plata facturó en los últimos 90 días, contando las ventas en pesos ya terminadas (las ventas en dólares no suman).',
				'LA SUCURSAL QUE MÁS VENDE ESE ARTÍCULO: para cada artículo, primero la sucursal donde ese artículo se vende más rápido, mirando los últimos 90 días y, si hay historia, comparándolos con la misma época del año pasado.',
				'Con cualquiera de las dos opciones, tanto al repartir el stock como en la lista del informe van primero las sucursales que venden ese artículo: las que no lo venden reciben y aparecen después, aunque facturen más.',
				'Solo se usa si marcaste una sucursal como depósito madre (en Sucursales). Sin depósito madre, las sugerencias funcionan como siempre.',
			],
		},


		/*
		 * Grupo 'Sugerencias inteligentes de compra' RETIRADO en la mision
		 * "modulo-ia-mostrador" (14/9/2026). Su unico campo era la periodicidad de la
		 * corrida automatica de compras:generar (columna sugerencias_compras_periodicidad
		 * de users), y el Kernel de empresa-api ya no agenda ese comando: la carpeta
		 * Compras del mostrador reemplaza la corrida nocturna, asi que el campo era un
		 * interruptor muerto. Se comenta y no se borra por lo mismo que el de stock: la
		 * columna sigue en users y UserController@update la sigue aceptando; ninguna
		 * otra pantalla de la SPA la lee (grep del 14/9/2026). Sin campos visibles,
		 * ModelForm esconde solo el titulo del grupo, pero se comenta entero igual.
		 */
		// {
		// 	group_title: 'Sugerencias inteligentes de compra',
		// },
		// {
		// 	text: 'Generar sugerencias de compra automaticamente',
		// 	key: 'sugerencias_compras_periodicidad',
		// 	type: 'select',
		// 	options: [
		// 		{text: 'Nunca', value: 'nunca'},
		// 		{text: 'Todos los dias', value: 'diaria'},
		// 		{text: 'Una vez por semana', value: 'semanal'},
		// 		{text: 'Cada quince dias', value: 'quincenal'},
		// 		{text: 'Una vez por mes', value: 'mensual'},
		// 	],
		// 	if_has_extencion: 'agentes_ia',
		// 	descriptions: [
		// 		'El sistema genera una sugerencia de compra a proveedores con la frecuencia que elijas, a la madrugada, usando los defaults del motor.',
		// 		'Cuando la sugerencia queda lista te llega una notificacion para abrirla con un click.',
		// 		'Con "Nunca", las sugerencias se generan unicamente a mano desde la pantalla de Sugerencias de compra.',
		// 	],
		// },


		{
			group_title: 'Motor de ofertas por cliente',
		},
		/*
		 * Configuracion de la extension 'motor_de_ofertas': periodicidad de la
		 * generacion automatica de la corrida de ofertas personalizadas por cliente
		 * (comando ofertas:generar). Persiste en ofertas_periodicidad de users via
		 * UserController@update, mismo camino que tenian las periodicidades de stock y
		 * compras (retiradas el 14/9/2026, ver arriba). Esta SIGUE VIVA: el Kernel de
		 * empresa-api conserva ofertas:generar a las 06:00 porque alimenta Promociones,
		 * que quedo en Tienda Online. Los parametros del motor se cargan en el form de
		 * "Nueva corrida" de la vista propia, no aca. Sin la extension, el grupo
		 * entero desaparece de Configuracion general.
		 */
		{
			text: 'Generar ofertas para clientes automaticamente',
			key: 'ofertas_periodicidad',
			type: 'select',
			options: [
				{text: 'Nunca', value: 'nunca'},
				{text: 'Todos los dias', value: 'diaria'},
				{text: 'Una vez por semana', value: 'semanal'},
				{text: 'Cada quince dias', value: 'quincenal'},
				{text: 'Una vez por mes', value: 'mensual'},
			],
			if_has_extencion: 'motor_de_ofertas',
			descriptions: [
				'El sistema arma ofertas personalizadas para tus clientes con la frecuencia que elijas, a la madrugada.',
				'Cada oferta nace como sugerencia: vos revisas el descuento y la fecha de vencimiento antes de activarla.',
				'Con "Nunca", las ofertas se generan unicamente a mano desde la pantalla de Ofertas.',
			],
		},


		{
			group_title: 'Modulo de COMPRAS',
		},
		// Con qué valor arranca «Total de las facturas» en una compra nueva (total-facturas-por-defecto).
		{
			text: 'Compras nuevas con «Total de las facturas» activado',
			key: 'provider_order_total_from_afip_tickets_default',
			type: 'checkbox',
			value: 0,
			// Sólo la ve el dueño: es preferencia del negocio y vale también para los empleados.
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Si la activás, cada compra nueva arranca con «Total de las facturas» tildado: el total de la compra y lo que le debés al proveedor salen de las facturas que cargues, y no de la suma de los artículos.',
				'Mientras no cargues la factura, la compra queda en $0 y no le suma deuda al proveedor.',
				'Lo podés cambiar en cada compra, y las compras que ya cargaste no cambian.',
			],
		},


		{
			group_title: 'Aviso de precios en compras',
			if_has_extencion: 'aviso_precio_compras',
		},
		/*
		 * Misión aviso-precio-compras: porcentaje de cambio del costo (hacia arriba o hacia abajo) a partir del
		 * cual una compra resalta el renglón. Lo guarda sólo el dueño (UserController@update ignora lo que esté
		 * fuera de 0,01 a 1000). Sin la extensión no se muestra.
		 */
		{
			text: 'Aviso de cambio de costo en compras (%)',
			key: 'umbral_aviso_precio_porcentaje',
			type: 'number',
			value: 10,
			if_has_extencion: 'aviso_precio_compras',
			descriptions: [
				'Al cargar una compra, cada artículo muestra cuánto cambió su costo. Si el cambio (para arriba o para abajo) supera este porcentaje, el renglón se resalta y aparece en el resumen.',
				'Por defecto es 10.',
			],
		},


		/*
		 * Misión autopartes-versiones-y-equivalencias: un artículo sin vehículos propios toma los de sus
		 * equivalentes. Por defecto está encendida (users.equivalences_share_vehicles default 1). Sólo la
		 * guarda el dueño (UserController@update ignora a los empleados). Sin la extensión no se muestra.
		 */
		{
			group_title: 'Autopartes',
			if_has_extencion: 'compatibilidad_vehiculos',
		},
		{
			text: 'Las equivalencias comparten los vehículos compatibles',
			key: 'equivalences_share_vehicles',
			type: 'checkbox',
			value: 1,
			if_has_extencion: 'compatibilidad_vehiculos',
			v_if_function: 'is_owner_v_if_function',
			descriptions: [
				'Si se activa, un artículo que no tiene vehículos cargados toma los de sus equivalentes (los que comparten un código de referencia).',
				'Un artículo con vehículos propios usa sólo los suyos.',
			],
		},


		{
			group_title: 'Produccion',
		},
		{
			text: 'Descontar stock en los insumos recien cuando se supera el estado de produccion',
			key: 'discount_stock_from_recipe_after_advance_to_next_status',
			type: 'checkbox',
			descriptions:
			[
			 	'Si se activa, los insumos del estado 1 se descontaran cuando el articulo a producir avance al estado 2. Si no se activa, los insumos del estado 1 se descontaran ni bien el articulo a producir llegue al estado 1',
			],
			if_has_extencion: 'production',
		},
		// {
			// text: 'Extenciones',
			// key: 'extencions',
			// type: 'checkbox',
			// store: 'extencion',
			// belongs_to_many: {
			// 	// order_by: 'model_name',
			// }
		// },
		// {
		// 	text: 'Direccion',
		// 	key: 'address',
		// 	type: 'text',
		// 	value: '',
		// 	show: true,
		// },
	],
	singular_model_name_spanish: 'Usuario',
	plural_model_name_spanish: 'Usuarios',
	create_model_name_spanish: 'Nuevo usuario',
	text_delete: 'el',
}
