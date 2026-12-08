/**
 * Lógica pura de "Tableros externos" (extensión `api_datos`).
 *
 * Acá vive todo lo que no necesita Vue ni la red, para poder probarlo con `node --test`
 * (tests/tableros-externos.test.cjs):
 * - armado de la URL del CSV, la fórmula de Google Sheets y la consulta de Power BI,
 * - validación del formulario de nueva clave (mismos topes que la API),
 * - qué datasets se ofrecen y cómo se muestran los alcances de una clave.
 *
 * Contrato con empresa-api: tests/Feature/ApiDatos/ApiDatosTestCase.php.
 *
 * 🔴 Ninguna función recibe la clave en claro salvo `formula_importdata` (Google Sheets no tiene otra forma de
 * mandarla). La consulta de Power BI usa SIEMPRE el marcador `<TU_CLAVE>`: la clave real no se escribe en nada que
 * la pantalla genere para copiar.
 */

/** Largo máximo del nombre de una clave (el mismo tope que la API). */
export const MAXIMO_NOMBRE = 60

/** Marcador que la persona reemplaza por su clave en los ejemplos. */
export const MARCADOR_DE_CLAVE = '<TU_CLAVE>'

/**
 * Saca la barra final de una URL base.
 *
 * @param {String} base URL base de la API de datos.
 * @returns {String}
 */
function sin_barra_final(base) {
	return String(base || '').replace(/\/+$/, '')
}

/**
 * URL de un dataset en CSV, sin clave (la clave va en el encabezado Authorization o en la contraseña Básica).
 *
 * @param {String} base URL base (`base_url` de `GET api/data-api-keys/datasets`).
 * @param {String} dataset Slug del dataset.
 * @returns {String}
 */
export function url_csv(base, dataset) {
	return sin_barra_final(base) + '/' + dataset + '?formato=csv'
}

/**
 * URL de un dataset en CSV para equipos y hojas con configuración regional de Argentina: `region=ar` pide punto y
 * coma como separador, coma decimal, sin separador de miles y UTF-8 con BOM (sin eso, 270.00 se lee como 27000).
 *
 * @param {String} base URL base.
 * @param {String} dataset Slug del dataset.
 * @returns {String}
 */
export function url_csv_ar(base, dataset) {
	return url_csv(base, dataset) + '&region=ar'
}

/**
 * Fórmula de Google Sheets con `region=ar`. El segundo argumento (";") le dice a IMPORTDATA que separe por punto y
 * coma; los argumentos de una fórmula se separan con `;` en una hoja con configuración regional de Argentina.
 *
 * @param {String} base URL base.
 * @param {String} dataset Slug del dataset.
 * @param {String} clave Clave de acceso (o el marcador).
 * @returns {String}
 */
export function formula_importdata_ar(base, dataset, clave) {
	return '=IMPORTDATA("' + url_csv_ar(base, dataset) + '&clave=' + clave + '";";")'
}

/**
 * Fórmula de Google Sheets que trae un dataset en CSV (el camino de Looker Studio). La clave queda escrita en la
 * hoja: la guía lo advierte.
 *
 * @param {String} base URL base.
 * @param {String} dataset Slug del dataset.
 * @param {String} clave Clave de acceso (o el marcador).
 * @returns {String}
 */
export function formula_importdata(base, dataset, clave) {
	return '=IMPORTDATA("' + url_csv(base, dataset) + '&clave=' + clave + '")'
}

/**
 * Consulta M de Power BI lista para pegar en el Editor avanzado: pide el dataset por JSON página por página
 * (`List.Generate` sigue el cursor `siguiente`) y manda la clave en el encabezado Authorization. Usa
 * `Web.Contents(Base, [RelativePath=...])`, la forma que el servicio de Power BI puede actualizar programado.
 *
 * @param {String} base URL base.
 * @param {String} dataset Slug del dataset.
 * @returns {String} Consulta con el marcador <TU_CLAVE> en lugar de la clave.
 */
export function consulta_power_bi(base, dataset) {
	return [
		'let',
		'\t// Reemplazá ' + MARCADOR_DE_CLAVE + ' por tu clave (la que se mostró al crearla).',
		'\tBase = "' + sin_barra_final(base) + '",',
		'\tPagina = (cursor as nullable text) =>',
		'\t\tlet',
		'\t\t\tRespuesta = Json.Document(Web.Contents(Base, [',
		'\t\t\t\tRelativePath="' + dataset + '",',
		'\t\t\t\tQuery=if cursor = null then [limite="1000"] else [limite="1000", despues_de=cursor],',
		'\t\t\t\tHeaders=[Authorization="Bearer ' + MARCADOR_DE_CLAVE + '"]',
		'\t\t\t]))',
		'\t\tin',
		'\t\t\tRespuesta,',
		'\tPaginas = List.Generate(',
		'\t\t() => Pagina(null),',
		'\t\teach _ <> null,',
		'\t\teach if [siguiente] = null then null else Pagina(Text.From([siguiente])),',
		'\t\teach [filas]',
		'\t),',
		'\tFilas = List.Combine(Paginas),',
		'\tTabla = Table.FromRecords(Filas)',
		'in',
		'\tTabla',
	].join('\n')
}

/**
 * Valida el formulario de nueva clave antes de mandarlo (la API vuelve a validar).
 *
 * @param {Object} formulario { nombre, alcances }
 * @returns {Array<String>} Textos de error; vacío si está bien.
 */
export function validar_formulario(formulario) {
	let errores = []
	let datos = formulario || {}
	let nombre = typeof datos.nombre === 'string' ? datos.nombre.trim() : ''

	if (nombre === '') {
		errores.push('Escribí un nombre para la clave.')
	} else if (nombre.length > MAXIMO_NOMBRE) {
		errores.push('El nombre puede tener hasta ' + MAXIMO_NOMBRE + ' caracteres.')
	}

	if (!Array.isArray(datos.alcances) || datos.alcances.length === 0) {
		errores.push('Elegí al menos un conjunto de datos.')
	}

	return errores
}

/**
 * Los datasets que se ofrecen al crear una clave: solo los disponibles para el comercio (los que requieren una
 * extensión que no tiene no se pueden elegir).
 *
 * @param {Array} catalogo `models` de `GET api/data-api-keys/datasets`.
 * @returns {Array} Los items con `disponible` verdadero, en su orden.
 */
export function alcances_ofrecidos(catalogo) {
	if (!Array.isArray(catalogo)) {
		return []
	}

	return catalogo.filter(function(dataset) {
		return !!dataset.disponible
	})
}

/**
 * Texto legible de los alcances de una clave: los nombres de los datasets separados por coma (el slug si el dataset
 * ya no está en el catálogo).
 *
 * @param {Array<String>} alcances Slugs.
 * @param {Array} catalogo Catálogo de datasets.
 * @returns {String}
 */
export function texto_de_alcances(alcances, catalogo) {
	let nombres = []

	;(Array.isArray(alcances) ? alcances : []).forEach(function(slug) {
		let encontrado = (Array.isArray(catalogo) ? catalogo : []).filter(function(dataset) {
			return dataset.slug === slug
		})
		nombres.push(encontrado.length ? encontrado[0].nombre : slug)
	})

	return nombres.join(', ')
}

/**
 * Mensaje de un error de la API para mostrar en pantalla.
 *
 * @param {Object} error Error de axios.
 * @returns {String}
 */
export function mensaje_de_error(error) {
	if (error && error.response && error.response.data && error.response.data.message) {
		return String(error.response.data.message)
	}

	return 'No se pudo completar la operación. Probá de nuevo.'
}
