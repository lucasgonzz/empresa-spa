/*
 * Tests de aceptación de la misión facturar-terceros-arca-cliente (empresa-spa).
 *
 * Contrato que fijan (lo implementa el commit siguiente):
 *  - src/utils/billing_third_party.js: tipo_de_documento_por_digitos, tercero_desde_cliente,
 *    buscar_tercero_por_documento, resolver_tercero_de_cliente, tercero_desde_respuesta_arca,
 *    aplicar_arca_al_formulario y cuerpo_para_guardar_tercero.
 *  - ThirdPartyForm.vue: «Buscar en ARCA» con CUIT, CUIL y DNI, en la misma fila que el número y con Enter.
 *  - ClientSearch.vue (nuevo): buscador de clientes del sistema que, sin resultados, consulta ARCA.
 *  - Index.vue: la vista arranca siempre en la lista (con el buscador arriba) y `completar` abre el
 *    formulario precargado.
 *
 * Los módulos se cargan DENTRO de cada test para que, mientras no existan, falle cada uno por
 * separado con el motivo real (función o archivo inexistente) y no todo el archivo de golpe.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const compiler = require('vue-template-compiler')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const CARPETA = 'components/ventas/modals/afip-ticket/billing-third-parties/'

/** Lógica pura de terceros. */
function terceros_util() {
	return cargar('utils/billing_third_party.js')
}

/** Tercero «Empresa X SA» tal como lo devuelve la API. */
const empresa_x = {
	id: 7, client_id: 3, doc_type: 80, doc_number: '30712345671', name: 'Empresa X SA',
	iva_condition_id: 1, iva_condition: { id: 1, name: 'Responsable inscripto' },
	address: 'Av. Siempre Viva 742, Rosario', email: null,
}
/** Cliente de la venta que se factura. */
const sale_client = { id: 3, name: 'Juan' }
/** Cliente con CUIT y razón social. */
const sur = {
	id: 21, name: 'Ferretería Sur', razon_social: 'SUR MATERIALES SRL', cuit: '30-71234567-1', dni: '',
	iva_condition_id: 1, address: 'Mitre 100', email: 'compras@sur.com',
}
/** Cliente sólo con DNI. */
const juan_dni = {
	id: 30, name: 'Juan Pérez', razon_social: null, cuit: null, dni: '30111222',
	iva_condition_id: 3, address: 'Calle Falsa 123', email: null,
}
/** Cliente sin documento ni condición de IVA. */
const pedro = { id: 31, name: 'Pedro', cuit: '', dni: '', iva_condition_id: null }
/** Padrón A13 por DNI: devuelve el CUIT real y condición «NO DETERMINADO». */
const afip_dni = {
	nombre: 'ANA', apellido: 'PEREZ', cuit: '27301112225', dni: '30111222',
	direccion: 'BELGRANO 50', condicion_iva: 'NO DETERMINADO',
}
/** Datos que tiene que producir afip_dni consultado con el DNI. */
const datos_de_afip_dni = {
	doc_type: 80, doc_number: '27301112225', name: 'ANA PEREZ', iva_condition_id: 3,
	address: 'BELGRANO 50', email: '',
}

/**
 * Arma un contexto tipo componente: métodos enlazados, props, data() evaluada y espías de $api,
 * $store, $toast, $emit y $bvModal.
 *
 * @param {object} opciones Opciones del componente (export default).
 * @param {object} props Props y propiedades extra.
 * @param {object} respuestas {get, post} funciones (ruta, cuerpo) -> Promise; por defecto resuelven {data: {}}.
 * @returns {object}
 */
