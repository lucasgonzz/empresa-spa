// Ticket #221 (misión soporte-t221-m60): línea informativa en el pie del Ticket 2.0 con el porcentaje y el
// importe que se descontó automáticamente por pagar en Efectivo/Transferencia. Es sólo una línea: el TOTAL,
// el corrido del pie y lo que se cobra no cambian. La opción es por negocio (apagada por defecto) y el importe
// sale de lo guardado en la venta, nunca de la configuración actual.
//
// Cubre CA1, CA3, CA5, CA7, CA8 y CA9 de la parte JS (PLAN.md §6 y §7). Usa los mismos números que los
// tests de empresa-api.
//
// Corre con node puro (sin node_modules, sin babel): `cargar_fuente` lee el .js de src/ como texto, le
// convierte los `export` a asignaciones sobre `exports` y lo ejecuta con vm.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const raiz = path.resolve(__dirname, '..')

/**
 * Carga un módulo ES de src/ sin babel: sólo convierte `export default`, `export function|const|let` y
 * `export { a, b }`, que es todo lo que usan estos archivos (no resuelve imports).
 *
 * @param {string} ruta Ruta relativa a src/ ('utils/descuento_automatico_del_ticket.js').
 * @returns {object} exports del módulo. Si el archivo no existe, falla con un mensaje claro.
 */
function cargar_fuente(ruta) {
	const archivo = path.join(raiz, 'src', ruta)
	assert.ok(fs.existsSync(archivo), 'falta el archivo src/' + ruta)
	let fuente = fs.readFileSync(archivo, 'utf8')
	// Imports `{ a, b } from '@/x'` o './x': carga ese módulo con este mismo cargador y define a, b.
	const importados = []
	fuente = fuente.replace(/^import \{([^}]*)\} from '([^']+)'\s*$/gm, (_, nombres, origen) => {
		const destino = origen.startsWith('@/') ? origen.slice(2) : path.relative(path.join(raiz, 'src'),
			path.resolve(path.dirname(archivo), origen))
		importados.push(destino.endsWith('.js') ? destino : destino + '.js')
		return 'const {' + nombres + '} = __importados[' + (importados.length - 1) + ']'
	})
	fuente = fuente
		.replace(/^export default /gm, 'exports.default = ')
		.replace(/^export (async )?function (\w+)/gm, 'exports.$2 = $2; $1function $2')
		.replace(/^export (const|let|var) (\w+)/gm, '$1 $2 = exports.$2')
		.replace(/^export \{([^}]*)\}/gm, (_, nombres) => nombres.split(',').map(n => n.trim()).filter(Boolean)
			.map(n => 'exports.' + n + ' = ' + n + ';').join('\n'))
	const exports = {}
	const __importados = importados.map(ruta_importada => cargar_fuente(ruta_importada))
	vm.runInThisContext('(function (exports, __importados) {' + fuente + '\n})', { filename: archivo })(exports, __importados)
	return exports
}

/** Utilidad pura del plan §2.5 (no existe todavía: los tests nacen en rojo). */
function util() {
	return cargar_fuente('utils/descuento_automatico_del_ticket.js')
}

/** Mixin real del pie del Ticket 2.0. */
function mixin() {
	return cargar_fuente('mixins/sale/print_ticket/descuentos_recargos.js').default
}

/** Formato de price(x, false) del SPA: $ con dos decimales y coma. */
function price_falso(valor) {
	return '$' + Number(valor).toFixed(2).replace('.', ',')
}

/** wrapText real de print_ticket/index.js (copiado: el archivo importa módulos que no se cargan acá). */
function wrap_text_falso(text, maxLength) {
	const words = text.split(' ')
	const lines = []
	let currentLine = ''
	words.forEach(word => {
		if ((currentLine + word).length > maxLength) {
			lines.push(currentLine.trim())
			currentLine = word + ' '
		} else {
			currentLine += word + ' '
		}
	})
	if (currentLine.trim().length > 0) {
		lines.push(currentLine.trim())
	}
	return lines
}

/**
 * Arma el `this` falso del mixin: sus métodos reales más lo que pone Vue/el ticket (owner, sale_to_print,
 * content, price, porcentaje_es, wrapText, TICKET_WIDTH).
 *
 * @param {object} sale Venta a imprimir.
 * @param {object|null} owner Dueño (con o sin la opción).
 * @returns {object}
 */
