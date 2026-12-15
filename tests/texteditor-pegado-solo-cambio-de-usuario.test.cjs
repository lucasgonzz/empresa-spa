// Ticket #235 (misión soporte-t235-m73): el pegado en TextEditor con `solo_cambio_de_usuario`.
//
// Quill 1.3.7 pega así: `clipboard.onPaste` enfoca su contenedor auxiliar (.ql-clipboard) y, dentro de un
// setTimeout, aplica el delta con source 'user' ANTES de devolverle el foco al editor. En ese instante
// quill.hasFocus() es false y document.activeElement es el contenedor del portapapeles. El editor tiene que
// aceptar ese cambio (la persona está pegando), pero seguir ignorando la carga por `value` y la normalización.
//
// Se usa un quill falso (hasFocus, root.innerHTML, clipboard.container) y un `document` global falso con
// `activeElement`, que cada test restaura al terminar.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const text_editor = cargar('common-vue/components/model/form/TextEditor.vue', { 'vue2-editor': { VueEditor: {} } }).default

/**
 * Corre `fn` con un `document` global falso cuyo activeElement es `activo`, y lo restaura al terminar.
 *
 * @param {object|null} activo Elemento que figura como foco del documento.
 * @param {Function} fn Prueba a ejecutar.
 */
function con_documento(activo, fn) {
	const tenia_document = Object.prototype.hasOwnProperty.call(global, 'document')
	const document_original = global.document
	global.document = { activeElement: activo }
	try {
		fn()
	} finally {
		if (tenia_document) {
			global.document = document_original
		} else {
			delete global.document
		}
	}
}

/**
 * Instancia mínima de TextEditor con un quill falso.
 *
 * @param {object} opciones solo_cambio_de_usuario, html, con_foco y contenedor_portapapeles.
 * @returns {{ctx: object, emitidos: Array}}
 */
function editor_falso({ solo_cambio_de_usuario, html, con_foco, contenedor_portapapeles, largo }) {
	const emitidos = []
	const ctx = {
		solo_cambio_de_usuario,
		$emit: (nombre, valor) => emitidos.push([nombre, valor]),
		$refs: {
			editor: {
				quill: {
					hasFocus: () => con_foco,
					root: { innerHTML: html },
					clipboard: { container: contenedor_portapapeles },
				},
			},
		},
	}
	// Sólo si el test indica `largo` el quill falso expone getLength (como el real); si no, queda sin él.
	if (largo !== undefined) {
		ctx.$refs.editor.quill.getLength = () => largo
	}
	// Los métodos auxiliares del componente quedan disponibles en `this`, como en Vue.
	for (const nombre of Object.keys(text_editor.methods)) {
		ctx[nombre] = text_editor.methods[nombre].bind(ctx)
	}
	return { ctx, emitidos }
}

test('CA1: pegar (foco en el contenedor del portapapeles, source user) emite el HTML completo del editor', () => {
	const portapapeles = { clase: 'ql-clipboard' }
	const { ctx, emitidos } = editor_falso({ solo_cambio_de_usuario: true, html: '<p>Hola <strong>pegado</strong></p>', con_foco: false, contenedor_portapapeles: portapapeles })
	con_documento(portapapeles, () => {
		ctx.on_text_change({}, {}, 'user')
	})
	assert.deepEqual(emitidos, [['input', '<p>Hola <strong>pegado</strong></p>']])
})

test('CA2: carga/normalización (source user, foco fuera del editor y del portapapeles) no emite', () => {
	const portapapeles = { clase: 'ql-clipboard' }
	const otro_elemento = { clase: 'otro-input' }
	const { ctx, emitidos } = editor_falso({ solo_cambio_de_usuario: true, html: '<p class="x">legado</p>', con_foco: false, contenedor_portapapeles: portapapeles })
	con_documento(otro_elemento, () => {
		ctx.on_text_change({}, {}, 'user')
	})
	con_documento(null, () => {
		ctx.on_text_change({}, {}, 'user')
	})
	assert.deepEqual(emitidos, [])
})

