// Misión columnas-por-grupo: tests de aceptación (PLAN §6, CA1 a CA8; CA9 es una mirada en el navegador).
//
// Qué fija cada caso:
//   CA1  La lista lateral de "Propiedades disponibles" se organiza en tarjetas por grupo de propiedades (los mismos
//        títulos de la ficha del artículo), en el mismo orden que las solapas de la ficha.
//   CA2  Los grupos respetan las extensiones del dueño, las columnas dinámicas heredan el grupo de su ancla, lo
//        anterior al primer título cae en "Datos generales", un modelo sin grupos tiene una sola tarjeta sin título
//        y el buscador filtra por propiedad y por nombre de grupo.
//   CA3  El grupo es sólo de interfaz: no viaja a la API ni cuenta como cambio.
//   CA4  Todo lo que se ofrece como columna se puede mostrar (bug de Equivalencias: la lista ofrecía props con
//        `not_show_on_table` o `type: 'display'` que la tabla descartaba al armarse).
//   CA5  Una preferencia guardada con esas keys no rompe nada.
//   CA6  El estado del arrastre dice de dónde viene la columna y si se puede sacar.
//   CA7  `column_removal_hint` decide qué cartel corresponde.
//   CA8  La lista pinta tarjetas y, con el cartel correspondiente, la zona con el tacho.
//
// Ejecutar con: node --test tests/edicion-columnas-tabla-grupos.test.cjs
// Sin servidores ni Playwright. Usa los helpers y los componentes reales de common-vue, y los modelos reales de src/models.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Rutas (relativas a src/) de los módulos que se prueban.
const RUTA_EDICION = 'common-vue/helpers/column_editing.js'
const RUTA_PREFERENCIAS = 'common-vue/helpers/column_preferences_helper.js'
const RUTA_ARRASTRE = 'common-vue/helpers/column_drag_controller.js'
const RUTA_LISTA = 'common-vue/components/display/column-editor/AvailableColumnsList.vue'
const RUTA_EDITOR = 'common-vue/components/display/column-editor/Index.vue'

// Extensiones que el `generals` falso considera habilitadas; null significa TODAS.
let extensiones_habilitadas = null

/**
 * Si la extensión está habilitada en el `generals` falso.
 *
 * @param {string} extension Slug de la extensión.
 * @returns {boolean}
 */
function tiene_extension(extension) {
	return extensiones_habilitadas === null || extensiones_habilitadas.indexOf(extension) !== -1
}

/**
 * Mixin falso de generals: etiquetas y un `check_extencions` que filtra `if_has_extencion` e
 * `if_has_alguna_extencion` contra `extensiones_habilitadas` (el resto de las props pasa igual).
 */
const generals_falso = {
	__esModule: true,
	default: {
		methods: {
			getLabel: function (prop) { return prop.text || prop.key },
			check_extencions: function (props) {
				return props.filter(function (prop) {
					if (prop.if_has_extencion) {
						return tiene_extension(prop.if_has_extencion)
					}
					if (prop.if_has_alguna_extencion) {
						return prop.if_has_alguna_extencion.some(tiene_extension)
					}
					return true
				})
			},
			check_has_not_extencions: function () { return true },
			capitalize: function (texto) { return texto },
			propText: function (prop) { return prop.text },
			ownerUsesListasDePrecio: function () { return false },
			hasExtencion: function (extension) { return tiene_extension(extension) },
		},
	},
}

/**
 * Helper real de preferencias de columnas con los dos `generals` reemplazados por el falso.
 *
 * @returns {object} Exports del helper.
 */
function cargar_preferencias() {
	return cargar(RUTA_PREFERENCIAS, {
		'@/mixins/generals': generals_falso,
		'@/common-vue/mixins/generals': generals_falso,
	})
}

/**
 * Store mínimo: un dueño autenticado, una lista de precio (id 7) y las sucursales indicadas.
 *
 * @param {object[]} sucursales Sucursales del negocio ([{id, street}]).
 * @returns {{state: object}}
 */
