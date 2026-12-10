// Misión ventas-eliminadas-y-devoluciones, tests de aceptación del SPA (PLAN §2.7, §6 y §7).
//
// Cubre CA1, CA2, CA3, CA5, CA6 y CA8 del lado de empresa-spa:
//   - CA1: motivo obligatorio al eliminar (funciones puras, modal, store de ventas).
//   - CA2: motivos nuevos desde el modal y registro del ABM de motivos.
//   - CA3: tarjeta/lista de ventas eliminadas en Reportes y venta eliminada en modo lectura.
//   - CA5: badge de devoluciones en el listado de ventas.
//   - CA6: grupo Devoluciones del modal de la venta e impresión de cada nota de crédito.
//   - CA8: historial de eliminaciones (motivo, quién, restauración).
//
// Es un test de funciones puras y de lectura de fuente: no necesita webpack ni navegador (mismo estilo
// que tests/eliminar-pedido-tienda.test.cjs). Los tests quedan EN ROJO hasta que se implemente lo que
// el plan pide: archivos que no existen y contenido ausente.
//
// Ejecutar con: node --test tests/ventas-eliminadas-y-devoluciones.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/** Raíz de src/ del SPA. */
const RAIZ_SRC = path.join(__dirname, '..', 'src')

/** Ruta (relativa a src/) de las funciones puras de la misión. */
const RUTA_UTIL = 'utils/ventas_eliminadas_y_devoluciones.js'

/**
 * Lee un archivo de src/ como texto.
 *
 * @param {string} ruta Ruta relativa a src/ ('components/ventas/modals/eliminar-venta/Index.vue').
 * @returns {string} El contenido. Si el archivo no existe lanza ENOENT (el rojo esperado).
 */
function fuente(ruta) {
	return fs.readFileSync(path.join(RAIZ_SRC, ruta), 'utf8')
}

/**
 * Indica si un archivo de src/ existe.
 *
 * @param {string} ruta Ruta relativa a src/.
 * @returns {boolean}
 */
function existe(ruta) {
	return fs.existsSync(path.join(RAIZ_SRC, ruta))
}

/**
 * Afirma que un texto contiene un fragmento, con un mensaje que dice qué archivo y qué falta.
 *
 * @param {string} texto Contenido del archivo.
 * @param {string} fragmento Lo que debe aparecer literal.
 * @param {string} donde Descripción del archivo, para el mensaje.
 */
function debe_incluir(texto, fragmento, donde) {
	assert.ok(texto.includes(fragmento), donde + ': falta ' + fragmento)
}

/**
 * Afirma que un texto no usa async/await (regla de empresa-spa: .then/.catch).
 *
 * @param {string} texto Contenido del archivo.
 * @param {string} donde Descripción del archivo, para el mensaje.
 */
function sin_async_await(texto, donde) {
	assert.ok(!/\basync\b|\bawait\b/.test(texto), donde + ': no debe usar async/await')
}

// ---------------------------------------------------------------------------------------------
// CA1 — funciones puras del motivo de eliminación
// ---------------------------------------------------------------------------------------------

test('motivo_valido / cuerpo_de_eliminacion', () => {
	// Falla mientras src/utils/ventas_eliminadas_y_devoluciones.js no exista (rojo esperado).
	const util = cargar(RUTA_UTIL)
	assert.equal(util.OPCION_OTRO_MOTIVO, 'otro')

	// motivo_valido: sin selección no hay motivo; un id de la lista alcanza; "otro" pide texto no vacío.
	assert.equal(util.motivo_valido(null, ''), false)
	assert.equal(util.motivo_valido(undefined, 'algo'), false, 'sin selección el texto suelto no cuenta')
	assert.equal(util.motivo_valido('', ''), false)
	assert.equal(util.motivo_valido(4, ''), true)
	assert.equal(util.motivo_valido(4, null), true)
	assert.equal(util.motivo_valido('otro', ''), false)
	assert.equal(util.motivo_valido('otro', '   '), false, 'texto sólo de espacios no cuenta')
	assert.equal(util.motivo_valido('otro', null), false)
	assert.equal(util.motivo_valido('otro', 'Precio equivocado'), true)
	assert.equal(util.motivo_valido('otro', '  Precio equivocado  '), true)

	// cuerpo_de_eliminacion con un motivo de la lista: manda el id y NO el texto.
	assert.deepEqual(util.cuerpo_de_eliminacion(4, 'ignorado'), {
		exigir_motivo: 1,
		sale_deletion_reason_id: 4,
		deletion_reason_text: null,
	})
	// Con "Otro motivo": manda el texto sin espacios en los bordes y el id en null.
	assert.deepEqual(util.cuerpo_de_eliminacion('otro', '  Precio equivocado '), {
		exigir_motivo: 1,
		sale_deletion_reason_id: null,
		deletion_reason_text: 'Precio equivocado',
	})
})

