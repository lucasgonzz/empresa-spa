/*
 * Tests de aceptación de la misión pago-terceros-cc (empresa-spa): pago de un tercero al registrar un
 * cobro en la cuenta corriente de un cliente.
 *
 * Contrato que fijan (lo implementa el commit siguiente):
 *  - src/utils/third_party_payment.js: third_party_payload, third_party_error, third_party_label,
 *    document_digits_kind y client_body_from_properties.
 *  - components/common/current-acounts/pago/ThirdPartyPayer.vue (nuevo): buscador de clientes con
 *    consulta a ARCA por CUIT/DNI y alta del cliente con un clic.
 *  - pago/Index.vue: casilla «Pago de un tercero» (sólo en cuentas de clientes), validación en check(),
 *    clave third_party_client_id en el POST y limpieza en clear().
 *  - List.vue: «Pagó: <tercero>» en la celda de detalle de cada movimiento.
 *
 * Los módulos se cargan DENTRO de cada test para que, mientras no existan, falle cada uno por separado
 * con el motivo real (archivo o función inexistente) y no todo el archivo de golpe.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const compiler = require('vue-template-compiler')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const CARPETA_PAGO = 'components/common/current-acounts/pago/'
const RUTA_LIST = 'components/common/current-acounts/List.vue'

/** Lógica pura del pago de un tercero. */
function util_tercero() {
	return cargar('utils/third_party_payment.js')
}

/** Cliente existente que se elige como tercero. */
const juan_tercero = { id: 9, name: 'Juan Tercero', cuit: '20111111112', dni: '' }

/** Respuesta de ARCA para un CUIT que el comercio no tiene cargado. */
const afip_cuit = {
	nombre: 'JUAN', apellido: 'TERCERO', cuit: '20111111112', direccion: 'MITRE 100',
	condicion_iva: 'RESPONSABLE INSCRIPTO',
}
/** Respuesta de ARCA consultada por DNI (no informa el dni). */
const afip_dni = {
	nombre: 'ANA', apellido: 'PEREZ', cuit: '27301112225', direccion: 'BELGRANO 50',
	condicion_iva: 'MONOTRIBUTO',
}

/**
 * Arma un contexto tipo componente: métodos enlazados, props, data() evaluada y espías de $api,
 * $store, $toast, $emit y $bvModal.
 *
 * @param {object} opciones Opciones del componente (export default).
 * @param {object} props Props y propiedades extra (pisan lo que arma data()).
 * @param {object} respuestas {get, post} funciones (ruta, cuerpo) -> Promise.
 * @returns {object}
 */
function armar(opciones, props, respuestas) {
	const resp = respuestas || {}
	const ctx = {
		gets: [], posts: [], commits: [], toasts: [], emits: [], ocultados: [],
		$store: {
			state: { location: { models: [] }, provincia: { models: [] } },
			commit(nombre, valor) { ctx.commits.push([nombre, valor]) },
			dispatch() { return Promise.resolve() },
		},
		$toast: {
			error(mensaje) { ctx.toasts.push(mensaje) },
			warning(mensaje) { ctx.toasts.push(mensaje) },
			success(mensaje) { ctx.toasts.push(mensaje) },
		},
		$emit(nombre, valor) { ctx.emits.push([nombre, valor]) },
		$bvModal: { hide(id) { ctx.ocultados.push(id) } },
		$api: {
			get(ruta) { ctx.gets.push(ruta); return resp.get ? resp.get(ruta) : Promise.resolve({ data: {} }) },
			post(ruta, cuerpo) { ctx.posts.push([ruta, cuerpo]); return resp.post ? resp.post(ruta, cuerpo) : Promise.resolve({ data: {} }) },
		},
	}
	for (const [nombre, metodo] of Object.entries(opciones.methods || {})) ctx[nombre] = metodo.bind(ctx)
	if (opciones.data) Object.assign(ctx, opciones.data.call(ctx))
	Object.assign(ctx, props || {})
	return ctx
}

