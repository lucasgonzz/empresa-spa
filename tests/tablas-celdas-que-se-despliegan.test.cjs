// Tests de aceptación de la misión tablas-celdas-que-se-despliegan (PLAN.md §6 y §7).
//
// Cubren el helper common-vue/helpers/row_hover_expand.js (fila de tabla que crece al hacer hover sobre una celda
// cortada) y el cableado de TableComponent.vue. Todo corre en node sin navegador: el helper se carga con el
// loader común y se prueba contra un DOM simulado dentro de este archivo (reloj manual, contenedor, filas y
// celdas falsas que cuentan lecturas y registran escrituras de estilo). Los .vue se leen como texto.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const RAIZ = path.resolve(__dirname, '..')
const RUTA_HELPER = 'common-vue/helpers/row_hover_expand.js'
const RUTA_HELPER_COMPLETA = 'src/' + RUTA_HELPER
const RUTA_TABLA_BOOTSTRAP = 'src/common-vue/components/display/TableComponent.vue'
const RUTA_TABLA_LISTADO = 'src/common-vue/components/display/table/Index.vue'
const RUTA_TR = 'src/common-vue/components/display/table/Tr.vue'
const RUTA_BUSCADOR = 'src/common-vue/components/search/Modal.vue'
const RUTAS_CUENTAS_CORRIENTES = [
	'src/components/common/current-acounts/List.vue',
	'src/components/ventas/modals/current-acounts/List.vue',
]

const EASING_ESPERADO = 'cubic-bezier(.22, 1, .36, 1)'
const ALTO_NORMAL = 41
const ALTO_COMPLETO = 161

/**
 * Lee un archivo del repo como texto.
 *
 * @param {string} ruta Ruta relativa a la raíz del repo.
 * @returns {string}
 */
function leer(ruta) {
	return fs.readFileSync(path.join(RAIZ, ruta), 'utf8')
}

/**
 * Reloj manual: reemplaza setTimeout/clearTimeout de la ventana falsa.
 *
 * @returns {{set: Function, clear: Function, advance: Function, pending: Function}}
 */
function crear_reloj() {
	let ahora = 0
	let siguiente_id = 1
	let timers = new Map()
	return {
		set: function (callback, ms) {
			let id = siguiente_id++
			timers.set(id, { id: id, due: ahora + (ms || 0), callback: callback })
			return id
		},
		clear: function (id) {
			timers.delete(id)
		},
		/** Avanza `ms` corriendo los timers vencidos en orden de vencimiento. */
		advance: function (ms) {
			let limite = ahora + ms
			for (;;) {
				let candidatos = Array.from(timers.values()).filter(function (t) { return t.due <= limite })
				if (!candidatos.length) {
					break
				}
				candidatos.sort(function (a, b) { return a.due - b.due || a.id - b.id })
				let siguiente = candidatos[0]
				timers.delete(siguiente.id)
				ahora = Math.max(ahora, siguiente.due)
				siguiente.callback()
			}
			ahora = limite
		},
		/** Cantidad de timers vivos. */
		pending: function () {
			return timers.size
		},
	}
}

/**
 * Celda `.cont-tr` falsa: registra escrituras de estilo y cuenta lecturas de layout.
 *
 * @param {object} opciones
 * @param {number} [opciones.scroll_width] scrollWidth.
 * @param {number} [opciones.client_width] clientWidth.
 * @param {string} [opciones.clases] Clases separadas por espacio.
 * @param {string|null} [opciones.style_original] Atributo style original.
 * @param {string|null} [opciones.control] Token del selector que matchea un control dentro de la celda.
 * @returns {object}
 */
