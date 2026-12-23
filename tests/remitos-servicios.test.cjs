// Aceptación de la misión soporte-t251-m88 (ticket #251), lado SPA: los servicios de una venta que se
// entrega por remitos aparecen en Pendientes y en el formulario Remitir (PLAN §2 SPA y §6).
//
// Qué cubre (CA = criterio de aceptación del PLAN §6):
//  CA1  normalizar_renglones_de_venta con `services` (4º renglón es_servicio, amount '500', clave 'srv-<id>');
//       normalizar_ventas_pendientes + texto_de_renglones_pendientes ("A 10, B 5, C 3, Colocación zz 500").
//  CA2  armar_payload_remito: el renglón de servicio viaja como { service_id, amount } sin lotes ni variante.
//  CA5  problemas_del_remito con el texto de la API para el exceso de un servicio (texto_de_exceso_de_servicio).
//  CA6  sin `services` la salida es la de hoy (mismo input que tests/remitos.test.cjs).
//  CA8  el tilde `delivery_notes_include_services` en src/models/user.js (grupo «Remitos y entregas») y el
//       v_if_function is_owner_con_remitos_v_if_function en src/mixins/generals.js.
//
// Estado esperado ANTES de implementar: fallan por función o clave inexistente (no por sintaxis);
// los tests de CA6 son de regresión y pasan antes y después.
//
// Ejecutar con: node --test tests/remitos-servicios.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
const r = cargar('utils/remitos.js')

/**
 * Exige que el util exporte una función con ese nombre y la devuelve (el rojo es «falta la función»).
 *
 * @param {string} nombre Nombre de la función del contrato del PLAN §2.
 * @returns {Function}
 */
function funcion(nombre) {
	assert.equal(typeof r[nombre], 'function', 'src/utils/remitos.js debe exportar ' + nombre)
	return r[nombre]
}

// Respuesta de `GET api/delivery-notes/sale/{id}` de la venta del fixture F (PLAN §6), opción prendida.
function venta_con_servicio() {
	return {
		sale_id: 5,
		items: [
			{ article_id: 1, article_variant_id: null, article_name: 'A', ordered: '10.00', delivered: '0.00', pending: '10.00', usa_lotes: false, price: '100.00' },
			{ article_id: 2, article_variant_id: null, article_name: 'B', ordered: '5.00', delivered: '0.00', pending: '5.00', usa_lotes: false, price: '200.00' },
			{ article_id: 3, article_variant_id: null, article_name: 'C', ordered: '3.00', delivered: '0.00', pending: '3.00', usa_lotes: false, price: '50.00' },
		],
		services: [
			{ service_id: 77, service_name: 'Colocación zz', ordered: '500.00', delivered: '0.00', credited: '0.00', pending: '500.00', price: '10.00' },
		],
		delivery_notes: [],
	}
}

// ---------------------------------------------------------------- CA1: renglones de la venta

test('CA1 normalizar_renglones_de_venta: con `services` arma un 4º renglón de servicio con 500 por remitir', () => {
	const renglones = r.normalizar_renglones_de_venta(venta_con_servicio())
	assert.equal(renglones.length, 4)
	const servicio = renglones[3]
	assert.equal(servicio.es_servicio, true)
	assert.equal(servicio.service_id, 77)
	assert.equal(servicio.article_id, null)
	assert.equal(servicio.article_variant_id, null)
	assert.equal(servicio.clave, 'srv-77')
	assert.equal(servicio.name, 'Colocación zz')
	assert.equal(servicio.ordered, 500)
	assert.equal(servicio.delivered, 0)
	assert.equal(servicio.pending, 500)
	assert.equal(servicio.price, 10)
	assert.equal(servicio.amount, '500')
	assert.equal(servicio.usa_lotes, false)
	assert.deepEqual(servicio.lots, [])
	// Los tres artículos no son servicio y conservan su clave.
	assert.equal(renglones[0].es_servicio === true, false)
	assert.notEqual(renglones[0].clave, servicio.clave)
})

test('CA1 clave_de_servicio: "srv-" más el id, distinta de la de cualquier artículo', () => {
	assert.equal(funcion('clave_de_servicio')(77), 'srv-77')
	assert.notEqual(funcion('clave_de_servicio')(1), r.clave_de_renglon(1, null))
})