test('motivo_para_mostrar', () => {
	const util = cargar(RUTA_UTIL)
	assert.equal(util.motivo_para_mostrar('Se cargó mal'), 'Se cargó mal')
	assert.equal(util.motivo_para_mostrar(null), 'Sin motivo cargado')
	assert.equal(util.motivo_para_mostrar(undefined), 'Sin motivo cargado')
	assert.equal(util.motivo_para_mostrar(''), 'Sin motivo cargado')
	assert.equal(util.motivo_para_mostrar('   '), 'Sin motivo cargado')
})

test('el modal deshabilita Eliminar sin motivo y despacha sale/delete con el cuerpo', () => {
	const modal = fuente('components/ventas/modals/eliminar-venta/Index.vue')
	const donde = 'eliminar-venta/Index.vue'
	// Modal propio, con título y estado de la venta a eliminar.
	debe_incluir(modal, 'eliminar-venta-con-motivo', donde)
	debe_incluir(modal, 'Eliminar venta', donde)
	debe_incluir(modal, '$store.state.sale.delete', donde)
	// Se alimenta de los motivos del negocio al mostrarse.
	debe_incluir(modal, 'sale_deletion_reason/getModels', donde)
	// Checkbox de compensar caja con su testid, tildado por defecto.
	debe_incluir(modal, 'confirm-compensar-caja', donde)
	debe_incluir(modal, 'current_acount_payment_methods', donde)
	// Botón de confirmar: testid, variante danger y deshabilitado hasta que haya motivo válido.
	debe_incluir(modal, 'btn-confirmar-delete-sale', donde)
	debe_incluir(modal, 'danger', donde)
	assert.ok(
		/btn-confirmar-delete-sale[\s\S]{0,500}disabled|disabled[\s\S]{0,500}btn-confirmar-delete-sale/.test(modal),
		donde + ': el botón btn-confirmar-delete-sale debe tener :disabled'
	)
	debe_incluir(modal, 'motivo_valido', donde)
	// Importa las funciones puras y arma el cuerpo con cuerpo_de_eliminacion.
	debe_incluir(modal, '@/utils/ventas_eliminadas_y_devoluciones', donde)
	debe_incluir(modal, 'cuerpo_de_eliminacion', donde)
	// Confirmar: compensar caja, motivo y despacho del delete del store de ventas.
	debe_incluir(modal, 'sale/setCompensarCajaDelete', donde)
	debe_incluir(modal, 'sale/setMotivoDelete', donde)
	debe_incluir(modal, 'sale/delete', donde)
	// Indicador global de carga (CLAUDE.md) y sin async/await.
	debe_incluir(modal, 'auth/setLoading', donde)
	debe_incluir(modal, 'auth/setMessage', donde)
	sin_async_await(modal, donde)
	// Cuando termina bien avisa y cierra este modal y el de la venta.
	debe_incluir(modal, 'Venta eliminada', donde)
	debe_incluir(modal, '.then(', donde)
	debe_incluir(modal, '.catch(', donde)

	// El selector de motivos: radios con testid por motivo, "Otro motivo" y textarea de 255.
	const selector = fuente('components/ventas/modals/eliminar-venta/SelectorDeMotivo.vue')
	const donde_selector = 'eliminar-venta/SelectorDeMotivo.vue'
	debe_incluir(selector, 'motivo-eliminacion-', donde_selector)
	debe_incluir(selector, 'motivo-eliminacion-otro', donde_selector)
	debe_incluir(selector, 'motivo-eliminacion-texto', donde_selector)
	debe_incluir(selector, 'Otro motivo', donde_selector)
	assert.ok(/maxlength\s*=\s*"?'?255/.test(selector) || selector.includes('255'), donde_selector + ': textarea con maxlength 255')
	// El modal monta sus dos subcomponentes.
	debe_incluir(modal, 'selector-de-motivo', donde)
	debe_incluir(modal, 'nuevo-motivo', donde)
})

test('store sale: delete manda data con el motivo y lo limpia', () => {
	const fuente_store = fuente('store/sale/index.js')
	// El store declara el estado y la mutation del motivo.
	debe_incluir(fuente_store, 'motivo_delete', 'store/sale/index.js')
	debe_incluir(fuente_store, 'setMotivoDelete', 'store/sale/index.js')

	// Se carga el store con falsos de sus dependencias: la fábrica común, axios y los submódulos.
	const pedidos = []
	let responder_con_error = false
	const axios_falso = {
		delete: (url, config) => {
			pedidos.push({ url: url, config: config })
			return responder_con_error ? Promise.reject(new Error('422')) : Promise.resolve({ data: {} })
		},
	}
	/**
	 * Fábrica falsa de store: devuelve lo que se le pasa y agrega una mutation `delete` base de mentira.
	 *
	 * @param {object} opciones Opciones del store de ventas.
	 * @returns {object} El store (state, mutations, actions).
	 */
	const fabrica_falsa = (opciones) => ({
		state: opciones.state || {},
		mutations: Object.assign({ delete() {} }, opciones.mutations || {}),
		actions: opciones.actions || {},
	})
	const modulo = cargar('store/sale/index.js', {
		'axios': { __esModule: true, default: axios_falso },
		'@/store/__base_store': { __esModule: true, default: fabrica_falsa },
		'@/common-vue/mixins/generals': { __esModule: true, default: { methods: { routeString: (nombre) => nombre } } },
		'@/store/sale/ventas_sin_cobrar': { __esModule: true, default: {} },
		'@/store/sale/recordatorio_cobro': { __esModule: true, default: {} },
		'@/store/sale/consolidar_facturacion': { __esModule: true, default: {} },
	})
	const store = modulo.default
	const estado_inicial = typeof store.state === 'function' ? store.state() : store.state
	assert.equal(estado_inicial.motivo_delete, null, 'motivo_delete arranca en null')
	assert.equal(typeof store.mutations.setMotivoDelete, 'function', 'falta la mutation setMotivoDelete')

	/** Contexto de Vuex de mentira: commit aplica la mutation del mismo store. */
	const armar_contexto = (estado) => {
		const ctx = {
			state: estado,
			commit: (nombre, valor) => {
				if (store.mutations[nombre]) {
					store.mutations[nombre](ctx.state, valor)
				}
			},
		}
		return ctx
	}

	const cuerpo = { exigir_motivo: 1, sale_deletion_reason_id: 4, deletion_reason_text: null }

	// 1) Con motivo: DELETE con params.compensar_caja y data = el cuerpo; después lo vuelve a null.
	const estado_ok = Object.assign({}, estado_inicial, { model_name: 'sale', delete: { id: 55 }, compensar_caja_delete: true })
	const ctx_ok = armar_contexto(estado_ok)
	store.mutations.setMotivoDelete(estado_ok, cuerpo)
	assert.deepEqual(estado_ok.motivo_delete, cuerpo)
	return store.actions.delete(ctx_ok).then(() => {
		assert.equal(pedidos.length, 1)
		assert.equal(pedidos[0].url, '/api/sale/55')
		assert.equal(pedidos[0].config.params.compensar_caja, 1)
		assert.deepEqual(pedidos[0].config.data, cuerpo, 'el cuerpo enviado es exactamente el del motivo')
		assert.equal(estado_ok.motivo_delete, null, 'después de eliminar el motivo se limpia')

		// 2) Sin motivo (asistente, masivo): no manda data.
		const estado_sin = Object.assign({}, estado_inicial, { model_name: 'sale', delete: { id: 56 }, compensar_caja_delete: false, motivo_delete: null })
		return store.actions.delete(armar_contexto(estado_sin)).then(() => {
			assert.equal(pedidos[1].url, '/api/sale/56')
			assert.equal(pedidos[1].config.params.compensar_caja, 0)
			assert.ok(pedidos[1].config.data === undefined || pedidos[1].config.data === null, 'sin motivo no se manda data')

			// 3) Si la API rechaza (422), también se limpia el motivo para no arrastrarlo a otra venta.
			responder_con_error = true
			const estado_error = Object.assign({}, estado_inicial, { model_name: 'sale', delete: { id: 57 }, compensar_caja_delete: false })
			store.mutations.setMotivoDelete(estado_error, cuerpo)
			return store.actions.delete(armar_contexto(estado_error)).then(
				() => assert.fail('debía rechazar'),
				() => assert.equal(estado_error.motivo_delete, null, 'en el catch el motivo también se limpia')
			)
		})
	})
})

// ---------------------------------------------------------------------------------------------
// CA2 — motivos nuevos y ABM
// ---------------------------------------------------------------------------------------------

test('NuevoMotivo hace POST sale-deletion-reason y selecciona el creado', () => {
	const nuevo = fuente('components/ventas/modals/eliminar-venta/NuevoMotivo.vue')
	const donde = 'eliminar-venta/NuevoMotivo.vue'
	debe_incluir(nuevo, '+ Nuevo motivo', donde)
	debe_incluir(nuevo, 'motivo-eliminacion-nuevo', donde)
	debe_incluir(nuevo, 'Guardar', donde)
	// POST a la API de motivos con el nombre escrito.
	assert.ok(/post\(\s*['"`]\/?(api\/)?sale-deletion-reason/.test(nuevo), donde + ": debe hacer POST a 'sale-deletion-reason'")
	// El motivo creado se agrega al store y se avisa para dejarlo seleccionado.
	debe_incluir(nuevo, 'sale_deletion_reason/', donde)
	debe_incluir(nuevo, '$emit(', donde)
	debe_incluir(nuevo, 'res.data.model', donde)
	// Indicador de carga y sin async/await.
	debe_incluir(nuevo, 'auth/setLoading', donde)
	sin_async_await(nuevo, donde)
	// El orquestador deja seleccionado el motivo que emite NuevoMotivo.
	const modal = fuente('components/ventas/modals/eliminar-venta/Index.vue')
	debe_incluir(modal, '<nuevo-motivo', 'eliminar-venta/Index.vue')
})

test('abm.js incluye sale_deletion_reason en ventas', () => {
	// Modelo y store del ABM de motivos.
	const modelo = fuente('models/sale_deletion_reason.js')
	debe_incluir(modelo, "key: 'name'", 'models/sale_deletion_reason.js')
	debe_incluir(modelo, 'required: true', 'models/sale_deletion_reason.js')
	debe_incluir(modelo, 'abm_descripcion', 'models/sale_deletion_reason.js')
	debe_incluir(modelo, 'Motivo de eliminación', 'models/sale_deletion_reason.js')
	debe_incluir(modelo, 'Motivos de eliminación de ventas', 'models/sale_deletion_reason.js')
	assert.ok(existe('store/sale_deletion_reason.js'), 'falta src/store/sale_deletion_reason.js')
	debe_incluir(fuente('store/sale_deletion_reason.js'), '__base_store', 'store/sale_deletion_reason.js')
	// Registrado en el store raíz.
	debe_incluir(fuente('store/index.js'), 'sale_deletion_reason', 'store/index.js')

	// En el grupo `view: 'ventas'` del ABM, y no primero (el primero abre por defecto).
	const abm = fuente('mixins/abm.js')
	const inicio = abm.indexOf("view: 'ventas',")
	assert.ok(inicio !== -1, "abm.js: no se encontró el grupo view: 'ventas'")
	const coincidencia = /models:\s*\[([\s\S]*?)\]/.exec(abm.slice(inicio))
	assert.ok(coincidencia, 'abm.js: el grupo ventas no tiene lista models')
	const modelos = coincidencia[1].split(',').map((item) => item.trim().replace(/['"]/g, '')).filter((item) => item.length && !item.startsWith('//'))
	const posicion = modelos.indexOf('sale_deletion_reason')
	assert.ok(posicion !== -1, "abm.js: el grupo ventas debe incluir 'sale_deletion_reason'")
	assert.ok(posicion > 0, 'abm.js: sale_deletion_reason no puede ser el primero del grupo')
})

// ---------------------------------------------------------------------------------------------
// CA3 — reporte de ventas eliminadas y venta eliminada en modo lectura
// ---------------------------------------------------------------------------------------------

test('Reportes monta ventas-eliminadas sólo en estado-de-resultados con sale.index', () => {
	const reportes = fuente('views/Reportes.vue')
	const posicion_nueva = reportes.indexOf('<ventas-eliminadas')
	assert.ok(posicion_nueva !== -1, 'Reportes.vue: falta <ventas-eliminadas>')
	assert.ok(posicion_nueva < reportes.indexOf('<estado-resultados>'), 'Reportes.vue: <ventas-eliminadas> va antes de <estado-resultados>')
	debe_incluir(reportes, 'components/reportes/components/ventas-eliminadas/Index', 'Reportes.vue')

	const indice = fuente('components/reportes/components/ventas-eliminadas/Index.vue')
	const donde = 'ventas-eliminadas/Index.vue'
	// Visible sólo en Estado de Resultados y con el permiso de ventas.
	debe_incluir(indice, "'estado-de-resultados'", donde)
	debe_incluir(indice, "can('sale.index')", donde)
	// Pide el reporte con el rango del selector de fechas y vuelve a pedir cuando cambia.
	debe_incluir(indice, 'reportes/ventas-eliminadas', donde)
	debe_incluir(indice, 'fecha_moneda_params', donde)
	debe_incluir(indice, 'rango_temporal', donde)
	debe_incluir(indice, 'mes_inicio', donde)
	debe_incluir(indice, 'mes_fin', donde)
	debe_incluir(indice, 'auth/setLoading', donde)
	sin_async_await(indice, donde)

	// Tarjeta compacta con su testid.
	const tarjeta = fuente('components/reportes/components/ventas-eliminadas/Tarjeta.vue')
	debe_incluir(tarjeta, 'tarjeta-ventas-eliminadas', 'ventas-eliminadas/Tarjeta.vue')
	debe_incluir(tarjeta, 'Ventas eliminadas', 'ventas-eliminadas/Tarjeta.vue')
})

test('la fila abre la venta con setModel', () => {
	const lista = fuente('components/reportes/components/ventas-eliminadas/ModalLista.vue')
	const indice = fuente('components/reportes/components/ventas-eliminadas/Index.vue')
	const donde = 'ventas-eliminadas/ModalLista.vue'
	// Tabla de la lista: columnas y testid por fila.
	debe_incluir(lista, 'fila-venta-eliminada-', donde)
	debe_incluir(lista, 'Fecha de eliminación', donde)
	debe_incluir(lista, 'Eliminada por', donde)
	debe_incluir(lista, 'motivo_para_mostrar', donde)
	// Clic en la fila: pide el detalle y abre la venta con setModel(..., 'sale') (el sale-modal ya montado).
	const conjunto = lista + '\n' + indice
	assert.ok(/reportes\/ventas-eliminadas\/['"`]?\s*\+|reportes\/ventas-eliminadas\/\$\{/.test(conjunto), 'falta el GET reportes/ventas-eliminadas/{id}')
	assert.ok(/setModel\([^)]*['"]sale['"]\)/.test(conjunto), "falta setModel(res.data.model, 'sale')")
	debe_incluir(conjunto, 'res.data.model', 'ventas-eliminadas')
})

test('SaleModal no ofrece Eliminar con deleted_at', () => {
	const sale_modal = fuente('components/common/SaleModal.vue')
	const donde = 'SaleModal.vue'
	// El botón Eliminar se oculta con deleted_at (y con factura autorizada, como hoy).
	debe_incluir(sale_modal, 'mostrar_btn_eliminar', donde)
	debe_incluir(sale_modal, 'deleted_at', donde)
	debe_incluir(sale_modal, 'afip_tickets', donde)
	// La prop show_btn_delete se declara (antes llegaba por herencia de atributos).
	assert.ok(/props:\s*\{[\s\S]*show_btn_delete/.test(sale_modal), donde + ': falta declarar la prop show_btn_delete')
	// El borrado ya no es el confirm genérico: abre el modal con motivo.
	debe_incluir(sale_modal, 'solo_emitir_delete', donde)
	debe_incluir(sale_modal, 'press_delete_btn', donde)
	debe_incluir(sale_modal, 'eliminar-venta-con-motivo', donde)
	assert.ok(!sale_modal.includes('sale_delete_text'), donde + ': sale_delete_text queda sin uso')
	assert.ok(!sale_modal.includes('confirm_compensar_caja'), donde + ': confirm_compensar_caja queda sin uso')
	// El confirm viejo muerto se borra y los pasos de Depósito / Por entregar / Por estado no lo usan.
	assert.ok(!existe('components/ventas/modals/ConfirmDeleteSales.vue'), 'ConfirmDeleteSales.vue debe borrarse')
	debe_incluir(fuente('components/deposito/components/SaleButtons.vue'), 'eliminar-venta-con-motivo', 'deposito/SaleButtons.vue')
	assert.ok(!fuente('components/por-entregar/components/ventas/Index.vue').includes('id="delete-sale"'), 'por-entregar: se quita el confirm delete-sale')
	assert.ok(!fuente('components/por-estado/components/Ventas.vue').includes('id="delete-sale"'), 'por-estado: se quita el confirm delete-sale')

	// Venta eliminada en modo lectura: aviso con el historial y sin las acciones de SaleInfo.
	const detalle = fuente('components/ventas/modals/details/Index.vue')
	debe_incluir(detalle, 'historial-de-eliminaciones', 'details/Index.vue')
	assert.ok(/<sale-info[^>]*v-if="[^"]*deleted_at|v-if="[^"]*!?[^"]*deleted_at[^"]*"[^>]*>\s*<sale-info/.test(detalle) || /deleted_at[\s\S]{0,200}sale-info|sale-info[\s\S]{0,200}deleted_at/.test(detalle),
		'details/Index.vue: <sale-info> debe ocultarse cuando la venta tiene deleted_at')
	assert.ok(existe('components/ventas/modals/details/HistorialDeEliminaciones.vue'), 'falta HistorialDeEliminaciones.vue')
})

// ---------------------------------------------------------------------------------------------
// CA5 — badge de devoluciones
// ---------------------------------------------------------------------------------------------

test('texto_badge_devoluciones', () => {
	const util = cargar(RUTA_UTIL)
	assert.equal(util.texto_badge_devoluciones(0), '')
	assert.equal(util.texto_badge_devoluciones(null), '')
	assert.equal(util.texto_badge_devoluciones(undefined), '')
	assert.equal(util.texto_badge_devoluciones(1), '1 devolución')
	assert.equal(util.texto_badge_devoluciones(2), '2 devoluciones')
	assert.equal(util.texto_badge_devoluciones(12), '12 devoluciones')
	// La API puede mandar el conteo como texto numérico.
	assert.equal(util.texto_badge_devoluciones('2'), '2 devoluciones')
})

test('Ventas.vue: badge warning con devoluciones_count', () => {
	const ventas = fuente('views/Ventas.vue')
	const donde = 'Ventas.vue'
	debe_incluir(ventas, 'badge-devoluciones', donde)
	debe_incluir(ventas, 'props.model.devoluciones_count > 0', donde)
	debe_incluir(ventas, 'texto_badge_devoluciones', donde)
	debe_incluir(ventas, '@/utils/ventas_eliminadas_y_devoluciones', donde)
	debe_incluir(ventas, 'bi-arrow-return-left', donde)
	// El badge es de variante warning y vive en la zona de extras de la fila.
	const desde = ventas.indexOf('badge-devoluciones')
	assert.ok(desde !== -1, donde + ': falta el badge')
	const apertura = ventas.lastIndexOf('<b-badge', desde)
	assert.ok(apertura !== -1 && /variant="warning"/.test(ventas.slice(apertura, desde + 120)), donde + ': el badge debe ser variant="warning"')
	const extras = ventas.indexOf('table-left-options-ventas__extras')
	assert.ok(extras !== -1 && apertura > extras, donde + ': el badge va dentro de table-left-options-ventas__extras')
})

// ---------------------------------------------------------------------------------------------
// CA6 — grupo Devoluciones e impresión
// ---------------------------------------------------------------------------------------------

/**
 * Extrae el cuerpo de un método de un mixin (entre llaves, con balance) y lo compila como función.
 *
 * Se hace así porque `mixins/model_functions.js` importa moment, db offline y más dependencias que un
 * test de funciones puras no debe arrastrar.
 *
 * @param {string} texto Código fuente del mixin.
 * @param {string} nombre Nombre del método.
 * @returns {Function|null} La función (prop, model), o null si el método no existe.
 */
function extraer_metodo(texto, nombre) {
	const inicio = texto.indexOf(nombre + '(')
	if (inicio === -1) {
		return null
	}
	const abre = texto.indexOf('{', texto.indexOf(')', inicio))
	let profundidad = 0
	for (let i = abre; i < texto.length; i++) {
		if (texto[i] === '{') {
			profundidad++
		} else if (texto[i] === '}') {
			profundidad--
			if (profundidad === 0) {
				return new Function('prop', 'model', texto.slice(abre + 1, i))
			}
		}
	}
	return null
}

test('sale.js grupo Devoluciones + show_sale_devoluciones', () => {
	// Modelo declarativo: título de grupo y propiedad con v_if_function.
	const sale = cargar('models/sale.js').default
	const indice_grupo = sale.properties.findIndex((prop) => prop.group_title === 'Devoluciones')
	assert.ok(indice_grupo !== -1, "models/sale.js: falta {group_title: 'Devoluciones'}")
	assert.ok(indice_grupo > sale.properties.length - 4, 'el grupo Devoluciones va al final de properties')
	const propiedad = sale.properties.find((prop) => prop.key === 'devoluciones')
	assert.ok(propiedad, "models/sale.js: falta la propiedad key 'devoluciones'")
	assert.equal(propiedad.text, 'Devoluciones')
	assert.equal(propiedad.v_if_function, 'show_sale_devoluciones')
	assert.equal(propiedad.not_show, true)
	assert.equal(propiedad.no_usar_en_filtros, true)

	// La función del mixin: sólo con venta guardada y devoluciones_count > 0.
	const mixin = fuente('mixins/model_functions.js')
	const funcion = extraer_metodo(mixin, 'show_sale_devoluciones')
	assert.ok(funcion, 'mixins/model_functions.js: falta show_sale_devoluciones(prop, model)')
	assert.equal(funcion(propiedad, { id: 10, devoluciones_count: 2 }), true)
	assert.equal(funcion(propiedad, { id: 10, devoluciones_count: '2' }), true)
	assert.equal(funcion(propiedad, { id: 10, devoluciones_count: 0 }), false)
	assert.equal(funcion(propiedad, { id: 10 }), false)
	assert.equal(funcion(propiedad, { devoluciones_count: 3 }), false, 'sin id (venta sin guardar) no se muestra')
	assert.equal(funcion(propiedad, null), false)

	// El grupo se dibuja con el componente nuevo, que pide las devoluciones y las muestra una por una.
	const listado = fuente('components/ventas/modals/devoluciones/Index.vue')
	const donde = 'devoluciones/Index.vue'
	debe_incluir(listado, '/devoluciones', donde)
	debe_incluir(listado, 'auth/setLoading', donde)
	sin_async_await(listado, donde)
	const tarjeta = fuente('components/ventas/modals/devoluciones/Devolucion.vue')
	const donde_tarjeta = 'devoluciones/Devolucion.vue'
	debe_incluir(tarjeta, 'Nota de crédito N°', donde_tarjeta)
	debe_incluir(tarjeta, 'Facturada en ARCA', donde_tarjeta)
	debe_incluir(tarjeta, 'Sin facturar', donde_tarjeta)
	debe_incluir(tarjeta, 'comprobante_arca', donde_tarjeta)
	debe_incluir(tarjeta, 'articulos', donde_tarjeta)
	debe_incluir(tarjeta, 'Imprimir', donde_tarjeta)
	// El modal de la venta le da su slot al grupo.
	debe_incluir(fuente('components/common/SaleModal.vue'), 'v-slot:devoluciones', 'SaleModal.vue')
})

test('url_impresion_devolucion', () => {
	const util = cargar(RUTA_UTIL)
	// Las dos (sin facturar y facturada en ARCA) imprimen por la misma ruta: la API decide qué PDF devuelve.
	assert.equal(util.url_impresion_devolucion({ id: 77 }), '/current-acount/pdf/77')
	assert.equal(util.url_impresion_devolucion({ id: 78, facturada_en_arca: true, comprobante_arca: { id: 5, cbte_numero: 12 } }), '/current-acount/pdf/78')
})

test('Devolucion.vue imprime con window.open y la URL de la util', () => {
	const tarjeta = fuente('components/ventas/modals/devoluciones/Devolucion.vue')
	const donde = 'devoluciones/Devolucion.vue'
	debe_incluir(tarjeta, '@/utils/ventas_eliminadas_y_devoluciones', donde)
	debe_incluir(tarjeta, 'url_impresion_devolucion', donde)
	debe_incluir(tarjeta, 'window.open(', donde)
	debe_incluir(tarjeta, 'VUE_APP_API_URL', donde)
	sin_async_await(tarjeta, donde)
})

// ---------------------------------------------------------------------------------------------
// CA8 — historial de eliminaciones
// ---------------------------------------------------------------------------------------------

test('HistorialDeEliminaciones muestra motivo, quién y restauración', () => {
	const historial = fuente('components/ventas/modals/details/HistorialDeEliminaciones.vue')
	const donde = 'details/HistorialDeEliminaciones.vue'
	// Origen de los datos: los records que trae la venta.
	debe_incluir(historial, 'sale_deletion_records', donde)
	// Eliminación: fecha, quién y motivo (con el texto de reemplazo cuando no hay).
	debe_incluir(historial, 'Eliminada el', donde)
	debe_incluir(historial, 'deleted_by_name', donde)
	debe_incluir(historial, 'Motivo:', donde)
	debe_incluir(historial, 'motivo_para_mostrar', donde)
	debe_incluir(historial, '@/utils/ventas_eliminadas_y_devoluciones', donde)
	// Restauración: fecha y quién, sólo si el record la tiene.
	debe_incluir(historial, 'Restaurada el', donde)
	debe_incluir(historial, 'restored_at', donde)
	debe_incluir(historial, 'restored_by_name', donde)
	// Con la venta eliminada, el último record va como aviso destacado.
	debe_incluir(historial, 'deleted_at', donde)
	sin_async_await(historial, donde)
})