function crear_celda(opciones) {
	let o = Object.assign({ scroll_width: 300, client_width: 100, clases: 'cont-tr cell-nowrap', style_original: 'color: red;', control: null }, opciones)
	let clases = o.clases.split(' ')
	let valores = {}
	let escrituras = []
	let lecturas = { scrollWidth: 0, clientWidth: 0, scrollHeight: 0, offsetHeight: 0, rect: 0 }
	let atributo_style = o.style_original
	let oyentes = {}
	let celda = {
		escrituras: escrituras,
		lecturas: lecturas,
		attr_writes: [],
		style: new Proxy({}, {
			set: function (_t, nombre, valor) {
				escrituras.push({ nombre: nombre, valor: valor })
				valores[nombre] = valor
				return true
			},
			get: function (_t, nombre) {
				return valores[nombre]
			},
		}),
		classList: { contains: function (nombre) { return clases.indexOf(nombre) !== -1 } },
		firstElementChild: null,
		querySelector: function (selector) {
			if (!o.control) {
				return null
			}
			let tokens = String(selector).split(',').map(function (t) { return t.trim() })
			return tokens.indexOf(o.control) !== -1 ? {} : null
		},
		getAttribute: function (nombre) {
			return nombre === 'style' ? atributo_style : null
		},
		setAttribute: function (nombre, valor) {
			celda.attr_writes.push(nombre)
			if (nombre === 'style') {
				atributo_style = valor
				valores = {}
			}
		},
		removeAttribute: function (nombre) {
			celda.attr_writes.push(nombre)
			if (nombre === 'style') {
				atributo_style = null
				valores = {}
			}
		},
		getBoundingClientRect: function () {
			lecturas.rect++
			let m = /^([\d.]+)px$/.exec(valores.height || '')
			return { height: m ? parseFloat(m[1]) : (valores.height === 'auto' ? ALTO_COMPLETO : ALTO_NORMAL) }
		},
		addEventListener: function (tipo, fn) {
			oyentes[tipo] = fn
		},
		removeEventListener: function (tipo, fn) {
			if (oyentes[tipo] === fn) {
				delete oyentes[tipo]
			}
		},
		/** Dispara el transitionend de la propiedad height. */
		disparar_transitionend: function () {
			if (oyentes.transitionend) {
				oyentes.transitionend({ target: celda, propertyName: 'height' })
			}
		},
		/** Escrituras de una propiedad, en orden. */
		escritas: function (nombre) {
			return escrituras.filter(function (e) { return e.nombre === nombre }).map(function (e) { return e.valor })
		},
		row: null,
		/** closest hacia arriba: siempre devuelve la fila de la celda. */
		closest: function () {
			return celda.row
		},
	}
	Object.defineProperty(celda, 'scrollWidth', { get: function () { lecturas.scrollWidth++; return o.scroll_width } })
	Object.defineProperty(celda, 'clientWidth', { get: function () { lecturas.clientWidth++; return o.client_width } })
	Object.defineProperty(celda, 'scrollHeight', { get: function () { lecturas.scrollHeight++; return ALTO_COMPLETO } })
	Object.defineProperty(celda, 'offsetHeight', { get: function () { lecturas.offsetHeight++; return ALTO_NORMAL } })
	return celda
}

/**
 * Fila `tr` falsa con sus celdas. El selector de celdas devuelve sólo las `cell-nowrap` (como el real).
 *
 * @param {object[]} celdas Celdas (de crear_celda).
 * @returns {object}
 */
function crear_fila(celdas) {
	let atributos = {}
	let log = []
	let fila = {
		celdas: celdas,
		log: log,
		closest: function () { return fila },
		querySelectorAll: function () {
			return celdas.filter(function (c) { return c.classList.contains('cell-nowrap') })
		},
		setAttribute: function (nombre, valor) { atributos[nombre] = valor; log.push('set:' + nombre) },
		removeAttribute: function (nombre) { delete atributos[nombre]; log.push('remove:' + nombre) },
		getAttribute: function (nombre) { return Object.prototype.hasOwnProperty.call(atributos, nombre) ? atributos[nombre] : null },
		expandida: function () { return atributos['data-row-expanded'] === 'true' },
	}
	celdas.forEach(function (c) { c.row = fila })
	return fila
}

/**
 * Entorno completo: ventana y documento falsos, reloj, contenedor y filas.
 *
 * @param {object} [opciones]
 * @param {Object} [opciones.media] Consulta matchMedia -> boolean.
 * @param {object[][]} [opciones.celdas_por_fila] Opciones de crear_celda por fila (una celda por fila por defecto, 4 filas).
 * @returns {object}
 */