function store_falso(sucursales) {
	return {
		state: {
			auth: { user: { id: 1, owner_id: null }, authenticated: true },
			price_type: { models: [{ id: 7, name: 'Mayorista' }] },
			address: { models: sucursales || [] },
			current_acount_payment_method_discount: { models: [] },
		},
	}
}

/**
 * Función exportada por un módulo; falla con un mensaje claro si todavía no existe.
 *
 * @param {object} modulo Exports del módulo.
 * @param {string} nombre Nombre de la función.
 * @param {string} ruta Ruta del módulo (para el mensaje).
 * @returns {Function}
 */
function funcion_de(modulo, nombre, ruta) {
	assert.equal(typeof modulo[nombre], 'function', ruta + " no exporta la función '" + nombre + "'")
	return modulo[nombre]
}

/**
 * Fila por key dentro de una lista de filas.
 *
 * @param {object[]} filas Filas.
 * @param {string} key Key buscada.
 * @returns {object|undefined}
 */
function fila(filas, key) {
	return filas.filter(function (f) { return f.key === key })[0]
}

/**
 * Keys de los ítems de una tarjeta.
 *
 * @param {object} tarjeta Tarjeta {id, label, items}.
 * @returns {string[]}
 */
function keys_de(tarjeta) {
	return tarjeta.items.map(function (item) { return item.key })
}

/**
 * Tarjeta por etiqueta; falla con mensaje claro si no está.
 *
 * @param {object[]} tarjetas Tarjetas devueltas por available_column_groups.
 * @param {string} etiqueta Título de la tarjeta.
 * @returns {object}
 */
function tarjeta(tarjetas, etiqueta) {
	const encontrada = tarjetas.filter(function (t) { return t.label === etiqueta })[0]
	assert.ok(encontrada, "no hay tarjeta '" + etiqueta + "' (hay: " + tarjetas.map(function (t) { return t.label }).join(' | ') + ')')
	return encontrada
}

/**
 * Tarjetas de la lista lateral para las filas por defecto de un modelo.
 *
 * @param {string} modelo Nombre del modelo.
 * @param {object[]} sucursales Sucursales del store falso.
 * @returns {{tarjetas: object[], filas: object[]}}
 */
function tarjetas_de(modelo, sucursales) {
	const preferencias = cargar_preferencias()
	const edicion = cargar(RUTA_EDICION)
	const available_column_groups = funcion_de(edicion, 'available_column_groups', RUTA_EDICION)
	const filas = preferencias.get_default_rows_for_model(store_falso(sucursales), modelo, 'table')
	return { tarjetas: available_column_groups(filas, ''), filas: filas }
}

test('CA1 tarjetas por grupo en artículos', function () {
	extensiones_habilitadas = null
	const resultado = tarjetas_de('article', [])
	const etiquetas = resultado.tarjetas.map(function (t) { return t.label })
	assert.deepEqual(etiquetas, [
		'Datos generales', 'Precio', 'Stock', 'Campos técnicos de autopartes', 'Vinoteca', 'Categoria',
		'Tienda online', 'Tienda Nube', 'Mercado Libre', 'Envíos (peso y medidas)', 'Descuentos y Recargos',
	])
	assert.deepEqual(keys_de(tarjeta(resultado.tarjetas, 'Datos generales')), ['apply_provider_percentage_gain', 'plu'])
	assert.deepEqual(keys_de(tarjeta(resultado.tarjetas, 'Stock')), ['stock_min', 'alertar_stock_minimo', 'unidad_medida_id', 'medida'])
	assert.deepEqual(keys_de(tarjeta(resultado.tarjetas, 'Categoria')), ['category_id', 'sub_category_id', 'brand_id', 'descripcion'])
	const precio = keys_de(tarjeta(resultado.tarjetas, 'Precio'))
	assert.ok(precio.indexOf('iva_id') !== -1, "'Precio' no trae iva_id")
	assert.ok(precio.indexOf('previus_final_price') !== -1, "'Precio' no trae previus_final_price")
	// Ningún ítem en dos tarjetas, salvo la key duplicada `contenido` (Campos técnicos y Mercado Libre).
	const vistas = {}
	resultado.tarjetas.forEach(function (t) {
		keys_de(t).forEach(function (key) {
			if (key !== 'contenido') {
				assert.equal(vistas[key], undefined, "la key '" + key + "' está en dos tarjetas")
			}
			vistas[key] = true
		})
	})
	// Los ítems conservan la forma de siempre ({key, label, group_label}): es lo que recibe el arrastre.
	assert.deepEqual(Object.keys(tarjeta(resultado.tarjetas, 'Stock').items[0]).sort(), ['group_label', 'key', 'label'])
})

