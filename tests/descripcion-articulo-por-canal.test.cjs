// Misión descripcion-articulo-por-canal — lado empresa-spa del formulario de artículo.
//
// Fija contra el contrato de PLAN.md §2 (acordado por coordinación):
//  - CA1: tres editores de texto enriquecido (type 'texteditor', el TextEditor.vue de common-vue) en las
//    solapas «Categoria», «Tienda online» y «Mercado Libre», con las claves de la API nueva
//    `general_description`, `online_store_description` y `meli_description_html` (HTML saneado, opcional).
//  - El buscador interno sigue ofreciendo «Descripción»: `descripcion` queda como propiedad buscable en
//    texto plano (own_props de buscador-general exige key + text + type text/textarea/number), pero ya no
//    se dibuja como textarea duplicado en el formulario. `meli_descripcion` es sólo compatibilidad de texto
//    plano: tampoco se dibuja como textarea al lado del editor.
//  - CA5: con la API nueva (el artículo que llega trae la clave `general_description`, aunque sea null) la
//    tabla «Descripciones» (has_many `descriptions`) no se ve en el formulario; con la API anterior (el
//    artículo no trae esa clave) sigue el formulario viejo como respaldo (despliegue mixto).
//
// Contrato que estos tests le piden a la implementación: la diferencia entre API nueva y anterior se
// declara en src/models/article.js con `v_if_function` (como `mostrar_si_la_api_manda_la_clave`), resuelto
// en src/mixins/model_functions.js o en common-vue/mixins/model_functions.js. La visibilidad se evalúa con
// las mismas ramas de showProperty y todas las extensiones activas. La solapa de cada prop se calcula igual
// que ModelForm.get_group_title_for_prop: el último `group_title` declarado antes de la prop.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { cargar } = require('./helpers/cargar_modulo_esm.cjs')

/*
	Los dos mixins donde ModelForm resuelve un `v_if_function`: el de la app (global, src/mixins/, donde ya
	vive `mostrar_si_la_api_manda_la_clave`) y el de common-vue que ModelForm declara en `mixins`. Importan
	moment, dexie y otros mixins que estas funciones no usan: se reemplazan por vacíos, igual que en
	tests/configuracion-ajuste-de-carritos.test.cjs.
*/
const app_model_functions = cargar('mixins/model_functions.js', {
	'moment': function () {},
	'@/common-vue/mixins/dates': {},
	'@/mixins/vender/select_payment_methods': {},
	'@/offline/db': {},
}).default
const common_model_functions = cargar('common-vue/mixins/model_functions.js', {
	'@/common-vue/mixins/dates': {},
}).default

/**
 * Devuelve las propiedades declaradas en src/models/article.js.
 *
 * @returns {Array} properties del modelo article.
 */
function article_properties() {
	return cargar('models/article.js').default.properties
}

/**
 * Busca la prop de formulario (no separador de grupo) con la key indicada.
 *
 * @param {string} key Clave de la propiedad.
 * @returns {object|undefined}
 */
function prop_by_key(key) {
	return article_properties().find(prop => prop && !prop.group_title && prop.key === key)
}

/**
 * Solapa a la que pertenece una prop, con la misma regla que ModelForm.get_group_title_for_prop.
 *
 * @param {object} target_prop Prop a ubicar.
 * @returns {string|null} group_title de la solapa.
 */
function group_of(target_prop) {
	let current_group_title = null
	let group_title_for_prop = null
	article_properties().forEach(prop => {
		if (prop && prop.group_title) {
			current_group_title = prop.group_title
			return
		}
		if (prop === target_prop) {
			group_title_for_prop = current_group_title
		}
	})
	return group_title_for_prop
}

/**
 * Evalúa si el formulario dibuja la prop para un artículo, con todas las extensiones activas.
 *
 * Reproduce, en el mismo orden, las ramas de common-vue/mixins/generals.js#showProperty que aplican a
 * estas props (showProperty no se puede cargar acá: arrastra moment, numeral y vue-screen-size desde sus
 * submódulos). Un `v_if_function` se resuelve contra los dos mixins que ve ModelForm y, como en
 * showProperty, decide solo.
 *
 * @param {object} prop Prop del modelo.
 * @param {object} model Artículo tal como llega de la API.
 * @returns {boolean}
 */
function visible_in_form(prop, model) {
	if (prop.v_if_function && model) {
		const context = Object.assign({}, common_model_functions.methods, app_model_functions.methods, {
			hasExtencion: () => true,
			can: () => true,
			is_admin: true,
		})
		const method = context[prop.v_if_function]
		assert.equal(typeof method, 'function',
			'el v_if_function "' + prop.v_if_function + '" no está en src/mixins/model_functions.js ni en common-vue/mixins/model_functions.js')
		return !!method.call(context, prop, model)
	}
	if (prop.no_mostrar_nunca || prop.not_show_on_form) {
		return false
	}
	if (prop.show_only_if_is_created && model && !model.id) {
		return false
	}
	return true
}