function armar(opciones, props, respuestas) {
	const resp = respuestas || {}
	const ctx = {
		gets: [], posts: [], commits: [], toasts: [], emits: [], ocultados: [],
		$store: { commit(nombre, valor) { ctx.commits.push([nombre, valor]) } },
		$toast: { error(mensaje) { ctx.toasts.push(mensaje) }, warning(mensaje) { ctx.toasts.push(mensaje) } },
		$emit(nombre, valor) { ctx.emits.push([nombre, valor]) },
		$bvModal: { hide(id) { ctx.ocultados.push(id) } },
		getOptions() { return [] },
		$api: {
			get(ruta) { ctx.gets.push(ruta); return resp.get ? resp.get(ruta) : Promise.resolve({ data: {} }) },
			post(ruta, cuerpo) { ctx.posts.push([ruta, cuerpo]); return resp.post ? resp.post(ruta, cuerpo) : Promise.resolve({ data: {} }) },
		},
	}
	Object.assign(ctx, props || {})
	for (const [nombre, metodo] of Object.entries(opciones.methods || {})) ctx[nombre] = metodo.bind(ctx)
	if (opciones.data) Object.assign(ctx, opciones.data.call(ctx))
	return ctx
}

/** Carga ThirdPartyForm y arma su contexto. */
function formulario(props, respuestas) {
	const opciones = cargar(CARPETA + 'ThirdPartyForm.vue', { '@/common-vue/components/BtnLoader': {} }).default
	return armar(opciones, Object.assign({ sale_client, tercero: null, puede_volver: false, precarga: null }, props), respuestas)
}

/** Carga ClientSearch y arma su contexto. */
function buscador(props, respuestas) {
	const opciones = cargar(CARPETA + 'ClientSearch.vue').default
	return armar(opciones, Object.assign({ sale_client, terceros: [] }, props), respuestas)
}

/** Carga Index y arma su contexto. */
function orquestador(respuestas) {
	const opciones = cargar(CARPETA + 'Index.vue').default
	return armar(opciones, { sale_client }, respuestas)
}

/** Lee un .vue del módulo y devuelve su SFC parseado. */
function sfc_de(archivo) {
	const ruta = path.join(__dirname, '..', 'src', CARPETA + archivo)
	return compiler.parseComponent(fs.readFileSync(ruta, 'utf8'))
}

/** Busca el primer nodo del AST que cumple la condición. */
function buscar(nodo, condicion) {
	if (condicion(nodo)) return nodo
	for (const hijo of nodo.children || []) {
		const encontrado = hijo.type === 1 ? buscar(hijo, condicion) : null
		if (encontrado) return encontrado
	}
	return null
}

/** Compila el template de un .vue y devuelve su AST. */
function ast_de(archivo) {
	return compiler.compile(sfc_de(archivo).template.content, { whitespace: 'condense' }).ast
}

/** Espera a que se resuelvan las promesas pendientes. */
function esperar() {
	return new Promise(resolver => setImmediate(resolver))
}

// ---------------------------------------------------------------------------------------------
// CA1 a CA7: lógica pura
// ---------------------------------------------------------------------------------------------

test('CA1 tipo_de_documento_por_digitos clasifica CUIT, DNI y el resto', () => {
	const { tipo_de_documento_por_digitos: tipo } = terceros_util()
	assert.equal(tipo('30-71234567-1'), 80)
	assert.equal(tipo('30.111.222'), 96)
	assert.equal(tipo('1234567'), 96)
	assert.equal(tipo('123456'), null)
	assert.equal(tipo('123456789'), null)
	assert.equal(tipo(''), null)
	assert.equal(tipo(null), null)
})

test('CA2 tercero_desde_cliente arma documento, razón social, IVA, domicilio y email', () => {
	const { tercero_desde_cliente: desde } = terceros_util()
	assert.deepEqual(desde(sur), {
		doc_type: 80, doc_number: '30712345671', name: 'SUR MATERIALES SRL', iva_condition_id: 1,
		address: 'Mitre 100', email: 'compras@sur.com',
	})
	assert.deepEqual(desde(juan_dni), {
		doc_type: 96, doc_number: '30111222', name: 'Juan Pérez', iva_condition_id: 3,
		address: 'Calle Falsa 123', email: '',
	})
	assert.deepEqual(desde(pedro), {
		doc_type: 80, doc_number: '', name: 'Pedro', iva_condition_id: 0, address: '', email: '',
	})
	// Un DNI cargado por error en el campo CUIT sale como DNI.
	const raro = desde({ id: 40, name: 'Raro', cuit: '30111222', dni: '' })
	assert.equal(raro.doc_type, 96)
	assert.equal(raro.doc_number, '30111222')
})