test('CA2 extensiones, columnas dinámicas, props antes del primer grupo, modelo sin grupos y filtro', function () {
	// (a) Sólo compatibilidad de vehículos: sin las tarjetas de extensiones apagadas ni 'Autopartes' (sus dos
	// props no se ofrecen), y `descriptions` queda en 'Categoria'.
	extensiones_habilitadas = ['compatibilidad_vehiculos']
	const solo_compatibilidad = tarjetas_de('article', [])
	assert.deepEqual(solo_compatibilidad.tarjetas.map(function (t) { return t.label }),
		['Datos generales', 'Precio', 'Stock', 'Categoria', 'Descuentos y Recargos'])
	assert.ok(keys_de(tarjeta(solo_compatibilidad.tarjetas, 'Categoria')).indexOf('descriptions') !== -1, "'descriptions' no está en 'Categoria'")

	// (b) Con todas las extensiones y dos sucursales: las columnas dinámicas heredan el grupo de su ancla.
	extensiones_habilitadas = null
	const sucursales = [{ id: 3, street: 'Depósito Centro' }, { id: 4, street: 'Sucursal Norte' }]
	const con_sucursales = tarjetas_de('article', sucursales)
	assert.equal(fila(con_sucursales.filas, 'address_3').property_group, 'Stock')
	assert.equal(fila(con_sucursales.filas, 'address_4').property_group, 'Stock')
	assert.equal(fila(con_sucursales.filas, 'price_type_7').property_group, 'Precio')
	assert.equal(fila(con_sucursales.filas, 'created_at').property_group, 'Datos generales')
	assert.equal(fila(con_sucursales.filas, 'updated_at').property_group, 'Datos generales')

	// (c) Venta: `num` es anterior al primer título, así que oculto sale en 'Datos generales'; el bloque de
	// relación va después de todas las tarjetas propias.
	const venta = tarjetas_de('sale', [])
	fila(venta.filas, 'num').visible = false
	const edicion = cargar(RUTA_EDICION)
	const venta_con_num = funcion_de(edicion, 'available_column_groups', RUTA_EDICION)(venta.filas, '')
	assert.ok(keys_de(tarjeta(venta_con_num, 'Datos generales')).indexOf('num') !== -1, "'num' no está en 'Datos generales'")
	const ultima = venta_con_num[venta_con_num.length - 1]
	assert.equal(ultima.id, 'rel:client')
	assert.equal(ultima.label, fila(venta.filas, 'rel:client').label)
	assert.ok(ultima.items.length > 0)

	// (d) Cheque no declara ningún grupo: una sola tarjeta sin título.
	const cheque = tarjetas_de('cheque', [])
	fila(cheque.filas, 'numero').visible = false
	const cheque_tarjetas = funcion_de(edicion, 'available_column_groups', RUTA_EDICION)(cheque.filas, '')
	assert.equal(cheque_tarjetas.length, 1)
	assert.equal(cheque_tarjetas[0].label, null)
	assert.ok(keys_de(cheque_tarjetas[0]).indexOf('numero') !== -1)

	// (e) Filtro sin mayúsculas ni tildes: por nombre de grupo trae la tarjeta entera; por propiedad, sólo ésta.
	const article = tarjetas_de('article', [])
	const available_column_groups = funcion_de(edicion, 'available_column_groups', RUTA_EDICION)
	const por_grupo = available_column_groups(article.filas, 'STOCK')
	assert.deepEqual(keys_de(tarjeta(por_grupo, 'Stock')), keys_de(tarjeta(article.tarjetas, 'Stock')))
	const por_propiedad = []
	available_column_groups(article.filas, 'minimo').forEach(function (t) { keys_de(t).forEach(function (key) { por_propiedad.push(key) }) })
	assert.deepEqual(por_propiedad.sort(), ['alertar_stock_minimo', 'stock_min'])
})

