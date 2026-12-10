// Aceptación del diseño de Presupuesto y de la evidencia que viaja con cada precio guardado.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const perfil = cargar('models/pdf_column_profile.js').default
const { methods } = cargar('mixins/vender_presupuestos.js', {
	'@/mixins/vender': {},
	'@/mixins/vender/limpiar_vender': {},
}).default

/**
 * Contexto de los armadores de renglones del presupuesto sin montar Vender.
 *
 * @param {object} datos Datos y flags relevantes de la pantalla.
 * @returns {object}
 */
function vendedor(datos = {}) {
	return {
		...methods,
		iva_aplicado: 1,
		iva_en_articulos_sin_iva: 0,
		es_monotributista_del_negocio: () => false,
		$store: { state: { iva: { models: [{ id: 12, percentage: '10,5' }] } } },
		...datos,
	}
}

/**
 * Artículo de Vender con una alícuota conocida y precio ya calculado.
 *
 * @param {number} id
 * @param {object} datos
 * @returns {object}
 */
function articulo(id, datos = {}) {
	return {
		id,
		is_article: true,
		aplicar_iva: 1,
		iva: { percentage: '21' },
		amount: 1,
		price_vender: 121,
		...datos,
	}
}

test('el formulario de diseño ofrece el ajuste sólo para Presupuesto, apagado de entrada', () => {
	const propiedad = perfil.properties.find(campo => campo.key === 'show_budget_iva_breakdown')

	assert.ok(propiedad, 'debe existir la opción del diseño')
	assert.equal(propiedad.text, 'Desglosar IVA para responsables inscriptos')
	assert.equal(propiedad.type, 'checkbox')
	assert.equal(propiedad.show_when_model_name, 'budget')
	assert.equal(propiedad.value, 0)
	assert.notEqual(propiedad.not_show_on_form, true)
})

test('el alta guarda tasas 21%, 10,5%, exento y sin IVA sin cambiar los precios enviados', () => {
	const contexto = vendedor({
		articles: [
			articulo(1),
			articulo(2, { iva: null, iva_id: 12, price_vender: 110.5 }),
			articulo(3, { iva: { percentage: 'Exento' }, price_vender: 50 }),
			articulo(4, { aplicar_iva: 0, price_vender: 80 }),
			articulo(5, { iva: null, iva_id: 999, price_vender: 151 }),
		],
	})

	const filas = contexto.get_articles()
	assert.deepEqual(filas.map(fila => [fila.price, fila.pdf_iva_rate]), [
		[121, 21], [110.5, 10.5], [50, 0], [80, 0], [151, null],
	])
})

test('el segundo check vuelve a incluir la tasa y el check principal apagado deja cero', () => {
	const contexto = vendedor({
		iva_aplicado: '1',
		iva_en_articulos_sin_iva: '1',
		articles: [articulo(1, { aplicar_iva: '0' })],
	})

	assert.equal(contexto.get_articles()[0].pdf_iva_rate, 21)
	contexto.iva_aplicado = '0'
	assert.equal(contexto.get_articles()[0].pdf_iva_rate, 0)
})

test('el precio de un monotributista migrado no contiene IVA aunque el artículo tenga una alícuota', () => {
	const contexto = vendedor({
		owner: { usar_condicion_fiscal_en_costeo: '1', condicion_iva_precios: 'MT' },
		es_monotributista_del_negocio: () => true,
		articles: [articulo(1, { price_vender: 100 })],
	})

	assert.deepEqual(contexto.get_articles().map(fila => [fila.price, fila.pdf_iva_rate]), [[100, 0]])
	contexto.owner.usar_condicion_fiscal_en_costeo = '0'
	contexto.articles[0].price_vender = 121
	assert.equal(contexto.get_articles()[0].pdf_iva_rate, 21)
})

test('los precios fijados a mano en el catálogo tampoco prueban qué IVA contienen', () => {
	const contexto = vendedor({
		price_type: { id: 5 },
		moneda_id: 2,
		articles: [
			articulo(1, { price: 121 }),
			articulo(2, { price_types: [{ id: 5, pivot: { setear_precio_final: '1' } }] }),
			articulo(3, {
				price_type_personalizado_id: 7,
				price_type_monedas: [{ price_type_id: 7, moneda_id: 2, setear_precio_final: 1 }],
			}),
			articulo(4, { price_types: [{ id: 9, pivot: { setear_precio_final: '1' } }] }),
		],
	})

	assert.deepEqual(contexto.get_articles().map(fila => fila.pdf_iva_rate), [null, null, null, 21])
})

test('editar un presupuesto conserva la evidencia sólo por renglón guardado y no presume tasas para precios manuales', () => {
	const contexto = vendedor({
		articles: [
			articulo(1, { iva: { percentage: 27 }, pivot: { price: 121 } }),
			articulo(2, { pivot: { price: 121 }, price_vender_personalizado: 121 }),
			articulo(3, { price_vender_personalizado: 121 }),
			articulo(4),
		],
	})

	const filas = contexto.get_articles(true)
	assert.equal(filas[0].pivot.price, 121)
	assert.equal(filas[0].pdf_iva_rate, undefined)
	assert.equal(filas[1].pdf_iva_rate, null)
	assert.equal(filas[2].pdf_iva_rate, null)
	assert.equal(filas[3].pdf_iva_rate, 21)
})

test('varios precios preserva el importe por fila y deja al servidor reconocer sólo las filas ya guardadas', () => {
	const contexto = vendedor({
		articles: [articulo(1, {
			pivot: { price: 121 },
			varios_precios: [
				{ price_vender: 121, amount: '1', pivot: { price: 121 } },
				{ price_vender: 18, price_vender_con_recargos: 19.3, amount: '2' },
			],
		})],
	})

	const filas = contexto.get_articles(true)
	assert.deepEqual(filas.map(fila => [fila.pivot.price, fila.pivot.amount, fila.pdf_iva_rate]), [
		[121, 1, undefined], [19.3, 2, null],
	])
})

test('servicios, promociones y combos envían evidencia sólo si su renglón la trae', () => {
	const contexto = vendedor({
		services: [{ id: 1, iva: { percentage: 21 }, price_vender: 121, amount: 1 }],
		promocion_vinotecas: [{ id: 2, price_vender: 110.5, amount: 1 }],
		combos: [{ id: 3, price_vender: 50, amount: 1 }],
	})

	assert.equal(contexto.get_services()[0].pdf_iva_rate, 21)
	assert.equal(contexto.get_promocion_vinotecas()[0].pdf_iva_rate, null)
	assert.equal(contexto.get_combos()[0].pdf_iva_rate, null)
})