function crear_entorno(opciones) {
	let o = Object.assign({ media: {}, celdas_por_fila: null }, opciones)
	let reloj = crear_reloj()
	let media = Object.assign({ '(hover: hover)': true, '(pointer: coarse)': false, '(prefers-reduced-motion: reduce)': false }, o.media)
	let anterior_window = globalThis.window
	let anterior_document = globalThis.document
	let oyentes_window = []
	let oyentes_document = []
	let punto = { elemento: null }
	globalThis.window = {
		setTimeout: reloj.set,
		clearTimeout: reloj.clear,
		matchMedia: function (consulta) { return { matches: !!media[consulta] } },
		addEventListener: function (tipo) { oyentes_window.push(tipo) },
		removeEventListener: function () {},
	}
	globalThis.document = {
		addEventListener: function (tipo) { oyentes_document.push(tipo) },
		removeEventListener: function () {},
		elementFromPoint: function () { return punto.elemento },
	}
	let especificaciones = o.celdas_por_fila || [[{}], [{}], [{}], [{}]]
	let filas = especificaciones.map(function (specs) {
		return crear_fila(specs.map(function (s) { return crear_celda(s) }))
	})
	let oyentes_contenedor = []
	let handlers = {}
	let contenedor = {
		addEventListener: function (tipo, fn) { oyentes_contenedor.push(tipo); handlers[tipo] = fn },
		removeEventListener: function (tipo) { delete handlers[tipo] },
		contains: function () { return true },
	}
	let habilitado = { valor: true }
	return {
		reloj: reloj,
		filas: filas,
		contenedor: contenedor,
		punto: punto,
		oyentes_contenedor: oyentes_contenedor,
		oyentes_window: oyentes_window,
		oyentes_document: oyentes_document,
		habilitado: habilitado,
		media: media,
		/** Dispara un evento delegado sobre la celda `indice_celda` de la fila `indice_fila`. */
		evento: function (tipo, indice_fila, extra) {
			let fila = filas[indice_fila]
			let evento = Object.assign({ target: fila.celdas[0], pointerType: 'mouse', clientX: 10, clientY: 10 + indice_fila * ALTO_NORMAL }, extra)
			if (handlers[tipo]) {
				handlers[tipo](evento)
			}
		},
		leave: function () {
			if (handlers.pointerleave) {
				handlers.pointerleave({ pointerType: 'mouse' })
			}
		},
		avanzar: reloj.advance,
		/** Instala el helper y devuelve la manija. */
		bind: function (modulo) {
			return modulo.bind_row_hover_expand(contenedor, { is_enabled: function () { return habilitado.valor } })
		},
		restaurar: function () {
			globalThis.window = anterior_window
			globalThis.document = anterior_document
		},
	}
}

/**
 * Corre `cuerpo` con un entorno nuevo y restaura los globales al terminar.
 *
 * @param {object|null} opciones Opciones de crear_entorno.
 * @param {Function} cuerpo Recibe (entorno, modulo).
 * @returns {void}
 */
function con_entorno(opciones, cuerpo) {
	let entorno = crear_entorno(opciones || {})
	try {
		cuerpo(entorno, cargar(RUTA_HELPER))
	} finally {
		entorno.restaurar()
	}
}

/**
 * Abre la fila `indice` con puntero quieto 120 ms.
 *
 * @param {object} e Entorno.
 * @param {number} indice Fila.
 * @returns {void}
 */
function abrir_fila(e, indice) {
	e.evento('pointerover', indice)
	e.evento('pointermove', indice)
	e.avanzar(120)
}

/**
 * Cantidad total de escrituras de estilo y de atributos en las celdas y filas indicadas.
 *
 * @param {object[]} filas Filas.
 * @returns {number}
 */
function total_escrituras(filas) {
	let total = 0
	filas.forEach(function (fila) {
		total += fila.log.length
		fila.celdas.forEach(function (c) { total += c.escrituras.length + c.attr_writes.length })
	})
	return total
}

// ---------------------------------------------------------------- CA1

test('CA1 fila con celda cortada: crece de 41 a 161 px en 180 ms con desaceleración', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		e.evento('pointerover', 0)
		e.avanzar(120)
		let celda = e.filas[0].celdas[0]
		let alturas = celda.escritas('height')
		assert.ok(alturas.indexOf('41px') !== -1, 'fija el alto actual 41px antes de crecer: ' + JSON.stringify(alturas))
		assert.equal(alturas[alturas.length - 1], '161px', 'termina en el alto completo')
		assert.ok(alturas.indexOf('41px') < alturas.lastIndexOf('161px'))
		let transiciones = celda.escritas('transition')
		assert.equal(transiciones[transiciones.length - 1], 'height 180ms ' + EASING_ESPERADO)
		assert.equal(celda.style.whiteSpace, 'normal')
		assert.equal(e.filas[0].getAttribute('data-row-expanded'), 'true')
	})
})

