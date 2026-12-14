// Misión soporte-t205-m67 (ticket #205, Doblep Herrajes): columna opcional «Condición de venta» en el listado
// de Ventas. Este archivo cubre la COLUMNA y sus preferencias (CA5, CA6 y CA7 del PLAN), usando el helper real
// de common-vue (column_preferences_helper.js) sobre el modelo real models/sale.js:
//
//   CA5  La prop existe, arranca oculta (usuarios nuevos y con preferencias guardadas), fuera de ficha,
//        filtros y buscador, ubicada después de «Met Pago»; destildada también en el ámbito por_entregar;
//        al tildarla aparece en las props a mostrar con su `function`.
//   CA6  «Sucursal» y «Condición de venta» se guardan por separado y sobreviven a «recargar» (normalizar
//        dos veces da lo mismo); el PUT incluye las dos keys con su `visible`.
//   CA7  Con la columna desactivada el listado queda igual que antes: mismas props a mostrar y mismos
//        filtros (lista fijada desde develop@848c3061).
//
// Ejecutar con: node --test tests/condicion-de-venta-columna-t205.test.cjs
// Sin servidores ni Playwright. No se toca common-vue: sólo se lo ejecuta.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

// Raíz del repo.
const RAIZ = path.resolve(__dirname, '..')

// Key de la columna nueva y su función de celda.
const KEY = 'condicion_de_venta'
const FUNCION = 'get_sale_condicion_de_venta'

// Keys de los filtros del modelo `sale` ANTES de la misión (develop@848c3061), calculadas con
// build_table_filters_from_props sobre models/sale.js sin la prop nueva. La columna nueva NO debe sumar ni
// quitar ninguna: el pedido dice «no cambiar el comportamiento de los filtros existentes».
const FILTROS_DE_VENTA_ANTES = [
	'num', 'total', 'total_facturado', 'ganancia', 'moneda_id', 'valor_dolar', 'address_id', 'fecha_entrega',
	'client_id', 'employee_id', 'seller_id', 'sale_type_id', 'en_acopio', 'observations', 'observations_ocultas',
	'cantidad_cuotas', 'price_type_id', 'caja_id', 'descuento', 'forzar_total_monto',
]

/**
 * Mixin falso de generals con lo mínimo que usa el helper de preferencias (build_generals_context): etiquetas,
 * extensiones siempre habilitadas, sin listas de precio. Se reutiliza para los dos `generals` que importa el
 * helper (el de la app y el de common-vue), igual que en las pruebas de edición de columnas.
 */
const generals_falso = {
	__esModule: true,
	default: {
		methods: {
			getLabel: function (prop) { return prop.text || prop.key },
			check_extencions: function (props) { return props },
			check_has_not_extencions: function () { return true },
			capitalize: function (texto) { return texto },
			propText: function (prop) { return prop.text },
			ownerUsesListasDePrecio: function () { return false },
			hasExtencion: function () { return true },
		},
	},
}

/**
 * Carga el helper real de preferencias de columnas con los dos `generals` reemplazados por el falso.
 *
 * @returns {object} Exports del helper (get_default_rows_for_model, normalize_column_preference_rows, ...).
 */
function cargar_helper() {
	return cargar('common-vue/helpers/column_preferences_helper.js', {
		'@/mixins/generals': generals_falso,
		'@/common-vue/mixins/generals': generals_falso,
	})
}

/**
 * Contexto de store mínimo: un dueño autenticado y nada más (el modelo sale no depende de listas ni sucursales).
 *
 * @returns {{state: object}}
 */
function store_falso() {
	return { state: { auth: { user: { id: 1, owner_id: null }, authenticated: true } } }
}

/**
 * Función `build_table_filters_from_props` REAL, extraída del fuente de common-vue/mixins/generals.js (ese
 * módulo importa numeral, vue-screen-size, etc. y no se puede cargar en node). Se ejecuta con un `this` que
 * sólo sabe armar la etiqueta, que es lo único que la función usa de su contexto.
 *
 * @returns {Function} build_table_filters_from_props(props) con `this` ya ligado.
 */
function funcion_de_filtros() {
	const fuente = fs.readFileSync(path.join(RAIZ, 'src', 'common-vue', 'mixins', 'generals.js'), 'utf8')
	const inicio = fuente.indexOf('build_table_filters_from_props(props) {')
	const fin = fuente.indexOf('saveIfNotExist(prop)')
	assert.ok(inicio > -1 && fin > inicio, 'no se encontró build_table_filters_from_props en common-vue/mixins/generals.js')
	const objeto = new Function('return ({' + fuente.slice(inicio, fin).replace(/,\s*$/, '') + '})')()
	const contexto = { propText: function (prop) { return prop.text } }
	return function (props) { return objeto.build_table_filters_from_props.call(contexto, props) }
}

