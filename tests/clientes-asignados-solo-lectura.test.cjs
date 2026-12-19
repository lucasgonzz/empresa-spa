// Ticket #241 (misión soporte-t241-m78): consulta de cuentas corrientes limitada a los clientes asignados al vendedor.
// La regla vive en el servidor (empresa-api); la SPA sólo (a) agrega el interruptor por negocio en Configuración
// general, (b) se entera por el payload de sesión (`user.assigned_clients_scope`) de que el empleado es de sólo
// lectura y esconde lo que escribe, y (c) manda la marca `catalogo_de_seleccion` en los buscadores de selección
// (Vender y Presupuestos) para que la API devuelva el catálogo completo sin saldos de clientes ajenos.
//
// Cubre CA15 (PLAN.md §6 y §7, decisión P1=(a) de §12):
//   - `src/models/user.js`: tilde `assigned_clients_scope_enabled` en el grupo «Generales» (checkbox, value 0,
//     `v_if_function: 'is_owner_v_if_function'`, texto y descripciones).
//   - `src/mixins/generals.js`: computed `assigned_clients_scope` (true sólo si el payload trae `=== true`).
//   - `NavComponent.vue`: con el flag, sólo la pestaña «clientes» (sin planes de pago ni vendedores).
//   - `clients/Index.vue`, `LimitesDeCredito.vue`: sin «Nuevo», sin crear comprador, sin guardar límites.
//   - Modal de cuenta corriente (`BtnPagoNotaCredito`, `BtnSaldoInicial`, `List`, `Nav`): sin cobrar, notas, saldo
//     inicial, eliminar movimientos, cerrar venta ni «Chequear saldos».
//   - `SelectClient.vue` y `models/budget.js`: mandan siempre `catalogo_de_seleccion: 1`.
//
// Corre con node puro (sin node_modules, sin babel): se leen los .js/.vue de src/ como texto; los módulos de datos
// (`models/*.js`) se cargan con vm y las computed de los .vue/mixins se extraen por texto y se ejecutan con un
// `this` de mentira. Hoy nada de esto existe: el test nace en rojo.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const raiz = path.resolve(__dirname, '..')

/** Clave de la columna nueva de `users` (contrato con empresa-api, PLAN §2.1). */
const CLAVE = 'assigned_clients_scope_enabled'

/** Texto exacto del tilde (PLAN §2.7 y CA1). */
const TEXTO = 'Vendedores: consulta de cuentas corrientes sólo de sus clientes asignados'

/** Clave del payload de sesión con la que la API avisa que el empleado es de sólo lectura (PLAN §2.6). */
const FLAG = 'assigned_clients_scope'

/** Marca de los buscadores de selección (PLAN §2.4, decisión P1=(a)). */
const MARCA_DE_SELECCION = 'catalogo_de_seleccion'

// ---------------------------------------------------------------- utilidades de lectura

/**
 * Lee un archivo de src/ como texto; falla con un mensaje claro si no existe.
 *
 * @param {string} ruta Ruta relativa a src/ ('models/user.js').
 * @returns {string} Contenido del archivo.
 */
function leer(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'falta el archivo src/' + ruta)
	return fs.readFileSync(archivo, 'utf8')
}

/**
 * Carga un módulo de datos ES de src/ sin babel (sólo `export default`, sin imports).
 *
 * @param {string} ruta Ruta relativa a src/ ('models/user.js').
 * @returns {object} El `export default` del módulo.
 */
function cargar_modelo(ruta) {
	const fuente = leer(ruta).replace(/^export default /m, 'exports.default = ')
	const exports = {}
	vm.runInThisContext('(function (exports) {' + fuente + '\n})', { filename: ruta })(exports)
	return exports.default
}

/**
 * Extrae por texto el bloque `{ ... }` de un método o computed (`nombre() {`), contando llaves.
 *
 * @param {string} fuente Texto del archivo.
 * @param {string} nombre Nombre del método o computed.
 * @returns {string|null} El bloque con sus llaves, o null si no existe.
 */
function extraer_bloque(fuente, nombre) {
	const inicio = new RegExp('(^|[^\\w.$])' + nombre + '\\s*\\([^)]*\\)\\s*\\{', 'm').exec(fuente)
	if (!inicio) {
		return null
	}
	const abre = inicio.index + inicio[0].length - 1
	let nivel = 0
	for (let i = abre; i < fuente.length; i++) {
		if (fuente[i] === '{') {
			nivel++
		} else if (fuente[i] === '}') {
			nivel--
			if (nivel === 0) {
				return fuente.slice(abre, i + 1)
			}
		}
	}
	return null
}

/**
 * Ejecuta un método o computed extraído del texto con un `this` de mentira.
 *
 * @param {string} fuente Texto del archivo.
 * @param {string} nombre Nombre del método o computed.
 * @param {object} contexto Lo que hace de `this`.
 * @returns {*} El valor que devuelve.
 */
