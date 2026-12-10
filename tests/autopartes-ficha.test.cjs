// Misión autopartes-versiones-y-equivalencias — lado SPA de la ficha del artículo (empresa-spa).
//
// Fija, contra el contrato de endpoints de PLAN.md §2.7 (la API se simula con un `$api` falso):
//  - CA1: sin la extensión no aparece nada de Autopartes (grupo, bloque de equivalencias, importador, opción de
//    configuración); el grupo viejo de la extensión `autopartes` pasa a llamarse «Campos técnicos de autopartes».
//  - CA3: el editor de compatibilidades maneja la versión (fila nueva con `version: null`, sugerencias).
//  - CA6: bloque de equivalencias (códigos de referencia y equivalentes) contra la API.
//  - CA8: importador de equivalencias (modo agregar/reemplazar) que reutiliza el importador de compatibilidades.
//
// Contrato de componentes que estos tests le piden a la implementación (nombres en inglés, snake_case):
//  article-equivalences/Index.vue  props {model}; data {loading, load_failed, reference_codes, equivalents,
//    same_article_warning}; computed has_id; métodos load_equivalences(), add_code(code), remove_code(code_id),
//    add_equivalent(article_id, reference_code_id?), remove_equivalent(article_id). Es el único que llama a la API;
//    ReferenceCodes.vue y EquivalentArticles.vue son de presentación (emiten eventos).
//  VehicleCompatibility.vue    suma load_suggestions(brand, model) y data suggestions {brands, models, versions}.
//  ArticleReferenceCodeImport.vue  extiende a VehicleCompatibilityImport (que expone modal_id, upload_endpoint,
//    storage_prefix y form_fields()) y suma la data `mode` ('add' | 'replace').
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Vue = require('vue')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

const raiz_src = path.join(__dirname, '..', 'src')
const editor = 'components/listado/components/VehicleCompatibility.vue'
const equivalences = 'components/listado/components/article-equivalences/Index.vue'
const base_importer = 'components/listado/components/excel-dropdown-options/VehicleCompatibilityImport.vue'
const equivalence_importer = 'components/listado/components/excel-dropdown-options/ArticleReferenceCodeImport.vue'
const flush = () => new Promise(resolve => setImmediate(resolve))

function source(relative) {
	return fs.readFileSync(path.join(raiz_src, relative), 'utf8')
}

// Monta un componente sin DOM, con `$api`, `can` y un `$store` que registra los commits del indicador de carga.
function component(relative, api, props = {}, allowed = true, user = null, commits = []) {
	const definition = cargar(relative).default
	return new Vue(Object.assign({}, definition, {
		propsData: props,
		data() {
			return { ...definition.data.call(this), user }
		},
		beforeCreate() {
			this.$api = api
			this.can = () => allowed
			this.$store = { commit: (name, value) => commits.push([name, value]) }
		},
	}))
}

// Los commits del indicador global tienen que quedar balanceados: lo que se prende se apaga y el mensaje se limpia.
function assert_loading_balanced(commits) {
	const loading = commits.filter(c => c[0] === 'auth/setLoading').map(c => c[1])
	assert.ok(loading.length >= 2, 'La petición no usó el indicador global de carga.')
	assert.equal(loading[0], true)
	assert.equal(loading[loading.length - 1], false)
	assert.equal(commits.filter(c => c[0] === 'auth/setLoading' && c[1] === true).length,
		commits.filter(c => c[0] === 'auth/setLoading' && c[1] === false).length)
	assert.equal(commits.filter(c => c[0] === 'auth/setMessage').pop()[1], '')
}

const payload = {
	reference_codes: [{ id: 1, code: '5U0 413 031', source: 'manual' }],
	equivalents: [{
		article_id: 7, name: 'Amortiguador Corven', brand: 'Corven', provider_code: 'C-1',
		final_price: 1500, stock: 3, shared_codes: ['5U0413031'],
	}],
}

// ---------------------------------------------------------------------------------------------------------
// CA1 (SPA): sin la extensión no aparece nada de Autopartes
// ---------------------------------------------------------------------------------------------------------