/** Carga ThirdPartyPayer.vue (el módulo del botón se reemplaza por uno vacío). */
function opciones_del_payer() {
	return cargar(CARPETA_PAGO + 'ThirdPartyPayer.vue', { '@/common-vue/components/BtnLoader': {} }).default
}

/** Arma el contexto de ThirdPartyPayer. */
function payer(props, respuestas) {
	return armar(opciones_del_payer(), Object.assign({ value: null, account_client_id: 5 }, props), respuestas)
}

/** Carga pago/Index.vue con sus dependencias pesadas reemplazadas por objetos vacíos. */
function opciones_del_modal() {
	return cargar(CARPETA_PAGO + 'Index.vue', {
		'@/components/common/current-acounts/pago/PaymentMethods': {},
		'@/common-vue/components/BtnLoader': {},
		'@/components/common/current-acounts/SelectUnidadDeNegocio': {},
		'@/mixins/clients': {},
		'@/mixins/current_acounts': {},
		'@/mixins/metodos_de_pago_validacion': {},
	}).default
}

/** Arma el contexto del modal de pago, con los métodos de los mixins reemplazados por espías. */
function modal(props, respuestas) {
	return armar(opciones_del_modal(), Object.assign({
		from_model_name: 'client',
		from_model: { id: 5 },
		from_credit_account: { id: 50, moneda_id: 1 },
		to_pay: null,
		to_pay_ids: [],
		payment_plan_cuota: null,
		hasExtencion() { return false },
		hay_metodo_de_pago_sin_elegir() { return false },
		hay_moneda_sin_cotizacion() { return false },
	}, props), respuestas)
}

/** Lee el SFC de un .vue de src/. */
function sfc_de(ruta) {
	return compiler.parseComponent(fs.readFileSync(path.join(__dirname, '..', 'src', ruta), 'utf8'))
}

/** Compila el template de un .vue y devuelve su AST. */
function ast_de(ruta) {
	return compiler.compile(sfc_de(ruta).template.content, { whitespace: 'condense' }).ast
}

/** Hijos de un nodo del AST, incluidos los slots con alcance (template #nombre="{...}"). */
function hijos_de(nodo) {
	let hijos = (nodo.children || []).filter(h => h.type === 1)
	for (const slot of Object.values(nodo.scopedSlots || {})) hijos.push(slot)
	for (const bloque of nodo.ifConditions || []) if (bloque.block !== nodo) hijos.push(bloque.block)
	return hijos
}

/** Busca el primer nodo del AST que cumple la condición. */
function buscar(nodo, condicion) {
	if (condicion(nodo)) return nodo
	for (const hijo of hijos_de(nodo)) {
		const encontrado = buscar(hijo, condicion)
		if (encontrado) return encontrado
	}
	return null
}

/** Texto (expresiones incluidas) de todos los descendientes de un nodo. */
function texto_de(nodo) {
	let texto = nodo.text || ''
	for (const hijo of nodo.children || []) texto += ' ' + (hijo.type === 1 ? texto_de(hijo) : (hijo.text || '') + ' ' + (hijo.expression || ''))
	return texto
}

/** Espera a que se resuelvan las promesas pendientes. */
function esperar() {
	return new Promise(resolver => setTimeout(resolver, 20))
}

// ---------------------------------------------------------------------------------------------
// CA11 y CA12: lógica pura y payload
// ---------------------------------------------------------------------------------------------

test('CA11 payload del tercero: sólo con casilla, tercero con id y cuenta de cliente', () => {
	const { third_party_payload: payload } = util_tercero()
	assert.deepEqual(payload(true, { id: 9 }, 'client'), { third_party_client_id: 9 })
	assert.deepEqual(payload(false, { id: 9 }, 'client'), {})
	assert.deepEqual(payload(true, null, 'client'), {})
	assert.deepEqual(payload(true, { id: 9 }, 'provider'), {})
})

