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
		- Modo "listas por extensión" (flag apagado + extensión de precios por categoría o rango,
		  misión soporte-t179-m47): igual que el caso anterior pero, antes de las opciones por lista,
		  "Plantilla" con el precio general de hoy (price_type_id null). Con lista fija vigente, una sola.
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
 * @param {boolean} [modo_por_extension] true en el modo "listas por extensión": ofrece además la
 *        plantilla con el precio general, primero. Opcional: sin él, el resultado es el de siempre.
 * @returns {Array} [{ clave, texto, profile, price_type_id }]; `price_type_id` null = no se manda en la URL.
 */
export function armar_opciones_de_pdf_tabla(perfiles, listas, muestra_listas, modo_por_extension) {
	const opciones = []
	const todas_las_listas = listas || []
	// El modo por extensión también trabaja con listas, aunque el flag esté apagado.
	const con_listas = !!muestra_listas || !!modo_por_extension

	;(perfiles || []).forEach(function (perfil) {
		// Sin listas: una opción por plantilla, aunque tenga una lista guardada de antes.
		if (!con_listas) {
			opciones.push({ clave: 'p' + perfil.id, texto: perfil.name, profile: perfil, price_type_id: null })
			return
		}

		// Con lista fija vigente: una sola opción, la lista la pone la API.
		if (lista_fija_de_la_plantilla(perfil, todas_las_listas)) {
			opciones.push({ clave: 'p' + perfil.id, texto: perfil.name, profile: perfil, price_type_id: null })
			return
		}

		// Modo por extensión: primero la plantilla con el precio de hoy (sin lista en la URL).
		if (modo_por_extension) {
			opciones.push({ clave: 'p' + perfil.id, texto: perfil.name, profile: perfil, price_type_id: null })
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

/**
 * La lista que imprimirá el PDF: la fija del diseño si existe y sigue vigente (manda sobre la URL, igual
 * que en la API) o, si no, la elegida en el menú. Sólo con una lista en juego se consulta el aviso de faltantes.
 *
 * @param {Object}             perfil         Plantilla elegida.
 * @param {number|string|null} price_type_id  Lista elegida en el menú (null si no se eligió).
 * @param {Array}              listas         Listas de precios del negocio ({ id, name }).
 * @returns {Object|null} La lista ({ id, name }) o null si el PDF sale con el precio general.
 */
export function lista_en_juego(perfil, price_type_id, listas) {
	const fija = lista_fija_de_la_plantilla(perfil, listas || [])
	if (fija) {
		return fija
	}
	const id = Number(price_type_id)
	if (!id) {
		return null
	}
	let elegida = null
	;(listas || []).forEach(function (lista) {
		if (Number(lista.id) === id) {
			elegida = lista
		}
	})
	return elegida
}

/**
 * Texto del aviso de artículos sin precio en la lista (singular y plural bien escritos).
 *
 * @param {number} sin_precio       Cantidad de artículos sin precio en la lista.
 * @param {string} nombre_de_lista  Nombre de la lista.
 * @returns {string|null} El texto del toast, o null si no falta ninguno.
 */
export function texto_aviso_sin_precio(sin_precio, nombre_de_lista) {
	const cantidad = Number(sin_precio)
	if (!cantidad || cantidad < 1) {
		return null
	}
	if (cantidad === 1) {
		return '1 artículo no tiene precio en la lista ' + nombre_de_lista + ': en el PDF sale con el precio vacío'
	}
	return cantidad + ' artículos no tienen precio en la lista ' + nombre_de_lista + ': en el PDF salen con el precio vacío'
}