test('sin la extensión no aparece nada de Autopartes: grupo, bloque, importador y opción dependen de ella', () => {
	const article = cargar('models/article.js').default.properties
	const groups = article.filter(prop => prop.group_title === 'Autopartes')
	assert.equal(groups.length, 1, 'Tiene que haber un único grupo «Autopartes» en la ficha.')
	assert.equal(groups[0].if_has_extencion, 'compatibilidad_vehiculos')

	// Las dos props-slot (editor de compatibilidades y bloque de equivalencias) con las mismas banderas.
	const editor_prop = article.find(prop => prop.key === 'vehicle_compatibility_editor')
	const equivalences_prop = article.find(prop => prop.key === 'article_equivalences_editor')
	assert.ok(equivalences_prop, 'Falta la prop-slot article_equivalences_editor.')
	assert.equal(equivalences_prop.if_has_extencion, 'compatibilidad_vehiculos')
	;['full_cols', 'not_show', 'not_show_on_table', 'no_usar_en_filtros'].forEach(flag => {
		assert.equal(equivalences_prop[flag], editor_prop[flag], 'Bandera distinta en el bloque de equivalencias: ' + flag)
	})
	// Va inmediatamente después del editor de compatibilidades.
	assert.equal(article.indexOf(equivalences_prop), article.indexOf(editor_prop) + 1)

	// D3: el grupo viejo de la extensión `autopartes` deja de llamarse «Autopartes».
	const technical = article.find(prop => prop.group_title === 'Campos técnicos de autopartes')
	assert.ok(technical, 'El grupo de la extensión autopartes tiene que llamarse «Campos técnicos de autopartes».')
	assert.equal(technical.if_has_extencion, 'autopartes')

	const listing = source('views/Listado.vue')
	assert.match(listing, /#article_equivalences_editor="props"[\s\S]*?<article-equivalences v-if="props\.model" :model="props\.model"/)
	assert.match(listing, /ArticleEquivalences: \(\) => import\('@\/components\/listado\/components\/article-equivalences\/Index'\)/)

	const excel = source('components/listado/components/excel-dropdown-options/Index.vue')
	assert.match(excel, /<article-reference-code-import[\s\S]*?hasExtencion\('compatibilidad_vehiculos'\)[\s\S]*?can\('article\.update'\)/)
	assert.match(excel, /ArticleReferenceCodeImport: \(\) => import\('@\/components\/listado\/components\/excel-dropdown-options\/ArticleReferenceCodeImport'\)/)
})

test('la carpeta de equivalencias tiene su orquestador y los dos sub-componentes', () => {
	const dir = path.join(raiz_src, 'components/listado/components/article-equivalences')
	;['Index.vue', 'ReferenceCodes.vue', 'EquivalentArticles.vue'].forEach(file => {
		assert.ok(fs.existsSync(path.join(dir, file)), 'Falta ' + file)
	})
	const index = source('components/listado/components/article-equivalences/Index.vue')
	assert.match(index, /ReferenceCodes/)
	assert.match(index, /EquivalentArticles/)
})

// ---------------------------------------------------------------------------------------------------------
// CA3 (SPA): el editor envía la versión y la fila nueva nace sin versión
// ---------------------------------------------------------------------------------------------------------

test('el editor envía la versión y la fila nueva nace sin versión', async () => {
	const article = { id: 31 }
	const row = { brand: 'Volkswagen', model: 'Gol', version: '1.6 8V', year_from: 2008, year_to: 2012, observation: null }
	const vm = component(editor, {
		get: () => Promise.resolve({ data: { vehicle_compatibilities: [row], revision: 'rev-1' } }),
	}, { model: article })
	await flush()
	assert.equal(vm.rows[0].version, '1.6 8V')

	// Fila nueva: `version: null` (= sirve para todas las versiones) y el resto como hoy.
	vm.add_row()
	assert.deepEqual(vm.rows[1], { brand: '', model: '', version: null, year_from: '', year_to: '', observation: null })

	// Cargar la versión viaja en las filas del modelo que se guarda con el artículo.
	vm.update_row(1, 'version', '1.4')
	assert.equal(article.vehicle_compatibilities[1].version, '1.4')
	assert.equal(article.vehicle_compatibilities[0].version, '1.6 8V')
	assert.equal(article.vehicle_compatibilities_revision, 'rev-1')

	// El template ofrece la columna Versión con placeholder «Todas» y sugerencias (datalist).
	const template = source(editor)
	assert.match(template, /Versión/)
	assert.match(template, /placeholder="Todas"/)
	assert.match(template, /<datalist/)
	assert.match(template, /update_row\(index, 'version', \$event\)/)
	vm.$destroy()
})

test('las sugerencias se piden al enfocar, se cachean por marca y modelo y un fallo no bloquea la ficha', async () => {
	const calls = []
	const commits = []
	const api = {
		get(route, config) {
			if (route.indexOf('vehicle-catalog/suggestions') === 0) {
				calls.push({ route, config })
				return Promise.resolve({ data: { brands: ['Volkswagen'], models: ['Gol'], versions: ['1.6 8V', '1.4'] } })
			}
			return Promise.resolve({ data: { vehicle_compatibilities: [], revision: 'r' } })
		},
	}
	const vm = component(editor, api, { model: { id: 32 } }, true, null, commits)
	await flush()
	await vm.load_suggestions('Volkswagen', 'Gol')
	assert.equal(calls.length, 1)
	// Marca y modelo viajan como query (en la URL o en config.params): contrato §2.7 `suggestions?brand=&model=`.
	const query = decodeURIComponent(calls[0].route) + JSON.stringify(calls[0].config && calls[0].config.params || {})
	assert.match(query, /Volkswagen/)
	assert.match(query, /Gol/)
	assert.deepEqual(vm.suggestions.versions, ['1.6 8V', '1.4'])
	assert.deepEqual(vm.suggestions.brands, ['Volkswagen'])

	// Misma marca y modelo: sale de la caché, sin otra petición.
	await vm.load_suggestions('Volkswagen', 'Gol')
	assert.equal(calls.length, 1)

	// Un fallo de la API no rompe el editor ni prende el indicador global (no bloquea el formulario).
	vm.$api.get = () => Promise.reject(new Error('API anterior'))
	await vm.load_suggestions('Ford', 'Focus')
	assert.equal(vm.ready, true)
	assert.equal(vm.load_failed, false)
	assert.equal(commits.filter(c => c[0] === 'auth/setLoading').length, 0)
	vm.$destroy()
})

// ---------------------------------------------------------------------------------------------------------
// CA6 (SPA): bloque de equivalencias
// ---------------------------------------------------------------------------------------------------------

test('agregar código, agregar equivalente y quitar llaman a la API y refrescan', async () => {
	const requests = []
	const commits = []
	const refreshed = { reference_codes: [], equivalents: [] }
	const api = {
		get(route) {
			requests.push(['get', route])
			return Promise.resolve({ data: payload })
		},
		post(route, body) {
			requests.push(['post', route, body])
			return Promise.resolve({ data: payload })
		},
		delete(route) {
			requests.push(['delete', route])
			return Promise.resolve({ data: refreshed })
		},
	}
	const vm = component(equivalences, api, { model: { id: 5 } }, true, null, commits)
	await flush()
	assert.deepEqual(requests[0], ['get', 'article/5/equivalences'])
	assert.deepEqual(vm.reference_codes, payload.reference_codes)
	assert.deepEqual(vm.equivalents, payload.equivalents)

	await vm.add_code('5U0 413 031')
	assert.deepEqual(requests[1], ['post', 'article/5/reference-codes', { code: '5U0 413 031' }])
	assert.deepEqual(vm.equivalents, payload.equivalents)

	await vm.add_equivalent(9)
	assert.deepEqual(requests[2], ['post', 'article/5/equivalents', { article_id: 9 }])

	// Con un código elegido (de A) viaja `reference_code_id`.
	await vm.add_equivalent(10, 1)
	assert.deepEqual(requests[3], ['post', 'article/5/equivalents', { article_id: 10, reference_code_id: 1 }])

	// Quitar un código refresca con el payload que devuelve el DELETE.
	await vm.remove_code(1)
	assert.deepEqual(requests[4], ['delete', 'article/5/reference-codes/1'])
	assert.deepEqual(vm.reference_codes, [])
	assert.deepEqual(vm.equivalents, [])

	await vm.add_code('X1')
	await vm.remove_equivalent(7)
	assert.deepEqual(requests[6], ['delete', 'article/5/equivalents/7'])

	// Cada petición usa el indicador global de carga, balanceado y con el mensaje limpio al final.
	assert_loading_balanced(commits)
	vm.$destroy()
})

test('elegir el mismo artículo no llama a la API y muestra un aviso', async () => {
	const requests = []
	const api = {
		get(route) {
			requests.push(route)
			return Promise.resolve({ data: payload })
		},
		post() { assert.fail('No debe llamar a la API al elegir el mismo artículo') },
	}
	const vm = component(equivalences, api, { model: { id: 5 } })
	await flush()
	await vm.add_equivalent(5)
	assert.equal(vm.same_article_warning, true)
	assert.deepEqual(requests, ['article/5/equivalences'])
	vm.$destroy()
})

test('un artículo nuevo muestra el aviso de guardar primero y no pide nada a la API', () => {
	const vm = component(equivalences, {
		get: () => assert.fail('GET inesperado'),
		post: () => assert.fail('POST inesperado'),
	}, { model: {} })
	assert.equal(vm.has_id, false)
	assert.match(source(equivalences), /Guardá el artículo para cargar equivalencias/)
	vm.$destroy()
})

test('un error de la API en el bloque conserva la ficha, habilita reintentar y apaga el indicador', async () => {
	const commits = []
	const vm = component(equivalences, { get: () => Promise.reject(new Error('API anterior')) },
		{ model: { id: 6 } }, true, null, commits)
	await flush()
	assert.equal(vm.load_failed, true)
	assert.equal(vm.loading, false)
	assert_loading_balanced(commits)
	vm.$destroy()
})

test('sólo quien puede editar artículos ve los botones de edición del bloque', () => {
	const texts = ['ReferenceCodes', 'EquivalentArticles'].map(name =>
		source('components/listado/components/article-equivalences/' + name + '.vue')).join('\n')
	assert.match(texts, /can\('article\.update'\)|can_edit/)
	assert.match(texts, /Agregar equivalente/)
	assert.match(texts, /vínculo manual/)
	// Se reutiliza el buscador de common-vue sin modificarlo.
	assert.match(texts, /<search-component/)
})

// ---------------------------------------------------------------------------------------------------------
// CA8 (SPA): importador de equivalencias
// ---------------------------------------------------------------------------------------------------------

test('el importador de compatibilidades conserva su endpoint, su modal y su clave de almacenamiento', () => {
	const vm = component(base_importer, {})
	assert.equal(vm.modal_id, 'vehicle-compatibility-import')
	assert.equal(vm.upload_endpoint, 'vehicle-compatibility-imports')
	assert.equal(vm.storage_prefix, 'cc:importacion-compatibilidad-vehiculos')
	vm.$destroy()
})

test('el importador de equivalencias manda mode y sondea el estado con su propia clave', async t => {
	const values = new Map()
	const previous = globalThis.window
	globalThis.window = {
		localStorage: {
			getItem: key => values.get(key) || null,
			setItem: (key, value) => values.set(key, value),
			removeItem: key => values.delete(key),
		},
	}
	t.after(() => { globalThis.window = previous })

	const file = new File(['example'], 'equivalencias.xlsx')
	const posted = []
	const api = {
		post(route, body) {
			posted.push([route, body.get('file'), body.get('mode')])
			return Promise.resolve({ data: { id: 41, status: 'queued' } })
		},
		get(route) {
			assert.equal(route, 'vehicle-compatibility-imports/41')
			return Promise.resolve({ data: { id: 41, status: 'completed', processed: 2, imported: 1, errors: [{ row: 3, message: 'La fila no trae referencias' }] } })
		},
	}
	const user = { id: 15, owner_id: 10 }
	const vm = component(equivalence_importer, api, {}, true, user)
	assert.equal(vm.modal_id, 'article-reference-code-import')
	assert.equal(vm.upload_endpoint, 'article-reference-code-imports')
	assert.equal(vm.mode, 'add', 'El modo por defecto es agregar.')

	vm.file = file
	await vm.submit_import()
	assert.deepEqual(posted, [['article-reference-code-imports', file, 'add']])
	// La clave de localStorage es propia: no pisa la de las compatibilidades.
	assert.deepEqual(Array.from(values), [['cc:importacion-equivalencias:10:15', '41']])

	await vm.refresh_status()
	assert.equal(vm.result.status, 'completed')
	assert.deepEqual(vm.result.errors, [{ row: 3, message: 'La fila no trae referencias' }])

	// Con Reemplazar viaja mode=replace.
	vm.mode = 'replace'
	vm.import_id = null
	vm.result = null
	vm.file = file
	await vm.submit_import()
	assert.equal(posted[1][2], 'replace')
	vm.$destroy()

	const template = source(equivalence_importer)
	assert.match(template, /codigo_interno, codigo_proveedor, referencias/)
	assert.match(template, /Agregar/)
	assert.match(template, /Reemplazar/)
	assert.match(template, /vínculos manuales/)
})