test('CA1 normalizar_renglones_de_venta: servicio sin nombre usa "Servicio <id>" y lo ya remitido por completo queda en 0', () => {
	const renglones = r.normalizar_renglones_de_venta({
		items: [],
		services: [
			{ service_id: 9, ordered: 4, delivered: 4, pending: 0, price: 10 },
			{ service_id: 10, service_name: 'Flete zz', ordered: 2, delivered: 0, pending: 2, price: 300 },
		],
	})
	assert.equal(renglones.length, 2)
	assert.equal(renglones[0].name, 'Servicio 9')
	assert.equal(renglones[0].amount, '0')
	assert.equal(renglones[1].amount, '2')
	assert.equal(renglones[1].es_servicio, true)
})

test('CA1 normalizar_ventas_pendientes + texto_de_renglones_pendientes: "A 10, B 5, C 3, Colocación zz 500"', () => {
	const ventas = r.normalizar_ventas_pendientes({
		models: [{
			sale_id: 5, num: 532, client_name: 'Cliente', pending_amount: 518, ordered_amount: 518,
			items: [
				{ article_id: 1, article_name: 'A', pending: 10 },
				{ article_id: 2, article_name: 'B', pending: 5 },
				{ article_id: 3, article_name: 'C', pending: 3 },
			],
			services: [{ service_id: 77, service_name: 'Colocación zz', pending: 500 }],
		}],
	})
	assert.equal(ventas.length, 1)
	assert.equal(ventas[0].pending_amount, 518)
	assert.equal(ventas[0].items.length, 4)
	assert.equal(ventas[0].items[3].es_servicio, true)
	assert.equal(ventas[0].items[3].service_id, 77)
	assert.equal(ventas[0].items[3].pending, 500)
	assert.equal(r.texto_de_renglones_pendientes(ventas[0].items), 'A 10, B 5, C 3, Colocación zz 500')
})

test('CA1 normalizar_ventas_pendientes: una venta con sólo servicios pendientes se lista con el servicio', () => {
	const ventas = r.normalizar_ventas_pendientes({
		models: [{ sale_id: 6, num: 6, client_name: 'X', pending_amount: 500, items: [], services: [{ service_id: 77, service_name: 'Colocación zz', pending: 500 }] }],
	})
	assert.equal(r.texto_de_renglones_pendientes(ventas[0].items), 'Colocación zz 500')
})

// ---------------------------------------------------------------- CA2: cuerpo del pedido

test('CA2 armar_payload_remito: el servicio viaja como { service_id, amount } sin lotes ni variante', () => {
	const payload = r.armar_payload_remito({
		type: 'delivery',
		sale_id: 5,
		client_token: 'rem-srv',
		lineas: [
			{ article_id: 1, article_variant_id: null, amount: '6', lots: [] },
			{ service_id: 77, article_id: null, article_variant_id: 4, es_servicio: true, amount: '200', lots: [{ article_lot_id: 1, amount: 200 }] },
			{ service_id: 78, article_id: null, es_servicio: true, amount: '0', lots: [] },
		],
	})
	assert.deepEqual(payload.items, [
		{ article_id: 1, amount: 6 },
		{ service_id: 77, amount: 200 },
	])
	assert.equal('article_id' in payload.items[1], false)
})

test('CA2 armar_payload_remito: un remito de sólo servicio no manda renglones de artículo', () => {
	const payload = r.armar_payload_remito({
		type: 'delivery', sale_id: 5, client_token: 'rem-solo',
		lineas: [{ service_id: 77, es_servicio: true, amount: '1,5', lots: [] }],
	})
	assert.deepEqual(payload.items, [{ service_id: 77, amount: 1.5 }])
})

// ---------------------------------------------------------------- CA5: exceso de un servicio

test('CA5 texto_de_exceso_de_servicio: el mismo texto que la API', () => {
	const texto = funcion('texto_de_exceso_de_servicio')
	assert.equal(texto('Colocación zz', 500, 501), 'Del servicio Colocación zz quedan 500 por remitir y el remito lleva 501')
	assert.equal(texto('Colocación zz', 300, 301), 'Del servicio Colocación zz quedan 300 por remitir y el remito lleva 301')
	assert.equal(texto('Colocación zz', 2.5, 3), 'Del servicio Colocación zz quedan 2,5 por remitir y el remito lleva 3')
})

