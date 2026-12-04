/**
 * Lógica pura de "Fórmulas y producción" (extensión `formulas_produccion`).
 *
 * Acá vive todo lo que no necesita Vue ni la red, para poder probarlo con `node --test`
 * (tests/formulas-produccion.test.cjs):
 * - qué unidades de fórmula se ofrecen según la magnitud de la unidad del insumo,
 * - formato de cantidades y de plata,
 * - armado de los cuerpos que pide la API (fórmula y orden de producción),
 * - lectura tolerante de lo que contesta la API (los nombres de campo se leen en un solo lugar),
 * - textos de avisos, faltantes y errores de la vista previa de una orden.
 *
 * Contrato con empresa-api: tests/Feature/FormulasProduccion/FormulasProduccionTestCase.php.
 */

/**
 * Unidades en las que se puede cargar la cantidad de un insumo en una fórmula. Es la misma lista
 * fija que usa la API (FormulaUnitHelper::UNITS). `same` quiere decir "la misma unidad en la que
 * el insumo está cargado en stock".
 */
export const UNIDADES_DE_FORMULA = [
	{ key: 'mg', texto: 'mg', magnitud: 'mass' },
	{ key: 'g', texto: 'g', magnitud: 'mass' },
	{ key: 'kg', texto: 'kg', magnitud: 'mass' },
	{ key: 'ml', texto: 'ml', magnitud: 'volume' },
	{ key: 'cc', texto: 'cc', magnitud: 'volume' },
	{ key: 'l', texto: 'l', magnitud: 'volume' },
	{ key: 'cm', texto: 'cm', magnitud: 'length' },
	{ key: 'm', texto: 'm', magnitud: 'length' },
	{ key: 'same', texto: 'Igual que el insumo', magnitud: null },
]

/** Clave de la unidad "igual que el insumo". */
export const UNIDAD_IGUAL_QUE_EL_INSUMO = 'same'

/**
 * Nombres con los que un negocio suele cargar sus unidades de medida, para saber la magnitud
 * cuando la API todavía no manda la columna `magnitude` (por ejemplo, antes de correr el seeder
 * de magnitudes). La comparación es sin mayúsculas ni tildes.
 */
const MAGNITUD_POR_NOMBRE = {
	kilo: 'mass', kilos: 'mass', kg: 'mass', kilogramo: 'mass', kilogramos: 'mass',
	gramo: 'mass', gramos: 'mass', gr: 'mass', g: 'mass',
	litro: 'volume', litros: 'volume', lt: 'volume', lts: 'volume', l: 'volume',
	mililitro: 'volume', mililitros: 'volume', ml: 'volume',
	centimetro: 'length', centimetros: 'length', cm: 'length',
	metro: 'length', metros: 'length', mt: 'length', mts: 'length', m: 'length',
	unidad: 'unit', unidades: 'unit', un: 'unit', u: 'unit',
}

/**
 * Pasa un texto a minúsculas y sin tildes.
 *
 * @param {String} texto
 * @returns {String}
 */
function sin_tildes(texto) {
	return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
}

/**
 * Magnitud física de una unidad de medida del negocio.
 *
 * Primero lee la columna `magnitude` que manda la API; si no viene, la deduce del nombre.
 *
 * @param {Object|null} unidad_medida Fila de `unidad_medidas` ({ name, magnitude }).
 * @returns {String|null} 'mass' | 'volume' | 'length' | 'unit' | null (no se puede convertir).
 */
export function magnitud_de_unidad_medida(unidad_medida) {
	if (!unidad_medida) {
		return null
	}
	if (unidad_medida.magnitude) {
		return String(unidad_medida.magnitude)
	}
	let deducida = MAGNITUD_POR_NOMBRE[sin_tildes(unidad_medida.name)]
	return deducida ? deducida : null
}

/**
 * Unidades de fórmula que se pueden elegir para un insumo según la magnitud de su unidad.
 *
 * Una unidad de peso admite mg/g/kg; una de volumen, ml/cc/l; una de longitud, cm/m. Cualquier
 * otra (unidad, rollo, par) o una sin magnitud conocida solo admite "igual que el insumo".
 *
 * @param {String|null} magnitud Resultado de `magnitud_de_unidad_medida`.
 * @returns {Array} Subconjunto de UNIDADES_DE_FORMULA.
 */