test('CA1 no toca el ancho: sin escrituras de width/minWidth/maxWidth en td ni .cont-tr', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		abrir_fila(e, 0)
		e.leave()
		e.avanzar(400)
		let prohibidas = ['width', 'minWidth', 'maxWidth']
		e.filas.forEach(function (fila) {
			fila.celdas.forEach(function (c) {
				c.escrituras.forEach(function (w) {
					assert.equal(prohibidas.indexOf(w.nombre), -1, 'escribió ' + w.nombre)
				})
			})
		})
		assert.ok(e.filas[0].celdas[0].escrituras.length > 0, 'la fila sí se desplegó (si no, el test no prueba nada)')
	})
})

test('CA1 al salir vuelve a 41 px en 180 ms y restaura el style original exacto', function () {
	con_entorno(null, function (e, modulo) {
		let handle = e.bind(modulo)
		abrir_fila(e, 0)
		let celda = e.filas[0].celdas[0]
		assert.equal(e.filas[0].getAttribute('data-row-expanded'), 'true', 'la fila tiene que estar abierta antes de salir')
		e.leave()
		let transiciones = celda.escritas('transition')
		assert.equal(transiciones[transiciones.length - 1], 'height 180ms ' + EASING_ESPERADO)
		let alturas = celda.escritas('height')
		assert.equal(alturas[alturas.length - 1], '41px')
		celda.disparar_transitionend()
		assert.equal(celda.getAttribute('style'), 'color: red;')
		assert.equal(e.filas[0].getAttribute('data-row-expanded'), null)
		assert.equal(handle.entries.length, 0)
	})
})

// ---------------------------------------------------------------- CA2

test('CA2 TableComponent despliega por defecto; buscador y cuentas corrientes no lo apagan', function () {
	let tabla = leer(RUTA_TABLA_BOOTSTRAP)
	assert.match(tabla, /expand_truncated_rows_on_hover:\s*\{[^}]*default:\s*true/, 'la prop tiene que tener default true')
	assert.ok(leer(RUTA_BUSCADOR).indexOf(':expand_truncated_rows_on_hover="true"') !== -1, 'el buscador lo sigue pasando explícito')
	RUTAS_CUENTAS_CORRIENTES.forEach(function (ruta) {
		assert.ok(fs.existsSync(path.join(RAIZ, ruta)), 'no existe ' + ruta)
		assert.doesNotMatch(leer(ruta), /expand_truncated_rows_on_hover="false"/, ruta + ' apaga el despliegue')
	})
})

test('CA2 las dos tablas siguen enganchando el helper sobre su contenedor', function () {
	assert.ok(leer(RUTA_TABLA_LISTADO).indexOf('bind_row_hover_expand(this.$refs.cont_table') !== -1)
	let tabla = leer(RUTA_TABLA_BOOTSTRAP)
	let bloque = tabla.slice(tabla.indexOf('bind_hover_expand() {'))
	assert.ok(bloque.indexOf('bind_row_hover_expand(element') !== -1)
	assert.ok(bloque.indexOf('$refs.tabla_contenedor') !== -1)
})

// ---------------------------------------------------------------- CA3

test('CA3 is_expandable_cell: 200/200 y 201/200 no, 202/200 sí', function () {
	let modulo = cargar(RUTA_HELPER)
	assert.equal(typeof modulo.is_expandable_cell, 'function', 'falta el export is_expandable_cell')
	assert.equal(modulo.is_expandable_cell({ has_interactive_content: false, scroll_width: 200, client_width: 200 }), false)
	assert.equal(modulo.is_expandable_cell({ has_interactive_content: false, scroll_width: 201, client_width: 200 }), false)
	assert.equal(modulo.is_expandable_cell({ has_interactive_content: false, scroll_width: 202, client_width: 200 }), true)
})

