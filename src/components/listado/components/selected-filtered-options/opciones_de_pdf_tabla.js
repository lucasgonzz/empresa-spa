/*
	Opciones del menú "PDF tabla (plantillas)" del listado de artículos (misión pdf-articulos-listas-cc,
	ticket #179 de Gol al Norte). Función pura, sin Vue ni store: la usa ArticleTablePdfProfiles.vue y
	la prueban los tests de node.

	Un diseño de "Lista de artículos" puede estar atado a una lista de precios (`price_type_id`, el id
	de la lista). Reglas del menú:
		- Negocio sin listas: una opción por plantilla, sin `price_type_id` en la URL.
		- Negocio con listas y plantilla con lista fija VIGENTE (la lista existe): una sola opción
		  "Plantilla", sin `price_type_id` (la API usa la lista del diseño).
		- Negocio con listas y plantilla sin lista (o con una lista que ya no existe): una opción
		  "Plantilla — Lista" por cada lista, como siempre.
*/

/**
 * Busca la lista fija de una plantilla entre las listas del negocio.
 *
 * @param {Object} perfil Plantilla (PdfColumnProfile) con `price_type_id` posiblemente vacío.
 * @param {Array}  listas Listas de precios del negocio ({ id, name }).
 * @returns {Object|null} La lista si existe, null si la plantilla no tiene lista o ya no existe.
 */
export function lista_fija_de_la_plantilla(perfil, listas) {
	const id = Number(perfil.price_type_id)
	if (!id) {
		return null
	}
	let encontrada = null
	listas.forEach(function (lista) {
		if (Number(lista.id) === id) {
			encontrada = lista
		}
	})
	return encontrada
}

/**
 * Arma las opciones del menú de impresión de PDF tabla.
 *
 * @param {Array}   perfiles       Plantillas de artículos, en el orden en que se muestran.
 * @param {Array}   listas         Listas de precios del negocio ({ id, name }).
 * @param {boolean} muestra_listas true si el negocio trabaja con listas (opciones por lista).
 * @returns {Array} [{ clave, texto, profile, price_type_id }]; `price_type_id` null = no se manda en la URL.
 */
export function armar_opciones_de_pdf_tabla(perfiles, listas, muestra_listas) {
	const opciones = []
	const todas_las_listas = listas || []

	;(perfiles || []).forEach(function (perfil) {
		// Sin listas: una opción por plantilla, aunque tenga una lista guardada de antes.
		if (!muestra_listas) {
			opciones.push({ clave: 'p' + perfil.id, texto: perfil.name, profile: perfil, price_type_id: null })
			return
		}

		// Con lista fija vigente: una sola opción, la lista la pone la API.
		if (lista_fija_de_la_plantilla(perfil, todas_las_listas)) {
			opciones.push({ clave: 'p' + perfil.id, texto: perfil.name, profile: perfil, price_type_id: null })
			return
		}

		// Sin lista fija: la plantilla × cada lista, como hasta ahora.
		todas_las_listas.forEach(function (lista) {
			opciones.push({
				clave: 'p' + perfil.id + '-l' + lista.id,
				texto: perfil.name + ' — ' + lista.name,
				profile: perfil,
				price_type_id: lista.id,
			})
		})
	})

	return opciones
}