export function unidades_para_magnitud(magnitud) {
	let permitidas = []
	UNIDADES_DE_FORMULA.forEach(function(unidad) {
		if (unidad.key == UNIDAD_IGUAL_QUE_EL_INSUMO) {
			permitidas.push(unidad)
		} else if (magnitud && unidad.magnitud == magnitud) {
			permitidas.push(unidad)
		}
	})
	return permitidas
}

/**
 * Unidad con la que arranca un insumo recién agregado a la fórmula: la más cómoda de la magnitud
 * (gramos, mililitros, centímetros) o "igual que el insumo" si no hay conversión posible.
 *
 * @param {String|null} magnitud
 * @returns {String} Clave de unidad.
 */
export function unidad_inicial_para_magnitud(magnitud) {
	if (magnitud == 'mass') {
		return 'g'
	}
	if (magnitud == 'volume') {
		return 'ml'
	}
	if (magnitud == 'length') {
		return 'cm'
	}
	return UNIDAD_IGUAL_QUE_EL_INSUMO
}

/**
 * ¿La unidad de la fórmula sigue siendo válida para esa magnitud? Sirve para detectar un insumo
 * cuya unidad quedó incompatible.
 *
 * @param {String} unidad Clave de unidad de fórmula.
 * @param {String|null} magnitud Magnitud del insumo.
 * @returns {Boolean}
 */
export function unidad_es_valida_para(unidad, magnitud) {
	return unidades_para_magnitud(magnitud).some(function(permitida) {
		return permitida.key == unidad
	})
}

/**
 * Texto corto de una unidad de fórmula ('same' se muestra con el nombre de la unidad del insumo).
 *
 * @param {String} unidad Clave de unidad de fórmula.
 * @param {String} nombre_unidad_del_insumo Nombre de la unidad del insumo en stock ('Litro').
 * @returns {String}
 */
export function texto_de_unidad(unidad, nombre_unidad_del_insumo) {
	if (unidad == UNIDAD_IGUAL_QUE_EL_INSUMO) {
		return nombre_unidad_del_insumo ? String(nombre_unidad_del_insumo).toLowerCase() : 'unid.'
	}
	return unidad ? String(unidad) : ''
}

/**
 * Pasa un número a texto con coma decimal y punto de miles.
 *
 * @param {Number|String|null} valor Valor crudo (la API manda strings con punto decimal).
 * @param {Number} minimo_de_decimales Decimales que siempre se muestran.
 * @param {Number} maximo_de_decimales Decimales máximos; lo que sobra se redondea.
 * @returns {String} '' si no hay un número.
 */
export function formatear_numero(valor, minimo_de_decimales, maximo_de_decimales) {
	if (valor === null || valor === undefined || valor === '') {
		return ''
	}
	let numero = Number(valor)
	if (!isFinite(numero)) {
		return ''
	}
	let minimo = minimo_de_decimales === undefined ? 0 : minimo_de_decimales
	let maximo = maximo_de_decimales === undefined ? 4 : maximo_de_decimales
	/* Se redondea al máximo y se le sacan los ceros de más, hasta el mínimo pedido. */
	let texto = numero.toFixed(maximo)
	let partes = texto.split('.')
	let decimales = partes.length > 1 ? partes[1] : ''
	while (decimales.length > minimo && decimales.charAt(decimales.length - 1) == '0') {
		decimales = decimales.substring(0, decimales.length - 1)
	}
	let entera = partes[0]
	let negativo = entera.charAt(0) == '-'
	if (negativo) {
		entera = entera.substring(1)
	}
	entera = entera.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
	return (negativo ? '-' : '') + entera + (decimales.length ? ',' + decimales : '')
}

/**
 * Cantidad con su unidad: "0,50 l", "0,0075 kg". Muestra como mínimo 2 decimales y como máximo 4.
 *
 * @param {Number|String|null} valor
 * @param {String} unidad Texto de la unidad (puede ir vacío).
 * @returns {String}
 */
export function formatear_cantidad(valor, unidad) {
	let numero = formatear_numero(valor, 2, 4)
	if (numero === '') {
		return ''
	}
	return unidad ? numero + ' ' + unidad : numero
}

/**
 * Importe en pesos con dos decimales: "$ 2.659,25".
 *
 * @param {Number|String|null} valor
 * @returns {String} '' si no hay valor.
 */