function contexto(sale, owner) {
	const metodos = mixin().methods
	const ctx = Object.assign({}, metodos, {
		owner: owner,
		sale_to_print: sale,
		content: ['TOTAL A PAGAR: ' + price_falso(sale.total) + '\n'],
		price: price_falso,
		porcentaje_es: n => String(n).replace('.', ','),
		wrapText: wrap_text_falso,
		TICKET_WIDTH: 48,
	})
	Object.keys(metodos).forEach(nombre => {
		ctx[nombre] = metodos[nombre].bind(ctx)
	})
	return ctx
}

/** Corre el método nuevo del mixin y devuelve las líneas agregadas al ticket (sin salto) y el contexto. */
function lineas_agregadas(sale, owner) {
	const ctx = contexto(sale, owner)
	const antes = ctx.content.length
	assert.equal(typeof ctx.descuento_automatico_informativo, 'function', 'falta descuento_automatico_informativo() en el mixin')
	ctx.descuento_automatico_informativo()
	return { ctx, lineas: ctx.content.slice(antes).map(l => l.replace(/\n$/, '')) }
}

/** Une las líneas que wrapText partió: toda línea que no arranca con "Incluye" continúa la anterior. */
function unir_partidas(lineas) {
	const unidas = []
	lineas.forEach(l => {
		if (/^Incluye/.test(l) || !unidas.length) { unidas.push(l) } else { unidas[unidas.length - 1] += ' ' + l }
	})
	return unidas
}

const prendida = { sale_ticket_show_payment_discount: 1 }

// ---------------------------------------------------------------- ventas de ejemplo (mismos números del plan)

/** Venta íntegra del ticket 221: renglón de $100 con 5% Efectivo, sub_total 95, total 95, pivot (95, 5, null). */
function venta_integra() {
	return {
		sub_total: 95, total: 95, discounts: [], surchages: [],
		current_acount_payment_methods: [
			{ id: 3, name: 'Efectivo', pivot: { amount: 95, discount_percentage: 5, discount_amount: null } },
		],
	}
}

/** Mixto: bruto 100 = Efectivo 50 + Tarjeta 50, Efectivo 5% → descuento 2,50, total 97,50 (pivot con auto_*). */
function venta_mixta() {
	return {
		sub_total: 100, total: 97.5, discounts: [], surchages: [],
		current_acount_payment_methods: [
			{ id: 3, name: 'Efectivo', pivot: { amount: 47.5, discount_percentage: null, discount_amount: null, auto_discount_amount: '2.50', auto_discount_percentage: '5.00' } },
			{ id: 2, name: 'Tarjeta', pivot: { amount: 50, discount_percentage: null, discount_amount: null, auto_discount_amount: null, auto_discount_percentage: null } },
		],
	}
}

/** Mixto con dos elegibles: Efectivo 60 (10%) + Transferencia 40 (5%) → 6,00 + 2,00, total 92. */
function venta_mixta_dos() {
	return {
		sub_total: 100, total: 92, discounts: [], surchages: [],
		current_acount_payment_methods: [
			{ id: 3, name: 'Efectivo', pivot: { amount: 54, auto_discount_amount: 6, auto_discount_percentage: 10 } },
			{ id: 4, name: 'Transferencia', pivot: { amount: 38, auto_discount_amount: 2, auto_discount_percentage: 5 } },
		],
	}
}

/** Legado: pivot con amount 100, pct 5, discount_amount 5; total 95, sub_total 100. */
function venta_legado() {
	return {
		sub_total: 100, total: 95, discounts: [], surchages: [],
		current_acount_payment_methods: [
			{ id: 3, name: 'Efectivo', pivot: { amount: 100, discount_percentage: 5, discount_amount: 5 } },
		],
	}
}

/** Medio único con el porcentaje que se pida y el sub_total que se pida. */
function venta_con_pct(pct, sub_total) {
	const venta = venta_integra()
	venta.sub_total = sub_total
	venta.current_acount_payment_methods[0].pivot.discount_percentage = pct
	return venta
}

// ---------------------------------------------------------------- CA1

test('CA1: models/user.js trae el checkbox sale_ticket_show_payment_discount dentro del grupo del ticket de venta', () => {
	// models/user.js es `export default { properties: [...] }` sin imports: se carga igual que el resto.
	const modelo = cargar_fuente('models/user.js').default
	const props = modelo.properties
	const indice_grupo = props.findIndex(p => p.group_title === 'Configuración del ticket de venta')
	assert.ok(indice_grupo >= 0, 'no está el grupo "Configuración del ticket de venta"')
	const indice_siguiente = props.findIndex((p, i) => i > indice_grupo && p.group_title)
	const fin = indice_siguiente === -1 ? props.length : indice_siguiente
	const item = props.slice(indice_grupo + 1, fin).find(p => p.key === 'sale_ticket_show_payment_discount')
	assert.ok(item, 'el checkbox sale_ticket_show_payment_discount no está dentro del grupo del ticket de venta')
	assert.equal(item.type, 'checkbox')
	assert.equal(item.value, 0)
	assert.equal(item.text, 'Mostrar en el ticket el descuento por medio de pago')
	assert.ok(Array.isArray(item.descriptions) && item.descriptions.length >= 1, 'lleva descriptions')
})

