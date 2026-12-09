// Cuentas por unidad (mision cuentas-por-unidad, c3): todo tag custom del template de los componentes nuevos o tocados tiene
// que estar registrado en `components` (un tag sin registrar se renderiza como elemento HTML crudo y no falla el build). Los
// `b-*` son de BootstrapVue y estan registrados globalmente. Ademas, cada `<style` tiene su `</style>` y el sass usa tabs.
// Ejecutar con: node --test tests/cuentas-por-unidad-componentes.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const raiz = path.join(__dirname, '..', 'src')

/** Componentes nuevos y los que reciben un tag nuevo en esta mision. */
const archivos = [
	'components/common/current-acounts/SelectUnidadDeNegocio.vue',
	'components/common/current-acounts/SaldosPorUnidad.vue',
	'components/common/current-acounts/Index.vue',
	'components/common/current-acounts/List.vue',
	'components/common/current-acounts/pago/Index.vue',
	'components/common/current-acounts/NotaCredito.vue',
	'components/common/current-acounts/NotaDebito.vue',
	'components/common/current-acounts/SaldoInicial.vue',
	'components/caja/components/horizontal-nav-center/SelectUnidad.vue',
	'components/caja/components/horizontal-nav-center/Index.vue',
	'components/business-units/Dashboard.vue',
	'components/accounting/statements/IncomeStatement.vue',
]

/** @param {String} kebab 'search-component' @returns {String} 'SearchComponent' */
function a_pascal(kebab) {
	return kebab.split('-').map(function(parte) {
		return parte.charAt(0).toUpperCase() + parte.slice(1)
	}).join('')
}

/** Template (sin comentarios HTML) de un componente de un solo archivo. */
function template_de(fuente) {
	return fuente.split('<script>')[0].replace(/<!--[\s\S]*?-->/g, '')
}

archivos.forEach(function(archivo) {
	test(archivo + ': todo tag custom del template esta registrado en components', () => {
		const fuente = fs.readFileSync(path.join(raiz, archivo), 'utf8')
		const script = fuente.split('<script>')[1] || ''
		const bloque = (script.match(/components:\s*\{([\s\S]*?)\n\s*\},/) || [null, ''])[1]
		const tags = new Set()
		const regex = /<([a-z][a-z0-9]*(?:-[a-z0-9]+)+)[\s>\/]/g
		let coincidencia
		while ((coincidencia = regex.exec(template_de(fuente))) !== null) {
			if (coincidencia[1].indexOf('b-') !== 0) {
				tags.add(coincidencia[1])
			}
		}
		tags.forEach(function(tag) {
			const registrado = new RegExp('\\b' + a_pascal(tag) + '\\b').test(bloque)
			// Los componentes que vienen de un mixin o son globales (confirm, props-to-show...) no se declaran aca: sólo se
			// exige para los tags de esta misión.
			if (/unidad|saldos-por-unidad/.test(tag)) {
				assert.ok(registrado, archivo + ' usa <' + tag + '> sin registrarlo en components')
			}
		})
	})

	test(archivo + ': cada <style abre y cierra una vez y el sass no mezcla espacios al indentar', () => {
		const fuente = fs.readFileSync(path.join(raiz, archivo), 'utf8')
		const sin_comentarios = fuente.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\/[^\n]*/g, '')
		const aperturas = (sin_comentarios.match(/<style[\s>]/g) || []).length
		const cierres = (sin_comentarios.match(/<\/style>/g) || []).length
		assert.equal(aperturas, cierres, archivo + ': <style y </style> no coinciden')
		const estilo = (fuente.match(/<style lang="sass">([\s\S]*?)<\/style>/) || [null, ''])[1]
		estilo.split('\n').forEach(function(linea) {
			assert.ok(!/^ +\S/.test(linea) && !/^\t+ +\S/.test(linea), archivo + ': sass indentado con espacios: ' + linea)
		})
	})
})

test('los dos componentes nuevos de la cuenta corriente declaran sus tags de la mision', () => {
	const index = fs.readFileSync(path.join(raiz, 'components/common/current-acounts/Index.vue'), 'utf8')
	assert.ok(index.indexOf("SaldosPorUnidad: () => import('@/components/common/current-acounts/SaldosPorUnidad')") !== -1)
	const caja = fs.readFileSync(path.join(raiz, 'components/caja/components/horizontal-nav-center/Index.vue'), 'utf8')
	assert.ok(caja.indexOf("SelectUnidad: () => import('@/components/caja/components/horizontal-nav-center/SelectUnidad')") !== -1)
})
