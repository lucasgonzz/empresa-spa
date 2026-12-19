// Ticket #249 (misión soporte-t249-m80): botón «Imprimir ticket» en los movimientos de depósito guardados.
// El ticket lo arma la API (ESC/POS, sin precios); la SPA sólo decide si muestra el botón, valida el ancho
// del puesto, y manda los mismos bytes por el agente de impresión o por QZ Tray.
//
// Cubre CA13, CA14, CA15 y CA16 (PLAN.md §6 y §7). CA17 (interfaz real) se verifica en el navegador.
//
// Corre con node puro (sin node_modules, sin babel): `cargar_fuente` lee el .js de src/ como texto, le
// convierte los `export` a asignaciones sobre `exports` y lo ejecuta con vm. El módulo no importa nada.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const raiz = path.resolve(__dirname, '..')

/** Carpeta de los componentes del modal de movimientos de depósito. */
const CARPETA_MODAL = 'components/listado/components/horizontal-nav/deposit-movements/modal/'

/**
 * Carga un módulo ES de src/ sin babel (convierte `export default`, `export function|const|let`).
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {object} exports del módulo. Si el archivo no existe, falla con un mensaje claro.
 */
function cargar_fuente(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'falta el archivo src/' + ruta)
	let fuente = fs.readFileSync(archivo, 'utf8')
	fuente = fuente
		.replace(/^export default /gm, 'exports.default = ')
		.replace(/^export (async )?function (\w+)/gm, 'exports.$2 = $2; $1function $2')
		.replace(/^export (const|let|var) (\w+)/gm, '$1 $2 = exports.$2')
	const exports = {}
	vm.runInThisContext('(function (exports) {' + fuente + '\n})', { filename: archivo })(exports)
	return exports
}

/** Módulo puro de la misión. */
function util() {
	return cargar_fuente('utils/deposit_movement_thermal_ticket.js')
}

/** Lee un archivo de src/ como texto (falla con mensaje claro si no existe). */
function leer(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'falta el archivo src/' + ruta)
	return fs.readFileSync(archivo, 'utf8')
}

/** Mensaje de ancho incompatible del contrato (idéntico al 422 de la API). */
function mensaje_ancho(x) {
	return 'El ancho configurado en este puesto (' + x + ' mm) no corresponde a un rollo de ticket. '
		+ 'Configurá un rollo de entre 40 y 120 mm (por ejemplo 55, 58 u 80 mm) en la impresora del puesto.'
}

// ---------------------------------------------------------------- CA13

test('CA13: el botón se oculta con la opción apagada, sin id o con transferencia', () => {
	const { show_thermal_ticket_button } = util()
	const model = { id: 5 }
	;[0, false, undefined, null, '0'].forEach(valor => {
		assert.equal(show_thermal_ticket_button(model, { deposit_movement_thermal_ticket: valor }), false, 'valor ' + valor)
	})
	assert.equal(show_thermal_ticket_button(model, {}), false)
	assert.equal(show_thermal_ticket_button(model, null), false)
	assert.equal(show_thermal_ticket_button({}, { deposit_movement_thermal_ticket: 1 }), false)
	assert.equal(show_thermal_ticket_button(null, { deposit_movement_thermal_ticket: 1 }), false)
	assert.equal(show_thermal_ticket_button({ id: 5, transfer_status: 'pedido' }, { deposit_movement_thermal_ticket: 1 }), false)
})

test('CA13: el botón se muestra con la opción prendida (1, true, "1") y un movimiento guardado', () => {
	const { show_thermal_ticket_button } = util()
	;[1, true, '1'].forEach(valor => {
		assert.equal(show_thermal_ticket_button({ id: 5 }, { deposit_movement_thermal_ticket: valor }), true, 'valor ' + valor)
	})
})

