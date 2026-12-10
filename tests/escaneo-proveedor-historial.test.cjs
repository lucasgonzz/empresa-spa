// Misión escaneo-proveedor-historial (SPA), criterios CA7 a CA11.
//
// 1) En la revisión del escaneo, cada artículo que hoy es de OTRO proveedor tiene una opción
//    "Pasar a <proveedor de la compra>" que arranca APAGADA (antes: "Cambiar proveedor principal",
//    prendida de entrada), con el proveedor y código de hoy ("Hoy: …") y lo que quedaría ("Queda: …"),
//    y un control general "Pasar todos a …" para prenderlas o apagarlas de un clic.
// 2) El mismo modal se abre en SÓLO LECTURA sobre un escaneo ya confirmado (derivado de `gestionado_at`),
//    mostrando por fila lo que se decidió ("Pasó a …" / "Siguió con …").
// 3) El Historial de escaneos tiene un botón "Ver factura" en los confirmados, que abre ese modal sin
//    cerrar el historial.
//
// Los componentes se cargan con el mismo mecanismo de tests/aviso-precio-compras-ronda2.test.cjs y se
// invocan `computed`/`methods` sobre una "instancia" de mentira (ver `instancia`): sin navegador ni Vue.
//
// Ejecutar con: node --test tests/escaneo-proveedor-historial.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz = path.resolve(__dirname, '..')
const RUTA_REVISION = 'components/provider/modals/orders/ScanInvoiceReview.vue'
const RUTA_HISTORIAL = 'components/provider/modals/orders/ScanInvoiceHistory.vue'
const RUTA_CELDA = 'components/provider/modals/orders/scan-invoice/EditableCell.vue'

// ---------------------------------------------------------------- utilidades

/** Código fuente completo de un componente (para chequear la plantilla). */
function fuente_de(ruta) {
	return fs.readFileSync(path.join(raiz, 'src', ruta), 'utf8')
}

/** El <template> de un componente de un solo archivo (entre el primer <template> y el último </template>). */
function plantilla_de(ruta) {
	const fuente = fuente_de(ruta)
	return fuente.slice(fuente.indexOf('<template>') + '<template>'.length, fuente.lastIndexOf('</template>'))
}

/** El componente de la revisión del escaneo (como lo carga la ronda 2 de aviso-precio-compras). */
function revision() {
	return cargar(RUTA_REVISION, { '@/runtime_config': { env: {} } }).default
}

/**
 * Arma una "instancia" de mentira del componente: los datos de `data()`, cada `computed` como getter
 * perezoso, cada método atado a la instancia y los servicios de Vue/Vuex que usa (`$set`, `$store`,
 * `$api`, `$bvModal`, `$toast`). `extra` pisa lo que haga falta.
 *
 * @param {Object} componente  El export default del .vue.
 * @param {Object} extra       Propiedades de la instancia (detalle, compra, mocks...).
 */
function instancia(componente, extra) {
	const esta = {}
	Object.assign(esta, componente.data ? componente.data.call({}) : {})
	Object.keys(componente.methods || {}).forEach(nombre => {
		esta[nombre] = componente.methods[nombre].bind(esta)
	})
	Object.keys(componente.computed || {}).forEach(nombre => {
		Object.defineProperty(esta, nombre, {
			configurable: true,
			enumerable: true,
			get: () => componente.computed[nombre].call(esta),
		})
	})
	esta.$set = (objeto, clave, valor) => { objeto[clave] = valor }
	Object.keys(extra || {}).forEach(clave => {
		Object.defineProperty(esta, clave, { configurable: true, enumerable: true, writable: true, value: extra[clave] })
	})
	return esta
}

/**
 * La revisión lista para probar: compra del proveedor 1 ("Proveedor A"), registro de llamadas a los
 * servicios y `detalle` configurable. Devuelve { esta, llamadas }.
 *
 * @param {Object} detalle      Lo que devuelve GET provider-order-scan/{uuid}.
 * @param {Object} [opciones]   { compra: lo que hay en el store como compra, con_aviso: Boolean }
 */