test('CA11 hacerPago manda el tercero sólo si corresponde', () => {
	const casos = [
		{ pago_de_tercero: true, tercero_del_pago: { id: 9 }, from_model_name: 'client', manda: true },
		{ pago_de_tercero: false, tercero_del_pago: { id: 9 }, from_model_name: 'client', manda: false },
		{ pago_de_tercero: true, tercero_del_pago: { id: 9 }, from_model_name: 'provider', manda: false },
	]
	for (const caso of casos) {
		const ctx = modal({
			pago_de_tercero: caso.pago_de_tercero,
			tercero_del_pago: caso.tercero_del_pago,
			from_model_name: caso.from_model_name,
			loading: false,
			business_unit_id: null,
			pago: { haber: '400', current_acount_payment_methods: [] },
			check() { return true },
		// Una promesa que nunca se resuelve: el test sólo mira el cuerpo del POST.
		}, { post: () => new Promise(() => {}) })
		ctx.hacerPago()
		assert.equal(ctx.posts.length, 1, 'hizo un POST')
		const cuerpo = ctx.posts[0][1]
		if (caso.manda) {
			assert.equal(cuerpo.third_party_client_id, 9)
		} else {
			assert.ok(!('third_party_client_id' in cuerpo), 'no manda la clave: ' + JSON.stringify(caso))
		}
	}
})

test('CA12 validación del tercero', () => {
	const { third_party_error: error } = util_tercero()
	assert.equal(error(true, null, 5), 'Elegí el cliente que hizo el pago o desmarcá «Pago de un tercero».')
	assert.equal(error(true, { id: 5 }, 5), 'El tercero no puede ser el mismo cliente de la cuenta corriente.')
	assert.equal(error(true, { id: 9 }, 5), null)
	assert.equal(error(false, null, 5), null)
})

test('CA12 check() frena sin tercero y deja pasar con tercero', () => {
	const base = { pago: { haber: '400', current_acount_payment_methods: [] }, pago_de_tercero: true }
	const sin_tercero = modal(Object.assign({ tercero_del_pago: null }, base))
	assert.equal(sin_tercero.check(), false)
	assert.deepEqual(sin_tercero.toasts, ['Elegí el cliente que hizo el pago o desmarcá «Pago de un tercero».'])

	const mismo_cliente = modal(Object.assign({ tercero_del_pago: { id: 5 } }, base))
	assert.equal(mismo_cliente.check(), false)
	assert.deepEqual(mismo_cliente.toasts, ['El tercero no puede ser el mismo cliente de la cuenta corriente.'])

	const bien = modal(Object.assign({ tercero_del_pago: { id: 9 } }, base))
	assert.equal(bien.check(), true)
	assert.deepEqual(bien.toasts, [])
})

