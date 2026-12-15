// Misión meta-campanas-agente (14/12/2026), etapa E2, E2-CA9: el grupo «Píxel de Meta» del formulario declarativo de la
// configuración de la tienda. Contrato declarativo y recorrido real del guardado genérico, sin API ni servicios.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const configuracion = cargar('models/online_configuration.js').default
const modal = cargar('common-vue/components/model/Index.vue', {
	'@/common-vue/components/Confirm': {},
	'@/common-vue/components/BtnLoader': {},
	'@/common-vue/components/BtnDelete': {},
	'@/common-vue/components/BtnPdf': {},
	'@/common-vue/components/model/ModelForm': {},
	'@/utils/laravel_validation_toast': {},
}).default

/** Los cuatro campos del grupo, en el orden en que se muestran. */
const CLAVES_DEL_GRUPO = ['meta_pixel_id', 'meta_eventos_activos', 'meta_capi_token', 'meta_capi_test_event_code']

function campo(modelo, clave) {
	const encontrados = modelo.properties.filter(prop => prop.key === clave)
	assert.equal(encontrados.length, 1, clave + ' debe existir una sola vez')
	return encontrados[0]
}

function enviar(valores) {
	return modal.methods.getModelToSend.call({
		model_name: 'online_configuration',
		model: valores,
		properties: configuracion.properties,
		$store: { state: { online_configuration: {} } },
		props_to_send_on_save: [],
	})
}

/** Las propiedades que pertenecen al grupo «Píxel de Meta» (desde su título hasta el próximo título de grupo). */
function propiedades_del_grupo() {
	const lista = configuracion.properties
	const inicio = lista.findIndex(prop => prop.group_title === 'Píxel de Meta')
	assert.ok(inicio >= 0, 'el grupo «Píxel de Meta» debe existir')
	assert.equal(lista.filter(prop => prop.group_title === 'Píxel de Meta').length, 1, 'el grupo no se repite')
	const propias = []
	for (let i = inicio + 1; i < lista.length && !lista[i].group_title; i++) {
		propias.push(lista[i])
	}
	return propias
}

test('el grupo «Píxel de Meta» tiene los cuatro campos, en orden y con su tipo', () => {
	const propias = propiedades_del_grupo()
	assert.deepEqual(propias.map(prop => prop.key), CLAVES_DEL_GRUPO)
	assert.equal(campo(configuracion, 'meta_pixel_id').type, 'text')
	assert.equal(campo(configuracion, 'meta_eventos_activos').type, 'checkbox')
	// Enmienda 17: el código de prueba también es de sólo escritura (vive en la tabla de credenciales): mismo patrón que el token,
	// y ModelForm.passwordPlaceholder avisa «ya hay uno» con `has_meta_capi_test_event_code`.
	const codigo = campo(configuracion, 'meta_capi_test_event_code')
	assert.equal(codigo.type, 'password')
	assert.ok(!codigo.value, 'el código de prueba no se precarga')
	assert.match(codigo.description, /no se muestra/i)
})

test('el token es un campo de contraseña, sin valor precargado y sin condiciones que lo escondan', () => {
	const token = campo(configuracion, 'meta_capi_token')
	assert.equal(token.type, 'password')
	assert.ok(!token.value, 'el token no se precarga')
	assert.ok(!token.required && !token.not_show_on_form && !token.v_if_function)
	assert.match(token.description, /no se muestra/i)
	assert.match(token.description, /vac[ií]o/i)
})

test('la ayuda dice dónde sale el token y que no es obligatorio el código de prueba', () => {
	const textos = propiedades_del_grupo().map(prop => (prop.description || '') + ' ' + (prop.descripcion_visible || '')).join(' ')
	assert.match(textos, /Administrador de eventos/)
	assert.match(textos, /API de conversiones/)
	assert.match(textos, /Generar token/i)
	assert.match(campo(configuracion, 'meta_pixel_id').descripcion_visible || campo(configuracion, 'meta_pixel_id').description, /d[ií]gitos|n[uú]meros/i)
	assert.match(campo(configuracion, 'meta_capi_test_event_code').description, /prueba/i)
})

test('los campos del grupo heredan el estilo global: sin tamaños ni bordes propios', () => {
	for (const prop of propiedades_del_grupo()) {
		for (const prohibida of ['border_radius', 'height', 'font_size', 'border', 'style', 'class']) {
			assert.ok(!(prohibida in prop), prop.key + ' no declara ' + prohibida)
		}
	}
})

test('guardar con el token vacío no manda un token ni pisa los demás valores', () => {
	const valores = { id: 7, meta_pixel_id: '123456789012345', meta_eventos_activos: true, meta_capi_token: '', meta_capi_test_event_code: '' }
	const copia = { ...valores }
	const resultado = enviar(valores)
	assert.equal(resultado.meta_capi_token || '', '')
	assert.equal(resultado.meta_pixel_id, '123456789012345')
	assert.equal(resultado.meta_eventos_activos, true)
	assert.deepEqual(valores, copia, 'el formulario no se muta')
})

test('guardar con un token nuevo lo manda tal cual', () => {
	const resultado = enviar({ id: 7, meta_pixel_id: '123456789012345', meta_eventos_activos: false, meta_capi_token: 'EAAB-nuevo' })
	assert.equal(resultado.meta_capi_token, 'EAAB-nuevo')
	assert.equal(resultado.meta_eventos_activos, false)
})