test('CA3 fila sin celdas cortadas: vence la espera y no escribe nada', function () {
	con_entorno({ celdas_por_fila: [[{ scroll_width: 100, client_width: 100 }], [{}]] }, function (e, modulo) {
		e.bind(modulo)
		abrir_fila(e, 0)
		e.avanzar(1000)
		assert.equal(total_escrituras([e.filas[0]]), 0)
	})
})

// ---------------------------------------------------------------- CA4

test('CA4 cell-wrap y cell-options no se miden ni se tocan', function () {
	let specs = [[{ clases: 'cont-tr cell-wrap' }, { clases: 'cont-tr cell-options' }, { clases: 'cont-tr cell-nowrap' }]]
	con_entorno({ celdas_por_fila: specs }, function (e, modulo) {
		e.bind(modulo)
		abrir_fila(e, 0)
		let fila = e.filas[0]
		assert.equal(fila.getAttribute('data-row-expanded'), 'true', 'la celda nowrap sí se despliega')
		;[fila.celdas[0], fila.celdas[1]].forEach(function (c) {
			assert.equal(c.lecturas.scrollWidth + c.lecturas.clientWidth + c.lecturas.rect, 0, 'se midió una celda wrap/options')
			assert.equal(c.escrituras.length + c.attr_writes.length, 0, 'se tocó una celda wrap/options')
		})
	})
})

test('CA4 las reglas .cell-wrap de Tr.vue y TableComponent.vue siguen como en develop', function () {
	;[RUTA_TR, RUTA_TABLA_BOOTSTRAP].forEach(function (ruta) {
		let fuente = leer(ruta)
		let regla = /^\s*&?\.cell-wrap\s*$/m.exec(fuente)
		assert.ok(regla, ruta + ' perdió la regla .cell-wrap')
		let inicio = regla.index
		let bloque = fuente.slice(inicio, inicio + 400)
		assert.ok(bloque.indexOf('white-space: normal !important') !== -1, ruta)
		assert.ok(bloque.indexOf('overflow: visible !important') !== -1, ruta)
	})
})

// ---------------------------------------------------------------- CA5

test('CA5a barrido de 4 filas a 50 ms: una sola apertura, la última', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		for (let i = 0; i < 4; i++) {
			e.evento('pointerover', i)
			e.evento('pointermove', i)
			if (i < 3) {
				e.avanzar(50)
			}
		}
		assert.equal(total_escrituras(e.filas.slice(0, 3)), 0, 'las 3 primeras no se tocan')
		assert.equal(total_escrituras([e.filas[3]]), 0, 'la 4.ª no se toca antes de la espera')
		e.avanzar(120)
		assert.equal(total_escrituras(e.filas.slice(0, 3)), 0)
		assert.equal(e.filas.filter(function (f) { return f.expandida() }).length, 1)
		assert.equal(e.filas[3].expandida(), true)
	})
})

test('CA5b salir hacia abajo: no despliega durante la contracción y después abre la fila bajo el puntero', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		abrir_fila(e, 0)
		assert.equal(e.filas[0].expandida(), true)
		// El puntero pasa a la fila B (1) y la fila A empieza a contraerse.
		e.evento('pointerover', 1, { clientX: 10, clientY: 100 })
		e.evento('pointermove', 1, { clientX: 10, clientY: 100 })
		// Mientras A se contrae vencen más de 120 ms: no se despliega nada abajo.
		e.avanzar(150)
		assert.equal(total_escrituras([e.filas[1], e.filas[2]]), 0, 'se desplegó una fila durante la contracción')
		// Al terminar la contracción, bajo el puntero quedó la fila C (2).
		e.punto.elemento = e.filas[2].celdas[0]
		e.filas[0].celdas[0].disparar_transitionend()
		e.avanzar(119)
		assert.equal(total_escrituras([e.filas[1], e.filas[2]]), 0, 'abrió antes de los 120 ms')
		e.avanzar(1)
		assert.equal(e.filas[2].expandida(), true, 'tiene que abrir la fila que quedó bajo el puntero')
		assert.equal(e.filas[1].expandida(), false)
		let escrituras_c = e.filas[2].celdas[0].escrituras.length
		e.avanzar(2000)
		assert.equal(e.filas[2].expandida(), true, 'C sigue abierta')
		assert.equal(e.filas[2].celdas[0].escrituras.length, escrituras_c, 'sin más aperturas ni cierres')
		assert.equal(total_escrituras([e.filas[1]]), 0)
	})
})

