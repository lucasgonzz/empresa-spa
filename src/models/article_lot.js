/**
 * Modelo declarativo de un lote de artículo (extensión `lotes_vencimientos`).
 *
 * La pantalla "Lotes y vencimientos" NO se dibuja con el Display genérico (la API entrega un
 * paginador propio con filtros de vencimiento), así que este archivo existe para que los nombres
 * en castellano y las propiedades del lote tengan un único lugar donde vivir, igual que el resto
 * de los modelos de `src/models`.
 */
export default {
	properties: [
		{
			text: 'Lote',
			key: 'code',
			type: 'text',
			value: '',
			is_title: true,
		},
		{
			text: 'Vence',
			key: 'expiration_date',
			type: 'date',
			value: '',
		},
		{
			text: 'Observaciones',
			key: 'notes',
			type: 'textarea',
			value: '',
		},
	],
	singular_model_name_spanish: 'Lote',
	plural_model_name_spanish: 'Lotes',
	create_model_name_spanish: 'Nuevo Lote',
	text_delete: 'el',
}