// ---------------------------------------------------------------- CA3: venta íntegra

test('CA3: renglones_descuento_automatico de la venta íntegra da Efectivo 5% por $5', () => {
	const { renglones_descuento_automatico } = util()
	assert.deepEqual(renglones_descuento_automatico(venta_integra()), [{ medio: 'Efectivo', porcentaje: 5, importe: 5 }])
})

test('CA3: con decimales como string de Laravel ("95.00", "5.00") da lo mismo', () => {
	const { renglones_descuento_automatico } = util()
	const venta = venta_integra()
	venta.sub_total = '95.00'
	venta.current_acount_payment_methods[0].pivot.discount_percentage = '5.00'
	assert.deepEqual(renglones_descuento_automatico(venta), [{ medio: 'Efectivo', porcentaje: 5, importe: 5 }])
})

test('CA3: el pie de hoy sigue devolviendo [] y con la opción prendida se agrega la línea informativa sin tocar el TOTAL', () => {
	const venta = venta_integra()
	assert.deepEqual(contexto(venta, prendida).renglones_pie_descuentos_y_recargos(), [])
	const { ctx, lineas } = lineas_agregadas(venta, prendida)
	assert.equal(lineas.join(' '), 'Incluye descuento por pago en Efectivo (5%): $5,00')
	assert.ok(!lineas.some(l => /TOTAL/.test(l)), 'la línea no debe decir TOTAL')
	assert.equal(ctx.content[0], 'TOTAL A PAGAR: $95,00\n', 'el TOTAL queda intacto y primero')
	assert.equal(venta.total, 95)
	assert.deepEqual(ctx.renglones_pie_descuentos_y_recargos(), [], 'el corrido del pie no cambia')
})

// ---------------------------------------------------------------- CA5: mixto

test('CA5: mixto, sólo la parte elegible (Efectivo 5% por $2,50) y nada de Tarjeta', () => {
	const { renglones_descuento_automatico } = util()
	assert.deepEqual(renglones_descuento_automatico(venta_mixta()), [{ medio: 'Efectivo', porcentaje: 5, importe: 2.5 }])
	const { lineas: partidas } = lineas_agregadas(venta_mixta(), prendida)
	const lineas = unir_partidas(partidas)
	assert.deepEqual(lineas, ['Incluye descuento por pago en Efectivo (5%): $2,50'])
	assert.ok(!lineas.join(' ').includes('Tarjeta'))
})

test('CA5: mixto con dos elegibles da dos líneas en el orden del pivot y el total sigue en 92', () => {
	const { renglones_descuento_automatico } = util()
	assert.deepEqual(renglones_descuento_automatico(venta_mixta_dos()), [
		{ medio: 'Efectivo', porcentaje: 10, importe: 6 },
		{ medio: 'Transferencia', porcentaje: 5, importe: 2 },
	])
	const { ctx, lineas: partidas } = lineas_agregadas(venta_mixta_dos(), prendida)
	const lineas = unir_partidas(partidas)
	assert.deepEqual(lineas, [
		'Incluye descuento por pago en Efectivo (10%): $6,00',
		'Incluye descuento por pago en Transferencia (5%): $2,00',
	])
	assert.equal(ctx.sale_to_print.total, 92)
})

// ---------------------------------------------------------------- CA7: sin descuento no hay línea

test('CA7: medio único con porcentaje null, 0 o -10 (recargo) no da renglón ni línea', () => {
	const { renglones_descuento_automatico } = util()
	;[null, 0, -10].forEach(pct => {
		assert.deepEqual(renglones_descuento_automatico(venta_con_pct(pct, 100)), [], 'pct ' + pct)
		assert.deepEqual(lineas_agregadas(venta_con_pct(pct, 100), prendida).lineas, [], 'pct ' + pct)
	})
})

test('CA7: venta a cuenta corriente (sin pivot) no da línea', () => {
	const { renglones_descuento_automatico } = util()
	const venta = { sub_total: 100, total: 100, discounts: [], surchages: [], current_acount_payment_methods: [] }
	assert.deepEqual(renglones_descuento_automatico(venta), [])
	assert.deepEqual(lineas_agregadas(venta, prendida).lineas, [])
})