test('CA5c volver a la fila que se contrae la reabre sin duplicarla', function () {
	con_entorno(null, function (e, modulo) {
		let handle = e.bind(modulo)
		abrir_fila(e, 0)
		e.evento('pointerover', 1)
		e.avanzar(50)
		e.evento('pointerover', 0)
		assert.equal(handle.entries.length, 1)
		let alturas = e.filas[0].celdas[0].escritas('height')
		assert.equal(alturas[alturas.length - 1], '161px', 'vuelve a crecer hasta el alto completo')
		e.avanzar(1000)
		assert.equal(handle.entries.length, 1)
		assert.equal(e.filas[0].expandida(), true)
	})
})

test('CA5d nunca hay más de una fila desplegada o desplegándose', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		// Generador pseudoaleatorio con semilla fija (LCG).
		let semilla = 20261210
		function azar(maximo) {
			semilla = (semilla * 1664525 + 1013904223) % 4294967296
			return semilla % maximo
		}
		let abrio_alguna = false
		for (let paso = 0; paso < 30; paso++) {
			let tipo = azar(5)
			let fila = azar(4)
			if (tipo === 0 || tipo === 1) {
				e.evento('pointerover', fila)
				e.evento('pointermove', fila)
			} else if (tipo === 2) {
				e.avanzar([10, 50, 130, 200][azar(4)])
			} else if (tipo === 3) {
				e.punto.elemento = e.filas[fila].celdas[0]
				e.filas[azar(4)].celdas[0].disparar_transitionend()
			} else {
				e.leave()
			}
			// Una fila "crece" si está marcada y su último alto escrito no es el alto normal (si lo es, se contrae).
			let creciendo = e.filas.filter(function (f) {
				if (!f.expandida()) {
					return false
				}
				let alturas = f.celdas[0].escritas('height')
				return alturas[alturas.length - 1] !== '41px'
			})
			if (e.filas.some(function (f) { return f.expandida() })) {
				abrio_alguna = true
			}
			assert.ok(creciendo.length <= 1, 'paso ' + paso + ': ' + creciendo.length + ' filas desplegadas a la vez')
		}
		assert.ok(abrio_alguna, 'la secuencia nunca abrió una fila: el test no prueba nada')
	})
})

test('CA5e collapse_all deja todo como estaba', function () {
	con_entorno(null, function (e, modulo) {
		let handle = e.bind(modulo)
		abrir_fila(e, 0)
		e.evento('pointerover', 1)
		e.avanzar(30)
		modulo.collapse_all(handle)
		assert.equal(handle.entries.length, 0)
		assert.equal(e.reloj.pending(), 0, 'quedan timers vivos')
		assert.equal(e.filas[0].celdas[0].getAttribute('style'), 'color: red;')
		assert.equal(e.filas[0].expandida(), false)
		// Sin timers vivos no puede abrirse nada solo después.
		e.avanzar(2000)
		assert.equal(e.filas[1].expandida(), false)
		assert.equal(total_escrituras([e.filas[1]]), 0)
	})
})

// ---------------------------------------------------------------- CA6

test('CA6 celda cortada con input/select/textarea/button/.btn/contenteditable no se toca', function () {
	let modulo = cargar(RUTA_HELPER)
	assert.equal(typeof modulo.is_expandable_cell, 'function', 'falta el export is_expandable_cell')
	assert.equal(modulo.is_expandable_cell({ has_interactive_content: true, scroll_width: 300, client_width: 100 }), false)
	assert.equal(typeof modulo.INTERACTIVE_CONTENT_SELECTOR, 'string', 'falta el export INTERACTIVE_CONTENT_SELECTOR')
	let controles = ['input', 'select', 'textarea', 'button', '.btn', '[contenteditable="true"]']
	controles.forEach(function (control) {
		// Fila cuya única celda cortada tiene un control: no se despliega.
		con_entorno({ celdas_por_fila: [[{ control: control }]] }, function (e, m) {
			e.bind(m)
			abrir_fila(e, 0)
			e.avanzar(500)
			assert.equal(total_escrituras(e.filas), 0, 'tocó una celda con ' + control)
			assert.equal(e.filas[0].expandida(), false)
		})
	})
	// Fila con una interactiva y una de texto: sólo se despliega la de texto.
	con_entorno({ celdas_por_fila: [[{ control: 'input' }, {}]] }, function (e, m) {
		e.bind(m)
		abrir_fila(e, 0)
		let fila = e.filas[0]
		assert.equal(fila.expandida(), true)
		assert.equal(fila.celdas[0].escrituras.length + fila.celdas[0].attr_writes.length, 0, 'tocó la celda con input')
		assert.ok(fila.celdas[1].escrituras.length > 0, 'la celda de texto no se desplegó')
	})
})