test('CA3 buscar_tercero_por_documento encuentra por dígitos e ignora vacíos', () => {
	const { buscar_tercero_por_documento: buscar_tercero } = terceros_util()
	assert.equal(buscar_tercero([empresa_x], ['30712345671']), empresa_x)
	assert.equal(buscar_tercero([empresa_x], ['', '20111222333']), null)
	assert.equal(buscar_tercero([empresa_x], []), null)
	assert.equal(buscar_tercero([empresa_x], ['']), null)
})

test('CA4 resolver_tercero_de_cliente decide usar, guardar o completar', () => {
	const { resolver_tercero_de_cliente: resolver } = terceros_util()
	const nuevo = resolver([], sur)
	assert.equal(nuevo.accion, 'guardar')
	assert.equal(nuevo.tercero, null)

	const existente = resolver([empresa_x], Object.assign({}, sur, { cuit: '30712345671' }))
	assert.equal(existente.accion, 'usar')
	assert.equal(existente.tercero.id, 7)

	assert.equal(resolver([], pedro).accion, 'completar')
	assert.equal(resolver([], Object.assign({}, sur, { cuit: '30712345672' })).accion, 'completar')
	assert.equal(resolver([], juan_dni).accion, 'guardar')
})

test('CA5 tercero_desde_respuesta_arca pasa un DNI a CUIT cuando ARCA lo informa', () => {
	const { tercero_desde_respuesta_arca: desde_arca } = terceros_util()
	assert.deepEqual(desde_arca(afip_dni, '30111222'), datos_de_afip_dni)

	const sin_cuit = desde_arca(Object.assign({}, afip_dni, { cuit: '' }), '30111222')
	assert.equal(sin_cuit.doc_type, 96)
	assert.equal(sin_cuit.doc_number, '30111222')

	const empresa = desde_arca({
		nombre: 'EMPRESA X SA', apellido: '', cuit: '30712345671', direccion: null, condicion_iva: 'RESPONSABLE INSCRIPTO',
	}, '30712345671')
	assert.equal(empresa.doc_type, 80)
	assert.equal(empresa.iva_condition_id, 1)
	assert.equal(empresa.address, '')
})

test('CA6 aplicar_arca_al_formulario conserva email y CUIL y no muta', () => {
	const { aplicar_arca_al_formulario: aplicar } = terceros_util()
	const entrada = { doc_type: 96, doc_number: '30111222', name: '', iva_condition_id: 0, address: '', email: 'ana@x.com' }
	const copia = JSON.parse(JSON.stringify(entrada))
	const salida = aplicar(entrada, afip_dni, '30111222')
	assert.equal(salida.doc_type, 80)
	assert.equal(salida.doc_number, '27301112225')
	assert.equal(salida.name, 'ANA PEREZ')
	assert.equal(salida.email, 'ana@x.com')
	assert.deepEqual(entrada, copia)
	assert.notEqual(salida, entrada)

	const cuil = aplicar(
		{ doc_type: 86, doc_number: '30712345671', name: '', iva_condition_id: 0, address: '', email: '' },
		{ nombre: 'EMPRESA X SA', apellido: '', cuit: '30712345671', direccion: null, condicion_iva: 'RESPONSABLE INSCRIPTO' },
		'30712345671'
	)
	assert.equal(cuil.doc_type, 86)
})

test('CA7 cuerpo_para_guardar_tercero normaliza y manda null en opcionales vacíos', () => {
	const { cuerpo_para_guardar_tercero: cuerpo } = terceros_util()
	assert.deepEqual(cuerpo({
		doc_type: '80', doc_number: '30-71234567-1', name: ' X ', iva_condition_id: '1', address: '', email: ' ',
	}), {
		doc_type: 80, doc_number: '30712345671', name: 'X', iva_condition_id: 1, address: null, email: null,
	})
})