test('CA3 el grupo no viaja a la API ni cuenta como cambio', function () {
	extensiones_habilitadas = null
	const preferencias = cargar_preferencias()
	const edicion = cargar(RUTA_EDICION)
	const store = store_falso([])
	const defaults = preferencias.get_default_rows_for_model(store, 'article', 'table')
	const guardables = funcion_de(edicion, 'flatten_rows_for_save', RUTA_EDICION)(defaults)
	const permitidas = ['key', 'order', 'visible', 'width', 'wrap_content']
	guardables.forEach(function (objeto) {
		assert.deepEqual(Object.keys(objeto).sort(), permitidas, "la fila '" + objeto.key + "' manda campos de más a la API")
	})
	// Las filas propias llevan el grupo (si no, la lista no tendría con qué armar las tarjetas).
	assert.equal(fila(defaults, 'stock_min').property_group, 'Stock')
	// Normalizar lo guardado da lo mismo que los defaults: el grupo no cuenta como cambio.
	const normalizadas = preferencias.normalize_column_preference_rows(guardables, defaults)
	assert.equal(funcion_de(edicion, 'rows_changed', RUTA_EDICION)(defaults, normalizadas), false)
	// Y la fila reconstruida desde lo guardado conserva el grupo.
	assert.equal(fila(normalizadas, 'stock_min').property_group, 'Stock')
})

test('CA4 toda propiedad ofrecida se muestra en la tabla', function () {
	extensiones_habilitadas = null
	const preferencias = cargar_preferencias()
	const store = store_falso([])
	const modelos = ['article', 'client', 'cheque', 'current_acount_payment_method', 'pdf_column_profile', 'sale']
	modelos.forEach(function (modelo) {
		const filas = preferencias.get_default_rows_for_model(store, modelo, 'table')
			.filter(function (f) { return !f.is_relation_group })
			.map(function (f) { return Object.assign({}, f, { visible: true }) })
		const mostradas = {}
		preferencias.build_props_to_show_from_rows(store, modelo, filas).forEach(function (prop) { mostradas[prop.key] = true })
		const sin_mostrar = filas.filter(function (f) { return !mostradas[f.key] }).map(function (f) { return f.key })
		assert.deepEqual(sin_mostrar, [], modelo + ': se ofrecen y la tabla no las muestra')
	})
	// El caso del pedido: con compatibilidad de vehículos, Equivalencias y Vehículos compatibles no se ofrecen.
	extensiones_habilitadas = ['compatibilidad_vehiculos']
	const articulo = preferencias.get_default_rows_for_model(store, 'article', 'table')
	assert.equal(fila(articulo, 'article_equivalences_editor'), undefined)
	assert.equal(fila(articulo, 'vehicle_compatibility_editor'), undefined)
	extensiones_habilitadas = null
})