test('CA6 el helper no intercepta clics', function () {
	let fuente = leer(RUTA_HELPER_COMPLETA)
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/(^|[^:])\/\/.*$/gm, '$1')
	assert.doesNotMatch(fuente, /preventDefault|stopPropagation|['"]click['"]|['"]pointerdown['"]/)
})

// ---------------------------------------------------------------- CA7

test('CA7 should_bind_hover y bind con puntero grueso o sin hover', function () {
	let modulo = cargar(RUTA_HELPER)
	assert.equal(typeof modulo.should_bind_hover, 'function', 'falta el export should_bind_hover')
	assert.equal(modulo.should_bind_hover({ hover_hover: true, pointer_coarse: false }), true)
	assert.equal(modulo.should_bind_hover({ hover_hover: true, pointer_coarse: true }), false)
	assert.equal(modulo.should_bind_hover({ hover_hover: false, pointer_coarse: false }), false)
	assert.equal(modulo.should_bind_hover({ hover_hover: false, pointer_coarse: true }), false)
	;[{ '(pointer: coarse)': true }, { '(hover: hover)': false }].forEach(function (media) {
		con_entorno({ media: media }, function (e, m) {
			assert.equal(e.bind(m), null)
			assert.equal(e.oyentes_contenedor.length, 0, 'enganchó listeners con puntero grueso o sin hover')
		})
	})
})

test('CA7 pointerType touch no arranca la espera', function () {
	let modulo = cargar(RUTA_HELPER)
	assert.equal(typeof modulo.allows_pointer_type, 'function', 'falta el export allows_pointer_type')
	assert.equal(modulo.allows_pointer_type('touch'), false)
	assert.equal(modulo.allows_pointer_type('mouse'), true)
	con_entorno(null, function (e, m) {
		e.bind(m)
		e.evento('pointerover', 0, { pointerType: 'touch' })
		assert.equal(e.reloj.pending(), 0, 'el toque arrancó la espera')
		e.avanzar(500)
		assert.equal(total_escrituras(e.filas), 0)
	})
})

test('CA7 reduced-motion: sin transición al abrir y restauración inmediata al salir', function () {
	con_entorno({ media: { '(prefers-reduced-motion: reduce)': true } }, function (e, modulo) {
		e.bind(modulo)
		abrir_fila(e, 0)
		let celda = e.filas[0].celdas[0]
		assert.equal(e.filas[0].expandida(), true, 'tiene que desplegarse a los 120 ms')
		let transiciones = celda.escritas('transition')
		assert.equal(transiciones[transiciones.length - 1], 'none')
		let alturas = celda.escritas('height')
		assert.equal(alturas[alturas.length - 1], '161px')
		e.leave()
		assert.equal(celda.getAttribute('style'), 'color: red;', 'se restaura sin esperar transitionend')
		assert.equal(e.filas[0].expandida(), false)
	})
})

// ---------------------------------------------------------------- CA8

test('CA8 un set de listeners delegados en el contenedor y nada más', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		assert.deepEqual(e.oyentes_contenedor.slice().sort(), ['pointerleave', 'pointermove', 'pointerover'])
		assert.equal(e.oyentes_window.length, 0)
		assert.equal(e.oyentes_document.length, 0)
		e.filas.forEach(function (f) {
			f.celdas.forEach(function (c) { assert.equal(c.attr_writes.length, 0) })
		})
	})
})