// ---------------------------------------------------------------------------------------------
// CA8 y CA9: formulario
// ---------------------------------------------------------------------------------------------

test('CA8 ThirdPartyForm.buscar_en_arca consulta con DNI y precarga el CUIT', async () => {
	const ctx = formulario({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_dni } }) })
	ctx.datos.doc_type = 96
	ctx.datos.doc_number = '30111222'
	await ctx.buscar_en_arca()
	assert.deepEqual(ctx.gets, ['client/get-afip-information-by-cuit/30111222'])
	assert.equal(ctx.datos.doc_type, 80)
	assert.equal(ctx.datos.doc_number, '27301112225')
	assert.equal(ctx.datos.name, 'ANA PEREZ')
})

test('CA8 buscar_en_arca con un número que no es CUIT ni DNI no llama a la API y avisa', async () => {
	const ctx = formulario()
	ctx.datos.doc_type = 96
	ctx.datos.doc_number = '123'
	await ctx.buscar_en_arca()
	assert.equal(ctx.gets.length, 0)
	assert.equal(ctx.toasts.length, 1)
})

test('CA8 buscar_en_arca no hace nada si ya está buscando (Enter repetido)', async () => {
	const ctx = formulario()
	ctx.datos.doc_number = '30712345671'
	ctx.buscando = true
	await ctx.buscar_en_arca()
	assert.equal(ctx.gets.length, 0)
})

test('CA9 ThirdPartyForm: botón sin v-if, btn-modulo, en la fila del número y con Enter prevent', () => {
	const ast = ast_de('ThirdPartyForm.vue')
	const boton = buscar(ast, n => n.attrsMap && n.attrsMap['data-testid'] === 'tercero-buscar-arca')
	assert.ok(boton, 'existe el botón Buscar en ARCA')
	assert.equal(boton.if, undefined, 'el botón no depende de un v-if')
	assert.ok(/btn-modulo/.test(boton.staticClass), 'tiene la clase btn-modulo')
	const fila = boton.parent
	assert.ok(/third-party-form__documento/.test(fila.staticClass), 'está dentro de la fila del documento')
	const entrada = fila.children.find(n => n.type === 1 && n.attrsMap['data-testid'] === 'tercero-doc-number')
	assert.ok(entrada, 'el input del número es hermano del botón')
	const enter = entrada.events && entrada.events.keydown
	assert.ok(enter, 'el input escucha keydown')
	assert.equal(enter.value, 'buscar_en_arca')
	assert.ok(enter.modifiers && enter.modifiers.enter && enter.modifiers.prevent, 'con .enter y .prevent')
})

test('CA9 el estilo del formulario no apila el botón ni declara radio o altura', () => {
	// parseComponent entrega vacío el contenido de un <style lang="sass">: se lee del texto de la fuente.
	const fuente = fs.readFileSync(path.join(__dirname, '..', 'src', CARPETA + 'ThirdPartyForm.vue'), 'utf8')
	const estilo = fuente.slice(fuente.indexOf('<style'))
	assert.ok(estilo.length > 20, 'se leyó el bloque de estilo')
	assert.ok(!/flex-direction\s*:\s*column/.test(estilo), 'sin flex-direction: column')
	assert.ok(!/^\s*(border-radius|height)\s*:/m.test(estilo), 'sin border-radius ni height propios')
})

// ---------------------------------------------------------------------------------------------
// CA10 a CA12: buscador de clientes
// ---------------------------------------------------------------------------------------------

test('CA10 ClientSearch: elegir un cliente completo lo guarda como tercero y lo elige', async () => {
	const ctx = buscador({}, { post: () => Promise.resolve({ data: { model: { id: 99 } } }) })
	await ctx.al_elegir({ model: sur })
	assert.equal(ctx.posts.length, 1)
	assert.equal(ctx.posts[0][0], 'client/3/billing-third-parties')
	assert.deepEqual(ctx.posts[0][1], {
		doc_type: 80, doc_number: '30712345671', name: 'SUR MATERIALES SRL', iva_condition_id: 1,
		address: 'Mitre 100', email: 'compras@sur.com',
	})
	assert.deepEqual(ctx.emits, [['elegir', { id: 99 }]])
})