test('CA12 el check() de pago/Index.vue llama a third_party_error', () => {
	const fuente = sfc_de(CARPETA_PAGO + 'Index.vue').script.content
	assert.match(fuente, /third_party_error\s*\(/)
})

// ---------------------------------------------------------------------------------------------
// CA13: buscador
// ---------------------------------------------------------------------------------------------

test('CA13 buscador del tercero: configuración del search-component', () => {
	const ast = ast_de(CARPETA_PAGO + 'ThirdPartyPayer.vue')
	const buscador = buscar(ast, n => n.tag === 'search-component')
	assert.ok(buscador, 'usa search-component')
	const attrs = buscador.attrsMap
	assert.equal(attrs.model_name, 'client')
	assert.equal(attrs[':save_if_not_exist'], 'false', 'no crea un cliente con el texto escrito')
	assert.ok('emit_selected_with_null' in attrs || ':emit_selected_with_null' in attrs, 'emite setSelected con null')
	assert.ok('tax_id_afip_lookup_on_second_enter' in attrs || ':tax_id_afip_lookup_on_second_enter' in attrs)
	assert.ok(attrs[':id'] && !('id' in attrs), 'el id va ligado (único por instancia), no literal')
	assert.ok(attrs.show_btn_create !== 'true' && attrs[':show_btn_create'] !== 'true', 'sin botón de crear')
	const filtro = new Function('return ' + attrs[':props_to_filter'])()
	assert.ok(filtro.includes('dni') && filtro.includes('cuit'), 'filtra por dni y cuit')
	assert.ok(buscador.events && buscador.events.setSelected, 'escucha setSelected')
})

test('CA13 al_elegir con un cliente lo emite; con el mismo cliente de la cuenta avisa y no emite', () => {
	const ctx = payer({ account_client_id: 5 })
	ctx.al_elegir({ model: { id: 9 } })
	assert.deepEqual(ctx.emits, [['input', { id: 9 }]])

	const mismo = payer({ account_client_id: 5 })
	mismo.al_elegir({ model: { id: 5 } })
	assert.deepEqual(mismo.emits, [])
	assert.deepEqual(mismo.toasts, ['El tercero no puede ser el mismo cliente de la cuenta corriente.'])
})

test('CA13 al_elegir con texto que no es documento avisa sin consultar; vacío no hace nada', () => {
	const ctx = payer()
	ctx.al_elegir({ model: null, query: 'Ferreteria' })
	assert.deepEqual(ctx.gets, [])
	assert.deepEqual(ctx.toasts, ['No hay clientes con «Ferreteria». Para buscarlo en ARCA escribí su CUIT o DNI.'])
	ctx.al_elegir({ model: null, query: '  ' })
	assert.deepEqual(ctx.gets, [])
	assert.equal(ctx.toasts.length, 1)
})

test('CA13 util: document_digits_kind, third_party_label y client_body_from_properties', () => {
	const u = util_tercero()
	assert.equal(u.document_digits_kind('20-11111111-2'), 'cuit')
	assert.equal(u.document_digits_kind('30.111.222'), 'dni')
	assert.equal(u.document_digits_kind('1234567'), 'dni')
	assert.equal(u.document_digits_kind('123'), null)
	assert.equal(u.document_digits_kind('Ferreteria'), null)
	assert.deepEqual(u.client_body_from_properties([{ key: 'name', value: 'A' }, { key: 'cuit', value: '2' }]), { name: 'A', cuit: '2' })
})

// ---------------------------------------------------------------------------------------------
// CA14: ARCA y alta del cliente
// ---------------------------------------------------------------------------------------------

test('CA14 con un CUIT escrito consulta ARCA con los dígitos', async () => {
	const ctx = payer({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }) })
	await ctx.al_elegir({ model: null, query: '20-11111111-2' })
	assert.deepEqual(ctx.gets, ['client/get-afip-information-by-cuit/20111111112'])
})

test('CA14 con un DNI escrito consulta ARCA con los dígitos', async () => {
	const ctx = payer({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_dni } }) })
	await ctx.al_elegir({ model: null, query: '30.111.222' })
	assert.deepEqual(ctx.gets, ['client/get-afip-information-by-cuit/30111222'])
})

test('CA14 si ARCA devuelve un cliente existente lo elige y no crea nada', async () => {
	const ctx = payer({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, model: { id: 9 }, afip_data: afip_cuit } }) })
	await ctx.al_elegir({ model: null, query: '20111111112' })
	assert.deepEqual(ctx.emits, [['input', { id: 9 }]])
	assert.equal(ctx.posts.length, 0)
})

test('CA14 si ARCA devuelve al mismo cliente de la cuenta no lo elige', async () => {
	const ctx = payer({ account_client_id: 9 }, { get: () => Promise.resolve({ data: { hubo_un_error: false, model: { id: 9 } } }) })
	await ctx.al_elegir({ model: null, query: '20111111112' })
	assert.deepEqual(ctx.emits, [])
	assert.deepEqual(ctx.toasts, ['El tercero no puede ser el mismo cliente de la cuenta corriente.'])
})

test('CA14 sin cliente existente deja la propuesta de ARCA y no crea nada todavía', async () => {
	const ctx = payer({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }) })
	await ctx.al_elegir({ model: null, query: '20111111112' })
	assert.ok(ctx.propuesta_de_arca, 'propuesta_de_arca cargada')
	assert.equal(ctx.propuesta_de_arca.afip_data, afip_cuit)
	assert.equal(ctx.propuesta_de_arca.digitos, '20111111112')
	assert.equal(ctx.posts.length, 0)
	assert.deepEqual(ctx.emits, [])
})