test('CA13: el modal del listado y el de alertas tienen el botón nuevo bajo «Generar PDF»', () => {
	;[
		CARPETA_MODAL + 'Index.vue',
		'components/alertas/components/lista-de-alertas-table/DepositMovements.vue',
	].forEach(ruta => {
		const fuente = leer(ruta)
		const slot = fuente.match(/<template #modal_buttons>([\s\S]*?)<\/template>/)
		assert.ok(slot, ruta + ' sin slot modal_buttons')
		assert.ok(slot[1].includes('<pdf-button'), ruta + ' perdió <pdf-button>')
		assert.ok(slot[1].includes('<thermal-ticket-button'), ruta + ' sin <thermal-ticket-button> en modal_buttons')
		assert.ok(slot[1].indexOf('<pdf-button') < slot[1].indexOf('<thermal-ticket-button'), ruta + ': el botón nuevo va debajo del PDF')
		assert.match(fuente, /ThermalTicketButton:\s*\(\)\s*=>\s*import\(/, ruta + ' sin registro del componente')
	})
})

// ---------------------------------------------------------------- CA14

test('CA14: caracteres por renglón según el ancho del rollo', () => {
	const { chars_per_line } = util()
	assert.equal(chars_per_line(55), 33)
	assert.equal(chars_per_line(58), 34)
	assert.equal(chars_per_line(80), 48)
	assert.equal(chars_per_line(72), 43)
	assert.equal(chars_per_line(40), 24)
})

test('CA14: validate_width acepta 40-120 mm y rechaza el resto con el mensaje del contrato', () => {
	const { validate_width, MIN_WIDTH_MM, MAX_WIDTH_MM } = util()
	assert.equal(MIN_WIDTH_MM, 40)
	assert.equal(MAX_WIDTH_MM, 120)
	;[40, 55, 58, 72, 80, 120].forEach(mm => {
		assert.equal(validate_width(mm).valid, true, mm + ' mm debería ser válido')
	})
	;[30, 121, 0, NaN, 'abc'].forEach(mm => {
		assert.equal(validate_width(mm).valid, false, String(mm) + ' debería ser inválido')
	})
	assert.equal(validate_width(30).message, mensaje_ancho(30))
	assert.equal(validate_width(121).message, mensaje_ancho(121))
})

// ---------------------------------------------------------------- CA15

test('CA15: build_dispatch por agente, por QZ y sin impresora', () => {
	const { build_dispatch } = util()
	const agente = build_dispatch({ origen: 'agente', print_agent_id: 7, nombre: 'EPSON TM-T20' }, 'AAAA')
	assert.deepEqual(JSON.parse(JSON.stringify(agente)), { channel: 'agente', print_agent_id: 7, printer_name: 'EPSON TM-T20' })

	const qz = build_dispatch({ origen: 'qz', print_agent_id: null, nombre: 'POS-58' }, 'AAAA')
	assert.equal(qz.channel, 'qz')
	assert.equal(qz.printer_name, 'POS-58')
	assert.equal(qz.config.encoding, 'ISO-8859-1')
	assert.equal(qz.config.copies, 1)
	assert.equal(qz.config.forceRaw, true)

	assert.equal(build_dispatch(null, 'AAAA'), null)
})

test('CA15: payload_to_content conserva exactamente los bytes (0xA5, 0xA4, 0x1B, 0x1D)', () => {
	const { payload_to_content } = util()
	const original = Buffer.from([0x1B, 0x74, 0x02, 0xA5, 0xA4, 0x0A, 0x1D, 0x56, 0x00]).toString('base64')
	const content = payload_to_content(original)
	assert.ok(Array.isArray(content))
	assert.equal(content.length, 1)
	// Es lo que hace contenido_a_base64 del mixin de venta con cada carácter (todos <= 0xFF).
	assert.equal(btoa(content.join('')), original)
	assert.ok(content.join('').split('').every(c => c.charCodeAt(0) <= 0xFF))
})

// ---------------------------------------------------------------- CA16

test('CA16: error_message devuelve el texto de la API o uno comprensible', () => {
	const { error_message } = util()
	;[403, 404, 422].forEach(status => {
		assert.equal(error_message({ response: { status, data: { message: 'Texto ' + status } } }), 'Texto ' + status)
	})
	assert.equal(error_message({ response: { status: 403, data: {} } }),
		'La impresión de tickets de movimientos de depósito no está activada en este negocio.')
	assert.equal(error_message({ response: { status: 404, data: {} } }), 'No se encontró el movimiento de depósito.')
	assert.equal(error_message(new Error('Network Error')),
		'No se pudo conectar con el sistema para armar el ticket. Revisá la conexión y volvé a intentar.')
})

test('CA16: NO_PRINTER_MESSAGE habla de la impresora y del menú Imprimir', () => {
	const { NO_PRINTER_MESSAGE } = util()
	assert.match(NO_PRINTER_MESSAGE, /impresora/)
	assert.match(NO_PRINTER_MESSAGE, /Imprimir/)
})

test('CA16: sin async/await en el util ni en el botón', () => {
	;['utils/deposit_movement_thermal_ticket.js', CARPETA_MODAL + 'ThermalTicketButton.vue'].forEach(ruta => {
		const fuente = leer(ruta)
		assert.doesNotMatch(fuente, /\basync\b/, ruta + ' usa async')
		assert.doesNotMatch(fuente, /\bawait\b/, ruta + ' usa await')
	})
})

test('CA16: el botón se deshabilita al enviar y no reintenta solo', () => {
	const fuente = leer(CARPETA_MODAL + 'ThermalTicketButton.vue')
	assert.match(fuente, /:disabled="imprimiendo"/)
	assert.match(fuente, /mixins:\s*\[print_ticket\]/)
	assert.match(fuente, /thermal-ticket/)
	assert.doesNotMatch(fuente, /setTimeout/)
	// Ninguna llamada a imprimir( dentro de un .catch(...)
	const catches = fuente.match(/\.catch\(function[\s\S]*?\n\t\t\t\}\)/g) || []
	catches.forEach(bloque => assert.doesNotMatch(bloque, /\.imprimir\(/, 'reintento dentro de .catch'))
	// No toca estilos de control.
	assert.doesNotMatch(fuente, /border-radius|form-control-lg/)
})

test('CA16: models/user.js declara la opción del dueño', () => {
	const fuente = leer('models/user.js')
	const pos = fuente.indexOf("key: 'deposit_movement_thermal_ticket'")
	assert.ok(pos > 0, 'falta la clave deposit_movement_thermal_ticket')
	const bloque = fuente.slice(pos, pos + 600)
	assert.match(bloque, /type: 'checkbox'/)
	assert.match(bloque, /v_if_function: 'is_owner_v_if_function'/)
})