test('CA10 ClientSearch: si ya es tercero lo reusa sin POST', async () => {
	const ctx = buscador({ terceros: [empresa_x] })
	await ctx.al_elegir({ model: Object.assign({}, sur, { cuit: '30712345671' }) })
	assert.equal(ctx.posts.length, 0)
	assert.deepEqual(ctx.emits, [['elegir', empresa_x]])
})

test('CA10 ClientSearch: un cliente incompleto abre el formulario para completarlo, sin POST', async () => {
	const ctx = buscador()
	await ctx.al_elegir({ model: pedro })
	assert.equal(ctx.posts.length, 0)
	assert.deepEqual(ctx.emits, [['completar', {
		datos: { doc_type: 80, doc_number: '', name: 'Pedro', iva_condition_id: 0, address: '', email: '' },
		mensaje: '',
	}]])
})

test('CA10 ClientSearch: si el POST falla con 422 abre el formulario con el mensaje de la API', async () => {
	const ctx = buscador({}, { post: () => Promise.reject({ response: { status: 422, data: { message: 'M' } } }) })
	await ctx.al_elegir({ model: sur })
	assert.equal(ctx.emits.length, 1)
	assert.equal(ctx.emits[0][0], 'completar')
	assert.equal(ctx.emits[0][1].mensaje, 'M')
	assert.equal(ctx.emits[0][1].datos.doc_number, '30712345671')
})

test('CA11 ClientSearch: Enter sin resultados con un DNI consulta ARCA y abre el formulario precargado', async () => {
	const ctx = buscador({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_dni } }) })
	await ctx.al_elegir({ model: null, query: '30.111.222' })
	assert.deepEqual(ctx.gets, ['client/get-afip-information-by-cuit/30111222'])
	assert.equal(ctx.posts.length, 0)
	assert.deepEqual(ctx.emits, [['completar', { datos: datos_de_afip_dni, mensaje: '' }]])
})

test('CA11 ClientSearch: si ARCA devuelve un cliente ya cargado lo usa como si lo hubiera elegido', async () => {
	const ctx = buscador({}, {
		get: () => Promise.resolve({ data: { hubo_un_error: false, client_model: juan_dni, afip_data: afip_dni } }),
		post: () => Promise.resolve({ data: { model: { id: 55 } } }),
	})
	await ctx.al_elegir({ model: null, query: '30111222' })
	assert.equal(ctx.posts.length, 1)
	assert.deepEqual(ctx.posts[0][1], {
		doc_type: 96, doc_number: '30111222', name: 'Juan Pérez', iva_condition_id: 3,
		address: 'Calle Falsa 123', email: null,
	})
	assert.deepEqual(ctx.emits, [['elegir', { id: 55 }]])
})

test('CA11 ClientSearch: si el CUIT de ARCA ya es un tercero lo elige sin POST', async () => {
	const afip = { nombre: 'EMPRESA X SA', apellido: '', cuit: '30712345671', direccion: null, condicion_iva: 'RESPONSABLE INSCRIPTO' }
	const ctx = buscador({ terceros: [empresa_x] }, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip } }) })
	await ctx.al_elegir({ model: null, query: '30712345671' })
	assert.equal(ctx.posts.length, 0)
	assert.deepEqual(ctx.emits, [['elegir', empresa_x]])
})

test('CA11 ClientSearch: texto que no es documento avisa sin consultar; vacío no hace nada', async () => {
	const ctx = buscador()
	await ctx.al_elegir({ model: null, query: 'pedro' })
	assert.equal(ctx.gets.length, 0)
	assert.equal(ctx.toasts.length, 1)

	const vacio = buscador()
	await vacio.al_elegir({ model: null, query: '' })
	assert.equal(vacio.gets.length, 0)
	assert.equal(vacio.toasts.length, 0)
	assert.equal(vacio.emits.length, 0)
})