test('CA5 preferencias guardadas con Equivalencias', function () {
	extensiones_habilitadas = ['compatibilidad_vehiculos']
	const preferencias = cargar_preferencias()
	const store = store_falso([])
	const defaults = preferencias.get_default_rows_for_model(store, 'article', 'table')
	const guardadas = [
		{ key: 'name', visible: true, order: 1, width: null, wrap_content: false },
		{ key: 'article_equivalences_editor', visible: true, order: 3 },
		{ key: 'vehicle_compatibility_editor', visible: false, order: 4 },
		{ key: 'cost', visible: true, order: 5, width: null, wrap_content: false },
	]
	const normalizadas = preferencias.normalize_column_preference_rows(guardadas, defaults)
	assert.equal(fila(normalizadas, 'article_equivalences_editor'), undefined)
	assert.equal(fila(normalizadas, 'vehicle_compatibility_editor'), undefined)
	// El resto conserva el orden guardado.
	const orden = normalizadas.map(function (f) { return f.key })
	assert.ok(orden.indexOf('name') !== -1 && orden.indexOf('cost') !== -1)
	assert.ok(orden.indexOf('name') < orden.indexOf('cost'), 'name y cost perdieron el orden guardado')
	// Y la tabla no las emite ni tira error.
	const props = preferencias.build_props_to_show_from_rows(store, 'article', guardadas)
	const keys = props.map(function (p) { return p.key })
	assert.equal(keys.indexOf('article_equivalences_editor'), -1)
	assert.equal(keys.indexOf('vehicle_compatibility_editor'), -1)
	extensiones_habilitadas = null
})

/**
 * Corre `start_column_move` con una `window` falsa que guarda los listeners, mueve el puntero y devuelve los
 * estados que recibió `on_state`.
 *
 * @param {object} opciones Opciones del gesto que se pisan ({from_list, can_remove}).
 * @param {number} dx Desplazamiento horizontal del puntero (px).
 * @param {number} inicio_x Posición inicial del puntero.
 * @returns {object[]} Estados emitidos.
 */
function arrastrar(opciones, dx, inicio_x) {
	const arrastre = cargar(RUTA_ARRASTRE)
	const start_column_move = funcion_de(arrastre, 'start_column_move', RUTA_ARRASTRE)
	const listeners = {}
	const anterior = global.window
	global.window = {
		addEventListener: function (tipo, funcion) { listeners[tipo] = funcion },
		removeEventListener: function () {},
		requestAnimationFrame: function () { return 1 },
		cancelAnimationFrame: function () {},
	}
	const estados = []
	let control = null
	try {
		control = start_column_move(Object.assign({
			event: { clientX: inicio_x, clientY: 100 },
			key: 'price',
			label: 'Precio',
			from_list: false,
			can_remove: true,
			get_container: function () { return null },
			get_list_element: function () {
				return { getBoundingClientRect: function () { return { left: 0, top: 0, right: 50, bottom: 500 } } }
			},
			get_rows: function () { return [] },
			on_state: function (estado) { estados.push(estado) },
			on_drop: function () {},
			on_end: function () {},
		}, opciones))
		listeners.pointermove({ clientX: inicio_x + dx, clientY: 100, cancelable: false, preventDefault: function () {} })
	} finally {
		if (control) {
			control.cancel()
		}
		global.window = anterior
	}
	// Se descarta el estado {active:false} que emite el cierre del gesto.
	return estados.filter(function (estado) { return estado.active })
}

test('CA6 el estado del arrastre trae from_list y can_remove', function () {
	// Columna de la tabla, puntero fuera de la lista (la lista ocupa x 0..50), 10 px de movimiento.
	const quitable = arrastrar({ from_list: false, can_remove: true }, 10, 200)
	assert.equal(quitable.length, 1)
	assert.equal(quitable[0].from_list, false)
	assert.equal(quitable[0].can_remove, true)
	assert.equal(quitable[0].accepting, false)
	assert.equal(quitable[0].rejecting, false)
	// Columna que no se puede sacar.
	const bloqueada = arrastrar({ from_list: false, can_remove: false }, 10, 200)
	assert.equal(bloqueada[0].from_list, false)
	assert.equal(bloqueada[0].can_remove, false)
	// Desde la lista.
	const desde_lista = arrastrar({ from_list: true, can_remove: false }, 10, 20)
	assert.equal(desde_lista[0].from_list, true)
	// Con 3 px (menos que el umbral) no se emite estado.
	assert.equal(arrastrar({ from_list: false, can_remove: true }, 3, 200).length, 0)
})