export function formatear_plata(valor) {
	let numero = formatear_numero(valor, 2, 2)
	return numero === '' ? '' : '$ ' + numero
}

/**
 * Pasa un 'YYYY-MM-DD' (o un datetime ISO) a 'DD/MM/YYYY'. Vacío si no hay fecha válida.
 *
 * @param {String|null} fecha
 * @returns {String}
 */
export function fecha_corta(fecha) {
	if (!fecha) {
		return ''
	}
	let coincidencia = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha))
	if (!coincidencia) {
		return ''
	}
	return coincidencia[3] + '/' + coincidencia[2] + '/' + coincidencia[1]
}

/**
 * Convierte lo que se escribe en un campo numérico (puede traer coma) en número.
 *
 * @param {String|Number} valor
 * @returns {Number} NaN si no se puede leer.
 */
export function leer_numero(valor) {
	if (typeof valor == 'number') {
		return valor
	}
	let texto = String(valor === null || valor === undefined ? '' : valor).trim().replace(',', '.')
	return texto === '' ? NaN : Number(texto)
}

/**
 * Cuerpo de `POST api/formulas`, `PUT api/formulas/{id}` y `POST api/formulas/preview-cost`.
 *
 * @param {Object} formulario { article_id, yield_amount, waste_percentage, fixed_cost_percentage,
 *        inputs: [{ article_id, formula_amount, formula_unit }] }
 * @returns {Object} Cuerpo listo para enviar.
 */
export function armar_payload_formula(formulario) {
	let insumos = []
	;(formulario.inputs || []).forEach(function(insumo) {
		insumos.push({
			article_id: insumo.article_id,
			formula_amount: leer_numero(insumo.formula_amount),
			formula_unit: insumo.formula_unit || UNIDAD_IGUAL_QUE_EL_INSUMO,
		})
	})
	return {
		article_id: formulario.article_id,
		yield_amount: leer_numero(formulario.yield_amount),
		waste_percentage: isNaN(leer_numero(formulario.waste_percentage)) ? 0 : leer_numero(formulario.waste_percentage),
		fixed_cost_percentage: isNaN(leer_numero(formulario.fixed_cost_percentage)) ? 0 : leer_numero(formulario.fixed_cost_percentage),
		/* Producción desde pedidos (a2b): costo automático del producto y margen mínimo (vacío = sin mínimo). */
		cost_follows_formula: formulario.cost_follows_formula ? 1 : 0,
		min_margin_percentage: isNaN(leer_numero(formulario.min_margin_percentage)) ? null : leer_numero(formulario.min_margin_percentage),
		inputs: insumos,
	}
}

/**
 * Problemas que se pueden detectar sin ir a la API antes de guardar una fórmula.
 *
 * @param {Object} formulario El mismo que recibe `armar_payload_formula`.
 * @returns {Array} Textos; vacío si está todo bien.
 */
export function problemas_de_la_formula(formulario) {
	let problemas = []
	if (!formulario.article_id) {
		problemas.push('Elegí el producto que se fabrica con esta fórmula.')
	}
	let rinde = leer_numero(formulario.yield_amount)
	if (isNaN(rinde) || rinde <= 0) {
		problemas.push('Indicá cuántas unidades rinde cada tanda.')
	}
	let merma = leer_numero(formulario.waste_percentage)
	if (!isNaN(merma) && (merma < 0 || merma >= 100)) {
		problemas.push('La merma tiene que estar entre 0 y 99,99 %.')
	}
	let insumos = formulario.inputs || []
	if (!insumos.length) {
		problemas.push('Agregá al menos un insumo.')
	}
	insumos.forEach(function(insumo) {
		let cantidad = leer_numero(insumo.formula_amount)
		if (isNaN(cantidad) || cantidad <= 0) {
			problemas.push('Indicá la cantidad de ' + (insumo.name || 'cada insumo') + '.')
		}
	})
	return problemas
}

/**
 * Genera el identificador que evita duplicar una orden si se aprieta dos veces "Confirmar".
 * Se genera una vez por apertura del formulario. La API lo guarda en una columna de 40 caracteres.
 *
 * @returns {String} 'ord-' + 30 caracteres alfanuméricos.
 */
export function generar_client_token() {
	let alfabeto = 'abcdefghijklmnopqrstuvwxyz0123456789'
	let token = 'ord-'
	for (let i = 0; i < 30; i++) {
		token += alfabeto.charAt(Math.floor(Math.random() * alfabeto.length))
	}
	return token
}

