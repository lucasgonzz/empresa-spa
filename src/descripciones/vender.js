/**
 * Descripciones de los controles del modulo Vender.
 *
 * Todo lo que dice `repercute` fue MEDIDO por diferencia con los circuitos e2e del
 * 31/8 al 1/9/2026 (`e2e/tests/circuito-*.spec.js`), no leido del codigo. Si una
 * afirmacion de aca deja de ser cierta, hay un spec que se pone en rojo.
 *
 * 🔴 Los textos de las entradas LOS LEE UN CLIENTE, asi que van con acentos y bien
 * escritos --a diferencia de los comentarios del codigo, que en este repo van sin--.
 *
 * Ver `descripciones/index.js` para la forma de una entrada y por que existe este archivo.
 */
export default {

	/* ---------------------------------------------------------------- armar la venta */

	'venta-sucursal': {
		titulo: 'Sucursal',
		que_hace: 'Elegís desde qué sucursal sale la mercadería de esta venta. Aparece cuando el negocio tiene dos o más sucursales; viene elegida la de tu usuario o la última que se usó en este equipo. Con una sola sucursal no aparece: la venta sale de esa sucursal.',
		repercute: [
			'El stock se descuenta del depósito de esta sucursal, no del total del negocio.',
		],
		requiere: 'Es obligatoria: sin sucursal elegida, la venta no se guarda y el sistema te avisa que falta.',
		nota_interna: 'Antes de la 4.3.56 guardar sin sucursal no hacía nada y no avisaba; desde la 4.3.56 frena con aviso.',
	},

	'venta-total': {
		titulo: 'Total de la venta',
		que_hace: 'Suma de los renglones, ya con el descuento o el recargo del método de pago aplicado.',
		repercute: [
			'Es el importe que se le debita a la cuenta corriente del cliente.',
			'Es el importe que entra a la caja cuando el cobro es en el momento.',
		],
	},

	'btn-guardar-venta': {
		titulo: 'Guardar la venta',
		que_hace: 'Confirma la venta y la registra.',
		repercute: [
			'Descuenta el stock de cada renglón, en el depósito de la sucursal elegida.',
			'Si hay cliente y no se omitió, deja el movimiento de deuda en su cuenta corriente.',
			'Si el método de pago tiene caja, entra la plata efectivamente cobrada —el total ya con descuento o recargo—, no el subtotal de la mercadería.',
		],
		requiere: 'Sucursal elegida, y cada artículo del buscador con su cantidad confirmada. Un artículo elegido al que le falta confirmar la cantidad frena el guardado.',
	},

	'venta-guardar-presupuesto': {
		titulo: 'Guardar como presupuesto',
		que_hace: 'Guarda la operación como presupuesto en vez de como venta.',
		repercute: [
			'NO toca el stock, NO toca la cuenta corriente y NO toca la caja. Un presupuesto no mueve nada hasta que se confirma.',
			'Al guardarlo, un cartel pregunta si el presupuesto pasa a la cuenta corriente del cliente. Si contestás que sí, al confirmarlo recién ahí nace la venta, baja el stock y aparece la deuda.',
			'Si contestás que no, se abre el reparto de métodos de pago (con sus descuentos, recargos, cuotas y cajas) y queda guardado con el presupuesto. El total del presupuesto incluye el ajuste de esos métodos de pago. Al confirmarlo nace la venta ya cobrada: baja el stock, entra la plata a las cajas elegidas y no queda deuda en la cuenta corriente.',
		],
		requiere: 'Un cliente elegido. Si el presupuesto va a cobrarse al confirmar, el reparto tiene que sumar el total y cada método de pago con caja necesita una caja abierta.',
	},

	'venta-omitir-cuenta-corriente': {
		titulo: 'Omitir cuenta corriente',
		que_hace: 'Guarda la venta sin dejar el movimiento en la cuenta del cliente.',
		repercute: [
			'La deuda no queda registrada: el saldo del cliente no se mueve.',
			'El stock se descuenta igual. Esto solo afecta la plata, no la mercadería.',
		],
	},

	/* ------------------------------------------------------------- metodos de pago */

	'venta-metodo-pago': {
		titulo: 'Método de pago',
		que_hace: 'Elegís con qué se cobra, y aplica el descuento o el recargo que ese método tenga configurado.',
		repercute: [
			'Cambia el total de la venta.',
			'El porcentaje aplicado queda guardado en la venta, no solo el importe final.',
			'La caja asociada al método recibe lo efectivamente cobrado.',
		],
	},

	'venta-caja': {
		titulo: 'Caja',
		que_hace: 'Elegís a qué caja entra la plata de este cobro.',
		requiere: 'Si el selector aparece vacío no es que falte cargar cajas: es que están CERRADAS. Una caja cerrada no se ofrece. Hay que abrirla desde el módulo de cajas.',
	},

	'venta-btn-metodos-pago': {
		titulo: 'Repartir en varios métodos de pago',
		que_hace: 'Abre el reparto del total entre varios métodos.',
		repercute: [
			'Quita el método de pago que estaba elegido y, con él, el descuento o recargo que ese método traía. Por eso el total a repartir puede no coincidir con el total que se veía recién: es correcto, el descuento se fue junto con el método.',
		],
	},

	'multipago-total-a-repartir': {
		titulo: 'Total a repartir',
		que_hace: 'El importe que hay que cubrir entre todas las filas del reparto.',
		repercute: [
			'Es el total SIN el descuento del método que se quitó al abrir el reparto.',
		],
	},

	'pago-cc-total-a-repartir': {
		titulo: 'Total a repartir',
		que_hace: 'Lo que falta pagar de la deuda que elegiste (por ejemplo, una venta) o, si elegiste varios movimientos, la suma de lo que falta pagar de todos. Lo que cargues en las filas de métodos de pago se compara contra este importe.',
		repercute: [
			'Con "Completar", cada fila se llena con lo que todavía no está repartido.',
			'Si repartís menos, esa deuda queda "pagándose" por lo que falta. Con varios movimientos elegidos se van saldando del más viejo al más nuevo hasta donde alcance el pago.',
			'Si repartís más, primero se saldan las deudas elegidas y el resto se aplica a las demás deudas pendientes de la cuenta, de la más vieja a la más nueva. Si no hay otras deudas, queda como saldo a favor.',
		],
		requiere: 'Solo aparece cuando abrís el pago con "Registrar pago para …", es decir, con una o varias deudas elegidas. Con "Registrar pago" a secas no hay un total contra el cual repartir.',
		nota_interna: 'Reusa TotalRepartir.vue (el mismo de Vender) con otro testid A PROPOSITO: la entrada de Vender, multipago-total-a-repartir, habla del descuento del método que se quitó al abrir el reparto, y en un pago de cuenta corriente no hay ningún descuento. El sobrante acá es solo informativo y NO bloquea el pago, a diferencia de Vender, donde "Listo" exige cerrar el reparto: la API acepta pagar de menos (el débito queda en estado pagandose) y de más (sigue con los demás débitos pendientes, de la más vieja a la más nueva). Todo eso está LEÍDO en CurrentAcountPagoHelper (procesarPago y setSinPagar), NO medido por diferencia con un circuito e2e: ningún spec lo custodia. El total sale de to_pay (debe - pagandose) o, con 2 o más movimientos elegidos (to_pay_list), de la suma de esos saldos a centavos: la misma cuenta que hace BtnPagoNotaCredito.setToPay() y la API.',
	},

	'metodos-de-pago-sucursal': {
		titulo: 'Sucursal de las cajas',
		que_hace: 'Elige de qué sucursal son las cajas que se ofrecen en cada fila del pago.',
		repercute: [
			'Solo cambia las cajas de ESTE modal. La sucursal de Vender —la que define el depósito de stock de la venta— queda como estaba.',
			'Si la caja que ya habías elegido no existe en la sucursal nueva, se reemplaza por la caja por defecto de esa sucursal, o queda sin elegir.',
		],
		requiere: 'Vuelve sola a la sucursal de Vender cada vez que se abre el modal.',
	},

	'pago-monto-*': {
		titulo: 'Monto de esta fila',
		que_hace: 'Cuánto se cobra con este método de pago.',
		repercute: [
			'En Vender, la suma de todas las filas tiene que dar el total a repartir, o el reparto no se puede cerrar.',
			'En el pago de una cuenta corriente la suma es lo que se cobra: si elegiste una venta (o varios movimientos), puede ser menos o más que su total a repartir.',
		],
		requiere: 'Cargalo ANTES de elegir la caja: el selector de caja de una fila no se dibuja hasta que la fila tiene monto.',
	},

	'pago-caja-*': {
		titulo: 'Caja de esta fila',
		que_hace: 'A qué caja entra la parte cobrada con este método.',
		repercute: [
			'Cada fila deposita en SU caja. Repartir entre dos métodos con cajas distintas mueve las dos, cada una por su parte.',
		],
		requiere: 'Aparece recién cuando la fila tiene un monto cargado.',
	},

	'venta-multipago-calcular': {
		titulo: 'Calcular el reparto',
		que_hace: 'Reparte el total entre las filas cargadas.',
		repercute: [
			'Pisa los montos que hubiera escritos a mano en las filas.',
		],
	},

	'venta-multipago-listo': {
		titulo: 'Confirmar el reparto',
		que_hace: 'Cierra el reparto y vuelve a la venta con los métodos ya asignados.',
		requiere: 'La suma de las filas tiene que igualar el total a repartir. Se comparan los dos importes redondeados al centavo, así que un resto de fracciones de centavo —el que deja repartir un total que no es divisible exacto— no lo frena.',
		nota_interna: 'Ese redondeo es el arreglo del 1/9/2026. Antes se truncaba, y un resto de 1e-12 se convertia en un centavo de diferencia que frenaba el reparto mostrando los dos totales iguales en pantalla. Lo cubre circuito-multipago.spec.js, que tipea todos los montos a mano justamente para pasar por este camino.',
	},

	/* ------------------------------------------------------------------ devoluciones */

	'devolucion-num-venta': {
		titulo: 'Número de venta',
		que_hace: 'Trae los renglones de una venta ya hecha, buscándola por su NÚMERO.',
		requiere: 'Se busca por número de venta, no por cliente ni por fecha. Se confirma con Enter.',
	},

	'devolucion-btn-marcar-todo': {
		titulo: 'Marcar todo devuelto',
		que_hace: 'Llena cada renglón con la cantidad completa que se había vendido.',
		repercute: [
			'Es para una devolución total. Para devolver una parte, se carga renglón por renglón.',
		],
	},

	'devolucion-item-devueltas-*': {
		titulo: 'Unidades devueltas',
		que_hace: 'Cuántas unidades de este renglón vuelven.',
		repercute: [
			'El total de la devolución es el de la mercadería devuelta, no el de la venta. Devolver la mitad de cada renglón da la mitad del total.',
		],
	},

	'devolucion-regresar-stock': {
		titulo: 'Regresar stock',
		que_hace: 'Devuelve las unidades al inventario.',
		repercute: [
			'Al tildarlo aparece el selector de depósito: hay que decir a cuál entran.',
			'Sin esto, la mercadería vuelve físicamente pero el sistema la sigue contando como vendida.',
		],
	},

	'devolucion-generar-cuenta-corriente': {
		titulo: 'Generar cuenta corriente',
		que_hace: 'Deja el crédito a favor del cliente en su cuenta.',
		repercute: [
			'Baja el saldo que el cliente debe, por el total de la devolución.',
		],
	},

	'devolucion-facturar-nota-credito-*': {
		titulo: 'Facturar la nota de crédito',
		que_hace: 'Emite la nota de crédito ante ARCA sobre la factura elegida.',
		repercute: [
			'Si ARCA la rechaza NO se guarda nada: el stock no vuelve y el crédito no se genera. La devolución entera se cancela junto con el comprobante.',
		],
		requiere: 'La opción solo aparece si la venta tiene una factura con CAE. Sin factura autorizada no hay sobre qué emitir, y que no esté es correcto.',
		nota_interna: 'El IVA de la nota de credito se persiste y baja el saldo de Posicion Fiscal desde el 1/9/2026, en un renglon propio debajo del IVA debito (no restandolo del debito). Las notas emitidas ANTES de esa fecha no tienen el dato: las recupera el comando SetIvaNotasCredito, y mientras falten el reporte lo avisa solo. Este era el defecto que reporto el circuito e2e y ya esta cerrado.',
	},

	/* --------------------------------------------------------- editar, cobrar, borrar */

	'btn-actualizar-venta': {
		titulo: 'Actualizar la venta',
		que_hace: 'Guarda los cambios de una venta ya confirmada.',
		repercute: [
			'Recalcula el total y ajusta el stock por la diferencia de cada renglón: subir una cantidad descuenta solo lo que se agregó, bajarla devuelve la diferencia, y quitar un renglón devuelve todas sus unidades.',
			'Los renglones que no se tocan conservan el precio con el que se vendieron, aunque el precio del artículo haya cambiado desde entonces: editar la venta no le cambia la plata a lo ya vendido.',
			'Rehace el movimiento de cuenta corriente de esta venta: el movimiento viejo se reemplaza por uno nuevo.',
		],
		nota_interna: 'El ajuste por diferencia y el precio congelado estan medidos por tests/Feature/Sales/16_Actualizar_venta_stock_y_precio_congelado_Test.php (exploracion 1/9/2026).',
	},

	'btn-abrir-actualizar-precios': {
		titulo: 'Actualizar precios de la venta',
		que_hace: 'Abre la comparación entre el precio con el que se vendió cada renglón y el precio actual del artículo, para traer la venta a los precios de hoy.',
		repercute: [
			'Cada renglón marca si su precio subió, bajó o quedó igual desde que se vendió.',
			'El precio nuevo que propone es el precio actual del artículo, y se puede corregir a mano antes de confirmar.',
		],
		nota_interna: 'Flujo de DOS pasos, aclarado por Lucas el 2/9/2026: confirmar el modal escribe los precios de los renglones y carga la venta en Vender; el total y la cuenta corriente se recalculan recien al guardar en Vender. Ventana reportada: el paso 1 PERSISTE, asi que abandonar en Vender sin guardar deja la venta con renglones nuevos y total/deuda viejos. Lo fija tests/Feature/Sales/16_..._Test.php::actualizar_precios_de_la_venta_persiste_renglones_sin_recalcular_total_ni_deuda.',
	},

	'btn-confirmar-actualizar-precios': {
		titulo: 'Confirmar los precios nuevos',
		que_hace: 'Escribe en la venta los precios cargados en la tabla y la abre en Vender para el guardado final.',
		repercute: [
			'Cada renglón queda con su precio nuevo desde este momento.',
			'El total de la venta y la cuenta corriente del cliente se actualizan recién al apretar Guardar en Vender: ese guardado es el que cierra el cambio.',
			'El stock no se mueve: esto cambia precios, no cantidades.',
		],
		requiere: 'Completar el guardado en Vender. Si se cierra Vender sin guardar, los renglones ya quedaron con el precio nuevo pero el total y la deuda del cliente siguen siendo los de antes.',
		nota_interna: 'Ver la nota de btn-abrir-actualizar-precios. El requiere describe la ventana medida el 1/9/2026 y confirmada como diseno de dos pasos por Lucas el 2/9.',
	},

	'btn-registrar-pago': {
		titulo: 'Registrar el pago',
		que_hace: 'Cobra contra la cuenta corriente del cliente. Si elegiste uno o varios movimientos de la lista (por ejemplo, cuatro ventas), dice "Registrar pago para …" y el pago se imputa a esos.',
		repercute: [
			'Baja el saldo acumulado del cliente por el importe cobrado.',
			'La plata entra a la caja elegida.',
			'Con varios movimientos elegidos, el monto se precarga con la suma de lo que falta pagar de todos, y el pago los salda del más viejo al más nuevo.',
		],
		requiere: 'Para pagar varios movimientos a la vez, todos tienen que ser deudas pendientes (venta o nota de débito sin pagar, o a medio pagar). Si entre los elegidos hay un pago, una nota de crédito o algo ya pagado, el botón vuelve a "Registrar pago" a secas.',
	},

	'btn-eliminar-sale': {
		titulo: 'Eliminar esta venta',
		que_hace: 'Borra la venta abierta, y solo esa. Antes abre un modal que pide el motivo de la baja (uno de la lista, uno nuevo o escrito a mano) y confirma.',
		repercute: [
			'Devuelve al stock lo que la venta había descontado.',
			'Si es de un cliente, saca la venta de su cuenta corriente y le recalcula el saldo. Lo que ya había pagado de esa venta, y las notas de crédito de sus devoluciones, le quedan en la cuenta.',
			'Las comisiones de vendedor que generó se borran solo si la venta es de un cliente.',
			'El motivo queda guardado con la venta, junto con quién y cuándo la eliminó, y aparece en Reportes → Estado de Resultados → Ventas eliminadas.',
			'Si se cobró con caja, la confirmación trae tildado "Compensar caja": así sale de la caja la plata que había entrado. Sin tildar, la plata queda en la caja.',
			'Si el cliente ganó o usó puntos con esta venta, se le sacan los que ganó y se le devuelven los que usó.',
			'La venta va a la papelera, desde donde el dueño de la cuenta la puede restaurar. Si al borrarla se compensó la caja, al restaurarla esa plata no vuelve a entrar.',
		],
		requiere: 'Para compensar la caja, las cajas por las que entró la plata tienen que estar abiertas: con alguna cerrada, la venta no se borra.',
		nota_interna: 'El boton es BtnDelete.vue (borrado individual). Desde la mision ventas-eliminadas-y-devoluciones (diciembre 2026) abre el modal eliminar-venta-con-motivo (SaleModal solo_emitir_delete) en vez del confirm generico. Hasta el 5/10/2026 caia en el comodin btn-eliminar-* con el texto del borrado masivo, que le decia al operador "NO compensa la caja": lo contrario de este camino. El stock y la caja (1 y 4) estan medidos por e2e/tests/circuito-venta-contado.spec.js ("borrar la venta devuelve el stock y saca la plata de la caja"); el resto esta LEIDO en el codigo, no medido por diferencia como el resto de este archivo: SaleController::destroy (422 con cajas cerradas) y DeleteSaleHelper::ejecutar_baja (cuenta corriente salvo nota de credito de ARCA, comisiones solo con cliente, PuntosCanjeHelper::deshacer y PuntosAcumulacionHelper::revertir_venta, soft delete), PapeleraController::restaurar, SaleModal.vue (el checkbox de caja sale solo si la venta tiene metodos de pago; el boton no aparece si la venta tiene factura) y Confirm.vue (tildado por defecto). La mision venta-facturada-no-se-borra (empresa-api, en curso al 5/10/2026, sin mergear) agregaria el rechazo del borrado de una venta facturada del lado de la API. SaleHelper::deleteCurrentAcountFromSale borra solo el debito (whereNull haber) y libera los pagos dirigidos (to_pay_id), que quedan en la cuenta; deleteSellerCommissionsFromSale esta dentro del if de client_id; RestoreSaleFromPapeleraHelper rehace stock, compras, cuenta corriente, comisiones y puntos pero NO la caja. El caso del articulo con stock global quedo cerrado el 5/9/2026 (ver la nota de confirm-compensar-caja).',
	},

	'confirm-compensar-caja': {
		titulo: 'Compensar la caja',
		que_hace: 'Al borrar una venta, decide si además sale de la caja la plata que había entrado.',
		repercute: [
			'Tildado, la caja vuelve al saldo que tenía antes de la venta.',
			'Sin tildar, el stock vuelve igual pero la plata QUEDA en la caja. Es la opción correcta solo si esa plata ya se justificó por otro lado.',
		],
		nota_interna: 'El defecto del stock global (borrar la venta de un articulo sin depositos le pisaba el stock: de 19 podia quedar 1) se cerro en la auditoria de stock del 5/9/2026: DeleteSaleHelper::regresar_stock solo repone por deposito si el articulo tiene depositos. Lo fija tests/Feature/Sales/17_Actualizar_venta_stock_y_precio_congelado_Test.php::borrar_la_venta_de_un_articulo_con_stock_global_repone_el_stock.',
	},

	'motivo-eliminacion-otro': {
		titulo: 'Otro motivo',
		que_hace: 'Al eliminar una venta, te deja escribir con tus palabras por qué la eliminás, en vez de elegir uno de la lista.',
		repercute: [
			'El texto queda guardado con la venta y se ve en el historial de eliminaciones y en la lista de ventas eliminadas de Reportes.',
		],
		requiere: 'Si elegís "Otro motivo" tenés que escribir algo: con el cuadro vacío no se habilita Eliminar venta.',
	},

	'motivo-eliminacion-texto': {
		titulo: 'Motivo escrito a mano',
		que_hace: 'Cuadro de texto (hasta 255 caracteres) para explicar por qué se elimina la venta.',
		repercute: [
			'Es lo que después se lee en Reportes → Ventas eliminadas y en el historial de la venta.',
		],
	},

	'motivo-eliminacion-nuevo': {
		titulo: '+ Nuevo motivo',
		que_hace: 'Crea un motivo nuevo para la lista, sin salir del modal de eliminar, y lo deja elegido.',
		repercute: [
			'El motivo queda disponible para las próximas bajas y se puede editar o borrar desde ABM → Ventas → Motivos de eliminación de ventas.',
		],
	},

	'btn-confirmar-delete-sale': {
		titulo: 'Eliminar venta (confirmar)',
		que_hace: 'Confirma la eliminación de la venta con el motivo elegido.',
		repercute: [
			'Hace lo mismo que el botón Eliminar de la venta (stock, cuenta corriente, comisiones, puntos y, si está tildado, la caja) y guarda el motivo.',
		],
		requiere: 'Hay que elegir un motivo de la lista, o "Otro motivo" con un texto escrito.',
	},

	'badge-devoluciones': {
		titulo: 'Devoluciones de la venta',
		que_hace: 'Cartel amarillo en la fila de la venta: indica que tuvo devoluciones y cuántas.',
		repercute: [
			'Al abrir la venta, el grupo Devoluciones muestra cada nota de crédito con los artículos devueltos y permite imprimirla.',
		],
	},
}