test('CA7: mixto histórico (filas sin auto_* ni discount_amount) no se infiere del residuo', () => {
	const { renglones_descuento_automatico } = util()
	const venta = {
		sub_total: 100, total: 97.5, discounts: [], surchages: [],
		current_acount_payment_methods: [
			{ id: 3, name: 'Efectivo', pivot: { amount: 47.5, discount_percentage: null, discount_amount: null } },
			{ id: 2, name: 'Tarjeta', pivot: { amount: 50, discount_percentage: null, discount_amount: null } },
		],
	}
	assert.deepEqual(renglones_descuento_automatico(venta), [])
	assert.deepEqual(lineas_agregadas(venta, prendida).lineas, [])
})

test('CA7: sub_total null con porcentaje 5 informa el porcentaje sin importe', () => {
	const { renglones_descuento_automatico } = util()
	assert.deepEqual(renglones_descuento_automatico(venta_con_pct(5, null)), [{ medio: 'Efectivo', porcentaje: 5, importe: null }])
	assert.deepEqual(lineas_agregadas(venta_con_pct(5, null), prendida).lineas, ['Incluye descuento por pago en Efectivo (5%)'])
})

// ---------------------------------------------------------------- CA8: opción apagada = ticket de hoy

test('CA8: con la opción apagada (0, false, sin la clave, sin owner) el contenido es idéntico al de hoy', () => {
	const ventas = [venta_integra(), venta_mixta(), venta_mixta_dos(), venta_legado()]
	const duenos = [{ sale_ticket_show_payment_discount: 0 }, { sale_ticket_show_payment_discount: false }, {}, null]
	ventas.forEach(venta => {
		duenos.forEach(owner => {
			const { ctx, lineas } = lineas_agregadas(venta, owner)
			assert.deepEqual(lineas, [], 'no debe agregar nada con owner ' + JSON.stringify(owner))
			assert.ok(!ctx.content.some(l => /^Incluye descuento/.test(l)))
			assert.deepEqual(ctx.content, ['TOTAL A PAGAR: ' + price_falso(venta.total) + '\n'])
		})
	})
})

test('CA8: la opción apagada no cambia el corrido del pie (descuentos_y_recargos) de la venta legado', () => {
	const apagado = contexto(venta_legado(), { sale_ticket_show_payment_discount: 0 })
	const encendido = contexto(venta_legado(), prendida)
	assert.deepEqual(encendido.renglones_pie_descuentos_y_recargos(), apagado.renglones_pie_descuentos_y_recargos())
})

// ---------------------------------------------------------------- CA9: legado y factores directos

test('CA9: legado con discount_amount 5 usa ese importe, el renglón "Desc" del corrido queda igual y no se resta dos veces', () => {
	const { renglones_descuento_automatico } = util()
	assert.deepEqual(renglones_descuento_automatico(venta_legado()), [{ medio: 'Efectivo', porcentaje: 5, importe: 5 }])
	const { ctx, lineas: partidas } = lineas_agregadas(venta_legado(), prendida)
	const lineas = unir_partidas(partidas)
	assert.deepEqual(lineas, ['Incluye descuento por pago en Efectivo (5%): $5,00'])
	const pie = ctx.renglones_pie_descuentos_y_recargos()
	assert.ok(pie.some(r => r.etiqueta === 'Desc $5,00 Efe'), 'el renglón Desc $5,00 Efe del corrido sigue igual')
	assert.equal(ctx.sale_to_print.total, 95)
})

test('CA9: con descuento directo a los renglones (10%) y pct 5 la línea sale sin importe', () => {
	const { renglones_descuento_automatico } = util()
	const venta = venta_con_pct(5, 90)
	venta.aplicar_descuentos_directo_a_items = 1
	venta.discounts = [{ pivot: { percentage: 10 } }]
	assert.deepEqual(renglones_descuento_automatico(venta), [{ medio: 'Efectivo', porcentaje: 5, importe: null }])
	assert.deepEqual(lineas_agregadas(venta, prendida).lineas, ['Incluye descuento por pago en Efectivo (5%)'])
})

test('CA9: medio único con discount_amount 0 se trata como ausente y calcula el importe (R3, igual que PHP)', () => {
	const { renglones_descuento_automatico } = util()
	const venta = venta_integra()
	venta.current_acount_payment_methods[0].pivot.discount_amount = 0
	assert.deepEqual(renglones_descuento_automatico(venta), [{ medio: 'Efectivo', porcentaje: 5, importe: 5 }])
	assert.deepEqual(lineas_agregadas(venta, prendida).lineas.join(' '), 'Incluye descuento por pago en Efectivo (5%): $5,00')
})