/**
 * Cuerpo de `POST api/production-runs/preview` y `POST api/production-runs`.
 *
 * Las claves vacías no se mandan: la API completa sus valores por defecto (depósito principal,
 * fecha de hoy, código de lote autogenerado, vencimiento según la vida útil).
 *
 * @param {Object} orden { recipe_id, amount, address_id, to_address_id, production_date, lot_code,
 *        expiration_date, obtained_amount, allow_missing_stock }
 * @param {Object} lotes_elegidos Mapa { article_id: article_lot_id } (vacío o 0 = automático).
 * @param {String} client_token Identificador de esta apertura del formulario.
 * @returns {Object} Cuerpo listo para enviar.
 */
export function armar_payload_orden(orden, lotes_elegidos, client_token) {
	let payload = {
		recipe_id: orden.recipe_id,
		amount: leer_numero(orden.amount),
		inputs: [],
		allow_missing_stock: orden.allow_missing_stock ? true : false,
		client_token: client_token,
	}
	;['address_id', 'to_address_id', 'production_date', 'lot_code', 'expiration_date'].forEach(function(clave) {
		if (orden[clave]) {
			payload[clave] = orden[clave]
		}
	})
	/* Producir una orden planificada desde pedidos: la API actualiza esa misma orden. */
	if (orden.planned_run_id) {
		payload.planned_run_id = orden.planned_run_id
	}
	let obtenida = leer_numero(orden.obtained_amount)
	if (!isNaN(obtenida) && obtenida > 0) {
		payload.obtained_amount = obtenida
	}
	Object.keys(lotes_elegidos || {}).forEach(function(article_id) {
		let lote = lotes_elegidos[article_id]
		if (lote) {
			payload.inputs.push({ article_id: Number(article_id), article_lot_id: lote })
		}
	})
	return payload
}

/**
 * Lee una línea de insumo de la vista previa tal como la manda la API.
 *
 * @param {Object} fila { article_id, formula_amount, formula_unit, exact_amount, amount, lots, shortage, cost }
 * @param {Object} articulos Mapa { article_id: { name, unit_name } } para poner nombre y unidad.
 * @returns {Object} Línea lista para mostrar.
 */
export function normalizar_insumo_de_vista_previa(fila, articulos) {
	let articulo = (articulos && articulos[fila.article_id]) || {}
	let lotes = []
	;(fila.lots || []).forEach(function(lote) {
		lotes.push({
			article_lot_id: lote.article_lot_id,
			code: lote.code || '',
			expiration_date: lote.expiration_date || null,
			amount: Number(lote.amount || 0),
		})
	})
	/* Lotes con saldo en el depósito de la orden, para elegir uno a mano (los calcula la API). */
	let opciones_de_lote = []
	;(fila.lot_options || []).forEach(function(opcion) {
		opciones_de_lote.push({
			id: opcion.article_lot_id,
			code: opcion.code || 'Sin identificar',
			expiration_date: opcion.expiration_date || null,
			saldo: Number(opcion.balance || 0),
		})
	})
	return {
		article_id: fila.article_id,
		name: fila.article_name || fila.name || articulo.name || ('Artículo ' + fila.article_id),
		unit_name: articulo.unit_name || '',
		medida: articulo.medida,
		stock_unit: fila.stock_unit || '',
		stock_equivalent: fila.stock_equivalent === undefined ? null : fila.stock_equivalent,
		shortage_equivalent: fila.shortage_equivalent === undefined ? null : fila.shortage_equivalent,
		lot_options: opciones_de_lote,
		formula_amount: fila.formula_amount,
		formula_unit: fila.formula_unit,
		exact_amount: fila.exact_amount === undefined ? null : Number(fila.exact_amount),
		amount: Number(fila.amount || 0),
		lots: lotes,
		shortage: Number(fila.shortage || 0),
		cost: fila.cost === undefined || fila.cost === null ? null : Number(fila.cost),
	}
}

/**
 * Lee la respuesta de `POST api/production-runs/preview`.
 *
 * @param {Object} datos Respuesta de la API.
 * @param {Object} articulos Mapa { article_id: { name, unit_name } } de los insumos de la fórmula.
 * @returns {Object} Vista previa lista para mostrar.
 */