test('CA2: source api nunca emite, ni con el foco en el portapapeles ni en el editor', () => {
	const portapapeles = { clase: 'ql-clipboard' }
	const en_portapapeles = editor_falso({ solo_cambio_de_usuario: true, html: '<p>x</p>', con_foco: false, contenedor_portapapeles: portapapeles })
	con_documento(portapapeles, () => {
		en_portapapeles.ctx.on_text_change({}, {}, 'api')
	})
	const en_editor = editor_falso({ solo_cambio_de_usuario: true, html: '<p>x</p>', con_foco: true, contenedor_portapapeles: portapapeles })
	con_documento(portapapeles, () => {
		en_editor.ctx.on_text_change({}, {}, 'api')
	})
	assert.deepEqual(en_portapapeles.emitidos, [])
	assert.deepEqual(en_editor.emitidos, [])
})

test('CA2: sin document ni quill.clipboard no rompe y no emite (defensivo)', () => {
	const sin_clipboard = editor_falso({ solo_cambio_de_usuario: true, html: '<p>x</p>', con_foco: false, contenedor_portapapeles: undefined })
	delete sin_clipboard.ctx.$refs.editor.quill.clipboard
	sin_clipboard.ctx.on_text_change({}, {}, 'user')
	assert.deepEqual(sin_clipboard.emitidos, [])
})

test('CA3: teclado o barra (foco en el editor) sigue emitiendo; vaciar a propósito emite ""', () => {
	const portapapeles = { clase: 'ql-clipboard' }
	const tipeo = editor_falso({ solo_cambio_de_usuario: true, html: '<p><em>nuevo</em></p>', con_foco: true, contenedor_portapapeles: portapapeles })
	con_documento({ clase: 'ql-editor' }, () => {
		tipeo.ctx.on_text_change({}, {}, 'user')
	})
	const vaciado = editor_falso({ solo_cambio_de_usuario: true, html: '<p><br></p>', con_foco: true, contenedor_portapapeles: portapapeles })
	con_documento({ clase: 'ql-editor' }, () => {
		vaciado.ctx.on_text_change({}, {}, 'user')
	})
	assert.deepEqual(tipeo.emitidos, [['input', '<p><em>nuevo</em></p>']])
	assert.deepEqual(vaciado.emitidos, [['input', '']])
})

test('CA4: modo normal sin cambios: local_value emite y on_text_change no emite (ni pegando)', () => {
	const portapapeles = { clase: 'ql-clipboard' }
	const { ctx, emitidos } = editor_falso({ solo_cambio_de_usuario: false, html: '<p>a</p>', con_foco: false, contenedor_portapapeles: portapapeles })
	con_documento(portapapeles, () => {
		text_editor.watch.local_value.call(ctx, '<p>a</p>')
		ctx.on_text_change({}, {}, 'user')
	})
	assert.deepEqual(emitidos, [['input', '<p>a</p>']])
})

test('Vaciado: con getLength()<=1 el editor está vacío y emite "" aunque el párrafo conserve clases', () => {
	const { ctx, emitidos } = editor_falso({ solo_cambio_de_usuario: true, html: '<p class="ql-align-center"><br></p>', con_foco: true, contenedor_portapapeles: {}, largo: 1 })
	ctx.on_text_change({}, {}, 'user')
	assert.deepEqual(emitidos, [['input', '']])
})

test('Vaciado: una imagen sola (getLength()=2) no se considera vacío y emite el HTML', () => {
	const { ctx, emitidos } = editor_falso({ solo_cambio_de_usuario: true, html: '<p><img src="x"></p>', con_foco: true, contenedor_portapapeles: {}, largo: 2 })
	ctx.on_text_change({}, {}, 'user')
	assert.deepEqual(emitidos, [['input', '<p><img src="x"></p>']])
})