function ejecutar(fuente, nombre, contexto) {
	const bloque = extraer_bloque(fuente, nombre)
	assert.ok(bloque, 'no se encontró «' + nombre + '()» en el archivo')
	// eslint-disable-next-line no-new-func
	const funcion = new Function('return function ' + bloque.replace(/^\{/, '() {'))()
	return funcion.call(contexto)
}

// ---------------------------------------------------------------- utilidades de plantilla Vue

/** Etiquetas HTML sin cierre que el recorrido de plantillas no debe esperar cerradas. */
const SIN_CIERRE = ['br', 'hr', 'img', 'input', 'meta', 'link']

/**
 * Recorre el `<template>` de un .vue y devuelve cada elemento con el texto de su etiqueta de apertura y si él o
 * alguno de sus ancestros menciona `assigned_clients_scope` en su apertura (v-if, v-show, :disabled…).
 *
 * @param {string} fuente Texto del .vue.
 * @returns {Array<{nombre: string, apertura: string, protegido: boolean}>} Elementos en orden de aparición.
 */
function elementos_de_plantilla(fuente) {
	const fin = fuente.indexOf('<script')
	let plantilla = fuente.slice(fuente.indexOf('<template>') + '<template>'.length, fin < 0 ? undefined : fin)
	plantilla = plantilla.replace(/<!--[\s\S]*?-->/g, '')
	const elementos = []
	const pila = []
	let i = 0
	while (i < plantilla.length) {
		if (plantilla[i] !== '<') {
			i++
			continue
		}
		// Cierre: </nombre>
		const cierre = /^<\/([\w-]+)\s*>/.exec(plantilla.slice(i))
		if (cierre) {
			pila.pop()
			i += cierre[0].length
			continue
		}
		const nombre_coincide = /^<([\w-]+)/.exec(plantilla.slice(i))
		if (!nombre_coincide) {
			i++
			continue
		}
		// Apertura: se lee hasta el `>` que no esté dentro de comillas.
		let j = i + nombre_coincide[0].length
		let comilla = null
		while (j < plantilla.length) {
			const c = plantilla[j]
			if (comilla) {
				if (c === comilla) {
					comilla = null
				}
			} else if (c === '"' || c === "'") {
				comilla = c
			} else if (c === '>') {
				break
			}
			j++
		}
		const apertura = plantilla.slice(i, j + 1)
		const nombre = nombre_coincide[1]
		const protegido = pila.some(p => p.protegido) || /assigned_clients_scope/.test(apertura)
		elementos.push({ nombre, apertura, protegido })
		const autocerrada = apertura.endsWith('/>') || SIN_CIERRE.indexOf(nombre) >= 0
		if (!autocerrada) {
			pila.push({ nombre, protegido })
		}
		i = j + 1
	}
	return elementos
}

/**
 * Elementos de una plantilla con ese nombre de etiqueta, filtrados por un texto que tiene que aparecer en su apertura.
 *
 * @param {string} fuente Texto del .vue.
 * @param {string} nombre Nombre de la etiqueta ('b-button').
 * @param {RegExp|null} filtro Filtro sobre la apertura (null = todos).
 * @returns {Array<object>} Elementos que cumplen.
 */
function elementos(fuente, nombre, filtro) {
	return elementos_de_plantilla(fuente).filter(e => e.nombre === nombre && (!filtro || filtro.test(e.apertura)))
}

// ---------------------------------------------------------------- CA15: la opción por negocio (Configuración)

test('CA15: models/user.js trae el tilde assigned_clients_scope_enabled dentro del grupo «Generales»', () => {
	const props = cargar_modelo('models/user.js').properties

	const indice = props.findIndex(p => p.key === CLAVE)
	assert.ok(indice >= 0, 'falta la propiedad ' + CLAVE + ' en models/user.js')
	const propiedad = props[indice]

	// Tiene que estar entre el group_title «Generales» y el siguiente group_title.
	const inicio = props.findIndex(p => p.group_title === 'Generales')
	assert.ok(inicio >= 0 && inicio < indice, 'la propiedad debe estar después del group_title «Generales»')
	const siguiente = props.findIndex((p, i) => i > inicio && p.group_title)
	assert.ok(siguiente < 0 || indice < siguiente, 'la propiedad debe estar dentro del grupo «Generales», no en otro')

	// Forma del tilde: checkbox apagado, sólo para el dueño, con el texto pedido y sus descripciones.
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.value, 0)
	assert.equal(propiedad.v_if_function, 'is_owner_v_if_function')
	assert.equal(propiedad.text, TEXTO)
	assert.ok(Array.isArray(propiedad.descriptions) && propiedad.descriptions.length >= 2,
		'el tilde explica qué hace, cómo se asigna el permiso y qué pasa al apagarla (al menos 2 descripciones)')
	propiedad.descriptions.forEach(descripcion => {
		assert.equal(typeof descripcion, 'string')
		assert.ok(descripcion.trim().length > 0)
	})
	// Las descripciones nombran el permiso y la opción de apagarla (PLAN §10: activación y desactivación).
	const todo = propiedad.descriptions.join(' ')
	assert.match(todo, /Ver sólo los clientes asignados/, 'la descripción nombra el permiso que se asigna por empleado')
	assert.match(todo, /Perfil de Vendedor/, 'la descripción nombra el Perfil de Vendedor del empleado')
})