export function normalizar_vista_previa(datos, articulos) {
	let insumos = []
	;(datos.inputs || []).forEach(function(fila) {
		insumos.push(normalizar_insumo_de_vista_previa(fila, articulos))
	})
	return {
		tandas: datos.tandas === undefined ? null : Number(datos.tandas),
		inputs: insumos,
		materials_cost: Number(datos.materials_cost || 0),
		total_cost: Number(datos.total_cost || 0),
		unit_cost: Number(datos.unit_cost || 0),
		lot_code: datos.lot_code || '',
		expiration_date: datos.expiration_date || '',
		warnings: Array.isArray(datos.warnings) ? datos.warnings : [],
		errors: Array.isArray(datos.errors) ? datos.errors : [],
	}
}

/**
 * Cantidad de un insumo con la etiqueta de su unidad de stock y, si el insumo se compra por bulto,
 * su equivalencia entre paréntesis: "0,03 bolsa (25 kg) (0,80 kg)".
 *
 * Usa lo que manda la API (`stock_unit` y `stock_equivalent`); si no viene, arma la etiqueta con el
 * nombre de la unidad y calcula la equivalencia con `medida` (contenido de un bulto).
 *
 * @param {Number|String} valor Cantidad en unidad de stock.
 * @param {Object} datos { stock_unit, stock_equivalent, unit_name, medida }.
 *        `stock_equivalent` puede ser un texto ("0,80 kg") o { amount, unit }.
 * @returns {String}
 */
export function cantidad_con_etiqueta(valor, datos) {
	let info = datos || {}
	let nombre = info.unit_name ? String(info.unit_name).toLowerCase() : ''
	let etiqueta = info.stock_unit ? String(info.stock_unit) : nombre
	let texto = formatear_cantidad(valor, etiqueta)
	if (texto === '') {
		return ''
	}
	let equivalencia = ''
	let eq = info.stock_equivalent
	if (typeof eq == 'string' && eq !== '') {
		equivalencia = eq
	} else if (eq && typeof eq == 'object' && eq.amount !== undefined) {
		equivalencia = formatear_cantidad(eq.amount, eq.unit || '')
	} else if (nombre && Number(info.medida) > 0 && Number(info.medida) != 1) {
		/* Sin dato de la API: la unidad de stock es un bulto de `medida` unidades del contenido. */
		equivalencia = formatear_cantidad(Number(valor) * Number(info.medida), nombre)
	}
	return equivalencia ? texto + ' (' + equivalencia + ')' : texto
}

/**
 * Cantidad que falta de un insumo, con la etiqueta de su unidad y la equivalencia DE LO QUE FALTA
 * (`shortage_equivalent`), no la de lo que se descuenta. Si la API no la manda, se calcula con
 * `medida` sobre el faltante.
 *
 * @param {Object} insumo Línea de la vista previa (`normalizar_insumo_de_vista_previa`).
 * @returns {String} "2,80 u. de 25 kg (70,00 kg)".
 */
export function texto_de_faltante(insumo) {
	return cantidad_con_etiqueta(insumo.shortage, Object.assign({}, insumo, { stock_equivalent: insumo.shortage_equivalent }))
}

/**
 * Líneas con faltante de stock, en texto: "Leche: faltan 0,50 l".
 *
 * @param {Object} vista_previa Resultado de `normalizar_vista_previa`.
 * @returns {Array} Textos; vacío si alcanza el stock.
 */
export function faltantes_de_vista_previa(vista_previa) {
	let faltantes = []
	vista_previa.inputs.forEach(function(insumo) {
		if (insumo.shortage > 0) {
			faltantes.push(insumo.name + ': faltan ' + texto_de_faltante(insumo))
		}
	})
	return faltantes
}

/**
 * ¿Se puede confirmar la orden con lo que muestra la vista previa?
 *
 * No se puede si la API marcó errores (por ejemplo, una dosis que redondea a cero) o si falta
 * stock y no se tildó "Confirmar igual".
 *
 * @param {Object|null} vista_previa Resultado de `normalizar_vista_previa`.
 * @param {Boolean} confirmar_igual Si se aceptó dejar el stock en negativo.
 * @returns {Boolean}
 */
export function puede_confirmarse(vista_previa, confirmar_igual) {
	if (!vista_previa) {
		return false
	}
	if (vista_previa.errors.length) {
		return false
	}
	if (faltantes_de_vista_previa(vista_previa).length && !confirmar_igual) {
		return false
	}
	return true
}