test('CA14 crear_cliente_desde_arca hace un POST client con los datos de ARCA y elige al creado', async () => {
	const { nombre_desde_arca, iva_condition_id_desde_arca } = cargar('utils/datos_de_arca_en_cliente.js')
	const creado = { id: 77, name: 'JUAN TERCERO', cuit: '20111111112' }
	const ctx = payer({}, {
		get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }),
		post: () => Promise.resolve({ data: { model: creado } }),
	})
	await ctx.al_elegir({ model: null, query: '20111111112' })
	await ctx.crear_cliente_desde_arca()
	assert.equal(ctx.posts.length, 1)
	assert.equal(ctx.posts[0][0], 'client')
	assert.equal(ctx.posts[0][1].name, nombre_desde_arca(afip_cuit))
	assert.equal(ctx.posts[0][1].cuit, '20111111112')
	assert.equal(ctx.posts[0][1].iva_condition_id, iva_condition_id_desde_arca(afip_cuit.condicion_iva))
	assert.ok(!('dni' in ctx.posts[0][1]), 'una consulta por CUIT no inventa un dni')
	assert.deepEqual(ctx.commits.filter(c => c[0] === 'client/add'), [['client/add', creado]])
	assert.deepEqual(ctx.emits, [['input', creado]])
	assert.equal(ctx.propuesta_de_arca, null)
})

test('CA14 en la consulta por DNI el cliente creado lleva el dni', async () => {
	const ctx = payer({}, {
		get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_dni } }),
		post: () => Promise.resolve({ data: { model: { id: 78 } } }),
	})
	await ctx.al_elegir({ model: null, query: '30111222' })
	await ctx.crear_cliente_desde_arca()
	assert.equal(ctx.posts[0][1].dni, '30111222')
	assert.equal(ctx.posts[0][1].cuit, '27301112225')
})

test('CA14 dos llamadas seguidas a crear_cliente_desde_arca hacen un solo POST', async () => {
	const ctx = payer({}, {
		get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }),
		post: () => Promise.resolve({ data: { model: { id: 77 } } }),
	})
	await ctx.al_elegir({ model: null, query: '20111111112' })
	const primera = ctx.crear_cliente_desde_arca()
	const segunda = ctx.crear_cliente_desde_arca()
	await Promise.all([primera, segunda])
	assert.equal(ctx.posts.length, 1)
})

test('CA14 un error de ARCA se muestra y no emite ni propone nada', async () => {
	const ctx = payer({}, { get: () => Promise.resolve({ data: { hubo_un_error: true, error: 'sin certificado' } }) })
	await ctx.al_elegir({ model: null, query: '20111111112' })
	assert.deepEqual(ctx.toasts, ['ARCA dice: sin certificado'])
	assert.deepEqual(ctx.emits, [])
	assert.ok(!ctx.propuesta_de_arca)
})

test('CA14 el indicador global se prende y se apaga en .then y en .catch', async () => {
	const bien = payer({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }) })
	await bien.al_elegir({ model: null, query: '20111111112' })
	const cargas_bien = bien.commits.filter(c => c[0] === 'auth/setLoading').map(c => c[1])
	assert.deepEqual(cargas_bien, [true, false])
	assert.equal(bien.commits.filter(c => c[0] === 'auth/setMessage').pop()[1], '')

	const mal = payer({}, { get: () => Promise.reject(new Error('red')) })
	await mal.al_elegir({ model: null, query: '20111111112' })
	await esperar()
	const cargas_mal = mal.commits.filter(c => c[0] === 'auth/setLoading').map(c => c[1])
	assert.deepEqual(cargas_mal, [true, false])
	assert.deepEqual(mal.toasts, ['Error al buscar en ARCA'])

	const alta = payer({}, {
		get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }),
		post: () => Promise.reject({ response: { data: { message: 'CUIT repetido' } } }),
	})
	await alta.al_elegir({ model: null, query: '20111111112' })
	await alta.crear_cliente_desde_arca()
	const cargas_alta = alta.commits.filter(c => c[0] === 'auth/setLoading').map(c => c[1])
	assert.deepEqual(cargas_alta, [true, false, true, false])
	assert.deepEqual(alta.toasts, ['CUIT repetido'])
	assert.deepEqual(alta.emits, [])
})

