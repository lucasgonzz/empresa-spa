const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')

// Fuentes de color compartidas por el panel, el módulo y el enlace de solo lectura.
const read_source = name => readFileSync(join(__dirname, '..', 'src', name), 'utf8')
const panel = read_source('components/asistente-ia/Panel.vue')
const report = read_source('components/ia/Informe.vue')
const system_theme = read_source('sass/_dark_theme.sass')

/**
 * Lee las propiedades CSS/Sass declaradas a un nivel de un selector.
 * @param {string} source Código Sass.
 * @param {string} selector Línea literal del selector, con su indentación.
 * @returns {object} Propiedades directas por nombre.
 */
function declarations(source, selector) {
	const lines = source.split('\n')
	const start = lines.indexOf(selector)
	assert.notEqual(start, -1, selector)
	const indentation = selector.match(/^\t*/)[0]
	const properties = {}
	for (const line of lines.slice(start + 1)) {
		if (!line.trim()) continue
		if (!line.startsWith(indentation + '\t')) break
		const declaration = line.slice(indentation.length).match(/^\t([\w-]+): (.+)$/)
		if (declaration) properties[declaration[1]] = declaration[2]
	}
	return properties
}

/**
 * Resuelve alias de color y sus valores de respaldo en los tokens de la variante.
 * @param {string} value Valor hexadecimal o referencia CSS.
 * @param {object} tokens Propiedades disponibles.
 * @returns {string} Color hexadecimal.
 */
function resolve_color(value, tokens) {
	const reference = value?.match(/^var\((--[\w-]+)(?:, (#[a-f\d]+))?\)$/i)
	if (reference) return resolve_color(tokens[reference[1]] || reference[2], tokens)
	assert.match(value || '', /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i)
	return value
}

/**
 * Calcula la luminancia relativa de un color hexadecimal.
 * @param {string} hex Color hexadecimal de tres o seis dígitos.
 * @returns {number} Luminancia relativa normalizada.
 */
function luminance(hex) {
	const digits = hex.slice(1)
	const full = digits.length === 3 ? digits.replace(/(.)/g, '$1$1') : digits
	return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
		const channel = parseInt(full.slice(index * 2, index * 2 + 2), 16) / 255
		const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
		return sum + weight * linear
	}, 0)
}

/**
 * Comprueba el mínimo de contraste para texto normal.
 * @param {string} foreground Color o token del texto.
 * @param {string} background Color o token del fondo.
 * @param {object} tokens Propiedades disponibles.
 */
function check_contrast(foreground, background, tokens) {
	const text = luminance(resolve_color(foreground, tokens))
	const surface = luminance(resolve_color(background, tokens))
	const ratio = (Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05)
	assert.ok(ratio >= 4.5, `${foreground} sobre ${background}: ${ratio.toFixed(2)}:1`)
}

// Combinaciones reales de texto y superficie en cifras, acciones, artículos y clientes.
const content_colors = ['--color-text-primary', '--color-text-secondary', '--informe-tono-ok', '--informe-tono-alerta']
const content_surfaces = ['--bg-section', '--bg-card', '--bg-hover']
const system_light = declarations(system_theme, ':root')
const system_dark = { ...system_light, ...declarations(system_theme, 'html.dark-mode') }
const report_light = declarations(report, '.informe')
const report_dark = { ...report_light, ...declarations(report, 'html.dark-mode .informe') }

for (const [theme, system_tokens, report_tokens] of [
	['claro', system_light, report_light],
	['oscuro', system_dark, report_dark],
]) {
	test(`los bloques del agente conservan contraste con el sistema en tema ${theme}`, () => {
		// Simula la herencia de los colores de la aplicación, el panel y el informe.
		const tokens = {
			...system_tokens,
			...declarations(panel, '.asistente-ia-panel'),
			...declarations(panel, '.agentes-informe'),
			...report_tokens,
		}
		for (const color of [...content_colors, '--color-primary']) {
			for (const surface of content_surfaces) check_contrast(`var(${color})`, `var(${surface})`, tokens)
		}
		check_contrast('#f1f3f4', 'var(--bg-table-header)', tokens)
	})

	test(`el informe de módulo o compartido conserva contraste en tema ${theme}`, () => {
		const tokens = { ...system_tokens, ...report_tokens }
		for (const color of [...content_colors, '--color-primary']) {
			for (const surface of content_surfaces) check_contrast(`var(${color})`, `var(${surface})`, tokens)
		}
	})
}

test('las cinco insignias y la de tipo desconocido tienen texto legible', () => {
	const base = declarations(report, '\t&__tipo')
	check_contrast(base.color, base.background, {})
	for (const type of ['dia', 'caja', 'tienda', 'compras', 'stock']) {
		const badge = { ...base, ...declarations(report, `\t\t&--${type}`) }
		check_contrast(badge.color, badge.background, {})
	}
})

test('la tabla del panel pinta las celdas sobre la fila del tema global', () => {
	const cell = declarations(panel, '\t.informe-tabla__tabla tbody td')
	assert.equal(cell['background-color'], 'var(--bg-section)')
	assert.equal(cell.color, 'var(--color-text-primary)')
})

test('el recordatorio mantiene contraste en reposo, con puntero y al activarse', () => {
	const button = declarations(report, '\t.informe-acciones__recordatorio')
	assert.equal(button.color, 'var(--informe-tono-ok)')
	const active = declarations(report, '\t\t&:not(:disabled):hover, &:not(:disabled):active')
	assert.equal(active.color, 'var(--bg-card)')
	assert.equal(active['background-color'], 'var(--informe-tono-ok)')
})