/**
 * Mensaje de un error de la API (los 422 traen `message`).
 *
 * @param {Object} error Error de axios.
 * @returns {String}
 */
export function mensaje_de_error(error) {
	if (error && error.response && error.response.data && error.response.data.message) {
		return String(error.response.data.message)
	}
	return 'No se pudo completar la operación. Probá de nuevo.'
}

/**
 * Lee una fórmula (receta) que devuelve `GET api/formulas` o `GET api/formulas/{id}` y la deja con
 * los nombres que usa el formulario. Acepta que el artículo y los insumos vengan anidados.
 *
 * @param {Object} modelo Receta de la API.
 * @returns {Object} { id, article_id, article_name, yield_amount, waste_percentage,
 *          fixed_cost_percentage, unit_cost, inputs: [{ article_id, name, formula_amount, formula_unit }] }
 */
export function normalizar_formula(modelo) {
	let articulo = modelo.article || {}
	let origen = modelo.inputs || modelo.articles || []
	if (!origen.length && Array.isArray(modelo.recipe_routes)) {
		modelo.recipe_routes.forEach(function(ruta) {
			if (ruta.is_default || !origen.length) {
				origen = ruta.articles || ruta.inputs || origen
			}
		})
	}
	let insumos = []
	origen.forEach(function(fila) {
		let pivot = fila.pivot || {}
		insumos.push({
			article_id: fila.article_id || fila.id,
			name: fila.article_name || fila.name || '',
			formula_amount: fila.formula_amount !== undefined ? fila.formula_amount : pivot.formula_amount,
			formula_unit: (fila.formula_unit !== undefined ? fila.formula_unit : pivot.formula_unit) || UNIDAD_IGUAL_QUE_EL_INSUMO,
			unidad_medida_id: fila.unidad_medida_id,
			medida: fila.medida,
		})
	})
	return {
		id: modelo.id,
		article_id: modelo.article_id || articulo.id || null,
		article_name: modelo.article_name || articulo.name || modelo.name || '',
		yield_amount: modelo.yield_amount === undefined ? 1 : modelo.yield_amount,
		waste_percentage: modelo.waste_percentage === undefined ? 0 : modelo.waste_percentage,
		fixed_cost_percentage: modelo.fixed_cost_percentage === undefined ? 0 : modelo.fixed_cost_percentage,
		unit_cost: modelo.unit_cost === undefined || modelo.unit_cost === null ? null : Number(modelo.unit_cost),
		cost_follows_formula: !!Number(modelo.cost_follows_formula || 0),
		min_margin_percentage: modelo.min_margin_percentage === undefined || modelo.min_margin_percentage === null ? '' : String(Number(modelo.min_margin_percentage)),
		margin: modelo.margin || null,
		inputs: insumos,
	}
}

/**
 * Lee una orden de producción (fila del listado o detalle) con los nombres que usa la pantalla.
 *
 * @param {Object} modelo Orden (`production_batches` con `is_production_run = 1`) de la API.
 * @returns {Object} Orden lista para mostrar.
 */
