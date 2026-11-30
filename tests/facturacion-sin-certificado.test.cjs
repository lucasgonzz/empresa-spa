// CA4 (misión gradom-factura-chat): cuando la API avisa que no se envió nada a ARCA por falta de
// certificado, el SPA muestra ese texto y no el genérico de "pendiente de verificación".
const test = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')
const fiscal = cargar('utils/facturacion.js')

// Texto que manda la API cuando falta el certificado de homologación.
const TEXTO_SIN_CERTIFICADO = 'No se envió nada a ARCA: este sistema no tiene cargado el certificado de ARCA para homologación. Avisá a soporte; podés volver a facturar la venta cuando esté cargado.'

test('pendiente_verificacion con motivo sin_certificado devuelve el message del servidor', () => {
	const aviso = fiscal.aviso_resultado_fiscal({estado: 'pendiente_verificacion', motivo: 'sin_certificado', message: TEXTO_SIN_CERTIFICADO})
	assert.equal(aviso, TEXTO_SIN_CERTIFICADO)
	assert.equal(fiscal.aviso_resultado_fiscal({estado: 'pendiente_verificacion', motivo: 'sin_certificado', message: 'X'}), 'X')
})

test('sin motivo, o con message que no es texto, sigue el texto actual de pendiente', () => {
	assert.match(fiscal.aviso_resultado_fiscal({estado: 'pendiente_verificacion', message: 'No se pudo confirmar la emisión ante ARCA'}), /pendiente de verificación/)
	assert.match(fiscal.aviso_resultado_fiscal({estado: 'pendiente_verificacion'}), /pendiente de verificación/)
	assert.match(fiscal.aviso_resultado_fiscal({estado: 'pendiente_verificacion', motivo: 'sin_certificado'}), /pendiente de verificación/)
	assert.match(fiscal.aviso_resultado_fiscal({estado: 'pendiente_verificacion', motivo: 'sin_certificado', message: 123}), /pendiente de verificación/)
})

test('emitida y rechazada no cambian', () => {
	assert.equal(fiscal.aviso_resultado_fiscal({estado: 'emitida'}), null)
	assert.match(fiscal.aviso_resultado_fiscal({estado: 'rechazada'}), /rechazado/)
	assert.match(fiscal.aviso_resultado_fiscal({estado: 'rechazada', motivo: 'sin_certificado', message: 'X'}), /rechazado/)
})