test('CA7 column_removal_hint', function () {
	const column_removal_hint = funcion_de(cargar(RUTA_EDICION), 'column_removal_hint', RUTA_EDICION)
	assert.equal(column_removal_hint(null), 'none')
	assert.equal(column_removal_hint({ active: false }), 'none')
	assert.equal(column_removal_hint({ active: true, from_list: true, accepting: false }), 'none')
	assert.equal(column_removal_hint({ active: true, from_list: false, can_remove: true }), 'remove')
	assert.equal(column_removal_hint({ active: true, from_list: false, can_remove: true, accepting: true }), 'remove_over')
	assert.equal(column_removal_hint({ active: true, from_list: false, can_remove: false }), 'blocked')
	assert.equal(column_removal_hint({ active: true, from_list: false, can_remove: false, rejecting: true }), 'blocked_over')
	assert.equal(column_removal_hint({ active: true, accepting: true }), 'remove_over')
})

/**
 * Clases de un VNode (la estática y la ligada) como arreglo de palabras.
 *
 * @param {object} nodo VNode.
 * @returns {string[]}
 */
function clases_de(nodo) {
	const datos = nodo && nodo.data ? nodo.data : {}
	let texto = datos.staticClass || ''
	const ligada = datos.class
	if (typeof ligada === 'string') {
		texto += ' ' + ligada
	} else if (Array.isArray(ligada)) {
		texto += ' ' + ligada.filter(function (c) { return typeof c === 'string' }).join(' ')
	} else if (ligada && typeof ligada === 'object') {
		Object.keys(ligada).forEach(function (c) { if (ligada[c]) { texto += ' ' + c } })
	}
	return texto.split(/\s+/).filter(Boolean)
}

/**
 * Todos los VNodes de un árbol, en orden de documento.
 *
 * @param {object|null} nodo Raíz.
 * @param {object[]} salida Acumulador.
 * @returns {object[]}
 */
function recorrer(nodo, salida) {
	if (!nodo) {
		return salida
	}
	salida.push(nodo)
	;(nodo.children || []).forEach(function (hijo) { recorrer(hijo, salida) })
	return salida
}

/**
 * Texto de un VNode y sus descendientes con los espacios condensados.
 *
 * @param {object} nodo VNode.
 * @returns {string}
 */
function texto_de(nodo) {
	return recorrer(nodo, []).map(function (n) { return n.text || '' }).join(' ').replace(/\s+/g, ' ').trim()
}

/**
 * Renderiza el componente real y devuelve su VNode raíz.
 *
 * @param {string} ruta Ruta del .vue.
 * @param {object} propsData Props.
 * @returns {object}
 */
function renderizar(ruta, propsData) {
	const Vue = require('vue')
	Vue.config.productionTip = false
	Vue.config.devtools = false
	const definicion = cargar(ruta).default
	const vm = new Vue(Object.assign({}, definicion, { propsData: propsData }))
	return vm._render()
}

/**
 * Filas mínimas para la lista: una oculta por grupo y una visible (que no se ofrece).
 *
 * @returns {object[]}
 */
function filas_de_lista() {
	return [
		{ key: 'cost', label: 'Costo', visible: false, order: 0, property_group: 'Stock', property_group_order: 1 },
		{ key: 'price', label: 'Precio venta', visible: false, order: 1, property_group: 'Precio', property_group_order: 0 },
		{ key: 'iva_id', label: 'Iva', visible: false, order: 2, property_group: 'Precio', property_group_order: 0 },
		{ key: 'name', label: 'Nombre', visible: true, order: 3, property_group: 'Precio', property_group_order: 0 },
	]
}

