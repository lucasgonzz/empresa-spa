// Lógica pura de la parte SPA de "Contabilidad: libros de IVA, estados contables y cierre de ejercicio"
// (misión contabilidad-libros-cierre, b2): nombres de los TXT de ARCA, columnas de alícuotas, textos del
// aviso de descuadre, árbol de estados con comparativo, nombres de meses y del historial de ejercicios.
//
// Ejecutar con: node --test tests/contabilidad-libros.test.cjs
// Sin red ni servidores: `axios` es un falso y el resto de los imports son los reales.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Store de contabilidad con axios falso (registra los pedidos). */
function cargar_store(responder) {
	const pedidos = []
	const axios = {
		defaults: {},
		get: (url, config) => {
			pedidos.push({ metodo: 'get', url: url, config: config })
			return responder('get', url, config)
		},
		post: (url, cuerpo, config) => {
			pedidos.push({ metodo: 'post', url: url, cuerpo: cuerpo, config: config })
			return responder('post', url, config, cuerpo)
		},
		put: (url, cuerpo, config) => {
			pedidos.push({ metodo: 'put', url: url, cuerpo: cuerpo, config: config })
			return responder('put', url, config, cuerpo)
		},
	}
	const modulo = cargar('store/accounting.js', {
		'axios': { __esModule: true, default: axios },
		'@/runtime_config': { env: () => 'http://api.test' },
		'moment': { __esModule: true, default: require('moment') },
	})
	return { modulo: modulo, pedidos: pedidos }
}

const { modulo } = cargar_store(() => Promise.resolve({ data: {} }))

test('nombre del TXT: libro, archivo y mes sin guion (lo que arma la API)', () => {
	assert.equal(modulo.nombre_de_archivo_txt('ventas', 'comprobantes', '2030-06'), 'LIBRO_IVA_DIGITAL_VENTAS_CBTE_203006.txt')
	assert.equal(modulo.nombre_de_archivo_txt('ventas', 'alicuotas', '2030-06'), 'LIBRO_IVA_DIGITAL_VENTAS_ALICUOTAS_203006.txt')
	assert.equal(modulo.nombre_de_archivo_txt('compras', 'comprobantes', '2031-01'), 'LIBRO_IVA_DIGITAL_COMPRAS_CBTE_203101.txt')
	assert.equal(modulo.nombre_de_archivo_txt('compras', 'alicuotas', '2031-01'), 'LIBRO_IVA_DIGITAL_COMPRAS_ALICUOTAS_203101.txt')
})

test('alícuotas de ARCA en lenguaje claro y ordenadas por tasa, no por código', () => {
	assert.equal(modulo.etiqueta_de_alicuota('0005'), '21%')
	assert.equal(modulo.etiqueta_de_alicuota('0004'), '10,5%')
	assert.equal(modulo.etiqueta_de_alicuota('0006'), '27%')
	assert.equal(modulo.etiqueta_de_alicuota('0008'), '5%')
	assert.equal(modulo.etiqueta_de_alicuota('0009'), '2,5%')
	assert.equal(modulo.etiqueta_de_alicuota('0003'), '0%')
	assert.equal(modulo.etiqueta_de_alicuota('0007'), 'Alícuota 0007')
	const totales = { alicuotas: [{ codigo: '0006' }, { codigo: '0005' }, { codigo: '0008' }, { codigo: '0004' }] }
	assert.deepEqual(modulo.codigos_de_alicuotas(totales), ['0008', '0004', '0005', '0006'])
	assert.deepEqual(modulo.codigos_de_alicuotas({}), [])
})

test('renglones planos: una columna de neto y de IVA por alícuota, ceros donde el comprobante no la tiene', () => {
	const renglones = [
		{ source_id: 1, total: 14310, alicuotas: [{ codigo: '0005', neto: 10000, iva: 2100 }, { codigo: '0004', neto: 2000, iva: 210 }] },
		{ source_id: 2, total: 1210, alicuotas: [{ codigo: '0005', neto: 1000, iva: 210 }] },
		{ source_id: 3, total: 50, alicuotas: [] },
	]
	const planos = modulo.aplanar_renglones(renglones, ['0004', '0005'])
	assert.equal(planos.length, 3)
	assert.equal(planos[0].neto_0005, 10000)
	assert.equal(planos[0].iva_0004, 210)
	assert.equal(planos[1].neto_0004, 0)
	assert.equal(planos[1].iva_0005, 210)
	assert.equal(planos[2].neto_0005, 0)
	// No toca el renglón original.
	assert.equal(renglones[0].neto_0005, undefined)
	assert.equal(planos[0].source_id, 1)
})