function revision_con(detalle, opciones) {
	const op = opciones || {}
	const llamadas = { post: [], dispatch: [], msgbox: [], hide: [], show: [] }
	const esta = instancia(revision(), {
		$store: {
			state: { provider_order_scan: { detalle: detalle, compra: op.compra || null, cargando_detalle: false }, iva: { models: [] } },
			commit: () => {},
			dispatch: (nombre, valor) => { llamadas.dispatch.push([nombre, valor]); return Promise.resolve() },
		},
		$api: { post: (url, cuerpo) => { llamadas.post.push({ url: url, cuerpo: cuerpo }); return new Promise(() => {}) } },
		$bvModal: {
			msgBoxConfirm: () => { llamadas.msgbox.push(true); return new Promise(() => {}) },
			hide: id => { llamadas.hide.push(id) },
			show: id => { llamadas.show.push(id) },
		},
		$toast: { success: () => {}, error: () => {} },
		hasExtencion: () => !!op.con_aviso,
		// Fuera del alcance de estos tests (pegan contra el store/red).
		cargar_ivas: () => {},
		resolver_compra: () => {},
	})
	return { esta: esta, llamadas: llamadas }
}

/** Un artículo del resultado de la revisión, en la forma que lo entrega el backend. */
function articulo_de(fila, article_id, provider_id, extra) {
	return Object.assign({
		fila: fila,
		pagina: 1,
		bar_code: null,
		codigo_proveedor: 'ESCANEO-A',
		nombre: 'Artículo ' + fila,
		cantidad: 2,
		costo_unitario: 75,
		match: { estado: 'encontrado', article_id: article_id, criterio: 'provider_code', nombre_en_catalogo: 'Cat ' + article_id, provider_id: provider_id, candidatos: [] },
	}, extra || {})
}

/** Detalle de un escaneo pendiente de la compra del proveedor 1 con los artículos dados. */
function detalle_pendiente(articulos, extra) {
	return Object.assign({
		uuid: 'u-1',
		provider_order_id: 50,
		provider_id: 1,
		provider_name: 'Proveedor A',
		estado: 'listo',
		gestionado_at: null,
		resultado_gestion: null,
		resultado: { articulos: articulos, factura: {}, columnas_detectadas: [] },
	}, extra || {})
}

/**
 * Parser mínimo del template: devuelve la lista de elementos { tag, attrs, padre, texto } (los
 * comentarios se descartan). Alcanza para preguntar "este botón, ¿cuelga de un v-if con tal texto?".
 */
function elementos_de(plantilla) {
	const html = plantilla.replace(/<!--[\s\S]*?-->/g, '')
	const sin_cierre = ['input', 'br', 'img', 'hr']
	const patron = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g
	const elementos = []
	const pila = []
	let ultimo = 0
	let coincidencia
	while ((coincidencia = patron.exec(html)) !== null) {
		const texto = html.slice(ultimo, coincidencia.index)
		pila.forEach(el => { el.texto += texto })
		ultimo = patron.lastIndex
		if (coincidencia[1] === '/') {
			for (let i = pila.length - 1; i >= 0; i--) {
				if (pila[i].tag === coincidencia[2]) {
					pila.length = i
					break
				}
			}
			continue
		}
		const elemento = { tag: coincidencia[2], attrs: coincidencia[3], padre: pila.length ? pila[pila.length - 1] : null, texto: '' }
		elementos.push(elemento)
		if (coincidencia[4] !== '/' && sin_cierre.indexOf(coincidencia[2]) === -1) {
			pila.push(elemento)
		}
	}
	return elementos
}