test('CA8 no mide antes de que venza la espera', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		e.evento('pointerover', 0)
		e.evento('pointerover', 1)
		e.evento('pointerover', 2)
		e.avanzar(119)
		e.filas.forEach(function (f) {
			f.celdas.forEach(function (c) {
				assert.deepEqual(c.lecturas, { scrollWidth: 0, clientWidth: 0, scrollHeight: 0, offsetHeight: 0, rect: 0 })
			})
		})
		// Y la espera es de 120 ms: a los 120 mide la fila 3.
		e.avanzar(1)
		assert.ok(e.filas[2].celdas[0].lecturas.scrollWidth > 0, 'a los 120 ms tiene que medir la fila bajo el puntero')
	})
})

test('CA8 sin listeners de hover por celda en Tr.vue ni TableComponent.vue', function () {
	;[RUTA_TR, RUTA_TABLA_BOOTSTRAP].forEach(function (ruta) {
		let fuente = leer(ruta)
		let plantilla = fuente.slice(fuente.indexOf('<template>'), fuente.indexOf('</template>\n\n<script') > 0 ? fuente.indexOf('</template>\n\n<script') : fuente.indexOf('<script'))
		let etiquetas = plantilla.match(/<(td|div)\b[^>]*>/g) || []
		etiquetas.forEach(function (etiqueta) {
			if (/^<td\b/.test(etiqueta) || etiqueta.indexOf('cont-tr') !== -1) {
				assert.doesNotMatch(etiqueta, /@(mouseenter|mouseover|pointerover|mouseleave)/, ruta + ': ' + etiqueta)
			}
		})
	})
})

// ---------------------------------------------------------------- CA9

test('CA9 tiempos del encargo exportados', function () {
	let modulo = cargar(RUTA_HELPER)
	assert.equal(modulo.HOVER_INTENT_MS, 120)
	assert.equal(modulo.EXPAND_MS, 180)
	assert.equal(modulo.COLLAPSE_MS, 180)
	assert.equal(modulo.EASING, EASING_ESPERADO)
})

// ---------------------------------------------------------------- CA10

test('CA10 is_enabled falso: nada', function () {
	con_entorno(null, function (e, modulo) {
		e.bind(modulo)
		e.habilitado.valor = false
		e.evento('pointerover', 0)
		e.evento('pointermove', 0)
		e.avanzar(1000)
		assert.equal(total_escrituras(e.filas), 0)
		assert.equal(e.filas.some(function (f) { return f.celdas[0].lecturas.scrollWidth > 0 }), false)
	})
})

test('CA10 los is_enabled siguen pidiendo no-edición y no-carga', function () {
	let listado = leer(RUTA_TABLA_LISTADO)
	assert.match(listado, /return !self\.column_editing_active && !self\.loading && !self\.pivot && !self\.is_from_has_many/)
	let tabla = leer(RUTA_TABLA_BOOTSTRAP)
	assert.match(tabla, /return !self\.column_editing_active && !self\.loading\b/)
})

// ---------------------------------------------------------------- CA11

test('CA11 exports y firmas de siempre', function () {
	let modulo = cargar(RUTA_HELPER)
	assert.equal(typeof modulo.bind_row_hover_expand, 'function')
	assert.equal(typeof modulo.unbind_row_hover_expand, 'function')
	assert.equal(typeof modulo.collapse_all, 'function')
	assert.equal(modulo.bind_row_hover_expand.length, 2)
})

test('CA11 eslint no-undef limpio sobre los archivos de la misión', function () {
	const eslint = path.join(RAIZ, 'node_modules', '.bin', 'eslint')
	assert.ok(fs.existsSync(eslint), 'falta eslint en node_modules (npm install)')
	const resultado = spawnSync(eslint, [
		'--no-eslintrc',
		'--parser', 'vue-eslint-parser',
		'--parser-options', "{ecmaVersion:2020,sourceType:'module',parser:'babel-eslint'}",
		'--env', 'browser,node,es6',
		'--rule', '{"no-undef":"error"}',
		'--format', 'unix',
		'--ext', '.js,.vue',
		RUTA_HELPER_COMPLETA,
		RUTA_TABLA_BOOTSTRAP,
	], { cwd: RAIZ, encoding: 'utf8', timeout: 240000 })
	assert.equal(resultado.status, 0, 'identificadores sin definir:\n' + resultado.stdout + resultado.stderr)
})