test('aviso de descuadre con la misma redacción que el criterio de aceptación', () => {
	assert.equal(
		modulo.texto_de_descuadre(2465, 2415, 50),
		'El IVA del mayor ($ 2.465,00) no coincide con el libro ($ 2.415,00): diferencia $ 50,00'
	)
	// La diferencia se muestra siempre en positivo.
	assert.equal(
		modulo.texto_de_descuadre(100, 150, -50),
		'El IVA del mayor ($ 100,00) no coincide con el libro ($ 150,00): diferencia $ 50,00'
	)
})

test('detalle del descuadre: un texto por motivo, con el comprobante cuando lo hay', () => {
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'asientos_manuales', importe: 50 }),
		'Asientos manuales a la cuenta de IVA por $ 50,00.'
	)
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'sin_asiento', source_type: 'afip_tickets', source_id: 7, libro: 210, mayor: 0 }),
		'Factura electrónica de venta #7 está en el libro pero no tiene asiento: puede ser anterior a la activación (libro $ 210,00).'
	)
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'importe_distinto', source_type: 'provider_order_afip_tickets', source_id: 3, libro: 0, mayor: 100 }),
		'Factura de compra #3: el libro dice $ 0,00 y el mayor $ 100,00.'
	)
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'excluido', source_type: 'expenses', source_id: 9 }),
		'Gasto #9 está excluido del libro.'
	)
	// Un motivo que esta pantalla no conoce no se esconde.
	assert.equal(modulo.texto_de_detalle({ motivo: 'otro_motivo' }), 'otro_motivo')
})

test('árbol de estados: nivel, hijos, comparativo y plegado', () => {
	const actual = [
		{ code: '1', name: 'Activo corriente', balance: 100, children: [
			{ code: '1.1', name: 'Caja', balance: 60, children: [] },
			{ code: '1.2', name: 'Bancos', balance: 40, children: [] },
		] },
		{ code: '2', name: 'Otros', balance: 5, children: [] },
	]
	const anterior = [
		{ code: '1', name: 'Activo corriente', balance: 80, children: [{ code: '1.1', name: 'Caja', balance: 30, children: [] }] },
	]

	const filas = modulo.filas_de_arbol(actual, anterior, {})
	assert.deepEqual(filas.map(f => f.code), ['1', '1.1', '1.2', '2'])
	assert.deepEqual(filas.map(f => f.nivel), [0, 1, 1, 0])
	assert.deepEqual(filas.map(f => f.tiene_hijos), [true, false, false, false])
	assert.equal(filas[0].comparado, 80)
	assert.equal(filas[0].diferencia, 20)
	assert.equal(filas[1].diferencia, 30)
	// Una cuenta que el período anterior no tenía: comparado 0 y diferencia = su saldo.
	assert.equal(filas[2].comparado, 0)
	assert.equal(filas[2].diferencia, 40)

	// Sin comparativo no hay columna: comparado y diferencia nulos.
	const sin = modulo.filas_de_arbol(actual, null, {})
	assert.equal(sin[0].comparado, null)
	assert.equal(sin[0].diferencia, null)

	// Plegado: los hijos de una cuenta plegada no se listan, pero la cuenta sí (marcada plegada).
	const plegado = modulo.filas_de_arbol(actual, anterior, { '1': true })
	assert.deepEqual(plegado.map(f => f.code), ['1', '2'])
	assert.equal(plegado[0].plegada, true)
})

test('variación porcentual: nada si el período anterior es cero; con un decimal', () => {
	assert.equal(modulo.variacion_porcentual(120, 100), 20)
	assert.equal(modulo.variacion_porcentual(50, 200), -75)
	assert.equal(modulo.variacion_porcentual(10, 30), -66.7)
	assert.equal(modulo.variacion_porcentual(10, 0), null)
	assert.equal(modulo.variacion_porcentual(-50, -100), 50)
})

