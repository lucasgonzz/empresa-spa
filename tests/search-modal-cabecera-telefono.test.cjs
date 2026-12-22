const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

// Mision compras-cabecera-reintento: en telefono (<576px) la cabecera del modal de busqueda
// (buscador + boton de columnas + "Nuevo ...") envuelve en dos lineas. El test lee Modal.vue como texto.

const fuente = fs.readFileSync(path.join(__dirname, '..', 'src/common-vue/components/search/Modal.vue'), 'utf8')
const bloque_sass = fuente.split('<style lang="sass">')[1].split('</style>')[0]
const plantilla = fuente.split('<template>')[1].split('<script>')[0]

/** Devuelve las lineas del bloque cuyo encabezado coincide, con todo lo indentado mas profundo. */
function extraer_bloque(lineas, indice_inicio) {
	const indent = (l) => l.match(/^\t*/)[0].length
	const base = indent(lineas[indice_inicio])
	const resultado = [lineas[indice_inicio]]
	for (let i = indice_inicio + 1; i < lineas.length; i++) {
		if (lineas[i].trim() !== '' && indent(lineas[i]) <= base) break
		resultado.push(lineas[i])
	}
	return resultado
}

const lineas_sass = bloque_sass.split('\n')
const indice_header = lineas_sass.findIndex((l) => /^\t\.header$/.test(l))
const lineas_header = indice_header >= 0 ? extraer_bloque(lineas_sass, indice_header) : []
const indice_media = lineas_header.findIndex((l) => /^\t\t@media \(max-width: 575\.98px\)$/.test(l))
const lineas_media = indice_media >= 0 ? extraer_bloque(lineas_header, indice_media) : []
const texto_media = lineas_media.join('\n')
const texto_base = lineas_header.filter((_, i) => i < indice_media || indice_media < 0 || i >= indice_media + lineas_media.length).join('\n')

/** Devuelve el bloque hijo (por encabezado) dentro de las lineas del media query. */
function hijo_del_media(selector) {
	const i = lineas_media.findIndex((l) => l.trim() === selector)
	return i >= 0 ? extraer_bloque(lineas_media, i).join('\n') : ''
}

test('CA1: .header envuelve en telefono dentro de un media query max-width 575.98px', () => {
	assert.ok(indice_header >= 0, 'existe .header dentro del bloque sass')
	assert.ok(indice_media >= 0, 'existe @media (max-width: 575.98px) dentro de .header')
	assert.match(texto_media, /^\t\t\tflex-wrap: wrap$/m)
	assert.match(texto_media, /^\t\t\trow-gap: 8px$/m)
})

test('CA2: en telefono el buscador ocupa la primera linea y los botones bajan a la derecha', () => {
	assert.match(hijo_del_media('.buscador-general'), /flex: 1 1 100%/)
	assert.match(hijo_del_media('.search-modal-columnas-btn'), /margin-left: auto/)
})

test('CA3: fuera del media query .header sigue en fila y sin flex-wrap', () => {
	assert.match(texto_base, /^\t\tflex-direction: row$/m)
	assert.doesNotMatch(texto_base, /flex-wrap/)
})

test('CA4: el template conserva el v-if de btn-create-model y el boton de columnas', () => {
	assert.ok(plantilla.includes(
		'v-if="show_btn_create && prop && (!prop.has_many || (prop.has_many && !prop.has_many.models_from_parent_prop))"'
	))
	assert.ok(plantilla.includes('<btn-create-model'))
	assert.ok(plantilla.includes('class="search-modal-columnas-btn"'))
	assert.ok(plantilla.includes('data-testid="search-modal-columnas-btn"'))
})

test('CA5: el media query va DESPUES de la regla base del boton de columnas (gana en la cascada)', () => {
	// Misma especificidad: si el media query quedara antes, el margin-left: 10px base le ganaria a auto.
	const posicion_base = lineas_header.findIndex((l) => /^\t\t\.search-modal-columnas-btn$/.test(l))
	assert.ok(posicion_base >= 0, 'existe el bloque base .search-modal-columnas-btn')
	assert.ok(indice_media > posicion_base, 'el @media esta despues del bloque base del boton de columnas')
})