/*
	Artículo como lo devuelve la API nueva: trae las claves por canal (aunque estén vacías) y sigue
	trayendo `descripcion`, `meli_descripcion` y `descriptions` por compatibilidad.
*/
function article_from_new_api() {
	return {
		id: 10,
		name: 'Taladro',
		descripcion: 'Potencia 750 W',
		general_description: '<p><strong>Potencia</strong> 750 W</p>',
		online_store_description: null,
		meli_description_html: null,
		meli_descripcion: null,
		descriptions: [{ id: 1, title: 'Potencia', content: '750 W' }],
	}
}

/* Artículo como lo devuelve la API anterior: sin ninguna de las claves nuevas. */
function article_from_legacy_api() {
	return {
		id: 10,
		name: 'Taladro',
		descripcion: 'Potencia 750 W',
		meli_descripcion: 'Texto viejo de ML',
		descriptions: [{ id: 1, title: 'Potencia', content: '750 W' }],
	}
}

const editors = [
	{ key: 'general_description', group: 'Categoria' },
	{ key: 'online_store_description', group: 'Tienda online' },
	{ key: 'meli_description_html', group: 'Mercado Libre' },
]

editors.forEach(editor => {
	test('CA1: «' + editor.key + '» es un editor enriquecido en la solapa ' + editor.group, () => {
		const prop = prop_by_key(editor.key)
		assert.ok(prop, 'falta la prop ' + editor.key + ' en src/models/article.js')
		assert.equal(prop.type, 'texteditor')
		assert.ok(prop.text, 'el editor necesita una etiqueta visible')
		assert.equal(group_of(prop), editor.group)
		assert.equal(visible_in_form(prop, article_from_new_api()), true)
	})
})

test('CA1: los tres editores son props distintas, una por canal y sin repetir key', () => {
	const keys = article_properties()
		.filter(prop => prop && prop.type === 'texteditor')
		.map(prop => prop.key)
	editors.forEach(editor => {
		assert.equal(keys.filter(key => key === editor.key).length, 1, editor.key)
	})
})

test('el buscador sigue ofreciendo «Descripción» en texto plano (descripcion)', () => {
	const prop = prop_by_key('descripcion')
	assert.ok(prop, 'descripcion tiene que seguir declarada para el buscador')
	assert.ok(prop.text, 'own_props del buscador exige text')
	assert.ok(['text', 'textarea', 'number'].indexOf(prop.type) !== -1, 'own_props sólo toma text/textarea/number')
	assert.ok(!prop.not_use_in_global_search)
	assert.ok(!prop.if_has_extencion, 'el buscador no puede depender de una extensión')
	assert.equal(group_of(prop), 'Categoria')
})

test('con la API nueva no hay textarea duplicado de descripcion ni de meli_descripcion', () => {
	const model = article_from_new_api()
	const descripcion = prop_by_key('descripcion')
	assert.equal(visible_in_form(descripcion, model), false, 'descripcion se reemplaza por el editor de Categoría')
	const meli_descripcion = prop_by_key('meli_descripcion')
	assert.ok(meli_descripcion, 'meli_descripcion sigue declarada (respaldo con la API anterior)')
	assert.equal(visible_in_form(meli_descripcion, model), false, 'meli_descripcion se reemplaza por el editor de ML')
})

test('CA5: con la API nueva la tabla «Descripciones» no se ve en el formulario', () => {
	const prop = prop_by_key('descriptions')
	assert.ok(prop, 'descriptions sigue declarada (el formulario viejo es el respaldo con la API anterior)')
	assert.equal(visible_in_form(prop, article_from_new_api()), false)
})

test('CA5: con la API nueva y el canal vacío (null) la tabla tampoco vuelve', () => {
	const model = article_from_new_api()
	model.general_description = null
	assert.equal(visible_in_form(prop_by_key('descriptions'), model), false)
})

test('despliegue mixto: con la API anterior la tabla «Descripciones» sigue como respaldo', () => {
	assert.equal(visible_in_form(prop_by_key('descriptions'), article_from_legacy_api()), true)
})

test('despliegue mixto: con la API anterior vuelven los textareas viejos y no los editores que no guardaría', () => {
	const model = article_from_legacy_api()
	assert.equal(visible_in_form(prop_by_key('descripcion'), model), true, 'descripcion es el campo que guarda la API anterior')
	assert.equal(visible_in_form(prop_by_key('meli_descripcion'), model), true, 'meli_descripcion es el campo que guarda la API anterior')
	editors.forEach(editor => {
		const prop = prop_by_key(editor.key)
		assert.ok(prop, 'falta la prop ' + editor.key)
		assert.equal(visible_in_form(prop, model), false, editor.key + ' no se puede guardar con la API anterior')
	})
})