export function normalizar_orden(modelo) {
	let articulo = modelo.article || {}
	let estado = modelo.production_batch_status || modelo.status || {}
	let nombre_de_estado = typeof estado == 'string' ? estado : (estado.name || '')
	let anulada = !!modelo.canceled_at || sin_tildes(nombre_de_estado) == 'cancelado'
	/* Una orden abierta es una orden planificada desde pedidos: todavía no movió stock. */
	let planificada = !anulada && (estado.slug == 'open' || sin_tildes(nombre_de_estado) == 'abierto')
	let pedidos = []
	;(modelo.sales || []).forEach(function(venta) {
		pedidos.push({
			sale_id: venta.sale_id,
			num: venta.num,
			client_name: venta.client_name || '',
			amount: Number(venta.amount || 0),
		})
	})
	let insumos = []
	;(modelo.inputs || []).forEach(function(fila) {
		let lotes = []
		;(fila.lots || []).forEach(function(lote) {
			lotes.push({
				code: lote.code || '',
				expiration_date: lote.expiration_date || null,
				amount: Number(lote.amount || 0),
			})
		})
		let insumo = fila.article || {}
		insumos.push({
			article_id: fila.article_id,
			name: fila.article_name || insumo.name || '',
			amount: Number(fila.amount || 0),
			cost: fila.cost === undefined || fila.cost === null ? null : Number(fila.cost),
			lots: lotes,
		})
	})
	return {
		id: modelo.id,
		run_number: modelo.run_number,
		production_date: modelo.production_date || null,
		article_name: modelo.article_name || articulo.name || '',
		obtained_amount: Number(modelo.obtained_amount !== undefined && modelo.obtained_amount !== null ? modelo.obtained_amount : (modelo.planned_amount || 0)),
		lot_code: modelo.lot_code || '',
		expiration_date: modelo.expiration_date || null,
		materials_cost: modelo.materials_cost === undefined || modelo.materials_cost === null ? null : Number(modelo.materials_cost),
		total_cost: modelo.total_cost === undefined || modelo.total_cost === null ? null : Number(modelo.total_cost),
		unit_cost: modelo.unit_cost === undefined || modelo.unit_cost === null ? null : Number(modelo.unit_cost),
		anulada: anulada,
		estado: anulada ? 'Anulada' : (planificada ? 'Planificada' : 'Confirmada'),
		planificada: planificada,
		pedidos: pedidos,
		recipe_id: modelo.recipe_id || null,
		address_id: modelo.address_id || null,
		to_address_id: modelo.to_address_id || null,
		batch_count: modelo.batch_count === undefined || modelo.batch_count === null ? null : Number(modelo.batch_count),
		planned_amount: modelo.planned_amount === undefined || modelo.planned_amount === null ? null : Number(modelo.planned_amount),
		inputs: insumos,
	}
}

/**
 * Frase que describe una fila de trazabilidad de producción, para la pantalla de lotes.
 *
 * - `produccion` (de dónde vino): "Producción — orden N° 1".
 * - `consumo_produccion` (a dónde fue): "Se usó en la orden N° 1: Balde helado DDL (lote L-20261201-01)".
 *
 * @param {Object} fila Fila de trazabilidad.
 * @returns {String} Vacío si el tipo no es de producción.
 */
export function descripcion_de_trazabilidad_de_produccion(fila) {
	let orden = fila.run_number ? ' N° ' + fila.run_number : ''
	if (fila.tipo == 'produccion') {
		return 'Producción — orden' + orden
	}
	if (fila.tipo == 'consumo_produccion') {
		let producto = fila.product_name ? ': ' + fila.product_name : ''
		let lote = fila.product_lot_code ? ' (lote ' + fila.product_lot_code + ')' : ''
		return 'Se usó en la orden' + orden + producto + lote
	}
	return ''
}

// --- Producción desde pedidos (a2b) -------------------------------------------------------------

/**
 * Identificador anti doble clic del pedido de planificación. La API lo guarda como
 * "<token>:<id de fórmula>" en una columna de 40 caracteres, por eso entra en 32.
 *
 * @returns {String} 'plan-' + 26 caracteres alfanuméricos.
 */
export function generar_client_token_de_plan() {
	let alfabeto = 'abcdefghijklmnopqrstuvwxyz0123456789'
	let token = 'plan-'
	for (let i = 0; i < 26; i++) {
		token += alfabeto.charAt(Math.floor(Math.random() * alfabeto.length))
	}
	return token
}

/**
 * Cuerpo de `POST api/production-plans` (generar las órdenes planificadas).
 *
 * Solo manda `items` con lo que la persona cambió del "a producir" calculado; un 0 es "no producir
 * este producto". Sin cambios no manda `items` y la API usa lo calculado.
 *
 * @param {Array} sale_ids Ventas (pedidos) elegidas.
 * @param {String} production_date 'YYYY-MM-DD' (vacío = hoy, lo resuelve la API).
 * @param {Array} productos [{ recipe_id, to_produce, a_producir }] del análisis, con lo editado.
 * @param {String} client_token Identificador de esta apertura (se corta a 32 caracteres).
 * @returns {Object} Cuerpo listo para enviar.
 */
export function armar_payload_plan(sale_ids, production_date, productos, client_token) {
	let payload = {
		sale_ids: sale_ids.slice(),
		client_token: String(client_token || '').substring(0, 32),
	}
	if (production_date) {
		payload.production_date = production_date
	}
	let items = []
	;(productos || []).forEach(function(producto) {
		let editado = leer_numero(producto.a_producir)
		if (!isNaN(editado) && editado != Number(producto.to_produce)) {
			items.push({ recipe_id: producto.recipe_id, amount: editado })
		}
	})
	if (items.length) {
		payload.items = items
	}
	return payload
}

