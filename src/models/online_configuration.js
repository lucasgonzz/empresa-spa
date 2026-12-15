export default {
	properties: [
		{
			group_title: 'General'
		},
		{
			text: 'Pausar la Tienda Online',
			key: 'pausar_tienda_online',
			type: 'checkbox',
			description: 'Si se pausa la tienda online, no se mostrara el contenido de la misma y se informara al usuario.',
		},
		{
			text: 'Mostrar seccion Catalogo en la Tienda',
			key: 'mostrar_catalogo',
			type: 'checkbox',
			description: 'Si se activa, se mostrara el enlace Catalogo en el navbar de la tienda online.',
		},
		{
			text: 'Mostrar "Marca" en la barra de navegacion de la tienda',
			key: 'mostrar_marca_en_nav',
			type: 'checkbox',
			description: 'Si se desactiva, la barra de navegacion de la tienda (escritorio y celular) deja de mostrar el item "Marca".',
		},
		{
			text: 'Al tocar una categoría del sidebar, mostrar sus subcategorías en vez de sus artículos',
			key: 'mostrar_subcategorias_al_click_categoria',
			type: 'checkbox',
			description: 'Si se activa, tocar el nombre de una categoría en el panel lateral de la tienda se comporta igual que tocar la flecha: despliega sus subcategorías, con la opción "Todos" primero, en vez de mostrar directamente todos sus artículos. Si se desactiva (comportamiento actual), tocar el nombre muestra directo los artículos de la categoría.',
		},

		{
			group_title: 'Precios'
		},
		{
			text: 'Precios en la Tienda',
			key: 'online_price_type_id',
			type: 'select',
		},
		{
			text: 'Recargos a los precios en la Tienda',
			key: 'online_price_surchage',
			type: 'number',
		},
		{
			text: 'Mostrar en la tienda la leyenda de descuento por medio de pago',
			key: 'mostrar_leyenda_de_descuento',
			type: 'checkbox',
			description: 'Si se activa, la tienda muestra debajo del precio una leyenda como "Con Transferencia o Efectivo, 10 % de descuento". El texto se arma solo con los nombres de los métodos de pago que tienen el mayor descuento (Tienda Online → Métodos de pago). Si ningún método tiene descuento, no se muestra nada.',
		},
		{
			text: 'Texto para precio pausado',
			key: 'text_precio_pausado',
			type: 'text',
			value: '',
			description: 'Mensaje que verán los clientes en los artículos marcados con "Precio pausado" en lugar del importe.',
		},

		{
			group_title: 'Registro de clientes'
		},
		{
			text: 'Registrarse para comprar',
			key: 'register_to_buy',
			type: 'checkbox',
			descriptions: [
				'Solo disponible si no se trabaja con listas de precios',
			],
		},
		{
			text: 'Pedir el barrio al registrarse',
			key: 'pedir_barrio_al_registrarse',
			type: 'checkbox',
		},
		// Interruptor por negocio (ticket #201): al activarlo, el formulario de registro de la tienda pide escribir la contraseña dos veces.
		{
			text: 'Pedir que el cliente confirme la contraseña al registrarse',
			key: 'repetir_contrasena_al_registrarse',
			type: 'checkbox',
			description: 'Si se activa, quien se registra en la tienda tiene que escribir la contraseña dos veces y deben coincidir para crear la cuenta. No cambia el inicio de sesión ni las cuentas ya creadas.',
		},
		{
			text: 'Logear automaticamente al cliente cuando finaliza el registro',
			key: 'logear_cliente_al_registrar',
			type: 'checkbox',
		},

		{
			group_title: 'Presentacion'
		},
		{
			text: 'Titulo seccion Quienes somos',
			key: 'titulo_quienes_somos',
			type: 'text',
		},
		{
			text: 'Quienes somos',
			key: 'quienes_somos',
			type: 'texteditor',
			value: '',
			show: true,
		},
		{
			text: 'Mensaje para mostrar en Pagina CONTACTO',
			key: 'mensaje_contacto',
			type: 'texteditor',
			value: '',
			show: true,
		},
		{
			// Descripcion que se muestra al compartir el link de la tienda por WhatsApp/Instagram/Facebook.
			// Es texto plano (type: 'textarea'), NO 'texteditor': si trajera HTML, rompería el atributo
			// content="..." de la etiqueta <meta name="description"> que arma el build del ecommerce.
			text: 'Descripcion al compartir el link de la tienda',
			key: 'meta_description',
			type: 'textarea',
			value: '',
			show: true,
			description: 'Es el texto que se ve debajo del nombre cuando compartis el link de tu tienda por WhatsApp, Instagram o Facebook. Conviene que sea corto: entra alrededor de 160 caracteres. Si lo dejas vacio, se comparte solo el nombre del comercio. Se aplica la proxima vez que se actualice tu tienda.',
		},

		{
			group_title: 'Contacto al pie de la tienda'
		},
		{
			text: 'Título del contacto al pie',
			key: 'footer_contacto_titulo',
			type: 'text',
			value: '',
			descripcion_visible: 'Opcional. Hasta 80 caracteres de texto plano, sin HTML. Vacío usa el título predeterminado de la tienda.',
		},
		{
			text: 'Correo de contacto al pie',
			key: 'footer_contacto_email',
			type: 'text',
			value: '',
			descripcion_visible: 'Opcional. Un correo válido de hasta 150 caracteres (por ejemplo ventas@tutienda.com). Vacío usa el correo predeterminado de la tienda. No cambia los destinatarios de avisos de pedidos ni el remitente de los mails.',
		},
		{
			text: 'Texto de contacto al pie',
			key: 'footer_contacto_texto',
			type: 'textarea',
			value: '',
			descripcion_visible: 'Opcional. Hasta 2000 caracteres de texto plano, sin HTML; podés usar saltos de línea. Vacío usa el texto predeterminado de la tienda. No reemplaza Contacto ni Quiénes somos.',
		},

		{
			group_title: 'Diseño'
		},
		{
			text: 'Plantilla',
			key: 'online_template_id',
			type: 'select',
			use_store_models: true,
		},
		{
			text: 'Imagen por defecto para los articulos sin Imagenes',
			key: 'default_article_image_url',
			type: 'image',
		},
		{
			text: 'Logo de la tienda',
			key: 'logo_url',
			type: 'image',
		},
		{
			text: 'Color primario',
			key: 'primary_color',
			type: 'text',
			value: '#c5111d',
		},
		{
			text: 'Color secundario',
			key: 'secondary_color',
			type: 'text',
			value: '#fe7802',
		},
		{
			text: 'Color texto',
			key: 'text_color',
			type: 'text',
			value: '#F2F2F2',
		},
		{
			text: 'Color texto hover',
			key: 'hover_text_color',
			type: 'text',
			value: '#FFF',
		},
		{
			text: 'Color de fondo',
			key: 'background_color',
			type: 'text',
			value: '#FFFFFF',
			description: 'Es el fondo general de la tienda, detrás de las tarjetas de productos. Antes lo definía la plantilla elegida; ahora lo elegís vos.',
		},
		{
			text: 'Color del botón "Agregar al carrito"',
			key: 'add_to_cart_button_color',
			type: 'text',
			description: 'Si lo dejás vacío, usa el mismo color que el resto de los botones de la tienda (el color secundario).',
		},
		{
			text: 'Cantidad tarjetas en telefono',
			key: 'cantidad_tarjetas_en_telefono',
			type: 'number',
		},
		{
			text: 'Cantidad tarjetas en tablet',
			key: 'cantidad_tarjetas_en_tablet',
			type: 'number',
		},
		{
			text: 'Cantidad tarjetas en notebook',
			key: 'cantidad_tarjetas_en_notebook',
			type: 'number',
		},
		{
			text: 'Cantidad tarjetas en escritorio',
			key: 'cantidad_tarjetas_en_escritorio',
			type: 'number',
		},
		{
			// Misión soporte-t234-m72 (ticket #234): opción por comercio, apagada por defecto. Se oculta si la API
			// todavía no manda la clave (backend sin migrar), igual que sus vecinas de configuración reciente.
			text: 'Mostrar la foto completa en las tarjetas de búsqueda y de categorías',
			key: 'mostrar_foto_completa_en_tarjetas',
			type: 'checkbox',
			v_if_function: 'mostrar_si_la_api_manda_la_clave',
			description: 'Solo para la plantilla ComercioCity. Si se activa, los resultados de búsqueda y el listado de productos de una categoría, subcategoría o marca muestran la foto entera dentro del mismo cuadro, sin recortarla; si la foto no es cuadrada quedan márgenes blancos a los costados o arriba y abajo. La ficha del producto, el inicio y el resto de la tienda quedan igual. Las plantillas Moderno y Clásico ya muestran la foto entera.',
		},
		{
			text: 'Tamaño de letra en descripcion de articulos (px)',
			key: 'article_description_font_size',
			type: 'number',
			value: 16,
			description: 'Define el tamaño de letra de la descripcion en la vista de articulo de la tienda.',
		},
		{
			// Propiedad virtual: no es una columna de la tabla. Solo existe para que el renderer
			// generico reserve un slot dentro de la pestaña "Diseño" donde montar el generador de
			// paleta con IA (ver UserConfig.vue). El backend ignora esta clave.
			text: 'Paleta automática',
			key: 'ai_palette_generator',
			type: 'text',
		},

		{
			group_title: 'Inicio (Home)'
		},
		{
			text: 'Diseño del inicio de la tienda',
			key: 'diseno_home',
			type: 'select',
			options: [
				{ value: 'ultimos_ingresos', text: 'Destacados y últimos ingresos (el de siempre)' },
				{ value: 'lista_categorias', text: 'Lista de categorías desplegables' },
			],
			description: 'Con "Lista de categorías desplegables", la portada de tu tienda muestra debajo del banner todas tus categorías en una lista: al tocar una se despliegan sus productos ahí mismo, con un botón para ver todos. En la portada ya no aparecen Destacados, Novedades ni Últimos ingresos. Cuando el cliente elige una categoría o hace una búsqueda, la tienda se ve igual que siempre.',
		},
		{
			text: 'Scroll infinito en el Inicio',
			key: 'scroll_infinito_en_home',
			type: 'checkbox',
		},
		{
			text: 'Mostrar la seccion "Novedades" en el home de la tienda',
			key: 'mostrar_novedades_en_home',
			type: 'checkbox',
			description: 'Novedades muestra los ultimos 20 articulos que recibieron un ingreso de mercaderia (compra a proveedor, ingreso manual, importacion de excel o produccion). Una venta, una devolucion o un movimiento entre depositos no cuenta. Es distinta de "Ultimos ingresos", que muestra los articulos segun la fecha en que se cargaron en el sistema. Si se desactiva, el home de la tienda deja de mostrar la seccion "Novedades".',
		},
		{
			text: 'Auto scroll en Home (px/segundo)',
			key: 'auto_scroll_home',
			type: 'number',
			description: 'Si tiene valor, activa un scroll vertical automatico en el inicio.',
		},
		{
			text: 'Iniciar auto scroll en Home luego de (segundos)',
			key: 'auto_scroll_home_init',
			type: 'number',
			description: 'Tiempo de inactividad antes de iniciar el auto scroll. Si no tiene valor, usa 10 segundos.',
		},
		{
			text: 'Intervalo auto scroll en Home (milisegundos)',
			key: 'auto_scroll_home_interval',
			type: 'number',
			description: 'Cada cuantos milisegundos se aplica el scroll automatico. Si no tiene valor, usa 1000.',
		},
		{
			text: 'Mostrar catálogo de categorías en el Inicio',
			key: 'mostrar_catalogo_categorias_home',
			type: 'checkbox',
			description: 'Si se activa, se muestra debajo del banner del Inicio una tarjeta por cada categoría con su logo, nombre y descripción. Al hacer clic en una categoría se filtran sus artículos, igual que desde el panel de categorías. Distinto de "Mostrar sección Catálogo en la Tienda", que controla el link del navbar.',
		},

		{
			group_title: 'Catalogo y stock'
		},
		{
			text: 'Mostrar articulos sin Stock en la Tienda',
			key: 'show_articles_without_stock',
			type: 'checkbox',
			description: 'Muestra como agotados los artículos con stock cero. Si habilitás los pedidos de artículos sin stock, los artículos que se pueden pedir se muestran con el aviso «Consultar».',
		},
		{
			text: 'Reservar stock al recibir pedidos web',
			key: 'reservar_stock_pedidos_web',
			type: 'checkbox',
			v_if_function: 'mostrar_reservar_stock_pedidos_web',
			description: 'Reserva la mercadería disponible cuando llega el pedido, sin generar una venta ni cobrar. Al confirmar se descuenta definitivamente y al cancelar se libera. Con control de depósito, la reserva se mantiene hasta confirmar las unidades revisadas. Si apagás la opción se liberan las reservas pendientes, sin modificar ventas ni egresos ya confirmados. Requiere verificar previamente las versiones del sistema y de la tienda con soporte. No se aplica a pedidos anteriores.',
		},
		{
			text: 'Permitir pedidos de artículos sin stock',
			key: 'permitir_pedidos_sin_stock',
			type: 'checkbox',
			v_if_function: 'mostrar_permitir_pedidos_sin_stock',
			description: 'Los artículos publicados con stock cero aparecen como «Consultar». Si el pedido incluye alguno, se envía sin cobro para que revises la disponibilidad antes de confirmarlo. Para usar esta opción, dejá apagado «Ignorar el stock en la Tienda».',
		},
		{
			text: 'Cuando el stock este sin especificar, es igual a 0',
			key: 'stock_null_equal_0',
			type: 'checkbox',
		},
		{
			text: 'Mostrar el stock disponible en la ficha del articulo',
			key: 'mostrar_stock_disponible',
			type: 'checkbox',
			description: 'Si se desactiva, la pagina del articulo deja de mostrar "Stock disponible" y la cantidad de unidades disponibles. El control de stock al agregar al carrito sigue aplicando igual.',
		},
		{
			text: 'Ignorar el stock en la Tienda',
			key: 'ignorar_stock',
			type: 'checkbox',
			description: 'Si se activa, la tienda deja de tener en cuenta el stock de los articulos: ningun producto se muestra como agotado y se puede pedir cualquier cantidad, sin importar el stock cargado. No modifica el stock real de los articulos: el comercio puede terminar vendiendo mas de lo que tiene fisicamente si lo activa.',
		},
		{
			text: 'Mostrar articulos sin imagenes en la Tienda',
			key: 'show_articles_without_images',
			type: 'checkbox',
		},

		{
			group_title: 'Carrito y pedidos'
		},
		{
			text: 'Cantidad por defecto para agregar al carrito',
			key: 'default_amount_add_to_cart',
			type: 'number',
		},
		{
			text: 'Nota para los pedidos',
			key: 'order_description',
			type: 'textarea',
			value: '',
			show: true,
		},
		{
			text: 'Aviso antes de confirmar compra',
			key: 'aviso_antes_de_confirmar_compra',
			type: 'texteditor',
			value: '',
			show: true,
			description: 'Texto formateado que se muestra en la tienda, debajo del resumen de compra, antes de finalizar el pedido.',
		},
		{
			text: 'Guardar venta despues de entregar Pedido',
			key: 'save_sale_after_finish_order',
			description: 'Si se activa, se descontara el stock despues de confirmar un pedido, y se generara la venta una vez entregado',
			type: 'checkbox',
		},
		{
			text: 'Ofrecer opcion de envio en la Tienda',
			key: 'has_delivery',
			type: 'checkbox',
			// Redibuja el formulario para que "Ofrecer envío por correo con Zipnova" (que depende de
			// esta clave por `v_if_function`) aparezca o desaparezca en el momento: el modelo del
			// formulario es una copia que Vue no observa (ver ModelForm::al_cambiar_interruptor).
			redibujar_al_cambiar: true,
		},
		{
			/*
				Misión formas-envio-direcciones-maps (19/10/2026): con el envío prendido, el comercio
				elige si además del envío por sus formas propias (ABM → Tienda online → Formas de envío
				propias) ofrece el envío por correo con Zipnova. Destildado, la tienda no ofrece Zipnova
				aunque el conector esté conectado. La columna es nullable con 1 por defecto: null o
				ausente = se ofrece (el comportamiento de siempre). Un null se dibuja PRENDIDO: el
				store le pasa al formulario una copia con 1 (ver src/store/online_configuration.js).

				Solo se ve con "Ofrecer opcion de envio" prendido, y solo si la API manda la clave
				(`mostrar_ofrecer_envio_zipnova`, src/mixins/model_functions.js): contra una API sin la
				columna el interruptor se vería apagado mientras la tienda sigue ofreciendo Zipnova.
			*/
			text: 'Ofrecer envío por correo con Zipnova',
			key: 'ofrecer_envio_zipnova',
			type: 'checkbox',
			value: 1,
			v_if_function: 'mostrar_ofrecer_envio_zipnova',
			description: 'Requiere tener Zipnova conectado en ABM → Integraciones. Destildalo para ofrecer solo tus formas de envío propias.',
		},
		{
			/*
				Misión soporte-t190-m66 (ticket #190): para negocios que entregan los retiros en un
				depósito y no tienen local. Prendida, la ficha de cada producto de la tienda dice
				«Retirá gratis por nuestro depósito» en lugar de «Retirá gratis por el local». Viene
				apagada. Solo se ve si la API manda la clave (`mostrar_si_la_api_manda_la_clave`,
				src/mixins/model_functions.js): si el sistema se publica antes de correr la migración,
				la casilla se dibujaría apagada sin poder guardarse (la API ignora la clave sin columna).
			*/
			text: 'Mostrar «Retirá gratis por nuestro depósito» en la ficha del producto',
			key: 'leyenda_retiro_deposito',
			type: 'checkbox',
			v_if_function: 'mostrar_si_la_api_manda_la_clave',
			description: 'Para negocios que entregan los retiros en un depósito y no tienen local. Si se activa, la ficha de cada producto de la tienda dice «Retirá gratis por nuestro depósito» en lugar de «Retirá gratis por el local». Solo cambia ese texto de la ficha: el carrito y la pantalla de terminar la compra quedan igual. Si tu tienda no ofrece retiro, la ficha no muestra ninguna de las dos leyendas.',
		},
		{
			text: 'Mostrar boton "Comprar ahora" en la ficha del articulo',
			key: 'mostrar_comprar_ahora',
			type: 'checkbox',
			description: 'Si se activa, la ficha del articulo muestra el boton "Comprar ahora", que agrega el articulo al carrito y lleva directo a terminar la compra. Si se desactiva, solo aparece "Agregar al carrito" y el comprador puede seguir navegando.',
		},
		{
			text: 'Cliente envia whatsapp al negocio al finalizar pedido',
			key: 'enviar_whatsapp_al_terminar_pedido',
			type: 'checkbox',
		},
		{
			/*
				Misión carritos-ajuste-stock (25/11/2026): con el stock bajando (ventas del sistema o
				pedidos de otros compradores), los carritos abiertos pasan a la cantidad que todavía se
				puede comprar. Solo se ve si la API manda la clave: contra una API vieja la casilla
				se dibujaría apagada sin que la tienda respete esa elección.
			*/
			text: 'Ajustar los carritos cuando baja el stock',
			key: 'ajustar_carritos_por_stock',
			type: 'checkbox',
			v_if_function: 'mostrar_si_la_api_manda_la_clave',
			description: 'Si el stock baja por una venta o por un pedido confirmado, los carritos abiertos de tu tienda pasan a la cantidad que todavía se puede comprar y el comprador ve un aviso en ese producto. Cuando repongas, se le completa la cantidad original si dejó marcada esa opción. No se aplica a los productos que la tienda vende sin control de stock (por ejemplo con «Ignorar el stock en la Tienda»). Si la apagás, los carritos no se tocan y la disponibilidad la revisás al confirmar el pedido.',
		},
		{
			// Misión carritos-ajuste-stock: aviso en el carrito cuando otros carritos suman más que el stock.
			text: 'Avisar en el carrito que un producto puede agotarse',
			key: 'avisar_puede_agotarse',
			type: 'checkbox',
			v_if_function: 'mostrar_si_la_api_manda_la_clave',
			description: 'Si un producto del carrito también está en carritos de otros clientes y entre todos superan el stock, el comprador ve: «Este producto está en el carrito de otros clientes; si mandan su pedido antes, puede agotarse». No se muestra cuántos clientes ni cuántas unidades.',
		},

		/*
			El grupo "Login con Google" (google_login_enabled, google_client_id y
			google_client_secret) se sacó el 14/10/2026 (misión tiendas-demo-y-limpieza-tienda,
			pedido de Lucas): la tienda dejó de ofrecer el ingreso con Google. Las columnas quedan
			en online_configurations con su valor, porque una tienda vieja todavía las lee; y como
			el formulario manda el modelo entero (model/Index.vue::getModelToSend), guardar la
			configuración no las pisa.
		*/
		{
			group_title: 'Contactos de WhatsApp y redes sociales'
		},
		{
			text: 'WhatsApp para Consultas',
			key: 'whatsapp_consultations_phone',
			type: 'text',
			v_if_function: 'mostrar_contacto_whatsapp',
			description: 'Opcional. Número internacional con código de país (por ejemplo +54 9 11 2345 6789). Agrega el acceso Consultas en la tienda. Cargarlo no conecta ni activa un agente de IA.',
		},
		{
			text: 'WhatsApp para Hablar con un vendedor',
			key: 'whatsapp_seller_phone',
			type: 'text',
			v_if_function: 'mostrar_contacto_whatsapp',
			description: 'Opcional. Número internacional con código de país. Abre directamente el WhatsApp del vendedor. Si ambos contactos quedan vacíos, la tienda conserva el WhatsApp general del negocio. No cambia los avisos de pedidos ni las consultas de productos.',
		},
		{
			text: 'Instagram',
			key: 'instagram',
			type: 'text',
			value: '',
			show: true,
		},
		{
			text: 'Facebook',
			key: 'facebook',
			type: 'text',
			value: '',
			show: true,
		},

		{
			// Grupo nuevo: agrupa las notificaciones por mail relacionadas a pedidos y stock
			// (prompt 384). Va antes del grupo de la casilla SMTP propia porque el orden
			// natural es primero elegir que mails se mandan y despues desde que correo salen.
			group_title: 'Notificaciones por mail'
		},
		{
			text: 'Avisarme por mail cuando entra un pedido nuevo',
			key: 'notificar_pedido_al_negocio',
			type: 'checkbox',
			description: 'Cada vez que un cliente termina una compra en tu tienda online, te llega un mail con el detalle completo del pedido.',
		},
		{
			text: 'Correo donde recibir los avisos de pedidos',
			key: 'mail_notificacion_pedidos',
			type: 'text',
			description: 'Podes poner varios correos separados por coma. Si lo dejas vacio, el aviso se manda al correo de tu cuenta.',
		},
		{
			text: 'Enviarle al cliente un mail confirmando que realizo su pedido',
			key: 'notificar_pedido_al_cliente',
			type: 'checkbox',
			description: 'Cuando termina la compra, el cliente recibe un mail con el detalle de su pedido y los totales.',
		},
		{
			text: 'Avisar por mail cuando ingresa stock de un articulo esperado',
			key: 'avisar_ingreso_stock_por_mail',
			type: 'checkbox',
			description: 'Aplica a los clientes que tocaron "Avisarme cuando este disponible" en un articulo sin stock. Antes esto se configuraba en el servidor; ahora lo manejas vos desde aca.',
		},
		{
			// Misión carritos-ajuste-stock: mail al comprador cuando se le recorta o se le completa el carrito.
			text: 'Avisar por mail al comprador cuando se ajusta su carrito',
			key: 'avisar_ajuste_carrito_por_mail',
			type: 'checkbox',
			v_if_function: 'mostrar_si_la_api_manda_la_clave',
			description: 'Le llega un mail cuando le bajamos la cantidad de un producto por falta de stock y cuando se la completamos al reponer.',
		},

		{
			// Misión whatsapp-aviso-pedido (25/11/2026): grupo con la casilla del aviso de pedido nuevo por
			// WhatsApp. Sólo se ve con la extensión Agentes de IA (v_if_function de la casilla): ModelForm
			// oculta solo un grupo sin campos visibles.
			group_title: 'Avisos por WhatsApp'
		},
		{
			text: 'Recibir por WhatsApp el aviso de pedido nuevo de tu agente personal',
			key: 'notificar_pedido_por_whatsapp',
			type: 'checkbox',
			description: 'Cada pedido nuevo de la tienda te llega al WhatsApp de tu agente personal, con el número, el comprador, el total, la entrega, el pago y los artículos.',
			v_if_function: 'mostrar_aviso_pedido_por_whatsapp',
		},

		{
			group_title: 'Correo para notificaciones a clientes'
		},
		{
			text: 'Usar mi propio correo',
			key: 'mail_enabled',
			type: 'checkbox',
			// El group_title no soporta un texto propio en el renderer, por eso la aclaracion
			// general del grupo se muestra como description (popover) del primer campo.
			description: 'Este correo se usa para avisarle a tus clientes cuando entra stock de un articulo que estaban esperando, y para el resto de los avisos de la tienda. Si esta desactivado, los mails a tus clientes salen desde el correo del sistema.',
		},
		{
			text: 'Correo',
			key: 'mail_username',
			type: 'text',
			description: 'La casilla desde la que se envian los mails (ej: ventas@tunegocio.com.ar).',
		},
		{
			text: 'Contraseña',
			key: 'mail_password',
			type: 'password',
			description: 'Por seguridad no se muestra la contraseña guardada. Dejalo vacio si no queres cambiarla.',
		},
		{
			text: 'Servidor SMTP',
			key: 'mail_host',
			type: 'text',
			description: 'Ej: smtp.hostinger.com',
		},
		{
			text: 'Puerto',
			key: 'mail_port',
			type: 'number',
			description: 'Normalmente 587 (TLS) o 465 (SSL).',
		},
		{
			text: 'Encriptación',
			key: 'mail_encryption',
			type: 'select',
			options: [
				{ value: 'tls', text: 'TLS' },
				{ value: 'ssl', text: 'SSL' },
				{ value: '', text: 'Ninguna' },
			],
		},
		{
			text: 'Nombre del remitente',
			key: 'mail_from_name',
			type: 'text',
			description: 'Como ve tu cliente el remitente. Si lo dejas vacio, se usa el nombre de tu empresa.',
		},
		{
			text: 'Correo del remitente',
			key: 'mail_from_address',
			type: 'text',
			description: 'Si lo dejas vacio, se usa el mismo correo de arriba.',
		},

		{
			// Misión meta-campanas-agente (etapa E2, 14/12/2026): píxel de Meta y API de conversiones de la tienda.
			// Es de cada comercio: el id y el token los saca el dueño de su propio Administrador de eventos de Meta.
			// Arranca apagado; el dueño lo prende tildando «Mandar eventos a Meta».
			group_title: 'Píxel de Meta'
		},
		{
			text: 'Id del píxel de Meta',
			key: 'meta_pixel_id',
			type: 'text',
			description: 'Con el píxel, Meta sabe quién vio un producto, quién agregó algo al carrito y quién compró en tu tienda.',
			descripcion_visible: 'Sólo números (entre 8 y 20). Lo ves en el Administrador de eventos de Meta, en Orígenes de datos.',
		},
		{
			text: 'Mandar eventos a Meta',
			key: 'meta_eventos_activos',
			type: 'checkbox',
			description: 'Si lo destildas, la tienda deja de mandar eventos a Meta. El píxel y el token quedan guardados.',
		},
		{
			text: 'Token de la API de conversiones',
			key: 'meta_capi_token',
			type: 'password',
			description: 'Por seguridad no se muestra el token guardado. Dejalo vacio si no queres cambiarlo.',
			descripcion_visible: 'Sale del Administrador de eventos de Meta: elegí tu píxel, Configuración, API de conversiones y Generar token de acceso.',
		},
		{
			text: 'Código de eventos de prueba (opcional)',
			key: 'meta_capi_test_event_code',
			// De sólo escritura como el token (vive en una tabla aparte): no se muestra y el formulario avisa «ya hay uno» con
			// `has_meta_capi_test_event_code` (ModelForm.passwordPlaceholder).
			type: 'password',
			description: 'Por seguridad no se muestra el código guardado. Es el código de eventos de prueba (por ejemplo TEST12345): sólo para probar, Meta muestra los eventos en la pestaña Probar eventos y no los cuenta. Para borrarlo, guardá el campo vacio despues de tocarlo; dejalo como esta si no queres cambiarlo.',
		},
	],
	singular_model_name_spanish: 'Configuracion Online',
	plural_model_name_spanish: 'Configuraciones Online',
	create_model_name_spanish: 'Nueva',
	text_delete: 'la',
}