test('CA8 tarjetas y zona con tacho en la lista', function () {
	// (a) Dos tarjetas, en el orden de property_group_order, cada ítem dentro de la suya.
	const raiz = renderizar(RUTA_LISTA, { rows: filas_de_lista() })
	const nodos = recorrer(raiz, [])
	const tarjetas = nodos.filter(function (n) { return clases_de(n).indexOf('available-columns__card') !== -1 })
	assert.equal(tarjetas.length, 2, 'la lista no pinta una tarjeta por grupo (available-columns__card)')
	const titulos = tarjetas.map(function (t) {
		const titulo = recorrer(t, []).filter(function (n) { return clases_de(n).indexOf('available-columns__card-title') !== -1 })[0]
		return titulo ? texto_de(titulo) : null
	})
	assert.deepEqual(titulos, ['Precio', 'Stock'])
	const items_por_tarjeta = tarjetas.map(function (t) {
		return recorrer(t, []).filter(function (n) { return clases_de(n).indexOf('available-columns__item') !== -1 })
			.map(function (n) { return n.data.attrs['data-testid'] })
	})
	assert.deepEqual(items_por_tarjeta, [['available-column-price', 'available-column-iva_id'], ['available-column-cost']])

	/**
	 * Zona para sacar de la lista renderizada con un cartel dado (null si no hay).
	 *
	 * @param {string|undefined} cartel Valor de `removal_hint`.
	 * @returns {object|null}
	 */
	function zona(cartel) {
		const props = { rows: filas_de_lista() }
		if (cartel !== undefined) {
			props.removal_hint = cartel
		}
		const hallada = recorrer(renderizar(RUTA_LISTA, props), []).filter(function (n) {
			return clases_de(n).indexOf('available-columns__removal-zone') !== -1
		})[0]
		return hallada || null
	}

	/**
	 * Clase del ícono (<i>) de la zona.
	 *
	 * @param {object} nodo_zona Zona.
	 * @returns {string[]}
	 */
	function icono(nodo_zona) {
		const i = recorrer(nodo_zona, []).filter(function (n) { return n.tag === 'i' })[0]
		return i ? clases_de(i) : []
	}

	// (b) Tacho tenue.
	const quitar = zona('remove')
	assert.ok(quitar, "con removal_hint 'remove' no hay zona (available-columns__removal-zone)")
	assert.ok(icono(quitar).indexOf('bi-trash') !== -1, 'el ícono no es bi-trash')
	assert.equal(texto_de(quitar), 'Soltala acá para sacarla de la tabla')
	// (c) Tacho resaltado.
	const encima = zona('remove_over')
	assert.ok(encima && icono(encima).indexOf('bi-trash') !== -1)
	assert.equal(texto_de(encima), 'Soltá para sacarla de la tabla')
	// (d) No se puede sacar: candado, tenue y en rojo.
	;['blocked', 'blocked_over'].forEach(function (cartel) {
		const bloqueada = zona(cartel)
		assert.ok(bloqueada, 'con ' + cartel + ' no hay zona')
		assert.ok(icono(bloqueada).indexOf('bi-lock') !== -1, cartel + ': el ícono no es bi-lock')
		assert.equal(texto_de(bloqueada), 'Esta columna no se puede sacar')
	})
	// (e) Sin cartel no hay zona.
	assert.equal(zona('none'), null)
	assert.equal(zona(undefined), null)
})

test('CA8 el editor le pasa removal_hint a la lista', function () {
	const Vue = require('vue')
	Vue.config.productionTip = false
	const definicion = cargar(RUTA_EDITOR).default
	assert.ok(definicion.computed && typeof definicion.computed.removal_hint === 'function', 'column-editor/Index.vue no tiene el computed removal_hint')
	assert.equal(definicion.computed.removal_hint.call({ drag_state: { active: true, from_list: false, can_remove: true, accepting: false } }), 'remove')
	const raiz = renderizar(RUTA_EDITOR, {
		active: true,
		rows: [],
		drag_state: { active: true, from_list: false, can_remove: true, accepting: false },
	})
	const lista = recorrer(raiz, []).filter(function (n) {
		return n.componentOptions && n.componentOptions.tag === 'available-columns-list'
	})[0]
	assert.ok(lista, 'el editor no renderiza available-columns-list')
	assert.equal(lista.componentOptions.propsData.removal_hint, 'remove')
})