/** Valor de un atributo del elemento (`:disabled`, `v-if`, `data-testid`...), o null si no está. */
function atributo(elemento, nombre) {
	const escapado = nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
	const m = new RegExp('(?:^|\\s)' + escapado + '\\s*=\\s*"([^"]*)"').exec(elemento.attrs)
	return m ? m[1] : null
}

/** ¿El elemento o alguno de sus ancestros tiene un v-if/v-else-if que cumple el patrón? */
function bajo_condicion(elemento, patron) {
	for (let el = elemento; el; el = el.padre) {
		const condicion = atributo(el, 'v-if') || atributo(el, 'v-else-if')
		if (condicion && patron.test(condicion)) {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------- CA7

test('CA7: construir() deja la opción de proveedor APAGADA en todas las filas y copia decision_proveedor', () => {
	const decision = { estado: 'paso', antes: null, despues: null }
	const { esta } = revision_con(detalle_pendiente([
		articulo_de(1, 10, 2),
		articulo_de(2, 11, 1, { decision_proveedor: decision }),
		articulo_de(3, null, null, { match: { estado: 'sin_match', article_id: null, criterio: null, candidatos: [] } }),
	]))

	esta.construir()

	assert.equal(esta.articulos.length, 3)
	esta.articulos.forEach(articulo => {
		assert.strictEqual(articulo.update_provider, false, 'la fila ' + articulo.fila + ' arranca con la opción apagada')
	})
	assert.strictEqual(esta.articulos[0].decision_proveedor, null, 'sin decision_proveedor en el resultado queda null')
	assert.deepEqual(esta.articulos[1].decision_proveedor, decision)
})

test('CA7: vincular_modelo() arranca apagada y guarda el proveedor y el código principal del artículo elegido', () => {
	const { esta } = revision_con(detalle_pendiente([articulo_de(1, 5, 1)]))
	esta.construir()
	const fila = esta.articulos[0]

	esta.vincular_modelo(fila, { id: 9, name: 'Taladro', provider_id: 2, provider_code: 'FICHA-B07', provider: { name: 'Proveedor B' } })

	assert.strictEqual(fila.update_provider, false)
	assert.equal(fila.article_id, 9)
	assert.equal(fila.match.provider_id, 2)
	assert.equal(fila.match.provider_name, 'Proveedor B')
	assert.equal(fila.match.codigo_principal, 'FICHA-B07')
})

test('CA7: vincular_modelo() hereda la elección de otra fila que ya tiene el mismo artículo', () => {
	const { esta } = revision_con(detalle_pendiente([articulo_de(1, 5, 1), articulo_de(2, 9, 2)]))
	esta.construir()
	assert.strictEqual(esta.articulos[0].update_provider, false, 'precondición: la fila arranca apagada')
	esta.articulos[1].update_provider = true

	esta.vincular_modelo(esta.articulos[0], { id: 9, name: 'Taladro', provider_id: 2, provider_code: 'FICHA-B07', provider: { name: 'Proveedor B' } })

	assert.strictEqual(esta.articulos[0].update_provider, true, 'la otra fila con el artículo 9 ya estaba prendida')
})

// ---------------------------------------------------------------- CA8

/** Revisión con dos filas de otro proveedor (A y B) y una del mismo (C), ya construidas. */
function revision_con_tres_filas() {
	const armado = revision_con(detalle_pendiente([
		articulo_de(1, 10, 2),
		articulo_de(2, 11, 2),
		articulo_de(3, 12, 1),
	]))
	armado.esta.construir()
	return armado
}

test('CA8: enviar_confirmacion() manda update_provider false (sin tocar), true (prendida) y sin la clave (mismo proveedor)', () => {
	const { esta, llamadas } = revision_con_tres_filas()
	esta.actualizar_proveedor_en_filas([esta.articulos[1]], true)

	esta.enviar_confirmacion()

	assert.equal(llamadas.post.length, 1, 'confirmar hace un solo POST')
	assert.equal(llamadas.post[0].url, 'provider-order-scan/u-1/confirmar')
	const enviados = llamadas.post[0].cuerpo.articulos
	assert.strictEqual(enviados[0].update_provider, false, 'la fila sin tocar viaja apagada de forma explícita')
	assert.strictEqual(enviados[1].update_provider, true)
	assert.strictEqual(enviados[2].update_provider, undefined, 'la fila del mismo proveedor no manda la clave')
})

test('CA8: actualizar_proveedor_en_todos() prende y apaga sólo las filas de otro proveedor', () => {
	const { esta } = revision_con_tres_filas()
	const mismo_proveedor_antes = esta.articulos[2].update_provider
	assert.strictEqual(esta.algunos_actualizan_proveedor, false, 'el control general arranca apagado (ninguna fila prendida)')

	esta.actualizar_proveedor_en_todos(true)
	assert.strictEqual(esta.articulos[0].update_provider, true)
	assert.strictEqual(esta.articulos[1].update_provider, true)
	assert.strictEqual(esta.articulos[2].update_provider, mismo_proveedor_antes, 'la fila del mismo proveedor no se toca')
	assert.strictEqual(esta.todos_actualizan_proveedor, true)

	esta.actualizar_proveedor_en_todos(false)
	assert.strictEqual(esta.articulos[0].update_provider, false)
	assert.strictEqual(esta.articulos[1].update_provider, false)
	assert.strictEqual(esta.algunos_actualizan_proveedor, false)
})

// ---------------------------------------------------------------- CA9

test('CA9: textos "Hoy:" y "Queda:" de la fila de otro proveedor', () => {
	const componente = revision()
	assert.equal(typeof componente.methods.texto_proveedor_hoy, 'function', 'falta el método texto_proveedor_hoy')
	assert.equal(typeof componente.methods.texto_proveedor_queda, 'function', 'falta el método texto_proveedor_queda')

	const { esta } = revision_con(detalle_pendiente([]))
	const fila = {
		codigo_proveedor: 'ESCANEO-A',
		match: { provider_id: 2, provider_name: 'Proveedor B', codigo_principal: 'ULTIMO-B' },
	}

	assert.equal(esta.texto_proveedor_hoy(fila), 'Hoy: Proveedor B · cód. ULTIMO-B')
	assert.equal(esta.texto_proveedor_queda(fila), 'Queda: Proveedor A · cód. ESCANEO-A')

	const sin_codigo = { codigo_proveedor: 'ESCANEO-A', match: { provider_id: 2, provider_name: 'Proveedor B', codigo_principal: null } }
	assert.equal(esta.texto_proveedor_hoy(sin_codigo), 'Hoy: Proveedor B · sin código')
})

test('CA9: sin detalle.provider_name el proveedor de la compra sale de compra.provider.name', () => {
	const { esta } = revision_con(
		detalle_pendiente([], { provider_name: undefined }),
		{ compra: { id: 50, provider_id: 1, provider: { name: 'Proveedor De La Compra' } } }
	)
	const fila = { codigo_proveedor: 'ESCANEO-A', match: { provider_id: 2, provider_name: 'Proveedor B', codigo_principal: 'ULTIMO-B' } }

	assert.equal(esta.texto_proveedor_queda(fila), 'Queda: Proveedor De La Compra · cód. ESCANEO-A')
})

test('CA9: la plantilla ya no dice "Cambiar proveedor principal", dice "Pasar a " y "Pasar todos a ", y conserva los data-testid', () => {
	const fuente = fuente_de(RUTA_REVISION)

	assert.ok(fuente.indexOf('Cambiar proveedor principal') === -1, 'el texto viejo "Cambiar proveedor principal" sigue en ScanInvoiceReview.vue')
	assert.ok(fuente.indexOf('Pasar a ') !== -1, 'falta el texto "Pasar a "')
	assert.ok(fuente.indexOf('Pasar todos a ') !== -1, 'falta el texto "Pasar todos a "')
	assert.ok(fuente.indexOf('data-testid="scan-proveedor-todos"') !== -1, 'se pierde el data-testid del control general')
	assert.ok(fuente.indexOf(`:data-testid="'scan-proveedor-' + articulo.fila"`) !== -1, 'se pierde el data-testid de la opción por fila')
})

// ---------------------------------------------------------------- CA10

/** Escaneo confirmado: lo que devuelve GET provider-order-scan/{uuid} con la vista de un confirmado. */
function detalle_confirmado() {
	return detalle_pendiente([
		articulo_de(1, 10, 1, { decision_proveedor: { estado: 'paso', antes: { id: 2, nombre: 'Proveedor B', codigo: 'ULTIMO-B' }, despues: { id: 1, nombre: 'Proveedor A', codigo: 'ESCANEO-A' } } }),
	], {
		gestionado_at: '2026-12-09T15:30:00.000000Z',
		resultado_gestion: 'confirmado',
		aplicado: { articulos_agregados: 1, articulos_creados: 0, articulos_omitidos: 0, factura_guardada: 'no', factura_motivo: null },
	})
}

test('CA10: solo_lectura sale de detalle.gestionado_at', () => {
	assert.strictEqual(revision_con(detalle_confirmado()).esta.solo_lectura, true)
	assert.strictEqual(revision_con(detalle_pendiente([])).esta.solo_lectura, false)
	assert.strictEqual(revision_con(null).esta.solo_lectura, false, 'sin detalle cargado no es de sólo lectura')
})

test('CA10: en sólo lectura el título es "Factura escaneada" y no se piden avisos de precio de hoy', () => {
	const articulos = [articulo_de(1, 10, 1)]
	const compra = { id: 50, provider_id: 1, update_prices: 1, moneda_id: 1 }

	// Control: pendiente y con la extensión, el pedido existe (si no, la aserción de abajo no probaría nada).
	const pendiente = revision_con(detalle_pendiente(articulos), { compra: compra, con_aviso: true })
	pendiente.esta.construir()
	assert.notEqual(pendiente.esta.pedido_de_avisos, null, 'precondición: pendiente + extensión = hay pedido de avisos')
	assert.notEqual(pendiente.esta.titulo_modal, 'Factura escaneada')

	const leyendo = revision_con(Object.assign(detalle_confirmado(), { resultado: { articulos: articulos, factura: {} } }), { compra: compra, con_aviso: true })
	leyendo.esta.construir()
	assert.equal(leyendo.esta.titulo_modal, 'Factura escaneada')
	assert.strictEqual(leyendo.esta.pedido_de_avisos, null)
})

test('CA10: en sólo lectura confirmar(), enviar_confirmacion() y descartar() no hacen nada', () => {
	const { esta, llamadas } = revision_con(detalle_confirmado())
	esta.construir()
	assert.strictEqual(esta.solo_lectura, true, 'precondición: el escaneo confirmado es de sólo lectura')

	esta.confirmar()
	esta.enviar_confirmacion()
	esta.descartar()

	assert.deepEqual(llamadas.post, [], 'no hubo ningún POST')
	assert.deepEqual(llamadas.msgbox, [], 'no se abrió ninguna confirmación')
	assert.deepEqual(llamadas.dispatch, [], 'no se despachó nada al store')
})

test('CA10: texto_decision_proveedor() dice lo que se decidió en cada fila', () => {
	const componente = revision()
	assert.equal(typeof componente.methods.texto_decision_proveedor, 'function', 'falta el método texto_decision_proveedor')
	const { esta } = revision_con(detalle_confirmado())
	const antes = { id: 2, nombre: 'Proveedor B', codigo: 'ULTIMO-B' }
	const despues = { id: 1, nombre: 'Proveedor A', codigo: 'ESCANEO-A' }

	assert.equal(esta.texto_decision_proveedor({ decision_proveedor: { estado: 'paso', antes: antes, despues: despues } }), 'Pasó a Proveedor A · cód. ESCANEO-A')
	assert.equal(esta.texto_decision_proveedor({ decision_proveedor: { estado: 'siguio', antes: antes, despues: antes } }), 'Siguió con Proveedor B · cód. ULTIMO-B')
	assert.equal(esta.texto_decision_proveedor({ decision_proveedor: { estado: 'siguio', antes: null, despues: null } }), 'Siguió con su proveedor')
	assert.equal(esta.texto_decision_proveedor({ decision_proveedor: { estado: 'paso', antes: null, despues: null } }), 'Pasó a Proveedor A')
	assert.equal(esta.texto_decision_proveedor({ decision_proveedor: null }), '')
	assert.equal(esta.texto_decision_proveedor({}), '')
})

test('CA10: la celda editable con solo_lectura no pasa a editando al llamar empezar()', () => {
	const celda = cargar(RUTA_CELDA).default
	assert.ok(celda.props && celda.props.solo_lectura, 'falta la prop solo_lectura en EditableCell')

	const armar = solo_lectura => ({ solo_lectura: solo_lectura, texto: 'abc', editando: false, borrador: '', $refs: {}, $nextTick: () => {} })

	const normal = armar(false)
	celda.methods.empezar.call(normal)
	assert.strictEqual(normal.editando, true, 'control: una celda normal sí pasa a editando')

	const de_consulta = armar(true)
	celda.methods.empezar.call(de_consulta)
	assert.strictEqual(de_consulta.editando, false, 'una celda de sólo lectura no abre el input')
})

test('CA10: la celda de sólo lectura no se anuncia como botón (sin role="button" ni tabindex)', () => {
	const celdas = elementos_de(plantilla_de(RUTA_CELDA)).filter(el => atributo(el, '@click') === 'empezar')
	assert.ok(celdas.length >= 1, 'no se encontró el elemento clickeable de la celda')

	celdas.forEach(el => {
		const oculto_en_lectura = bajo_condicion(el, /!\s*solo_lectura/)
		const role_dinamico = atributo(el, ':role') || atributo(el, 'v-bind:role')
		const tabindex_dinamico = atributo(el, ':tabindex') || atributo(el, 'v-bind:tabindex')
		const dinamicos_con_lectura = !!role_dinamico && /solo_lectura/.test(role_dinamico) && !!tabindex_dinamico && /solo_lectura/.test(tabindex_dinamico)
		const estaticos = atributo(el, 'role') !== null || atributo(el, 'tabindex') !== null

		assert.ok(oculto_en_lectura || (dinamicos_con_lectura && !estaticos),
			'el elemento con @click="empezar" debe ocultarse en sólo lectura o llevar :role y :tabindex dependientes de solo_lectura (sin role/tabindex fijos)')
	})
})

test('CA10: la plantilla de la revisión deshabilita y oculta lo editable en sólo lectura', () => {
	const elementos = elementos_de(plantilla_de(RUTA_REVISION))

	const celdas = elementos.filter(el => el.tag === 'editable-cell')
	assert.ok(celdas.length > 0)
	celdas.forEach(el => {
		assert.equal(atributo(el, ':solo_lectura'), 'solo_lectura', 'cada <editable-cell> lleva :solo_lectura="solo_lectura"')
	})

	const selects = elementos.filter(el => el.tag === 'b-form-select')
	assert.ok(selects.length > 0)
	selects.forEach(el => {
		const deshabilitado = atributo(el, ':disabled') || ''
		assert.ok(/solo_lectura/.test(deshabilitado) || bajo_condicion(el, /!\s*solo_lectura/),
			'cada <b-form-select> lleva :disabled="solo_lectura" (o no se muestra en sólo lectura): ' + el.attrs.replace(/\s+/g, ' ').trim())
	})

	const incluir = elementos.filter(el => el.tag === 'b-form-checkbox' && atributo(el, 'v-model') === 'articulo.incluir')
	assert.equal(incluir.length, 1, 'se esperaba un solo checkbox de "incluir"')
	assert.ok(/solo_lectura/.test(atributo(incluir[0], ':disabled') || ''), 'el checkbox de incluir lleva :disabled="solo_lectura"')

	const botones = elementos.filter(el => el.tag === 'b-button' && ['confirmar', 'descartar'].indexOf(atributo(el, '@click')) !== -1)
	assert.equal(botones.length, 2, 'se esperaban los botones Confirmar y Descartar')
	botones.forEach(el => {
		assert.ok(bajo_condicion(el, /!\s*solo_lectura/), 'el botón ' + atributo(el, '@click') + ' tiene que estar bajo v-if="!solo_lectura"')
	})
})

// ---------------------------------------------------------------- CA11

/** El historial cargado, con `moment` y el entorno reemplazados. */
function historial() {
	return cargar(RUTA_HISTORIAL, { 'moment': () => ({ format: () => '' }), '@/runtime_config': { env: () => '' } }).default
}

test('CA11: ver_factura() abre la revisión del escaneo sin cerrar el historial', () => {
	const componente = historial()
	assert.equal(typeof componente.methods.ver_factura, 'function', 'falta el método ver_factura en ScanInvoiceHistory')

	const despachos = []
	const mostrados = []
	const ocultados = []
	componente.methods.ver_factura.call({
		$store: { dispatch: (nombre, valor) => { despachos.push([nombre, valor]) } },
		$bvModal: { show: id => { mostrados.push(id) }, hide: id => { ocultados.push(id) } },
	}, { uuid: 'u-1' })

	assert.deepEqual(despachos, [['provider_order_scan/abrir_revision', 'u-1']])
	assert.deepEqual(mostrados, ['scan-invoice-review'])
	assert.deepEqual(ocultados, [], 'el historial queda abierto debajo')
})

test('CA11: revisar() (escaneo para revisar) queda como hoy: cierra el historial y abre la revisión', () => {
	const componente = historial()
	const despachos = []
	const mostrados = []
	const ocultados = []

	componente.methods.revisar.call({
		$store: { dispatch: (nombre, valor) => { despachos.push([nombre, valor]) } },
		$bvModal: { show: id => { mostrados.push(id) }, hide: id => { ocultados.push(id) } },
	}, { uuid: 'u-2' })

	assert.deepEqual(ocultados, ['scan-invoice-history'])
	assert.deepEqual(despachos, [['provider_order_scan/abrir_revision', 'u-2']])
	assert.deepEqual(mostrados, ['scan-invoice-review'])
})

test('CA11: el botón "Ver factura" sólo aparece en los escaneos confirmados', () => {
	const elementos = elementos_de(plantilla_de(RUTA_HISTORIAL))
	const botones = elementos.filter(el => el.tag === 'b-button' && /Ver factura/.test(el.texto))

	assert.equal(botones.length, 1, 'se esperaba un solo botón "Ver factura" en el historial')
	assert.ok(bajo_condicion(botones[0], /estado_visible\s*={2,3}\s*'confirmado'/), 'el botón tiene que estar bajo estado_visible == \'confirmado\'')
	assert.equal(atributo(botones[0], '@click'), 'ver_factura(escaneo)')
	assert.equal(atributo(botones[0], ':data-testid'), `'scan-history-ver-' + escaneo.uuid`)

	// El botón de "Revisar y confirmar" sigue sólo para los que están para revisar.
	const revisar = elementos.filter(el => el.tag === 'b-button' && atributo(el, '@click') === 'revisar(escaneo)')
	assert.equal(revisar.length, 1)
	assert.ok(bajo_condicion(revisar[0], /estado_visible\s*={2,3}\s*'para_revisar'/))
})