test('nombre del mes y mes anterior', () => {
	assert.equal(modulo.nombre_de_mes('2030-06'), 'Junio 2030')
	assert.equal(modulo.nombre_de_mes('2031-01'), 'Enero 2031')
	assert.equal(modulo.nombre_de_mes(''), '')
	assert.equal(modulo.nombre_de_mes('basura'), '')
})

test('historial de ejercicios: nombre de cada acción', () => {
	assert.equal(modulo.etiqueta_de_accion_del_registro('lock'), 'Cierre de período')
	assert.equal(modulo.etiqueta_de_accion_del_registro('unlock'), 'Reapertura de período')
	assert.equal(modulo.etiqueta_de_accion_del_registro('close'), 'Cierre de ejercicio')
	assert.equal(modulo.etiqueta_de_accion_del_registro('reopen'), 'Reapertura de ejercicio')
	assert.equal(modulo.etiqueta_de_accion_del_registro('x'), 'x')
})

test('error al bajar el TXT: el cuerpo llega como texto y se convierte en { message, incompletos }', () => {
	const cuerpo = JSON.stringify({
		message: 'Completá los datos de 1 comprobantes antes de bajar el TXT',
		incompletos: [{ source_type: 'expenses', source_id: 4, motivo: 'Falta el número' }],
	})
	const error = modulo.leer_error_de_descarga(cuerpo)
	assert.equal(error.message, 'Completá los datos de 1 comprobantes antes de bajar el TXT')
	assert.equal(error.incompletos.length, 1)
	assert.equal(error.incompletos[0].source_id, 4)
	// Texto que no es JSON: sin incompletos y con el mensaje de respaldo.
	const roto = modulo.leer_error_de_descarga('<html>502</html>')
	assert.equal(roto.message, '')
	assert.deepEqual(roto.incompletos, [])
})

test('acciones del store: la descarga del TXT pide blob y no deja que el interceptor global muestre el 422', () => {
	const { modulo: m, pedidos } = cargar_store(() => Promise.resolve({ data: 'x' }))
	const commits = []
	const ctx = { commit: (n, v) => commits.push(n + ':' + v), dispatch: () => Promise.resolve() }
	return m.default.actions.descargar_txt_de_iva(ctx, { libro: 'ventas', archivo: 'alicuotas', mes: '2030-06' }).then(() => {
		assert.equal(pedidos[0].url, 'api/contabilidad/libro-iva/ventas/txt')
		assert.deepEqual(pedidos[0].config.params, { mes: '2030-06', archivo: 'alicuotas' })
		assert.equal(pedidos[0].config.responseType, 'blob')
		assert.equal(pedidos[0].config.skip_global_error_event, true)
		assert.equal(pedidos[0].config.skip_global_validation_toast, true)
		// La carga global se enciende y se apaga.
		assert.ok(commits.includes('auth/setLoading:true'))
		assert.equal(commits[commits.length - 1], 'auth/setMessage:')
	})
})

test('acciones del store: cerrar y reabrir un ejercicio llevan el motivo y dejan pasar el 422 al modal', () => {
	const { modulo: m, pedidos } = cargar_store(() => Promise.resolve({ data: { model: { id: 5 } } }))
	const ctx = { commit: () => {}, dispatch: () => Promise.resolve() }
	return m.default.actions.reabrir_ejercicio(ctx, { id: 5, motivo: 'Faltaba una factura' })
		.then(() => m.default.actions.cerrar_ejercicio(ctx, 5))
		.then(() => {
			assert.equal(pedidos[0].url, 'api/contabilidad/ejercicios/5/reabrir')
			assert.deepEqual(pedidos[0].cuerpo, { motivo: 'Faltaba una factura' })
			assert.equal(pedidos[0].config.skip_global_error_event, true)
			assert.equal(pedidos[0].config.skip_global_validation_toast, true)
			assert.equal(pedidos[1].url, 'api/contabilidad/ejercicios/5/cerrar')
			assert.equal(pedidos[1].config.skip_global_validation_toast, true)
		})
})