/**
 * Props del modelo sale que se ofrecen como columna (sin títulos de grupo).
 *
 * @returns {object[]}
 */
function props_de_venta() {
	return cargar('models/sale.js').default.properties.filter(function (prop) {
		return typeof prop.group_title === 'undefined' && prop.key
	})
}

/**
 * Prop de la columna nueva en models/sale.js; falla con mensaje claro si todavía no existe.
 *
 * @returns {object}
 */
function prop_de_condicion() {
	const prop = props_de_venta().filter(function (p) { return p.key === KEY })[0]
	assert.ok(prop, "models/sale.js no declara la prop con key '" + KEY + "' (Condición de venta)")
	return prop
}

/**
 * Fila por key dentro de una lista de filas de preferencia.
 *
 * @param {object[]} filas
 * @param {string} key
 * @returns {object|undefined}
 */
function fila(filas, key) {
	return filas.filter(function (f) { return f.key === key })[0]
}

/**
 * Keys de una lista de filas o props, en orden.
 *
 * @param {object[]} lista
 * @returns {string[]}
 */
function keys(lista) {
	const resultado = []
	lista.forEach(function (item) { resultado.push(item.key) })
	return resultado
}

/**
 * Preferencia guardada de un usuario "actual": una copia de las filas por defecto SIN la columna nueva (como
 * estaba guardada antes de la misión), con Sucursal destildada para distinguir su configuración propia.
 *
 * @param {object[]} defaults Filas por defecto del modelo (con la columna nueva si ya existe).
 * @param {object} cambios Mapa key -> visible que pisa la visibilidad guardada.
 * @returns {object[]} Filas como las devuelve el GET de table-column-preference (sin la key nueva).
 */
function preferencia_guardada_antigua(defaults, cambios) {
	return defaults
		.filter(function (f) { return f.key !== KEY })
		.map(function (f, indice) {
			const copia = Object.assign({}, f, { order: indice })
			if (Object.prototype.hasOwnProperty.call(cambios, f.key)) {
				copia.visible = cambios[f.key]
			}
			return copia
		})
}

// ---------------------------------------------------------------------------------------------------------
// CA5 — La prop existe, arranca oculta y no se cuela en ficha / filtros / buscador
// ---------------------------------------------------------------------------------------------------------

test('CA5 prop declarada oculta, fuera de ficha/filtros, después de Met Pago', function () {
	const prop = prop_de_condicion()

	assert.equal(prop.text, 'Condición de venta')
	assert.equal(prop.function, FUNCION, 'la celda se calcula con get_sale_condicion_de_venta')
	assert.equal(prop.not_show, true, 'arranca oculta (not_show)')
	assert.equal(prop.not_show_on_form, true, 'fuera de la ficha de la venta (not_show_on_form)')
	assert.equal(prop.no_usar_en_filtros, true, 'sin filtro ni orden (no_usar_en_filtros)')
	assert.equal(prop.not_use_in_global_search, true, 'fuera del buscador global')
	// Sin `type`, como «Met Pago»: así no entra al buscador general (sólo toma text/textarea/number ni selects).
	assert.equal(typeof prop.type, 'undefined', 'sin type (no es filtrable ni buscable)')

	// Ubicación: justo después de «Met Pago», en el grupo «Pago».
	const todas = keys(props_de_venta())
	assert.ok(todas.indexOf('met_pago') > -1, 'Met Pago sigue existiendo')
	assert.equal(todas.indexOf(KEY), todas.indexOf('met_pago') + 1, 'Condición de venta va inmediatamente después de Met Pago')
})