test('CA5 problemas_del_remito: el exceso de un servicio dice "Del servicio" y el de un artículo sigue diciendo "Del artículo"', () => {
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'Colocación zz', es_servicio: true, service_id: 77, amount: '501', pending: 500, lots: [] }]),
		['Del servicio Colocación zz quedan 500 por remitir y el remito lleva 501']
	)
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'A', amount: '3', pending: 2, lots: [] }]),
		['Del artículo A quedan 2 por remitir y el remito lleva 3']
	)
	// Dentro del pendiente no hay problema.
	assert.deepEqual(
		r.problemas_del_remito([{ name: 'Colocación zz', es_servicio: true, service_id: 77, amount: '500', pending: 500, lots: [] }]),
		[]
	)
})

// ---------------------------------------------------------------- CA6: sin `services` todo igual que hoy

test('CA6 normalizar_renglones_de_venta sin `services` devuelve exactamente lo de hoy (mismo input que remitos.test.cjs)', () => {
	const renglones = r.normalizar_renglones_de_venta({
		sale_id: 5,
		items: [
			{ article_id: 1, article_variant_id: null, article_name: 'A', ordered: '12.00', delivered: '6.00', pending: '6.00', usa_lotes: false, price: '100.00' },
			{ article_id: 2, article_variant_id: 9, article_name: 'B', ordered: '10.00', delivered: '10.00', pending: '0.00', usa_lotes: true, price: '200.00' },
		],
		delivery_notes: [],
	})
	assert.deepEqual(renglones, [
		{
			clave: r.clave_de_renglon(1, null), article_id: 1, article_variant_id: null, name: 'A',
			ordered: 12, delivered: 6, pending: 6, usa_lotes: false, price: 100, amount: '6',
			lots: [], lots_manual: false, faltante_de_lotes: 0,
		},
		{
			clave: r.clave_de_renglon(2, 9), article_id: 2, article_variant_id: 9, name: 'B',
			ordered: 10, delivered: 10, pending: 0, usa_lotes: true, price: 200, amount: '0',
			lots: [], lots_manual: false, faltante_de_lotes: 0,
		},
	])
	// Con `services: []` (opción prendida, venta sin servicios) tampoco cambia nada.
	const con_vacio = r.normalizar_renglones_de_venta({ items: [{ article_id: 1, article_name: 'A', ordered: 1, delivered: 0, pending: 1 }], services: [] })
	const sin_clave = r.normalizar_renglones_de_venta({ items: [{ article_id: 1, article_name: 'A', ordered: 1, delivered: 0, pending: 1 }] })
	assert.deepEqual(con_vacio, sin_clave)
})

test('CA6 normalizar_ventas_pendientes sin `services` devuelve exactamente lo de hoy', () => {
	const ventas = r.normalizar_ventas_pendientes({
		models: [{ sale_id: 5, num: 532, client_name: 'Cliente', created_at: '2027-01-02', pending_amount: 18, items: [{ article_id: 1, article_name: 'A', pending: 10 }, { article_id: 2, article_name: 'B', pending: 8 }] }],
	})
	assert.deepEqual(ventas, [{
		sale_id: 5, num: 532, client_name: 'Cliente', created_at: '2027-01-02', pending_amount: 18,
		items: [{ article_id: 1, name: 'A', pending: 10 }, { article_id: 2, name: 'B', pending: 8 }],
	}])
	assert.equal(r.texto_de_renglones_pendientes(ventas[0].items), 'A 10, B 8')
})

test('CA6 armar_payload_remito sin renglones de servicio da lo de hoy', () => {
	const payload = r.armar_payload_remito({
		type: 'delivery', sale_id: 5, address_id: 3, with_prices: true, observations: 'Entrega en el portón', client_token: 'rem-abc',
		lineas: [
			{ article_id: 1, article_variant_id: null, amount: '6', lots: [] },
			{ article_id: 2, article_variant_id: 9, amount: '5', lots: [{ article_lot_id: 7, amount: 3, code: 'L1' }, { article_lot_id: 8, amount: 2, code: 'L2' }] },
		],
	})
	assert.deepEqual(payload, {
		type: 'delivery', sale_id: 5, address_id: 3, with_prices: 1, observations: 'Entrega en el portón', client_token: 'rem-abc',
		items: [
			{ article_id: 1, amount: 6 },
			{ article_id: 2, article_variant_id: 9, amount: 5, lots: [{ article_lot_id: 7, amount: 3 }, { article_lot_id: 8, amount: 2 }] },
		],
	})
})