// ---------------------------------------------------------------------------------------------
// CA15: la lista muestra «Pagó»
// ---------------------------------------------------------------------------------------------

test('CA15 la lista muestra Pagó: etiqueta del tercero', () => {
	const { third_party_label: etiqueta } = util_tercero()
	assert.equal(etiqueta({ name: 'Juan', cuit: '20111111112' }), 'Juan (CUIT 20111111112)')
	assert.equal(etiqueta({ name: 'Ana', dni: '30111222' }), 'Ana (DNI 30111222)')
	assert.equal(etiqueta({ name: 'Pedro' }), 'Pedro')
	assert.equal(etiqueta({ name: 'Luis', cuit: '', dni: '1234567' }), 'Luis (DNI 1234567)')
})

test('CA15 el template de List.vue muestra al tercero dentro del slot table_left_options', () => {
	const ast = ast_de(RUTA_LIST)
	const celda = buscar(ast, n => n.type === 1 && /cc-celda-detalle/.test(n.attrsMap && n.attrsMap.class || '') && n.attrsMap[':data-testid'])
	assert.ok(celda, 'existe la celda de detalle')
	const tercero = buscar(celda, n => n !== celda && n.attrsMap && /third_party_client/.test(n.attrsMap['v-if'] || ''))
	assert.ok(tercero, 'hay un elemento con v-if sobre model.third_party_client')
	assert.match(tercero.attrsMap[':data-testid'] || '', /^'tercero-del-pago-'\s*\+\s*model\.id$/)
	assert.match(texto_de(tercero) + ' ' + JSON.stringify(tercero.attrsMap), /third_party_label/)
})

test('CA15 List.vue delega la etiqueta en el util', () => {
	const fuente = sfc_de(RUTA_LIST).script.content
	assert.match(fuente, /import\s*\{[^}]*third_party_label[^}]*\}\s*from\s*'@\/utils\/third_party_payment'/)
	assert.match(fuente, /third_party_label\s*\(/)
})

// ---------------------------------------------------------------------------------------------
// CA16: casilla sólo en clientes y limpieza
// ---------------------------------------------------------------------------------------------

test('CA16 casilla sólo en clientes y clear', () => {
	const ast = ast_de(CARPETA_PAGO + 'Index.vue')
	const casilla = buscar(ast, n => n.attrsMap && n.attrsMap['data-testid'] === 'pago-de-tercero')
	assert.ok(casilla, 'existe la casilla data-testid="pago-de-tercero"')
	let grupo = casilla
	while (grupo && grupo.tag !== 'b-form-group') grupo = grupo.parent
	assert.ok(grupo, 'la casilla está dentro de un b-form-group')
	assert.match(grupo.attrsMap['v-if'] || '', /from_model_name\s*==\s*'client'/)
	assert.ok(buscar(ast, n => n.tag === 'third-party-payer'), 'usa third-party-payer')
	const payer_ast = buscar(ast, n => n.tag === 'third-party-payer')
	assert.equal(payer_ast.attrsMap['v-model'], 'tercero_del_pago')
	assert.equal(payer_ast.attrsMap[':account_client_id'], 'from_model.id')

	const ctx = modal({})
	assert.equal(ctx.pago_de_tercero, false)
	assert.equal(ctx.tercero_del_pago, null)
	ctx.pago_de_tercero = true
	ctx.tercero_del_pago = { id: 9 }
	ctx.clear()
	assert.equal(ctx.pago_de_tercero, false)
	assert.equal(ctx.tercero_del_pago, null)
})

// ---------------------------------------------------------------------------------------------
// Ronda 2 (verificación de interfaz): DNI/CUIT de un cliente existente, alta con los defaults del
// formulario de clientes y chip del buscador limpio tras un rechazo.
// ---------------------------------------------------------------------------------------------