/**
 * Lee el análisis de producción de la API con números y con lo que necesita la pantalla.
 *
 * @param {Object} datos Respuesta de `POST api/production-plans/analyze`.
 * @returns {Object} { productos, sin_formula, con_variantes, insumos, estimated_cost, avisos }.
 */
export function normalizar_analisis(datos) {
	datos = datos || {}
	let productos = []
	;(datos.products || []).forEach(function(fila) {
		let ventas = []
		;(fila.sales || []).forEach(function(venta) {
			ventas.push({ sale_id: venta.sale_id, num: venta.num, client_name: venta.client_name || '', pending: Number(venta.pending || 0) })
		})
		let a_producir = Number(fila.to_produce || 0)
		productos.push({
			recipe_id: fila.recipe_id,
			article_id: fila.article_id,
			article_name: fila.article_name || '',
			pending: Number(fila.pending || 0),
			stock_available: Number(fila.stock_available || 0),
			planned: Number(fila.planned || 0),
			to_produce: a_producir,
			/* Lo que la persona puede editar antes de generar las órdenes. */
			a_producir: a_producir,
			batch_count: Number(fila.batch_count || 0),
			unit_cost: Number(fila.unit_cost || 0),
			sales: ventas,
		})
	})
	let sin_formula = []
	;(datos.without_formula || []).forEach(function(fila) {
		sin_formula.push({ article_id: fila.article_id, name: fila.name || '', pending: Number(fila.pending || 0), stock_available: Number(fila.stock_available || 0) })
	})
	let con_variantes = []
	;(datos.with_variants || []).forEach(function(fila) {
		con_variantes.push({ article_id: fila.article_id, name: fila.name || '', pending: Number(fila.pending || 0), message: fila.message || '' })
	})
	let insumos = []
	;(datos.inputs || []).forEach(function(fila) {
		let faltante = Number(fila.shortage || 0)
		insumos.push({
			article_id: fila.article_id,
			name: fila.name || '',
			amount: Number(fila.amount || 0),
			stock_unit: fila.stock_unit || '',
			stock_available: Number(fila.stock_available || 0),
			shortage: faltante,
			alcanza: faltante <= 0,
			faltante_texto: faltante > 0 ? formatear_cantidad(faltante, fila.stock_unit || '') : '',
		})
	})
	return {
		productos: productos,
		sin_formula: sin_formula,
		con_variantes: con_variantes,
		insumos: insumos,
		estimated_cost: Number(datos.estimated_cost || 0),
		avisos: (datos.warnings || []).slice(),
	}
}

/**
 * Margen de una fórmula contra el precio de venta, en texto: "33,52 %".
 *
 * @param {Object|null} margen `margin` de la API ({ margin_percentage, ... }).
 * @returns {String} "Sin precio de venta" si el producto no tiene precio.
 */
export function texto_de_margen(margen) {
	if (!margen || margen.margin_percentage === null || margen.margin_percentage === undefined || margen.margin_percentage === '') {
		return 'Sin precio de venta'
	}
	return formatear_numero(margen.margin_percentage, 2, 2) + ' %'
}

/**
 * Aviso de margen bajo: solo si la API marcó que está por debajo del mínimo de la fórmula.
 *
 * @param {Object|null} margen `margin` de la API ({ below_min_margin, ... }).
 * @param {String|Number|null} margen_minimo Mínimo de la fórmula (%).
 * @returns {String} Vacío si no hay nada que avisar.
 */
export function aviso_de_margen(margen, margen_minimo) {
	if (!margen || !margen.below_min_margin) {
		return ''
	}
	return 'Por debajo del margen mínimo (' + formatear_numero(margen_minimo, 0, 2) + ' %)'
}

/**
 * Ruta del parte de producción en PDF; la pantalla le antepone la URL de la API.
 *
 * @param {Number} orden_id Id de la orden.
 * @param {Boolean} del_dia true = el parte de todas las órdenes del día.
 * @returns {String} '/production-run/pdf/1' o '/production-run/pdf/1?day=1'.
 */
export function ruta_del_parte(orden_id, del_dia) {
	return '/production-run/pdf/' + orden_id + (del_dia ? '?day=1' : '')
}