// ---------------------------------------------------------------- CA8: tilde del dueño y v_if_function

test('CA8 el tilde delivery_notes_include_services está en el grupo «Remitos y entregas» con la extensión remitos_entregas', () => {
	const propiedades = cargar('models/user.js').default.properties
	const posicion_grupo = propiedades.findIndex(propiedad => propiedad.group_title === 'Remitos y entregas')
	const posicion_tilde = propiedades.findIndex(propiedad => propiedad.key === 'delivery_notes_include_services')

	assert.notEqual(posicion_grupo, -1, 'debe existir el grupo «Remitos y entregas» en src/models/user.js')
	assert.equal(propiedades[posicion_grupo].if_has_extencion, 'remitos_entregas', 'el grupo sólo se ve con la extensión')
	assert.notEqual(posicion_tilde, -1, 'debe existir el tilde delivery_notes_include_services en src/models/user.js')
	assert.ok(posicion_tilde > posicion_grupo, 'el tilde va dentro (después del título) del grupo')

	const tilde = propiedades[posicion_tilde]
	assert.equal(tilde.type, 'checkbox')
	assert.equal(tilde.value, 0, 'apagado de entrada')
	assert.equal(tilde.if_has_extencion, 'remitos_entregas')
	assert.equal(tilde.v_if_function, 'is_owner_con_remitos_v_if_function', 'sólo lo ve el dueño')
	assert.ok(String(tilde.text).length > 0, 'tiene etiqueta')
	assert.ok(Array.isArray(tilde.descriptions) && tilde.descriptions.length > 0, 'explica qué hace')
})

test('CA8 el mixin generals define is_owner_con_remitos_v_if_function: dueño y extensión remitos_entregas', () => {
	const codigo = fs.readFileSync(path.join(raiz, 'src', 'mixins', 'generals.js'), 'utf8')
	const hallazgo = codigo.match(/is_owner_con_remitos_v_if_function\s*\(\s*\)\s*\{([\s\S]*?)\n\s{4,8}\}/)
	assert.ok(hallazgo, 'src/mixins/generals.js debe definir is_owner_con_remitos_v_if_function()')
	assert.match(hallazgo[1], /this\.is_owner\b/, 'exige ser el dueño')
	assert.match(hallazgo[1], /hasExtencion\(\s*['"]remitos_entregas['"]\s*\)/, 'exige la extensión remitos_entregas')
})

// ---------------------------------------------------------------- Estático de LineasDelRemito.vue (PLAN §7)

test('LineasDelRemito.vue: encabezado «Artículo o servicio» sólo con servicios, etiqueta «Servicio» y todo this.<x> declarado', () => {
	const codigo = fs.readFileSync(path.join(raiz, 'src', 'components', 'remitos', 'modal-venta', 'LineasDelRemito.vue'), 'utf8')
	assert.match(codigo, /hay_servicios\s*\?\s*'Artículo o servicio'\s*:\s*'Artículo'/, 'el encabezado cambia sólo si hay servicios')
	assert.match(codigo, /remito-lineas__etiqueta[^>]*>\s*Servicio\s*</, 'etiqueta «Servicio» en el nombre')
	// Todo `this.<x>` del script tiene que estar declarado como prop, computed o método (aprendizaje m83).
	const script = codigo.split('<script>')[1].split('</script>')[0]
	const declarados = new Set()
	const bloque = (nombre) => {
		const inicio = script.indexOf('\t' + nombre + ': {')
		if (inicio === -1) return
		const resto = script.slice(inicio + nombre.length + 4)
		const fin = resto.search(/\n\t\},?\n/)
		const cuerpo = fin === -1 ? resto : resto.slice(0, fin)
		const re = /^\t\t([a-z_][a-z_0-9]*)\s*(?:\(|:)/gim
		let m
		while ((m = re.exec(cuerpo)) !== null) declarados.add(m[1])
	}
	;['props', 'computed', 'methods', 'data'].forEach(bloque)
	const usados = new Set()
	const re_this = /this\.([a-z_][a-z_0-9]*)/gi
	let m
	while ((m = re_this.exec(script)) !== null) usados.add(m[1])
	usados.forEach((nombre) => {
		assert.ok(declarados.has(nombre) || nombre.startsWith('$'), 'this.' + nombre + ' no está declarado en el componente')
	})
	assert.ok(declarados.has('hay_servicios'), 'hay_servicios es un computed')
})