test('CA15: el tilde de la opción es único y no hay claves repetidas en models/user.js', () => {
	const props = cargar_modelo('models/user.js').properties
	assert.equal(props.filter(p => p.key === CLAVE).length, 1, 'el tilde existe una sola vez')
})

// ---------------------------------------------------------------- CA15: el flag de sesión

test('CA15: mixins/generals.js expone la computed assigned_clients_scope (true sólo si la sesión trae true)', () => {
	const fuente = leer('mixins/generals.js')

	assert.ok(extraer_bloque(fuente, 'assigned_clients_scope'), 'falta la computed assigned_clients_scope en mixins/generals.js')

	assert.equal(ejecutar(fuente, 'assigned_clients_scope', { user: { assigned_clients_scope: true } }), true,
		'con la clave en true el empleado es de sólo lectura')
	assert.equal(ejecutar(fuente, 'assigned_clients_scope', { user: { assigned_clients_scope: false } }), false)
	assert.equal(ejecutar(fuente, 'assigned_clients_scope', { user: {} }), false, 'sin la clave (API vieja, dueño, otros empleados) no cambia nada')
	assert.equal(ejecutar(fuente, 'assigned_clients_scope', { user: null }), false, 'sin sesión no hay flag')
})

// ---------------------------------------------------------------- CA15: la vista Clientes

test('CA15: NavComponent sólo agrega la pestaña «clientes» con el flag; sin él, las tres de siempre', () => {
	const fuente = leer('components/client/components/NavComponent.vue')

	const nombres = (flag) => ejecutar(fuente, 'items', {
		user: {},
		can: () => true,
		assigned_clients_scope: flag,
	}).map(item => item.name)

	assert.deepEqual(nombres(true), ['clientes'], 'el limitado ve sólo la pestaña de clientes')
	assert.deepEqual(nombres(false), ['clientes', 'planes de pago', 'vendedores'], 'los demás ven las tres, como hoy')
})

test('CA15: clients/Index.vue pasa show_btn_create negado y no ofrece crear comprador al limitado', () => {
	const fuente = leer('components/client/components/clients/Index.vue')

	const vistas = elementos(fuente, 'view-component', null)
	assert.equal(vistas.length, 1, 'la vista usa un view-component')
	assert.match(vistas[0].apertura, /:show_btn_create="[^"]*!\s*assigned_clients_scope[^"]*"/,
		'el botón «Nuevo» se muestra sólo si el empleado no es de sólo lectura')

	const compradores = elementos(fuente, 'create-buyer', null)
	assert.ok(compradores.length >= 1, 'sigue existiendo create-buyer para los demás')
	compradores.forEach(elemento => {
		assert.ok(elemento.protegido, 'create-buyer no se muestra con assigned_clients_scope: ' + elemento.apertura)
	})
})