test('CA5 defaults y normalización la dejan destildada; Sucursal y Met Pago siguen visibles', function () {
	// Garantía de que la prop existe antes de medir las filas (rojo claro si no está).
	prop_de_condicion()
	const helper = cargar_helper()
	const store = store_falso()

	// Usuario nuevo: filas por defecto del listado.
	const defaults = helper.get_default_rows_for_model(store, 'sale', 'table')
	assert.ok(fila(defaults, KEY), 'get_default_rows_for_model no trae la fila ' + KEY)
	assert.equal(fila(defaults, KEY).visible, false, 'usuario nuevo: la columna arranca oculta')
	assert.equal(fila(defaults, 'address_id').visible, true, 'Sucursal sigue visible por defecto')
	assert.equal(fila(defaults, 'met_pago').visible, true, 'Met Pago sigue visible por defecto')

	// Ámbito «por entregar»: también destildada (toda columna fuera de default_visible_keys lo está).
	const por_entregar = helper.get_default_rows_for_model(store, 'sale', 'table_por_entregar')
	assert.ok(fila(por_entregar, KEY), 'el ámbito por_entregar tampoco trae la fila ' + KEY)
	assert.equal(fila(por_entregar, KEY).visible, false, 'por_entregar: la columna arranca oculta')

	// Usuario actual con preferencia guardada ANTES de la misión (no conoce la key): la key entra destildada,
	// al final, y todo lo que ya tenía queda igual (mismo visible, mismo orden relativo).
	const guardadas = preferencia_guardada_antigua(defaults, { address_id: false, met_pago: true })
	const normalizadas = helper.normalize_column_preference_rows(guardadas, defaults)
	const nueva = fila(normalizadas, KEY)
	assert.ok(nueva, 'normalize_column_preference_rows no agregó la fila ' + KEY + ' a una preferencia vieja')
	assert.equal(nueva.visible, false, 'usuario con preferencias guardadas: la columna entra destildada')
	assert.equal(normalizadas[normalizadas.length - 1].key, KEY, 'entra al final, no desordena las demás')
	const previas = keys(normalizadas).filter(function (k) { return k !== KEY })
	assert.deepEqual(previas, keys(guardadas), 'el resto de las columnas conserva su orden relativo')
	guardadas.forEach(function (guardada) {
		assert.equal(fila(normalizadas, guardada.key).visible, guardada.visible, 'cambió la visibilidad de ' + guardada.key)
	})
	assert.equal(fila(normalizadas, 'address_id').visible, false, 'Sucursal guardada oculta sigue oculta')
})

test('CA5 al tildarla, build_props_to_show_from_rows la incluye con su function', function () {
	prop_de_condicion()
	const helper = cargar_helper()
	const store = store_falso()
	const defaults = helper.get_default_rows_for_model(store, 'sale', 'table')

	// Destildada: no aparece entre las columnas a mostrar.
	const ocultas = helper.build_props_to_show_from_rows(store, 'sale', defaults)
	assert.equal(keys(ocultas).indexOf(KEY), -1, 'destildada no debe estar en props_to_show')

	// Tildada (como al activarla en el botón de columnas): aparece, con la function que arma la celda.
	const tildadas = defaults.map(function (f) {
		return f.key === KEY ? Object.assign({}, f, { visible: true }) : f
	})
	const visibles = helper.build_props_to_show_from_rows(store, 'sale', tildadas)
	const columna = visibles.filter(function (p) { return p.key === KEY })[0]
	assert.ok(columna, 'tildada debe estar en props_to_show')
	assert.equal(columna.function, FUNCION)
	assert.equal(columna.text, 'Condición de venta')
})

// ---------------------------------------------------------------------------------------------------------
// CA6 — Sucursal y Condición de venta son preferencias independientes y persisten
// ---------------------------------------------------------------------------------------------------------

test('CA6 Sucursal y Condición de venta se guardan por separado y sobreviven a recargar', function () {
	prop_de_condicion()
	const helper = cargar_helper()
	const store = store_falso()
	const defaults = helper.get_default_rows_for_model(store, 'sale', 'table')

	// El usuario destilda Sucursal y tilda Condición de venta (cada una por su lado).
	const editadas = defaults.map(function (f) {
		if (f.key === 'address_id') { return Object.assign({}, f, { visible: false }) }
		if (f.key === KEY) { return Object.assign({}, f, { visible: true }) }
		return f
	})

	// Guardar: el PUT lleva las dos keys, cada una con su visible.
	const para_guardar = helper.flatten_column_preference_rows_for_save(editadas)
	assert.ok(fila(para_guardar, 'address_id'), 'el PUT no lleva address_id')
	assert.ok(fila(para_guardar, KEY), 'el PUT no lleva ' + KEY)
	assert.equal(fila(para_guardar, 'address_id').visible, false, 'PUT: Sucursal oculta')
	assert.equal(fila(para_guardar, KEY).visible, true, 'PUT: Condición de venta visible')

	// Recargar (F5): el GET devuelve lo guardado y se normaliza contra los defaults. Cada una conserva lo suyo.
	const tras_recargar = helper.normalize_column_preference_rows(para_guardar, defaults)
	assert.equal(fila(tras_recargar, 'address_id').visible, false, 'recargar: Sucursal sigue oculta')
	assert.equal(fila(tras_recargar, KEY).visible, true, 'recargar: Condición de venta sigue visible')
	assert.equal(fila(tras_recargar, 'met_pago').visible, true, 'recargar: Met Pago no se tocó')

	// Idempotente: normalizar de nuevo (otra recarga) da exactamente lo mismo.
	const segunda_recarga = helper.normalize_column_preference_rows(tras_recargar, defaults)
	assert.deepEqual(segunda_recarga, tras_recargar, 'normalizar dos veces debe dar el mismo resultado')

	// Y las columnas a mostrar reflejan las dos decisiones independientes.
	const a_mostrar = keys(helper.build_props_to_show_from_rows(store, 'sale', tras_recargar))
	assert.equal(a_mostrar.indexOf('address_id'), -1, 'Sucursal no se muestra')
	assert.ok(a_mostrar.indexOf(KEY) > -1, 'Condición de venta se muestra')
	assert.ok(a_mostrar.indexOf('met_pago') > -1, 'Met Pago se muestra')
})