test('R2-1 util: third_party_search_params fija las props de búsqueda (incluye dni y cuit) sin depender de la preferencia del usuario', () => {
	const params = util_tercero().third_party_search_params()
	const por_clave = {}
	params.forEach(p => { por_clave[p.key] = p.value })
	for (const prop of ['num', 'name', 'dni', 'cuit', 'razon_social']) {
		assert.ok(por_clave.props.includes(prop), 'busca por ' + prop)
	}
	assert.deepEqual(por_clave.relation_props, [], 'sin relaciones de la preferencia guardada')
	assert.deepEqual(por_clave.extra_filters, [], 'sin filtros extra de la preferencia guardada')
})

test('R2-1 el buscador manda esas props a la API (props_to_send_to_api pisa las del buscador general)', () => {
	const ast = ast_de(CARPETA_PAGO + 'ThirdPartyPayer.vue')
	const buscador = buscar(ast, n => n.tag === 'search-component')
	const nombre = buscador.attrsMap[':props_to_send_to_api']
	assert.ok(nombre, 'el search-component recibe :props_to_send_to_api')
	const ctx = payer()
	assert.deepEqual(ctx[nombre], util_tercero().third_party_search_params())
})

test('R2-2 util: client_body_from_properties suma los defaults del modelo cliente (los no vacíos) y ARCA pisa', () => {
	const u = util_tercero()
	const modelo = [
		{ key: 'name', value: '' },
		{ key: 'pasar_ventas_a_la_cuenta_corriente_sin_esperar_a_facturar', value: 0 },
		{ key: 'pais_exportacion_id', value: 1 },
		{ key: 'provincia_id' },
		{ key: 'dni', value: '' },
	]
	const cuerpo = u.client_body_from_properties([{ key: 'name', value: 'A' }, { key: 'pais_exportacion_id', value: 5 }], modelo)
	assert.deepEqual(cuerpo, { name: 'A', pasar_ventas_a_la_cuenta_corriente_sin_esperar_a_facturar: 0, pais_exportacion_id: 5 })
})

test('R2-2 crear_cliente_desde_arca manda las propiedades con default del formulario de clientes (con la extensión apagada también)', async () => {
	const modelo = cargar('models/client.js').default
	const ctx = payer({}, {
		get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_cuit } }),
		post: () => Promise.resolve({ data: { model: { id: 77 } } }),
	})
	await ctx.al_elegir({ model: null, query: '20111111112' })
	await ctx.crear_cliente_desde_arca()
	const cuerpo = ctx.posts[0][1]
	assert.strictEqual(cuerpo.pasar_ventas_a_la_cuenta_corriente_sin_esperar_a_facturar, 0)
	// Toda propiedad del modelo con default no vacío viaja (ARCA sólo pisa las suyas).
	modelo.properties.forEach(prop => {
		if (typeof prop.value !== 'undefined' && prop.value !== '') {
			assert.ok(prop.key in cuerpo, 'viaja ' + prop.key)
		}
	})
	assert.equal(cuerpo.cuit, '20111111112')
})

test('R2-3 el buscador se vuelve a montar (key) cuando se rechaza al mismo cliente de la cuenta, para que no quede su chip', () => {
	const ast = ast_de(CARPETA_PAGO + 'ThirdPartyPayer.vue')
	const buscador = buscar(ast, n => n.tag === 'search-component')
	assert.equal(buscador.key, 'buscador_clave', 'el search-component lleva :key="buscador_clave"')
	const ctx = payer({ account_client_id: 5 })
	const antes = ctx.buscador_clave
	ctx.al_elegir({ model: { id: 5 } })
	assert.notEqual(ctx.buscador_clave, antes, 'cambia la clave tras el rechazo')
	assert.deepEqual(ctx.emits, [])
	// Un cliente válido no remonta (se oculta el buscador por el v-if de todos modos).
	const valido = payer({ account_client_id: 5 })
	const clave = valido.buscador_clave
	valido.al_elegir({ model: { id: 9 } })
	assert.equal(valido.buscador_clave, clave)
})
