// CA5 (misión gradom-factura-chat): el lateral de Agentes no se abre solo por mantener apretado el botón
// del mouse (existió en v4.3.39 a v4.3.85 y se quitó en 4.3.86). Test de regresión sobre la fuente de
// Anfitrion.vue. La función de verificación se exporta para aplicarla también a versiones viejas.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

// Devuelve el texto entre paréntesis balanceados que empieza en la posición del "(" dada.
function argumentos_de_llamada(fuente, pos_parentesis) {
	let profundidad = 0
	for (let i = pos_parentesis; i < fuente.length; i++) {
		if (fuente[i] === '(') profundidad++
		else if (fuente[i] === ')') {
			profundidad--
			if (profundidad === 0) return fuente.slice(pos_parentesis, i + 1)
		}
	}
	return fuente.slice(pos_parentesis)
}

// Verifica la fuente de Anfitrion.vue y devuelve la lista de problemas (vacía si está bien).
function verificar_sin_apertura_por_pulsacion(fuente) {
	const problemas = []
	// Listeners de pulsación del mouse sobre document o window.
	const re_listener = /(document|window)\s*\.\s*addEventListener\s*\(\s*['"`](pointerdown|mousedown)['"`]/g
	let coincidencia
	while ((coincidencia = re_listener.exec(fuente)) !== null) {
		problemas.push('listener ' + coincidencia[2] + ' en ' + coincidencia[1])
	}
	// Temporizadores cuyo cuerpo abre el panel.
	const re_timeout = /setTimeout\s*\(/g
	while ((coincidencia = re_timeout.exec(fuente)) !== null) {
		const cuerpo = argumentos_de_llamada(fuente, coincidencia.index + coincidencia[0].length - 1)
		if (/abrir_desde_navegacion|setPanelAbierto/.test(cuerpo)) problemas.push('setTimeout que abre el panel')
	}
	return problemas
}

module.exports = { verificar_sin_apertura_por_pulsacion }

test('Anfitrion.vue actual no abre el lateral por pulsación sostenida', () => {
	const ruta = path.join(__dirname, '..', 'src', 'components', 'asistente-ia', 'Anfitrion.vue')
	assert.deepEqual(verificar_sin_apertura_por_pulsacion(fs.readFileSync(ruta, 'utf8')), [])
})

test('la verificación detecta el patrón de pulsación sostenida (fuente de ejemplo)', () => {
	const mala = "document.addEventListener('pointerdown', this.iniciar, true)\n" +
		"this.t = setTimeout(() => {\n this.cancelar()\n this.abrir_desde_navegacion('lateral')\n}, 1000)"
	assert.equal(verificar_sin_apertura_por_pulsacion(mala).length, 2)
	assert.deepEqual(verificar_sin_apertura_por_pulsacion("setTimeout(() => { this.x = 1 }, 10)"), [])
})