test('CA6 la preferencia inversa también es independiente (Sucursal visible, Condición oculta)', function () {
	prop_de_condicion()
	const helper = cargar_helper()
	const store = store_falso()
	const defaults = helper.get_default_rows_for_model(store, 'sale', 'table')

	// Un usuario que tiene la condición TILDADA no arrastra a Sucursal, ni al revés: se prueba el cruce opuesto.
	const editadas = defaults.map(function (f) {
		if (f.key === KEY) { return Object.assign({}, f, { visible: false }) }
		return f
	})
	const recargadas = helper.normalize_column_preference_rows(helper.flatten_column_preference_rows_for_save(editadas), defaults)
	assert.equal(fila(recargadas, KEY).visible, false)
	assert.equal(fila(recargadas, 'address_id').visible, true, 'Sucursal queda como estaba (visible)')
})

// ---------------------------------------------------------------------------------------------------------
// CA7 — Desactivada, el listado se comporta como antes
// ---------------------------------------------------------------------------------------------------------

test('CA7 oculta: props_to_show iguales a antes (mismas keys, mismo orden)', function () {
	prop_de_condicion()
	const helper = cargar_helper()
	const store = store_falso()
	const defaults = helper.get_default_rows_for_model(store, 'sale', 'table')

	// «Antes»: las mismas filas pero sin la key nueva (lo que había guardado el usuario antes de la misión).
	const sin_la_key = preferencia_guardada_antigua(defaults, {})
	const antes = keys(helper.build_props_to_show_from_rows(store, 'sale', sin_la_key))

	// «Después», con la fila presente pero destildada, y con la fila agregada por normalize (preferencia vieja).
	const destildada = keys(helper.build_props_to_show_from_rows(store, 'sale', defaults))
	assert.deepEqual(destildada, antes, 'con la columna destildada las props a mostrar deben ser las mismas')
	const normalizada = helper.normalize_column_preference_rows(sin_la_key, defaults)
	assert.deepEqual(
		keys(helper.build_props_to_show_from_rows(store, 'sale', normalizada)),
		antes,
		'una preferencia vieja normalizada muestra las mismas columnas que antes'
	)
	assert.equal(destildada.indexOf(KEY), -1)
})

test('CA7 los filtros de Ventas son los mismos de antes, aunque la columna esté visible', function () {
	// La prop tiene que existir (rojo claro si no) y no debe generar filtro.
	prop_de_condicion()
	const filtros_de = funcion_de_filtros()
	const filtros = filtros_de(props_de_venta())
	assert.deepEqual(keys(filtros), FILTROS_DE_VENTA_ANTES, 'las keys de filtros de sale cambiaron')
	assert.equal(keys(filtros).indexOf(KEY), -1, 'condicion_de_venta no debe tener filtro')

	// Aunque el usuario la active, el filtro tampoco aparece: se arma desde las props visibles en la tabla.
	const helper = cargar_helper()
	const store = store_falso()
	const defaults = helper.get_default_rows_for_model(store, 'sale', 'table')
	const tildadas = defaults.map(function (f) {
		return f.key === KEY ? Object.assign({}, f, { visible: true }) : f
	})
	const visibles = helper.build_props_to_show_from_rows(store, 'sale', tildadas)
	assert.ok(keys(visibles).indexOf(KEY) > -1, 'visible en la tabla')
	const filtros_visibles = filtros_de(visibles)
	assert.equal(keys(filtros_visibles).indexOf(KEY), -1, 'visible en la tabla, pero sin filtro')
})