test('CA11 ClientSearch: un error de ARCA se muestra y no emite nada', async () => {
	const ctx = buscador({}, { get: () => Promise.resolve({ data: { hubo_un_error: true, error: 'E' } }) })
	await ctx.al_elegir({ model: null, query: '30111222' })
	assert.ok(ctx.toasts[0].indexOf('ARCA dice: E') === 0)
	assert.equal(ctx.emits.length, 0)
})

test('CA11 ClientSearch.al_pedir_arca consulta con los dígitos normalizados', async () => {
	const ctx = buscador({}, { get: () => Promise.resolve({ data: { hubo_un_error: false, afip_data: afip_dni } }) })
	await ctx.al_pedir_arca({ normalized_digits: '30111222' })
	assert.deepEqual(ctx.gets, ['client/get-afip-information-by-cuit/30111222'])
})

test('CA12 ClientSearch configura el search-component sin crear clientes y con emit_selected_with_null', () => {
	const ast = ast_de('ClientSearch.vue')
	const buscador_ast = buscar(ast, n => n.tag === 'search-component')
	assert.ok(buscador_ast, 'usa search-component')
	const attrs = buscador_ast.attrsMap
	assert.equal(attrs.model_name, 'client')
	assert.ok(attrs.save_if_not_exist === undefined || attrs[':save_if_not_exist'] === 'false', 'no guarda si no existe')
	assert.ok(attrs.show_btn_create === undefined ? attrs[':show_btn_create'] === 'false' : false, 'sin botón de crear')
	assert.ok('emit_selected_with_null' in attrs || ':emit_selected_with_null' in attrs, 'emite setSelected con null')
	const filtro = new Function('return ' + attrs[':props_to_filter'])()
	assert.deepEqual(filtro, ['num', 'name', 'dni', 'cuit'])
	assert.ok(buscador_ast.events && buscador_ast.events.setSelected, 'escucha setSelected')
})

// ---------------------------------------------------------------------------------------------
// CA13: orquestador
// ---------------------------------------------------------------------------------------------

test('CA13 Index.cargar_terceros con la lista vacía deja la vista en la lista', async () => {
	const ctx = orquestador({ get: () => Promise.resolve({ data: { models: [] } }) })
	ctx.vista = 'formulario'
	await ctx.cargar_terceros()
	await esperar()
	assert.equal(ctx.vista, 'lista')
})

test('CA13 Index.completar abre el formulario precargado y nuevo() lo limpia', () => {
	const ctx = orquestador()
	const datos = { doc_type: 80, doc_number: '', name: 'Pedro', iva_condition_id: 0, address: '', email: '' }
	const version = ctx.version_formulario
	ctx.completar({ datos: datos, mensaje: 'M' })
	assert.equal(ctx.vista, 'formulario')
	assert.equal(ctx.precarga_formulario, datos)
	assert.equal(ctx.mensaje_error, 'M')
	assert.equal(ctx.tercero_en_edicion, null)
	assert.equal(ctx.version_formulario, version + 1)
	ctx.nuevo()
	assert.equal(ctx.precarga_formulario, null)
})

test('CA13 el template de Index registra client-search en la vista lista y pasa :precarga al formulario', () => {
	const ast = ast_de('Index.vue')
	const buscador_ast = buscar(ast, n => n.tag === 'client-search')
	assert.ok(buscador_ast, 'usa client-search')
	assert.equal(buscador_ast.attrsMap['@elegir'], 'elegir')
	assert.equal(buscador_ast.attrsMap['@completar'], 'completar')
	let en_lista = false
	for (let nodo = buscador_ast; nodo; nodo = nodo.parent) {
		if (nodo.if && /lista/.test(nodo.if)) en_lista = true
	}
	assert.ok(en_lista, 'sólo se muestra en la vista lista')
	const form = buscar(ast, n => n.tag === 'third-party-form')
	assert.equal(form.attrsMap[':precarga'], 'precarga_formulario')
})