test('CA15: LimitesDeCredito.vue no deja guardar límites al limitado', () => {
	const fuente = leer('components/client/components/clients/LimitesDeCredito.vue')

	const guardar = elementos(fuente, 'b-button', /guardar\(/)
	assert.equal(guardar.length, 1, 'hay un botón Guardar')
	assert.ok(guardar[0].protegido, 'el botón Guardar queda oculto o deshabilitado con assigned_clients_scope: ' + guardar[0].apertura)
})

// ---------------------------------------------------------------- CA15: el modal de cuenta corriente

test('CA15: BtnPagoNotaCredito.vue esconde cobrar, notas de crédito/débito y consolidar al limitado', () => {
	const fuente = leer('components/common/current-acounts/BtnPagoNotaCredito.vue')

	const botones = elementos(fuente, 'b-button', null)
	assert.ok(botones.length >= 3, 'el componente tiene sus botones de escritura')
	botones.forEach(boton => {
		assert.ok(boton.protegido, 'botón visible con assigned_clients_scope: ' + boton.apertura)
	})
})

test('CA15: BtnSaldoInicial.vue no ofrece el saldo inicial al limitado', () => {
	const fuente = leer('components/common/current-acounts/BtnSaldoInicial.vue')

	const botones = elementos(fuente, 'b-button', null)
	assert.equal(botones.length, 1, 'un solo botón')

	const en_la_plantilla = botones[0].protegido
	const en_mostrar = /assigned_clients_scope/.test(extraer_bloque(fuente, 'mostrar') || '')

	assert.ok(en_la_plantilla || en_mostrar, 'el botón o la computed `mostrar` tienen que considerar assigned_clients_scope')
})

test('CA15: List.vue esconde «cerrar venta» y «eliminar movimiento» al limitado', () => {
	const fuente = leer('components/common/current-acounts/List.vue')

	const cerrar = elementos(fuente, 'cerrar-venta', null)
	assert.ok(cerrar.length >= 1, 'List.vue sigue ofreciendo cerrar-venta a los demás')
	cerrar.forEach(elemento => {
		assert.ok(elemento.protegido, 'cerrar-venta visible con assigned_clients_scope: ' + elemento.apertura)
	})

	const eliminar = elementos(fuente, 'b-button', /deleteCurrentAcount/)
	assert.equal(eliminar.length, 1, 'hay un botón de eliminar movimiento')

	const en_la_plantilla = eliminar[0].protegido
	const en_can_delete = /assigned_clients_scope/.test(extraer_bloque(fuente, 'canDelete') || '')

	assert.ok(en_la_plantilla || en_can_delete, 'el botón o `canDelete` tienen que considerar assigned_clients_scope')
})

test('CA15: Nav.vue esconde «Chequear saldos» al limitado (recalcula = escribe)', () => {
	const fuente = leer('components/common/current-acounts/Nav.vue')

	const chequear = elementos(fuente, 'btn-loader', /checkSaldos/)
	assert.equal(chequear.length, 1, 'hay un botón «Chequear saldos»')
	assert.ok(chequear[0].protegido, 'el botón queda oculto con assigned_clients_scope: ' + chequear[0].apertura)
})

// ---------------------------------------------------------------- CA15: los buscadores de selección (P1 = a)

test('CA15: SelectClient.vue (Vender) manda siempre catalogo_de_seleccion, con y sin filtro por sucursal', () => {
	const fuente = leer('components/vender/components/stage-1/SelectClient.vue')

	const marca = lista => lista.filter(item => item.key === MARCA_DE_SELECCION)

	// Sin la extensión de sucursales (hoy devuelve []): la marca viaja igual.
	const sin_sucursal = ejecutar(fuente, 'props_to_send_to_api', {
		hasExtencion: () => false,
		$store: { state: { vender: { address_id: 0 } } },
	})
	assert.equal(marca(sin_sucursal).length, 1, 'sin filtro de sucursal, la marca viaja una vez')
	assert.ok([1, true, '1'].indexOf(marca(sin_sucursal)[0].value) >= 0, 'la marca vale 1')

	// Con la extensión y una sucursal elegida: el filtro de sucursal sigue y la marca se suma.
	const con_sucursal = ejecutar(fuente, 'props_to_send_to_api', {
		hasExtencion: () => true,
		$store: { state: { vender: { address_id: 7 } } },
	})
	assert.equal(marca(con_sucursal).length, 1, 'con filtro de sucursal, la marca viaja una vez')
	assert.deepEqual(con_sucursal.filter(item => item.key === 'address_id_con_nulos'), [{ key: 'address_id_con_nulos', value: 7 }],
		'el filtro por sucursal sigue igual')
})

test('CA15: models/budget.js (Presupuestos) manda catalogo_de_seleccion en la búsqueda del cliente', () => {
	const props = cargar_modelo('models/budget.js').properties

	const cliente = props.find(p => p.key === 'client_id')
	assert.ok(cliente, 'el modelo de presupuesto tiene la propiedad Cliente')
	assert.equal(cliente.search_from_api, true, 'sigue buscando contra la API')

	assert.ok(Array.isArray(cliente.props_to_send_to_api), 'la propiedad Cliente declara props_to_send_to_api')
	const marca = cliente.props_to_send_to_api.filter(item => item.key === MARCA_DE_SELECCION)
	assert.equal(marca.length, 1, 'manda la marca de selección una vez')
	assert.ok([1, true, '1'].indexOf(marca[0].value) >= 0, 'la marca vale 1')
})

test('CA15: el flag de sesión se llama igual en todos los archivos que lo consumen', () => {
	// Guarda contra un typo entre archivos: la clave del payload y la computed son la misma.
	const consumidores = [
		'components/client/components/NavComponent.vue',
		'components/client/components/clients/Index.vue',
		'components/client/components/clients/LimitesDeCredito.vue',
		'components/common/current-acounts/BtnPagoNotaCredito.vue',
		'components/common/current-acounts/Nav.vue',
	]
	consumidores.forEach(ruta => {
		assert.match(leer(ruta), new RegExp('\\b' + FLAG + '\\b'), ruta + ' tiene que consultar ' + FLAG)
	})
})