test('acciones del store: el comparativo se pide sólo si se marcó y se omite undefined', () => {
	const { modulo: m, pedidos } = cargar_store(() => Promise.resolve({ data: {} }))
	const ctx = { commit: () => {}, dispatch: () => Promise.resolve() }
	return m.default.actions.cargar_estado_de_resultados(ctx, { desde: '2030-01-01', hasta: '2030-12-31', comparar: true })
		.then(() => m.default.actions.cargar_balance(ctx, { fecha: '2030-12-31', comparar: false }))
		.then(() => {
			assert.equal(pedidos[0].url, 'api/contabilidad/estado-de-resultados')
			assert.deepEqual(pedidos[0].config.params, { desde: '2030-01-01', hasta: '2030-12-31', comparar: 1 })
			assert.equal(pedidos[1].url, 'api/contabilidad/balance')
			assert.deepEqual(pedidos[1].config.params, { fecha: '2030-12-31', comparar: undefined })
		})
})

test('número y tipo de comprobante como se leen en un libro', () => {
	assert.equal(modulo.numero_de_comprobante(1, 1), '0001-00000001')
	assert.equal(modulo.numero_de_comprobante(5, 99), '0005-00000099')
	assert.equal(modulo.numero_de_comprobante(null, null), '')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(1), 'Factura A')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(6), 'Factura B')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(3), 'Nota de crédito A')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(11), 'Factura C')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(19), 'Factura de exportación')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(null), '')
	assert.equal(modulo.etiqueta_de_tipo_de_comprobante(777), 'Comprobante 777')
})

test('tipo de comprobante de compra según la letra elegida en el formulario', () => {
	assert.equal(modulo.tipo_de_comprobante_de_letra('A'), 1)
	assert.equal(modulo.tipo_de_comprobante_de_letra('B'), 6)
	assert.equal(modulo.tipo_de_comprobante_de_letra('C'), 11)
	assert.equal(modulo.tipo_de_comprobante_de_letra('M'), 51)
	assert.equal(modulo.tipo_de_comprobante_de_letra('Z'), null)
})

// ---- Alineación con el contrato real de la API (.mision/CONTRATO-API.md) ----

test('detalle del descuadre: motivos que la API agrega (ajuste de período cerrado, asiento sin comprobante, percepciones)', () => {
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'ajuste_periodo_cerrado', source_type: 'afip_tickets', source_id: 4, libro: 0, mayor: 210 }),
		'Factura electrónica de venta #4: ajuste de un período ya cerrado (libro $ 0,00, mayor $ 210,00).'
	)
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'asiento_sin_comprobante', source_type: 'expenses', source_id: 8, libro: 0, mayor: 50 }),
		'Gasto #8 tiene asiento en el mayor pero no figura en el libro (mayor $ 50,00).'
	)
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'percepciones_distintas', campo: 'percepcion_iibb', libro: 500, mayor: 450 }),
		'Percepciones de Ingresos Brutos: el libro dice $ 500,00 y el mayor $ 450,00.'
	)
	assert.equal(
		modulo.texto_de_detalle({ motivo: 'percepciones_distintas', campo: 'percepcion_iva', libro: 600, mayor: 0 }),
		'Percepciones de IVA: el libro dice $ 600,00 y el mayor $ 0,00.'
	)
})

test('árbol de estados: el nodo virtual (resultado sin cerrar) conserva su marca y no se pliega', () => {
	const nodos = [
		{ code: '3.1', name: 'Capital', balance: 100, children: [] },
		{ id: null, code: '', name: 'Resultado del ejercicio (sin cerrar)', balance: 3000, virtual: true, children: [] },
	]
	const filas = modulo.filas_de_arbol(nodos, [{ code: '3.1', balance: 100, children: [] }], {})
	assert.equal(filas.length, 2)
	assert.equal(filas[0].virtual, false)
	assert.equal(filas[1].virtual, true)
	assert.equal(filas[1].tiene_hijos, false)
	// Sin código no hay clave vacía repetida: la clave sale del nombre.
	assert.notEqual(filas[1].clave, '')
	assert.equal(filas[1].comparado, 0)
	assert.equal(filas[1].diferencia, 3000)
})

test('vista previa del cierre: tipos de revaluación en castellano', () => {
	assert.equal(modulo.etiqueta_de_tipo_de_revaluacion('cuenta_corriente_cliente'), 'Cuenta corriente de cliente')
	assert.equal(modulo.etiqueta_de_tipo_de_revaluacion('cuenta_corriente_proveedor'), 'Cuenta corriente de proveedor')
	assert.equal(modulo.etiqueta_de_tipo_de_revaluacion('caja'), 'Caja')
	assert.equal(modulo.etiqueta_de_tipo_de_revaluacion('otro'), 'otro')
})
